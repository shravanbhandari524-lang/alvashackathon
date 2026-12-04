"use client";

export default function PaymentStatusBadge({
  paymentStatus = "pending",
  orderStatus = null,
}) {
  const isPaid = paymentStatus === "paid";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {orderStatus ? (
        <span className="inline-flex items-center rounded-lg border border-outline-variant bg-surface-container-low px-2.5 py-0.5 text-xs font-medium capitalize text-on-surface-variant">
          {String(orderStatus).replace(/_/g, " ")}
        </span>
      ) : null}

      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
          isPaid
            ? "border-primary/20 bg-secondary-container text-on-secondary-container"
            : "border-tertiary/20 bg-tertiary-fixed text-tertiary"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            isPaid ? "bg-primary-container" : "bg-tertiary"
          }`}
        />
        <span>{isPaid ? "Paid" : "Pending"}</span>
      </span>
    </div>
  );
}
