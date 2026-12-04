"use client";

import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import StatusBadge from "@/components/admin/StatusBadge";
import { formatItemName, formatProductId } from "@/lib/formatId";

export default function AlertsList({
  alerts = [],
  loading = false,
  error = null,
  onRetry,
  onRestockClick,
}) {
  if (loading) {
    return <Loading label="Loading low-stock alerts..." />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  if (!alerts.length) {
    return (
      <Empty
        title="No low-stock alerts"
        description="All active products are above their low-stock thresholds."
      />
    );
  }

  return (
    <section aria-label="Low-stock alerts" className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {alerts.map((alert) => (
        <article
          key={alert.productId}
          className="flex flex-col justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 transition-colors hover:border-outline sm:p-5"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <StatusBadge status={alert.severity || "low_stock"} />
              <span
                title={alert.productId}
                className="font-mono text-xs text-on-surface-variant"
              >
                {formatProductId(alert.productId)}
              </span>
            </div>
            <h3
              title={alert.name || undefined}
              className="text-base font-semibold leading-snug tracking-tight text-on-surface"
            >
              {formatItemName(alert.name)}
            </h3>
            <p className="text-sm tabular-nums text-on-surface-variant">
              {alert.stock} remaining · Threshold: {alert.threshold}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onRestockClick(alert)}
            className="min-h-10 w-full rounded-lg bg-primary-container px-3 py-2 text-sm font-medium text-on-primary transition-colors hover:bg-primary"
          >
            Restock
          </button>
        </article>
      ))}
    </section>
  );
}
