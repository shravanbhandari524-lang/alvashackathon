import { z } from "zod";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { AppError } from "../middleware/error.middleware.js";
import { createTool } from "./toolWrapper.js";

const OrderItemSchema = z.object({
  productId: z.string().uuid().nullable(),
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
  totalAmount: z.number(),
  items: z.array(OrderItemSchema),
  createdAt: z.string(),
});

const PaymentStatusSchema = z.object({
  orderId: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  amount: z.number(),
  paymentStatus: z.string(),
  orderStatus: z.string(),
  createdAt: z.string(),
});

function assertScope(context) {
  if (context.role === "customer") {
    if (!context.userId || !z.string().uuid().safeParse(context.userId).success) {
      throw new AppError(
        401,
        "UNAUTHORIZED",
        "Customer requests require a valid userId",
      );
    }
  } else if (context.role !== "admin") {
    throw new AppError(403, "FORBIDDEN", "Invalid role for order access");
  }
}

function mapTransactionToOrder(row) {
  const qty = Number(row.qty ?? 0);
  const unitPrice = Number(row.rate ?? 0);
  const lineTotal = Number((qty * unitPrice).toFixed(2));
  const product = row.products || null;

  return {
    id: row.id,
    userId: row.user_id ?? null,
    customerName: row.customer_name ?? null,
    status: row.status ?? "recorded",
    paymentStatus: row.payment_status ?? "pending",
    totalAmount: lineTotal,
    items: [
      {
        productId: row.product_id ?? null,
        productName: product?.name || "Unknown item",
        unit: product?.unit ?? null,
        quantity: qty,
        unitPrice,
        lineTotal,
      },
    ],
    createdAt: String(row.created_at),
  };
}

export const listOrdersTool = createTool({
  name: "list_orders",
  inputSchema: z.object({
    limit: z.number().int().min(1).max(100).optional().default(50),
  }),
  outputSchema: z.array(OrderSchema),
  run: async ({ limit }, context) => {
    assertScope(context);

    const { data, error } = await runExternal(() => {
      let q = supabase
        .from("transactions")
        .select("*, products(id, name, unit)")
        .order("created_at", { ascending: false })
        .limit(limit);

      if (context.role === "customer") {
        q = q.eq("user_id", context.userId);
      }
      return q;
    }, { label: "supabase:list_orders" });

    if (error) {
      throw new AppError(502, "DB_ERROR", `Failed to list orders: ${error.message}`);
    }

    return (data || []).map(mapTransactionToOrder);
  },
});

async function fetchScopedOrder(orderId, context) {
  assertScope(context);

  const { data, error } = await runExternal(
    () =>
      supabase
        .from("transactions")
        .select("*, products(id, name, unit)")
        .eq("id", orderId)
        .maybeSingle(),
    { label: "supabase:get_order" },
  );

  if (error) {
    throw new AppError(502, "DB_ERROR", `Failed to fetch order: ${error.message}`);
  }
  if (!data) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
  if (context.role === "customer" && data.user_id !== context.userId) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to view this order",
    );
  }
  return mapTransactionToOrder(data);
}

export const getOrderTool = createTool({
  name: "get_order",
  inputSchema: z.object({
    orderId: z.string().uuid("orderId must be a valid UUID"),
  }),
  outputSchema: OrderSchema,
  run: async ({ orderId }, context) => fetchScopedOrder(orderId, context),
});

export const getPaymentStatusTool = createTool({
  name: "get_payment_status",
  inputSchema: z.object({
    orderId: z.string().uuid("orderId must be a valid UUID"),
  }),
  outputSchema: PaymentStatusSchema,
  run: async ({ orderId }, context) => {
    const order = await fetchScopedOrder(orderId, context);
    return {
      orderId: order.id,
      userId: order.userId,
      amount: order.totalAmount,
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
      createdAt: order.createdAt,
    };
  },
});
