"use client";

import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import ComplaintReplyForm from "@/components/admin/ComplaintReplyForm";
import StatusBadge from "@/components/admin/StatusBadge";
import { formatComplaintId, formatItemName, formatOrderId } from "@/lib/formatId";

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ComplaintsList({
  complaints = [],
  loading = false,
  error = null,
  onRetry,
  onSendReply,
}) {
  if (loading) {
    return <Loading label="Loading complaints..." />;
  }

  if (error) {
    return <ErrorState error={error} onRetry={onRetry} />;
  }

  if (!complaints.length) {
    return (
      <Empty
        title="No customer complaints"
        description="Customer complaints submitted through the copilot will appear here."
      />
    );
  }

  return (
    <section aria-label="Customer complaints" className="space-y-4">
      {complaints.map((complaint) => {
        const issueText = complaint.issue || complaint.subject || "";
        return (
          <article
            key={complaint.id}
            className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  title={complaint.orderId || complaint.id}
                  className="font-semibold tabular-nums text-on-surface"
                >
                  {complaint.orderId
                    ? formatOrderId(complaint.orderId)
                    : formatComplaintId(complaint.id)}
                </span>
                {complaint.customerName ? (
                  <>
                    <span aria-hidden="true" className="text-on-surface-variant">
                      ·
                    </span>
                    <span className="font-medium text-on-surface">
                      {complaint.customerName}
                    </span>
                  </>
                ) : null}
                {complaint.createdAt ? (
                  <span className="text-xs tabular-nums text-on-surface-variant">
                    {formatDate(complaint.createdAt)}
                  </span>
                ) : null}
              </div>

              <StatusBadge status={complaint.status} />
            </div>

            {complaint.item ? (
              <p
                title={complaint.item}
                className="text-xs font-medium text-on-surface"
              >
                Item: {formatItemName(complaint.item)}
              </p>
            ) : null}

            <p className="max-w-[68ch] font-body text-sm leading-relaxed text-on-surface-variant">
              {issueText}
            </p>

            {complaint.replies?.length ? (
              <div className="space-y-2">
                {complaint.replies.map((reply, idx) => (
                  <div
                    key={`${complaint.id}-reply-${idx}`}
                    className="space-y-1 rounded-lg bg-surface-container-low p-3.5"
                  >
                    <p className="text-xs font-medium tabular-nums text-primary">
                      Owner Reply{reply.at ? ` · ${formatDate(reply.at)}` : ""}
                    </p>
                    <p className="max-w-[68ch] font-body text-sm leading-relaxed text-on-surface">
                      {reply.message}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            <ComplaintReplyForm
              complaintId={complaint.id}
              onSendReply={onSendReply}
            />
          </article>
        );
      })}
    </section>
  );
}
