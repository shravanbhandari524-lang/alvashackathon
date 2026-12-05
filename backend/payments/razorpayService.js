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
  expireStalePendingOrders,
  getOrderByIdScoped,
  isOrdersTableMissing,
  mapOrderRow,
  recheckOrderStock,
} from "../orders/orderService.js";
import { updateRowById } from "../admin/opsStore.js";
import { getLowStockAlerts } from "../admin/adminService.js";
import { getInvoicePdf } from "../invoices/invoiceService.js";
import { notify, notifyAdmin } from "../notifications/notify.js";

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
  await expireStalePendingOrders();
  const order = await getOrderByIdScoped(orderId, auth);

  if (order.paymentStatus === "paid") {
    throw new AppError(409, "ALREADY_PAID", "This order is already paid");
  }
  if (order.status === "expired" || order.paymentStatus === "expired") {
    throw new AppError(
      409,
      "ORDER_EXPIRED",
      "This unpaid order expired after 30 minutes. Please create a new order.",
    );
  }
  if (order.status === "cancelled" || order.status === "refunded") {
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
  overridePushClient = null,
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

  if (!result.already_paid) {
    try {
      const order = await getOrderByIdScoped(orderId, { role: "admin", userId: null });
      const shortOrder = order.id.slice(0, 6).toUpperCase();
      if (order.userId) {
        await notify(
          order.userId,
          "order_paid",
          {
            title: `Order ORD-${shortOrder} Paid`,
            body: `Payment of ₹${order.totalAmount} verified. Tax invoice ${result.invoice_number || ""} is ready to download.`,
            link: `/orders/${order.id}`,
          },
          { pushClient: overridePushClient },
        );
      }
      await notifyAdmin(
        "new_paid_order",
        {
          title: `New Paid Order ORD-${shortOrder}`,
          body: `${order.customerName || "Customer"} paid ₹${order.totalAmount}.`,
          link: `/orders/${order.id}`,
        },
        { pushClient: overridePushClient },
      );
      await getLowStockAlerts({ actor: "system" }).catch(() => {});
    } catch {
      // Notifications must never break payment finalization
    }
  }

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
  overridePushClient = null,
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
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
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
    await notifyAdmin("payment_failed", {
      title: `Payment Verification Failed (ORD-${order.id.slice(0, 6).toUpperCase()})`,
      body: `Signature check failed for ${order.customerName || "customer"} order.`,
      link: `/orders/${order.id}`,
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
    overridePushClient,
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
    await notifyAdmin("payment_failed", {
      title: `Payment Failed (ORD-${order.id.slice(0, 6).toUpperCase()})`,
      body: paymentEntity?.error_description || "Customer payment failed via Razorpay.",
      link: `/orders/${order.id}`,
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

function isMissingRefundColumnError(err) {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    err.code === "PGRST202" ||
    /refund_id|refund_status|refund_amount|refunded_at|restore_order_stock/i.test(
      err.message || "",
    )
  );
}

/**
 * Idempotently initiate a Razorpay test-mode refund for a paid order when an
 * owner approves a cancellation or return, optionally restoring product stock.
 */
export async function refundPaidOrder({
  orderId,
  returnId = null,
  reason = "",
  restoreStock = false,
  actor = "admin",
  overrideRazorpay = null,
}) {
  const order = await getOrderByIdScoped(orderId, { role: "admin", userId: null });

  if (
    order.refundId ||
    order.refundStatus === "processed" ||
    order.paymentStatus === "refunded"
  ) {
    return {
      alreadyRefunded: true,
      orderId: order.id,
      refundId: order.refundId || `rfnd_recorded_${order.id.slice(0, 8)}`,
      refundStatus: order.refundStatus || "processed",
      refundAmount: order.refundAmount ?? order.totalAmount,
      refundedAt: order.refundedAt,
      stockRestored: Boolean(order.stockRestored),
    };
  }

  if (order.paymentStatus !== "paid" && order.paymentStatus !== "refunded") {
    throw new AppError(
      409,
      "ORDER_NOT_PAID",
      "Only paid orders can be refunded",
    );
  }

  if (!order.razorpayPaymentId) {
    throw new AppError(
      409,
      "PAYMENT_ID_MISSING",
      "Order has no recorded Razorpay payment ID for refund",
    );
  }

  const amountPaise = Math.round(Number(order.totalAmount || 0) * 100);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new AppError(400, "INVALID_REFUND_AMOUNT", "Invalid refund amount");
  }

  const isSimulatedOrSeededPayment = /^pay_(seed|sim)_/i.test(
    String(order.razorpayPaymentId || ""),
  );

  let rzpRefund;
  if (!overrideRazorpay && isSimulatedOrSeededPayment) {
    rzpRefund = {
      id: `rfnd_sim_${order.id.replace(/-/g, "").slice(0, 12)}`,
      status: "processed",
      amount: amountPaise,
    };
  } else {
    const rzp = overrideRazorpay || getRazorpayClient();
    try {
      rzpRefund = await runExternal(
        () =>
          rzp.payments.refund(order.razorpayPaymentId, {
            amount: amountPaise,
            notes: {
              orderId: order.id,
              ...(returnId ? { returnId } : {}),
              ...(reason ? { reason: String(reason).slice(0, 200) } : {}),
            },
          }),
        { label: "razorpay:payments.refund", timeoutMs: 6000, retries: 0 },
      );
    } catch (err) {
      await logEvent({
        actor,
        role: "admin",
        action: "payment:refund",
        source: "razorpay",
        input: { orderId: order.id, returnId, amountPaise },
        output: { message: err?.error?.description || err?.message },
        status: "error",
      });
      await notifyAdmin("refund_failed", {
        title: `Refund Failed (ORD-${order.id.slice(0, 6).toUpperCase()})`,
        body: err?.error?.description || err?.message || "Payment gateway refund failed.",
        link: "/dashboard?tab=returns",
      });
      if (order.userId) {
        await notify(order.userId, "refund_status", {
          title: `Refund Update (ORD-${order.id.slice(0, 6).toUpperCase()})`,
          body: "Refund could not be completed automatically; our owner is reviewing it.",
          link: `/orders/${order.id}`,
        });
      }
      if (err instanceof AppError) throw err;
      throw new AppError(
        502,
        "RAZORPAY_REFUND_ERROR",
        `Could not process Razorpay refund: ${err?.error?.description || err?.message || "Payment gateway error"}`,
      );
    }
  }

  const refundId = rzpRefund?.id || `rfnd_${Date.now()}`;
  const refundStatus = rzpRefund?.status || "processed";
  const refundAmount = Number(
    ((rzpRefund?.amount ?? amountPaise) / 100).toFixed(2),
  );
  const refundedAt = new Date().toISOString();

  // Persist refund fields on order (fallback gracefully if migration SQL not yet applied)
  const { error: updErr } = await runExternal(
    () =>
      supabase
        .from("orders")
        .update({
          status: "refunded",
          payment_status: "refunded",
          refund_id: refundId,
          refund_status: refundStatus,
          refund_amount: refundAmount,
          refunded_at: refundedAt,
        })
        .eq("id", order.id),
    { label: "supabase:save_order_refund" },
  );

  if (updErr) {
    if (isMissingRefundColumnError(updErr)) {
      await runExternal(
        () =>
          supabase
            .from("orders")
            .update({ status: "refunded", payment_status: "refunded" })
            .eq("id", order.id),
        { label: "supabase:save_order_refund_fallback" },
      );
    } else {
      throw new AppError(502, "DB_ERROR", `Failed to save refund: ${updErr.message}`);
    }
  }

  let stockRestored = Boolean(order.stockRestored);
  if (restoreStock && !stockRestored) {
    const { error: stockErr } = await runExternal(
      () => supabase.rpc("restore_order_stock", { p_order_id: order.id }),
      { label: "supabase:restore_order_stock" },
    );
    if (!stockErr) {
      stockRestored = true;
    } else if (!isMissingRefundColumnError(stockErr)) {
      console.error("[refund] stock restore error:", stockErr.message);
    }
  }

  if (returnId) {
    try {
      await updateRowById("returns", returnId, {
        refund_id: refundId,
        refund_status: refundStatus,
        refund_amount: refundAmount,
        refunded_at: refundedAt,
      });
    } catch {
      // ignore if returns table lacks optional refund columns before SQL applied
    }
  }

  await logEvent({
    actor,
    role: "admin",
    action: "payment:refund",
    source: "razorpay",
    input: { orderId: order.id, returnId, restoreStock },
    output: { refundId, refundStatus, refundAmount, stockRestored },
    status: "ok",
  });

  await notifyAdmin("refund_completed", {
    title: `Refund Completed (ORD-${order.id.slice(0, 6).toUpperCase()})`,
    body: `₹${refundAmount} refunded (${refundId}).`,
    link: "/dashboard?tab=returns",
  });
  if (order.userId) {
    await notify(order.userId, "refund_status", {
      title: `Refund Processed (ORD-${order.id.slice(0, 6).toUpperCase()})`,
      body: `₹${refundAmount} refund (${refundStatus}) initiated for your order.`,
      link: `/orders/${order.id}`,
    });
  }

  return {
    alreadyRefunded: false,
    orderId: order.id,
    refundId,
    refundStatus,
    refundAmount,
    refundedAt,
    stockRestored,
  };
}

/**
 * Simulate completing a Razorpay test-mode payment for a pending_payment order
 * (admin demo/QA flow). Executes recheckOrderStock + finalizePaidOrder atomically.
 */
export async function simulateOrderPayment({ orderId, actor = "admin" }) {
  const order = await getOrderByIdScoped(orderId, { role: "admin", userId: null });
  if (order.paymentStatus === "paid") {
    throw new AppError(409, "ALREADY_PAID", "This order is already marked as paid");
  }
  if (order.status !== "pending_payment") {
    throw new AppError(
      409,
      "ORDER_NOT_PAYABLE",
      `Cannot simulate payment on an order with status '${order.status}'`,
    );
  }

  await recheckOrderStock(order);
  const simPaymentId = `pay_sim_${order.id.replace(/-/g, "").slice(0, 12)}`;
  const finalized = await finalizePaidOrder({
    orderId: order.id,
    razorpayPaymentId: simPaymentId,
    actor,
    role: "admin",
    source: "admin_simulate_payment",
  });

  const updated = await getOrderByIdScoped(order.id, { role: "admin", userId: null });
  return {
    order: updated,
    simulatedPaymentId: simPaymentId,
    invoiceNumber: finalized.invoiceNumber,
    invoiceUrl: finalized.invoiceUrl,
  };
}
