"use client";

import { useEffect, useRef } from "react";
import Empty from "@/components/Empty";
import Loading from "@/components/Loading";
import MessageBubble from "@/components/chat/MessageBubble";
import SuggestionChips from "@/components/chat/SuggestionChips";

const CAPABILITIES = [
  "Order items",
  "Check order and payment status",
  "Ask about items, prices and stock",
  "Raise complaints",
  "Cancel or return",
];

export default function MessageList({
  messages = [],
  suggestions = [],
  loading = false,
  onSelectSuggestion,
  onDownloadAttachment,
  onPaymentSuccess = null,
}) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, loading]);

  return (
    <div className="flex flex-col gap-5">
      {messages.length === 0 ? (
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-5 sm:p-6">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.015em] text-on-surface">
                Welcome to Asha Traders Copilot
              </h2>
              <p className="mt-1 font-body text-sm leading-relaxed text-on-surface-variant">
                Wholesale support in English, Hinglish, and हिंदी. Here is what I can help you with:
              </p>
            </div>

            <ol className="grid grid-cols-1 gap-2 text-sm leading-snug text-on-surface sm:grid-cols-2">
              {CAPABILITIES.map((capability, index) => (
                <li
                  key={capability}
                  className={`flex items-center gap-2.5 rounded-lg bg-surface-container-low px-3 py-2 ${
                    index === CAPABILITIES.length - 1 ? "sm:col-span-2" : ""
                  }`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary-container text-xs font-semibold tabular-nums text-on-secondary-container">
                    {index + 1}
                  </span>
                  <span>{capability}</span>
                </li>
              ))}
            </ol>

            <SuggestionChips
              suggestions={suggestions}
              onSelect={onSelectSuggestion}
              disabled={loading}
            />
          </section>

          {!loading ? (
            <Empty
              title="Start a conversation"
              description="Tap a suggestion above or type your message in English, Hinglish, or हिंदी."
            />
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        {messages.map((message) => (
          <MessageBubble
            key={message.id}
            message={message}
            onDownloadAttachment={onDownloadAttachment}
            onPaymentSuccess={onPaymentSuccess}
          />
        ))}

        {loading ? (
          <div className="flex flex-col items-start gap-2 self-start">
            <div className="flex items-center gap-2 px-2 py-1 text-on-surface-variant">
              <div className="flex items-center gap-1" aria-hidden="true">
                <span className="typing-dot-1 h-1.5 w-1.5 rounded-full bg-primary-container" />
                <span className="typing-dot-2 h-1.5 w-1.5 rounded-full bg-primary-container" />
                <span className="typing-dot-3 h-1.5 w-1.5 rounded-full bg-primary-container" />
              </div>
              <span className="text-xs font-medium">Asha Traders Copilot is typing...</span>
            </div>
            <Loading label="Fetching response..." />
          </div>
        ) : null}

        <div ref={bottomRef} />
      </div>
    </div>
  );
}
