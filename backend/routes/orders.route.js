import { Router } from "express";
import { z } from "zod";
import { AppError } from "../middleware/error.middleware.js";
import { requireAuth } from "../middleware/role.middleware.js";
import { createOrderTool, getOrderTool, listOrdersTool } from "../tools/orders.tool.js";

const ordersRouter = Router();

const CreateManualOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid("productId must be a valid UUID"),
        quantity: z.number().positive("quantity must be greater than 0"),
      }),
    )
    .min(1, "Select at least one item"),
  confirmed: z.boolean().optional().default(false),
});

ordersRouter.get(
  "/",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const userId =
        req.auth?.role === "admin" && typeof req.query.userId === "string" && req.query.userId.trim()
          ? z.string().uuid("userId must be a valid UUID").parse(req.query.userId.trim())
          : undefined;
      const from = typeof req.query.from === "string" ? req.query.from.trim() : undefined;
      const to = typeof req.query.to === "string" ? req.query.to.trim() : undefined;
      const orders = await listOrdersTool.invokeOrThrow(
        {
          ...(userId ? { userId } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        },
        req.auth,
      );
      return res.json(orders);
    } catch (err) {
      return next(err);
    }
  },
);

ordersRouter.post(
  "/",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const { items, confirmed } = CreateManualOrderSchema.parse(req.body || {});
      if (confirmed !== true) {
        throw new AppError(
          400,
          "CONFIRMATION_REQUIRED",
          "Please confirm your order summary before placing the order (confirmed: true)",
        );
      }
      const order = await createOrderTool.invokeOrThrow({ items }, req.auth);
      return res.status(201).json(order);
    } catch (err) {
      return next(err);
    }
  },
);

ordersRouter.get(
  "/:id",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const order = await getOrderTool.invokeOrThrow(
        { orderId: req.params.id },
        req.auth,
      );
      return res.json(order);
    } catch (err) {
      return next(err);
    }
  },
);

export default ordersRouter;
