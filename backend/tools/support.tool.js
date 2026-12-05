import { z } from "zod";
import { insertRow, updateRowById } from "../admin/opsStore.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";
import { getOrderByIdScoped } from "../orders/orderService.js";
import { retrieve } from "../rag/retrieve.js";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { notify, notifyAdmin } from "../notifications/notify.js";
import { createTool } from "./toolWrapper.js";

const NON_RETURNABLE_RE = /\b(loose|grain|pulse|gram|rice|wheat|oil|sugar|salt|flour|atta|besan|clearance)\b/i;
const VALID_RETURN_RE = /\b(damage|damaged|broken|torn|defect|defective|expired|wrong|incorrect|missing|leak|spoiled|kharaab|tuta|galat)\b/i;

function requireCustomerUser(context) {
  if (!context.userId || !z.string().uuid().safeParse(context.userId).success) {
    throw new AppError(401, "UNAUTHORIZED", "Valid customer userId is required");
  }
}

function findMatchingOrderItem(order, itemName) {
  const q = itemName.trim().toLowerCase();
  return (order.items || []).find((i) => {
    const n = String(i.productName || "").toLowerCase();
    return n === q || n.includes(q) || q.includes(n);
  });
}

export const requestCancellationTool = createTool({
  name: "request_cancellation",
  inputSchema: z.object({
    orderId: z.string().uuid("orderId must be a valid UUID"),
    reason: z.string().trim().min(3, "Please provide a clear reason for cancellation"),
  }),
  outputSchema: z.object({
    status: z.enum(["auto_approved", "pending_approval"]),
    orderId: z.string().uuid(),
    policyCitation: z.string(),
    message: z.string(),
    pendingApproval: z
      .object({
        id: z.string(),
        kind: z.string(),
        details: z.record(z.string(), z.any()),
      })
      .nullable(),
  }),
  run: async ({ orderId, reason }, context) => {
    requireCustomerUser(context);
    const order = await getOrderByIdScoped(orderId, context);

    if (order.status === "cancelled") {
      throw new AppError(409, "ALREADY_CANCELLED", "Order is already cancelled");
    }

    const policyChunks = await retrieve(`cancel order ${order.status} ${reason}`, {
      matchCount: 2,
    });
    const citation = policyChunks[0]?.citation || "cancellation — Cancellation Policy";

    const eligibleAuto =
      (order.status === "pending_payment" || order.status === "confirmed") &&
      Number(order.totalAmount || 0) <= 25000;

    if (eligibleAuto) {
      await runExternal(
        () =>
          supabase
            .from("orders")
            .update({ status: "cancelled" })
            .eq("id", order.id),
        { label: "supabase:auto_cancel_order" },
      );

      await insertRow("returns", {
        user_id: context.userId,
        order_id: order.id,
        kind: "cancellation",
        item_name: null,
        reason,
        policy_citation: citation,
        status: "auto_approved",
        approval_id: null,
      });

      const shortOrd = order.id.slice(0, 6).toUpperCase();
      await notifyAdmin("cancellation_auto_approved", {
        title: `Order Cancelled: ORD-${shortOrd}`,
        body: `Customer cancellation auto-approved (${reason.slice(0, 80)}).`,
        link: "/dashboard",
      });
      await notify(context.userId, "cancellation_approved", {
        title: `Order ORD-${shortOrd} Cancelled`,
        body: "Your cancellation was auto-approved under store policy.",
        link: `/orders/${order.id}`,
      });

      return {
        status: "auto_approved",
        orderId: order.id,
        policyCitation: citation,
        message: "Order cancelled automatically per Cancellation Before Dispatch policy.",
        pendingApproval: null,
      };
    }

    const returnRow = await insertRow("returns", {
      user_id: context.userId,
      order_id: order.id,
      kind: "cancellation",
      item_name: null,
      reason,
      policy_citation: citation,
      status: "pending_approval",
      approval_id: null,
    });

    const details = {
      orderId: order.id,
      returnId: returnRow.id,
      orderStatus: order.status,
      totalAmount: order.totalAmount,
      reason,
      policyCitation: citation,
    };

    const approval = await insertRow("approvals", {
      kind: "cancellation",
      requested_by: context.userId,
      details,
      status: "pending",
    });

    await updateRowById("returns", returnRow.id, { approval_id: approval.id });

    await notifyAdmin("new_pending_approval", {
      title: "Cancellation Approval Needed",
      body: `Order ORD-${order.id.slice(0, 6).toUpperCase()} cancellation awaiting owner decision.`,
      link: "/approvals",
    });
    await notify(context.userId, "cancellation_requested", {
      title: `Cancellation Requested: ORD-${order.id.slice(0, 6).toUpperCase()}`,
      body: "Your cancellation request was escalated to the store owner.",
      link: "/support",
    });

    return {
      status: "pending_approval",
      orderId: order.id,
      policyCitation: citation,
      message: "Cancellation request escalated to the store owner for approval.",
      pendingApproval: {
        id: approval.id,
        kind: "cancellation",
        details,
      },
    };
  },
});

export const requestReturnTool = createTool({
  name: "request_return",
  inputSchema: z.object({
    orderId: z.string().uuid("orderId must be a valid UUID"),
    itemName: z.string().trim().min(1, "itemName is required"),
    reason: z.string().trim().min(3, "Please provide a clear reason for return"),
    quantity: z.number().positive().optional(),
    hoursSinceDelivery: z.number().min(0).optional().default(72),
    isOpened: z.boolean().optional().default(true),
  }),
  outputSchema: z.object({
    status: z.enum(["auto_approved", "pending_approval"]),
    orderId: z.string().uuid(),
    itemName: z.string(),
    policyCitation: z.string(),
    message: z.string(),
    pendingApproval: z
      .object({
        id: z.string(),
        kind: z.string(),
        details: z.record(z.string(), z.any()),
      })
      .nullable(),
  }),
  run: async (
    { orderId, itemName, reason, quantity, hoursSinceDelivery, isOpened },
    context,
  ) => {
    requireCustomerUser(context);
    const order = await getOrderByIdScoped(orderId, context);

    const matchedItem = findMatchingOrderItem(order, itemName);
    if (!matchedItem) {
      throw new AppError(
        400,
        "ITEM_NOT_IN_ORDER",
        `Item '${itemName}' was not found in order ${order.id}`,
      );
    }

    const returnQty =
      quantity !== undefined
        ? Math.min(Number(quantity), Number(matchedItem.quantity || quantity))
        : Number(matchedItem.quantity || 1);

    const policyChunks = await retrieve(`return refund ${matchedItem.productName} ${reason}`, {
      matchCount: 2,
    });
    const citation =
      policyChunks[0]?.citation || "returns_refunds — Return Window and Eligibility";

    const isPerishableOrLoose = NON_RETURNABLE_RE.test(matchedItem.productName);
    const hasValidReason = VALID_RETURN_RE.test(reason);
    const eligibleAuto =
      !isPerishableOrLoose &&
      !isOpened &&
      hoursSinceDelivery <= 48 &&
      hasValidReason;

    if (eligibleAuto) {
      await insertRow("returns", {
        user_id: context.userId,
        order_id: order.id,
        kind: "return",
        item_name: matchedItem.productName,
        quantity: returnQty,
        reason,
        policy_citation: citation,
        status: "auto_approved",
        approval_id: null,
      });

      const shortOrd = order.id.slice(0, 6).toUpperCase();
      await notifyAdmin("return_auto_approved", {
        title: `Return Auto-Approved: ${matchedItem.productName}`,
        body: `${returnQty} unit(s) for ORD-${shortOrd} auto-approved (${reason.slice(0, 80)}).`,
        link: "/dashboard",
      });
      await notify(context.userId, "return_approved", {
        title: `Return Approved: ${matchedItem.productName}`,
        body: `Your return for ORD-${shortOrd} was auto-approved under 48h store policy.`,
        link: "/support",
      });

      return {
        status: "auto_approved",
        orderId: order.id,
        itemName: matchedItem.productName,
        policyCitation: citation,
        message: "Return request auto-approved under 48-hour unopened damaged/wrong item policy.",
        pendingApproval: null,
      };
    }

    const returnRow = await insertRow("returns", {
      user_id: context.userId,
      order_id: order.id,
      kind: "return",
      item_name: matchedItem.productName,
      quantity: returnQty,
      reason,
      policy_citation: citation,
      status: "pending_approval",
      approval_id: null,
    });

    const details = {
      orderId: order.id,
      returnId: returnRow.id,
      itemName: matchedItem.productName,
      quantity: returnQty,
      reason,
      hoursSinceDelivery,
      isOpened,
      policyCitation: citation,
    };

    const approval = await insertRow("approvals", {
      kind: "return",
      requested_by: context.userId,
      details,
      status: "pending",
    });

    await updateRowById("returns", returnRow.id, { approval_id: approval.id });

    await notifyAdmin("new_pending_approval", {
      title: "Return Approval Needed",
      body: `${matchedItem.productName} (${returnQty}) return for ORD-${order.id.slice(0, 6).toUpperCase()} awaiting owner review.`,
      link: "/approvals",
    });
    await notify(context.userId, "return_requested", {
      title: `Return Requested: ${matchedItem.productName}`,
      body: `Your return request for ORD-${order.id.slice(0, 6).toUpperCase()} was sent to the store owner.`,
      link: "/support",
    });

    return {
      status: "pending_approval",
      orderId: order.id,
      itemName: matchedItem.productName,
      policyCitation: citation,
      message: "Return request escalated to the store owner for review.",
      pendingApproval: {
        id: approval.id,
        kind: "return",
        details,
      },
    };
  },
});

export const createComplaintTool = createTool({
  name: "create_complaint",
  inputSchema: z.object({
    orderId: z.string().uuid("orderId must be a valid UUID"),
    itemName: z.string().trim().min(1, "itemName is required"),
    issue: z.string().trim().min(3, "Please describe the issue"),
  }),
  outputSchema: z.object({
    id: z.string(),
    orderId: z.string().uuid(),
    itemName: z.string(),
    issue: z.string(),
    status: z.string(),
  }),
  run: async ({ orderId, itemName, issue }, context) => {
    requireCustomerUser(context);
    const order = await getOrderByIdScoped(orderId, context);

    const matchedItem = findMatchingOrderItem(order, itemName);
    if (!matchedItem) {
      throw new AppError(
        400,
        "ITEM_NOT_IN_ORDER",
        `Cannot file complaint: '${itemName}' was not part of order ${order.id}`,
      );
    }

    const row = await insertRow("complaints", {
      user_id: context.userId,
      order_id: order.id,
      item_name: matchedItem.productName,
      issue,
      status: "open",
    });

    await logEvent({
      actor: context.userId,
      role: "customer",
      action: "complaint:create",
      source: "supportTool",
      input: { orderId: order.id, itemName: matchedItem.productName },
      output: { complaintId: row.id, status: row.status },
      status: "ok",
    });

    await notifyAdmin("new_complaint", {
      title: `New Complaint: ${matchedItem.productName}`,
      body: `ORD-${order.id.slice(0, 6).toUpperCase()} — ${issue}`,
      link: "/dashboard?tab=complaints",
    });
    await notify(context.userId, "complaint_logged", {
      title: `Complaint Logged: ${matchedItem.productName}`,
      body: `Your complaint for ORD-${order.id.slice(0, 6).toUpperCase()} has been sent to the store owner.`,
      link: "/support",
    });

    return {
      id: row.id,
      orderId: order.id,
      itemName: matchedItem.productName,
      issue,
      status: row.status,
    };
  },
});
