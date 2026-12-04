const UUID_EXACT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_INLINE_RE =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/**
 * Format a raw database UUID into a short human-friendly reference code
 * (e.g. ORD-68DACC) for UI display while keeping raw UUIDs intact for API calls.
 */
export function formatShortId(rawId, prefix = "ID") {
  if (rawId === null || rawId === undefined || rawId === "") return "—";
  const str = String(rawId).trim();
  if (UUID_EXACT_RE.test(str)) {
    const code = str.slice(0, 6).toUpperCase();
    return prefix ? `${prefix}-${code}` : `#${code}`;
  }
  return str;
}

export function formatOrderId(id) {
  return formatShortId(id, "ORD");
}

export function formatProductId(id) {
  return formatShortId(id, "PRD");
}

export function formatUserId(id) {
  if (!id) return "—";
  const lower = String(id).trim().toLowerCase();
  if (lower === "admin") return "Store Owner";
  if (lower === "system") return "Copilot System";
  if (lower === "anonymous") return "Guest";
  if (lower === "razorpay" || lower === "razorpay_webhook") return "Razorpay";
  return formatShortId(id, "USR");
}

export function formatReturnId(id) {
  return formatShortId(id, "RET");
}

export function formatComplaintId(id) {
  return formatShortId(id, "CMP");
}

export function formatApprovalId(id) {
  return formatShortId(id, "APR");
}

export function replaceInlineUuids(text, prefix = "#") {
  return String(text || "").replace(UUID_INLINE_RE, (match) => {
    const code = match.slice(0, 6).toUpperCase();
    return prefix === "#" ? `#${code}` : `${prefix}-${code}`;
  });
}
