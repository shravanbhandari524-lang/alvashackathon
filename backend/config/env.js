import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, "../.env");

dotenv.config({ path: envPath });

const EnvSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(8080),
    CORS_ORIGINS: z.string().optional(),
    REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
    DB_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
    SUPABASE_URL: z.string().url("SUPABASE_URL must be a valid URL"),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
    SUPABASE_SECRET_KEY: z.string().min(1).optional(),
    LLM_PROVIDER: z.string().optional(),
    LLM_API_KEY: z.string().optional(),
    LLM_MODEL: z.string().optional(),
    FALLBACK_LLM_PROVIDER: z.string().optional(),
    FALLBACK_LLM_API_KEY: z.string().optional(),
    FALLBACK_LLM_MODEL: z.string().optional(),
    FALLBACK1_API_KEY: z.string().optional(),
    FALLBACK2_API_KEY: z.string().optional(),
    FALLBACK3_API_KEY: z.string().optional(),
    FALLBACK_LLM_API_KEYS: z.string().optional(),
    RATE_LIMIT_FALLBACK_MODEL: z.string().optional(),
    EMBEDDING_API_KEY: z.string().optional(),
    EMBEDDING_MODEL: z.string().optional(),
    LANGSMITH_API_KEY: z.string().optional(),
    LANGSMITH_PROJECT: z.string().optional(),
    LANGSMITH_TRACING: z.string().optional(),
    AUDIT_LOG_FILE: z.string().optional(),
    MANUAL_BASELINE_SECONDS: z.coerce.number().positive().default(180),
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.SUPABASE_SERVICE_ROLE_KEY && !data.SUPABASE_SECRET_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SUPABASE_SERVICE_ROLE_KEY"],
        message:
          "Either SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY is required",
      });
    }
  });

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `- ${i.path.join(".") || "env"}: ${i.message}`)
    .join("\n");
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

const raw = parsed.data;

const fallbackLlmKeys = [
  ...new Set(
    [
      raw.FALLBACK_LLM_API_KEY,
      raw.FALLBACK1_API_KEY,
      raw.FALLBACK2_API_KEY,
      raw.FALLBACK3_API_KEY,
      ...(raw.FALLBACK_LLM_API_KEYS || "").split(",").map((s) => s.trim()),
    ].filter((k) => Boolean(k) && k !== raw.LLM_API_KEY),
  ),
];

/** Validated, secret-safe runtime configuration. */
export const env = {
  port: raw.PORT,
  corsOrigins: (raw.CORS_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  requestTimeoutMs: raw.REQUEST_TIMEOUT_MS,
  dbTimeoutMs: raw.DB_TIMEOUT_MS,
  supabaseUrl: raw.SUPABASE_URL,
  supabaseKey: raw.SUPABASE_SERVICE_ROLE_KEY || raw.SUPABASE_SECRET_KEY,
  embeddingApiKey: raw.EMBEDDING_API_KEY || "",
  embeddingModel: raw.EMBEDDING_MODEL || "embed-v5.0-fast",
  llmProvider: raw.LLM_PROVIDER || "",
  llmApiKey: raw.LLM_API_KEY || "",
  llmModel: raw.LLM_MODEL || "",
  fallbackLlmProvider: raw.FALLBACK_LLM_PROVIDER || "",
  fallbackLlmApiKey: raw.FALLBACK_LLM_API_KEY || "",
  fallbackLlmModel: raw.FALLBACK_LLM_MODEL || "",
  fallbackLlmKeys,
  rateLimitFallbackModel: raw.RATE_LIMIT_FALLBACK_MODEL || "",
  langsmithApiKey: raw.LANGSMITH_API_KEY || "",
  langsmithProject: raw.LANGSMITH_PROJECT || "ops-copilot",
  langsmithTracing: raw.LANGSMITH_TRACING === "true",
  razorpayKeyId: raw.RAZORPAY_KEY_ID || "",
  razorpayKeySecret: raw.RAZORPAY_KEY_SECRET || "",
  razorpayWebhookSecret: raw.RAZORPAY_WEBHOOK_SECRET || "",
  auditLogFile:
    raw.AUDIT_LOG_FILE || path.resolve(__dirname, "../logs/audit.jsonl"),
  manualBaselineSeconds: raw.MANUAL_BASELINE_SECONDS,
};
