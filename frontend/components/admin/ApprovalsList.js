"use client";

import { useMemo } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import ApprovalCard from "@/components/admin/ApprovalCard";

export default function ApprovalsList({
  approvals = [],
  loading = false,
  error = null,
  onRetry,
  onApprove,
  onReject,
}) {
  const sortedApprovals = useMemo(() => {
    const pending = [];
    const resolved = [];
    for (const item of approvals) {
      if (item.status === "pending") {
        pending.push(item);
      } else {
        resolved.push(item);
      }
    }
    return [...pending, ...resolved];
  }, [approvals]);

  if (loading) {
    return <Loading label="Loading approval requests..." />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  if (!sortedApprovals.length) {
    return (
      <Empty
        title="No approval requests"
        description="Pending owner approvals for returns, price changes, or bulk restocks will appear here."
      />
    );
  }

  return (
    <section aria-label="Approval requests" className="space-y-4">
      {sortedApprovals.map((approval) => (
        <ApprovalCard
          key={approval.id}
          approval={approval}
          onApprove={onApprove}
          onReject={onReject}
        />
      ))}
    </section>
  );
}
