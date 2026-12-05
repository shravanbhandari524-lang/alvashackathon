import crypto from "node:crypto";
import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { z } from "zod";
import {
  appendChatMessages,
  getRoleSessionHistoryMessages,
  getSessionHistory,
  listUserChatSessions,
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

function serializeTurns(priorStored, userText, assistantText, assistantMeta = {}) {
  const userAt = new Date().toISOString();
  const assistantAt = new Date(Date.now() + 1).toISOString();
  const next = [
    ...(Array.isArray(priorStored) ? priorStored : []),
    { role: "user", content: userText, at: userAt },
    {
      role: "assistant",
      content: assistantText,
      at: assistantAt,
      ...(assistantMeta?.steps?.length ? { steps: assistantMeta.steps } : {}),
      ...(assistantMeta?.pendingApproval
        ? { pendingApproval: assistantMeta.pendingApproval }
        : {}),
      ...(assistantMeta?.paymentRequest
        ? { paymentRequest: assistantMeta.paymentRequest }
        : {}),
      ...(assistantMeta?.attachments?.length
        ? { attachments: assistantMeta.attachments }
        : {}),
    },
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
  const assistantMeta = {
    steps: result.steps || [],
    pendingApproval: result.pendingApproval || null,
    paymentRequest: result.paymentRequest || null,
    attachments: result.attachments || [],
  };
  const updatedHistory = serializeTurns(
    existingSession?.messages || [],
    message,
    reply,
    assistantMeta,
  );

  await saveSessionHistory({
    sessionId: sid,
    role: auth.role,
    userId: auth.userId || null,
    messages: updatedHistory,
  });

  const userTurnAt = new Date().toISOString();
  const assistantTurnAt = new Date(Date.now() + 1).toISOString();
  await appendChatMessages({
    sessionId: sid,
    userId: auth.userId || null,
    role: auth.role,
    turns: [
      { messageRole: "user", content: message, metadata: {}, createdAt: userTurnAt },
      {
        messageRole: "assistant",
        content: reply,
        metadata: assistantMeta,
        createdAt: assistantTurnAt,
      },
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

export const ChatSessionSummarySchema = z.object({
  sessionId: z.string(),
  role: z.enum(["customer", "admin"]),
  title: z.string(),
  lastMessage: z.string(),
  messageCount: z.number().int().nonnegative(),
  updatedAt: z.string().nullable(),
});

export const ChatSessionHistorySchema = z.object({
  sessionId: z.string(),
  role: z.enum(["customer", "admin"]),
  messages: z.array(
    z.object({
      id: z.string(),
      sender: z.enum(["user", "assistant"]),
      text: z.string(),
      steps: z.array(z.any()).default([]),
      pendingApproval: z.any().nullable().default(null),
      paymentRequest: z.any().nullable().default(null),
      attachments: z.array(z.any()).default([]),
      createdAt: z.string().nullable().default(null),
    }),
  ),
});

export async function listChatSessions({ auth, limit = 25 }) {
  const rows = await listUserChatSessions({
    userId: auth.userId,
    role: auth.role,
    limit,
  });
  return z.array(ChatSessionSummarySchema).parse(rows);
}

export async function getChatSessionHistory({ auth, sessionId }) {
  const res = await getRoleSessionHistoryMessages({
    sessionId,
    userId: auth.userId,
    role: auth.role,
  });

  if (res.forbidden) {
    await logEvent({
      actor: auth.userId || "unknown",
      role: auth.role,
      action: "auth:permission_denied",
      source: "chatService",
      input: { sessionId },
      output: { code: "FORBIDDEN", reason: "session_ownership_mismatch" },
      status: "error",
    });
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have access to this chat session",
    );
  }

  if (res.notFound) {
    throw new AppError(404, "CHAT_SESSION_NOT_FOUND", "Chat session not found");
  }

  return ChatSessionHistorySchema.parse({
    sessionId: res.sessionId,
    role: res.role,
    messages: res.messages,
  });
}
