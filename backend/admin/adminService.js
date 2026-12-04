import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";
import { refreshIndex } from "../tools/match.js";
import { getOrderByIdScoped, isOrdersTableMissing } from "../orders/orderService.js";
import { refundPaidOrder } from "../payments/razorpayService.js";
import {
  getRowById,
  listRows,
  updateRowById,
} from "./opsStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALERTS_STATE_FILE = path.resolve(__dirname, "../logs/alerts_state.json");

async function readAlertState() {
  try {
    const raw = await fs.readFile(ALERTS_STATE_FILE, "utf8");
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

async function writeAlertState(state) {
  await fs.mkdir(path.dirname(ALERTS_STATE_FILE), { recursive: true });
  await fs.writeFile(ALERTS_STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

function getTodayIstDate() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function getIstDayRange(dateStr) {
  const target = dateStr || getTodayIstDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) {
    throw new AppError(400, "VALIDATION_ERROR", "date must be YYYY-MM-DD");
  }
  const start = new Date(`${target}T00:00:00.000+05:30`).toISOString();
  const end = new Date(`${target}T23:59:59.999+05:30`).toISOString();
  return { date: target, start, end };
}

export async function updateProductPrice({
  productId,
  unitPrice,
  confirmed,
  actor = "admin",
}) {
  if (confirmed !== true) {
    throw new AppError(
      400,
      "CONFIRMATION_REQUIRED",
      "Changing a product price requires explicit confirmation (confirmed: true)",
    );
  }
  const { data, error } = await runExternal(
    () =>
      supabase
        .from("products")
        .update({ unit_price: unitPrice })
        .eq("id", productId)
        .eq("is_deleted", false)
        .select("*")
        .maybeSingle(),
    { label: "supabase:admin_update_price" },
  );
  if (error) throw new AppError(502, "DB_ERROR", error.message);
  if (!data) throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");

  await logEvent({
    actor,
    role: "admin",
    action: "admin:update_price",
    source: "adminService",
    input: { productId, unitPrice },
    output: { name: data.name, unitPrice: Number(data.unit_price) },
    status: "ok",
  });

  return {
    id: data.id,
    name: data.name,
    unit: data.unit ?? null,
    unitPrice: Number(data.unit_price ?? 0),
    stock: Number(data.current_stock ?? 0),
    inStock: Number(data.current_stock ?? 0) > 0,
  };
}

export async function addProduct({
  name,
  unit = "unit",
  unitPrice,
  currentStock = 0,
  lowStockThreshold = 10,
  userId = null,
  actor = "admin",
}) {
  let ownerId = userId;
  if (!ownerId) {
    const { data: users } = await runExternal(
      () => supabase.from("users").select("id").limit(1),
      { label: "supabase:default_owner" },
    );
    ownerId = users?.[0]?.id || null;
  }

  const { data, error } = await runExternal(
    () =>
      supabase
        .from("products")
        .insert({
          user_id: ownerId,
          name,
          unit,
          unit_price: unitPrice,
          current_stock: currentStock,
          low_stock_threshold: lowStockThreshold,
          is_deleted: false,
        })
        .select("*")
        .single(),
    { label: "supabase:admin_add_product" },
  );
  if (error) throw new AppError(502, "DB_ERROR", error.message);
  refreshIndex();

  await logEvent({
    actor,
    role: "admin",
    action: "admin:add_product",
    source: "adminService",
    input: { name, unit, unitPrice, currentStock },
    output: { id: data.id },
    status: "ok",
  });

  return {
    id: data.id,
    name: data.name,
    unit: data.unit ?? null,
    unitPrice: Number(data.unit_price ?? 0),
    stock: Number(data.current_stock ?? 0),
    inStock: Number(data.current_stock ?? 0) > 0,
  };
}

export async function softDeleteProduct({
  productId,
  confirmed,
  actor = "admin",
}) {
  if (confirmed !== true) {
    throw new AppError(
      400,
      "CONFIRMATION_REQUIRED",
      "Soft-deleting a product requires explicit confirmation (confirmed: true)",
    );
  }
  const { data, error } = await runExternal(
    () =>
      supabase
        .from("products")
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq("id", productId)
        .select("id, name, is_deleted, deleted_at")
        .maybeSingle(),
    { label: "supabase:admin_soft_delete" },
  );
  if (error) throw new AppError(502, "DB_ERROR", error.message);
  if (!data) throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  refreshIndex();

  await logEvent({
    actor,
    role: "admin",
    action: "admin:soft_delete_product",
    source: "adminService",
    input: { productId },
    output: { id: data.id, name: data.name, isDeleted: true },
    status: "ok",
  });

  return { id: data.id, name: data.name, isDeleted: true };
}

export async function restockProduct({
  productId,
  quantity,
  confirmed,
  actor = "admin",
}) {
  if (confirmed !== true) {
    throw new AppError(
      400,
      "CONFIRMATION_REQUIRED",
      "Restocking requires explicit confirmation (confirmed: true)",
    );
  }
  const { data: existing, error: fetchErr } = await runExternal(
    () =>
      supabase
        .from("products")
        .select("*")
        .eq("id", productId)
        .eq("is_deleted", false)
        .maybeSingle(),
    { label: "supabase:admin_restock_fetch" },
  );
  if (fetchErr) throw new AppError(502, "DB_ERROR", fetchErr.message);
  if (!existing) throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");

  const nextStock = Number(existing.current_stock ?? 0) + Number(quantity);
  const { data: updated, error: updErr } = await runExternal(
    () =>
      supabase
        .from("products")
        .update({ current_stock: nextStock })
        .eq("id", productId)
        .select("*")
        .single(),
    { label: "supabase:admin_restock_update" },
  );
  if (updErr) throw new AppError(502, "DB_ERROR", updErr.message);

  await logEvent({
    actor,
    role: "admin",
    action: "admin:restock",
    source: "adminService",
    input: { productId, addedQuantity: quantity },
    output: { name: updated.name, newStock: Number(updated.current_stock) },
    status: "ok",
  });

  // Clear low-stock alert tracking once restocked above threshold
  const threshold = Number(updated.low_stock_threshold ?? 10);
  if (Number(updated.current_stock) > threshold) {
    const alertState = await readAlertState();
    if (alertState[productId]) {
      delete alertState[productId];
      await writeAlertState(alertState);
    }
  }

  return {
    id: updated.id,
    name: updated.name,
    previousStock: Number(existing.current_stock ?? 0),
    addedQuantity: quantity,
    stock: Number(updated.current_stock),
  };
}

export async function listAdminProducts({ includeDeleted = false } = {}) {
  const { data, error } = await runExternal(() => {
    let q = supabase
      .from("products")
      .select("*")
      .order("name", { ascending: true });
    if (!includeDeleted) q = q.eq("is_deleted", false);
    return q;
  }, { label: "supabase:admin_list_products" });

  if (error) throw new AppError(502, "DB_ERROR", error.message);

  return (data || []).map((p) => ({
    id: p.id,
    name: p.name,
    unit: p.unit ?? null,
    unitPrice: p.unit_price !== null && p.unit_price !== undefined ? Number(p.unit_price) : 0,
    stock: Number(p.current_stock ?? 0),
    lowStockThreshold: Number(p.low_stock_threshold ?? 10),
    inStock: Number(p.current_stock ?? 0) > 0,
    isDeleted: Boolean(p.is_deleted),
  }));
}

export async function updateAdminProduct({ productId, patch, actor = "admin" }) {
  const updates = {};
  if (patch.name !== undefined) updates.name = patch.name;
  if (patch.unit !== undefined) updates.unit = patch.unit;
  if (patch.unitPrice !== undefined) updates.unit_price = patch.unitPrice;
  if (patch.lowStockThreshold !== undefined) {
    updates.low_stock_threshold = patch.lowStockThreshold;
  }
  if (Object.keys(updates).length === 0) {
    throw new AppError(400, "VALIDATION_ERROR", "No valid product fields to update");
  }

  const { data, error } = await runExternal(
    () =>
      supabase
        .from("products")
        .update(updates)
        .eq("id", productId)
        .eq("is_deleted", false)
        .select("*")
        .maybeSingle(),
    { label: "supabase:admin_patch_product" },
  );
  if (error) throw new AppError(502, "DB_ERROR", error.message);
  if (!data) throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  refreshIndex();

  await logEvent({
    actor,
    role: "admin",
    action: "admin:update_product",
    source: "adminService",
    input: { productId, updates },
    output: { name: data.name, unitPrice: Number(data.unit_price ?? 0) },
    status: "ok",
  });

  return {
    id: data.id,
    name: data.name,
    unit: data.unit ?? null,
    unitPrice: Number(data.unit_price ?? 0),
    stock: Number(data.current_stock ?? 0),
    lowStockThreshold: Number(data.low_stock_threshold ?? 10),
    inStock: Number(data.current_stock ?? 0) > 0,
  };
}

/**
 * Return low-stock items (per-item threshold) and suppress repeat audit/SSE
 * alert notifications until the product is restocked above threshold.
 */
export async function getLowStockAlerts({ actor = "admin" } = {}) {
  const { data, error } = await runExternal(
    () =>
      supabase
        .from("products")
        .select("id, name, unit, current_stock, low_stock_threshold")
        .eq("is_deleted", false)
        .order("current_stock", { ascending: true }),
    { label: "supabase:admin_low_stock_alerts" },
  );
  if (error) throw new AppError(502, "DB_ERROR", error.message);

  const alertState = await readAlertState();
  let stateChanged = false;
  const activeIds = new Set();
  const alerts = [];
  const newlyTriggered = [];

  for (const p of data || []) {
    const stock = Number(p.current_stock ?? 0);
    const threshold = Number(p.low_stock_threshold ?? 10);
    if (stock <= threshold) {
      activeIds.add(p.id);
      const existing = alertState[p.id];
      const isNew = !existing;
      const firstAlertedAt = existing?.firstAlertedAt || new Date().toISOString();

      if (isNew) {
        alertState[p.id] = { firstAlertedAt, stock, threshold };
        stateChanged = true;
        newlyTriggered.push({ id: p.id, name: p.name, stock, threshold });
      }

      alerts.push({
        id: p.id,
        productId: p.id,
        name: p.name,
        unit: p.unit ?? null,
        stock,
        threshold,
        severity: stock <= 0 ? "out_of_stock" : "low_stock",
        firstAlertedAt,
        isNew,
      });
    }
  }

  if (newlyTriggered.length > 0) {
    await logEvent({
      actor,
      role: "admin",
      action: "alert:low_stock",
      source: "adminService",
      input: { newAlertsCount: newlyTriggered.length },
      output: { items: newlyTriggered.slice(0, 10) },
      status: "ok",
    });
  }

  for (const trackedId of Object.keys(alertState)) {
    if (!activeIds.has(trackedId)) {
      delete alertState[trackedId];
      stateChanged = true;
    }
  }

  if (stateChanged) {
    await writeAlertState(alertState);
  }

  return alerts;
}

export function mapApprovalRow(row) {
  return {
    ...row,
    requestedBy: row.requested_by ?? "customer",
    createdAt: row.created_at,
    note: row.decision_note || "",
  };
}

export function mapComplaintRow(row, userMap = new Map()) {
  const replies = row.admin_reply
    ? [{ message: row.admin_reply, at: row.replied_at || row.created_at }]
    : [];
  return {
    ...row,
    orderId: row.order_id,
    customerName: userMap.get(row.user_id) || "Customer",
    createdAt: row.created_at,
    item: row.item_name,
    replies,
  };
}

export function mapReturnRow(row) {
  return {
    ...row,
    orderId: row.order_id,
    item: row.item_name || "Order cancellation",
    quantity: 1,
    policyOutcome: row.policy_citation || null,
    refundId: row.refund_id ?? null,
    refundStatus: row.refund_status ?? null,
    refundAmount:
      row.refund_amount !== null && row.refund_amount !== undefined
        ? Number(row.refund_amount)
        : null,
    refundedAt: row.refunded_at ?? null,
    createdAt: row.created_at,
  };
}

export async function listApprovals({ status } = {}) {
  const rows = await listRows("approvals", { eq: status ? { status } : {}, limit: 100 });
  return rows.map(mapApprovalRow);
}

export async function listComplaints({ status } = {}) {
  const rows = await listRows("complaints", { eq: status ? { status } : {}, limit: 100 });
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const userMap = new Map();
  if (userIds.length > 0) {
    const { data: users } = await runExternal(
      () =>
        supabase
          .from("users")
          .select("id, owner_name, business_name")
          .in("id", userIds),
      { label: "supabase:complaint_users" },
    );
    for (const u of users || []) {
      userMap.set(u.id, u.business_name || u.owner_name || "Customer");
    }
  }
  return rows.map((r) => mapComplaintRow(r, userMap));
}

export async function replyComplaint({ complaintId, message, actor = "admin" }) {
  const existing = await getRowById("complaints", complaintId);
  if (!existing) {
    throw new AppError(404, "COMPLAINT_NOT_FOUND", "Complaint not found");
  }
  const updated = await updateRowById("complaints", complaintId, {
    admin_reply: message,
    status: "replied",
    replied_at: new Date().toISOString(),
  });

  await logEvent({
    actor,
    role: "admin",
    action: "admin:reply_complaint",
    source: "adminService",
    input: { complaintId, message },
    output: { status: updated.status },
    status: "ok",
  });

  return mapComplaintRow(updated);
}

export async function listReturns({ status } = {}) {
  const rows = await listRows("returns", { eq: status ? { status } : {}, limit: 100 });
  return rows.map(mapReturnRow);
}

export async function decideApproval({
  approvalId,
  decision,
  note = "",
  actor = "admin",
  overrideRazorpay = null,
}) {
  const approval = await getRowById("approvals", approvalId);
  if (!approval) {
    throw new AppError(404, "APPROVAL_NOT_FOUND", "Approval request not found");
  }
  if (approval.status !== "pending") {
    throw new AppError(
      409,
      "APPROVAL_ALREADY_DECIDED",
      `Approval was already ${approval.status}`,
    );
  }

  const nextStatus = decision === "approve" ? "approved" : "rejected";
  const updated = await updateRowById("approvals", approvalId, {
    status: nextStatus,
    decision_note: note,
    decided_by: actor,
    decided_at: new Date().toISOString(),
  });

  // Sync linked return / cancellation order status and process Razorpay refund when paid
  const returnId = approval.details?.returnId || null;
  const orderId = approval.details?.orderId || null;
  let refund = null;
  let updatedDetails = approval.details && typeof approval.details === "object"
    ? { ...approval.details }
    : {};

  if (returnId) {
    await updateRowById("returns", returnId, { status: nextStatus });
  }

  if (
    decision === "approve" &&
    (approval.kind === "cancellation" || approval.kind === "return") &&
    orderId
  ) {
    let order = null;
    try {
      order = await getOrderByIdScoped(orderId, { role: "admin", userId: null });
    } catch {
      order = null;
    }

    if (order && (order.paymentStatus === "paid" || order.paymentStatus === "refunded") && order.razorpayPaymentId) {
      const shouldRestoreStock =
        approval.kind === "cancellation" || approval.details?.isOpened === false;
      try {
        refund = await refundPaidOrder({
          orderId,
          returnId,
          reason: approval.details?.reason || note || approval.kind,
          restoreStock: shouldRestoreStock,
          actor,
          overrideRazorpay,
        });
        updatedDetails = {
          ...updatedDetails,
          refundId: refund.refundId,
          refundStatus: refund.refundStatus,
          refundAmount: refund.refundAmount,
          stockRestored: refund.stockRestored,
        };
      } catch (refundErr) {
        refund = {
          refundStatus: "failed",
          error: refundErr?.message || "Refund failed",
        };
        updatedDetails = {
          ...updatedDetails,
          refundStatus: "failed",
          refundError: refundErr?.message || "Refund failed",
        };
        if (returnId) {
          try {
            await updateRowById("returns", returnId, { refund_status: "failed" });
          } catch {}
        }
      }
      await updateRowById("approvals", approvalId, { details: updatedDetails });
      updated.details = updatedDetails;
    } else if (approval.kind === "cancellation") {
      await runExternal(
        () =>
          supabase
            .from("orders")
            .update({ status: "cancelled" })
            .eq("id", orderId),
        { label: "supabase:cancel_order_on_approval" },
      );
    }
  }

  await logEvent({
    actor,
    role: "admin",
    action: "admin:decide_approval",
    source: "adminService",
    input: { approvalId, decision, note },
    output: {
      status: nextStatus,
      kind: approval.kind,
      ...(refund ? { refundStatus: refund.refundStatus, refundId: refund.refundId } : {}),
    },
    status: "ok",
  });

  const mapped = mapApprovalRow(updated);
  if (refund) mapped.refund = refund;
  return mapped;
}

export async function getDailySummary({ date } = {}) {
  const { date: istDate, start, end } = getIstDayRange(date);

  const [ordersRes, productsRes, complaints, returnsList, approvals] =
    await Promise.all([
      runExternal(
        () =>
          supabase
            .from("orders")
            .select("id, total_amount, status, payment_status, created_at")
            .gte("created_at", start)
            .lte("created_at", end),
        { label: "supabase:summary_orders" },
      ),
      runExternal(
        () =>
          supabase
            .from("products")
            .select("id, name, current_stock, low_stock_threshold, is_deleted")
            .eq("is_deleted", false),
        { label: "supabase:summary_products" },
      ),
      listRows("complaints", { limit: 200 }),
      listRows("returns", { limit: 200 }),
      listRows("approvals", { eq: { status: "pending" }, limit: 100 }),
    ]);

  let orders = [];
  if (ordersRes.error) {
    if (!isOrdersTableMissing(ordersRes.error)) {
      throw new AppError(502, "DB_ERROR", ordersRes.error.message);
    }
  } else {
    orders = ordersRes.data || [];
  }

  const paidOrders = orders.filter((o) => o.payment_status === "paid");
  const pendingPayments = orders.filter((o) => o.payment_status !== "paid" && o.status !== "cancelled");
  const revenue = Number(
    paidOrders
      .reduce((acc, o) => acc + Number(o.total_amount || 0), 0)
      .toFixed(2),
  );

  const inDay = (iso) => iso && iso >= start && iso <= end;
  const dayComplaints = complaints.filter((c) => inDay(c.created_at));
  const dayReturns = returnsList.filter((r) => inDay(r.created_at));

  const allLowStock = (productsRes.data || [])
    .filter((p) => {
      const stock = Number(p.current_stock ?? 0);
      const threshold = Number(p.low_stock_threshold ?? 10);
      return stock <= threshold;
    })
    .map((p) => ({
      id: p.id,
      productId: p.id,
      name: p.name,
      stock: Number(p.current_stock ?? 0),
      threshold: Number(p.low_stock_threshold ?? 10),
    }));

  return {
    date: istDate,
    orders: orders.length,
    ordersCount: orders.length,
    paidOrdersCount: paidOrders.length,
    pendingPayments: pendingPayments.length,
    pendingPaymentsCount: pendingPayments.length,
    revenue,
    currency: "INR",
    complaints: dayComplaints.length,
    complaintsCount: dayComplaints.length,
    returns: dayReturns.length,
    returnsCount: dayReturns.length,
    pendingApprovalsCount: approvals.length,
    lowStock: allLowStock.length,
    lowStockCount: allLowStock.length,
    lowStockItems: allLowStock.slice(0, 25),
  };
}
