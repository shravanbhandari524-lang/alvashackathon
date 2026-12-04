import { tool } from "@langchain/core/tools";
import { z } from "zod";
import {
  checkStockTool,
  getProductTool,
  searchProductsTool,
} from "../tools/products.tool.js";
import {
  createOrderTool,
  getOrderTool,
  getPaymentStatusTool,
  listOrdersTool,
} from "../tools/orders.tool.js";
import { searchPolicyTool } from "../tools/policy.tool.js";
import {
  createComplaintTool,
  requestCancellationTool,
  requestReturnTool,
} from "../tools/support.tool.js";
import {
  addProductTool,
  dailySummaryTool,
  decideApprovalTool,
  getAnalyticsTool,
  listComplaintsTool,
  listReturnsTool,
  replyComplaintTool,
  restockTool,
  softDeleteProductTool,
  updateOrderStatusTool,
  updatePriceTool,
} from "../tools/admin.tool.js";

export const READ_TOOL_NAMES = new Set([
  "search_products",
  "get_product",
  "check_stock",
  "get_order",
  "list_orders",
  "get_payment_status",
  "search_policy",
  "list_complaints",
  "list_returns",
  "daily_summary",
]);

export const ACTION_TOOL_NAMES = new Set([
  "create_order",
  "request_cancellation",
  "request_return",
  "create_complaint",
  "update_price",
  "add_product",
  "soft_delete_product",
  "restock",
  "reply_complaint",
  "decide_approval",
]);

function wrapForLangChain({ wrapper, description, schema, auth }) {
  return tool(
    async (input) => {
      const res = await wrapper.execute(input, auth);
      return JSON.stringify(res);
    },
    {
      name: wrapper.name,
      description,
      schema,
    },
  );
}

/** Build role-isolated LangChain tool list bound to the requesting auth context. */
export function buildToolsForRole(auth) {
  const sharedRead = [
    wrapForLangChain({
      wrapper: searchProductsTool,
      description: "Search products by fuzzy or keyword name; returns candidates with id, name, unitPrice, stock, inStock.",
      schema: z.object({
        query: z.string().optional().default(""),
        limit: z.number().int().min(1).max(25).optional().default(10),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: checkStockTool,
      description: "Check whether enough stock is available for a specific productId and quantity.",
      schema: z.object({
        productId: z.string().uuid(),
        quantity: z.number().positive(),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: getOrderTool,
      description: "Get details, items, and payment status for a single orderId.",
      schema: z.object({
        orderId: z.string().uuid(),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: listOrdersTool,
      description: "List orders (scoped to the requesting customer, or all orders for admin).",
      schema: z.object({
        limit: z.number().int().min(1).max(50).optional().default(20),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: getPaymentStatusTool,
      description: "Check payment status and total amount for an orderId.",
      schema: z.object({
        orderId: z.string().uuid(),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: searchPolicyTool,
      description: "Search company cancellation, return, refund, payment, and delivery policies using hybrid RAG.",
      schema: z.object({
        query: z.string().min(1),
        limit: z.number().int().min(1).max(6).optional().default(3),
      }),
      auth,
    }),
  ];

  if (auth.role === "customer") {
    return [
      ...sharedRead,
      wrapForLangChain({
        wrapper: createOrderTool,
        description: "Create a pending_payment order ONLY after the customer explicitly confirms items, quantities, and total.",
        schema: z.object({
          items: z
            .array(
              z.object({
                productId: z.string().uuid(),
                quantity: z.number().positive(),
              }),
            )
            .min(1),
          customerName: z.string().optional(),
        }),
        auth,
      }),
      wrapForLangChain({
        wrapper: requestCancellationTool,
        description: "Request order cancellation after collecting reason and checking cancellation policy.",
        schema: z.object({
          orderId: z.string().uuid(),
          reason: z.string().min(3),
        }),
        auth,
      }),
      wrapForLangChain({
        wrapper: requestReturnTool,
        description: "Request item return after collecting itemName and reason and checking return policy.",
        schema: z.object({
          orderId: z.string().uuid(),
          itemName: z.string().min(1),
          reason: z.string().min(3),
          hoursSinceDelivery: z.number().min(0).optional().default(72),
          isOpened: z.boolean().optional().default(true),
        }),
        auth,
      }),
      wrapForLangChain({
        wrapper: createComplaintTool,
        description: "Submit a customer complaint to the store owner after verifying the item was in that order.",
        schema: z.object({
          orderId: z.string().uuid(),
          itemName: z.string().min(1),
          issue: z.string().min(3),
        }),
        auth,
      }),
    ];
  }

  // Admin tools strictly isolated to admin role
  return [
    ...sharedRead,
    wrapForLangChain({
      wrapper: getProductTool,
      description: "Get full product details by productId.",
      schema: z.object({ productId: z.string().uuid() }),
      auth,
    }),
    wrapForLangChain({
      wrapper: updatePriceTool,
      description: "Update product unitPrice (requires confirmed: true after owner confirmation).",
      schema: z.object({
        productId: z.string().uuid(),
        unitPrice: z.number().positive(),
        confirmed: z.boolean().default(false),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: addProductTool,
      description: "Add a new product to the catalog.",
      schema: z.object({
        name: z.string().min(1),
        unit: z.string().default("unit"),
        unitPrice: z.number().nonnegative(),
        currentStock: z.number().nonnegative().default(0),
        lowStockThreshold: z.number().nonnegative().default(10),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: softDeleteProductTool,
      description: "Soft-delete a product without affecting past orders (requires confirmed: true).",
      schema: z.object({
        productId: z.string().uuid(),
        confirmed: z.boolean().default(false),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: restockTool,
      description: "Add stock quantity to a product (requires confirmed: true).",
      schema: z.object({
        productId: z.string().uuid(),
        quantity: z.number().positive(),
        confirmed: z.boolean().default(false),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: listComplaintsTool,
      description: "List customer complaints.",
      schema: z.object({
        status: z.enum(["open", "replied", "resolved"]).optional(),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: replyComplaintTool,
      description: "Reply to a customer complaint by complaintId.",
      schema: z.object({
        complaintId: z.string().uuid(),
        message: z.string().min(1),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: listReturnsTool,
      description: "List customer cancellation and return requests.",
      schema: z.object({
        status: z
          .enum(["auto_approved", "pending_approval", "approved", "rejected"])
          .optional(),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: dailySummaryTool,
      description: "Get IST daily business summary (orders, revenue, pending payments, complaints, returns, low-stock items). Omit date for today.",
      schema: z.object({
        date: z.string().nullish(),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: decideApprovalTool,
      description: "Approve or reject a pending owner approval request.",
      schema: z.object({
        approvalId: z.string().uuid(),
        decision: z.enum(["approve", "reject"]),
        note: z.string().optional().default(""),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: getAnalyticsTool,
      description:
        "Get IST sales analytics for a date range (from/to YYYY-MM-DD, defaults to last 7 days): grossRevenue, refunds, netRevenue, unitsSold, averageOrderValue, returnRate, topProducts, mostReturnedProducts, and daily series.",
      schema: z.object({
        from: z.string().nullish(),
        to: z.string().nullish(),
      }),
      auth,
    }),
    wrapForLangChain({
      wrapper: updateOrderStatusTool,
      description:
        "Mark a paid customer order as processing, dispatched, or delivered.",
      schema: z.object({
        orderId: z.string().uuid(),
        status: z.enum(["processing", "dispatched", "delivered"]),
        note: z.string().optional().default(""),
      }),
      auth,
    }),
  ];
}
