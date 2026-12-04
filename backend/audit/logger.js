import fs from "node:fs/promises";
import path from "node:path";
import supabase from "../db/db.js";
import { env } from "../config/env.js";

const SECRET_KEY_RE = /secret|key|token|password|auth|signature/i;
const SECRET_VAL_RE = /^(rzp_test_|rzp_live_|sk-|ls__|eyJ[A-Za-z0-9_-]+\.)/;

let auditTableAvailable = null; // null = unknown, true/false cached after probe

/** Recursively redact secret-looking fields and values before logging. */
export function redactSecrets(value, depth = 0) {
  if (depth > 5) return "[Truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    if (SECRET_VAL_RE.test(value)) return "[REDACTED]";
    return value.length > 500 ? `${value.slice(0, 500)}...` : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactSecrets(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEY_RE.test(k) ? "[REDACTED]" : redactSecrets(v, depth + 1);
    }
    return out;
  }
  return value;
}

/** Return non-secret LangSmith configuration status. */
export function getLangSmithConfig() {
  return {
    enabled: Boolean(env.langsmithApiKey && env.langsmithTracing),
    configured: Boolean(env.langsmithApiKey),
    project: env.langsmithProject,
  };
}

/**
 * Write an audit event to local JSONL log + console, and best-effort to Supabase
 * audit_events when the table exists. Never throws to callers.
 */
export async function logEvent({
  actor = "system",
  role = "system",
  action,
  source = "backend",
  input = null,
  output = null,
  status = "ok",
}) {
  const entry = {
    timestamp: new Date().toISOString(),
    actor: String(actor || "anonymous"),
    role: String(role || "system"),
    action: String(action || "unknown"),
    source: String(source || "backend"),
    input_summary: redactSecrets(input),
    output_summary: redactSecrets(output),
    status: String(status || "ok"),
  };

  try {
    await fs.mkdir(path.dirname(env.auditLogFile), { recursive: true });
    await fs.appendFile(env.auditLogFile, `${JSON.stringify(entry)}\n`, "utf8");
  } catch (err) {
    console.error("[audit] file write failed:", err.message);
  }

  if (auditTableAvailable !== false) {
    try {
      const { error } = await supabase.from("audit_events").insert({
        created_at: entry.timestamp,
        actor: entry.actor,
        role: entry.role,
        action: entry.action,
        source: entry.source,
        input_summary: entry.input_summary,
        output_summary: entry.output_summary,
        status: entry.status,
      });
      if (error) {
        if (
          error.code === "42P01" ||
          error.code === "PGRST205" ||
          /audit_events/i.test(error.message)
        ) {
          auditTableAvailable = false;
        } else {
          console.error("[audit] db insert error:", error.message);
        }
      } else {
        auditTableAvailable = true;
      }
    } catch (err) {
      console.error("[audit] db insert exception:", err.message);
    }
  }

  return entry;
}
