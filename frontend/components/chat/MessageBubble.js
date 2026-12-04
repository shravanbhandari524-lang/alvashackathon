"use client";

import AttachmentLink from "@/components/chat/AttachmentLink";
import PaymentRequestCard from "@/components/chat/PaymentRequestCard";
import StepsPanel from "@/components/chat/StepsPanel";

export default function MessageBubble({ message, onDownloadAttachment }) {
  const isUser = message.sender === "user";

  if (isUser) {
    return (
      <div className="flex max-w-[85%] flex-col items-end gap-1 self-end sm:max-w-[75%]">
        <div className="rounded-xl rounded-br-sm bg-primary-container px-4 py-3 text-on-primary">
          <p className="font-body text-sm leading-relaxed whitespace-pre-wrap break-words">
            {message.text}
          </p>
        </div>
        {message.at ? (
          <span className="px-1 text-[11px] font-medium text-on-surface-variant">
            {message.at}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-[95%] flex-col items-start gap-1 self-start sm:max-w-[88%]">
      <div className="flex w-full flex-col gap-3.5 rounded-xl rounded-bl-sm border border-outline-variant bg-surface-container-lowest p-4 text-on-surface">
        <StepsPanel steps={message.steps || []} />

        <p className="font-body text-sm leading-relaxed text-on-surface whitespace-pre-wrap break-words">
          {message.text}
        </p>

        <PaymentRequestCard paymentRequest={message.paymentRequest} />

        {message.pendingApproval ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-outline-variant bg-surface-container-low px-3.5 py-2.5">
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
            <span className="rounded border border-outline-variant bg-surface-container-lowest px-2 py-0.5 font-mono text-[11px] text-on-surface-variant">
              {message.pendingApproval.kind}
            </span>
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
        <span className="px-1 text-[11px] font-medium text-on-surface-variant">
          {message.at}
        </span>
      ) : null}
    </div>
  );
}
