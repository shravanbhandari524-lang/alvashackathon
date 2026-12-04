"use client";

export default function PaymentStatusBadge({
  paymentStatus = "pending",
  orderStatus = null,
}) {
  const isPaid = paymentStatus === "paid";
  const isRefunded = paymentStatus === "refunded" || orderStatus === "refunded";
  const statusStr = String(orderStatus || "").toLowerCase();

  let statusClass =
    "border-outline-variant bg-surface-container-low text-on-surface-variant";
  if (statusStr === "delivered") {
    statusClass =
      "border-primary/25 bg-secondary-container text-on-secondary-container";
  } else if (statusStr === "processing" || statusStr === "dispatched") {
    statusClass = "border-teal-300 bg-teal-50 text-teal-900";
  } else if (statusStr === "cancelled" || statusStr === "expired") {
    statusClass = "border-error/25 bg-error-container text-on-error-container";
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {orderStatus ? (
        <span
          className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-xs font-medium capitalize ${statusClass}`}
        >
          {String(orderStatus).replace(/_/g, " ")}
        </span>
      ) : null}

      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
          isPaid
            ? "border-primary/20 bg-secondary-container text-on-secondary-container"
            : isRefunded
            ? "border-amber-300 bg-amber-50 text-amber-900"
            : "border-tertiary/20 bg-tertiary-fixed text-tertiary"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            isPaid ? "bg-primary-container" : isRefunded ? "bg-amber-600" : "bg-tertiary"
          }`}
        />
        <span>{isPaid ? "Paid" : isRefunded ? "Refunded" : "Pending"}</span>
      </span>
    </div>
  );
}
