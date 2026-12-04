import { z } from "zod";
import { findUserById, sanitizePublicUser, verifyJwt } from "../auth/authService.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "./error.middleware.js";

function extractBearerToken(req) {
  const raw = req?.headers?.authorization;
  if (typeof raw !== "string") return null;
  const match = raw.match(/^\s*Bearer\s+(.+)\s*$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token || null;
}

export async function verifyAndLoadUser(token) {
  const claims = verifyJwt(token);
  const sub = claims?.sub;
  if (!sub || !z.string().uuid().safeParse(sub).success) {
    throw new AppError(401, "UNAUTHORIZED", "Invalid authentication subject");
  }
  const user = await findUserById(sub);
  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "User account no longer exists");
  }
  return sanitizePublicUser(user);
}

/**
 * Create authentication & authorization middleware verifying Authorization: Bearer <JWT>
 * and attaching req.user = { id, role, ... } from database state (ignoring client headers).
 */
export function createRequireAuth(
  allowedRoles = ["customer", "admin"],
  {
    verifyToken = verifyJwt,
    loadUser = findUserById,
    audit = logEvent,
  } = {},
) {
  return async (req, _res, next) => {
    const source = `${req.method || "REQ"} ${req.originalUrl || ""}`.trim();
    const token = extractBearerToken(req);

    if (!token) {
      audit({
        actor: "anonymous",
        role: "unknown",
        action: "auth:login_failed",
        source,
        input: { reason: "missing_bearer_token" },
        output: { code: "UNAUTHORIZED" },
        status: "error",
      }).catch(() => {});

      return next(
        new AppError(
          401,
          "UNAUTHORIZED",
          "Missing Authorization: Bearer <token> header",
        ),
      );
    }

    let claims;
    try {
      claims = await verifyToken(token);
      if (!claims?.sub || !z.string().uuid().safeParse(claims.sub).success) {
        throw new AppError(401, "UNAUTHORIZED", "Invalid authentication subject");
      }
    } catch (err) {
      const appErr =
        err instanceof AppError
          ? err
          : new AppError(401, "UNAUTHORIZED", "Invalid or expired authentication token");

      audit({
        actor: "anonymous",
        role: "unknown",
        action: "auth:login_failed",
        source,
        input: { reason: appErr.code },
        output: { code: appErr.code, message: appErr.message },
        status: "error",
      }).catch(() => {});

      return next(appErr);
    }

    let dbUser;
    try {
      dbUser = await loadUser(claims.sub);
    } catch (err) {
      return next(err);
    }

    if (!dbUser) {
      return next(new AppError(401, "UNAUTHORIZED", "User account not found"));
    }

    const safeUser = sanitizePublicUser(dbUser);
    req.user = safeUser;
    req.auth = {
      role: safeUser.role,
      userId: safeUser.id,
      id: safeUser.id,
    };

    if (!allowedRoles.includes(safeUser.role)) {
      audit({
        actor: safeUser.id,
        role: safeUser.role,
        action: "auth:permission_denied",
        source,
        input: { allowedRoles },
        output: { code: "FORBIDDEN", role: safeUser.role },
        status: "error",
      }).catch(() => {});

      return next(
        new AppError(
          403,
          "FORBIDDEN",
          `Role '${safeUser.role}' is not allowed to access this resource`,
        ),
      );
    }

    return next();
  };
}

/** Verify Bearer JWT, load DB role, and enforce allowedRoles. */
export function requireAuth(allowedRoles = ["customer", "admin"]) {
  return createRequireAuth(allowedRoles);
}
