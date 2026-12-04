#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, "..");

function loadEnvLocal() {
  const envPath = path.join(FRONTEND_DIR, ".env.local");
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

const fileEnv = loadEnvLocal();
const BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  fileEnv.NEXT_PUBLIC_API_BASE_URL ||
  "http://localhost:8080"
).replace(/\/+$/, "");

const CUSTOMER_TOKEN = process.env.AUTH_TOKEN || fileEnv.AUTH_TOKEN || "";
const ADMIN_TOKEN = process.env.ADMIN_AUTH_TOKEN || fileEnv.ADMIN_AUTH_TOKEN || "";

const results = [];

async function check(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, ms: Date.now() - started, detail });
    console.log(`PASS: ${name} (${Date.now() - started}ms) -> ${detail}`);
  } catch (err) {
    results.push({ name, ok: false, ms: Date.now() - started, detail: err.message });
    console.log(`FAIL: ${name} (${Date.now() - started}ms) -> ${err.message}`);
  }
}

async function fetchJson(route, { method = "GET", role, body } = {}) {
  const headers = {};
  const token = role === "admin" ? ADMIN_TOKEN : CUSTOMER_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE_URL}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, json };
}

await check("GET /api/health", async () => {
  const r = await fetchJson("/api/health");
  if (!r.ok || r.json?.status !== "ok") {
    throw new Error(`HTTP ${r.status} ${JSON.stringify(r.json)}`);
  }
  return `supabase=${r.json.supabase}`;
});

await check("Customer read (GET /api/orders)", async () => {
  const r = await fetchJson("/api/orders", { role: "customer" });
  if (!r.ok || !Array.isArray(r.json)) {
    throw new Error(`HTTP ${r.status} ${JSON.stringify(r.json)}`);
  }
  return `orders=${r.json.length}`;
});

await check("Admin read (GET /api/orders as admin)", async () => {
  const r = await fetchJson("/api/orders", { role: "admin" });
  if (!r.ok || !Array.isArray(r.json)) {
    throw new Error(`HTTP ${r.status} ${JSON.stringify(r.json)}`);
  }
  return `orders=${r.json.length}`;
});

await check("Chat message (POST /api/chat)", async () => {
  const r = await fetchJson("/api/chat", {
    method: "POST",
    role: "customer",
    body: { sessionId: null, message: "Tata Salt ka rate aur stock batao" },
  });
  if (!r.ok || typeof r.json?.reply !== "string") {
    throw new Error(`HTTP ${r.status} ${r.json?.error?.code || ""} ${r.json?.error?.message || ""}`);
  }
  return `sessionId=${r.json.sessionId || "none"}`;
});

const failed = results.filter((r) => !r.ok).length;
console.log(`\nSmoke summary: ${results.length - failed}/${results.length} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
