import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
import { logEvent } from "../audit/logger.js";
import { AppError } from "../middleware/error.middleware.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_FALLBACK_FILE = path.resolve(__dirname, "../logs/auth_fallback.json");
const PRIMARY_OWNER_ID = "ef07e1bb-168b-4087-a30b-d95df621c62d";

let hasExtendedUserColumns = null; // null = probe, true/false cached per runtime

function isMissingAuthColumnError(error) {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /column .* (role|email|password_hash|google_id|updated_at) does not exist/i.test(
      error.message || "",
    )
  );
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buf.toString("base64url");
}

function base64UrlDecode(str) {
  return Buffer.from(String(str || ""), "base64url").toString("utf8");
}

/** Hash a plaintext password with random 16-byte salt using scrypt. */
export function hashPassword(password) {
  const plain = String(password || "");
  if (plain.length < 6) {
    throw new AppError(400, "VALIDATION_ERROR", "Password must be at least 6 characters");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/** Constant-time verification of plaintext password against stored scrypt hash. */
export function verifyPassword(password, storedHash) {
  if (!password || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** Sign an HS256 JWT using env.authJwtSecret. */
export function signJwt(payload, { expiresInSec = 7 * 24 * 3600 } = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      iat: nowSec,
      exp: nowSec + expiresInSec,
    }),
  );
  const sig = crypto
    .createHmac("sha256", env.authJwtSecret)
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${sig}`;
}

/** Verify an HS256 JWT signature and expiration. */
export function verifyJwt(token) {
  const parts = String(token || "").trim().split(".");
  if (parts.length !== 3) {
    throw new AppError(401, "UNAUTHORIZED", "Invalid authentication token format");
  }
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", env.authJwtSecret)
    .update(`${header}.${body}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new AppError(401, "UNAUTHORIZED", "Invalid authentication token signature");
  }

  let parsedHeader;
  let claims;
  try {
    parsedHeader = JSON.parse(base64UrlDecode(header));
    claims = JSON.parse(base64UrlDecode(body));
  } catch {
    throw new AppError(401, "UNAUTHORIZED", "Malformed authentication token");
  }

  if (parsedHeader?.alg !== "HS256") {
    throw new AppError(401, "UNAUTHORIZED", "Unsupported token algorithm");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof claims?.exp !== "number" || claims.exp <= nowSec) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication token expired");
  }

  return claims;
}

export function signAccessToken(user) {
  return signJwt({
    sub: user.id,
    role: user.role === "admin" ? "admin" : "customer",
    email: user.email || null,
  });
}

async function readFallbackCreds() {
  try {
    const raw = await fs.readFile(AUTH_FALLBACK_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return { users: parsed?.users || {} };
  } catch {
    return { users: {} };
  }
}

async function writeFallbackCreds(state) {
  await fs.mkdir(path.dirname(AUTH_FALLBACK_FILE), { recursive: true });
  await fs.writeFile(AUTH_FALLBACK_FILE, JSON.stringify(state, null, 2), "utf8");
}

function mapFullUser(row, fallbackMeta = null) {
  const roleVal = row.role ?? fallbackMeta?.role ?? "customer";
  const passwordHash = row.password_hash ?? fallbackMeta?.passwordHash ?? null;
  const googleId = row.google_id ?? fallbackMeta?.googleId ?? null;
  const email = row.email ?? fallbackMeta?.email ?? null;
  return {
    id: row.id,
    email,
    name: row.owner_name || row.business_name || email || "User",
    businessName: row.business_name || row.owner_name || null,
    role: roleVal === "admin" ? "admin" : "customer",
    hasPassword: Boolean(passwordHash),
    googleLinked: Boolean(googleId),
    _passwordHash: passwordHash,
    _googleId: googleId,
  };
}

export function sanitizePublicUser(user) {
  return {
    id: user.id,
    email: user.email || null,
    name: user.name,
    businessName: user.businessName || null,
    role: user.role === "admin" ? "admin" : "customer",
    hasPassword: Boolean(user.hasPassword),
    googleLinked: Boolean(user.googleLinked),
  };
}

async function probeExtendedColumns() {
  if (hasExtendedUserColumns !== null) return hasExtendedUserColumns;
  const { error } = await supabase
    .from("users")
    .select("id, role, email, password_hash, google_id")
    .limit(1);
  if (error && isMissingAuthColumnError(error)) {
    hasExtendedUserColumns = false;
  } else if (!error) {
    hasExtendedUserColumns = true;
  } else {
    throw new AppError(502, "DB_ERROR", `Failed to query users: ${error.message}`);
  }
  return hasExtendedUserColumns;
}

export async function findUserById(userId) {
  const extended = await probeExtendedColumns();
  if (extended) {
    const { data, error } = await supabase
      .from("users")
      .select("id, business_name, owner_name, phone, role, email, password_hash, google_id")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw new AppError(502, "DB_ERROR", error.message);
    return data ? mapFullUser(data) : null;
  }

  const { data, error } = await supabase
    .from("users")
    .select("id, business_name, owner_name, phone")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new AppError(502, "DB_ERROR", error.message);
  if (!data) return null;
  const fb = await readFallbackCreds();
  return mapFullUser(data, fb.users[data.id] || null);
}

async function findUserByEmail(email) {
  const normEmail = String(email || "").trim().toLowerCase();
  if (!normEmail) return null;
  const extended = await probeExtendedColumns();

  if (extended) {
    const { data, error } = await supabase
      .from("users")
      .select("id, business_name, owner_name, phone, role, email, password_hash, google_id")
      .ilike("email", normEmail)
      .maybeSingle();
    if (error) throw new AppError(502, "DB_ERROR", error.message);
    return data ? mapFullUser(data) : null;
  }

  const fb = await readFallbackCreds();
  const entry = Object.values(fb.users).find(
    (u) => String(u.email || "").toLowerCase() === normEmail,
  );
  if (!entry) return null;
  const { data } = await supabase
    .from("users")
    .select("id, business_name, owner_name, phone")
    .eq("id", entry.userId)
    .maybeSingle();
  return data ? mapFullUser(data, entry) : null;
}

async function findUserByGoogleId(googleId) {
  const gid = String(googleId || "").trim();
  if (!gid) return null;
  const extended = await probeExtendedColumns();

  if (extended) {
    const { data, error } = await supabase
      .from("users")
      .select("id, business_name, owner_name, phone, role, email, password_hash, google_id")
      .eq("google_id", gid)
      .maybeSingle();
    if (error) throw new AppError(502, "DB_ERROR", error.message);
    return data ? mapFullUser(data) : null;
  }

  const fb = await readFallbackCreds();
  const entry = Object.values(fb.users).find((u) => u.googleId === gid);
  if (!entry) return null;
  const { data } = await supabase
    .from("users")
    .select("id, business_name, owner_name, phone")
    .eq("id", entry.userId)
    .maybeSingle();
  return data ? mapFullUser(data, entry) : null;
}

async function createUserRecord({
  id = null,
  ownerName,
  businessName,
  email,
  role = "customer",
  passwordHash = null,
  googleId = null,
}) {
  const normEmail = email ? String(email).trim().toLowerCase() : null;
  const safeRole = role === "admin" ? "admin" : "customer";
  const extended = await probeExtendedColumns();

  if (extended) {
    const { data, error } = await supabase
      .from("users")
      .insert({
        ...(id ? { id } : {}),
        business_name: businessName || ownerName || "Customer Store",
        owner_name: ownerName || businessName || "Customer",
        role: safeRole,
        email: normEmail,
        password_hash: passwordHash,
        google_id: googleId,
      })
      .select("id, business_name, owner_name, phone, role, email, password_hash, google_id")
      .single();
    if (error) throw new AppError(502, "DB_ERROR", error.message);
    return mapFullUser(data);
  }

  const { data, error } = await supabase
    .from("users")
    .insert({
      ...(id ? { id } : {}),
      business_name: businessName || ownerName || "Customer Store",
      owner_name: ownerName || businessName || "Customer",
    })
    .select("id, business_name, owner_name, phone")
    .single();
  if (error) throw new AppError(502, "DB_ERROR", error.message);

  const fb = await readFallbackCreds();
  const meta = {
    userId: data.id,
    email: normEmail,
    role: safeRole,
    passwordHash,
    googleId,
  };
  fb.users[data.id] = meta;
  await writeFallbackCreds(fb);
  return mapFullUser(data, meta);
}

async function updateUserFields(userId, patch) {
  const extended = await probeExtendedColumns();
  if (extended) {
    const dbPatch = {};
    if ("role" in patch) dbPatch.role = patch.role;
    if ("email" in patch) dbPatch.email = patch.email;
    if ("passwordHash" in patch) dbPatch.password_hash = patch.passwordHash;
    if ("googleId" in patch) dbPatch.google_id = patch.googleId;
    if ("ownerName" in patch) dbPatch.owner_name = patch.ownerName;
    if ("businessName" in patch) dbPatch.business_name = patch.businessName;
    dbPatch.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from("users")
      .update(dbPatch)
      .eq("id", userId)
      .select("id, business_name, owner_name, phone, role, email, password_hash, google_id")
      .single();
    if (error) throw new AppError(502, "DB_ERROR", error.message);
    return mapFullUser(data);
  }

  const fb = await readFallbackCreds();
  const existingMeta = fb.users[userId] || { userId, role: "customer" };
  fb.users[userId] = {
    ...existingMeta,
    ...(patch.role !== undefined ? { role: patch.role } : {}),
    ...(patch.email !== undefined ? { email: patch.email } : {}),
    ...(patch.passwordHash !== undefined ? { passwordHash: patch.passwordHash } : {}),
    ...(patch.googleId !== undefined ? { googleId: patch.googleId } : {}),
  };
  await writeFallbackCreds(fb);
  return findUserById(userId);
}

/**
 * Ensure the seeded store owner account (Asha Traders) has role='admin', email,
 * and an initial default password from ADMIN_DEFAULT_PASSWORD if no password is set yet.
 * Never overwrites an owner-updated password.
 */
export async function ensureDefaultAdmin() {
  if (!env.adminDefaultPassword) return null;

  const owner = await findUserById(PRIMARY_OWNER_ID);
  if (!owner) return null;

  const needsAdminRole = owner.role !== "admin";
  const needsEmail = !owner.email;
  const needsPassword = !owner.hasPassword;

  if (!needsAdminRole && !needsEmail && !needsPassword) {
    return owner;
  }

  return updateUserFields(owner.id, {
    ...(needsAdminRole ? { role: "admin" } : {}),
    ...(needsEmail ? { email: env.adminDefaultEmail } : {}),
    ...(needsPassword ? { passwordHash: hashPassword(env.adminDefaultPassword) } : {}),
  });
}

/** Sign up a new customer account (role is always 'customer'). */
export async function signupWithPassword({ ownerName, businessName, email, password }) {
  const normEmail = String(email || "").trim().toLowerCase();
  const existing = await findUserByEmail(normEmail);
  if (existing) {
    throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists");
  }

  const passwordHash = hashPassword(password);
  const created = await createUserRecord({
    ownerName,
    businessName: businessName || ownerName,
    email: normEmail,
    role: "customer",
    passwordHash,
  });

  await logEvent({
    actor: created.id,
    role: created.role,
    action: "auth:signup",
    source: "authService",
    input: { email: normEmail },
    output: { userId: created.id, role: created.role },
    status: "ok",
  });

  return {
    token: signAccessToken(created),
    user: sanitizePublicUser(created),
  };
}

/** Authenticate customer or admin via email + password and issue signed JWT. */
export async function loginWithPassword({ email, password }) {
  const normEmail = String(email || "").trim().toLowerCase();
  if (normEmail === env.adminDefaultEmail) {
    await ensureDefaultAdmin().catch(() => {});
  }

  const user = await findUserByEmail(normEmail);
  if (!user || !user._passwordHash || !verifyPassword(password, user._passwordHash)) {
    await logEvent({
      actor: user?.id || "anonymous",
      role: user?.role || "unknown",
      action: "auth:login_failed",
      source: "authService",
      input: { email: normEmail, reason: "invalid_credentials" },
      output: { code: "INVALID_CREDENTIALS" },
      status: "error",
    });
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  await logEvent({
    actor: user.id,
    role: user.role,
    action: "auth:login_ok",
    source: "authService",
    input: { email: normEmail },
    output: { userId: user.id, role: user.role },
    status: "ok",
  });

  return {
    token: signAccessToken(user),
    user: sanitizePublicUser(user),
  };
}

/** Update password for any authenticated customer or admin user. */
export async function updateUserPassword({ userId, currentPassword = "", newPassword }) {
  const user = await findUserById(userId);
  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "User account not found");
  }

  if (user.hasPassword) {
    if (!currentPassword || !verifyPassword(currentPassword, user._passwordHash)) {
      await logEvent({
        actor: user.id,
        role: user.role,
        action: "auth:password_update_failed",
        source: "authService",
        input: { userId: user.id },
        output: { code: "INVALID_CURRENT_PASSWORD" },
        status: "error",
      });
      throw new AppError(401, "INVALID_CURRENT_PASSWORD", "Current password is incorrect");
    }
  }

  const nextHash = hashPassword(newPassword);
  await updateUserFields(user.id, { passwordHash: nextHash });

  await logEvent({
    actor: user.id,
    role: user.role,
    action: "auth:password_updated",
    source: "authService",
    input: { userId: user.id },
    output: { updated: true },
    status: "ok",
  });

  return {
    ok: true,
    hasPassword: true,
    message: "Password updated successfully.",
  };
}

function getSafeNextPath(nextPath) {
  const raw = String(nextPath || "").trim();
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return "/chat";
}

function resolveFrontendOrigin(candidate = "") {
  const clean = String(candidate || "").trim().replace(/\/+$/, "");
  if (clean) {
    if (env.corsOrigins.includes(clean)) return clean;
    if (env.nodeEnv !== "production" && /^http:\/\/(localhost|127\.0\.0\.1):3000$/.test(clean)) {
      return clean;
    }
  }
  return env.frontendUrl || env.corsOrigins[0] || "http://localhost:3000";
}

export function resolveGoogleRedirectUri(req) {
  if (env.googleRedirectUri) return env.googleRedirectUri;
  const proto = req?.headers?.["x-forwarded-proto"] || req?.protocol || "http";
  const host = req?.headers?.["x-forwarded-host"] || req?.get?.("host") || `localhost:${env.port}`;
  return `${proto}://${host}/api/auth/google/callback`;
}

/** Build the direct Google OAuth 2.0 consent screen URL with CSRF-signed state. */
export function buildGoogleAuthUrl({ req, nextPath = "/chat", frontendOrigin = "" }) {
  if (!env.googleClientId || !env.googleClientSecret) {
    throw new AppError(
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.",
    );
  }

  const redirectUri = resolveGoogleRedirectUri(req);
  const safeFrontend = resolveFrontendOrigin(frontendOrigin || req?.headers?.origin);
  const state = signJwt(
    {
      purpose: "google_oauth",
      nonce: crypto.randomBytes(12).toString("hex"),
      next: getSafeNextPath(nextPath),
      frontendOrigin: safeFrontend,
    },
    { expiresInSec: 600 },
  );

  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

/** Handle Google OAuth 2.0 callback: verify state, exchange code, upsert customer, mint JWT. */
export async function handleGoogleCallback({ code, state, oauthError = "", req }) {
  let claims = null;
  try {
    claims = verifyJwt(state);
    if (claims?.purpose !== "google_oauth") {
      throw new Error("Invalid OAuth state purpose");
    }
  } catch {
    throw new AppError(400, "OAUTH_STATE_INVALID", "Invalid or expired OAuth state");
  }

  const frontendOrigin = resolveFrontendOrigin(claims.frontendOrigin);
  const nextPath = getSafeNextPath(claims.next);

  if (oauthError) {
    return {
      redirectUrl: `${frontendOrigin}/auth/callback?error=${encodeURIComponent(oauthError)}`,
    };
  }

  if (!code) {
    return {
      redirectUrl: `${frontendOrigin}/auth/callback?error=${encodeURIComponent("Missing authorization code from Google")}`,
    };
  }

  if (!env.googleClientId || !env.googleClientSecret) {
    return {
      redirectUrl: `${frontendOrigin}/auth/callback?error=${encodeURIComponent("Google OAuth is not configured on server")}`,
    };
  }

  const redirectUri = resolveGoogleRedirectUri(req);

  // 1. Exchange authorization code for tokens
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: String(code),
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(10000),
  });
  const tokenJson = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenJson?.access_token) {
    await logEvent({
      actor: "anonymous",
      role: "unknown",
      action: "auth:google_login_failed",
      source: "google_oauth",
      input: { stage: "token_exchange" },
      output: { error: tokenJson?.error || `HTTP ${tokenRes.status}` },
      status: "error",
    });
    return {
      redirectUrl: `${frontendOrigin}/auth/callback?error=${encodeURIComponent(tokenJson?.error_description || "Google token exchange failed")}`,
    };
  }

  // 2. Fetch verified Google user profile
  const userinfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    signal: AbortSignal.timeout(10000),
  });
  const profile = await userinfoRes.json().catch(() => ({}));
  if (!userinfoRes.ok || !profile?.sub || !profile?.email || profile?.email_verified !== true) {
    return {
      redirectUrl: `${frontendOrigin}/auth/callback?error=${encodeURIComponent("Could not retrieve verified Google email")}`,
    };
  }

  const googleId = String(profile.sub);
  const email = String(profile.email).trim().toLowerCase();
  const displayName = String(profile.name || email.split("@")[0] || "Customer").trim();

  // 3. Find or provision customer user (never auto-creates admin)
  let user = await findUserByGoogleId(googleId);
  if (!user) {
    user = await findUserByEmail(email);
    if (user) {
      user = await updateUserFields(user.id, { googleId });
    } else {
      user = await createUserRecord({
        ownerName: displayName,
        businessName: displayName,
        email,
        role: "customer",
        googleId,
      });
    }
  }

  const token = signAccessToken(user);

  await logEvent({
    actor: user.id,
    role: user.role,
    action: "auth:google_login",
    source: "google_oauth",
    input: { email },
    output: { userId: user.id, role: user.role },
    status: "ok",
  });

  return {
    token,
    user: sanitizePublicUser(user),
    redirectUrl: `${frontendOrigin}/auth/callback#token=${encodeURIComponent(token)}&next=${encodeURIComponent(nextPath)}`,
  };
}

export { PRIMARY_OWNER_ID, createUserRecord, updateUserFields };
