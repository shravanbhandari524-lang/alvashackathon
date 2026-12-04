import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createUserRecord, signAccessToken } from "../auth/authService.js";
import supabase from "../db/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_FALLBACK_FILE = path.resolve(__dirname, "../logs/auth_fallback.json");

/**
 * Provision an ephemeral application test user in public.users and return a
 * real signed HS256 Bearer JWT header + cleanup helper.
 */
export async function createTestAuthSession({
  role = "customer",
  name = "Test User",
  emailPrefix = "test-user",
} = {}) {
  const suffix = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const email = `${emailPrefix}-${suffix}@example.test`;

  const user = await createUserRecord({
    ownerName: name,
    businessName: name,
    email,
    role,
  });

  const token = signAccessToken(user);

  return {
    id: user.id,
    userId: user.id,
    email: user.email,
    role: user.role,
    token,
    headers: { Authorization: `Bearer ${token}` },
    async cleanup() {
      for (const tbl of ["returns", "complaints", "transactions", "orders", "products"]) {
        try {
          await supabase.from(tbl).delete().eq("user_id", user.id);
        } catch {}
      }
      try {
        await supabase.from("users").delete().eq("id", user.id);
      } catch {}
      try {
        const raw = await fs.readFile(AUTH_FALLBACK_FILE, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed?.users?.[user.id]) {
          delete parsed.users[user.id];
          await fs.writeFile(AUTH_FALLBACK_FILE, JSON.stringify(parsed, null, 2), "utf8");
        }
      } catch {}
    },
  };
}
