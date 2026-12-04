import { z } from "zod";
import { AppError } from "./error.middleware.js";

const RoleSchema = z.enum(["customer", "admin"]);
const UuidSchema = z.string().uuid();

/**
 * Validate x-role and x-user-id headers on protected routes and attach req.auth.
 * Customer role always requires a valid UUID x-user-id for strict data isolation.
 */
export function requireAuth(allowedRoles = ["customer", "admin"]) {
  return (req, _res, next) => {
    const rawRole = req.headers["x-role"];
    const rawUserId = req.headers["x-user-id"];

    const parsedRole = RoleSchema.safeParse(rawRole);
    if (!parsedRole.success) {
      return next(
        new AppError(
          401,
          "UNAUTHORIZED",
          "Missing or invalid x-role header (expected 'customer' or 'admin')",
        ),
      );
    }

    const role = parsedRole.data;
    if (!allowedRoles.includes(role)) {
      return next(
        new AppError(
          403,
          "FORBIDDEN",
          `Role '${role}' is not allowed to access this resource`,
        ),
      );
    }

    let userId = null;
    if (rawUserId !== undefined && rawUserId !== "") {
      const parsedId = UuidSchema.safeParse(rawUserId);
      if (!parsedId.success) {
        return next(
          new AppError(
            400,
            "INVALID_USER_ID",
            "x-user-id header must be a valid UUID",
          ),
        );
      }
      userId = parsedId.data;
    }

    if (role === "customer" && !userId) {
      return next(
        new AppError(
          401,
          "UNAUTHORIZED",
          "x-user-id header is required for customer requests",
        ),
      );
    }

    req.auth = { role, userId };
    return next();
  };
}
