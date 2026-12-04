"use client";

import StatusBadge from "@/components/admin/StatusBadge";
import {
  formatApprovalId,
  formatItemName,
  formatLabel,
  formatOrderId,
  formatPolicyCitation,
  formatProductId,
  formatReturnId,
  formatUserId,
  replaceInlineUuids,
} from "@/lib/formatId";
import { formatINR } from "@/lib/money";

const MONEY_KEYS = new Set([
  "amount",
  "currentPrice",
  "proposedPrice",
  "estimatedCost",
]);

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDetailLabel(key) {
  return String(key)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDetailValue(key, value, currency = "INR") {
  if (value === undefined || value === null || value === "") return "—";
  if (MONEY_KEYS.has(key) && Number.isFinite(Number(value))) {
    return formatINR(value, { currency });
  }
  if (key === "orderId") return formatOrderId(value);
  if (key === "returnId") return formatReturnId(value);
  if (key === "productId") return formatProductId(value);
  if (key === "userId" || key === "customerId") return formatUserId(value);
  if (key === "itemName" || key === "productName" || key === "item" || key === "name") {
    return formatItemName(value);
  }
  if (key === "policyCitation" || key === "policyOutcome" || key === "citation") {
    return formatPolicyCitation(value);
  }
  if (typeof value === "object") {
    return replaceInlineUuids(JSON.stringify(value));
  }
  return replaceInlineUuids(String(value));
}

export default function ApprovalCard({ approval, onApprove, onReject }) {
  const isPending = approval.status === "pending";
  const details = approval.details && typeof approval.details === "object"
    ? Object.entries(approval.details).filter(([key]) => key !== "currency")
    : [];
  const currency = approval.details?.currency || "INR";

  return (
    <article className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5 transition-colors hover:border-outline">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-variant/65 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              title={approval.id}
              className="text-base font-semibold tracking-tight tabular-nums text-on-surface"
            >
              {formatApprovalId(approval.id)}
            </span>
            <span className="inline-flex items-center rounded-lg border border-outline-variant bg-surface-container-low px-2 py-0.5 text-xs font-medium text-on-surface-variant">
              {formatLabel(approval.kind)}
            </span>
            <StatusBadge status={approval.status} />
          </div>
          <p
            title={approval.requestedBy || undefined}
            className="text-xs tabular-nums text-on-surface-variant"
          >
            {approval.requestedBy
              ? `Requested by ${formatUserId(approval.requestedBy)}`
              : "Request"}
            {approval.createdAt ? ` · ${formatDate(approval.createdAt)}` : ""}
          </p>
        </div>

        {isPending ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onReject(approval)}
              className="min-h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-1.5 text-sm font-medium text-on-surface transition-colors hover:border-error/40 hover:bg-error-container hover:text-on-error-container"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => onApprove(approval)}
              className="min-h-9 rounded-lg bg-primary-container px-3.5 py-1.5 text-sm font-medium text-on-primary transition-colors hover:bg-primary"
            >
              Approve
            </button>
          </div>
        ) : null}
      </div>

      {details.length ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 pt-4 sm:grid-cols-2">
          {details.map(([key, value]) => (
            <div key={key}>
              <dt className="text-xs font-medium text-on-surface-variant">
                {formatDetailLabel(key)}
              </dt>
              <dd className="mt-0.5 text-sm leading-relaxed text-on-surface tabular-nums">
                {formatDetailValue(key, value, currency)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {approval.note ? (
        <div className="mt-4 rounded-lg bg-surface-container-low px-3.5 py-2.5 text-xs text-on-surface-variant">
          <span className="font-medium text-on-surface">Owner note:</span>{" "}
          {approval.note}
        </div>
      ) : null}
    </article>
  );
}
