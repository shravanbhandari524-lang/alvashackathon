"use client";

import { useState } from "react";

function formatRupees(amount, currency = "INR") {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) {
    return `${currency} ${amount}`;
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency || "INR",
    minimumFractionDigits: 2,
  }).format(numericAmount);
}

export default function PaymentRequestCard({ paymentRequest }) {
  const [placeholderNotice, setPlaceholderNotice] = useState(false);

  if (!paymentRequest) return null;

  return (
    <div className="rounded-lg bg-surface-container-low p-3.5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-on-surface-variant">
            Payment Request · {paymentRequest.orderId}
          </span>
          <span className="text-xl font-semibold tracking-tight tabular-nums text-on-surface">
            {formatRupees(paymentRequest.amount, paymentRequest.currency)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setPlaceholderNotice(true)}
          title="Payment checkout placeholder until F3"
          className="min-h-10 shrink-0 rounded-lg border border-primary-container bg-primary-container px-4 py-2 text-center text-sm font-medium text-on-primary transition-colors hover:border-primary hover:bg-primary"
        >
          Pay now
        </button>
      </div>

      <p className="mt-2 text-xs text-on-surface-variant">
        {placeholderNotice
          ? "Placeholder: Razorpay test checkout will be connected in task F3."
          : "Checkout placeholder (Razorpay integration coming in F3)."}
      </p>
    </div>
  );
}
