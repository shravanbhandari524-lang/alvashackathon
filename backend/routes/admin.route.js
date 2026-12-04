import { Router } from "express";
import { z } from "zod";
import {
  addProduct,
  decideApproval,
  getAdminAnalytics,
  getDailySummary,
  getLowStockAlerts,
  listAdminProducts,
  listApprovals,
  listComplaints,
  listCustomers,
  listReturns,
  replyComplaint,
  restockProduct,
  softDeleteProduct,
  updateAdminOrderStatus,
  updateAdminProduct,
} from "../admin/adminService.js";
import {
  computeAuditMetrics,
  listAuditEvents,
  subscribeAuditEvents,
} from "../audit/logger.js";
import { requireAuth } from "../middleware/role.middleware.js";
import { AppError } from "../middleware/error.middleware.js";

const adminRouter = Router();

// Enforce admin role on every /api/admin/* route
adminRouter.use(requireAuth(["admin"]));
adminRouter.use((req, _res, next) => {
  if (req.user?.role !== "admin") {
    return next(new AppError(403, "FORBIDDEN", "Admin role required"));
  }
  return next();
});

const UuidSchema = z.string().uuid("id must be a valid UUID");

const CreateProductSchema = z.object({
  name: z.string().trim().min(1, "name is required"),
  unit: z.string().trim().optional().default("unit"),
  unitPrice: z.number().nonnegative(),
  currentStock: z.number().nonnegative().optional().default(0),
  lowStockThreshold: z.number().nonnegative().optional().default(10),
});

const PatchProductSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    unit: z.string().trim().min(1).optional(),
    unitPrice: z.number().positive().optional(),
    lowStockThreshold: z.number().nonnegative().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one updatable field is required",
  });

const RestockSchema = z.object({
  productId: z.string().uuid("productId must be a valid UUID"),
  quantity: z.number().positive("quantity must be greater than 0"),
});

const ReplyComplaintSchema = z.object({
  message: z.string().trim().min(1, "message is required"),
});

const ApprovalDecisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().optional().default(""),
});

adminRouter.get("/products", async (req, res, next) => {
  try {
    const includeDeleted = req.query.includeDeleted === "true";
    const data = await listAdminProducts({ includeDeleted });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/products", async (req, res, next) => {
  try {
    const body = CreateProductSchema.parse(req.body);
    const created = await addProduct({
      ...body,
      actor: req.auth.userId || "admin",
    });
    return res.status(201).json(created);
  } catch (err) {
    return next(err);
  }
});

adminRouter.patch("/products/:id", async (req, res, next) => {
  try {
    const productId = UuidSchema.parse(req.params.id);
    const patch = PatchProductSchema.parse(req.body);
    const updated = await updateAdminProduct({
      productId,
      patch,
      actor: req.auth.userId || "admin",
    });
    return res.json(updated);
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete("/products/:id", async (req, res, next) => {
  try {
    const productId = UuidSchema.parse(req.params.id);
    const deleted = await softDeleteProduct({
      productId,
      confirmed: true,
      actor: req.auth.userId || "admin",
    });
    return res.json(deleted);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/restock", async (req, res, next) => {
  try {
    const { productId, quantity } = RestockSchema.parse(req.body);
    const result = await restockProduct({
      productId,
      quantity,
      confirmed: true,
      actor: req.auth.userId || "admin",
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/alerts", async (req, res, next) => {
  try {
    const alerts = await getLowStockAlerts({
      actor: req.auth.userId || "admin",
    });
    return res.json(alerts);
  } catch (err) {
    return next(err);
  }
});

const OrderStatusSchema = z.object({
  status: z.enum(["packed", "shipped", "delivered"]),
});

const parseOptionalUserId = (query) =>
  typeof query?.userId === "string" && query.userId.trim()
    ? UuidSchema.parse(query.userId.trim())
    : undefined;

adminRouter.get("/customers", async (_req, res, next) => {
  try {
    const customers = await listCustomers();
    return res.json(customers);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/analytics", async (req, res, next) => {
  try {
    const userId = parseOptionalUserId(req.query);
    const analytics = await getAdminAnalytics({ userId });
    return res.json(analytics);
  } catch (err) {
    return next(err);
  }
});

adminRouter.patch("/orders/:id/status", async (req, res, next) => {
  try {
    const orderId = UuidSchema.parse(req.params.id);
    const { status } = OrderStatusSchema.parse(req.body);
    const updated = await updateAdminOrderStatus({
      orderId,
      status,
      actor: req.auth.userId || "admin",
    });
    return res.json(updated);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/complaints", async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const userId = parseOptionalUserId(req.query);
    const rows = await listComplaints({ status, userId });
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/complaints/:id/reply", async (req, res, next) => {
  try {
    const complaintId = UuidSchema.parse(req.params.id);
    const { message } = ReplyComplaintSchema.parse(req.body);
    const updated = await replyComplaint({
      complaintId,
      message,
      actor: req.auth.userId || "admin",
    });
    return res.json(updated);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/returns", async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const userId = parseOptionalUserId(req.query);
    const rows = await listReturns({ status, userId });
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/approvals", async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const rows = await listApprovals({ status });
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/approvals/:id/decision", async (req, res, next) => {
  try {
    const approvalId = UuidSchema.parse(req.params.id);
    const { decision, note } = ApprovalDecisionSchema.parse(req.body);
    const updated = await decideApproval({
      approvalId,
      decision,
      note,
      actor: req.auth.userId || "admin",
    });
    return res.json(updated);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/summary", async (req, res, next) => {
  try {
    const date = typeof req.query.date === "string" && req.query.date.trim()
      ? req.query.date.trim()
      : undefined;
    const summary = await getDailySummary({ date });
    return res.json(summary);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/metrics", async (_req, res, next) => {
  try {
    const metrics = await computeAuditMetrics();
    return res.json(metrics);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/audit", async (req, res, next) => {
  try {
    const limit = z.coerce.number().int().min(1).max(200).default(50).parse(req.query.limit ?? 50);
    const events = await listAuditEvents(limit);
    return res.json(events);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/events/stream", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });

  res.write(`: connected ${new Date().toISOString()}\n\n`);

  const unsubscribe = subscribeAuditEvents((entry) => {
    if (!res.writableEnded) {
      res.write(`event: audit\ndata: ${JSON.stringify(entry)}\n\n`);
    }
  });

  const keepAlive = setInterval(() => {
    if (!res.writableEnded) {
      res.write(": ping\n\n");
    }
  }, 20000);

  req.on("close", () => {
    clearInterval(keepAlive);
    unsubscribe();
  });
});

export default adminRouter;
