import { z } from "zod";
import {
  createOrder,
  getOrderByIdScoped,
  listOrdersScoped,
} from "../orders/orderService.js";
import { AppError } from "../middleware/error.middleware.js";
import { createTool } from "./toolWrapper.js";

const OrderItemSchema = z.object({
  productId: z.string().uuid().nullable(),
  name: z.string().optional(),
  productName: z.string(),
  unit: z.string().nullable(),
  quantity: z.number(),
  unitPrice: z.number(),
  lineTotal: z.number(),
});

const OrderSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  customerName: z.string().nullable(),
  status: z.string(),
  paymentStatus: z.string(),
  subtotal: z.number().optional(),
  gstAmount: z.number().optional(),
  totalAmount: z.number(),
  currency: z.string().optional(),
  razorpayOrderId: z.string().nullable().optional(),
  razorpayPaymentId: z.string().nullable().optional(),
  invoiceNumber: z.string().nullable().optional(),
  invoiceUrl: z.string().nullable().optional(),
  paidAt: z.string().nullable().optional(),
  refundId: z.string().nullable().optional(),
  refundStatus: z.string().nullable().optional(),
  refundAmount: z.number().nullable().optional(),
  refundedAt: z.string().nullable().optional(),
  stockRestored: z.boolean().optional(),
  fulfillmentHistory: z.array(z.record(z.string(), z.any())).optional(),
  items: z.array(OrderItemSchema),
  createdAt: z.string(),
});

const PaymentStatusSchema = z.object({
  orderId: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  amount: z.number(),
  paymentStatus: z.string(),
  orderStatus: z.string(),
  refundId: z.string().nullable().optional(),
  refundStatus: z.string().nullable().optional(),
  refundAmount: z.number().nullable().optional(),
  createdAt: z.string(),
});

export const listOrdersTool = createTool({
  name: "list_orders",
  inputSchema: z.object({
    limit: z.number().int().min(1).max(100).optional().default(50),
    userId: z.string().uuid().optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  outputSchema: z.array(OrderSchema),
  run: async ({ limit, userId, from, to }, context) =>
    listOrdersScoped(context, limit, { userId, from, to }),
});

export const getOrderTool = createTool({
  name: "get_order",
  inputSchema: z.object({
    orderId: z.string().uuid("orderId must be a valid UUID"),
  }),
  outputSchema: OrderSchema,
  run: async ({ orderId }, context) => getOrderByIdScoped(orderId, context),
});

export const getPaymentStatusTool = createTool({
  name: "get_payment_status",
  inputSchema: z.object({
    orderId: z.string().uuid("orderId must be a valid UUID"),
  }),
  outputSchema: PaymentStatusSchema,
  run: async ({ orderId }, context) => {
    const order = await getOrderByIdScoped(orderId, context);
    return {
      orderId: order.id,
      userId: order.userId,
      amount: order.totalAmount,
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      refundId: order.refundId ?? null,
      refundStatus: order.refundStatus ?? null,
      refundAmount: order.refundAmount ?? null,
      createdAt: order.createdAt,
    };
  },
});

export const createOrderTool = createTool({
  name: "create_order",
  inputSchema: z.object({
    items: z
      .array(
        z.object({
          productId: z.string().uuid("productId must be a valid UUID"),
          quantity: z.number().positive("quantity must be greater than 0"),
        }),
      )
      .min(1, "At least one item is required"),
    customerName: z.string().trim().optional(),
    gstRate: z.number().min(0).max(0.28).optional().default(0.05),
  }),
  outputSchema: OrderSchema,
  run: async ({ items, customerName, gstRate }, context) => {
    if (!context.userId || !z.string().uuid().safeParse(context.userId).success) {
      throw new AppError(
        401,
        "UNAUTHORIZED",
        "A valid userId is required to create an order",
      );
    }
    return createOrder({
      userId: context.userId,
      customerName,
      items,
      gstRate,
    });
  },
});
