import { env } from "../config/env.js";

const DEV_ORIGINS = new Set([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const DEFAULT_PROD_ORIGINS = new Set([
  "https://alvashackathon-frontend.vercel.app",
  "https://aquavern.com",
  "https://www.aquavern.com",
]);

function normalizeOrigin(origin) {
  return String(origin || "").trim().replace(/\/+$/, "");
}

/**
 * Strict CORS middleware: allows configured FRONTEND_URL / CORS_ORIGINS,
 * plus known frontend domains (or localhost in non-production).
 */
export function corsMiddleware(req, res, next) {
  const origin = normalizeOrigin(req.headers.origin);
  if (origin) {
    const hasConfigured = env.corsOrigins.length > 0;
    const isConfigured = env.corsOrigins.includes(origin);
    const isDevLocal = env.nodeEnv !== "production" && DEV_ORIGINS.has(origin);
    const isDefaultProd = !hasConfigured && DEFAULT_PROD_ORIGINS.has(origin);

    if (isConfigured || isDevLocal || isDefaultProd) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
  }

  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization",
  );
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  return next();
}
