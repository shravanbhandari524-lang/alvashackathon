/**
 * Central money conversion and formatting helpers.
 *
 * NOTE: `paymentRequest.amount` unit (rupees vs paise) is not yet confirmed
 * with the backend contract. Current mock data uses rupees (e.g. 1080 = ₹1,080.00).
 * Keeping conversion centralized here allows switching in one place once confirmed.
 */

export const PAYMENT_REQUEST_UNIT = "rupees";

export function toRupees(amount, unit = "rupees") {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) return null;
  if (unit === "paise") {
    return numeric / 100;
  }
  return numeric;
}

export function formatINR(amount, { unit = "rupees", currency = "INR" } = {}) {
  const rupees = toRupees(amount, unit);
  if (rupees === null) {
    return `${currency || "INR"} ${amount ?? ""}`.trim();
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency || "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function formatPaymentRequestAmount(amount, currency = "INR") {
  return formatINR(amount, { unit: PAYMENT_REQUEST_UNIT, currency });
}
