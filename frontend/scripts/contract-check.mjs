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

const CUSTOMER_USER_ID =
  process.env.CONTRACT_CUSTOMER_ID || "ef07e1bb-168b-4087-a30b-d95df621c62d";
const ADMIN_USER_ID =
  process.env.CONTRACT_ADMIN_ID || "ef07e1bb-168b-4087-a30b-d95df621c62d";

async function callEndpoint(method, routePath, { role, userId, body } = {}) {
  const headers = {};
  if (role) headers["x-role"] = role;
  if (userId) headers["x-user-id"] = userId;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${BASE_URL}${routePath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const contentType = res.headers.get("content-type") || "";
    let payload = null;
    if (contentType.includes("application/json")) {
      payload = await res.json().catch(() => null);
    } else if (contentType.includes("application/pdf")) {
      const buf = Buffer.from(await res.arrayBuffer());
      payload = {
        contentType,
        bytes: buf.length,
        contentDisposition: res.headers.get("content-disposition"),
        accessControlExposeHeaders: res.headers.get("access-control-expose-headers"),
      };
    } else {
      payload = await res.text().catch(() => "");
    }
    return {
      status: res.status,
      ok: res.ok,
      contentType,
      headers: Object.fromEntries(res.headers.entries()),
      payload,
    };
  } catch (err) {
    return {
      status: 0,
      ok: false,
      error: err.message,
      payload: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

const mismatches = [];
function addMismatch(endpoint, role, fieldExpected, fieldReceived, unit = "-") {
  mismatches.push({ endpoint, role, fieldExpected, fieldReceived, unit });
}

const todayIST = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());

// 1. Health
const health = await callEndpoint("GET", "/api/health");
console.log(`GET /api/health -> HTTP ${health.status}`, health.payload);

// 2. Customer + Admin GET /api/products?q=
for (const role of ["customer", "admin"]) {
  const userId = role === "admin" ? ADMIN_USER_ID : CUSTOMER_USER_ID;
  const prodRes = await callEndpoint("GET", "/api/products?q=Rice", { role, userId });
  console.log(`GET /api/products?q=Rice (${role}) -> HTTP ${prodRes.status}, count=${Array.isArray(prodRes.payload) ? prodRes.payload.length : "N/A"}`);
  if (prodRes.ok && Array.isArray(prodRes.payload) && prodRes.payload.length > 0) {
    const p = prodRes.payload[0];
    for (const f of ["id", "name", "unitPrice", "stock", "inStock"]) {
      if (!(f in p)) addMismatch("GET /api/products", role, f, "missing", f === "unitPrice" ? "rupees" : "-");
    }
  } else if (!prodRes.ok) {
    addMismatch("GET /api/products", role, "200 array", `HTTP ${prodRes.status}`);
  }
}

// 3. Orders list & detail
let sampleOrderId = null;
for (const role of ["customer", "admin"]) {
  const userId = role === "admin" ? ADMIN_USER_ID : CUSTOMER_USER_ID;
  const ordRes = await callEndpoint("GET", "/api/orders", { role, userId });
  console.log(`GET /api/orders (${role}) -> HTTP ${ordRes.status}, count=${Array.isArray(ordRes.payload) ? ordRes.payload.length : "N/A"}`);
  if (ordRes.ok && Array.isArray(ordRes.payload) && ordRes.payload.length > 0) {
    const o = ordRes.payload[0];
    if (!sampleOrderId) sampleOrderId = o.id;
    if (Array.isArray(o.items) && o.items.length > 0) {
      const it = o.items[0];
      if (!("name" in it) && "productName" in it) {
        addMismatch("GET /api/orders", role, "items[].name", "items[].productName", "-");
      }
    }
  } else if (!ordRes.ok) {
    addMismatch("GET /api/orders", role, "200 array", `HTTP ${ordRes.status}`);
  }
}

if (sampleOrderId) {
  for (const role of ["customer", "admin"]) {
    const userId = role === "admin" ? ADMIN_USER_ID : CUSTOMER_USER_ID;
    const detRes = await callEndpoint("GET", `/api/orders/${sampleOrderId}`, { role, userId });
    console.log(`GET /api/orders/:id (${role}) -> HTTP ${detRes.status}`);
    if (detRes.ok && detRes.payload && typeof detRes.payload === "object") {
      const o = detRes.payload;
      if (!("invoiceUrl" in o)) {
        addMismatch("GET /api/orders/:id", role, "invoiceUrl (nullable)", "missing (has invoiceNumber)", "-");
      }
      if (Array.isArray(o.items) && o.items.length > 0) {
        const it = o.items[0];
        if (!("name" in it) && "productName" in it) {
          addMismatch("GET /api/orders/:id", role, "items[].name", "items[].productName", "-");
        }
      }
    }
  }

  // 4. Payments create & verify (non-mutating invalid signature check on verify) + invoice
  for (const role of ["customer", "admin"]) {
    const userId = role === "admin" ? ADMIN_USER_ID : CUSTOMER_USER_ID;
    const payCreate = await callEndpoint("POST", "/api/payments/create", {
      role,
      userId,
      body: { orderId: sampleOrderId },
    });
    console.log(`POST /api/payments/create (${role}) -> HTTP ${payCreate.status}`);
    if (payCreate.ok) {
      const p = payCreate.payload || {};
      for (const f of ["razorpayOrderId", "amount", "currency", "keyId"]) {
        if (!(f in p)) addMismatch("POST /api/payments/create", role, f, "missing", f === "amount" ? "paise" : "-");
      }
    } else {
      addMismatch(
        "POST /api/payments/create",
        role,
        "200 {razorpayOrderId,amount,currency,keyId}",
        `HTTP ${payCreate.status} (${payCreate.payload?.error?.code || "ERR"})`,
        "paise"
      );
    }

    const payVerify = await callEndpoint("POST", "/api/payments/verify", {
      role,
      userId,
      body: {
        razorpay_order_id: "order_contract_check",
        razorpay_payment_id: "pay_contract_check",
        razorpay_signature: "invalid_sig",
      },
    });
    console.log(`POST /api/payments/verify (${role}) -> HTTP ${payVerify.status} (${payVerify.payload?.error?.code || ""})`);

    const inv = await callEndpoint("GET", `/api/invoices/${sampleOrderId}`, { role, userId });
    console.log(`GET /api/invoices/:orderId (${role}) -> HTTP ${inv.status} (${inv.payload?.error?.code || inv.contentType})`);
    if (inv.ok && !inv.headers?.["access-control-expose-headers"]?.toLowerCase().includes("content-disposition")) {
      addMismatch(
        "GET /api/invoices/:orderId",
        role,
        "Access-Control-Expose-Headers: Content-Disposition",
        "not exposed in CORS headers",
        "-"
      );
    }
  }
}

// 5. Chat (both roles) and all Admin routes
const unmountedChecks = [
  ["POST", "/api/chat", { sessionId: null, message: "hello" }],
  ["GET", "/api/admin/products"],
  ["POST", "/api/admin/products", { name: "__contract_probe__", unitPrice: 10, stock: 1 }],
  ["PATCH", "/api/admin/products/00000000-0000-0000-0000-000000000000", { unitPrice: 10 }],
  ["DELETE", "/api/admin/products/00000000-0000-0000-0000-000000000000"],
  ["POST", "/api/admin/restock", { productId: "00000000-0000-0000-0000-000000000000", quantity: 1 }],
  ["GET", "/api/admin/alerts"],
  ["GET", "/api/admin/complaints"],
  ["POST", "/api/admin/complaints/00000000-0000-0000-0000-000000000000/reply", { message: "probe" }],
  ["GET", "/api/admin/returns"],
  ["GET", "/api/admin/approvals"],
  ["POST", "/api/admin/approvals/00000000-0000-0000-0000-000000000000/decision", { decision: "approve", note: "" }],
  ["GET", `/api/admin/summary?date=${todayIST}`],
  ["GET", "/api/admin/metrics"],
  ["GET", "/api/admin/audit?limit=10"],
  ["GET", "/api/admin/events/stream"],
];

for (const [method, routePath, body] of unmountedChecks) {
  const rolesToCheck = routePath === "/api/chat" ? ["customer", "admin"] : ["customer", "admin"];
  for (const role of rolesToCheck) {
    const userId = role === "admin" ? ADMIN_USER_ID : CUSTOMER_USER_ID;
    const r = await callEndpoint(method, routePath, { role, userId, body });
    console.log(`${method} ${routePath} (${role}) -> HTTP ${r.status}`);
    if (r.status === 404 && r.payload?.error?.code === "NOT_FOUND") {
      addMismatch(`${method} ${routePath}`, role, "Implemented route per section 7", "404 Route not found", "-");
    }
  }
}

console.log("\n=== MISMATCH TABLE ===");
if (mismatches.length === 0) {
  console.log("No mismatches found.");
} else {
  console.log("| Endpoint | Role | Field Expected | Field Received | Unit |");
  console.log("|---|---|---|---|---|");
  for (const m of mismatches) {
    console.log(`| \`${m.endpoint}\` | ${m.role} | ${m.fieldExpected} | ${m.fieldReceived} | ${m.unit} |`);
  }
}
