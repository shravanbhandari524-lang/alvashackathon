import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BOT_ROOT = path.resolve(__dirname, "..");
const BACKEND_ROOT = path.resolve(BOT_ROOT, "..");
const DEFAULT_ENV_PATH = path.join(BOT_ROOT, ".env");
const BACKEND_ENV_PATH = path.join(BACKEND_ROOT, ".env");

const BooleanFlagSchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .default("false")
  .transform((val) => {
    if (typeof val === "boolean") return val;
    const normalized = String(val || "").trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  });

const EnvSchema = z.object({
  TELEGRAM_BOT_TOKEN: z
    .string()
    .optional()
    .default("")
    // Bot tokens never contain whitespace; strip stray spaces picked up when pasting
    // into .env (including spaces in the middle, which .trim() cannot remove).
    .transform((v) => String(v ?? "").replace(/\s+/g, ""))
    .pipe(z.string().min(1, "TELEGRAM_BOT_TOKEN is missing or empty")),
  BACKEND_BASE_URL: z
    .string()
    .trim()
    .optional()
    .default("http://localhost:8080")
    .transform((v) => (v || "http://localhost:8080").replace(/\/+$/, ""))
    .pipe(z.string().url("BACKEND_BASE_URL must be a valid URL")),
  BOT_MOCK: BooleanFlagSchema,
  FRONTEND_BASE_URL: z
    .string()
    .trim()
    .optional()
    .default("http://localhost:3000")
    .transform((v) => (v || "http://localhost:3000").replace(/\/+$/, ""))
    .pipe(z.string().url("FRONTEND_BASE_URL must be a valid URL")),
});

/**
 * Redacts the Telegram bot token or Bearer secrets from log strings.
 */
export function redactSecret(text, token) {
  let out = String(text ?? "");
  if (token && token.length > 4) {
    out = out.split(token).join("[REDACTED_BOT_TOKEN]");
  }
  out = out.replace(/bot\d+:[A-Za-z0-9_-]{15,}/g, "bot[REDACTED]");
  out = out.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
  return out;
}

/**
 * Loads backend/.env and telegram-bot/.env if present (when reading process.env)
 * and validates runtime configuration with Zod.
 */
export function loadConfig({ envPath = DEFAULT_ENV_PATH, env = process.env, overrides = {} } = {}) {
  if (env === process.env) {
    if (fs.existsSync(BACKEND_ENV_PATH)) {
      dotenv.config({ path: BACKEND_ENV_PATH, quiet: true });
    }
    if (envPath && fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, quiet: true });
    }
  } else if (envPath && envPath !== DEFAULT_ENV_PATH && fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, quiet: true });
  }

  const raw = {
    TELEGRAM_BOT_TOKEN: overrides.TELEGRAM_BOT_TOKEN ?? env.TELEGRAM_BOT_TOKEN,
    BACKEND_BASE_URL: overrides.BACKEND_BASE_URL ?? env.BACKEND_BASE_URL,
    BOT_MOCK: overrides.BOT_MOCK ?? env.BOT_MOCK,
    FRONTEND_BASE_URL: overrides.FRONTEND_BASE_URL ?? env.FRONTEND_BASE_URL,
  };

  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".") || "env"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid telegram-bot configuration: ${issues}`);
  }

  return Object.freeze({
    telegramBotToken: parsed.data.TELEGRAM_BOT_TOKEN,
    backendBaseUrl: parsed.data.BACKEND_BASE_URL,
    botMock: parsed.data.BOT_MOCK,
    frontendBaseUrl: parsed.data.FRONTEND_BASE_URL,
    dataDir: path.join(BOT_ROOT, "data"),
  });
}
