import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/role.middleware.js";
import { handleChat } from "../agents/chatService.js";

const chatRouter = Router();

const ChatBodySchema = z.object({
  sessionId: z.string().trim().optional(),
  message: z.string().trim().min(1, "message is required"),
});

chatRouter.post(
  "/",
  requireAuth(["customer", "admin"]),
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
