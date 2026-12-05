import { EventEmitter } from "node:events";
import supabase from "./db.js";
import { refreshIndex } from "../tools/match.js";

const WATCHED_TABLES = [
  "orders",
  "transactions",
  "products",
  "product_alias",
  "complaints",
  "returns",
  "approvals",
  "users",
];

const dbChangeEmitter = new EventEmitter();
dbChangeEmitter.setMaxListeners(50);

let activeChannel = null;

/** Subscribe to live database table change events (returns unsubscribe fn). */
export function subscribeDbChanges(listener) {
  dbChangeEmitter.on("db_change", listener);
  return () => dbChangeEmitter.off("db_change", listener);
}

/** Emit a structured database change notification to SSE subscribers. */
export function emitDbChange({
  table,
  eventType = "UPDATE",
  recordId = null,
  source = "backend",
} = {}) {
  const payload = {
    table: String(table || "unknown"),
    eventType: String(eventType || "UPDATE").toUpperCase(),
    recordId: recordId ? String(recordId) : null,
    source: String(source || "backend"),
    timestamp: new Date().toISOString(),
  };
  dbChangeEmitter.emit("db_change", payload);
  return payload;
}

/**
 * Subscribe to Supabase Realtime postgres_changes on core operations tables so
 * direct SQL / dashboard / external database edits reach connected admin clients.
 */
export function startSupabaseRealtime() {
  if (activeChannel) return activeChannel;

  try {
    let channel = supabase.channel("vendora-admin-db-sync");

    for (const table of WATCHED_TABLES) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        (payload) => {
          const eventType = payload?.eventType || "UPDATE";
          const recordId = payload?.new?.id || payload?.old?.id || null;
          if (table === "products" || table === "product_alias") {
            refreshIndex();
          }
          emitDbChange({
            table,
            eventType,
            recordId,
            source: "supabase_realtime",
          });
        },
      );
    }

    channel.subscribe((status, err) => {
      if (status === "SUBSCRIBED") {
        console.log("[realtime] Subscribed to Supabase postgres_changes");
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn(
          `[realtime] Subscription status ${status}${err?.message ? `: ${err.message}` : ""}`,
        );
      }
    });

    activeChannel = channel;
    return channel;
  } catch (err) {
    console.warn("[realtime] Failed to initialize Supabase Realtime:", err?.message || err);
    return null;
  }
}

export async function stopSupabaseRealtime() {
  if (!activeChannel) return;
  const ch = activeChannel;
  activeChannel = null;
  try {
    await supabase.removeChannel(ch);
  } catch {
    // best effort cleanup
  }
}
