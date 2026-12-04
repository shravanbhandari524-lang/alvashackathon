"use client";

import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import StatusBadge from "@/components/admin/StatusBadge";
import {
  formatItemName,
  formatLabel,
  formatOrderId,
  formatPolicyCitation,
  formatReturnId,
  replaceInlineUuids,
} from "@/lib/formatId";
import { formatINR } from "@/lib/money";

export default function ReturnsList({
  returns = [],
  loading = false,
  error = null,
  onRetry,
}) {
  if (loading) {
    return <Loading label="Loading returns..." />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  if (!returns.length) {
    return (
      <Empty
        title="No return requests"
        description="Customer return requests will appear here for read-only tracking."
      />
    );
  }

  const hasAnyPolicyOutcome = returns.some(
    (ret) => ret.policyOutcome || ret.policy_outcome
  );

  return (
    <section
      aria-label="Customer returns"
      className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest"
    >
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant/75 bg-surface-container-low text-xs font-medium text-on-surface-variant">
              <th scope="col" className="px-4 py-3">
                Return ID
              </th>
              <th scope="col" className="px-4 py-3">
                Order ID
              </th>
              <th scope="col" className="px-4 py-3">
                Item
              </th>
              <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                Qty
              </th>
              <th scope="col" className="px-4 py-3">
                Reason
              </th>
              {hasAnyPolicyOutcome ? (
                <th scope="col" className="px-4 py-3">
                  Policy Outcome
                </th>
              ) : null}
              <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                Refund
              </th>
              <th scope="col" className="whitespace-nowrap px-4 py-3 text-right">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/60 text-sm">
            {returns.map((ret) => {
              const policyOutcome = ret.policyOutcome ?? ret.policy_outcome ?? null;
              return (
                <tr
                  key={ret.id}
                  className="transition-colors hover:bg-surface-container-low/50"
                >
                  <td
                    title={ret.id}
                    className="whitespace-nowrap px-4 py-3.5 font-medium tabular-nums text-on-surface"
                  >
                    {formatReturnId(ret.id)}
                  </td>
                  <td
                    title={ret.orderId}
                    className="whitespace-nowrap px-4 py-3.5 tabular-nums text-on-surface-variant"
                  >
                    {formatOrderId(ret.orderId)}
                  </td>
                  <td
                    title={ret.item || undefined}
                    className="px-4 py-3.5 text-on-surface"
                  >
                    {formatItemName(ret.item)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums text-on-surface">
                    {ret.quantity}
                  </td>
                  <td className="px-4 py-3.5 text-on-surface-variant">{ret.reason}</td>
                  {hasAnyPolicyOutcome ? (
                    <td
                      title={policyOutcome || undefined}
                      className="px-4 py-3.5 text-on-surface-variant"
                    >
                      {policyOutcome ? formatPolicyCitation(policyOutcome) : "—"}
                    </td>
                  ) : null}
                  <td className="whitespace-nowrap px-4 py-3.5 text-right font-medium tabular-nums text-on-surface">
                    {ret.refundAmount !== undefined && ret.refundAmount !== null
                      ? formatINR(ret.refundAmount)
                      : "—"}
                    {ret.refundStatus ? (
                      <div
                        title={ret.refundId || undefined}
                        className="text-[11px] font-normal text-on-surface-variant"
                      >
                        {formatLabel(ret.refundStatus)}
                        {ret.refundId ? ` · ${replaceInlineUuids(ret.refundId, "RFD")}` : ""}
                      </div>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right">
                    <StatusBadge status={ret.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
