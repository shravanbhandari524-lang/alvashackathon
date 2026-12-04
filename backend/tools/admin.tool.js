import { z } from "zod";
import { getAdminAnalytics } from "../analytics/analyticsService.js";
import { updateOrderFulfillmentStatus } from "../orders/orderService.js";
import {
  addProduct,
  decideApproval,
  getDailySummary,
  listComplaints,
  listReturns,
  replyComplaint,
  restockProduct,
  softDeleteProduct,
  updateProductPrice,
} from "../admin/adminService.js";
import { AppError } from "../middleware/error.middleware.js";
import { createTool } from "./toolWrapper.js";

function assertAdmin(context) {
  if (context.role !== "admin") {
    throw new AppError(403, "FORBIDDEN", "Admin role required for this tool");
  }
}

export const updatePriceTool = createTool({
  name: "update_price",
  inputSchema: z.object({
    productId: z.string().uuid(),
    unitPrice: z.number().positive(),
    confirmed: z.boolean().default(false),
  }),
  outputSchema: z.object({
    id: z.string().uuid(),
    name: z.string(),
    unit: z.string().nullable(),
    unitPrice: z.number(),
    stock: z.number(),
    inStock: z.boolean(),
  }),
  run: async ({ productId, unitPrice, confirmed }, context) => {
    assertAdmin(context);
    return updateProductPrice({
      productId,
      unitPrice,
      confirmed,
      actor: context.userId || "admin",
    });
  },
});

export const addProductTool = createTool({
  name: "add_product",
  inputSchema: z.object({
    name: z.string().trim().min(1),
    unit: z.string().trim().default("unit"),
    unitPrice: z.number().nonnegative(),
    currentStock: z.number().nonnegative().default(0),
    lowStockThreshold: z.number().nonnegative().default(10),
  }),
  outputSchema: z.object({
    id: z.string().uuid(),
    name: z.string(),
    unit: z.string().nullable(),
    unitPrice: z.number(),
    stock: z.number(),
    inStock: z.boolean(),
  }),
  run: async (input, context) => {
    assertAdmin(context);
    return addProduct({ ...input, actor: context.userId || "admin" });
  },
});

export const softDeleteProductTool = createTool({
  name: "soft_delete_product",
  inputSchema: z.object({
    productId: z.string().uuid(),
    confirmed: z.boolean().default(false),
  }),
  outputSchema: z.object({
    id: z.string().uuid(),
    name: z.string(),
    isDeleted: z.boolean(),
  }),
  run: async ({ productId, confirmed }, context) => {
    assertAdmin(context);
    return softDeleteProduct({
      productId,
      confirmed,
      actor: context.userId || "admin",
    });
  },
});

export const restockTool = createTool({
  name: "restock",
  inputSchema: z.object({
    productId: z.string().uuid(),
    quantity: z.number().positive(),
    confirmed: z.boolean().default(false),
  }),
  outputSchema: z.object({
    id: z.string().uuid(),
    name: z.string(),
    previousStock: z.number(),
    addedQuantity: z.number(),
    stock: z.number(),
  }),
  run: async ({ productId, quantity, confirmed }, context) => {
    assertAdmin(context);
    return restockProduct({
      productId,
      quantity,
      confirmed,
      actor: context.userId || "admin",
    });
  },
});

const optionalTrimmed = (schema) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), schema.optional());

export const listComplaintsTool = createTool({
  name: "list_complaints",
  inputSchema: z.object({
    status: optionalTrimmed(z.enum(["open", "replied", "resolved"])),
  }),
  outputSchema: z.array(z.record(z.string(), z.any())),
  run: async ({ status }, context) => {
    assertAdmin(context);
    return listComplaints({ status });
  },
});

export const replyComplaintTool = createTool({
  name: "reply_complaint",
  inputSchema: z.object({
    complaintId: z.string().uuid(),
    message: z.string().trim().min(1),
  }),
  outputSchema: z.record(z.string(), z.any()),
  run: async ({ complaintId, message }, context) => {
    assertAdmin(context);
    return replyComplaint({
      complaintId,
      message,
      actor: context.userId || "admin",
    });
  },
});

export const listReturnsTool = createTool({
  name: "list_returns",
  inputSchema: z.object({
    status: optionalTrimmed(
      z.enum(["auto_approved", "pending_approval", "approved", "rejected"]),
    ),
  }),
  outputSchema: z.array(z.record(z.string(), z.any())),
  run: async ({ status }, context) => {
    assertAdmin(context);
    return listReturns({ status });
  },
});

export const dailySummaryTool = createTool({
  name: "daily_summary",
  inputSchema: z.object({
    date: optionalTrimmed(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  }),
  outputSchema: z.record(z.string(), z.any()),
  run: async ({ date }, context) => {
    assertAdmin(context);
    return getDailySummary({ date });
  },
});

export const decideApprovalTool = createTool({
  name: "decide_approval",
  inputSchema: z.object({
    approvalId: z.string().uuid(),
    decision: z.enum(["approve", "reject"]),
    note: z.string().optional().default(""),
  }),
  outputSchema: z.record(z.string(), z.any()),
  run: async ({ approvalId, decision, note }, context) => {
    assertAdmin(context);
    return decideApproval({
      approvalId,
      decision,
      note,
      actor: context.userId || "admin",
    });
  },
});

export const getAnalyticsTool = createTool({
  name: "get_analytics",
  inputSchema: z.object({
    from: optionalTrimmed(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    to: optionalTrimmed(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    groupBy: z.enum(["day"]).optional().default("day"),
  }),
  outputSchema: z.record(z.string(), z.any()),
  run: async ({ from, to, groupBy }, context) => {
    assertAdmin(context);
    return getAdminAnalytics({ from, to, groupBy });
  },
});

export const updateOrderStatusTool = createTool({
  name: "update_order_status",
  inputSchema: z.object({
    orderId: z.string().uuid("orderId must be a valid UUID"),
    status: z.enum(["processing", "dispatched", "delivered"]),
    note: z.string().optional().default(""),
  }),
  outputSchema: z.record(z.string(), z.any()),
  run: async ({ orderId, status, note }, context) => {
    assertAdmin(context);
    return updateOrderFulfillmentStatus({
      orderId,
      status,
      note,
      actor: context.userId || "admin",
    });
  },
});
