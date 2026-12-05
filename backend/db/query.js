import { env } from "../config/env.js";
import { AppError } from "../middleware/error.middleware.js";

function isTransientError(err) {
  if (!err) return false;
  if (err.code === "DEPENDENCY_TIMEOUT") return true;
  const msg = String(err.message || "");
  return /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|503|502|504/i.test(msg);
}

/**
 * Run a Supabase/external call with a strict timeout and limited retry on
 * transient failures. Converts failures into typed AppError instances.
 */
export async function runExternal(
  fn,
  {
    label = "supabase",
    timeoutMs = env.dbTimeoutMs,
    retries = 1,
  } = {},
) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    let timer;
    try {
      const result = await Promise.race([
        Promise.resolve().then(() => fn()),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(
              new AppError(
                504,
                "DEPENDENCY_TIMEOUT",
                `${label} timed out after ${timeoutMs}ms`,
              ),
            );
          }, timeoutMs);
        }),
      ]);
      clearTimeout(timer);
      return result;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries && isTransientError(err)) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        continue;
      }
      break;
    }
  }

  if (lastErr instanceof AppError) throw lastErr;
  const errDetail =
    lastErr?.message ||
    lastErr?.error?.description ||
    lastErr?.description ||
    "Unknown error";
  throw new AppError(
    502,
    "DEPENDENCY_ERROR",
    `${label} failed: ${errDetail}`,
  );
}
