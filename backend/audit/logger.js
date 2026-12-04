import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import supabase from "../db/db.js";
import { env } from "../config/env.js";
import { parseOptionalIstRange } from "../utils/istDate.js";

const SECRET_KEY_RE = /secret|key|token|password|auth|signature/i;
const SECRET_VAL_RE = /^(rzp_test_|rzp_live_|sk-|ls__|eyJ[A-Za-z0-9_-]+\.)/;

const auditEmitter = new EventEmitter();
auditEmitter.setMaxListeners(50);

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

/** Subscribe to live audit events (returns unsubscribe function). */
export function subscribeAuditEvents(listener) {
  auditEmitter.on("event", listener);
  return () => auditEmitter.off("event", listener);
}

export function toSummaryString(val) {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

/**
 * Write an audit event to local JSONL log + live SSE subscribers, and
 * best-effort to Supabase audit_events when the table exists.
 */
export async function logEvent({
  actor = "system",
  role = "system",
  action,
  source = "backend",
  input = null,
  output = null,
  status = "ok",
  durationMs = null,
}) {
  const safeInput = redactSecrets(input);
  const safeOutput = redactSecrets(output);
  const entry = {
    timestamp: new Date().toISOString(),
    actor: String(actor || "anonymous"),
    role: String(role || "system"),
    action: String(action || "unknown"),
    source: String(source || "backend"),
    input_summary: safeInput,
    output_summary: safeOutput,
    inputSummary: toSummaryString(safeInput),
    outputSummary: toSummaryString(safeOutput),
    status: String(status || "ok"),
    ...(Number.isFinite(durationMs) ? { duration_ms: Math.round(durationMs) } : {}),
  };

  auditEmitter.emit("event", entry);

  try {
    await fs.mkdir(path.dirname(env.auditLogFile), { recursive: true });
    await fs.appendFile(env.auditLogFile, `${JSON.stringify(entry)}\n`, "utf8");
  } catch (err) {
    console.error("[audit] file write failed:", err.message);
  }

  if (auditTableAvailable !== false) {
    try {
      const dbOutput =
        Number.isFinite(durationMs) &&
        safeOutput &&
        typeof safeOutput === "object" &&
        !Array.isArray(safeOutput)
          ? { ...safeOutput, duration_ms: Math.round(durationMs) }
          : safeOutput;

      const { error } = await supabase.from("audit_events").insert({
        created_at: entry.timestamp,
        actor: entry.actor,
        role: entry.role,
        action: entry.action,
        source: entry.source,
        input_summary: entry.input_summary,
        output_summary: dbOutput,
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

/** Read recent audit events from Supabase audit_events (or JSONL fallback). */
export async function listAuditEvents(limit = 50, { from = null, to = null } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const range = parseOptionalIstRange(from, to);

  if (auditTableAvailable !== false) {
    try {
      let query = supabase
        .from("audit_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(safeLimit);
      if (range) {
        query = query.gte("created_at", range.start).lte("created_at", range.end);
      }
      const { data, error } = await query;

      if (!error && Array.isArray(data)) {
        auditTableAvailable = true;
        return data.map((r) => ({
          id: r.id,
          timestamp: r.created_at,
          actor: r.actor,
          role: r.role,
          action: r.action,
          source: r.source,
          input_summary: r.input_summary,
          output_summary: r.output_summary,
          inputSummary: toSummaryString(r.input_summary),
          outputSummary: toSummaryString(r.output_summary),
          status: r.status,
          duration_ms:
            typeof r.output_summary?.duration_ms === "number"
              ? r.output_summary.duration_ms
              : null,
        }));
      }
      if (
        error &&
        (error.code === "42P01" ||
          error.code === "PGRST205" ||
          /audit_events/i.test(error.message))
      ) {
        auditTableAvailable = false;
      }
    } catch {
      // fall through to local file
    }
  }

  try {
    const raw = await fs.readFile(env.auditLogFile, "utf8");
    const lines = raw.trim().split("\n").filter(Boolean);
    const parsed = lines
      .reverse()
      .map((line) => {
        const item = JSON.parse(line);
        return {
          ...item,
          inputSummary: item.inputSummary ?? toSummaryString(item.input_summary),
          outputSummary: item.outputSummary ?? toSummaryString(item.output_summary),
        };
      })
      .filter((item) => {
        if (!range) return true;
        return item.timestamp && item.timestamp >= range.start && item.timestamp <= range.end;
      });
    return parsed.slice(0, safeLimit);
  } catch {
    return [];
  }
}

/** Compute real agent/tool task count and average handling time vs manual baseline. */
export async function computeAuditMetrics() {
  const events = await listAuditEvents(200);
  const agentTasks = events.filter(
    (e) =>
      e.action === "chat:turn" ||
      String(e.action || "").startsWith("tool:") ||
      String(e.action || "").startsWith("order:") ||
      String(e.action || "").startsWith("payment:"),
  );

  const durationsMs = agentTasks
    .map((e) => e.duration_ms)
    .filter((d) => typeof d === "number" && Number.isFinite(d) && d >= 0);

  const avgAgentSeconds =
    durationsMs.length > 0
      ? Number(
          (
            durationsMs.reduce((a, b) => a + b, 0) /
            durationsMs.length /
            1000
          ).toFixed(2),
        )
      : 0;

  const manualBaselineSeconds = env.manualBaselineSeconds;
  const tasksHandled = agentTasks.length;
  const estimatedTimeSavedSeconds = Number(
    Math.max(0, (manualBaselineSeconds - avgAgentSeconds) * tasksHandled).toFixed(2),
  );
  const timeSavedPercent =
    manualBaselineSeconds > 0 && tasksHandled > 0
      ? Number(
          Math.max(
            0,
            ((manualBaselineSeconds - avgAgentSeconds) / manualBaselineSeconds) * 100,
          ).toFixed(1),
        )
      : 0;

  return {
    tasksHandled,
    measuredTimingsCount: durationsMs.length,
    averageAgentSeconds: avgAgentSeconds,
    averageAgentTimeSeconds: avgAgentSeconds,
    manualBaselineSeconds,
    estimatedTimeSavedSeconds,
    timeSavedPercent,
  };
}
