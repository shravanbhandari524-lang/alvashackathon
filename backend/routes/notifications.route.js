import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/role.middleware.js";
import {
  deletePushSubscription,
  getVapidPublicKey,
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
  savePushSubscription,
  subscribeNotifications,
} from "../notifications/notify.js";

export const notificationsRouter = Router();
export const pushRouter = Router();

const UuidSchema = z.string().uuid("id must be a valid UUID");

const SubscribeSchema = z.object({
  endpoint: z.string().url("endpoint must be a valid URL"),
  keys: z.object({
    p256dh: z.string().min(1, "p256dh key is required"),
    auth: z.string().min(1, "auth key is required"),
  }),
});

const UnsubscribeSchema = z.object({
  endpoint: z.string().url("endpoint must be a valid URL"),
});

notificationsRouter.use(requireAuth(["customer", "admin"]));
pushRouter.use(requireAuth(["customer", "admin"]));

notificationsRouter.get("/", async (req, res, next) => {
  try {
    const unread = req.query.unread === "true";
    const limit = z.coerce.number().int().min(1).max(200).default(100).parse(req.query.limit ?? 100);
    const data = await listNotificationsForUser(req.auth.userId, { unread, limit });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

notificationsRouter.get("/stream", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  res.write(`: connected ${new Date().toISOString()}\n\n`);

  const unsubscribe = subscribeNotifications(({ userId, notification }) => {
    if (!res.writableEnded && userId === req.auth.userId) {
      res.write(`event: notification\ndata: ${JSON.stringify(notification)}\n\n`);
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

notificationsRouter.post("/read-all", async (req, res, next) => {
  try {
    const data = await markAllNotificationsRead(req.auth.userId);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

notificationsRouter.delete("/", async (req, res, next) => {
  try {
    const data = await markAllNotificationsRead(req.auth.userId);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

notificationsRouter.post("/:id/read", async (req, res, next) => {
  try {
    const notificationId = UuidSchema.parse(req.params.id);
    const data = await markNotificationRead(req.auth.userId, notificationId);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

notificationsRouter.delete("/:id", async (req, res, next) => {
  try {
    const notificationId = UuidSchema.parse(req.params.id);
    const data = await markNotificationRead(req.auth.userId, notificationId);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

pushRouter.get("/public-key", (_req, res) => {
  return res.json(getVapidPublicKey());
});

pushRouter.post("/subscribe", async (req, res, next) => {
  try {
    const body = SubscribeSchema.parse(req.body);
    const data = await savePushSubscription(req.auth.userId, body);
    return res.status(201).json(data);
  } catch (err) {
    return next(err);
  }
});

pushRouter.delete("/subscribe", async (req, res, next) => {
  try {
    const body = UnsubscribeSchema.parse(req.body);
    const data = await deletePushSubscription(req.auth.userId, body.endpoint);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});
