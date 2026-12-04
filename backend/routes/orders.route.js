import { Router } from "express";
import { requireAuth } from "../middleware/role.middleware.js";
import { getOrderTool, listOrdersTool } from "../tools/orders.tool.js";

const ordersRouter = Router();

ordersRouter.get(
  "/",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const from = typeof req.query.from === "string" ? req.query.from.trim() : undefined;
      const to = typeof req.query.to === "string" ? req.query.to.trim() : undefined;
      const orders = await listOrdersTool.invokeOrThrow(
        { ...(from ? { from } : {}), ...(to ? { to } : {}) },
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
