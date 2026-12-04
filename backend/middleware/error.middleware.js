import { ZodError } from "zod";
import { logEvent } from "../audit/logger.js";

/** Typed application error serialized as { error: { code, message } }. */
export class AppError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) return;

  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message },
    });
  }

  if (err instanceof ZodError) {
    const message = err.issues
      .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
      .join("; ");
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR", message },
    });
  }

  if (err?.type === "entity.too.large") {
    return res.status(413).json({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body exceeds maximum allowed size",
      },
    });
  }

  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: { code: "INVALID_JSON", message: "Request body is not valid JSON" },
    });
  }

  logEvent({
    actor: req.user?.id || req.auth?.userId || "anonymous",
    role: req.user?.role || req.auth?.role || "unknown",
    action: "http_error",
    source: `${req.method} ${req.originalUrl}`,
    input: { query: req.query },
    output: { message: err?.message || "Unexpected error" },
    status: "error",
  }).catch(() => {});

  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Something went wrong on the server. Please try again.",
    },
  });
}
