import express, { Router } from "express";
import { z } from "zod";
import {
  addProduct,
  archiveComplaint,
  archiveReturn,
  bulkProducts,
  decideApproval,
  getCorbelAnalytics,
  getDailySummary,
  getLowStockAlerts,
  listAdminProducts,
  listApprovals,
  listComplaints,
  listCustomers,
  listReturns,
  replyComplaint,
  restoreProduct,
  restockProduct,
  softDeleteProduct,
  updateAdminProduct,
} from "../admin/adminService.js";
import {
  CleanupRequestSchema,
  previewCleanup,
  runCleanup,
} from "../admin/cleanupService.js";
import { getAdminAnalytics } from "../analytics/analyticsService.js";
import {
  computeAuditMetrics,
  listAuditEvents,
  subscribeAuditEvents,
} from "../audit/logger.js";
import { subscribeDbChanges } from "../db/realtime.js";
import {
  generateDailySummary,
  listDailySummaryHistory,
} from "../jobs/dailySummary.js";
import { AppError } from "../middleware/error.middleware.js";
import { requireAuth } from "../middleware/role.middleware.js";
import { subscribeNotifications } from "../notifications/notify.js";
import {
  deleteOrArchiveOrder,
  listOrdersScoped,
  simulateOrderDelivery,
  updateOrderFulfillmentStatus,
} from "../orders/orderService.js";
import { simulateOrderPayment } from "../payments/razorpayService.js";
import {
  listUploadedPolicies,
  uploadAndIngestPolicy,
} from "../rag/policyUploadService.js";

const adminRouter = Router();

// Enforce admin role on every /api/admin/* route and prevent stale browser caching
adminRouter.use(requireAuth(["admin"]));
adminRouter.use((req, res, next) => {
  if (req.user?.role !== "admin") {
    return next(new AppError(403, "FORBIDDEN", "Admin role required"));
  }
  res.setHeader("Cache-Control", "no-store");
  return next();
});

const UuidSchema = z.string().uuid("id must be a valid UUID");
const DateParamSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");

const CreateProductSchema = z.object({
  name: z.string().trim().min(1, "name is required"),
  category: z.string().trim().optional().nullable(),
  unit: z.string().trim().optional().default("unit"),
  unitPrice: z.number().nonnegative(),
  currentStock: z.number().nonnegative().optional().default(0),
  lowStockThreshold: z.number().nonnegative().optional().default(10),
  aliases: z.array(z.string().trim()).optional(),
});

const PatchProductSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    category: z.string().trim().nullable().optional(),
    unit: z.string().trim().min(1).optional(),
    unitPrice: z.number().positive().optional(),
    lowStockThreshold: z.number().nonnegative().optional(),
    aliases: z.array(z.string().trim()).optional(),
    confirmed: z.boolean().optional().default(false),
  })
  .refine(
    (d) =>
      d.name !== undefined ||
      d.category !== undefined ||
      d.unit !== undefined ||
      d.unitPrice !== undefined ||
      d.lowStockThreshold !== undefined ||
      d.aliases !== undefined,
    { message: "At least one updatable field is required" },
  );

const BulkProductsSchema = z.object({
  ids: z
    .array(z.string().uuid("Each product id must be a valid UUID"))
    .min(1, "Select at least one product")
    .max(50, "Maximum 50 products allowed per bulk action"),
  action: z.enum(["restock", "set_threshold", "soft_delete"]),
  value: z.number().optional().nullable(),
  confirmed: z.boolean().optional().default(false),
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

const GenerateSummarySchema = z.object({
  date: DateParamSchema.optional(),
});

const RunCleanupSchema = CleanupRequestSchema.extend({
  confirmed: z.boolean().optional().default(false),
});

const UpdateOrderStatusSchema = z.object({
  status: z.enum(["processing", "dispatched", "delivered"]),
  note: z.string().trim().max(240).optional().default(""),
});

function parseRangeQuery(query) {
  const from =
    typeof query.from === "string" && query.from.trim()
      ? query.from.trim()
      : undefined;
  const to =
    typeof query.to === "string" && query.to.trim()
      ? query.to.trim()
      : undefined;
  return { from, to };
}

adminRouter.get("/products", async (req, res, next) => {
  try {
    const deleted = req.query.deleted === "true";
    const includeDeleted = req.query.includeDeleted === "true";
    const data = await listAdminProducts({ deleted, includeDeleted });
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

adminRouter.post("/products/bulk", async (req, res, next) => {
  try {
    const body = BulkProductsSchema.parse(req.body);
    const result = await bulkProducts({
      ...body,
      actor: req.auth.userId || "admin",
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.patch("/products/:id", async (req, res, next) => {
  try {
    const productId = UuidSchema.parse(req.params.id);
    const { confirmed, ...patch } = PatchProductSchema.parse(req.body);
    const updated = await updateAdminProduct({
      productId,
      patch,
      confirmed,
      actor: req.auth.userId || "admin",
    });
    return res.json(updated);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/products/:id/restore", async (req, res, next) => {
  try {
    const productId = UuidSchema.parse(req.params.id);
    const restored = await restoreProduct({
      productId,
      actor: req.auth.userId || "admin",
    });
    return res.json(restored);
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

adminRouter.get("/corbel-analytics", async (req, res, next) => {
  try {
    const userId = parseOptionalUserId(req.query);
    const analytics = await getCorbelAnalytics({ userId });
    return res.json(analytics);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/complaints", async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const userId = parseOptionalUserId(req.query);
    const { from, to } = parseRangeQuery(req.query);
    const rows = await listComplaints({ status, userId, from, to });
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

adminRouter.delete("/complaints/:id", async (req, res, next) => {
  try {
    const complaintId = UuidSchema.parse(req.params.id);
    const result = await archiveComplaint({
      complaintId,
      actor: req.auth.userId || "admin",
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/returns", async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const userId = parseOptionalUserId(req.query);
    const { from, to } = parseRangeQuery(req.query);
    const rows = await listReturns({ status, userId, from, to });
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete("/returns/:id", async (req, res, next) => {
  try {
    const returnId = UuidSchema.parse(req.params.id);
    const result = await archiveReturn({
      returnId,
      actor: req.auth.userId || "admin",
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/approvals", async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const { from, to } = parseRangeQuery(req.query);
    const rows = await listApprovals({ status, from, to });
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
    const date =
      typeof req.query.date === "string" && req.query.date.trim()
        ? req.query.date.trim()
        : undefined;
    const summary = await getDailySummary({ date });
    return res.json(summary);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/summary/generate", async (req, res, next) => {
  try {
    const { date } = GenerateSummarySchema.parse(req.body || {});
    const generated = await generateDailySummary({
      date: date || null,
      actor: req.auth.userId || "admin",
    });
    return res.json(generated);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/summary/history", async (req, res, next) => {
  try {
    const { from, to } = parseRangeQuery(req.query);
    const history = await listDailySummaryHistory({ from, to });
    return res.json(history);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/analytics", async (req, res, next) => {
  try {
    const { from, to } = parseRangeQuery(req.query);
    const groupBy =
      typeof req.query.groupBy === "string" && req.query.groupBy.trim()
        ? req.query.groupBy.trim()
        : "day";
    const data = await getAdminAnalytics({ from, to, groupBy });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/cleanup/preview", async (req, res, next) => {
  try {
    const body = CleanupRequestSchema.parse(req.body || {});
    const preview = await previewCleanup(body);
    return res.json(preview);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/cleanup/run", async (req, res, next) => {
  try {
    const body = RunCleanupSchema.parse(req.body || {});
    const result = await runCleanup({
      ...body,
      actor: req.auth.userId || "admin",
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/orders", async (req, res, next) => {
  try {
    const { from, to } = parseRangeQuery(req.query);
    const userId = parseOptionalUserId(req.query);
    const statusFilter =
      typeof req.query.status === "string" && req.query.status.trim()
        ? req.query.status.trim().toLowerCase()
        : "";
    const limit = z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(100)
      .parse(req.query.limit ?? 100);
    const rows = await listOrdersScoped(
      { role: "admin", userId: null },
      limit,
      { userId, from, to },
    );
    const filtered = statusFilter
      ? rows.filter((o) => String(o.status || "").toLowerCase() === statusFilter)
      : rows;
    return res.json(filtered);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/orders/:id/status", async (req, res, next) => {
  try {
    const orderId = UuidSchema.parse(req.params.id);
    const { status, note } = UpdateOrderStatusSchema.parse(req.body || {});
    const updated = await updateOrderFulfillmentStatus({
      orderId,
      status,
      note,
      actor: req.auth.userId || "admin",
    });
    return res.json(updated);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/orders/:id/simulate-delivery", async (req, res, next) => {
  try {
    const orderId = UuidSchema.parse(req.params.id);
    const result = await simulateOrderDelivery({
      orderId,
      actor: req.auth.userId || "admin",
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post("/orders/:id/simulate-payment", async (req, res, next) => {
  try {
    const orderId = UuidSchema.parse(req.params.id);
    const result = await simulateOrderPayment({
      orderId,
      actor: req.auth.userId || "admin",
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete("/orders/:id", async (req, res, next) => {
  try {
    const orderId = UuidSchema.parse(req.params.id);
    const confirmed =
      req.body?.confirmed === true ||
      String(req.query.confirmed || "").toLowerCase() === "true";
    const result = await deleteOrArchiveOrder({
      orderId,
      confirmed,
      actor: req.auth.userId || "admin",
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get("/policies", async (_req, res, next) => {
  try {
    const result = await listUploadedPolicies();
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

adminRouter.post(
  "/policies",
  express.raw({ type: "multipart/form-data", limit: "6mb" }),
  async (req, res, next) => {
    try {
      const result = await uploadAndIngestPolicy({
        rawBody: req.body,
        contentType: req.headers["content-type"],
        actor: req.auth.userId || "admin",
      });
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  },
);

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
    const limit = z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .parse(req.query.limit ?? 50);
    const { from, to } = parseRangeQuery(req.query);
    const events = await listAuditEvents(limit, { from, to });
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
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();

  res.write(`: connected ${new Date().toISOString()}\n\n`);

  const unsubscribeAudit = subscribeAuditEvents((entry) => {
    if (!res.writableEnded) {
      res.write(`event: audit\ndata: ${JSON.stringify(entry)}\n\n`);
    }
  });

  const unsubscribeNotif = subscribeNotifications(({ userId, notification }) => {
    if (!res.writableEnded && (!req.auth?.userId || userId === req.auth.userId)) {
      res.write(`event: notification\ndata: ${JSON.stringify(notification)}\n\n`);
    }
  });

  const unsubscribeDb = subscribeDbChanges((change) => {
    if (!res.writableEnded) {
      res.write(`event: db_change\ndata: ${JSON.stringify(change)}\n\n`);
    }
  });

  const keepAlive = setInterval(() => {
    if (!res.writableEnded) {
      res.write(": ping\n\n");
    }
  }, 20000);

  req.on("close", () => {
    clearInterval(keepAlive);
    unsubscribeAudit();
    unsubscribeNotif();
    unsubscribeDb();
  });
});

export default adminRouter;
