import {
  formatApprovalId,
  formatComplaintId,
  formatItemName,
  formatLabel,
  formatOrderId,
  formatPolicyCitation,
  formatProductId,
  formatReturnId,
  formatUserId,
  replaceInlineUuids,
} from "./formatId.js";

const ACTION_LABELS = {
  "chat:turn": "Chat Message",
  "tool:search_products": "Searched Catalog",
  "tool:get_product": "Viewed Item Details",
  "tool:check_stock": "Checked Stock",
  "tool:create_order": "Created Order",
  "tool:list_orders": "Viewed Orders",
  "tool:get_order": "Viewed Order",
  "tool:get_payment_status": "Checked Payment Status",
  "tool:search_policy": "Checked Store Policy",
  "tool:request_cancellation": "Cancellation Request",
  "tool:request_return": "Return Request",
  "tool:create_complaint": "Filed Complaint",
  "tool:update_price": "Updated Item Price",
  "tool:add_product": "Added New Item",
  "tool:soft_delete_product": "Removed Item",
  "tool:restock": "Restocked Inventory",
  "tool:list_complaints": "Viewed Complaints",
  "tool:reply_complaint": "Replied to Complaint",
  "tool:list_returns": "Viewed Returns",
  "tool:daily_summary": "Generated Daily Summary",
  "tool:decide_approval": "Owner Approval Decision",
  "order:create": "Order Placed",
  "order:expired_batch": "Expired Unpaid Orders",
  "complaint:create": "Complaint Logged",
  "payment:create": "Started Payment",
  "payment:verify": "Verified Payment",
  "payment:finalize": "Payment Completed",
  "payment:failed": "Payment Failed",
  "payment:refund": "Issued Refund",
  "payment:webhook": "Razorpay Webhook",
  "payment:webhook_ignored": "Razorpay Webhook Ignored",
  "invoice:generate": "Generated Tax Invoice",
  "admin:add_product": "Added Catalog Item",
  "admin:update_product": "Edited Catalog Item",
  "admin:update_price": "Updated Item Price",
  "admin:soft_delete": "Removed Catalog Item",
  "admin:restock": "Restocked Inventory",
  "admin:reply_complaint": "Replied to Complaint",
  "admin:decide_approval": "Owner Approval Decision",
  "alert:low_stock": "Low-Stock Alert",
  "auth:signup": "Customer Registered",
  "auth:login_ok": "Signed In",
  "auth:login_failed": "Sign-In Failed",
  "auth:google_login": "Google Sign-In",
  "auth:google_login_failed": "Google Sign-In Failed",
  "auth:permission_denied": "Access Blocked",
  "auth:password_updated": "Password Updated",
  "auth:password_update_failed": "Password Update Failed",
  "rate_limit:exceeded": "Rate Limit Triggered",
  "rate_limit:daily_quota": "Daily Message Cap Reached",
  "llm:invoke_failed": "AI Fallback Triggered",
  "http_error": "Server Request Error",
};

function titleize(text) {
  return String(text || "")
    .replace(/^(tool|admin|auth|payment|order):/i, "")
    .replace(/[_:-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatAuditActor(actor, role) {
  const friendly = formatUserId(actor);
  if (friendly === "Store Owner" || friendly === "Copilot System" || friendly === "Razorpay") {
    return friendly;
  }
  if (friendly === "Guest") {
    return role === "admin" ? "Owner (Guest)" : "Guest";
  }
  if (role === "admin") return `Owner (${friendly})`;
  if (role === "customer") return `Customer (${friendly})`;
  return friendly;
}

export function formatAuditRole(role) {
  const r = String(role || "").toLowerCase();
  if (r === "admin") return "Owner";
  if (r === "customer") return "Customer";
  if (r === "system") return "System";
  return "Guest";
}

export function formatAuditAction(action) {
  const key = String(action || "").trim();
  return ACTION_LABELS[key] || titleize(key) || "System Event";
}

function tryParseJson(val) {
  if (val && typeof val === "object") return val;
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function formatKeyName(key) {
  const map = {
    orderId: "Order",
    productId: "Item",
    complaintId: "Complaint",
    returnId: "Return",
    approvalId: "Request",
    itemName: "Item",
    unitPrice: "Price",
    totalAmount: "Total",
    addedQuantity: "Added",
    previousStock: "Was",
    newStock: "Now",
    stock: "In stock",
    duration_ms: "Time",
    replyPreview: "Reply",
    refundId: "Refund",
    refundStatus: "Refund status",
    refundAmount: "Refunded",
    invoiceNumber: "Invoice",
    paymentStatus: "Payment",
  };
  if (map[key]) return map[key];
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function cleanSummaryText(str) {
  return replaceInlineUuids(String(str || ""))
    .replace(/__([^_]+)__/g, "$1")
    .trim();
}

function formatFieldValue(key, value) {
  if (value === null || value === undefined || value === "") return null;
  if (key === "orderId" || key === "order_id") return formatOrderId(value);
  if (key === "productId" || key === "product_id") return formatProductId(value);
  if (key === "complaintId" || key === "complaint_id") return formatComplaintId(value);
  if (key === "returnId" || key === "return_id") return formatReturnId(value);
  if (key === "approvalId" || key === "approval_id") return formatApprovalId(value);
  if (key === "userId" || key === "user_id" || key === "requested_by") return formatUserId(value);
  if (key === "itemName" || key === "productName" || key === "item" || key === "name") {
    return formatItemName(value);
  }
  if (key === "policyCitation" || key === "policy_citation" || key === "citation") {
    return formatPolicyCitation(value);
  }
  if (key === "status" || key === "paymentStatus" || key === "refundStatus" || key === "kind") {
    return formatLabel(value);
  }
  if (key === "duration_ms" && Number.isFinite(Number(value))) return `${value}ms`;
  if ((key === "totalAmount" || key === "unitPrice" || key === "refundAmount" || key === "revenue") && Number.isFinite(Number(value))) {
    return `₹${Number(value)}`;
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    return value
      .slice(0, 4)
      .map((item) => {
        if (item && typeof item === "object") {
          const rawName = item.productName || item.name;
          const name = rawName ? formatItemName(rawName) : formatProductId(item.productId || item.id);
          return item.quantity ? `${item.quantity}x ${name}` : name;
        }
        return cleanSummaryText(item);
      })
      .join(", ");
  }
  if (typeof value === "object") {
    return Object.entries(value)
      .slice(0, 3)
      .map(([k, v]) => `${formatKeyName(k)}: ${cleanSummaryText(v)}`)
      .join(", ");
  }
  return cleanSummaryText(value);
}

const SKIP_NOISY_KEYS = new Set(["sessionId", "stepCount", "confirmed", "duration_ms"]);

/**
 * Convert raw JSON / tool summaries into short plain-English descriptions.
 */
export function formatAuditSummary(rawSummary, rawObject = null) {
  const obj = rawObject && typeof rawObject === "object"
    ? rawObject
    : tryParseJson(rawSummary);

  if (!obj) {
    const str = String(rawSummary || "").trim();
    return str ? cleanSummaryText(str) : "—";
  }

  if (Array.isArray(obj)) {
    if (obj.length === 0) return "None found";
    return `${obj.length} item${obj.length === 1 ? "" : "s"}`;
  }

  // Targeted friendly phrases for the most frequent operations
  if (typeof obj.message === "string" && !obj.code && !obj.orderId) {
    return cleanSummaryText(obj.message);
  }
  if (obj.code && obj.message) {
    return `${titleize(obj.code)}: ${cleanSummaryText(obj.message)}`;
  }
  if (obj.replyPreview) {
    return cleanSummaryText(obj.replyPreview);
  }
  if (obj.invoiceNumber) {
    return `Invoice ${obj.invoiceNumber}${obj.alreadyPaid ? " (already issued)" : ""}`;
  }
  if (obj.name && obj.newStock !== undefined) {
    return `${formatItemName(obj.name)}: ${obj.newStock} in stock`;
  }
  if (obj.addedQuantity !== undefined && obj.productId) {
    return `Added +${obj.addedQuantity} units (${formatProductId(obj.productId)})`;
  }
  if (obj.decision && obj.approvalId) {
    const verb = obj.decision === "approve" ? "Approved" : "Rejected";
    return `${verb} ${formatApprovalId(obj.approvalId)}${obj.note ? ` — "${obj.note}"` : ""}`;
  }
  if (obj.refundId) {
    return `Refund ${obj.refundId} (${obj.refundStatus || "processed"}${obj.refundAmount ? `, ₹${obj.refundAmount}` : ""})`;
  }
  if (obj.ordersCount !== undefined && obj.revenue !== undefined) {
    return `${obj.ordersCount} orders, ₹${obj.revenue} revenue (${obj.date || "today"})`;
  }
  if (obj.query !== undefined && Object.keys(obj).length <= 2) {
    return obj.query ? `Query: "${obj.query}"` : "Full catalog";
  }

  const parts = [];
  for (const [k, v] of Object.entries(obj)) {
    if (SKIP_NOISY_KEYS.has(k)) continue;
    if (v === null || v === undefined || v === "") continue;
    const formatted = formatFieldValue(k, v);
    if (!formatted) continue;
    parts.push(`${formatKeyName(k)}: ${formatted}`);
    if (parts.length >= 4) break;
  }

  return parts.length > 0 ? parts.join(" · ") : "Completed";
}
