"use client";

const STEPS = [
  { id: "placed", label: "Order Placed" },
  { id: "paid", label: "Paid" },
  { id: "processing", label: "Processing" },
  { id: "dispatched", label: "Dispatched" },
  { id: "delivered", label: "Delivered" },
];

function getStepIndex(order) {
  const status = String(order?.status || "").toLowerCase();
  const paymentStatus = String(order?.paymentStatus || "").toLowerCase();

  if (status === "delivered") return 4;
  if (status === "dispatched") return 3;
  if (status === "processing") return 2;
  if (status === "paid" || paymentStatus === "paid") return 1;
  return 0;
}

function formatMilestoneTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function OrderProgressTracker({ order, compact = false }) {
  if (!order) return null;

  const status = String(order.status || "").toLowerCase();
  const paymentStatus = String(order.paymentStatus || "").toLowerCase();
  const isTerminal =
    status === "cancelled" ||
    status === "refunded" ||
    status === "expired" ||
    paymentStatus === "refunded" ||
    paymentStatus === "expired";

  if (isTerminal) {
    const label =
      status === "refunded" || paymentStatus === "refunded"
        ? "Order Refunded"
        : status === "cancelled"
        ? "Order Cancelled"
        : "Order Expired (Unpaid)";
    return (
      <div className="rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2 text-xs font-medium text-on-surface-variant">
        {label}
        {order.refundId ? ` · Refund ${order.refundId}` : ""}
      </div>
    );
  }

  const currentIdx = getStepIndex(order);
  const historyMap = new Map(
    (Array.isArray(order.fulfillmentHistory) ? order.fulfillmentHistory : []).map(
      (h) => [String(h.status || "").toLowerCase(), h],
    ),
  );

  if (compact) {
    return (
      <div className="flex items-center gap-1.5 text-[11px]">
        {STEPS.map((step, idx) => {
          const done = idx <= currentIdx;
          return (
            <div key={step.id} className="flex items-center gap-1">
              <span
                className={`rounded px-1.5 py-0.5 font-medium ${
                  done
                    ? "bg-secondary-container text-on-secondary-container"
                    : "bg-surface-container text-on-surface-variant/70"
                }`}
              >
                {step.label}
              </span>
              {idx < STEPS.length - 1 ? (
                <span aria-hidden="true" className="text-outline-variant">
                  →
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <section
      aria-label="Order fulfillment timeline"
      className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-on-surface">
          Order &amp; Delivery Progress
        </h2>
        <span className="rounded-full border border-primary/20 bg-secondary-container px-2.5 py-0.5 text-xs font-medium text-on-secondary-container">
          {STEPS[currentIdx]?.label}
        </span>
      </div>

      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-5">
        {STEPS.map((step, idx) => {
          const reached = idx <= currentIdx;
          const isCurrent = idx === currentIdx;
          const hist = historyMap.get(step.id);
          const ts =
            step.id === "placed"
              ? order.createdAt
              : step.id === "paid"
              ? order.paidAt
              : hist?.at;

          return (
            <li
              key={step.id}
              className={`relative rounded-lg border p-3 transition-colors ${
                isCurrent
                  ? "border-primary-container bg-secondary-container/45"
                  : reached
                  ? "border-primary/25 bg-surface-container-low"
                  : "border-outline-variant/60 bg-surface-container-lowest opacity-65"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    reached
                      ? "bg-primary-container text-on-primary"
                      : "bg-surface-container text-on-surface-variant"
                  }`}
                >
                  {reached ? "✓" : idx + 1}
                </span>
                <span className="text-xs font-semibold text-on-surface">
                  {step.label}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-on-surface-variant tabular-nums">
                {ts ? formatMilestoneTime(ts) : reached ? "Completed" : "Upcoming"}
              </p>
              {hist?.note && hist.note !== step.label ? (
                <p className="mt-0.5 text-[11px] text-on-surface-variant line-clamp-1">
                  {hist.note}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
