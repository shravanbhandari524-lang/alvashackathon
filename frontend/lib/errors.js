export class ApiError extends Error {
  constructor(code, message, status = 0) {
    super(message || "An unexpected error occurred.");
    this.name = "ApiError";
    this.code = code || "UNKNOWN_ERROR";
    this.message = message || "An unexpected error occurred.";
    this.status = status;
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
    };
  }
}

export function toErrorInfo(error) {
  if (error instanceof ApiError) {
    return {
      code: error.code,
      message: error.message,
    };
  }

  if (error && typeof error === "object") {
    if (error.error && typeof error.error === "object") {
      return {
        code: String(error.error.code || "UNKNOWN_ERROR"),
        message: String(error.error.message || "An unexpected error occurred."),
      };
    }

    if ("code" in error || "message" in error) {
      return {
        code: String(error.code || "UNKNOWN_ERROR"),
        message: String(error.message || "An unexpected error occurred."),
      };
    }
  }

  return {
    code: "UNKNOWN_ERROR",
    message: typeof error === "string" && error ? error : "An unexpected error occurred.",
  };
}
