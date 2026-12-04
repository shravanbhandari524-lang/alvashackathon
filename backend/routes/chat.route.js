import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/role.middleware.js";
import {
  chatRateLimiter,
  dailyChatQuota,
} from "../middleware/rateLimit.middleware.js";
import { handleChat } from "../agents/chatService.js";

const chatRouter = Router();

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
