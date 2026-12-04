"use client";

import Link from "next/link";
import ErrorState from "@/components/ErrorState";
import InvoiceButton from "@/components/orders/InvoiceButton";
import ItemsTable from "@/components/orders/ItemsTable";
import OrderProgressTracker from "@/components/orders/OrderProgressTracker";
import PayButton from "@/components/orders/PayButton";
import PaymentStatusBadge from "@/components/orders/PaymentStatusBadge";
import { formatOrderId } from "@/lib/formatId";
import { formatINR } from "@/lib/money";

function formatOrderDate(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function OrderDetail({
  order,
  onPay,
  isProcessing = false,
  checkoutStatus = "idle",
  checkoutError = null,
  checkoutNotice = "",
  onRetryCheckout = null,
  onInvoiceError = null,
}) {
  if (!order) return null;

  const isPaid = order.paymentStatus === "paid" || order.paymentStatus === "refunded";
  const isRefunded = order.paymentStatus === "refunded" || Boolean(order.refundId);

  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/orders"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <span>← Back to Orders</span>
        </Link>
        <ol className="flex items-center gap-1.5 text-xs text-on-surface-variant">
          <li>
            <Link href="/orders" className="hover:text-on-surface">
              Orders
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li title={order.id} className="font-medium text-on-surface">
            {formatOrderId(order.id)}
          </li>
        </ol>
      </nav>

      <section
        aria-labelledby="order-summary-heading"
        className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5 sm:p-6"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1
                id="order-summary-heading"
                title={order.id}
                className="text-2xl font-semibold tracking-tight tabular-nums text-on-surface"
              >
                {formatOrderId(order.id)}
              </h1>
              <span className="text-sm font-medium text-on-surface-variant">
                {order.customerName}
              </span>
            </div>
            {order.createdAt ? (
              <p className="text-xs text-on-surface-variant">
                Placed on {formatOrderDate(order.createdAt)}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <PaymentStatusBadge
              paymentStatus={order.paymentStatus}
              orderStatus={order.status}
            />
            <span className="text-base font-semibold tracking-tight tabular-nums text-on-surface">
              {formatINR(order.totalAmount, { currency: order.currency })}
            </span>
          </div>
        </div>
      </section>

      <OrderProgressTracker order={order} />

      <ItemsTable
        items={order.items || []}
        totalAmount={order.totalAmount}
        currency={order.currency}
      />

      <section
        aria-labelledby="payment-actions-heading"
        className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5 sm:p-6"
      >
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div className="space-y-2">
            <h2
              id="payment-actions-heading"
              className="text-base font-semibold text-on-surface"
            >
              Payment &amp; Invoice
            </h2>
            <p className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-surface-container-low px-3 py-1.5 text-xs text-on-surface-variant">
              <span>Test UPI:</span>
              <code className="font-mono font-medium text-on-surface">
                success@razorpay
              </code>
              <span>succeeds ·</span>
              <code className="font-mono font-medium text-on-surface">
                failure@razorpay
              </code>
              <span>fails</span>
            </p>
          </div>

          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-start">
            {isRefunded ? (
              <span className="inline-flex min-h-10 items-center justify-center rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900">
                Refund {order.refundStatus || "processed"}
                {order.refundId ? ` (${order.refundId})` : ""}
              </span>
            ) : isPaid ? (
              <span className="inline-flex min-h-10 items-center justify-center rounded-lg bg-secondary-container px-4 py-2 text-sm font-medium text-on-secondary-container">
                Paid
              </span>
            ) : (
              <PayButton
                onPay={() => onPay(order.id)}
                isProcessing={isProcessing}
                disabled={isProcessing}
              />
            )}

            <div className="flex flex-col items-stretch gap-1 sm:items-end">
              <InvoiceButton
                orderId={order.id}
                disabled={!isPaid}
                label="Download PDF Invoice"
                onError={onInvoiceError}
              />
              <span className="text-xs text-on-surface-variant sm:text-right">
                {isPaid ? "Ready for download" : "Available once paid"}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/60 pt-3 text-xs text-on-surface-variant">
          <span>Issue with delivery, damaged item, or need cancellation?</span>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/support?orderId=${encodeURIComponent(order.id)}`}
              className="font-medium text-primary hover:underline"
            >
              Complaint / Return / Cancel Form →
            </Link>
            <Link
              href="/chat"
              className="font-medium text-on-surface hover:underline"
            >
              Ask Copilot Chat
            </Link>
          </div>
        </div>

        {checkoutNotice && !checkoutError ? (
          <div
            role="status"
            className={`mt-4 rounded-lg px-3.5 py-2.5 text-sm ${
              checkoutStatus === "paid"
                ? "bg-secondary-container/70 text-on-secondary-container"
                : "bg-surface-container-low text-on-surface-variant"
            }`}
          >
            {checkoutNotice}
          </div>
        ) : null}

        {checkoutError ? (
          <div className="mt-4">
            <ErrorState
              error={checkoutError}
              onRetry={!isPaid ? onRetryCheckout : null}
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
