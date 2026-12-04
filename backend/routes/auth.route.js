import { Router } from "express";
import { requireAuth } from "../middleware/role.middleware.js";
import { authRateLimiter } from "../middleware/rateLimit.middleware.js";

const authRouter = Router();

authRouter.use(authRateLimiter);

/** Return the authenticated user's DB profile and authoritative role. */
authRouter.get(
  "/me",
  requireAuth(["customer", "admin"]),
  (req, res) => {
    return res.json({
      id: req.user.id,
      authUserId: req.user.authUserId,
      email: req.user.email,
      name: req.user.name,
      businessName: req.user.businessName,
      role: req.user.role,
    });
  },
);

export default authRouter;
