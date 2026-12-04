import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/role.middleware.js";
import { paymentRateLimiter } from "../middleware/rateLimit.middleware.js";
import {
  createRazorpayOrder,
  handleWebhook,
  verifyPayment,
} from "../payments/razorpayService.js";

const paymentsRouter = Router();

const CreatePaymentSchema = z.object({
  orderId: z.string().uuid("orderId must be a valid UUID"),
});

const VerifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

paymentsRouter.post(
  "/create",
  requireAuth(["customer", "admin"]),
  paymentRateLimiter,
  async (req, res, next) => {
    try {
      const { orderId } = CreatePaymentSchema.parse(req.body);
      const data = await createRazorpayOrder({ orderId, auth: req.auth });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  },
);

paymentsRouter.post(
  "/verify",
  requireAuth(["customer", "admin"]),
  paymentRateLimiter,
  async (req, res, next) => {
    try {
      const payload = VerifyPaymentSchema.parse(req.body);
      const data = await verifyPayment({ ...payload, auth: req.auth });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  },
);

// Razorpay calls webhook directly using HMAC signature in x-razorpay-signature
paymentsRouter.post("/webhook", async (req, res, next) => {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const rawBody = req.rawBody ?? JSON.stringify(req.body || {});
    const data = await handleWebhook({ rawBody, signature });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

export default paymentsRouter;
