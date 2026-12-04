import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
import { resolveOrProvisionDbUser } from "../middleware/role.middleware.js";

/**
 * Provision an ephemeral Supabase Auth test user (cleaned up by caller)
 * and return real Bearer JWT headers plus database userId.
 */
export async function createTestAuthSession({
  role = "customer",
  name = "Test User",
  emailPrefix = "test-user",
} = {}) {
  const suffix = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const email = `${emailPrefix}-${suffix}@example.test`;
  const password = `TestPass!${crypto.randomBytes(6).toString("hex")}`;

  const { data: created, error: createErr } =
    await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role },
      user_metadata: { owner_name: name, business_name: name },
    });

  if (createErr || !created?.user) {
    throw new Error(
      `Failed to create Supabase test auth user: ${createErr?.message || "unknown error"}`,
    );
  }

  const authUser = created.user;

  // Ensure matching public.users row exists (works before and after auth_users_and_roles.sql)
  const dbUser = await resolveOrProvisionDbUser(authUser);

  // If role column already exists and role === 'admin', promote in public.users for test parity
  if (role === "admin" && dbUser.role !== "admin") {
    try {
      await supabase.from("users").update({ role: "admin" }).eq("id", dbUser.id);
    } catch {
      // Ignore if role column hasn't been added yet
    }
  }

  // Sign in using an isolated client so the shared supabase client stays service-key clean
  const anonLikeClient = createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: signInData, error: signInErr } =
    await anonLikeClient.auth.signInWithPassword({ email, password });

  if (signInErr || !signInData?.session?.access_token) {
    await supabase.auth.admin.deleteUser(authUser.id).catch(() => {});
    throw new Error(
      `Failed to sign in test auth user: ${signInErr?.message || "missing token"}`,
    );
  }

  const token = signInData.session.access_token;

  return {
    id: dbUser.id,
    userId: dbUser.id,
    authUserId: authUser.id,
    email,
    role,
    token,
    headers: { Authorization: `Bearer ${token}` },
    async cleanup() {
      for (const tbl of ["returns", "complaints", "transactions", "orders", "products"]) {
        try {
          await supabase.from(tbl).delete().eq("user_id", dbUser.id);
        } catch {}
      }
      try {
        await supabase.from("users").delete().eq("id", dbUser.id);
      } catch {}
      try {
        await supabase.auth.admin.deleteUser(authUser.id);
      } catch {}
    },
  };
}
