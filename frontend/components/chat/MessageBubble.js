"use client";

import Link from "next/link";
import AttachmentLink from "@/components/chat/AttachmentLink";
import MarkdownContent from "@/components/chat/MarkdownContent";
import PaymentRequestCard from "@/components/chat/PaymentRequestCard";
import StepsPanel from "@/components/chat/StepsPanel";

export default function MessageBubble({
  message,
  role = "customer",
  onDownloadAttachment,
  onPaymentSuccess = null,
}) {
  const isUser = message.sender === "user";

  if (isUser) {
    return (
      <div className="flex max-w-[85%] flex-col items-end gap-1.5 self-end sm:max-w-[75%]">
        <div className="rounded-xl rounded-br-sm bg-primary-container px-4 py-3 text-on-primary">
          <p className="max-w-[65ch] font-body text-sm leading-[1.6] whitespace-pre-wrap break-words">
            {message.text}
          </p>
        </div>
        {message.at ? (
          <span className="px-1 text-xs font-medium tabular-nums text-on-surface-variant">
            {message.at}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex w-full min-w-0 max-w-[95%] flex-col items-start gap-1.5 self-start sm:max-w-[88%]">
      <div className="flex w-full min-w-0 flex-col gap-3.5 overflow-hidden rounded-xl rounded-bl-sm border border-outline-variant bg-surface-container-lowest p-4 text-on-surface sm:p-5">
        <StepsPanel steps={message.steps || []} />

        <div className="w-full min-w-0 max-w-full [overflow-wrap:anywhere] [&_.overflow-x-auto]:max-w-full [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
          <MarkdownContent content={message.text} />
        </div>

        <PaymentRequestCard
          paymentRequest={message.paymentRequest}
          onPaymentSuccess={onPaymentSuccess}
        />

        {message.pendingApproval ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-low px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4 shrink-0 text-secondary"
              >
                <path
                  fillRule="evenodd"
                  d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                  clipRule="evenodd"
                />
              </svg>
              <span className="text-xs font-medium text-on-surface">
                Request sent to the owner for approval
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-surface-container-lowest px-2 py-0.5 font-mono text-xs font-medium text-on-surface-variant">
                {message.pendingApproval.kind}
              </span>
              {role === "admin" ? (
                <Link
                  href="/approvals"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Review in Approvals →
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}

        {message.attachments?.length ? (
          <div className="flex flex-col gap-2">
            {message.attachments.map((attachment, index) => (
              <AttachmentLink
                key={`${message.id}-att-${index}`}
                attachment={attachment}
                onDownload={onDownloadAttachment}
              />
            ))}
          </div>
        ) : null}
      </div>

      {message.at ? (
        <span className="px-1 text-xs font-medium tabular-nums text-on-surface-variant">
          {message.at}
        </span>
      ) : null}
    </div>
  );
}
