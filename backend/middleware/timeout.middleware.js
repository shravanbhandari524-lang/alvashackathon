import { env } from "../config/env.js";

/** Enforce an upper bound on HTTP request duration (skipped for SSE streams). */
export function requestTimeout(timeoutMs = env.requestTimeoutMs) {
  return (req, res, next) => {
    if (req.path.endsWith("/events/stream") || req.path.endsWith("/stream")) {
      return next();
    }

    const effectiveTimeoutMs =
      req.method === "POST" && req.path === "/api/admin/policies"
        ? Math.max(timeoutMs, 25000)
        : timeoutMs;

    const timer = setTimeout(() => {
      if (!res.headersSent) {
        res.status(504).json({
          error: {
            code: "REQUEST_TIMEOUT",
            message: "The request took too long to complete. Please try again.",
          },
        });
      }
    }, effectiveTimeoutMs);

    const clear = () => clearTimeout(timer);
    res.on("finish", clear);
    res.on("close", clear);
    return next();
  };
}
