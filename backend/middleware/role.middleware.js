import { z } from "zod";
import supabase from "../db/db.js";
import { env } from "../config/env.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "./error.middleware.js";

let hasExtendedUserColumns = null; // null = probe, true/false cached per runtime

function isMissingUserColumnError(error) {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /column .* (role|email|auth_user_id) does not exist/i.test(error.message || "")
  );
}

function extractBearerToken(req) {
  const raw = req?.headers?.authorization;
  if (typeof raw !== "string") return null;
  const match = raw.match(/^\s*Bearer\s+(.+)\s*$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token || null;
}

function deriveProfileNames(authUser) {
  const meta = authUser?.user_metadata || {};
  const emailName = authUser?.email ? String(authUser.email).split("@")[0] : "Customer";
  const ownerName =
    String(meta.owner_name || meta.full_name || meta.name || emailName).trim() ||
    "Customer";
  const businessName =
    String(meta.business_name || ownerName).trim() || "Customer Store";
  return { ownerName, businessName };
}

/** Verify a Supabase Auth JWT via Supabase Auth server with timeout protection. */
export async function verifySupabaseJwt(token) {
  let timer;
  try {
    const { data, error } = await Promise.race([
      supabase.auth.getUser(token),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new AppError(
              503,
              "AUTH_TIMEOUT",
              "Authentication verification timed out. Please try again.",
            ),
          );
        }, env.dbTimeoutMs);
      }),
    ]);
    clearTimeout(timer);

    if (error || !data?.user) {
      throw new AppError(
        401,
        "UNAUTHORIZED",
        "Invalid or expired authentication token",
      );
    }
    return data.user;
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof AppError) throw err;
    throw new AppError(
      503,
      "AUTH_UNAVAILABLE",
      "Authentication service unavailable. Please try again.",
    );
  }
}

/**
 * Load the application user from public.users for a verified Supabase Auth user,
 * auto-provisioning a default 'customer' row on first login. Never elevates to admin automatically.
 */
export async function resolveOrProvisionDbUser(authUser) {
  const authUid = authUser?.id;
  if (!authUid || !z.string().uuid().safeParse(authUid).success) {
    throw new AppError(401, "UNAUTHORIZED", "Invalid authenticated user subject");
  }

  const email = authUser?.email ? String(authUser.email).trim().toLowerCase() : null;
  const { ownerName, businessName } = deriveProfileNames(authUser);

  if (hasExtendedUserColumns !== false) {
    // 1. Lookup by auth_user_id
    let { data, error } = await supabase
      .from("users")
      .select("id, business_name, owner_name, phone, role, email, auth_user_id")
      .eq("auth_user_id", authUid)
      .maybeSingle();

    if (error && isMissingUserColumnError(error)) {
      hasExtendedUserColumns = false;
    } else if (error) {
      throw new AppError(502, "DB_ERROR", `Failed to load user profile: ${error.message}`);
    } else {
      hasExtendedUserColumns = true;

      // 2. Lookup by primary id matching authUid
      if (!data) {
        const byId = await supabase
          .from("users")
          .select("id, business_name, owner_name, phone, role, email, auth_user_id")
          .eq("id", authUid)
          .maybeSingle();
        if (byId.error) {
          throw new AppError(502, "DB_ERROR", `Failed to load user profile: ${byId.error.message}`);
        }
        data = byId.data;
        if (data && !data.auth_user_id) {
          await supabase
            .from("users")
            .update({ auth_user_id: authUid, ...(email && !data.email ? { email } : {}) })
            .eq("id", data.id);
        }
      }

      // 3. Lookup by email if unlinked existing user row
      if (!data && email) {
        const byEmail = await supabase
          .from("users")
          .select("id, business_name, owner_name, phone, role, email, auth_user_id")
          .ilike("email", email)
          .maybeSingle();
        if (byEmail.error) {
          throw new AppError(502, "DB_ERROR", `Failed to load user profile: ${byEmail.error.message}`);
        }
        if (byEmail.data && !byEmail.data.auth_user_id) {
          const linked = await supabase
            .from("users")
            .update({ auth_user_id: authUid })
            .eq("id", byEmail.data.id)
            .select("id, business_name, owner_name, phone, role, email, auth_user_id")
            .single();
          if (!linked.error && linked.data) {
            data = linked.data;
          } else {
            data = byEmail.data;
          }
        }
      }

      // 4. First-time signup: create default customer profile row (id = authUid)
      if (!data) {
        const inserted = await supabase
          .from("users")
          .insert({
            id: authUid,
            auth_user_id: authUid,
            email,
            business_name: businessName,
            owner_name: ownerName,
            role: "customer",
          })
          .select("id, business_name, owner_name, phone, role, email, auth_user_id")
          .single();

        if (inserted.error) {
          throw new AppError(
            502,
            "DB_ERROR",
            `Failed to create user profile: ${inserted.error.message}`,
          );
        }
        data = inserted.data;
      }

      const role =
        data.role === "admin" || authUser.app_metadata?.role === "admin"
          ? "admin"
          : "customer";

      return {
        id: data.id,
        authUserId: authUid,
        email: data.email || email,
        name: data.owner_name || data.business_name || ownerName,
        businessName: data.business_name || businessName,
        role,
      };
    }
  }

  // Fallback before backend/sql/proposed/auth_users_and_roles.sql is applied
  let { data: baseRow, error: baseErr } = await supabase
    .from("users")
    .select("id, business_name, owner_name, phone")
    .eq("id", authUid)
    .maybeSingle();

  if (baseErr) {
    throw new AppError(502, "DB_ERROR", `Failed to load user profile: ${baseErr.message}`);
  }

  if (!baseRow) {
    const insertedBase = await supabase
      .from("users")
      .insert({
        id: authUid,
        business_name: businessName,
        owner_name: ownerName,
      })
      .select("id, business_name, owner_name, phone")
      .single();

    if (insertedBase.error) {
      throw new AppError(
        502,
        "DB_ERROR",
        `Failed to create user profile: ${insertedBase.error.message}`,
      );
    }
    baseRow = insertedBase.data;
  }

  const fallbackRole =
    authUser.app_metadata?.role === "admin" ? "admin" : "customer";

  return {
    id: baseRow.id,
    authUserId: authUid,
    email,
    name: baseRow.owner_name || baseRow.business_name || ownerName,
    businessName: baseRow.business_name || businessName,
    role: fallbackRole,
  };
}

/**
 * Create authentication & authorization middleware verifying Authorization: Bearer <JWT>
 * and attaching req.user = { id, role, ... } from database state (ignoring client-sent headers).
 */
export function createRequireAuth(
  allowedRoles = ["customer", "admin"],
  {
    verifyJwt = verifySupabaseJwt,
    resolveUser = resolveOrProvisionDbUser,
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

    let authUser;
    try {
      authUser = await verifyJwt(token);
    } catch (err) {
      const appErr =
        err instanceof AppError
          ? err
          : new AppError(401, "UNAUTHORIZED", "Invalid authentication token");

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

    let userProfile;
    try {
      userProfile = await resolveUser(authUser);
    } catch (err) {
      return next(err);
    }

    const role = userProfile.role === "admin" ? "admin" : "customer";

    req.user = {
      id: userProfile.id,
      authUserId: userProfile.authUserId || authUser.id,
      email: userProfile.email || authUser.email || null,
      name: userProfile.name || "User",
      businessName: userProfile.businessName || null,
      role,
    };
    req.auth = {
      role,
      userId: userProfile.id,
      id: userProfile.id,
    };

    if (!allowedRoles.includes(role)) {
      audit({
        actor: userProfile.id,
        role,
        action: "auth:permission_denied",
        source,
        input: { allowedRoles },
        output: { code: "FORBIDDEN", role },
        status: "error",
      }).catch(() => {});

      return next(
        new AppError(
          403,
          "FORBIDDEN",
          `Role '${role}' is not allowed to access this resource`,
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
