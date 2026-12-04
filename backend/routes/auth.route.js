import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import {
  buildGoogleAuthUrl,
  handleGoogleCallback,
  loginWithPassword,
  signupWithPassword,
  updateUserPassword,
} from "../auth/authService.js";
import { requireAuth } from "../middleware/role.middleware.js";
import { authRateLimiter } from "../middleware/rateLimit.middleware.js";

const authRouter = Router();

authRouter.use(authRateLimiter);

const SignupSchema = z.object({
  ownerName: z.string().trim().min(1, "Name is required").max(120),
  businessName: z.string().trim().max(160).optional(),
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
});

const LoginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(1, "Password is required").max(128),
});

const UpdatePasswordSchema = z.object({
  currentPassword: z.string().max(128).optional().default(""),
  newPassword: z
    .string()
    .min(6, "New password must be at least 6 characters")
    .max(128),
});

/** Customer registration via email + password (always role = 'customer'). */
authRouter.post("/signup", async (req, res, next) => {
  try {
    const body = SignupSchema.parse(req.body);
    const result = await signupWithPassword(body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

/** Email + password login for both customer and admin. */
authRouter.post("/login", async (req, res, next) => {
  try {
    const body = LoginSchema.parse(req.body);
    const result = await loginWithPassword(body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

/** Update password for the authenticated customer or admin. */
authRouter.post(
  "/password",
  requireAuth(["customer", "admin"]),
  async (req, res, next) => {
    try {
      const body = UpdatePasswordSchema.parse(req.body);
      const result = await updateUserPassword({
        userId: req.user.id,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  },
);

/** Check whether Direct Google OAuth is configured on the backend. */
authRouter.get("/google/status", (_req, res) => {
  return res.json({
    configured: Boolean(env.googleClientId && env.googleClientSecret),
  });
});

/** Redirect browser directly to Google OAuth 2.0 consent screen. */
authRouter.get("/google", (req, res, next) => {
  try {
    const nextPath = typeof req.query.next === "string" ? req.query.next : "/chat";
    const frontendOrigin =
      typeof req.query.origin === "string" ? req.query.origin : "";
    const url = buildGoogleAuthUrl({ req, nextPath, frontendOrigin });
    return res.redirect(302, url);
  } catch (err) {
    if (err?.code === "GOOGLE_OAUTH_NOT_CONFIGURED") {
      const target =
        (typeof req.query.origin === "string" && req.query.origin.trim()) ||
        env.frontendUrl ||
        env.corsOrigins[0] ||
        "http://localhost:3000";
      return res.redirect(
        302,
        `${target.replace(/\/+$/, "")}/login?error=${encodeURIComponent(err.message)}`,
      );
    }
    return next(err);
  }
});

/** Direct Google OAuth 2.0 callback handler. */
authRouter.get("/google/callback", async (req, res, next) => {
  try {
    const { redirectUrl } = await handleGoogleCallback({
      code: req.query.code,
      state: req.query.state,
      oauthError: typeof req.query.error === "string" ? req.query.error : "",
      req,
    });
    return res.redirect(302, redirectUrl);
  } catch (err) {
    return next(err);
  }
});

/** Return the authenticated user's DB profile and authoritative role. */
authRouter.get(
  "/me",
  requireAuth(["customer", "admin"]),
  (req, res) => {
    return res.json(req.user);
  },
);

export default authRouter;
