"use client";

import Link from "next/link";
import InvoiceButton from "@/components/orders/InvoiceButton";
import OrderProgressTracker from "@/components/orders/OrderProgressTracker";
import PayButton from "@/components/orders/PayButton";
import PaymentStatusBadge from "@/components/orders/PaymentStatusBadge";
import { formatItemName, formatOrderId } from "@/lib/formatId";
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

function summarizeItems(items = []) {
  if (!items.length) return "No items listed";
  return items.map((i) => `${i.quantity}x ${formatItemName(i.name)}`).join(", ");
}

export default function OrderCard({
  order,
  onPay,
  isPayingThisOrder = false,
  checkoutDisabled = false,
  onInvoiceError = null,
}) {
  const isPaid = order.paymentStatus === "paid" || order.paymentStatus === "refunded";

  return (
    <article className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4 transition-colors hover:border-outline sm:p-5">
      <div className="flex flex-col justify-between gap-2.5 border-b border-outline-variant/65 pb-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Link
            href={`/orders/${encodeURIComponent(order.id)}`}
            title={order.id}
            className="text-base font-semibold tracking-tight tabular-nums text-on-surface hover:text-primary"
          >
            {formatOrderId(order.id)}
          </Link>
          {order.createdAt ? (
            <span className="text-xs tabular-nums text-on-surface-variant">
              {formatOrderDate(order.createdAt)}
            </span>
          ) : null}
        </div>

        <PaymentStatusBadge
          paymentStatus={order.paymentStatus}
          orderStatus={order.status}
        />
      </div>

      <div className="flex flex-col justify-between gap-3.5 py-4 sm:flex-row sm:items-center">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium uppercase tracking-wide text-on-surface-variant">
            Items
          </p>
          <p className="max-w-[60ch] text-sm leading-relaxed text-on-surface">
            {summarizeItems(order.items)}
          </p>
        </div>

        <div className="shrink-0 sm:text-right">
          <p className="text-xs text-on-surface-variant">Total</p>
          <p className="text-xl font-semibold tracking-tight tabular-nums text-on-surface">
            {formatINR(order.totalAmount, { currency: order.currency })}
          </p>
        </div>
      </div>

      <div className="pb-3.5">
        <OrderProgressTracker order={order} compact />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-outline-variant/65 pt-3.5">
        <Link
          href={`/orders/${encodeURIComponent(order.id)}`}
          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-sm font-medium text-on-surface transition-colors hover:bg-surface-container-low"
        >
          View Details
        </Link>

        {isPaid ? (
          <InvoiceButton
            orderId={order.id}
            label="Download Invoice"
            onError={onInvoiceError}
          />
        ) : (
          <PayButton
            onPay={() => onPay(order.id)}
            isProcessing={isPayingThisOrder}
            disabled={checkoutDisabled}
          />
        )}
      </div>
    </article>
  );
}
