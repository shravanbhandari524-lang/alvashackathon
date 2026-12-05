import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as webpush from "web-push";
const { WebPushError } = webpush;
import { logEvent } from "../audit/logger.js";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { AppError } from "../middleware/error.middleware.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FALLBACK_FILE = path.resolve(__dirname, "../logs/notifications_fallback.json");

const notificationEmitter = new EventEmitter();
notificationEmitter.setMaxListeners(50);

const tableAvailability = new Map();
let vapidConfigured = false;
let customWebPushForTest = null;

function isMissingTable(error) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /schema cache|does not exist/i.test(error.message || "")
  );
}

async function readFallback() {
  try {
    const raw = await fs.readFile(FALLBACK_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      push_subscriptions: Array.isArray(parsed.push_subscriptions)
        ? parsed.push_subscriptions
        : [],
    };
  } catch {
    return { notifications: [], push_subscriptions: [] };
  }
}

async function writeFallback(state) {
  await fs.mkdir(path.dirname(FALLBACK_FILE), { recursive: true });
  await fs.writeFile(FALLBACK_FILE, JSON.stringify(state, null, 2), "utf8");
}

function mapNotification(row) {
  return {
    id: row.id,
    userId: row.user_id ?? row.userId,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link ?? null,
    readAt: row.read_at ?? row.readAt ?? null,
    createdAt: row.created_at ?? row.createdAt,
  };
}

function configureVapid() {
  if (vapidConfigured) return true;
  if (!env.vapidPublicKey || !env.vapidPrivateKey || !env.vapidSubject) {
    return false;
  }
  try {
    webpush.setVapidDetails(
      env.vapidSubject,
      env.vapidPublicKey,
      env.vapidPrivateKey,
    );
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.error("[push] Invalid VAPID config:", err?.message || err);
    return false;
  }
}

export function setWebPushClientForTest(client) {
  customWebPushForTest = client || null;
}

export function getVapidPublicKey() {
  return {
    configured: Boolean(env.vapidPublicKey && env.vapidPrivateKey),
    publicKey: env.vapidPublicKey || null,
  };
}

export function subscribeNotifications(listener) {
  notificationEmitter.on("notification", listener);
  return () => notificationEmitter.off("notification", listener);
}

async function insertNotificationRow({ userId, type, title, body, link = null }) {
  const row = {
    user_id: userId,
    type: String(type || "info"),
    title: String(title || "Notification"),
    body: String(body || ""),
    link: link ? String(link) : null,
    read_at: null,
  };

  if (tableAvailability.get("notifications") !== false) {
    const res = await runExternal(
      () => supabase.from("notifications").insert(row).select().single(),
      { label: "supabase:insert_notification" },
    );
    if (!res.error && res.data) {
      tableAvailability.set("notifications", true);
      return mapNotification(res.data);
    }
    if (isMissingTable(res.error)) {
      tableAvailability.set("notifications", false);
    } else if (res.error) {
      throw new Error(res.error.message);
    }
  }

  const state = await readFallback();
  const created = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    ...row,
  };
  state.notifications.unshift(created);
  await writeFallback(state);
  return mapNotification(created);
}

async function listSubscriptionsForUser(userId) {
  if (tableAvailability.get("push_subscriptions") !== false) {
    const res = await runExternal(
      () =>
        supabase
          .from("push_subscriptions")
          .select("id, user_id, endpoint, p256dh, auth")
          .eq("user_id", userId),
      { label: "supabase:list_push_subscriptions" },
    );
    if (!res.error) {
      tableAvailability.set("push_subscriptions", true);
      return res.data || [];
    }
    if (isMissingTable(res.error)) {
      tableAvailability.set("push_subscriptions", false);
    } else {
      throw new Error(res.error.message);
    }
  }

  const state = await readFallback();
  return state.push_subscriptions.filter((s) => s.user_id === userId);
}

async function removeSubscriptionByEndpoint(userId, endpoint) {
  if (!endpoint) return;
  if (tableAvailability.get("push_subscriptions") !== false) {
    const res = await runExternal(
      () =>
        supabase
          .from("push_subscriptions")
          .delete()
          .eq("user_id", userId)
          .eq("endpoint", endpoint),
      { label: "supabase:delete_push_subscription" },
    );
    if (!res.error) {
      tableAvailability.set("push_subscriptions", true);
      return;
    }
    if (isMissingTable(res.error)) {
      tableAvailability.set("push_subscriptions", false);
    }
  }

  const state = await readFallback();
  state.push_subscriptions = state.push_subscriptions.filter(
    (s) => !(s.user_id === userId && s.endpoint === endpoint),
  );
  await writeFallback(state);
}

/**
 * Look up all store owner/admin user IDs dynamically from public.users.
 */
export async function getAdminUserIds() {
  const { data, error } = await runExternal(
    () => supabase.from("users").select("id").eq("role", "admin"),
    { label: "supabase:get_admin_user_ids" },
  );
  if (error) {
    console.error("[notify] admin user lookup failed:", error.message);
    return [];
  }
  return (data || []).map((u) => u.id).filter(Boolean);
}

/**
 * Create an in-app notification, emit SSE event, and send Web Push.
 * Never throws: push/SSE/DB errors are caught, audit-logged, and swallowed.
 */
export async function notify(
  userId,
  type,
  { title, body, link = null } = {},
  { pushClient = null } = {},
) {
  if (!userId) return null;

  let created = null;
  try {
    created = await insertNotificationRow({ userId, type, title, body, link });
  } catch (err) {
    await logEvent({
      actor: "system",
      role: "system",
      action: "notifications:insert_failed",
      source: "notify",
      input: { userId, type },
      output: { message: err?.message || "Failed to insert notification" },
      status: "error",
    }).catch(() => {});
    return null;
  }

  try {
    notificationEmitter.emit("notification", { userId, notification: created });
  } catch (err) {
    await logEvent({
      actor: "system",
      role: "system",
      action: "notifications:sse_failed",
      source: "notify",
      input: { userId, type, notificationId: created.id },
      output: { message: err?.message || "SSE emit failed" },
      status: "error",
    }).catch(() => {});
  }

  try {
    const activePush = pushClient || customWebPushForTest;
    const canPush = Boolean(activePush) || configureVapid();
    if (canPush) {
      const subs = await listSubscriptionsForUser(userId);
      const client = activePush || webpush;
      const payload = JSON.stringify({
        id: created.id,
        type: created.type,
        title: created.title,
        body: created.body,
        link: created.link || "/",
      });

      for (const sub of subs) {
        try {
          await client.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload,
          );
        } catch (pushErr) {
          const statusCode =
            pushErr instanceof WebPushError
              ? pushErr.statusCode
              : Number(pushErr?.statusCode);
          if (statusCode === 404 || statusCode === 410) {
            await removeSubscriptionByEndpoint(userId, sub.endpoint).catch(() => {});
          }
          await logEvent({
            actor: "system",
            role: "system",
            action: "notifications:push_failed",
            source: "web-push",
            input: { userId, type, endpoint: sub.endpoint.slice(0, 64) },
            output: {
              statusCode: Number.isFinite(statusCode) ? statusCode : null,
              message: pushErr?.message || "Web Push failed",
              removedSubscription: statusCode === 404 || statusCode === 410,
            },
            status: "error",
          }).catch(() => {});
        }
      }
    }
  } catch (err) {
    await logEvent({
      actor: "system",
      role: "system",
      action: "notifications:push_failed",
      source: "web-push",
      input: { userId, type },
      output: { message: err?.message || "Push delivery error" },
      status: "error",
    }).catch(() => {});
  }

  return created;
}

/** Notify every admin user in public.users without hardcoding IDs. */
export async function notifyAdmin(type, payload, options = {}) {
  try {
    const adminIds = await getAdminUserIds();
    const results = [];
    for (const adminId of adminIds) {
      const n = await notify(adminId, type, payload, options);
      if (n) results.push(n);
    }
    return results;
  } catch (err) {
    await logEvent({
      actor: "system",
      role: "system",
      action: "notifications:admin_lookup_failed",
      source: "notify",
      input: { type },
      output: { message: err?.message || "Failed to notify admins" },
      status: "error",
    }).catch(() => {});
    return [];
  }
}

export async function listNotificationsForUser(
  userId,
  { unread = false, limit = 100 } = {},
) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);

  if (tableAvailability.get("notifications") !== false) {
    const res = await runExternal(() => {
      let q = supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(safeLimit);
      if (unread) q = q.is("read_at", null);
      return q;
    }, { label: "supabase:list_notifications" });

    if (!res.error) {
      tableAvailability.set("notifications", true);
      const countRes = await runExternal(
        () =>
          supabase
            .from("notifications")
            .select("*", { count: "exact", head: true })
            .eq("user_id", userId)
            .is("read_at", null),
        { label: "supabase:unread_notifications_count" },
      );
      const items = (res.data || []).map(mapNotification);
      return {
        notifications: items,
        unreadCount: countRes?.count ?? items.filter((n) => !n.readAt).length,
      };
    }
    if (isMissingTable(res.error)) {
      tableAvailability.set("notifications", false);
    } else {
      throw new AppError(502, "DB_ERROR", `Failed to load notifications: ${res.error.message}`);
    }
  }

  const state = await readFallback();
  const mine = state.notifications.filter((n) => n.user_id === userId);
  const unreadCount = mine.filter((n) => !n.read_at).length;
  const filtered = unread ? mine.filter((n) => !n.read_at) : mine;
  return {
    notifications: filtered.slice(0, safeLimit).map(mapNotification),
    unreadCount,
  };
}

export async function markNotificationRead(userId, notificationId) {
  const nowIso = new Date().toISOString();

  if (tableAvailability.get("notifications") !== false) {
    const res = await runExternal(
      () =>
        supabase
          .from("notifications")
          .update({ read_at: nowIso })
          .eq("id", notificationId)
          .eq("user_id", userId)
          .select("*")
          .maybeSingle(),
      { label: "supabase:mark_notification_read" },
    );
    if (!res.error) {
      tableAvailability.set("notifications", true);
      if (!res.data) {
        throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found");
      }
      return mapNotification(res.data);
    }
    if (isMissingTable(res.error)) {
      tableAvailability.set("notifications", false);
    } else {
      throw new AppError(502, "DB_ERROR", `Failed to update notification: ${res.error.message}`);
    }
  }

  const state = await readFallback();
  const idx = state.notifications.findIndex(
    (n) => n.id === notificationId && n.user_id === userId,
  );
  if (idx === -1) {
    throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found");
  }
  state.notifications[idx] = {
    ...state.notifications[idx],
    read_at: state.notifications[idx].read_at || nowIso,
  };
  await writeFallback(state);
  return mapNotification(state.notifications[idx]);
}

export async function markAllNotificationsRead(userId) {
  const nowIso = new Date().toISOString();

  if (tableAvailability.get("notifications") !== false) {
    const res = await runExternal(
      () =>
        supabase
          .from("notifications")
          .update({ read_at: nowIso })
          .eq("user_id", userId)
          .is("read_at", null)
          .select("id"),
      { label: "supabase:mark_all_notifications_read" },
    );
    if (!res.error) {
      tableAvailability.set("notifications", true);
      return { updatedCount: (res.data || []).length };
    }
    if (isMissingTable(res.error)) {
      tableAvailability.set("notifications", false);
    } else {
      throw new AppError(502, "DB_ERROR", `Failed to mark notifications read: ${res.error.message}`);
    }
  }

  const state = await readFallback();
  let updatedCount = 0;
  state.notifications = state.notifications.map((n) => {
    if (n.user_id === userId && !n.read_at) {
      updatedCount++;
      return { ...n, read_at: nowIso };
    }
    return n;
  });
  await writeFallback(state);
  return { updatedCount };
}

export async function savePushSubscription(userId, subscription) {
  const row = {
    user_id: userId,
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
  };

  if (tableAvailability.get("push_subscriptions") !== false) {
    const res = await runExternal(
      () =>
        supabase
          .from("push_subscriptions")
          .upsert(row, { onConflict: "endpoint" })
          .select("id, user_id, endpoint, created_at")
          .single(),
      { label: "supabase:upsert_push_subscription" },
    );
    if (!res.error && res.data) {
      tableAvailability.set("push_subscriptions", true);
      return {
        subscribed: true,
        id: res.data.id,
        endpoint: res.data.endpoint,
      };
    }
    if (isMissingTable(res.error)) {
      tableAvailability.set("push_subscriptions", false);
    } else if (res.error) {
      throw new AppError(502, "DB_ERROR", `Failed to save subscription: ${res.error.message}`);
    }
  }

  const state = await readFallback();
  const idx = state.push_subscriptions.findIndex((s) => s.endpoint === row.endpoint);
  const record = {
    id: idx >= 0 ? state.push_subscriptions[idx].id : crypto.randomUUID(),
    created_at:
      idx >= 0 ? state.push_subscriptions[idx].created_at : new Date().toISOString(),
    ...row,
  };
  if (idx >= 0) state.push_subscriptions[idx] = record;
  else state.push_subscriptions.unshift(record);
  await writeFallback(state);
  return { subscribed: true, id: record.id, endpoint: record.endpoint };
}

export async function deletePushSubscription(userId, endpoint) {
  await removeSubscriptionByEndpoint(userId, endpoint);
  return { unsubscribed: true };
}
