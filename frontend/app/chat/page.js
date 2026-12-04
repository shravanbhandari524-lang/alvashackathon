"use client";

import { useRef, useState } from "react";
import ErrorState from "@/components/ErrorState";
import Composer from "@/components/chat/Composer";
import MessageList from "@/components/chat/MessageList";
import {
  downloadAndSaveInvoice,
  getOrders,
  isMockMode,
  sendChatMessage,
} from "@/lib/api";
import { useRole } from "@/lib/role-context";

const CUSTOMER_SUGGESTIONS = [
  "2 bag Basmati rice bhej do",
  "Tata Salt ka rate aur stock batao",
  "Mera order ORD-1001 status aur invoice dikhao",
  "Classmate notebook damaged hai, return karna hai",
  "2 बोरी बासमती चावल और 5 टाटा नमक भेज दो",
];

const ADMIN_SUGGESTIONS = [
  "What happened today?",
  "Which items are low on stock?",
  "Restock Basmati rice by 50",
  "Show open complaints",
];

export default function ChatPage() {
  const { role, userId, currentUser } = useRole();
  const identityKey = `${role}:${userId}`;
  const identityRef = useRef(identityKey);
  identityRef.current = identityKey;
  const nextIdRef = useRef(1);
  const [chatState, setChatState] = useState({
    activeIdentity: identityKey,
    sessionId: null,
    messages: [],
    error: null,
    lastFailedMessage: "",
  });
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const mocksEnabled = isMockMode();

  // Isolate customer/admin/user chat threads when role or user changes.
  const isIdentityMatched = chatState.activeIdentity === identityKey;
  const sessionId = isIdentityMatched ? chatState.sessionId : null;
  const messages = isIdentityMatched ? chatState.messages : [];
  const error = isIdentityMatched ? chatState.error : null;
  const lastFailedMessage = isIdentityMatched ? chatState.lastFailedMessage : "";

  function allocateId(prefix) {
    const id = nextIdRef.current;
    nextIdRef.current += 1;
    return `${prefix}-${id}`;
  }

  function formatNow() {
    return new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  async function sendMessage(textToSend, { appendUserBubble = true } = {}) {
    const trimmed = String(textToSend || "").trim();
    if (!trimmed || loading) return;

    const requestIdentity = identityKey;
    const currentMessages = isIdentityMatched ? chatState.messages : [];
    const currentSessionId = isIdentityMatched ? chatState.sessionId : null;

    if (appendUserBubble) {
      setChatState({
        activeIdentity: requestIdentity,
        sessionId: currentSessionId,
        messages: [
          ...currentMessages,
          {
            id: allocateId("user"),
            sender: "user",
            text: trimmed,
            at: formatNow(),
          },
        ],
        error: null,
        lastFailedMessage: "",
      });
      setInput("");
    } else {
      setChatState((prev) => ({
        ...prev,
        activeIdentity: requestIdentity,
        error: null,
        lastFailedMessage: "",
      }));
    }

    setLoading(true);

    try {
      const response = await sendChatMessage({
        sessionId: currentSessionId,
        message: trimmed,
      });
      if (identityRef.current !== requestIdentity) return;
      setChatState((prev) => {
        const baseMessages =
          prev.activeIdentity === requestIdentity ? prev.messages : [];
        return {
          activeIdentity: requestIdentity,
          sessionId: response.sessionId,
          messages: [
            ...baseMessages,
            {
              id: allocateId("bot"),
              sender: "assistant",
              text: response.reply,
              steps: response.steps || [],
              pendingApproval: response.pendingApproval || null,
              paymentRequest: response.paymentRequest || null,
              attachments: response.attachments || [],
              at: formatNow(),
            },
          ],
          error: null,
          lastFailedMessage: "",
        };
      });
    } catch (err) {
      if (identityRef.current !== requestIdentity) return;
      setChatState((prev) => ({
        ...prev,
        activeIdentity: requestIdentity,
        error: err,
        lastFailedMessage: trimmed,
      }));
    } finally {
      setLoading(false);
    }
  }

  function handleRetry() {
    if (!lastFailedMessage) return;
    sendMessage(lastFailedMessage, { appendUserBubble: false });
  }

  async function handleDownloadAttachment(attachment) {
    const requestIdentity = identityKey;
    setChatState((prev) => ({
      ...prev,
      activeIdentity: requestIdentity,
      error: null,
    }));
    try {
      const urlParts = String(attachment.url || "").split("/").filter(Boolean);
      const orderId = urlParts[urlParts.length - 1];
      await downloadAndSaveInvoice(orderId);
    } catch (err) {
      if (identityRef.current !== requestIdentity) return;
      setChatState((prev) => ({
        ...prev,
        activeIdentity: requestIdentity,
        error: err,
      }));
    }
  }

  async function handlePaymentSuccess() {
    try {
      await getOrders();
    } catch {
      // Non-blocking refresh; payment card already displays verified state.
    }
  }

  function handleNewChat() {
    setChatState({
      activeIdentity: identityKey,
      sessionId: null,
      messages: [],
      error: null,
      lastFailedMessage: "",
    });
  }

  const suggestions = role === "admin" ? ADMIN_SUGGESTIONS : CUSTOMER_SUGGESTIONS;

  return (
    <div className="flex min-h-[calc(100vh-5.5rem)] flex-col">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-container text-on-primary">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-5 w-5"
              >
                <path d="M2.879 7.121A3 3 0 0 0 7.5 6.66a2.997 2.997 0 0 0 2.5 1.34 2.997 2.997 0 0 0 2.5-1.34 3 3 0 1 0 4.622-3.539l-.836-.835A2 2 0 0 0 14.872 1.7H5.128a2 2 0 0 0-1.414.586l-.835.835a3 3 0 0 0 0 4Z" />
                <path
                  fillRule="evenodd"
                  d="M3 10.221V16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5.779a4.48 4.48 0 0 1-2-.221 4.48 4.48 0 0 1-2.5.75 4.48 4.48 0 0 1-2.5-.75 4.48 4.48 0 0 1-2.5.75A4.48 4.48 0 0 1 3 10.221Zm4.5 2.029a.75.75 0 0 1 .75.75v2a.75.75 0 0 1-1.5 0v-2a.75.75 0 0 1 .75-.75Zm5 0a.75.75 0 0 1 .75.75v2a.75.75 0 0 1-1.5 0v-2a.75.75 0 0 1 .75-.75Z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold tracking-tight text-on-surface">
                Asha Traders — Operations Copilot
              </h1>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-on-surface-variant">
                <span className="inline-block h-2 w-2 rounded-full bg-primary-container" />
                <span>Online · {currentUser ? currentUser.name : role}</span>
                {sessionId ? (
                  <span className="font-mono text-xs text-on-surface-variant">
                    · {sessionId}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {mocksEnabled ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => sendMessage("simulate error")}
                className="min-h-9 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-1.5 text-xs font-medium text-error transition-colors hover:border-error/40 hover:bg-error-container/60 disabled:opacity-50"
              >
                Simulate Error
              </button>
            ) : null}
            {messages.length > 0 ? (
              <button
                type="button"
                disabled={loading}
                onClick={handleNewChat}
                className="min-h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-medium text-on-surface-variant transition-colors hover:bg-surface-container-low disabled:opacity-50"
              >
                New Chat
              </button>
            ) : null}
          </div>
        </div>

        <MessageList
          role={role}
          messages={messages}
          suggestions={suggestions}
          loading={loading}
          onSelectSuggestion={(text) => sendMessage(text)}
          onDownloadAttachment={handleDownloadAttachment}
          onPaymentSuccess={handlePaymentSuccess}
        />

        {error ? (
          <ErrorState
            error={error}
            onRetry={lastFailedMessage ? handleRetry : null}
          />
        ) : null}
      </div>

      <Composer
        value={input}
        onChange={setInput}
        onSend={() => sendMessage(input)}
        disabled={loading}
      />
    </div>
  );
}
