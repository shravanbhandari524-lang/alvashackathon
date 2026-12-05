import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { computeDailySummary } from "../analytics/analyticsService.js";
import { logEvent } from "../audit/logger.js";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { AppError } from "../middleware/error.middleware.js";
import { notify, notifyAdmin } from "../notifications/notify.js";
import {
  getOrderByIdScoped,
  isOrdersTableMissing,
} from "../orders/orderService.js";
import { refundPaidOrder } from "../payments/razorpayService.js";
import { refreshIndex } from "../tools/match.js";
import { parseOptionalIstRange } from "../utils/istDate.js";
import { getRowById, listRows, updateRowById } from "./opsStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALERTS_STATE_FILE = path.resolve(__dirname, "../logs/alerts_state.json");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function isMissingCategoryColumn(error) {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /category/i.test(error.message || "")
  );
}

function mapAdminProduct(row, aliasMap = new Map()) {
  const aliases = aliasMap.get(row.id) || [];
  return {
    id: row.id,
    name: row.name,
    category: row.category ?? null,
    unit: row.unit ?? null,
    unitPrice:
      row.unit_price !== null && row.unit_price !== undefined
        ? Number(row.unit_price)
        : 0,
    stock: Number(row.current_stock ?? 0),
    lowStockThreshold: Number(row.low_stock_threshold ?? 10),
    inStock: Number(row.current_stock ?? 0) > 0,
    isDeleted: Boolean(row.is_deleted),
    deletedAt: row.deleted_at ?? null,
    aliases,
  };
}

async function fetchAliasesForProductIds(productIds) {
  const aliasMap = new Map();
  if (!Array.isArray(productIds) || productIds.length === 0) return aliasMap;
  const { data, error } = await runExternal(
    () =>
      supabase
        .from("product_alias")
        .select("product_id, alias, source")
        .in("product_id", productIds),
    { label: "supabase:fetch_product_aliases" },
  );
  if (error || !Array.isArray(data)) return aliasMap;
  for (const row of data) {
    if (!aliasMap.has(row.product_id)) aliasMap.set(row.product_id, []);
    aliasMap.get(row.product_id).push(row.alias);
  }
  return aliasMap;
}

async function syncProductAliases(productId, productName, aliases) {
  if (!Array.isArray(aliases)) return [];
  const cleaned = [
    ...new Set(
      aliases
        .map((a) => String(a || "").trim())
        .filter((a) => a.length > 0 && a.toLowerCase() !== String(productName || "").trim().toLowerCase()),
    ),
  ].slice(0, 30);

  await runExternal(
    () =>
      supabase
        .from("product_alias")
        .delete()
        .eq("product_id", productId)
        .eq("source", "manual"),
    { label: "supabase:clear_manual_aliases" },
  );

  if (cleaned.length > 0) {
    const rows = cleaned.map((alias) => ({
      product_id: productId,
      alias,
      alias_norm: alias.toLowerCase().replace(/\s+/g, " ").trim(),
      lang: "en",
      source: "manual",
    }));
    await runExternal(
      () =>
        supabase
          .from("product_alias")
          .upsert(rows, { onConflict: "product_id,alias_norm", ignoreDuplicates: true }),
      { label: "supabase:upsert_manual_aliases" },
    );
  }
  return cleaned;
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
  const { data: before } = await runExternal(
    () =>
      supabase
        .from("products")
        .select("id, name, unit_price")
        .eq("id", productId)
        .eq("is_deleted", false)
        .maybeSingle(),
    { label: "supabase:admin_update_price_before" },
  );
  if (!before) throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");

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
    output: {
      name: data.name,
      oldPrice: Number(before.unit_price ?? 0),
      newPrice: Number(data.unit_price),
      unitPrice: Number(data.unit_price),
    },
    status: "ok",
  });

  await notifyAdmin("catalog_updated", {
    title: `Price Updated: ${data.name}`,
    body: `Unit price updated from ₹${Number(before.unit_price ?? 0).toFixed(2)} to ₹${Number(data.unit_price).toFixed(2)}.`,
    link: "/dashboard",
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
  category = null,
  unit = "unit",
  unitPrice,
  currentStock = 0,
  lowStockThreshold = 10,
  aliases = [],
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

  const insertPayload = {
    user_id: ownerId,
    name,
    unit,
    unit_price: unitPrice,
    current_stock: currentStock,
    low_stock_threshold: lowStockThreshold,
    is_deleted: false,
    ...(category ? { category } : {}),
  };

  let { data, error } = await runExternal(
    () => supabase.from("products").insert(insertPayload).select("*").single(),
    { label: "supabase:admin_add_product" },
  );
  if (error && isMissingCategoryColumn(error)) {
    delete insertPayload.category;
    const retry = await runExternal(
      () => supabase.from("products").insert(insertPayload).select("*").single(),
      { label: "supabase:admin_add_product_no_cat" },
    );
    data = retry.data;
    error = retry.error;
  }
  if (error) throw new AppError(502, "DB_ERROR", error.message);

  if (Array.isArray(aliases) && aliases.length > 0) {
    await syncProductAliases(data.id, data.name, aliases);
  }
  refreshIndex();

  await logEvent({
    actor,
    role: "admin",
    action: "admin:add_product",
    source: "adminService",
    input: { name, category, unit, unitPrice, currentStock },
    output: { id: data.id },
    status: "ok",
  });

  await notifyAdmin("catalog_updated", {
    title: `New Product Added: ${data.name}`,
    body: `Price ₹${Number(data.unit_price ?? 0).toFixed(2)} · Stock ${Number(data.current_stock ?? 0)}.`,
    link: "/dashboard",
  });

  return mapAdminProduct(data);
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
    output: {
      id: data.id,
      name: data.name,
      old: { isDeleted: false },
      new: { isDeleted: true },
      isDeleted: true,
    },
    status: "ok",
  });

  await notifyAdmin("catalog_updated", {
    title: `Product Removed: ${data.name}`,
    body: "Product soft-deleted from active catalog.",
    link: "/dashboard",
  });

  return { id: data.id, name: data.name, isDeleted: true };
}

export async function restoreProduct({ productId, actor = "admin" }) {
  const { data: before, error: fetchErr } = await runExternal(
    () =>
      supabase
        .from("products")
        .select("*")
        .eq("id", productId)
        .maybeSingle(),
    { label: "supabase:admin_restore_fetch" },
  );
  if (fetchErr) throw new AppError(502, "DB_ERROR", fetchErr.message);
  if (!before) throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");

  const { data: restored, error } = await runExternal(
    () =>
      supabase
        .from("products")
        .update({ is_deleted: false, deleted_at: null })
        .eq("id", productId)
        .select("*")
        .single(),
    { label: "supabase:admin_restore_product" },
  );
  if (error) throw new AppError(502, "DB_ERROR", error.message);
  refreshIndex();

  await logEvent({
    actor,
    role: "admin",
    action: "admin:restore_product",
    source: "adminService",
    input: { productId },
    output: {
      id: restored.id,
      name: restored.name,
      old: { isDeleted: Boolean(before.is_deleted) },
      new: { isDeleted: false },
    },
    status: "ok",
  });

  const aliasMap = await fetchAliasesForProductIds([restored.id]);
  return mapAdminProduct(restored, aliasMap);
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

  const prevStock = Number(existing.current_stock ?? 0);
  const nextStock = prevStock + Number(quantity);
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
    output: {
      name: updated.name,
      old: { stock: prevStock },
      new: { stock: Number(updated.current_stock) },
      newStock: Number(updated.current_stock),
    },
    status: "ok",
  });

  await notifyAdmin("catalog_updated", {
    title: `Inventory Restocked: ${updated.name}`,
    body: `Added +${quantity} (${prevStock} -> ${Number(updated.current_stock)} in stock).`,
    link: "/dashboard",
  });

  // Clear low-stock alert tracking once restocked strictly above threshold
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
    previousStock: prevStock,
    addedQuantity: quantity,
    stock: Number(updated.current_stock),
  };
}

export async function listAdminProducts({
  deleted = false,
  includeDeleted = false,
} = {}) {
  const { data, error } = await runExternal(() => {
    let q = supabase
      .from("products")
      .select("*")
      .order("name", { ascending: true });
    if (deleted) {
      q = q.eq("is_deleted", true);
    } else if (!includeDeleted) {
      q = q.eq("is_deleted", false);
    }
    return q;
  }, { label: "supabase:admin_list_products" });

  if (error) throw new AppError(502, "DB_ERROR", error.message);

  const rows = data || [];
  const aliasMap = await fetchAliasesForProductIds(rows.map((r) => r.id));
  return rows.map((p) => mapAdminProduct(p, aliasMap));
}

export async function updateAdminProduct({
  productId,
  patch,
  confirmed = false,
  actor = "admin",
}) {
  const { data: before, error: fetchErr } = await runExternal(
    () =>
      supabase
        .from("products")
        .select("*")
        .eq("id", productId)
        .eq("is_deleted", false)
        .maybeSingle(),
    { label: "supabase:admin_patch_product_before" },
  );
  if (fetchErr) throw new AppError(502, "DB_ERROR", fetchErr.message);
  if (!before) throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");

  const priceActuallyChanged =
    patch.unitPrice !== undefined &&
    Number(patch.unitPrice) !== Number(before.unit_price ?? 0);

  if (priceActuallyChanged && confirmed !== true) {
    throw new AppError(
      400,
      "CONFIRMATION_REQUIRED",
      "Changing a product price requires explicit confirmation (confirmed: true)",
    );
  }

  const updates = {};
  if (patch.name !== undefined) updates.name = patch.name;
  if (patch.category !== undefined) updates.category = patch.category;
  if (patch.unit !== undefined) updates.unit = patch.unit;
  if (patch.unitPrice !== undefined) updates.unit_price = patch.unitPrice;
  if (patch.lowStockThreshold !== undefined) {
    updates.low_stock_threshold = patch.lowStockThreshold;
  }

  if (Object.keys(updates).length === 0 && patch.aliases === undefined) {
    throw new AppError(400, "VALIDATION_ERROR", "No valid product fields to update");
  }

  const oldAliasesMap = await fetchAliasesForProductIds([productId]);
  const oldValues = {
    name: before.name,
    category: before.category ?? null,
    unit: before.unit ?? null,
    unitPrice: Number(before.unit_price ?? 0),
    lowStockThreshold: Number(before.low_stock_threshold ?? 10),
    aliases: oldAliasesMap.get(productId) || [],
  };

  let data = before;
  if (Object.keys(updates).length > 0) {
    let res = await runExternal(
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
    if (res.error && isMissingCategoryColumn(res.error)) {
      const retryUpdates = { ...updates };
      delete retryUpdates.category;
      if (Object.keys(retryUpdates).length > 0) {
        res = await runExternal(
          () =>
            supabase
              .from("products")
              .update(retryUpdates)
              .eq("id", productId)
              .eq("is_deleted", false)
              .select("*")
              .maybeSingle(),
          { label: "supabase:admin_patch_product_no_cat" },
        );
      } else {
        res = { data: before, error: null };
      }
    }
    if (res.error) throw new AppError(502, "DB_ERROR", res.error.message);
    if (!res.data) throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
    data = res.data;
  }

  if (Array.isArray(patch.aliases)) {
    await syncProductAliases(productId, data.name, patch.aliases);
  }
  refreshIndex();

  const newAliasMap = await fetchAliasesForProductIds([productId]);
  const mapped = mapAdminProduct(data, newAliasMap);

  await logEvent({
    actor,
    role: "admin",
    action: "admin:update_product",
    source: "adminService",
    input: { productId, updates, aliases: patch.aliases },
    output: {
      name: mapped.name,
      old: oldValues,
      new: {
        name: mapped.name,
        category: mapped.category,
        unit: mapped.unit,
        unitPrice: mapped.unitPrice,
        lowStockThreshold: mapped.lowStockThreshold,
        aliases: mapped.aliases,
      },
    },
    status: "ok",
  });

  await notifyAdmin("catalog_updated", {
    title: priceActuallyChanged ? `Price Updated: ${mapped.name}` : `Product Updated: ${mapped.name}`,
    body: priceActuallyChanged
      ? `Unit price changed from ₹${oldValues.unitPrice.toFixed(2)} to ₹${mapped.unitPrice.toFixed(2)}.`
      : "Product catalog details updated.",
    link: "/dashboard",
  });

  return mapped;
}

export async function bulkProducts({
  ids,
  action,
  value = null,
  confirmed,
  actor = "admin",
}) {
  if (confirmed !== true) {
    throw new AppError(
      400,
      "CONFIRMATION_REQUIRED",
      "Bulk product modification requires explicit confirmation (confirmed: true)",
    );
  }
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 50) {
    throw new AppError(400, "VALIDATION_ERROR", "ids must contain between 1 and 50 items");
  }

  const updatedIds = [];
  const failures = [];

  for (const id of ids) {
    try {
      if (action === "restock") {
        const qty = Number(value);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new AppError(400, "VALIDATION_ERROR", "Restock quantity must be > 0");
        }
        await restockProduct({ productId: id, quantity: qty, confirmed: true, actor });
        updatedIds.push(id);
      } else if (action === "set_threshold") {
        const threshold = Number(value);
        if (!Number.isFinite(threshold) || threshold < 0) {
          throw new AppError(400, "VALIDATION_ERROR", "Threshold must be >= 0");
        }
        await updateAdminProduct({
          productId: id,
          patch: { lowStockThreshold: threshold },
          confirmed: true,
          actor,
        });
        updatedIds.push(id);
      } else if (action === "soft_delete") {
        await softDeleteProduct({ productId: id, confirmed: true, actor });
        updatedIds.push(id);
      } else {
        throw new AppError(400, "VALIDATION_ERROR", `Unsupported bulk action: ${action}`);
      }
    } catch (err) {
      failures.push({
        id,
        code: err?.code || "UPDATE_FAILED",
        message: err?.message || "Failed to update item",
      });
    }
  }

  await logEvent({
    actor,
    role: "admin",
    action: "admin:bulk_products",
    source: "adminService",
    input: { action, count: ids.length, value },
    output: { updatedCount: updatedIds.length, failedCount: failures.length },
    status: failures.length > 0 && updatedIds.length === 0 ? "error" : "ok",
  });

  return {
    action,
    updatedCount: updatedIds.length,
    failedCount: failures.length,
    updatedIds,
    failures,
  };
}

/**
 * Return low-stock items (per-item threshold) and suppress repeat audit/SSE/push
 * alert notifications until the product is restocked strictly above threshold.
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
      const severity = stock <= 0 ? "out_of_stock" : "low_stock";
      const existing = alertState[p.id];
      const isNew = !existing;
      const escalatedOutOfStock =
        existing && existing.severity !== "out_of_stock" && severity === "out_of_stock";
      const firstAlertedAt = existing?.firstAlertedAt || new Date().toISOString();

      if (isNew || escalatedOutOfStock) {
        alertState[p.id] = { firstAlertedAt, stock, threshold, severity };
        stateChanged = true;
        newlyTriggered.push({ id: p.id, name: p.name, stock, threshold, severity });
      }

      alerts.push({
        id: p.id,
        productId: p.id,
        name: p.name,
        unit: p.unit ?? null,
        stock,
        threshold,
        severity,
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

    for (const item of newlyTriggered) {
      const isOos = item.severity === "out_of_stock";
      await notifyAdmin(item.severity, {
        title: isOos ? `Out of Stock: ${item.name}` : `Low Stock: ${item.name}`,
        body: isOos
          ? `${item.name} has 0 stock left. Restock recommended.`
          : `${item.name} is down to ${item.stock} (threshold: ${item.threshold}).`,
        link: "/dashboard?tab=alerts",
      });
    }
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
    archivedAt: row.archived_at ?? null,
    item: row.item_name,
    replies,
  };
}

async function loadCustomerNameMap(rows = []) {
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const userMap = new Map();
  if (userIds.length === 0) return userMap;
  const { data: users } = await runExternal(
    () =>
      supabase
        .from("users")
        .select("id, owner_name, business_name")
        .in("id", userIds),
    { label: "supabase:ops_users" },
  );
  for (const u of users || []) {
    userMap.set(u.id, u.business_name || u.owner_name || "Customer");
  }
  return userMap;
}

export function mapReturnRow(row, userMap = new Map()) {
  return {
    ...row,
    orderId: row.order_id,
    customerName: userMap.get(row.user_id) || "Customer",
    item: row.item_name || "Order cancellation",
    quantity: Number(row.quantity ?? 1),
    policyOutcome: row.policy_citation || null,
    refundId: row.refund_id ?? null,
    refundStatus: row.refund_status ?? null,
    refundAmount:
      row.refund_amount !== null && row.refund_amount !== undefined
        ? Number(row.refund_amount)
        : null,
    refundedAt: row.refunded_at ?? null,
    archivedAt: row.archived_at ?? null,
    createdAt: row.created_at,
  };
}

function filterByRange(rows, { from = null, to = null, excludeArchived = false } = {}) {
  const range = parseOptionalIstRange(from, to);
  return rows.filter((r) => {
    if (excludeArchived && r.archived_at) return false;
    if (range) {
      return r.created_at && r.created_at >= range.start && r.created_at <= range.end;
    }
    return true;
  });
}

export async function listApprovals({ status, from = null, to = null } = {}) {
  const rows = await listRows("approvals", {
    eq: status ? { status } : {},
    limit: 200,
  });
  return filterByRange(rows, { from, to }).map(mapApprovalRow);
}

export async function listComplaints({ status, userId = null, from = null, to = null } = {}) {
  const eq = {};
  if (status) eq.status = status;
  if (userId) eq.user_id = userId;
  const rows = await listRows("complaints", { eq, limit: 200 });
  const filtered = filterByRange(rows, { from, to, excludeArchived: true });
  const userMap = await loadCustomerNameMap(filtered);
  return filtered.map((r) => mapComplaintRow(r, userMap));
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

  if (existing.user_id && UUID_RE.test(String(existing.user_id))) {
    await notify(existing.user_id, "complaint_reply", {
      title: `Owner Replied to Your Complaint`,
      body: `${existing.item_name}: "${message.slice(0, 120)}"`,
      link: existing.order_id ? `/orders/${existing.order_id}` : "/chat",
    });
  }

  const userMap = await loadCustomerNameMap([updated]);
  return mapComplaintRow(updated, userMap);
}

export async function archiveComplaint({ complaintId, actor = "admin" }) {
  const existing = await getRowById("complaints", complaintId);
  if (!existing) {
    throw new AppError(404, "COMPLAINT_NOT_FOUND", "Complaint not found");
  }
  const nowIso = new Date().toISOString();
  await updateRowById("complaints", complaintId, { archived_at: nowIso });

  await logEvent({
    actor,
    role: "admin",
    action: "admin:archive_complaint",
    source: "adminService",
    input: { complaintId },
    output: { archivedAt: nowIso },
    status: "ok",
  });

  return { ok: true, id: complaintId, archivedAt: nowIso };
}

export async function listReturns({ status, userId = null, from = null, to = null } = {}) {
  const eq = {};
  if (status) eq.status = status;
  if (userId) eq.user_id = userId;
  const rows = await listRows("returns", { eq, limit: 200 });
  const filtered = filterByRange(rows, { from, to, excludeArchived: true });
  const userMap = await loadCustomerNameMap(filtered);
  return filtered.map((r) => mapReturnRow(r, userMap));
}

export async function archiveReturn({ returnId, actor = "admin" }) {
  const existing = await getRowById("returns", returnId);
  if (!existing) {
    throw new AppError(404, "RETURN_NOT_FOUND", "Return record not found");
  }
  const nowIso = new Date().toISOString();
  await updateRowById("returns", returnId, { archived_at: nowIso });

  await logEvent({
    actor,
    role: "admin",
    action: "admin:archive_return",
    source: "adminService",
    input: { returnId },
    output: { archivedAt: nowIso },
    status: "ok",
  });

  return { ok: true, id: returnId, archivedAt: nowIso };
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

  const returnId = approval.details?.returnId || null;
  const orderId = approval.details?.orderId || null;
  let refund = null;
  let updatedDetails =
    approval.details && typeof approval.details === "object"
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

    if (
      order &&
      (order.paymentStatus === "paid" || order.paymentStatus === "refunded") &&
      order.razorpayPaymentId
    ) {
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

  if (approval.requested_by && UUID_RE.test(String(approval.requested_by))) {
    await notify(approval.requested_by, "approval_decision", {
      title: `Request ${nextStatus === "approved" ? "Approved" : "Rejected"}`,
      body: `Your ${approval.kind} request was ${nextStatus}${note ? `: ${note}` : "."}`,
      link: orderId ? `/orders/${orderId}` : "/orders",
    });
  }
  await notifyAdmin("approval_decided", {
    title: `${approval.kind === "cancellation" ? "Cancellation" : "Return"} ${nextStatus === "approved" ? "Approved" : "Rejected"}`,
    body: `${orderId ? `Order ORD-${orderId.slice(0, 6).toUpperCase()} ` : ""}request marked ${nextStatus}.`,
    link: "/approvals",
  });

  const mapped = mapApprovalRow(updated);
  if (refund) mapped.refund = refund;
  return mapped;
}

export async function getDailySummary({ date } = {}) {
  return computeDailySummary({ date });
}

export async function listCustomers() {
  const { data, error } = await runExternal(
    () =>
      supabase
        .from("users")
        .select("id, business_name, owner_name, email, phone, role")
        .eq("role", "customer")
        .order("business_name", { ascending: true }),
    { label: "supabase:admin_list_customers" },
  );
  if (error) throw new AppError(502, "DB_ERROR", error.message);

  return (data || []).map((u) => ({
    id: u.id,
    businessName: u.business_name || u.owner_name || "Customer",
    ownerName: u.owner_name || u.business_name || "Customer",
    email: u.email ?? null,
    phone: u.phone ?? null,
    role: u.role || "customer",
  }));
}

const IST_YMD_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function getIstYearMonth(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const parts = IST_YMD_FMT.format(d).split("-");
  return {
    year: Number(parts[0]),
    monthIdx: Number(parts[1]) - 1,
    day: Number(parts[2]),
  };
}

function pctDeltaOrNull(cur, prev) {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev <= 0) return null;
  return Number(((cur - prev) / prev).toFixed(4));
}

function sumOrderUnits(order) {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items.reduce((acc, it) => acc + Number(it?.quantity ?? 0), 0);
  }
  return Number(order.qty ?? 0);
}

function clampNum(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function computePerfScore({ paidCount, orderCount, revDelta, returnRate }) {
  if (!orderCount || orderCount <= 0) return null;
  const paidRate = clampNum(paidCount / orderCount, 0, 1);
  const paidScore = paidRate * 40;
  const momentumScore = revDelta === null ? 15 : clampNum(15 + revDelta * 30, 0, 30);
  const retPenalty = returnRate === null ? 0 : clampNum(returnRate, 0, 1);
  const qualityScore = (1 - retPenalty) * 30;
  return Math.round(clampNum(paidScore + momentumScore + qualityScore, 0, 100));
}

/**
 * Pure aggregation computing real INR metrics & historical comparisons from DB rows.
 */
export function computeDashboardAnalytics({
  orders = [],
  returns = [],
  userId = null,
  now = new Date(),
} = {}) {
  const ymNow = getIstYearMonth(now) || { year: 2026, monthIdx: 11, day: 1 };
  const curYear = ymNow.year;
  const curMonth = ymNow.monthIdx;
  const curDay = Math.max(1, ymNow.day || 1);
  const prevYear = curYear - 1;
  const prevMonthYear = curMonth === 0 ? prevYear : curYear;
  const prevMonth = curMonth === 0 ? 11 : curMonth - 1;
  const daysInPrevMonth = new Date(Date.UTC(prevMonthYear, prevMonth + 1, 0)).getUTCDate();
  const prev2MonthYear = prevMonth === 0 ? prevMonthYear - 1 : prevMonthYear;
  const prev2Month = prevMonth === 0 ? 11 : prevMonth - 1;

  const monthlyRevenue = Array(12).fill(0);
  const prevYearMonthlyRevenue = Array(12).fill(0);
  const monthlyOrders = Array(12).fill(0);

  let activeSalesTotal = 0;
  let curMonthActiveSales = 0;
  let prevMonthActiveSales = 0;
  let prevMonthGrossSales = 0;
  let curMonthUnits = 0;
  let prevMonthUnits = 0;
  let curMonthOrderCount = 0;
  let prevMonthOrderCount = 0;
  let curMonthPaidCount = 0;
  let prevMonthPaidCount = 0;
  let prev2Rev = 0;

  for (const row of orders) {
    const ym = getIstYearMonth(row.created_at);
    if (!ym) continue;

    const status = String(row.status || "");
    const payStatus = String(row.payment_status || "");
    const isCancelledOrExpired =
      status === "cancelled" || status === "expired" || payStatus === "expired";
    const isPaid = payStatus === "paid";
    const amount = Number(row.total_amount ?? Number(row.qty ?? 0) * Number(row.rate ?? 0)) || 0;
    const units = sumOrderUnits(row);

    const isActive =
      !isCancelledOrExpired && status !== "delivered" && payStatus !== "refunded";
    if (isActive) {
      activeSalesTotal += amount;
      if (ym.year === curYear && ym.monthIdx === curMonth) {
        curMonthActiveSales += amount;
      } else if (ym.year === prevMonthYear && ym.monthIdx === prevMonth) {
        prevMonthActiveSales += amount;
      }
    }

    if (!isCancelledOrExpired && ym.year === prevMonthYear && ym.monthIdx === prevMonth) {
      prevMonthGrossSales += amount;
    }

    if (!isCancelledOrExpired && ym.year === curYear) {
      monthlyOrders[ym.monthIdx] += 1;
    }

    if (isPaid) {
      if (ym.year === curYear) {
        monthlyRevenue[ym.monthIdx] += amount;
      } else if (ym.year === prevYear) {
        prevYearMonthlyRevenue[ym.monthIdx] += amount;
      }
      if (ym.year === prev2MonthYear && ym.monthIdx === prev2Month) {
        prev2Rev += amount;
      }
    }

    if (!isCancelledOrExpired && payStatus !== "refunded") {
      if (ym.year === curYear && ym.monthIdx === curMonth) {
        curMonthUnits += units;
      } else if (ym.year === prevMonthYear && ym.monthIdx === prevMonth) {
        prevMonthUnits += units;
      }
    }

    if (!isCancelledOrExpired) {
      if (ym.year === curYear && ym.monthIdx === curMonth) {
        curMonthOrderCount += 1;
        if (isPaid) curMonthPaidCount += 1;
      } else if (ym.year === prevMonthYear && ym.monthIdx === prevMonth) {
        prevMonthOrderCount += 1;
        if (isPaid) prevMonthPaidCount += 1;
      }
    }
  }

  let curMonthReturns = 0;
  let prevMonthReturns = 0;
  for (const ret of returns) {
    const ym = getIstYearMonth(ret.created_at);
    if (!ym) continue;
    if (ym.year === curYear && ym.monthIdx === curMonth) {
      curMonthReturns += 1;
    } else if (ym.year === prevMonthYear && ym.monthIdx === prevMonth) {
      prevMonthReturns += 1;
    }
  }

  const curRev = Number((monthlyRevenue[curMonth] || 0).toFixed(2));
  const prevRev =
    prevMonthYear === curYear
      ? Number((monthlyRevenue[prevMonth] || 0).toFixed(2))
      : Number((prevYearMonthlyRevenue[prevMonth] || 0).toFixed(2));

  const roundedMonthly = monthlyRevenue.map((v) => Number(v.toFixed(2)));
  const roundedPrevYear = prevYearMonthlyRevenue.map((v) => Number(v.toFixed(2)));
  const monthlyYoy = roundedMonthly.map((v, idx) =>
    pctDeltaOrNull(v, roundedPrevYear[idx]),
  );

  const elapsed = roundedMonthly.slice(0, curMonth + 1);
  const yearTotalRevenue = Number(elapsed.reduce((a, b) => a + b, 0).toFixed(2));
  const nonZeroMonths = elapsed.filter((v) => v > 0);
  const averageMonthlyRevenue =
    nonZeroMonths.length > 0
      ? Number((yearTotalRevenue / elapsed.length).toFixed(2))
      : 0;

  const curReturnRate =
    curMonthOrderCount > 0
      ? Number((curMonthReturns / curMonthOrderCount).toFixed(4))
      : null;
  const prevReturnRate =
    prevMonthOrderCount > 0
      ? Number((prevMonthReturns / prevMonthOrderCount).toFixed(4))
      : null;
  const returnRateDelta =
    curReturnRate !== null && prevReturnRate !== null
      ? Number((curReturnRate - prevReturnRate).toFixed(4))
      : null;

  const curRevDelta = pctDeltaOrNull(curRev, prevRev);
  const prevRevDelta = pctDeltaOrNull(prevRev, prev2Rev);
  const curPerfScore = computePerfScore({
    paidCount: curMonthPaidCount,
    orderCount: curMonthOrderCount,
    revDelta: curRevDelta,
    returnRate: curReturnRate,
  });
  const prevPerfScore = computePerfScore({
    paidCount: prevMonthPaidCount,
    orderCount: prevMonthOrderCount,
    revDelta: prevRevDelta,
    returnRate: prevReturnRate,
  });
  const perfDelta =
    curPerfScore !== null && prevPerfScore !== null ? curPerfScore - prevPerfScore : null;

  const activeSalesBaseline =
    prevMonthActiveSales > 0
      ? prevMonthActiveSales
      : prevMonthGrossSales > 0
        ? prevMonthGrossSales * (curDay / daysInPrevMonth)
        : 0;
  const activeSalesDelta = pctDeltaOrNull(
    activeSalesBaseline > 0 && curMonthActiveSales > 0
      ? curMonthActiveSales
      : activeSalesBaseline > 0
        ? activeSalesTotal
        : curMonthActiveSales,
    activeSalesBaseline,
  );

  return {
    currency: "INR",
    scope: userId ? "customer" : "admin",
    userId: userId || null,
    year: curYear,
    currentMonthIndex: curMonth,
    activeSales: {
      value: Number(activeSalesTotal.toFixed(2)),
      delta: activeSalesDelta,
      lastThreeMonths: [curMonth - 2, curMonth - 1, curMonth].map((m) =>
        m >= 0 ? roundedMonthly[m] : 0,
      ),
    },
    revenue: {
      value: curRev,
      delta: curRevDelta,
      previous: prevRev,
      sparkPoints: Array.from({ length: 8 }, (_, i) => {
        const idx = curMonth - 7 + i;
        if (idx >= 0) return roundedMonthly[idx] ?? 0;
        return roundedPrevYear[12 + idx] ?? 0;
      }),
    },
    unitsSold: {
      value: Number(curMonthUnits.toFixed(2)),
      delta: pctDeltaOrNull(curMonthUnits, prevMonthUnits),
      target: null,
    },
    returnRate: {
      value: curReturnRate,
      delta: returnRateDelta,
      returnsCount: curMonthReturns,
      ordersCount: curMonthOrderCount,
    },
    salesPerformance: {
      score: curPerfScore,
      delta: perfDelta,
      note:
        curPerfScore !== null
          ? "Weighted from paid rate (40%), MoM revenue momentum (30%), and low return rate (30%)."
          : "Waiting for order activity this month.",
    },
    chart: {
      year: curYear,
      currentMonthIndex: curMonth,
      monthlyRevenue: roundedMonthly,
      prevYearMonthlyRevenue: roundedPrevYear,
      monthlyOrders,
      monthlyYoy,
      yearTotalRevenue,
      averageMonthlyRevenue,
    },
  };
}

export async function getCorbelAnalytics({ userId = null, now = new Date() } = {}) {
  const ymNow = getIstYearMonth(now) || { year: 2026, monthIdx: 11 };
  const startIso = new Date(`${ymNow.year - 1}-01-01T00:00:00.000+05:30`).toISOString();

  const [ordersRes, txRes, returnsList] = await Promise.all([
    runExternal(() => {
      let q = supabase
        .from("orders")
        .select("id, user_id, status, payment_status, total_amount, items, created_at")
        .gte("created_at", startIso);
      if (userId) q = q.eq("user_id", userId);
      return q;
    }, { label: "supabase:analytics_orders" }),
    runExternal(() => {
      let q = supabase
        .from("transactions")
        .select("id, user_id, order_id, qty, rate, status, payment_status, created_at")
        .gte("created_at", startIso);
      if (userId) q = q.eq("user_id", userId);
      return q;
    }, { label: "supabase:analytics_transactions" }),
    listRows("returns", {
      eq: userId ? { user_id: userId } : {},
      limit: 1000,
    }),
  ]);

  const combinedOrders = [];
  if (ordersRes.error) {
    if (!isOrdersTableMissing(ordersRes.error)) {
      throw new AppError(502, "DB_ERROR", ordersRes.error.message);
    }
  } else {
    combinedOrders.push(...(ordersRes.data || []));
  }

  if (!txRes.error) {
    for (const tx of txRes.data || []) {
      if (!tx.order_id) combinedOrders.push(tx);
    }
  }

  const filteredReturns = (returnsList || []).filter(
    (r) => !r.created_at || r.created_at >= startIso,
  );

  return computeDashboardAnalytics({
    orders: combinedOrders,
    returns: filteredReturns,
    userId,
    now,
  });
}
