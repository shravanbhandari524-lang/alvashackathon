import crypto from "node:crypto";
import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { z } from "zod";
import {
  appendChatMessages,
  getSessionHistory,
  saveSessionHistory,
} from "../admin/opsStore.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";
import { buildAdminGraph, buildCustomerGraph } from "./agentGraph.js";

const MAX_STORED_TURNS = 24;

export const ChatResponseSchema = z.object({
  sessionId: z.string().min(1),
  reply: z.string(),
  steps: z.array(
    z.object({
      type: z.string(),
      name: z.string(),
      summary: z.string(),
      at: z.string(),
    }),
  ),
  pendingApproval: z
    .object({
      id: z.string(),
      kind: z.string(),
      details: z.record(z.string(), z.any()),
    })
    .nullable(),
  paymentRequest: z
    .object({
      orderId: z.string(),
      amount: z.number(),
      currency: z.string(),
    })
    .nullable(),
  attachments: z.array(
    z.object({
      type: z.string(),
      label: z.string(),
      url: z.string(),
    }),
  ),
});

function deserializeMessages(stored = []) {
  const out = [];
  for (const m of stored) {
    if (m?.role === "user" && typeof m.content === "string") {
      out.push(new HumanMessage(m.content));
    } else if (m?.role === "assistant" && typeof m.content === "string") {
      out.push(new AIMessage(m.content));
    }
  }
  return out;
}

function serializeTurns(priorStored, userText, assistantText) {
  const next = [
    ...(Array.isArray(priorStored) ? priorStored : []),
    { role: "user", content: userText, at: new Date().toISOString() },
    { role: "assistant", content: assistantText, at: new Date().toISOString() },
  ];
  return next.slice(-MAX_STORED_TURNS);
}

function extractReplyText(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (AIMessage.isInstance(m)) {
      if (typeof m.content === "string" && m.content.trim()) {
        return m.content.trim();
      }
      if (Array.isArray(m.content)) {
        const t = m.content
          .map((p) => (typeof p === "string" ? p : p?.text || ""))
          .join("")
          .trim();
        if (t) return t;
      }
    }
  }
  return "Sorry, I could not generate a response.";
}

/**
 * Run a role-scoped chat turn with session history persistence and Zod contract validation.
 */
export async function handleChat({
  sessionId,
  message,
  auth,
  overrideModels = null,
}) {
  const startedAt = Date.now();
  const sid = sessionId && sessionId.trim() ? sessionId.trim() : crypto.randomUUID();
  const existingSession = await getSessionHistory(sid);

  if (existingSession) {
    const ownerMismatch =
      existingSession.role !== auth.role ||
      (auth.userId && existingSession.user_id !== auth.userId) ||
      (!auth.userId && Boolean(existingSession.user_id));

    if (ownerMismatch) {
      await logEvent({
        actor: auth.userId || "unknown",
        role: auth.role,
        action: "auth:permission_denied",
        source: "chatService",
        input: { sessionId: sid },
        output: { code: "FORBIDDEN", reason: "session_ownership_mismatch" },
        status: "error",
      });
      throw new AppError(
        403,
        "FORBIDDEN",
        "You do not have access to this chat session",
      );
    }
  }

  const priorMessages = deserializeMessages(existingSession?.messages || []);
  const graph =
    auth.role === "admin"
      ? buildAdminGraph(auth, { overrideModels })
      : buildCustomerGraph(auth, { overrideModels });

  const threadId = `${auth.userId || auth.role}:${sid}`;
  const checkpoint = await graph
    .getState({ configurable: { thread_id: threadId } })
    .catch(() => null);
  const hasCheckpointedMsgs =
    Array.isArray(checkpoint?.values?.messages) &&
    checkpoint.values.messages.length > 0;

  const result = await graph.invoke(
    {
      messages: hasCheckpointedMsgs
        ? [new HumanMessage(message)]
        : [...priorMessages, new HumanMessage(message)],
      steps: [],
      pendingApproval: null,
      paymentRequest: null,
      attachments: [],
      rounds: 0,
      errorMessage: null,
    },
    { configurable: { thread_id: threadId } },
  );

  const reply = extractReplyText(result.messages || []);
  const updatedHistory = serializeTurns(
    existingSession?.messages || [],
    message,
    reply,
  );

  await saveSessionHistory({
    sessionId: sid,
    role: auth.role,
    userId: auth.userId || null,
    messages: updatedHistory,
  });

  await appendChatMessages({
    sessionId: sid,
    userId: auth.userId || null,
    role: auth.role,
    turns: [
      { messageRole: "user", content: message },
      { messageRole: "assistant", content: reply },
    ],
  }).catch(() => {});

  const payload = ChatResponseSchema.parse({
    sessionId: sid,
    reply,
    steps: result.steps || [],
    pendingApproval: result.pendingApproval || null,
    paymentRequest: result.paymentRequest || null,
    attachments: result.attachments || [],
  });

  await logEvent({
    actor: auth.userId || auth.role,
    role: auth.role,
    action: "chat:turn",
    source: "chatService",
    input: { sessionId: sid, message },
    output: {
      replyPreview: reply.slice(0, 120),
      stepCount: payload.steps.length,
      hasPaymentRequest: Boolean(payload.paymentRequest),
      hasPendingApproval: Boolean(payload.pendingApproval),
    },
    status: result.errorMessage ? "error" : "ok",
    durationMs: Date.now() - startedAt,
  });

  return payload;
}
