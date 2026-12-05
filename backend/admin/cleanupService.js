import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { logEvent } from "../audit/logger.js";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { AppError } from "../middleware/error.middleware.js";
import { isOrdersTableMissing } from "../orders/orderService.js";
import { refreshIndex } from "../tools/match.js";
import { listRows, updateRowById } from "./opsStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NOTIFICATIONS_FALLBACK_FILE = path.resolve(
  __dirname,
  "../logs/notifications_fallback.json",
);
const OPS_FALLBACK_FILE = path.resolve(__dirname, "../logs/ops_fallback.json");

export const CLEANUP_TARGETS = [
  "audit_events",
  "notifications",
  "chat_messages_and_sessions",
  "unpaid_orders",
  "soft_deleted_products",
  "complaints_returns",
];

export const CleanupTargetSchema = z.enum([
  "audit_events",
  "notifications",
  "chat_messages_and_sessions",
  "unpaid_orders",
  "soft_deleted_products",
  "complaints_returns",
]);

export const CleanupRequestSchema = z.object({
  target: CleanupTargetSchema,
  olderThanDays: z.coerce
    .number()
    .int("olderThanDays must be a whole number")
    .min(7, "olderThanDays must be at least 7 days"),
});

function isMissingSchema(error) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    /schema cache|does not exist|column/i.test(error.message || "")
  );
}

function getCutoffIso(olderThanDays) {
  return new Date(Date.now() - olderThanDays * 86_400_000).toISOString();
}

async function readJsonSafe(file, defaultVal) {
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) || defaultVal;
  } catch {
    return defaultVal;
  }
}

async function writeJsonSafe(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}

async function findEligibleUnpaidOrders(cutoffIso) {
  const res = await runExternal(
    () =>
      supabase
        .from("orders")
        .select(
          "id, status, payment_status, razorpay_payment_id, refund_id, total_amount, customer_name, created_at",
        )
        .in("status", ["expired", "cancelled"])
        .lt("created_at", cutoffIso)
        .limit(1000),
    { label: "supabase:cleanup_unpaid_orders_scan" },
  );

  if (res.error) {
    if (isOrdersTableMissing(res.error)) return [];
    throw new AppError(502, "DB_ERROR", res.error.message);
  }

  // Code-level guard: NEVER allow paid or refunded orders, or anything with payment/refund IDs
  return (res.data || []).filter(
    (o) =>
      (o.status === "expired" || o.status === "cancelled") &&
      o.payment_status !== "paid" &&
      o.payment_status !== "refunded" &&
      !o.razorpay_payment_id &&
      !o.refund_id,
  );
}

async function findEligibleSoftDeletedProducts(cutoffIso) {
  const [prodRes, ordersRes, txRes] = await Promise.all([
    runExternal(
      () =>
        supabase
          .from("products")
          .select("id, name, unit, deleted_at, is_deleted")
          .eq("is_deleted", true)
          .limit(500),
      { label: "supabase:cleanup_deleted_products" },
    ),
    runExternal(
      () => supabase.from("orders").select("items").limit(5000),
      { label: "supabase:cleanup_order_product_refs" },
    ),
    runExternal(
      () => supabase.from("transactions").select("product_id").limit(5000),
      { label: "supabase:cleanup_tx_product_refs" },
    ),
  ]);

  if (prodRes.error) throw new AppError(502, "DB_ERROR", prodRes.error.message);

  const referencedIds = new Set();
  for (const row of ordersRes.data || []) {
    for (const item of Array.isArray(row.items) ? row.items : []) {
      if (item?.productId) referencedIds.add(item.productId);
    }
  }
  for (const row of txRes.data || []) {
    if (row?.product_id) referencedIds.add(row.product_id);
  }

  return (prodRes.data || []).filter((p) => {
    if (!p.is_deleted) return false;
    if (referencedIds.has(p.id)) return false;
    if (p.deleted_at && p.deleted_at >= cutoffIso) return false;
    return true;
  });
}

async function scanTarget(target, olderThanDays) {
  const cutoffIso = getCutoffIso(olderThanDays);

  if (target === "audit_events") {
    const dbRes = await runExternal(
      () =>
        supabase
          .from("audit_events")
          .select("id, action, created_at")
          .lt("created_at", cutoffIso)
          .order("created_at", { ascending: true })
          .limit(1000),
      { label: "supabase:cleanup_audit_preview" },
    );

    if (!dbRes.error && Array.isArray(dbRes.data)) {
      return {
        mode: "db",
        count: dbRes.data.length,
        ids: dbRes.data.map((r) => r.id),
        sample: dbRes.data.slice(0, 10).map((r) => ({
          id: r.id,
          label: r.action,
          createdAt: r.created_at,
        })),
      };
    }

    try {
      const raw = await fs.readFile(env.auditLogFile, "utf8");
      const lines = raw.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
      const old = lines.filter((e) => e.timestamp && e.timestamp < cutoffIso);
      return {
        mode: "file",
        count: old.length,
        sample: old.slice(0, 10).map((e) => ({
          label: e.action,
          createdAt: e.timestamp,
        })),
      };
    } catch {
      return { mode: "file", count: 0, sample: [] };
    }
  }

  if (target === "notifications") {
    const dbRes = await runExternal(
      () =>
        supabase
          .from("notifications")
          .select("id, title, type, read_at, created_at")
          .not("read_at", "is", null)
          .lt("created_at", cutoffIso)
          .limit(1000),
      { label: "supabase:cleanup_notifications_preview" },
    );
    if (!dbRes.error && Array.isArray(dbRes.data)) {
      return {
        mode: "db",
        count: dbRes.data.length,
        ids: dbRes.data.map((r) => r.id),
        sample: dbRes.data.slice(0, 10).map((r) => ({
          id: r.id,
          label: r.title,
          createdAt: r.created_at,
        })),
      };
    }
    const state = await readJsonSafe(NOTIFICATIONS_FALLBACK_FILE, { notifications: [] });
    const oldRead = (state.notifications || []).filter(
      (n) => Boolean(n.read_at) && n.created_at && n.created_at < cutoffIso,
    );
    return {
      mode: "fallback",
      count: oldRead.length,
      ids: oldRead.map((n) => n.id),
      sample: oldRead.slice(0, 10).map((n) => ({
        id: n.id,
        label: n.title,
        createdAt: n.created_at,
      })),
    };
  }

  if (target === "chat_messages_and_sessions") {
    const [msgRes, sessRes, adminHistRes, custHistRes] = await Promise.all([
      runExternal(
        () =>
          supabase
            .from("chat_messages")
            .select("id, session_id, created_at")
            .lt("created_at", cutoffIso)
            .limit(1000),
        { label: "supabase:cleanup_chat_messages_preview" },
      ),
      runExternal(
        () =>
          supabase
            .from("chat_sessions")
            .select("session_id, updated_at")
            .lt("updated_at", cutoffIso)
            .limit(1000),
        { label: "supabase:cleanup_chat_sessions_preview" },
      ),
      runExternal(
        () =>
          supabase
            .from("admin_chat_history")
            .select("id, session_id, created_at")
            .lt("created_at", cutoffIso)
            .limit(1000),
        { label: "supabase:cleanup_admin_chat_history_preview" },
      ),
      runExternal(
        () =>
          supabase
            .from("customer_chat_history")
            .select("id, session_id, created_at")
            .lt("created_at", cutoffIso)
            .limit(1000),
        { label: "supabase:cleanup_customer_chat_history_preview" },
      ),
    ]);

    if (!sessRes.error) {
      const msgCount = msgRes.error ? 0 : (msgRes.data || []).length;
      const adminHistIds = adminHistRes.error ? [] : (adminHistRes.data || []).map((r) => r.id);
      const custHistIds = custHistRes.error ? [] : (custHistRes.data || []).map((r) => r.id);
      const sessions = sessRes.data || [];
      return {
        mode: "db",
        count: msgCount + sessions.length + adminHistIds.length + custHistIds.length,
        messageIds: (msgRes.data || []).map((m) => m.id),
        adminHistoryIds: adminHistIds,
        customerHistoryIds: custHistIds,
        sessionIds: sessions.map((s) => s.session_id),
        sample: sessions.slice(0, 10).map((s) => ({
          id: s.session_id,
          label: `Chat session (${s.session_id.slice(0, 12)})`,
          createdAt: s.updated_at,
        })),
      };
    }

    const fallback = await readJsonSafe(OPS_FALLBACK_FILE, {
      chat_sessions: {},
      admin_chat_history: [],
      customer_chat_history: [],
    });
    const entries = Object.values(fallback.chat_sessions || {}).filter(
      (s) => s.updated_at && s.updated_at < cutoffIso,
    );
    const adminOld = (fallback.admin_chat_history || []).filter(
      (r) => r.created_at && r.created_at < cutoffIso,
    );
    const custOld = (fallback.customer_chat_history || []).filter(
      (r) => r.created_at && r.created_at < cutoffIso,
    );
    return {
      mode: "fallback",
      count: entries.length + adminOld.length + custOld.length,
      sessionIds: entries.map((s) => s.session_id),
      adminHistoryIds: adminOld.map((r) => r.id),
      customerHistoryIds: custOld.map((r) => r.id),
      sample: entries.slice(0, 10).map((s) => ({
        id: s.session_id,
        label: `Chat session`,
        createdAt: s.updated_at,
      })),
    };
  }

  if (target === "unpaid_orders") {
    const eligible = await findEligibleUnpaidOrders(cutoffIso);
    return {
      mode: "db",
      count: eligible.length,
      ids: eligible.map((o) => o.id),
      sample: eligible.slice(0, 10).map((o) => ({
        id: o.id,
        label: `${o.customer_name || "Customer"} · ${o.status}`,
        createdAt: o.created_at,
      })),
    };
  }

  if (target === "soft_deleted_products") {
    const eligible = await findEligibleSoftDeletedProducts(cutoffIso);
    return {
      mode: "db",
      count: eligible.length,
      ids: eligible.map((p) => p.id),
      sample: eligible.slice(0, 10).map((p) => ({
        id: p.id,
        label: p.name,
        createdAt: p.deleted_at || null,
      })),
    };
  }

  if (target === "complaints_returns") {
    const [complaints, returns] = await Promise.all([
      listRows("complaints", { limit: 1000 }),
      listRows("returns", { limit: 1000 }),
    ]);
    const oldComplaints = complaints.filter(
      (c) => !c.archived_at && c.created_at && c.created_at < cutoffIso,
    );
    const oldReturns = returns.filter(
      (r) => !r.archived_at && r.created_at && r.created_at < cutoffIso,
    );
    const combined = [
      ...oldComplaints.map((c) => ({
        table: "complaints",
        id: c.id,
        label: `Complaint: ${c.item_name}`,
        createdAt: c.created_at,
      })),
      ...oldReturns.map((r) => ({
        table: "returns",
        id: r.id,
        label: `Return: ${r.item_name || r.kind}`,
        createdAt: r.created_at,
      })),
    ];
    return {
      mode: "archive",
      complaintIds: oldComplaints.map((c) => c.id),
      returnIds: oldReturns.map((r) => r.id),
      count: combined.length,
      sample: combined.slice(0, 10).map(({ id, label, createdAt }) => ({
        id,
        label,
        createdAt,
      })),
    };
  }

  throw new AppError(400, "INVALID_CLEANUP_TARGET", `Target '${target}' is not allowed`);
}

export async function previewCleanup({ target, olderThanDays }) {
  const parsed = CleanupRequestSchema.parse({ target, olderThanDays });
  const scan = await scanTarget(parsed.target, parsed.olderThanDays);
  return {
    target: parsed.target,
    olderThanDays: parsed.olderThanDays,
    count: scan.count,
    sample: scan.sample || [],
  };
}

export async function runCleanup({
  target,
  olderThanDays,
  confirmed,
  actor = "admin",
}) {
  const parsed = CleanupRequestSchema.parse({ target, olderThanDays });
  if (confirmed !== true) {
    throw new AppError(
      400,
      "CONFIRMATION_REQUIRED",
      "Running data cleanup requires explicit confirmation (confirmed: true)",
    );
  }

  const cutoffIso = getCutoffIso(parsed.olderThanDays);
  const scan = await scanTarget(parsed.target, parsed.olderThanDays);
  let affected = 0;

  if (parsed.target === "audit_events") {
    if (scan.mode === "db" && scan.ids?.length > 0) {
      const { error } = await runExternal(
        () => supabase.from("audit_events").delete().in("id", scan.ids),
        { label: "supabase:cleanup_audit_delete" },
      );
      if (error) throw new AppError(502, "DB_ERROR", error.message);
      affected = scan.ids.length;
    } else if (scan.mode === "file") {
      try {
        const raw = await fs.readFile(env.auditLogFile, "utf8");
        const lines = raw.trim().split("\n").filter(Boolean);
        const kept = [];
        for (const l of lines) {
          const item = JSON.parse(l);
          if (!item.timestamp || item.timestamp >= cutoffIso) {
            kept.push(l);
          } else {
            affected++;
          }
        }
        await fs.writeFile(
          env.auditLogFile,
          kept.length ? `${kept.join("\n")}\n` : "",
          "utf8",
        );
      } catch {
        affected = 0;
      }
    }
  } else if (parsed.target === "notifications") {
    if (scan.mode === "db" && scan.ids?.length > 0) {
      const { error } = await runExternal(
        () =>
          supabase
            .from("notifications")
            .delete()
            .in("id", scan.ids)
            .not("read_at", "is", null),
        { label: "supabase:cleanup_notifications_delete" },
      );
      if (error) throw new AppError(502, "DB_ERROR", error.message);
      affected = scan.ids.length;
    } else if (scan.mode === "fallback" && scan.ids?.length > 0) {
      const idSet = new Set(scan.ids);
      const state = await readJsonSafe(NOTIFICATIONS_FALLBACK_FILE, {
        notifications: [],
        push_subscriptions: [],
      });
      const before = state.notifications.length;
      state.notifications = state.notifications.filter(
        (n) => !(idSet.has(n.id) && Boolean(n.read_at)),
      );
      affected = before - state.notifications.length;
      await writeJsonSafe(NOTIFICATIONS_FALLBACK_FILE, state);
    }
  } else if (parsed.target === "chat_messages_and_sessions") {
    if (scan.mode === "db") {
      if (scan.adminHistoryIds?.length > 0) {
        const { error: aErr } = await runExternal(
          () => supabase.from("admin_chat_history").delete().in("id", scan.adminHistoryIds),
          { label: "supabase:cleanup_admin_chat_history_delete" },
        );
        if (!aErr) affected += scan.adminHistoryIds.length;
      }
      if (scan.customerHistoryIds?.length > 0) {
        const { error: cErr } = await runExternal(
          () => supabase.from("customer_chat_history").delete().in("id", scan.customerHistoryIds),
          { label: "supabase:cleanup_customer_chat_history_delete" },
        );
        if (!cErr) affected += scan.customerHistoryIds.length;
      }
      if (scan.messageIds?.length > 0) {
        const { error: mErr } = await runExternal(
          () => supabase.from("chat_messages").delete().in("id", scan.messageIds),
          { label: "supabase:cleanup_chat_messages_delete" },
        );
        if (!mErr) affected += scan.messageIds.length;
      }
      if (scan.sessionIds?.length > 0) {
        const { error: sErr } = await runExternal(
          () => supabase.from("chat_sessions").delete().in("session_id", scan.sessionIds),
          { label: "supabase:cleanup_chat_sessions_delete" },
        );
        if (!sErr) affected += scan.sessionIds.length;
      }
    } else if (
      scan.sessionIds?.length > 0 ||
      scan.adminHistoryIds?.length > 0 ||
      scan.customerHistoryIds?.length > 0
    ) {
      const fallback = await readJsonSafe(OPS_FALLBACK_FILE, {
        complaints: [],
        returns: [],
        approvals: [],
        chat_sessions: {},
        admin_chat_history: [],
        customer_chat_history: [],
      });
      for (const sid of scan.sessionIds || []) {
        if (fallback.chat_sessions?.[sid]) {
          delete fallback.chat_sessions[sid];
          affected++;
        }
      }
      if (scan.adminHistoryIds?.length > 0 && Array.isArray(fallback.admin_chat_history)) {
        const aSet = new Set(scan.adminHistoryIds);
        const before = fallback.admin_chat_history.length;
        fallback.admin_chat_history = fallback.admin_chat_history.filter((r) => !aSet.has(r.id));
        affected += before - fallback.admin_chat_history.length;
      }
      if (scan.customerHistoryIds?.length > 0 && Array.isArray(fallback.customer_chat_history)) {
        const cSet = new Set(scan.customerHistoryIds);
        const before = fallback.customer_chat_history.length;
        fallback.customer_chat_history = fallback.customer_chat_history.filter((r) => !cSet.has(r.id));
        affected += before - fallback.customer_chat_history.length;
      }
      await writeJsonSafe(OPS_FALLBACK_FILE, fallback);
    }
  } else if (parsed.target === "unpaid_orders") {
    if (scan.ids?.length > 0) {
      // Final safety invariant: filter at DB query level too so paid/refunded orders are NEVER deleted
      const { data: deletedRows, error } = await runExternal(
        () =>
          supabase
            .from("orders")
            .delete()
            .in("id", scan.ids)
            .in("status", ["expired", "cancelled"])
            .not("payment_status", "in", '("paid","refunded")')
            .is("razorpay_payment_id", null)
            .is("refund_id", null)
            .select("id"),
        { label: "supabase:cleanup_unpaid_orders_delete" },
      );
      if (error) throw new AppError(502, "DB_ERROR", error.message);
      affected = (deletedRows || []).length;
    }
  } else if (parsed.target === "soft_deleted_products") {
    if (scan.ids?.length > 0) {
      await runExternal(
        () => supabase.from("product_alias").delete().in("product_id", scan.ids),
        { label: "supabase:cleanup_deleted_product_aliases" },
      ).catch(() => {});
      const { data: deletedProds, error } = await runExternal(
        () =>
          supabase
            .from("products")
            .delete()
            .in("id", scan.ids)
            .eq("is_deleted", true)
            .select("id"),
        { label: "supabase:cleanup_deleted_products_delete" },
      );
      if (error) throw new AppError(502, "DB_ERROR", error.message);
      affected = (deletedProds || []).length;
      refreshIndex();
    }
  } else if (parsed.target === "complaints_returns") {
    const nowIso = new Date().toISOString();
    for (const cid of scan.complaintIds || []) {
      try {
        await updateRowById("complaints", cid, { archived_at: nowIso });
        affected++;
      } catch (err) {
        if (!isMissingSchema(err)) throw err;
      }
    }
    for (const rid of scan.returnIds || []) {
      try {
        await updateRowById("returns", rid, { archived_at: nowIso });
        affected++;
      } catch (err) {
        if (!isMissingSchema(err)) throw err;
      }
    }
  }

  await logEvent({
    actor,
    role: "admin",
    action: "admin:cleanup",
    source: "cleanupService",
    input: { target: parsed.target, olderThanDays: parsed.olderThanDays },
    output: { target: parsed.target, olderThanDays: parsed.olderThanDays, count: affected },
    status: "ok",
  });

  return {
    target: parsed.target,
    olderThanDays: parsed.olderThanDays,
    count: affected,
    action: parsed.target === "complaints_returns" ? "archived" : "deleted",
  };
}
