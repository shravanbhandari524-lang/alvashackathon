"use client";

import { formatINR } from "@/lib/money";

export default function MockCheckoutDialog({
  dialog,
  onSuccess,
  onFail,
  onClose,
  disabled = false,
}) {
  if (!dialog) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mock-checkout-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/45 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-xl border border-outline-variant bg-surface-container-lowest p-5 text-on-surface sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-outline-variant/70 pb-3.5">
          <div>
            <h2
              id="mock-checkout-title"
              className="text-base font-semibold tracking-tight text-on-surface"
            >
              Razorpay Test Checkout (Mock Mode)
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-on-surface-variant">
              Order {dialog.orderId} · {dialog.razorpayOrderId}
            </p>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={onClose}
            aria-label="Close mock checkout"
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-on-surface-variant transition-colors hover:bg-surface-container-low"
          >
            Close
          </button>
        </div>

        <div className="my-4 space-y-2 rounded-lg bg-surface-container-low p-4">
          <p className="text-xs font-medium text-on-surface-variant">Amount to pay</p>
          <p className="text-2xl font-semibold tracking-tight tabular-nums text-on-surface">
            {formatINR(dialog.amount, { unit: "paise", currency: dialog.currency })}
          </p>
          <p className="text-xs text-on-surface-variant">
            Test hint: <span className="font-mono text-on-surface">success@razorpay</span>{" "}
            succeeds · <span className="font-mono text-on-surface">failure@razorpay</span>{" "}
            fails
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={disabled}
            onClick={onClose}
            className="min-h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-sm font-medium text-on-surface hover:bg-surface-container-low disabled:opacity-50"
          >
            Close Modal
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onFail}
            className="min-h-10 rounded-lg border border-error/40 bg-error-container px-3.5 py-2 text-sm font-medium text-on-error-container hover:opacity-90 disabled:opacity-50"
          >
            Simulate Fail
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onSuccess}
            className="min-h-10 rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary disabled:opacity-50"
          >
            Simulate Success
          </button>
        </div>
      </div>
    </div>
  );
}
