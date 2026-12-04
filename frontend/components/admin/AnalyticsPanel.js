"use client";

import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import { formatItemName } from "@/lib/formatId";
import { formatINR } from "@/lib/money";

export default function AnalyticsPanel({
  analytics = null,
  loading = false,
  error = null,
  onRetry,
}) {
  if (loading) {
    return <Loading label="Loading sales analytics..." />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  if (!analytics) {
    return (
      <Empty
        title="No analytics data"
        description="Select an IST date range to view sales revenue, units sold, and return metrics."
      />
    );
  }

  const currency = analytics.currency || "INR";
  const series = Array.isArray(analytics.series) ? analytics.series : [];
  const topProducts = Array.isArray(analytics.topProducts)
    ? analytics.topProducts
    : [];
  const mostReturnedProducts = Array.isArray(analytics.mostReturnedProducts)
    ? analytics.mostReturnedProducts
    : [];

  const maxRevenue = Math.max(
    1,
    ...series.map((pt) => Number(pt.revenue || 0)),
  );

  const cards = [
    {
      label: "Net Revenue",
      value: formatINR(analytics.netRevenue ?? 0, { currency }),
      sub: `Gross ${formatINR(analytics.grossRevenue ?? 0, { currency })} · Refunds ${formatINR(analytics.refunds ?? 0, { currency })}`,
    },
    {
      label: "Paid Orders",
      value: String(analytics.orders ?? 0),
      sub: `${analytics.range?.from || ""} → ${analytics.range?.to || ""}`,
    },
    {
      label: "Units Sold",
      value: String(analytics.unitsSold ?? 0),
      sub: "Total line-item units",
    },
    {
      label: "Avg Order Value",
      value: formatINR(analytics.averageOrderValue ?? 0, { currency }),
      sub: currency,
    },
    {
      label: "Return Rate",
      value: `${((analytics.returnRate ?? 0) * 100).toFixed(1)}%`,
      sub: `Order return rate: ${((analytics.ordersWithReturnRate ?? 0) * 100).toFixed(1)}%`,
    },
  ];

  return (
    <section aria-label="Sales analytics" className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((card) => (
          <article
            key={card.label}
            className="flex flex-col justify-between gap-2 rounded-xl border border-outline-variant bg-surface-container-lowest p-4"
          >
            <span className="text-xs font-medium text-on-surface-variant">
              {card.label}
            </span>
            <div className="text-xl font-semibold tracking-tight tabular-nums text-on-surface">
              {card.value}
            </div>
            <span className="text-[11px] tabular-nums text-on-surface-variant">
              {card.sub}
            </span>
          </article>
        ))}
      </div>

      <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-on-surface">
              Daily Revenue Trend (IST)
            </h3>
            <p className="text-xs text-on-surface-variant">
              Net revenue and orders per calendar day
            </p>
          </div>
          <span className="text-xs tabular-nums text-on-surface-variant">
            {series.length} {series.length === 1 ? "day" : "days"}
          </span>
        </div>

        {series.length === 0 ? (
          <p className="py-6 text-center text-xs text-on-surface-variant">
            No daily datapoints in this range.
          </p>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div className="flex min-w-[320px] items-end gap-2 pt-4" style={{ height: "180px" }}>
              {series.map((pt) => {
                const rev = Number(pt.revenue || 0);
                const pct = Math.max(4, Math.round((Math.max(0, rev) / maxRevenue) * 100));
                return (
                  <div
                    key={pt.date}
                    title={`${pt.date}: ${formatINR(rev, { currency })} (${pt.orders} orders, ${pt.unitsSold} units)`}
                    className="flex flex-1 flex-col items-center justify-end gap-1.5 h-full"
                  >
                    <span className="text-[10px] font-medium tabular-nums text-on-surface-variant">
                      {rev > 0 ? formatINR(rev, { currency }) : ""}
                    </span>
                    <div className="flex w-full max-w-10 flex-1 items-end justify-center">
                      <div
                        style={{ height: `${rev > 0 ? pct : 3}%` }}
                        className={`w-full rounded-t-md transition-all ${
                          rev > 0 ? "bg-primary-container" : "bg-outline-variant/40"
                        }`}
                      />
                    </div>
                    <span className="text-[10px] tabular-nums text-on-surface-variant">
                      {pt.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest">
          <div className="border-b border-outline-variant/75 px-4 py-3">
            <h3 className="text-sm font-semibold text-on-surface">Top Products</h3>
          </div>
          {topProducts.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-on-surface-variant">
              No product sales recorded in this date range.
            </p>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-outline-variant/60 bg-surface-container-low text-xs text-on-surface-variant">
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-4 py-2.5 text-right font-medium">Units</th>
                  <th className="px-4 py-2.5 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/50">
                {topProducts.map((p, idx) => (
                  <tr key={p.productId || `${p.name}-${idx}`}>
                    <td className="px-4 py-2.5 font-medium text-on-surface">
                      {formatItemName(p.name)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-on-surface-variant">
                      {p.units}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums text-on-surface">
                      {formatINR(p.revenue, { currency })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest">
          <div className="border-b border-outline-variant/75 px-4 py-3">
            <h3 className="text-sm font-semibold text-on-surface">
              Most Returned Products
            </h3>
          </div>
          {mostReturnedProducts.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-on-surface-variant">
              No returned products in this date range.
            </p>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-outline-variant/60 bg-surface-container-low text-xs text-on-surface-variant">
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-4 py-2.5 text-right font-medium">Returned</th>
                  <th className="px-4 py-2.5 text-right font-medium">Return Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/50">
                {mostReturnedProducts.map((p, idx) => (
                  <tr key={p.productId || `${p.name}-${idx}`}>
                    <td className="px-4 py-2.5 font-medium text-on-surface">
                      {formatItemName(p.name)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-on-surface-variant">
                      {p.unitsReturned}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums text-on-surface">
                      {`${((p.returnRate ?? 0) * 100).toFixed(1)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
