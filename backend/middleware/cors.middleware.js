import { env } from "../config/env.js";

const DEFAULT_ORIGINS = new Set([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "https://aquavern.com",
  "https://www.aquavern.com",
  "https://backend.aquavern.com",
  "https://alvashackathon.onrender.com",
]);

/** Allow frontend origins (and custom CORS_ORIGINS) with x-role and x-user-id headers. */
export function corsMiddleware(req, res, next) {
  const origin = req.headers.origin;
  const allowed =
    env.corsOrigins.includes("*") ||
    (origin && (DEFAULT_ORIGINS.has(origin) || env.corsOrigins.includes(origin)));

  if (origin && (allowed || env.corsOrigins.length === 0)) {
    // Allow configured/default origins, or *.onrender.com / *.vercel.app frontend URLs
    if (
      allowed ||
      /^https:\/\/[a-z0-9-]+\.(onrender\.com|vercel\.app)$/i.test(origin)
    ) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
  }

  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, x-role, x-user-id",
  );
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  return next();
}
