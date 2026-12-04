"use client";

import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import OrderCard from "@/components/orders/OrderCard";

export default function OrderList({
  orders = [],
  loading = false,
  error = null,
  onRetry,
  onPay,
  activeOrderId = null,
  isProcessing = false,
  onInvoiceError = null,
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-outline-variant/70 bg-surface-container-low px-4 py-3">
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="mt-0.5 h-5 w-5 shrink-0 text-primary"
        >
          <path
            fillRule="evenodd"
            d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.253a.25.25 0 0 1 .244.304l-.459 2.066A1.75 1.75 0 0 0 10.747 15H11a.75.75 0 0 0 0-1.5h-.253a.25.25 0 0 1-.244-.304l.459-2.066A1.75 1.75 0 0 0 9.253 9H9Z"
            clipRule="evenodd"
          />
        </svg>
        <p className="text-sm leading-relaxed text-on-surface-variant">
          <span className="font-medium text-on-surface">Test Mode:</span> Use UPI ID{" "}
          <code className="rounded border border-outline-variant bg-surface-container-lowest px-1.5 py-0.5 font-mono text-xs text-primary">
            success@razorpay
          </code>{" "}
          to succeed or{" "}
          <code className="rounded border border-outline-variant bg-surface-container-lowest px-1.5 py-0.5 font-mono text-xs text-tertiary">
            failure@razorpay
          </code>{" "}
          to fail.
        </p>
      </div>

      {loading ? (
        <Loading label="Loading orders..." />
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : orders.length === 0 ? (
        <Empty
          title="No orders found"
          description="Orders placed through the Operations Copilot chat will appear here."
        />
      ) : (
        <section aria-label="Customer Orders" className="space-y-4">
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              onPay={onPay}
              isPayingThisOrder={isProcessing && activeOrderId === order.id}
              checkoutDisabled={isProcessing}
              onInvoiceError={onInvoiceError}
            />
          ))}
        </section>
      )}
    </div>
  );
}
