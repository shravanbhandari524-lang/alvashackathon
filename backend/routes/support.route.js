import { Router } from "express";
import { z } from "zod";
import { mapComplaintRow, mapReturnRow } from "../admin/adminService.js";
import { listRows } from "../admin/opsStore.js";
import { requireAuth } from "../middleware/role.middleware.js";
import {
  createComplaintTool,
  requestCancellationTool,
  requestReturnTool,
} from "../tools/support.tool.js";

const supportRouter = Router();
supportRouter.use(requireAuth(["customer", "admin"]));

const CreateComplaintSchema = z.object({
  orderId: z.string().uuid("orderId must be a valid UUID"),
  itemName: z.string().trim().min(1, "itemName is required"),
  issue: z.string().trim().min(3, "Please describe the issue"),
});

const CreateReturnSchema = z.object({
  orderId: z.string().uuid("orderId must be a valid UUID"),
  itemName: z.string().trim().min(1, "itemName is required"),
  reason: z.string().trim().min(3, "Please provide a clear reason"),
  quantity: z.number().positive().optional(),
  hoursSinceDelivery: z.number().min(0).optional().default(48),
  isOpened: z.boolean().optional().default(true),
});

const CreateCancellationSchema = z.object({
  orderId: z.string().uuid("orderId must be a valid UUID"),
  reason: z.string().trim().min(3, "Please provide a clear reason"),
});

supportRouter.get("/complaints", async (req, res, next) => {
  try {
    const rows = await listRows("complaints", {
      eq: { user_id: req.auth.userId },
      limit: 100,
    });
    const active = rows.filter((r) => !r.archived_at);
    return res.json(active.map((r) => mapComplaintRow(r)));
  } catch (err) {
    return next(err);
  }
});

supportRouter.post("/complaints", async (req, res, next) => {
  try {
    const body = CreateComplaintSchema.parse(req.body || {});
    const created = await createComplaintTool.invokeOrThrow(body, req.auth);
    return res.status(201).json(created);
  } catch (err) {
    return next(err);
  }
});

supportRouter.get("/returns", async (req, res, next) => {
  try {
    const rows = await listRows("returns", {
      eq: { user_id: req.auth.userId },
      limit: 100,
    });
    const active = rows.filter((r) => !r.archived_at);
    return res.json(active.map(mapReturnRow));
  } catch (err) {
    return next(err);
  }
});

supportRouter.post("/returns", async (req, res, next) => {
  try {
    const body = CreateReturnSchema.parse(req.body || {});
    const created = await requestReturnTool.invokeOrThrow(body, req.auth);
    return res.status(201).json(created);
  } catch (err) {
    return next(err);
  }
});

supportRouter.post("/cancellations", async (req, res, next) => {
  try {
    const body = CreateCancellationSchema.parse(req.body || {});
    const result = await requestCancellationTool.invokeOrThrow(body, req.auth);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

export default supportRouter;
