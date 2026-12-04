import { z } from "zod";
import { logEvent } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";

const ContextSchema = z.object({
  role: z.enum(["customer", "admin", "system"]).default("system"),
  userId: z.string().nullable().optional().default(null),
});

function formatZodError(err) {
  return err.issues
    .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
    .join("; ");
}

/**
 * Create a standardized agent tool with Zod input/output validation, timeout,
 * limited retry, audit logging, and structured error responses.
 */
export function createTool({
  name,
  inputSchema,
  outputSchema,
  timeoutMs = 8000,
  retries = 1,
  run,
}) {
  async function execute(rawInput = {}, rawContext = {}) {
    const startedAt = Date.now();
    const ctxParsed = ContextSchema.safeParse(rawContext);
    const context = ctxParsed.success
      ? ctxParsed.data
      : { role: "system", userId: null };

    const parsedInput = inputSchema.safeParse(rawInput);
    if (!parsedInput.success) {
      const errObj = {
        code: "VALIDATION_ERROR",
        message: formatZodError(parsedInput.error),
      };
      await logEvent({
        actor: context.userId || "anonymous",
        role: context.role,
        action: `tool:${name}`,
        source: "tool",
        input: rawInput,
        output: errObj,
        status: "error",
      });
      return { ok: false, status: 400, error: errObj };
    }

    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      let timer;
      try {
        const result = await Promise.race([
          Promise.resolve().then(() => run(parsedInput.data, context)),
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              reject(
                new AppError(
                  504,
                  "TOOL_TIMEOUT",
                  `Tool '${name}' timed out after ${timeoutMs}ms`,
                ),
              );
            }, timeoutMs);
          }),
        ]);
        clearTimeout(timer);

        const parsedOutput = outputSchema.safeParse(result);
        if (!parsedOutput.success) {
          const outErr = {
            code: "TOOL_OUTPUT_INVALID",
            message: `Invalid tool output for '${name}': ${formatZodError(parsedOutput.error)}`,
          };
          await logEvent({
            actor: context.userId || "anonymous",
            role: context.role,
            action: `tool:${name}`,
            source: "tool",
            input: parsedInput.data,
            output: outErr,
            status: "error",
          });
          return { ok: false, status: 500, error: outErr };
        }

        await logEvent({
          actor: context.userId || "anonymous",
          role: context.role,
          action: `tool:${name}`,
          source: "tool",
          input: parsedInput.data,
          output: parsedOutput.data,
          status: "ok",
          durationMs: Date.now() - startedAt,
        });

        return { ok: true, status: 200, data: parsedOutput.data };
      } catch (err) {
        clearTimeout(timer);
        lastErr = err;
        const transient =
          err?.code === "DEPENDENCY_TIMEOUT" ||
          err?.code === "TOOL_TIMEOUT" ||
          err?.code === "DEPENDENCY_ERROR";
        if (attempt < retries && transient) {
          await new Promise((r) => setTimeout(r, 100 * (attempt + 1)));
          continue;
        }
        break;
      }
    }

    const status = lastErr instanceof AppError ? lastErr.status : 500;
    const errObj = {
      code: lastErr instanceof AppError ? lastErr.code : "TOOL_ERROR",
      message: lastErr?.message || `Tool '${name}' failed`,
    };
    await logEvent({
      actor: context.userId || "anonymous",
      role: context.role,
      action: `tool:${name}`,
      source: "tool",
      input: parsedInput.data,
      output: errObj,
      status: "error",
    });
    return { ok: false, status, error: errObj };
  }

  /** Invoke the tool and unwrap data or throw AppError (for REST controllers). */
  async function invokeOrThrow(rawInput, rawContext) {
    const res = await execute(rawInput, rawContext);
    if (!res.ok) {
      throw new AppError(res.status || 500, res.error.code, res.error.message);
    }
    return res.data;
  }

  return { name, execute, invokeOrThrow };
}
