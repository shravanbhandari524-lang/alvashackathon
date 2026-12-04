import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { env } from "../config/env.js";
import { logEvent } from "../audit/logger.js";

const dailyUsage = new Map(); // `${istDate}:${userId}` -> count

function getIstDateKey() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function userOrIpKey(req) {
  if (req.user?.id) return `user:${req.user.id}`;
  if (req.auth?.userId) return `user:${req.auth.userId}`;
  return `ip:${ipKeyGenerator(req.ip || "127.0.0.1")}`;
}

function createRateLimitHandler(code, friendlyMessage) {
  return (req, res) => {
    logEvent({
      actor: req.user?.id || req.auth?.userId || "anonymous",
      role: req.user?.role || req.auth?.role || "unknown",
      action: "rate_limit:exceeded",
      source: `${req.method} ${req.originalUrl}`,
      input: { key: userOrIpKey(req) },
      output: { code },
      status: "error",
    }).catch(() => {});

    return res.status(429).json({
      error: {
        code,
        message: friendlyMessage,
      },
    });
  };
}

export function createUserRateLimiter({
  windowMs = 60_000,
  limit = 20,
  message = "Too many requests. Please wait a minute and try again.",
  code = "RATE_LIMITED",
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: userOrIpKey,
    handler: createRateLimitHandler(code, message),
  });
}

export const chatRateLimiter = createUserRateLimiter({
  windowMs: 60_000,
  limit: env.rateLimitChatPerMin,
  message:
    "You are sending chat messages too quickly. Please wait a few seconds before sending another message.",
});

export const paymentRateLimiter = createUserRateLimiter({
  windowMs: 60_000,
  limit: env.rateLimitPaymentsPerMin,
  message:
    "Too many payment attempts in one minute. Please wait briefly and try again.",
});

export const authRateLimiter = createUserRateLimiter({
  windowMs: 60_000,
  limit: env.rateLimitAuthPerMin,
  message:
    "Too many authentication attempts. Please wait a minute and try again.",
});

/**
 * Enforce per-user daily chat message cap to protect free-tier LLM quotas.
 */
export function createDailyChatQuota({ maxPerDay = env.dailyChatLimit } = {}) {
  return (req, res, next) => {
    const dayKey = getIstDateKey();
    const subject = req.user?.id || req.auth?.userId || ipKeyGenerator(req.ip || "127.0.0.1");
    const bucketKey = `${dayKey}:${subject}`;

    // Prune older days opportunistically to keep memory bounded
    if (dailyUsage.size > 5000) {
      for (const k of dailyUsage.keys()) {
        if (!k.startsWith(`${dayKey}:`)) dailyUsage.delete(k);
      }
    }

    const current = dailyUsage.get(bucketKey) || 0;
    if (current >= maxPerDay) {
      logEvent({
        actor: req.user?.id || "anonymous",
        role: req.user?.role || "unknown",
        action: "rate_limit:daily_quota",
        source: "POST /api/chat",
        input: { dayKey, count: current, limit: maxPerDay },
        output: { code: "DAILY_QUOTA_EXCEEDED" },
        status: "error",
      }).catch(() => {});

      return res.status(429).json({
        error: {
          code: "DAILY_QUOTA_EXCEEDED",
          message: `Daily assistant limit (${maxPerDay} messages/day) reached. You can still use the Catalog and Orders pages, or try again tomorrow.`,
        },
      });
    }

    dailyUsage.set(bucketKey, current + 1);
    return next();
  };
}

export const dailyChatQuota = createDailyChatQuota();

export function resetDailyChatQuota() {
  dailyUsage.clear();
}
