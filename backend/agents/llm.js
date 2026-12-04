import { ChatOpenAI } from "@langchain/openai";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatCohere } from "@langchain/cohere";
import { env } from "../config/env.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";

// Propagate LangSmith env vars if configured
if (env.langsmithApiKey && env.langsmithTracing) {
  process.env.LANGSMITH_TRACING = "true";
  process.env.LANGSMITH_API_KEY = env.langsmithApiKey;
  process.env.LANGSMITH_PROJECT = env.langsmithProject;
}

const OPENAI_COMPAT_BASE_URLS = {
  groq: "https://api.groq.com/openai/v1",
  openrouter: "https://openrouter.ai/api/v1",
};

const GROQ_MODEL_ALIASES = {
  "gpt-oss-120b": "openai/gpt-oss-120b",
  "gpt-oss-20b": "openai/gpt-oss-20b",
  "gpt-oss-safeguard-20b": "openai/gpt-oss-safeguard-20b",
  "qwen3.8-27b": "qwen/qwen3.8-27b",
};

// Track rate-limited (apiKey+model) candidates temporarily so subsequent turns skip them immediately
const rateLimitCooldowns = new Map();
const COOLDOWN_MS = 60_000;

export function normalizeModelName(provider, model) {
  const p = String(provider || "").toLowerCase().trim();
  const m = String(model || "").trim();
  if (p === "groq" && GROQ_MODEL_ALIASES[m]) {
    return GROQ_MODEL_ALIASES[m];
  }
  return m;
}

export function isRateLimitError(err) {
  if (!err) return false;
  if (err.status === 429 || err.statusCode === 429) return true;
  const msg = String(err.message || "");
  return /\b429\b|rate.?limit|too many requests|tokens per minute|requests per minute/i.test(
    msg,
  );
}

export function createChatModel({ provider, apiKey, model, maxRetries = 0 }) {
  const p = String(provider || "").toLowerCase().trim();
  const resolvedModel = normalizeModelName(p, model);
  if (!p || !apiKey || !resolvedModel) return null;

  if (p === "openai") {
    return new ChatOpenAI({ apiKey, model: resolvedModel, temperature: 0, maxRetries });
  }
  if (p in OPENAI_COMPAT_BASE_URLS) {
    return new ChatOpenAI({
      apiKey,
      model: resolvedModel,
      temperature: 0,
      maxRetries,
      configuration: { baseURL: OPENAI_COMPAT_BASE_URLS[p] },
    });
  }
  if (p === "gemini" || p === "google") {
    return new ChatGoogleGenerativeAI({ apiKey, model: resolvedModel, temperature: 0, maxRetries });
  }
  if (p === "cohere") {
    return new ChatCohere({ apiKey, model: resolvedModel, temperature: 0 });
  }
  throw new AppError(
    500,
    "UNSUPPORTED_LLM_PROVIDER",
    `Unsupported LLM_PROVIDER '${provider}' (expected openai, gemini, cohere, groq, or openrouter)`,
  );
}

function buildRuntimeCandidates() {
  const candidates = [];
  const seen = new Set();

  const pushCandidate = (provider, apiKey, model, tag) => {
    const p = String(provider || "").toLowerCase().trim();
    const m = normalizeModelName(p, model);
    if (!p || !apiKey || !m) return;
    const dedupeKey = `${p}:${m}:${apiKey}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    const chatModel = createChatModel({ provider: p, apiKey, model: m, maxRetries: 0 });
    if (chatModel) {
      candidates.push({
        label: `${p}:${m}#${tag}`,
        cooldownKey: dedupeKey,
        model: chatModel,
      });
    }
  };

  // 1. Primary key + primary model
  pushCandidate(env.llmProvider, env.llmApiKey, env.llmModel, "key1");

  // 2. All configured fallback keys (FALLBACK_LLM_API_KEY, FALLBACK1_API_KEY, FALLBACK2_API_KEY, ...)
  const fbProvider = env.fallbackLlmProvider || env.llmProvider;
  const fbModel = env.fallbackLlmModel || env.llmModel;
  env.fallbackLlmKeys.forEach((key, idx) => {
    pushCandidate(fbProvider, key, fbModel, `key${idx + 2}`);
  });

  // 3. Secondary model fallback when primary model hits 429 across all keys
  const rateLimitModel =
    env.rateLimitFallbackModel ||
    (String(env.llmProvider).toLowerCase() === "groq" ? "openai/gpt-oss-20b" : "");

  if (rateLimitModel) {
    const allKeys = [env.llmApiKey, ...env.fallbackLlmKeys].filter(Boolean);
    allKeys.forEach((key, idx) => {
      pushCandidate(
        env.llmProvider,
        key,
        rateLimitModel,
        `fallbackModel-key${idx + 1}`,
      );
    });
  }

  return candidates;
}

/**
 * Invoke primary LLM with tools, switching immediately to fallback keys/models
 * on 429 rate limits or provider failures.
 */
export async function invokeModelWithFallback({
  messages,
  tools,
  overrideModels = null,
  timeoutMs = 20000,
  auth = { role: "system", userId: null },
}) {
  let candidates = [];

  if (overrideModels?.primary) {
    const list = Array.isArray(overrideModels.list)
      ? overrideModels.list
      : [
          { label: "override:primary", model: overrideModels.primary },
          ...(overrideModels.fallback
            ? [{ label: "override:fallback", model: overrideModels.fallback }]
            : []),
        ];
    candidates = list.map((c, idx) => ({
      label: c.label || `override:${idx + 1}`,
      cooldownKey: null,
      model: c.model,
    }));
  } else {
    candidates = buildRuntimeCandidates();
  }

  if (candidates.length === 0) {
    throw new AppError(
      503,
      "LLM_NOT_CONFIGURED",
      "LLM_PROVIDER, LLM_API_KEY, and LLM_MODEL are not configured yet in backend/.env.",
    );
  }

  // Order non-cooled-down candidates first; keep cooled-down ones at the back as last resort
  const now = Date.now();
  const active = [];
  const cooling = [];
  for (const c of candidates) {
    const until = c.cooldownKey ? rateLimitCooldowns.get(c.cooldownKey) : 0;
    if (until && until > now) cooling.push(c);
    else active.push(c);
  }
  const ordered = [...active, ...cooling];

  let lastErr = null;
  for (let i = 0; i < ordered.length; i++) {
    const { label, cooldownKey, model } = ordered[i];
    const runnable =
      tools.length > 0 && typeof model.bindTools === "function"
        ? model.bindTools(tools)
        : model;

    let timer;
    try {
      const response = await Promise.race([
        runnable.invoke(messages),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`LLM call (${label}) timed out after ${timeoutMs}ms`));
          }, timeoutMs);
        }),
      ]);
      clearTimeout(timer);
      if (cooldownKey) rateLimitCooldowns.delete(cooldownKey);
      return { response, modelUsed: label, usedFallback: i > 0 };
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const rateLimited = isRateLimitError(err);
      if (rateLimited && cooldownKey) {
        rateLimitCooldowns.set(cooldownKey, Date.now() + COOLDOWN_MS);
      }

      await logEvent({
        actor: auth.userId || auth.role || "system",
        role: auth.role || "system",
        action: rateLimited ? "llm:rate_limit_switch" : "llm:invoke_failed",
        source: label,
        input: { messageCount: messages.length, attempt: i + 1 },
        output: {
          rateLimited,
          message: err?.message || "LLM error",
        },
        status: "error",
      });
    }
  }

  throw new AppError(
    502,
    "LLM_UNAVAILABLE",
    `All configured AI models failed: ${lastErr?.message || "Unknown error"}`,
  );
}
