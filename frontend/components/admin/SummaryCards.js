"use client";

import Empty from "@/components/Empty";
import { formatINR } from "@/lib/money";

function formatCount(value) {
  if (value === undefined || value === null) return "—";
  const num = Number(value);
  return Number.isFinite(num) ? String(num) : "—";
}

export default function SummaryCards({ summary }) {
  if (!summary) {
    return (
      <Empty
        title="No summary available"
        description="Daily summary data for this IST date could not be loaded."
      />
    );
  }

  const currency = summary.currency || "INR";
  const revenueDisplay =
    summary.revenue !== undefined && summary.revenue !== null
      ? formatINR(summary.revenue, { currency })
      : "—";

  const cards = [
    {
      label: "Orders",
      value: formatCount(summary.orders),
      sub: summary.date ? `IST date: ${summary.date}` : null,
    },
    {
      label: "Revenue",
      value: revenueDisplay,
      sub: currency,
    },
    {
      label: "Open Complaints",
      value: formatCount(summary.complaints),
      sub: null,
    },
    {
      label: "Pending Returns",
      value: formatCount(summary.returns),
      sub: null,
    },
    {
      label: "Pending Payments",
      value: formatCount(summary.pendingPayments),
      sub: null,
    },
    {
      label: "Low-Stock Items",
      value: formatCount(summary.lowStock),
      sub: null,
    },
  ];

  return (
    <section
      aria-label="Daily summary metrics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {cards.map((card) => (
        <article
          key={card.label}
          className="flex flex-col justify-between gap-2 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 transition-colors hover:border-outline sm:p-5"
        >
          <span className="text-xs font-medium text-on-surface-variant">
            {card.label}
          </span>
          <div className="text-2xl font-semibold tracking-tight tabular-nums text-on-surface">
            {card.value}
          </div>
          {card.sub ? (
            <span className="text-xs tabular-nums text-on-surface-variant">{card.sub}</span>
          ) : null}
        </article>
      ))}
    </section>
  );
}
