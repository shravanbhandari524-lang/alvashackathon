import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/role.middleware.js";
import { getOrderTool, listOrdersTool } from "../tools/orders.tool.js";

const ordersRouter = Router();

ordersRouter.get(
  "/",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const userId =
        req.auth?.role === "admin" && typeof req.query.userId === "string" && req.query.userId.trim()
          ? z.string().uuid("userId must be a valid UUID").parse(req.query.userId.trim())
          : undefined;
      const orders = await listOrdersTool.invokeOrThrow(
        userId ? { userId } : {},
        req.auth,
      );
      return res.json(orders);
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
