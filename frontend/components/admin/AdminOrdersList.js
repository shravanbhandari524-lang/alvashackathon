"use client";

import { useState } from "react";
import Link from "next/link";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import OrderProgressTracker from "@/components/orders/OrderProgressTracker";
import PaymentStatusBadge from "@/components/orders/PaymentStatusBadge";
import { formatItemName, formatOrderId } from "@/lib/formatId";
import { formatINR } from "@/lib/money";

const STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "pending_payment", label: "Pending Pay" },
  { id: "paid", label: "Paid" },
  { id: "processing", label: "Processing" },
  { id: "dispatched", label: "Dispatched" },
  { id: "delivered", label: "Delivered" },
  { id: "refunded", label: "Refunded" },
];

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AdminOrdersList({
  orders = [],
  loading = false,
  error = null,
  onRetry,
  onUpdateStatus,
  onSimulateDelivery,
}) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [actionError, setActionError] = useState(null);

  if (loading) {
    return <Loading label="Loading customer orders..." />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  const filtered = orders.filter((o) => {
    if (statusFilter === "all") return true;
    return String(o.status || "").toLowerCase() === statusFilter;
  });

  async function handleStep(orderId, nextStatus) {
    if (busyOrderId) return;
    setBusyOrderId(orderId);
    setActionError(null);
    try {
      await onUpdateStatus(orderId, nextStatus);
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleSimulate(order) {
    if (busyOrderId) return;
    setBusyOrderId(order.id);
    setActionError(null);
    try {
      await onSimulateDelivery(order);
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <section aria-label="Admin customer orders" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-outline-variant bg-surface-container-lowest p-1">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                statusFilter === f.id
                  ? "bg-primary-container text-on-primary"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="text-xs tabular-nums text-on-surface-variant">
          Showing {filtered.length} of {orders.length} orders
        </span>
      </div>

      {actionError ? <ErrorState error={actionError} /> : null}

      {filtered.length === 0 ? (
        <Empty
          title="No matching orders"
          description="No customer orders match this status or IST date range."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((order) => {
            const st = String(order.status || "").toLowerCase();
            const isPaid = order.paymentStatus === "paid";
            const isBusy = busyOrderId === order.id;
            const canProcess = isPaid && st === "paid";
            const canDispatch = isPaid && st === "processing";
            const canDeliver = isPaid && st === "dispatched";
            const canSimulate =
              isPaid && (st === "paid" || st === "processing" || st === "dispatched");

            return (
              <article
                key={order.id}
                className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-variant/60 pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Link
                        href={`/orders/${encodeURIComponent(order.id)}`}
                        title={order.id}
                        className="text-base font-semibold tracking-tight tabular-nums text-on-surface hover:text-primary"
                      >
                        {formatOrderId(order.id)}
                      </Link>
                      {order.customerName ? (
                        <span className="text-xs font-medium text-on-surface-variant">
                          {order.customerName}
                        </span>
                      ) : null}
                      {order.createdAt ? (
                        <span className="text-xs tabular-nums text-on-surface-variant">
                          · {formatDate(order.createdAt)} IST
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      {(order.items || [])
                        .map((i) => `${i.quantity}x ${formatItemName(i.name || i.productName)}`)
                        .join(", ") || "Order items"}
                    </p>
                  </div>

                  <div className="flex flex-col items-start gap-1.5 sm:items-end">
                    <PaymentStatusBadge
                      paymentStatus={order.paymentStatus}
                      orderStatus={order.status}
                    />
                    <span className="text-sm font-semibold tabular-nums text-on-surface">
                      {formatINR(order.totalAmount, { currency: order.currency })}
                    </span>
                  </div>
                </div>

                <OrderProgressTracker order={order} compact />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Link
                    href={`/orders/${encodeURIComponent(order.id)}`}
                    className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-medium text-on-surface hover:bg-surface-container-low"
                  >
                    View Order &amp; Invoice
                  </Link>

                  <div className="flex flex-wrap items-center gap-2">
                    {canProcess ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStep(order.id, "processing")}
                        className="rounded-lg border border-primary/30 bg-secondary-container px-3 py-1.5 text-xs font-medium text-on-secondary-container hover:opacity-90 disabled:opacity-50"
                      >
                        {isBusy ? "Updating..." : "Mark Processing"}
                      </button>
                    ) : null}

                    {canDispatch ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStep(order.id, "dispatched")}
                        className="rounded-lg border border-primary/30 bg-secondary-container px-3 py-1.5 text-xs font-medium text-on-secondary-container hover:opacity-90 disabled:opacity-50"
                      >
                        {isBusy ? "Updating..." : "Mark Dispatched"}
                      </button>
                    ) : null}

                    {canDeliver ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStep(order.id, "delivered")}
                        className="rounded-lg bg-primary-container px-3 py-1.5 text-xs font-medium text-on-primary hover:bg-primary disabled:opacity-50"
                      >
                        {isBusy ? "Updating..." : "Mark Delivered"}
                      </button>
                    ) : null}

                    {canSimulate ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSimulate(order)}
                        className="rounded-lg bg-primary-container px-3 py-1.5 text-xs font-medium text-on-primary hover:bg-primary disabled:opacity-50"
                      >
                        {isBusy ? "Simulating Delivery..." : "Simulate Full Delivery"}
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
