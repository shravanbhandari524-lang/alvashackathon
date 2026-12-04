import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from "@langchain/core/messages";
import {
  END,
  MemorySaver,
  MessagesValue,
  START,
  StateGraph,
  StateSchema,
} from "@langchain/langgraph";
import { z } from "zod";
import { invokeModelWithFallback } from "./llm.js";
import {
  ACTION_TOOL_NAMES,
  buildToolsForRole,
} from "./langchainTools.js";
import { CUSTOMER_SYSTEM_PROMPT } from "./prompts/customer.prompt.js";
import { ADMIN_SYSTEM_PROMPT } from "./prompts/admin.prompt.js";

const StepSchema = z.object({
  type: z.string(),
  name: z.string(),
  summary: z.string(),
  at: z.string(),
});

const AttachmentSchema = z.object({
  type: z.string(),
  label: z.string(),
  url: z.string(),
});

const AgentState = new StateSchema({
  messages: MessagesValue,
  steps: z.array(StepSchema).default([]),
  pendingApproval: z
    .object({
      id: z.string(),
      kind: z.string(),
      details: z.record(z.string(), z.any()),
    })
    .nullable()
    .default(null),
  paymentRequest: z
    .object({
      orderId: z.string(),
      amount: z.number(),
      currency: z.string(),
    })
    .nullable()
    .default(null),
  attachments: z.array(AttachmentSchema).default([]),
  rounds: z.number().default(0),
  errorMessage: z.string().nullable().default(null),
});

const sharedCheckpointer = new MemorySaver();

function nowIso() {
  return new Date().toISOString();
}

function extractTextContent(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("")
      .trim();
  }
  return "";
}

function summarizeToolResult(toolName, rawText) {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed.ok) return `error: ${parsed.error?.code || "FAILED"}`;
    const d = parsed.data;
    if (Array.isArray(d)) return `returned ${d.length} item(s)`;
    if (toolName === "create_order" && d?.id) {
      return `order ${d.id.slice(0, 8)} created (INR ${d.totalAmount})`;
    }
    if (d?.refund?.refundId) {
      return `status: ${d.status} (refund ${d.refund.refundId}: ${d.refund.refundStatus})`;
    }
    if (d?.status) return `status: ${d.status}`;
    return "completed";
  } catch {
    return "completed";
  }
}

async function runToolBatch(state, toolsByName, allowedWrite) {
  const lastMessage = state.messages.at(-1);
  if (!lastMessage || !AIMessage.isInstance(lastMessage)) {
    return {};
  }

  const toolMessages = [];
  const nextSteps = [...(state.steps || [])];
  let nextPayment = state.paymentRequest || null;
  let nextApproval = state.pendingApproval || null;
  const nextAttachments = [...(state.attachments || [])];

  for (const call of lastMessage.tool_calls || []) {
    const toolImpl = toolsByName[call.name];
    let rawOutput;

    if (!toolImpl) {
      rawOutput = JSON.stringify({
        ok: false,
        error: {
          code: "TOOL_NOT_ALLOWED",
          message: `Tool '${call.name}' is not available for this role.`,
        },
      });
    } else if (!allowedWrite && ACTION_TOOL_NAMES.has(call.name)) {
      rawOutput = JSON.stringify({
        ok: false,
        error: {
          code: "WRITE_BLOCKED_IN_LOOKUP",
          message: `State-changing tool '${call.name}' can only run in action node.`,
        },
      });
    } else {
      try {
        const observation = await toolImpl.invoke(call.args || {});
        rawOutput =
          typeof observation === "string"
            ? observation
            : String(observation?.content ?? JSON.stringify(observation));
      } catch (err) {
        rawOutput = JSON.stringify({
          ok: false,
          error: {
            code: "TOOL_EXECUTION_ERROR",
            message: err?.message || "Tool failed",
          },
        });
      }
    }

    toolMessages.push(
      new ToolMessage({
        tool_call_id: call.id || call.name,
        name: call.name,
        content: rawOutput,
      }),
    );

    nextSteps.push({
      type: allowedWrite ? "action" : "lookup",
      name: call.name,
      summary: summarizeToolResult(call.name, rawOutput),
      at: nowIso(),
    });

    try {
      const parsed = JSON.parse(rawOutput);
      if (parsed?.ok && parsed.data) {
        if (call.name === "create_order" && parsed.data.id) {
          nextPayment = {
            orderId: parsed.data.id,
            amount: Number(parsed.data.totalAmount || 0),
            currency: parsed.data.currency || "INR",
          };
        }
        if (
          (call.name === "request_cancellation" ||
            call.name === "request_return") &&
          parsed.data.pendingApproval
        ) {
          nextApproval = parsed.data.pendingApproval;
        }
        if (
          (call.name === "get_order" || call.name === "get_payment_status") &&
          parsed.data.paymentStatus === "paid"
        ) {
          const orderId = parsed.data.id || parsed.data.orderId;
          const url = `/api/invoices/${orderId}`;
          if (!nextAttachments.some((a) => a.url === url)) {
            nextAttachments.push({
              type: "invoice",
              label: `Download Invoice (${parsed.data.invoiceNumber || orderId.slice(0, 8)})`,
              url,
            });
          }
        }
      }
    } catch {
      // ignore non-JSON tool output
    }
  }

  return {
    messages: toolMessages,
    steps: nextSteps,
    paymentRequest: nextPayment,
    pendingApproval: nextApproval,
    attachments: nextAttachments,
  };
}

/**
 * Build a 5-responsibility LangGraph agent (intake -> reason <-> lookup/action -> confirmation -> reply)
 * strictly scoped to the given role and auth context.
 */
export function buildAgentGraph(auth, { overrideModels = null } = {}) {
  const systemPrompt =
    auth.role === "admin" ? ADMIN_SYSTEM_PROMPT : CUSTOMER_SYSTEM_PROMPT;
  const tools = buildToolsForRole(auth);
  const toolsByName = Object.fromEntries(tools.map((t) => [t.name, t]));

  const intakeNode = async (state) => {
    const last = state.messages.at(-1);
    const preview = last ? extractTextContent(last.content).slice(0, 80) : "";
    return {
      steps: [
        ...(state.steps || []),
        {
          type: "intake",
          name: `${auth.role}_agent`,
          summary: preview || "message received",
          at: nowIso(),
        },
      ],
    };
  };

  const reasonNode = async (state) => {
    try {
      const { response, modelUsed, usedFallback } = await invokeModelWithFallback({
        messages: [new SystemMessage(systemPrompt), ...state.messages],
        tools,
        overrideModels,
        auth,
      });

      const step = {
        type: "reason",
        name: usedFallback ? `${modelUsed} (fallback)` : modelUsed,
        summary: response?.tool_calls?.length
          ? `requested ${response.tool_calls.map((c) => c.name).join(", ")}`
          : "drafted final reply",
        at: nowIso(),
      };

      return {
        messages: [response],
        steps: [...(state.steps || []), step],
        rounds: (state.rounds || 0) + 1,
        errorMessage: null,
      };
    } catch (err) {
      const friendly =
        err?.code === "LLM_NOT_CONFIGURED"
          ? "The AI assistant is not configured with an LLM API key yet. You can still browse products, place orders, and check status using the dashboard."
          : "I am having trouble reaching the AI model right now. Please try again in a moment.";
      return {
        messages: [new AIMessage(friendly)],
        steps: [
          ...(state.steps || []),
          {
            type: "error",
            name: "llm",
            summary: err?.message || "LLM unavailable",
            at: nowIso(),
          },
        ],
        errorMessage: friendly,
      };
    }
  };

  const lookupNode = async (state) => runToolBatch(state, toolsByName, false);
  const actionNode = async (state) => runToolBatch(state, toolsByName, true);

  const confirmationNode = async (state) => {
    if (!state.paymentRequest && !state.pendingApproval) {
      return {};
    }
    return {
      steps: [
        ...(state.steps || []),
        {
          type: "confirmation",
          name: state.paymentRequest ? "payment_request" : "pending_approval",
          summary: state.paymentRequest
            ? `ready for payment (${state.paymentRequest.orderId})`
            : `escalated approval (${state.pendingApproval.id})`,
          at: nowIso(),
        },
      ],
    };
  };

  const replyNode = async (state) => {
    const last = state.messages.at(-1);
    const text = last ? extractTextContent(last.content) : "";
    if (!text) {
      return {
        messages: [
          new AIMessage(
            state.errorMessage ||
              "I completed the checks, please let me know how you would like to proceed.",
          ),
        ],
      };
    }
    return {};
  };

  const routeAfterReason = (state) => {
    if (state.errorMessage || (state.rounds || 0) >= 8) {
      return "confirmation";
    }
    const last = state.messages.at(-1);
    if (!last || !AIMessage.isInstance(last) || !last.tool_calls?.length) {
      return "confirmation";
    }
    const hasAction = last.tool_calls.some((c) => ACTION_TOOL_NAMES.has(c.name));
    return hasAction ? "action" : "lookup";
  };

  return new StateGraph(AgentState)
    .addNode("intake", intakeNode)
    .addNode("reason", reasonNode)
    .addNode("lookup", lookupNode)
    .addNode("action", actionNode)
    .addNode("confirmation", confirmationNode)
    .addNode("reply", replyNode)
    .addEdge(START, "intake")
    .addEdge("intake", "reason")
    .addConditionalEdges("reason", routeAfterReason, [
      "lookup",
      "action",
      "confirmation",
    ])
    .addEdge("lookup", "reason")
    .addEdge("action", "reason")
    .addEdge("confirmation", "reply")
    .addEdge("reply", END)
    .compile({ checkpointer: sharedCheckpointer });
}

export function buildCustomerGraph(auth, options) {
  return buildAgentGraph({ ...auth, role: "customer" }, options);
}

export function buildAdminGraph(auth, options) {
  return buildAgentGraph({ ...auth, role: "admin" }, options);
}

export { HumanMessage };
