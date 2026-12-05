import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/role.middleware.js";
import {
  chatRateLimiter,
  dailyChatQuota,
} from "../middleware/rateLimit.middleware.js";
import {
  getChatSessionHistory,
  handleChat,
  listChatSessions,
} from "../agents/chatService.js";

const chatRouter = Router();

const SessionIdParamSchema = z.string().trim().min(1).max(128);

chatRouter.get(
  "/sessions",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .default(25)
        .parse(req.query.limit ?? 25);
      const sessions = await listChatSessions({ auth: req.auth, limit });
      return res.json(sessions);
    } catch (err) {
      return next(err);
    }
  },
);

chatRouter.get(
  "/sessions/:sessionId",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const sessionId = SessionIdParamSchema.parse(req.params.sessionId);
      const history = await getChatSessionHistory({
        auth: req.auth,
        sessionId,
      });
      return res.json(history);
    } catch (err) {
      return next(err);
    }
  },
);

const ChatBodySchema = z.object({
  sessionId: z.string().trim().nullish(),
  message: z
    .string()
    .trim()
    .min(1, "message is required")
    .max(
      env.maxChatMessageChars,
      `message must be ${env.maxChatMessageChars} characters or fewer`,
    ),
});

chatRouter.post(
  "/",
  requireAuth(["customer", "admin"]),
  chatRateLimiter,
  dailyChatQuota,
  async (req, res, next) => {
    try {
      const { sessionId, message } = ChatBodySchema.parse(req.body);
      const response = await handleChat({
        sessionId,
        message,
        auth: req.auth,
      });
      return res.json(response);
    } catch (err) {
      return next(err);
    }
  },
);

export default chatRouter;
