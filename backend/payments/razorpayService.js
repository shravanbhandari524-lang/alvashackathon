import Razorpay from "razorpay";
import {
  validatePaymentVerification,
  validateWebhookSignature,
} from "razorpay/dist/utils/razorpay-utils.js";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";
import {
  getOrderByIdScoped,
  isOrdersTableMissing,
  mapOrderRow,
  recheckOrderStock,
} from "../orders/orderService.js";
import { getInvoicePdf } from "../invoices/invoiceService.js";

let rzpClient = null;
function getRazorpayClient() {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) {
    throw new AppError(
      503,
      "RAZORPAY_NOT_CONFIGURED",
      "Razorpay test keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured",
    );
  }
  if (!rzpClient) {
    rzpClient = new Razorpay({
      key_id: env.razorpayKeyId,
      key_secret: env.razorpayKeySecret,
    });
  }
  return rzpClient;
}

/**
 * Create a Razorpay order (test mode) for a pending order after rechecking stock.
 * Converts rupees to paise strictly at this boundary.
 */
export async function createRazorpayOrder({ orderId, auth }) {
  const order = await getOrderByIdScoped(orderId, auth);

  if (order.paymentStatus === "paid") {
    throw new AppError(409, "ALREADY_PAID", "This order is already paid");
  }
  if (order.status === "cancelled") {
    throw new AppError(409, "ORDER_CANCELLED", "Cancelled orders cannot be paid");
  }

  // Recheck live stock before initiating payment
  await recheckOrderStock(order);

  const amountPaise = Math.round(Number(order.totalAmount) * 100);
  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    throw new AppError(
      400,
      "INVALID_AMOUNT",
      "Order total must be at least INR 1.00 for Razorpay payment",
    );
  }

  // Idempotent return if Razorpay order was already created for this order
  if (order.razorpayOrderId) {
    return {
      razorpayOrderId: order.razorpayOrderId,
      amount: amountPaise,
      currency: order.currency || "INR",
      keyId: env.razorpayKeyId,
    };
  }

  const rzp = getRazorpayClient();
  let rzpOrder;
  try {
    rzpOrder = await runExternal(
      () =>
        rzp.orders.create({
          amount: amountPaise,
          currency: order.currency || "INR",
          receipt: order.id.slice(0, 40),
          notes: {
            orderId: order.id,
            userId: order.userId || "",
          },
        }),
      { label: "razorpay:orders.create", timeoutMs: 12000, retries: 1 },
    );
  } catch (err) {
    await logEvent({
      actor: auth.userId || auth.role,
      role: auth.role,
      action: "payment:create",
      source: "razorpay",
      input: { orderId: order.id, amountPaise },
      output: { message: err?.error?.description || err?.message },
      status: "error",
    });
    if (err instanceof AppError) throw err;
    throw new AppError(
      502,
      "RAZORPAY_ERROR",
      `Could not initiate Razorpay payment: ${err?.error?.description || err?.message || "Payment gateway error"}`,
    );
  }

  const { error: updErr } = await runExternal(
    () =>
      supabase
        .from("orders")
        .update({ razorpay_order_id: rzpOrder.id })
        .eq("id", order.id),
    { label: "supabase:save_razorpay_order_id" },
  );
  if (updErr) {
    throw new AppError(
      502,
      "DB_ERROR",
      `Failed to save Razorpay order ID: ${updErr.message}`,
    );
  }

  await logEvent({
    actor: auth.userId || auth.role,
    role: auth.role,
    action: "payment:create",
    source: "razorpay",
    input: { orderId: order.id, amountPaise },
    output: { razorpayOrderId: rzpOrder.id },
    status: "ok",
  });

  return {
    razorpayOrderId: rzpOrder.id,
    amount: amountPaise,
    currency: rzpOrder.currency || "INR",
    keyId: env.razorpayKeyId,
  };
}

/**
 * Atomically mark order paid, insert transactions, decrement stock, and ensure
 * a single PDF invoice exists. Safe to invoke multiple times (idempotent).
 */
export async function finalizePaidOrder({
  orderId,
  razorpayPaymentId,
  actor = "system",
  role = "system",
  source = "verify",
}) {
  const { data, error } = await runExternal(
    () =>
      supabase.rpc("complete_order_payment", {
        p_order_id: orderId,
        p_razorpay_payment_id: razorpayPaymentId || null,
      }),
    { label: "supabase:complete_order_payment" },
  );

  if (error) {
    if (isOrdersTableMissing(error)) {
      throw new AppError(
        503,
        "ORDERS_SCHEMA_MISSING",
        "complete_order_payment RPC is missing. Apply backend/sql/proposed/b4_orders_and_atomic_stock.sql first.",
      );
    }
    if (/INSUFFICIENT_STOCK/i.test(error.message)) {
      throw new AppError(409, "INSUFFICIENT_STOCK", error.message);
    }
    if (/ORDER_NOT_FOUND/i.test(error.message)) {
      throw new AppError(404, "ORDER_NOT_FOUND", error.message);
    }
    if (/PRODUCT_NOT_FOUND/i.test(error.message)) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", error.message);
    }
    throw new AppError(
      502,
      "PAYMENT_FINALIZE_FAILED",
      `Failed to finalize paid order: ${error.message}`,
    );
  }

  const result = data || {};
  // Ensure invoice PDF exists once per paid order
  await getInvoicePdf(orderId, { role: "admin", userId: null });

  await logEvent({
    actor,
    role,
    action: "payment:finalize",
    source,
    input: { orderId, razorpayPaymentId },
    output: {
      alreadyPaid: Boolean(result.already_paid),
      invoiceNumber: result.invoice_number,
    },
    status: "ok",
  });

  return {
    alreadyPaid: Boolean(result.already_paid),
    orderId,
    invoiceNumber: result.invoice_number,
    invoiceUrl: `/api/invoices/${orderId}`,
  };
}

async function findOrderByRazorpayOrderId(razorpayOrderId) {
  const { data, error } = await runExternal(
    () =>
      supabase
        .from("orders")
        .select("*")
        .eq("razorpay_order_id", razorpayOrderId)
        .maybeSingle(),
    { label: "supabase:find_by_rzp_order" },
  );
  if (error) {
    if (isOrdersTableMissing(error)) {
      throw new AppError(
        503,
        "ORDERS_SCHEMA_MISSING",
        "Orders table missing. Apply backend/sql/proposed/b4_orders_and_atomic_stock.sql first.",
      );
    }
    throw new AppError(502, "DB_ERROR", `Order lookup failed: ${error.message}`);
  }
  if (!data) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Matching order not found");
  }
  return mapOrderRow(data);
}

/** Verify Razorpay Checkout signature on the backend and finalize order atomically. */
export async function verifyPayment({
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
  auth,
}) {
  if (!env.razorpayKeySecret) {
    throw new AppError(
      503,
      "RAZORPAY_NOT_CONFIGURED",
      "RAZORPAY_KEY_SECRET is not configured",
    );
  }

  const order = await findOrderByRazorpayOrderId(razorpay_order_id);
  if (auth.role === "customer" && order.userId !== auth.userId) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to verify this payment",
    );
  }

  const valid = validatePaymentVerification(
    { order_id: razorpay_order_id, payment_id: razorpay_payment_id },
    razorpay_signature,
    env.razorpayKeySecret,
  );

  if (!valid) {
    await logEvent({
      actor: auth.userId || auth.role,
      role: auth.role,
      action: "payment:verify",
      source: "razorpay",
      input: { orderId: order.id, razorpay_order_id, razorpay_payment_id },
      output: { valid: false },
      status: "error",
    });
    throw new AppError(
      400,
      "INVALID_SIGNATURE",
      "Payment signature verification failed",
    );
  }

  const finalized = await finalizePaidOrder({
    orderId: order.id,
    razorpayPaymentId: razorpay_payment_id,
    actor: auth.userId || auth.role,
    role: auth.role,
    source: "verify",
  });

  return {
    status: "paid",
    orderId: finalized.orderId,
    invoiceUrl: finalized.invoiceUrl,
  };
}

/** Handle Razorpay webhook events idempotently after verifying x-razorpay-signature. */
export async function handleWebhook({ rawBody, signature }) {
  if (!env.razorpayWebhookSecret) {
    throw new AppError(
      503,
      "WEBHOOK_NOT_CONFIGURED",
      "RAZORPAY_WEBHOOK_SECRET is not configured",
    );
  }
  if (!signature || !rawBody) {
    throw new AppError(
      400,
      "INVALID_WEBHOOK_SIGNATURE",
      "Missing webhook signature or body",
    );
  }

  const valid = validateWebhookSignature(
    rawBody,
    signature,
    env.razorpayWebhookSecret,
  );
  if (!valid) {
    await logEvent({
      actor: "razorpay",
      role: "system",
      action: "payment:webhook",
      source: "webhook",
      input: { signaturePresent: true },
      output: { valid: false },
      status: "error",
    });
    throw new AppError(
      400,
      "INVALID_WEBHOOK_SIGNATURE",
      "Webhook signature verification failed",
    );
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new AppError(400, "INVALID_JSON", "Invalid webhook JSON payload");
  }

  const event = payload?.event || "unknown";
  const paymentEntity = payload?.payload?.payment?.entity || null;
  const orderEntity = payload?.payload?.order?.entity || null;
  const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || null;
  const razorpayPaymentId = paymentEntity?.id || null;

  if (
    (event === "payment.captured" || event === "order.paid") &&
    razorpayOrderId
  ) {
    const order = await findOrderByRazorpayOrderId(razorpayOrderId);
    const finalized = await finalizePaidOrder({
      orderId: order.id,
      razorpayPaymentId,
      actor: "razorpay_webhook",
      role: "system",
      source: `webhook:${event}`,
    });
    return { received: true, event, orderId: finalized.orderId };
  }

  if (event === "payment.failed" && razorpayOrderId) {
    const order = await findOrderByRazorpayOrderId(razorpayOrderId);
    if (order.paymentStatus !== "paid") {
      await runExternal(
        () =>
          supabase
            .from("orders")
            .update({ payment_status: "failed" })
            .eq("id", order.id)
            .neq("payment_status", "paid"),
        { label: "supabase:mark_payment_failed" },
      );
    }
    await logEvent({
      actor: "razorpay_webhook",
      role: "system",
      action: "payment:failed",
      source: "webhook",
      input: { orderId: order.id, razorpayOrderId },
      output: { reason: paymentEntity?.error_description || "payment_failed" },
      status: "error",
    });
    return { received: true, event, orderId: order.id };
  }

  await logEvent({
    actor: "razorpay_webhook",
    role: "system",
    action: "payment:webhook_ignored",
    source: "webhook",
    input: { event },
    output: { ignored: true },
    status: "ok",
  });

  return { received: true, event };
}
