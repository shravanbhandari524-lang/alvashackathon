import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import supabase from "../db/db.js";
import { env } from "../config/env.js";
import { runExternal } from "../db/query.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";
import { notify, notifyAdmin } from "../notifications/notify.js";
import { parseOptionalIstRange } from "../utils/istDate.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FULFILLMENT_FALLBACK_FILE = path.resolve(
  __dirname,
  "../logs/order_fulfillment_fallback.json",
);
const ARCHIVED_ORDERS_FALLBACK_FILE = path.resolve(
  __dirname,
  "../logs/order_archived_fallback.json",
);
const FULFILLMENT_ORDER = {
  paid: 0,
  confirmed: 0,
  processing: 1,
  dispatched: 2,
  delivered: 3,
};
export const VALID_FULFILLMENT_STATUSES = ["processing", "dispatched", "delivered"];

async function readFulfillmentFallback() {
  try {
    const raw = await fs.readFile(FULFILLMENT_FALLBACK_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeFulfillmentFallback(map) {
  await fs.mkdir(path.dirname(FULFILLMENT_FALLBACK_FILE), { recursive: true });
  await fs.writeFile(FULFILLMENT_FALLBACK_FILE, JSON.stringify(map, null, 2), "utf8");
}

async function readArchivedOrdersFallback() {
  try {
    const raw = await fs.readFile(ARCHIVED_ORDERS_FALLBACK_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeArchivedOrdersFallback(map) {
  await fs.mkdir(path.dirname(ARCHIVED_ORDERS_FALLBACK_FILE), { recursive: true });
  await fs.writeFile(ARCHIVED_ORDERS_FALLBACK_FILE, JSON.stringify(map, null, 2), "utf8");
}

const DEFAULT_GST_RATE = 0.05;
let lastExpiryCheckAt = 0;
const EXPIRY_THROTTLE_MS = 30_000;

export function isOrdersTableMissing(error) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "PGRST202" ||
    /orders|complete_order_payment/i.test(error.message || "")
  );
}

function roundMoney(n) {
  return Number(Number(n).toFixed(2));
}

export function mapOrderRow(row) {
  const items = Array.isArray(row.items)
    ? row.items.map((item) => ({
        ...item,
        name: item.name || item.productName || "Item",
      }))
    : [];
  return {
    id: row.id,
    userId: row.user_id ?? null,
    customerName: row.customer_name ?? null,
    status: row.status,
    paymentStatus: row.payment_status,
    subtotal: Number(row.subtotal ?? 0),
    gstAmount: Number(row.gst_amount ?? 0),
    totalAmount: Number(row.total_amount ?? 0),
    currency: row.currency || "INR",
    razorpayOrderId: row.razorpay_order_id ?? null,
    razorpayPaymentId: row.razorpay_payment_id ?? null,
    invoiceNumber: row.invoice_number ?? null,
    invoiceUrl:
      row.payment_status === "paid" || row.payment_status === "refunded"
        ? `/api/invoices/${row.id}`
        : null,
    paidAt: row.paid_at ?? null,
    refundId: row.refund_id ?? null,
    refundStatus: row.refund_status ?? null,
    refundAmount:
      row.refund_amount !== null && row.refund_amount !== undefined
        ? Number(row.refund_amount)
        : null,
    refundedAt: row.refunded_at ?? null,
    stockRestored: Boolean(row.stock_restored),
    expiresAt: row.expires_at ?? null,
    archivedAt: row.archived_at ?? null,
    fulfillmentHistory: Array.isArray(row.fulfillment_history)
      ? row.fulfillment_history
      : [],
    items,
    createdAt: String(row.created_at),
  };
}

export function mapLegacyTransactionRow(row) {
  const qty = Number(row.qty ?? 0);
  const unitPrice = Number(row.rate ?? 0);
  const lineTotal = roundMoney(qty * unitPrice);
  const product = row.products || null;

  return {
    id: row.id,
    userId: row.user_id ?? null,
    customerName: row.customer_name ?? null,
    status: row.status ?? "recorded",
    paymentStatus: row.payment_status ?? "pending",
    subtotal: lineTotal,
    gstAmount: 0,
    totalAmount: lineTotal,
    currency: "INR",
    razorpayOrderId: null,
    razorpayPaymentId: null,
    invoiceNumber: null,
    invoiceUrl: null,
    paidAt: null,
    items: [
      {
        productId: row.product_id ?? null,
        name: product?.name || "Unknown item",
        productName: product?.name || "Unknown item",
        unit: product?.unit ?? null,
        quantity: qty,
        unitPrice,
        lineTotal,
      },
    ],
    createdAt: String(row.created_at),
  };
}

/**
 * Create a new order with stock validation, locked unit prices, GST, and
 * status 'pending_payment'. Does not decrement stock until payment is verified.
 */
export async function createOrder({
  userId,
  customerName = null,
  items,
  gstRate = DEFAULT_GST_RATE,
}) {
  if (!userId) {
    throw new AppError(401, "UNAUTHORIZED", "userId is required to create an order");
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "At least one item is required");
  }

  // Merge duplicate productIds so stock checks cover cumulative quantity
  const qtyByProduct = new Map();
  for (const item of items) {
    const prev = qtyByProduct.get(item.productId) || 0;
    qtyByProduct.set(item.productId, prev + Number(item.quantity));
  }
  const productIds = [...qtyByProduct.keys()];

  const { data: products, error: pErr } = await runExternal(
    () => supabase.from("products").select("*").in("id", productIds),
    { label: "supabase:create_order_products" },
  );
  if (pErr) {
    throw new AppError(502, "DB_ERROR", `Failed to load products: ${pErr.message}`);
  }

  const productById = new Map((products || []).map((p) => [p.id, p]));
  const lockedItems = [];
  let subtotal = 0;

  for (const [productId, quantity] of qtyByProduct.entries()) {
    const prod = productById.get(productId);
    if (!prod || prod.is_deleted === true || prod.deleted_at) {
      throw new AppError(
        404,
        "PRODUCT_NOT_FOUND",
        `Product '${productId}' was not found or is unavailable`,
      );
    }

    const stock = Number(prod.current_stock ?? 0);
    if (stock < quantity) {
      throw new AppError(
        409,
        "INSUFFICIENT_STOCK",
        stock <= 0
          ? `'${prod.name}' is currently out of stock`
          : `Only ${stock} ${prod.unit || "units"} of '${prod.name}' available (requested ${quantity})`,
      );
    }

    const rawPrice = prod.unit_price ?? prod.price;
    const unitPrice = Number(rawPrice);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new AppError(
        400,
        "PRODUCT_PRICE_MISSING",
        `Product '${prod.name}' does not have a valid unit price configured`,
      );
    }

    const lineTotal = roundMoney(unitPrice * quantity);
    subtotal = roundMoney(subtotal + lineTotal);

    lockedItems.push({
      productId: prod.id,
      productName: prod.name,
      unit: prod.unit ?? null,
      quantity,
      unitPrice,
      lineTotal,
    });
  }

  const gstAmount = roundMoney(subtotal * gstRate);
  const totalAmount = roundMoney(subtotal + gstAmount);

  let resolvedCustomerName = customerName;
  if (!resolvedCustomerName) {
    const { data: userRow } = await runExternal(
      () =>
        supabase
          .from("users")
          .select("owner_name, business_name")
          .eq("id", userId)
          .maybeSingle(),
      { label: "supabase:create_order_user" },
    );
    resolvedCustomerName =
      userRow?.owner_name || userRow?.business_name || "Customer";
  }

  const { data: inserted, error: insErr } = await runExternal(
    () =>
      supabase
        .from("orders")
        .insert({
          user_id: userId,
          customer_name: resolvedCustomerName,
          status: "pending_payment",
          payment_status: "pending",
          subtotal,
          gst_amount: gstAmount,
          total_amount: totalAmount,
          currency: "INR",
          items: lockedItems,
        })
        .select()
        .single(),
    { label: "supabase:create_order_insert" },
  );

  if (insErr) {
    if (isOrdersTableMissing(insErr)) {
      throw new AppError(
        503,
        "ORDERS_SCHEMA_MISSING",
        "Orders table does not exist in Supabase yet. Apply backend/sql/proposed/b4_orders_and_atomic_stock.sql first.",
      );
    }
    throw new AppError(502, "DB_ERROR", `Failed to create order: ${insErr.message}`);
  }

  const order = mapOrderRow(inserted);

  await logEvent({
    actor: userId,
    role: "customer",
    action: "order:create",
    source: "orderService",
    input: { items: lockedItems },
    output: { orderId: order.id, totalAmount: order.totalAmount, status: order.status },
    status: "ok",
  });

  const shortOrderId = order.id.slice(0, 6).toUpperCase();
  await notifyAdmin("new_order", {
    title: `New Order ORD-${shortOrderId}`,
    body: `${resolvedCustomerName} placed an order for ₹${Number(order.totalAmount || 0).toFixed(2)} (${lockedItems.length} item(s)).`,
    link: "/dashboard",
  });
  if (userId) {
    await notify(userId, "order_placed", {
      title: `Order ORD-${shortOrderId} Placed`,
      body: `Order total ₹${Number(order.totalAmount || 0).toFixed(2)} is awaiting payment.`,
      link: `/orders/${order.id}`,
    });
  }

  return order;
}

/** Recheck current stock for every item on an existing order before payment. */
export async function recheckOrderStock(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) {
    throw new AppError(400, "INVALID_ORDER", "Order has no items");
  }

  const productIds = [...new Set(items.map((i) => i.productId).filter(Boolean))];
  const { data: products, error } = await runExternal(
    () => supabase.from("products").select("*").in("id", productIds),
    { label: "supabase:recheck_stock" },
  );
  if (error) {
    throw new AppError(502, "DB_ERROR", `Stock recheck failed: ${error.message}`);
  }

  const byId = new Map((products || []).map((p) => [p.id, p]));
  for (const item of items) {
    const prod = byId.get(item.productId);
    if (!prod || prod.is_deleted === true || prod.deleted_at) {
      throw new AppError(
        409,
        "PRODUCT_UNAVAILABLE",
        `'${item.productName}' is no longer available`,
      );
    }
    const available = Number(prod.current_stock ?? 0);
    if (available < Number(item.quantity)) {
      throw new AppError(
        409,
        "INSUFFICIENT_STOCK",
        `Insufficient stock for '${prod.name}': ${available} left, ${item.quantity} ordered`,
      );
    }
  }
}

export function assertOrderScope(auth) {
  if (auth.role === "customer") {
    if (!auth.userId) {
      throw new AppError(401, "UNAUTHORIZED", "Customer requests require userId");
    }
  } else if (auth.role !== "admin") {
    throw new AppError(403, "FORBIDDEN", "Invalid role for order access");
  }
}

/**
 * Mark unpaid pending_payment orders older than PENDING_ORDER_EXPIRY_MINUTES as 'expired'.
 * Best-effort and idempotent; safe to call periodically or before checkout.
 */
export async function expireStalePendingOrders({ force = false, expiryMinutes = env.pendingOrderExpiryMinutes } = {}) {
  const nowMs = Date.now();
  if (!force && nowMs - lastExpiryCheckAt < EXPIRY_THROTTLE_MS) {
    return { expiredCount: 0, skipped: true };
  }
  lastExpiryCheckAt = nowMs;

  const cutoffIso = new Date(nowMs - expiryMinutes * 60_000).toISOString();
  const { data, error } = await runExternal(
    () =>
      supabase
        .from("orders")
        .update({ status: "expired", payment_status: "expired" })
        .eq("status", "pending_payment")
        .eq("payment_status", "pending")
        .lt("created_at", cutoffIso)
        .select("id, user_id"),
    { label: "supabase:expire_pending_orders" },
  );

  if (error) {
    if (isOrdersTableMissing(error)) {
      return { expiredCount: 0 };
    }
    console.error("[orders] expireStalePendingOrders error:", error.message);
    return { expiredCount: 0 };
  }

  const expiredRows = data || [];
  if (expiredRows.length > 0) {
    await logEvent({
      actor: "system",
      role: "system",
      action: "order:expired_batch",
      source: "orderService",
      input: { expiryMinutes, cutoffIso },
      output: { expiredCount: expiredRows.length, orderIds: expiredRows.map((r) => r.id).slice(0, 20) },
      status: "ok",
    });
  }

  return { expiredCount: expiredRows.length };
}

export async function listOrdersScoped(
  auth,
  limit = 50,
  { userId = null, from = null, to = null, includeArchived = false } = {},
) {
  assertOrderScope(auth);
  await expireStalePendingOrders();
  const range = parseOptionalIstRange(from, to);

  const filterUserId =
    auth.role === "customer"
      ? auth.userId
      : auth.role === "admin" && userId
        ? userId
        : null;

  // Query orders table (if applied) and unlinked legacy transactions
  const [ordersRes, txRes] = await Promise.all([
    runExternal(() => {
      let q = supabase
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (filterUserId) q = q.eq("user_id", filterUserId);
      if (range) q = q.gte("created_at", range.start).lte("created_at", range.end);
      return q;
    }, { label: "supabase:list_orders_table" }),
    runExternal(() => {
      let q = supabase
        .from("transactions")
        .select("*, products(id, name, unit)")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (filterUserId) q = q.eq("user_id", filterUserId);
      if (range) q = q.gte("created_at", range.start).lte("created_at", range.end);
      return q;
    }, { label: "supabase:list_legacy_transactions" }),
  ]);

  const orders = [];
  if (ordersRes.error) {
    if (!isOrdersTableMissing(ordersRes.error)) {
      throw new AppError(502, "DB_ERROR", `Failed to list orders: ${ordersRes.error.message}`);
    }
  } else {
    for (const row of ordersRes.data || []) {
      orders.push(mapOrderRow(row));
    }
  }

  if (txRes.error) {
    throw new AppError(502, "DB_ERROR", `Failed to list transactions: ${txRes.error.message}`);
  }
  for (const row of txRes.data || []) {
    if (!row.order_id) {
      orders.push(mapLegacyTransactionRow(row));
    }
  }

  const [fallbackHistory, archivedFallback] = await Promise.all([
    readFulfillmentFallback(),
    readArchivedOrdersFallback(),
  ]);
  const hydrate = (ord) => {
    let next = ord;
    if ((!next.fulfillmentHistory || next.fulfillmentHistory.length === 0) && fallbackHistory[next.id]) {
      next = { ...next, fulfillmentHistory: fallbackHistory[next.id] };
    }
    if (!next.archivedAt && archivedFallback[next.id]) {
      next = { ...next, archivedAt: archivedFallback[next.id] };
    }
    return next;
  };

  return orders
    .map(hydrate)
    .filter((ord) => includeArchived || !ord.archivedAt)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}

export async function getOrderByIdScoped(orderId, auth) {
  assertOrderScope(auth);

  const { data: orderRow, error: oErr } = await runExternal(
    () => {
      let q = supabase.from("orders").select("*").eq("id", orderId);
      if (auth.role === "customer") q = q.eq("user_id", auth.userId);
      return q.maybeSingle();
    },
    { label: "supabase:get_order_row" },
  );

  if (oErr && !isOrdersTableMissing(oErr)) {
    throw new AppError(502, "DB_ERROR", `Failed to fetch order: ${oErr.message}`);
  }

  if (orderRow) {
    const mapped = mapOrderRow(orderRow);
    if (!mapped.fulfillmentHistory || mapped.fulfillmentHistory.length === 0) {
      const fb = await readFulfillmentFallback();
      if (fb[mapped.id]) mapped.fulfillmentHistory = fb[mapped.id];
    }
    return mapped;
  }

  // Fallback to legacy transactions table (for B2 seeded rows)
  const { data: txRow, error: txErr } = await runExternal(
    () => {
      let q = supabase
        .from("transactions")
        .select("*, products(id, name, unit)")
        .eq("id", orderId);
      if (auth.role === "customer") q = q.eq("user_id", auth.userId);
      return q.maybeSingle();
    },
    { label: "supabase:get_legacy_transaction" },
  );

  if (txErr) {
    throw new AppError(502, "DB_ERROR", `Failed to fetch order: ${txErr.message}`);
  }
  if (!txRow) {
    // Return 404 (never 403) so order existence does not leak across customers
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
  return mapLegacyTransactionRow(txRow);
}

const STATUS_DISPLAY_LABELS = {
  processing: "Processing / Packing",
  dispatched: "Dispatched (Out for Delivery)",
  delivered: "Delivered",
};

/**
 * Advance a paid order through practical wholesale fulfillment stages:
 * paid -> processing -> dispatched -> delivered.
 */
export async function updateOrderFulfillmentStatus({
  orderId,
  status,
  note = "",
  actor = "admin",
}) {
  if (!VALID_FULFILLMENT_STATUSES.includes(status)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `status must be one of: ${VALID_FULFILLMENT_STATUSES.join(", ")}`,
    );
  }

  const order = await getOrderByIdScoped(orderId, { role: "admin", userId: null });
  if (order.paymentStatus !== "paid") {
    throw new AppError(
      409,
      "ORDER_NOT_PAID",
      `Cannot update delivery status: order payment status is '${order.paymentStatus}'`,
    );
  }
  if (order.status === "cancelled" || order.status === "refunded" || order.status === "expired") {
    throw new AppError(
      409,
      "INVALID_ORDER_STATE",
      `Cannot fulfill order in '${order.status}' state`,
    );
  }

  if (order.status === status) {
    return order;
  }

  const currentRank = FULFILLMENT_ORDER[order.status] ?? 0;
  const nextRank = FULFILLMENT_ORDER[status];
  if (nextRank < currentRank) {
    throw new AppError(
      409,
      "INVALID_STATUS_TRANSITION",
      `Order is already '${order.status}' and cannot move back to '${status}'`,
    );
  }

  const existingHistory = Array.isArray(order.fulfillmentHistory)
    ? [...order.fulfillmentHistory]
    : [];
  const nextEntry = {
    status,
    at: new Date().toISOString(),
    note: String(note || "").trim() || STATUS_DISPLAY_LABELS[status],
    actor: String(actor || "admin"),
  };
  const nextHistory = [...existingHistory, nextEntry];

  let res = await runExternal(
    () =>
      supabase
        .from("orders")
        .update({ status, fulfillment_history: nextHistory })
        .eq("id", orderId)
        .select("*")
        .single(),
    { label: "supabase:update_order_fulfillment" },
  );

  let usedFallback = false;
  if (res.error && /fulfillment_history/i.test(res.error.message || "")) {
    usedFallback = true;
    res = await runExternal(
      () =>
        supabase
          .from("orders")
          .update({ status })
          .eq("id", orderId)
          .select("*")
          .single(),
      { label: "supabase:update_order_status_only" },
    );
  }

  if (res.error) {
    throw new AppError(502, "DB_ERROR", `Failed to update order status: ${res.error.message}`);
  }

  if (usedFallback) {
    const fb = await readFulfillmentFallback();
    fb[orderId] = nextHistory;
    await writeFulfillmentFallback(fb);
  }

  await logEvent({
    actor,
    role: "admin",
    action: "admin:update_order_status",
    source: "orderService",
    input: { orderId, status, note: nextEntry.note },
    output: { oldStatus: order.status, newStatus: status },
    status: "ok",
  });

  const shortId = order.id.slice(0, 6).toUpperCase();
  if (order.userId) {
    await notify(order.userId, "order_status_updated", {
      title: `Order ORD-${shortId}: ${STATUS_DISPLAY_LABELS[status]}`,
      body: nextEntry.note,
      link: `/orders/${order.id}`,
    });
  }
  await notifyAdmin("order_status_updated", {
    title: `Order ORD-${shortId} → ${STATUS_DISPLAY_LABELS[status]}`,
    body: `${order.customerName || "Customer"} order marked as ${status}.`,
    link: `/orders/${order.id}`,
  });

  const updated = mapOrderRow(res.data);
  updated.fulfillmentHistory = nextHistory;
  return updated;
}

/**
 * Simulate completing all remaining delivery milestones (processing -> dispatched -> delivered)
 * for demo & QA verification while preserving audit and notification events at each step.
 */
export async function simulateOrderDelivery({ orderId, actor = "admin" }) {
  const order = await getOrderByIdScoped(orderId, { role: "admin", userId: null });
  if (order.paymentStatus !== "paid") {
    throw new AppError(
      409,
      "ORDER_NOT_PAID",
      "Only paid orders can be simulated for delivery",
    );
  }

  const startRank = FULFILLMENT_ORDER[order.status] ?? 0;
  let latest = order;
  const steps = [];
  for (const stage of VALID_FULFILLMENT_STATUSES) {
    if (FULFILLMENT_ORDER[stage] > startRank) {
      latest = await updateOrderFulfillmentStatus({
        orderId,
        status: stage,
        note: `${STATUS_DISPLAY_LABELS[stage]} (Simulated workflow)`,
        actor,
      });
      steps.push(stage);
    }
  }
  return { order: latest, simulatedSteps: steps };
}

/**
 * Permanently delete cancelled orders (unpaid) or soft-archive paid orders so
 * invoices, transactions, and analytics remain intact per AGENTS.md.
 */
export async function deleteOrArchiveOrder({
  orderId,
  confirmed = false,
  actor = "admin",
}) {
  if (confirmed !== true) {
    throw new AppError(
      400,
      "CONFIRMATION_REQUIRED",
      "Deleting or archiving an order requires explicit confirmation (confirmed: true)",
    );
  }

  const order = await getOrderByIdScoped(orderId, { role: "admin", userId: null });
  if (order.paymentStatus === "refunded" || order.status === "refunded") {
    throw new AppError(
      409,
      "REFUNDED_ORDER_PROTECTED",
      "Refunded orders and refund records cannot be deleted.",
    );
  }

  if (order.paymentStatus === "paid") {
    const nowIso = new Date().toISOString();
    const { error } = await runExternal(
      () =>
        supabase
          .from("orders")
          .update({ archived_at: nowIso })
          .eq("id", orderId)
          .select("id")
          .maybeSingle(),
      { label: "supabase:archive_paid_order" },
    );
    if (error) {
      if (!/archived_at|orders/i.test(error.message || "")) {
        throw new AppError(502, "DB_ERROR", `Failed to archive paid order: ${error.message}`);
      }
    }
    // Always record fallback when archived_at column is not yet added in Supabase
    if (error && /archived_at/i.test(error.message || "")) {
      const fb = await readArchivedOrdersFallback();
      fb[orderId] = nowIso;
      await writeArchivedOrdersFallback(fb);
    }

    await logEvent({
      actor,
      role: "admin",
      action: "admin:archive_order",
      source: "orderService",
      input: { orderId, status: order.status, paymentStatus: order.paymentStatus },
      output: { mode: "archived", archivedAt: nowIso },
      status: "ok",
    });

    return {
      ok: true,
      mode: "archived",
      orderId,
      archivedAt: nowIso,
      message:
        "Paid order archived from active orders list (invoice, transactions & analytics preserved).",
    };
  }

  if (order.status === "cancelled" || (order.status === "expired" && order.paymentStatus !== "paid")) {
    const { data, error } = await runExternal(
      () =>
        supabase
          .from("orders")
          .delete()
          .eq("id", orderId)
          .neq("payment_status", "paid")
          .neq("payment_status", "refunded")
          .select("id")
          .maybeSingle(),
      { label: "supabase:delete_cancelled_order" },
    );
    if (error) {
      throw new AppError(502, "DB_ERROR", `Failed to delete order: ${error.message}`);
    }
    if (!data) {
      throw new AppError(
        409,
        "ORDER_DELETE_BLOCKED",
        "Order could not be deleted (may be paid, refunded, or legacy transaction).",
      );
    }

    const fb = await readArchivedOrdersFallback();
    if (fb[orderId]) {
      delete fb[orderId];
      await writeArchivedOrdersFallback(fb);
    }

    await logEvent({
      actor,
      role: "admin",
      action: "admin:delete_order",
      source: "orderService",
      input: { orderId, status: order.status, paymentStatus: order.paymentStatus },
      output: { mode: "deleted" },
      status: "ok",
    });

    return {
      ok: true,
      mode: "deleted",
      orderId,
      message: "Cancelled order permanently deleted.",
    };
  }

  throw new AppError(
    409,
    "INVALID_ORDER_STATE",
    "Only paid or cancelled orders can be deleted or archived.",
  );
}
