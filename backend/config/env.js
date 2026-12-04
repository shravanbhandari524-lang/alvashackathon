import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, "../.env");

dotenv.config({ path: envPath });

const EnvSchema = z
  .object({
    NODE_ENV: z.string().optional().default("development"),
    PORT: z.coerce.number().int().positive().default(8080),
    FRONTEND_URL: z.string().optional(),
    CORS_ORIGINS: z.string().optional(),
    REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
    DB_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
    MAX_BODY_SIZE: z.string().optional().default("64kb"),
    MAX_CHAT_MESSAGE_CHARS: z.coerce.number().int().positive().default(1000),
    RATE_LIMIT_CHAT_PER_MIN: z.coerce.number().int().positive().default(20),
    RATE_LIMIT_PAYMENTS_PER_MIN: z.coerce.number().int().positive().default(10),
    RATE_LIMIT_AUTH_PER_MIN: z.coerce.number().int().positive().default(10),
    DAILY_CHAT_LIMIT: z.coerce.number().int().positive().default(100),
    PENDING_ORDER_EXPIRY_MINUTES: z.coerce.number().int().positive().default(30),
    SKIP_STARTUP_ENV_CHECK: z.string().optional(),
    AUTH_JWT_SECRET: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    GOOGLE_REDIRECT_URI: z.string().optional(),
    ADMIN_DEFAULT_EMAIL: z.string().optional().default("owner@ashatraders.in"),
    ADMIN_DEFAULT_PASSWORD: z.string().optional(),
    SUPABASE_URL: z.string().url("SUPABASE_URL must be a valid URL"),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
    SUPABASE_SECRET_KEY: z.string().min(1).optional(),
    LLM_PROVIDER: z.string().min(1, "LLM_PROVIDER is required").optional(),
    LLM_API_KEY: z.string().min(1, "LLM_API_KEY is required").optional(),
    LLM_MODEL: z.string().min(1, "LLM_MODEL is required").optional(),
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
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().optional(),
    DAILY_SUMMARY_CRON: z.string().optional().default("0 21 * * *"),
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

    if (data.SKIP_STARTUP_ENV_CHECK !== "true") {
      for (const reqKey of [
        "LLM_PROVIDER",
        "LLM_API_KEY",
        "LLM_MODEL",
        "EMBEDDING_API_KEY",
        "RAZORPAY_KEY_ID",
        "RAZORPAY_KEY_SECRET",
      ]) {
        if (!data[reqKey] || !String(data[reqKey]).trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [reqKey],
            message: `${reqKey} is required on startup`,
          });
        }
      }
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

if (raw.NODE_ENV === "production" && process.env.NEXT_PUBLIC_USE_MOCKS === "true") {
  console.warn(
    "[startup-warning] NEXT_PUBLIC_USE_MOCKS=true is set while NODE_ENV=production. Disable mocks for live runs.",
  );
}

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
  nodeEnv: raw.NODE_ENV,
  port: raw.PORT,
  frontendUrl: (raw.FRONTEND_URL || "").trim().replace(/\/+$/, ""),
  corsOrigins: [
    ...(raw.CORS_ORIGINS || "")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean),
    ...((raw.FRONTEND_URL || "").trim()
      ? [raw.FRONTEND_URL.trim().replace(/\/+$/, "")]
      : []),
  ],
  requestTimeoutMs: raw.REQUEST_TIMEOUT_MS,
  dbTimeoutMs: raw.DB_TIMEOUT_MS,
  maxBodySize: raw.MAX_BODY_SIZE,
  maxChatMessageChars: raw.MAX_CHAT_MESSAGE_CHARS,
  rateLimitChatPerMin: raw.RATE_LIMIT_CHAT_PER_MIN,
  rateLimitPaymentsPerMin: raw.RATE_LIMIT_PAYMENTS_PER_MIN,
  rateLimitAuthPerMin: raw.RATE_LIMIT_AUTH_PER_MIN,
  dailyChatLimit: raw.DAILY_CHAT_LIMIT,
  pendingOrderExpiryMinutes: raw.PENDING_ORDER_EXPIRY_MINUTES,
  authJwtSecret:
    (raw.AUTH_JWT_SECRET || "").trim() ||
    `${raw.SUPABASE_SERVICE_ROLE_KEY || raw.SUPABASE_SECRET_KEY}::ops-copilot-jwt`,
  hasExplicitAuthJwtSecret: Boolean((raw.AUTH_JWT_SECRET || "").trim()),
  googleClientId: (raw.GOOGLE_CLIENT_ID || "").trim(),
  googleClientSecret: (raw.GOOGLE_CLIENT_SECRET || "").trim(),
  googleRedirectUri: (raw.GOOGLE_REDIRECT_URI || "").trim(),
  adminDefaultEmail: String(raw.ADMIN_DEFAULT_EMAIL || "owner@ashatraders.in").trim().toLowerCase(),
  adminDefaultPassword: raw.ADMIN_DEFAULT_PASSWORD || "",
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
  vapidPublicKey: (raw.VAPID_PUBLIC_KEY || "").trim(),
  vapidPrivateKey: (raw.VAPID_PRIVATE_KEY || "").trim(),
  vapidSubject: (raw.VAPID_SUBJECT || "mailto:owner@ashatraders.in").trim(),
  dailySummaryCron: (raw.DAILY_SUMMARY_CRON || "0 21 * * *").trim(),
  auditLogFile:
    raw.AUDIT_LOG_FILE || path.resolve(__dirname, "../logs/audit.jsonl"),
  manualBaselineSeconds: raw.MANUAL_BASELINE_SECONDS,
};
