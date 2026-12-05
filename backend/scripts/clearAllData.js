// clearAllData.js -> Clear all transactional/operational data for a fresh test run.
// Usage:
//   node ./scripts/clearAllData.js          # clears orders, tx, complaints, returns, approvals, notifications, summaries, chats, audit & local logs (keeps users, catalog & policy RAG)
//   node ./scripts/clearAllData.js --all    # also clears product_alias, products & customer users (keeps default admin row & policy RAG)
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import supabase from "../db/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGS_DIR = path.resolve(__dirname, "../logs");
const INVOICES_DIR = path.join(LOGS_DIR, "invoices");
const NIL_UUID = "00000000-0000-0000-0000-000000000000";
const includeAll = process.argv.includes("--all");

async function clearSupabaseTable(table, { key = "id", excludeFilter = null } = {}) {
  let query = supabase.from(table).delete();
  if (excludeFilter) {
    query = excludeFilter(query);
  } else {
    query = query.neq(key, key === "id" ? NIL_UUID : "__never__");
  }
  const { error, count } = await query.select(key, { count: "exact", head: true });
  if (error) {
    if (/does not exist|schema cache|42P01|PGRST205/i.test(error.message || "")) {
      console.log(`- skipped ${table} (table not created in Supabase yet)`);
      return;
    }
    throw new Error(`Failed clearing ${table}: ${error.message}`);
  }
  console.log(`✓ cleared ${table}${Number.isInteger(count) ? ` (${count} rows)` : ""}`);
}

async function clearLocalFiles() {
  await fs.mkdir(LOGS_DIR, { recursive: true });
  await fs.writeFile(
    path.join(LOGS_DIR, "ops_fallback.json"),
    JSON.stringify(
      {
        complaints: [],
        returns: [],
        approvals: [],
        chat_sessions: {},
        admin_chat_history: [],
        customer_chat_history: [],
      },
      null,
      2,
    ),
    "utf8",
  );
  await fs.writeFile(
    path.join(LOGS_DIR, "notifications_fallback.json"),
    JSON.stringify({ notifications: [], push_subscriptions: [] }, null, 2),
    "utf8",
  );
  await fs.writeFile(
    path.join(LOGS_DIR, "daily_summaries_fallback.json"),
    JSON.stringify({}, null, 2),
    "utf8",
  );
  await fs.writeFile(
    path.join(LOGS_DIR, "alerts_state.json"),
    JSON.stringify({}, null, 2),
    "utf8",
  );
  await fs.writeFile(
    path.join(LOGS_DIR, "order_fulfillment_fallback.json"),
    JSON.stringify({}, null, 2),
    "utf8",
  );
  await fs.writeFile(env.auditLogFile, "", "utf8");

  try {
    const files = await fs.readdir(INVOICES_DIR);
    for (const f of files) {
      if (f.endsWith(".pdf")) {
        await fs.rm(path.join(INVOICES_DIR, f), { force: true });
      }
    }
    console.log(`✓ cleared local fallback logs & ${files.filter((f) => f.endsWith(".pdf")).length} invoice PDF(s)`);
  } catch {
    console.log("✓ cleared local fallback logs");
  }
}

async function main() {
  console.log(
    includeAll
      ? "Clearing ALL operational + catalog + customer data (keeping admin & RAG policies)..."
      : "Clearing all operational activity data (keeping users, catalog & RAG policies)...",
  );

  // FK-safe child-to-parent order
  await clearSupabaseTable("notifications");
  await clearSupabaseTable("push_subscriptions");
  await clearSupabaseTable("daily_summaries", {
    key: "date",
    excludeFilter: (q) => q.neq("date", "1900-01-01"),
  });
  await clearSupabaseTable("admin_chat_history");
  await clearSupabaseTable("customer_chat_history");
  await clearSupabaseTable("chat_messages");
  await clearSupabaseTable("chat_sessions", { key: "session_id" });
  await clearSupabaseTable("returns");
  await clearSupabaseTable("complaints");
  await clearSupabaseTable("approvals");
  await clearSupabaseTable("transactions");
  await clearSupabaseTable("orders");
  await clearSupabaseTable("audit_events");

  if (includeAll) {
    await clearSupabaseTable("product_alias");
    await clearSupabaseTable("products");
    await clearSupabaseTable("users", {
      excludeFilter: (q) => q.neq("role", "admin"),
    });
  }

  await clearLocalFiles();
  console.log("\nDone! Fresh clean state ready for testing.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Clear failed:", err.message || err);
  process.exit(1);
});
