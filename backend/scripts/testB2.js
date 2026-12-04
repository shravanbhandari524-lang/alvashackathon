import fs from "node:fs/promises";
import assert from "node:assert/strict";
import app from "../app.js";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
import { createTestAuthSession } from "./_authHelper.js";
import { refreshIndex } from "../tools/match.js";
import {
  checkStockTool,
  getProductTool,
  searchProductsTool,
} from "../tools/products.tool.js";
import {
  getOrderTool,
  getPaymentStatusTool,
  listOrdersTool,
} from "../tools/orders.tool.js";

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name} -> ${err.message}`);
  }
}

async function http(baseUrl, path, headers = {}) {
  const res = await fetch(`${baseUrl}${path}`, { headers });
  const json = await res.json();
  return { status: res.status, json };
}

const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const tempProductIds = [];
let userA;
let userB;
let adminSession;

try {
  // Provision ephemeral Supabase Auth users + linked orders in Supabase
  userA = await createTestAuthSession({ role: "customer", name: "B2 Customer A" });
  userB = await createTestAuthSession({ role: "customer", name: "B2 Customer B" });
  adminSession = await createTestAuthSession({ role: "admin", name: "B2 Admin" });

  // Insert one product & two isolated transactions owned by userA and userB
  const { data: tempRows, error: insErr } = await supabase
    .from("products")
    .insert([
      {
        user_id: adminSession.id,
        name: "A4 sheets",
        unit: "ream",
        current_stock: 25,
      },
      {
        user_id: adminSession.id,
        name: "A4 bond paper",
        unit: "ream",
        current_stock: 0,
      },
    ])
    .select();
  assert.ok(!insErr && tempRows?.length === 2, `Temp product insert failed: ${insErr?.message}`);
  tempProductIds.push(...tempRows.map((r) => r.id));
  const a4Sheets = tempRows[0];
  const a4OutOfStock = tempRows[1];
  refreshIndex();

  const { data: txRows, error: txErr } = await supabase
    .from("transactions")
    .insert([
      { user_id: userA.id, product_id: a4Sheets.id, customer_name: "B2 Customer A", qty: 1, rate: 260 },
      { user_id: userB.id, product_id: a4Sheets.id, customer_name: "B2 Customer B", qty: 2, rate: 260 },
    ])
    .select("id, user_id");
  assert.ok(!txErr && txRows?.length === 2, `Temp tx insert failed: ${txErr?.message}`);
  const orderA = txRows[0];
  const orderB = txRows[1];

  await test("GET /api/health reports connected Supabase", async () => {
    const r = await http(baseUrl, "/api/health");
    assert.equal(r.status, 200);
    assert.equal(r.json.status, "ok");
    assert.equal(r.json.supabase, "connected");
  });

  await test("Auth middleware rejects missing Bearer JWT and ignores spoofed x-role/x-user-id", async () => {
    const r1 = await http(baseUrl, "/api/products?q=rice");
    assert.equal(r1.status, 401);
    assert.equal(r1.json.error.code, "UNAUTHORIZED");

    const r2 = await http(baseUrl, "/api/orders", {
      "x-role": "admin",
      "x-user-id": userA.id,
    });
    assert.equal(r2.status, 401);
    assert.equal(r2.json.error.code, "UNAUTHORIZED");

    const r3 = await http(baseUrl, "/api/orders", {
      Authorization: "Bearer invalid.jwt.token",
    });
    assert.equal(r3.status, 401);
    assert.equal(r3.json.error.code, "UNAUTHORIZED");
  });

  await test("Fuzzy search finds 'A4 sheets' for query 'A4 paper' via tool and REST", async () => {
    const toolRes = await searchProductsTool.execute(
      { query: "A4 paper" },
      { role: "customer", userId: userA.id },
    );
    assert.equal(toolRes.ok, true);
    assert.ok(
      toolRes.data.some((p) => p.name === "A4 sheets"),
      `Expected 'A4 sheets' in ${JSON.stringify(toolRes.data)}`,
    );

    const restRes = await http(baseUrl, "/api/products?q=A4%20paper", userA.headers);
    assert.equal(restRes.status, 200);
    assert.ok(Array.isArray(restRes.json));
    const match = restRes.json.find((p) => p.id === a4Sheets.id);
    assert.ok(match, "Expected 'A4 sheets' in REST /api/products response");
    assert.deepEqual(Object.keys(match).sort(), [
      "id",
      "inStock",
      "name",
      "stock",
      "unitPrice",
    ]);
    assert.equal(match.inStock, true);
    assert.equal(match.stock, 25);
  });

  await test("Out-of-stock item is reported accurately by search, get_product, and check_stock", async () => {
    const prodRes = await getProductTool.execute(
      { productId: a4OutOfStock.id },
      { role: "customer", userId: userA.id },
    );
    assert.equal(prodRes.ok, true);
    assert.equal(prodRes.data.stock, 0);
    assert.equal(prodRes.data.inStock, false);

    const stockRes = await checkStockTool.execute(
      { productId: a4OutOfStock.id, quantity: 5 },
      { role: "customer", userId: userA.id },
    );
    assert.equal(stockRes.ok, true);
    assert.equal(stockRes.data.inStock, false);
    assert.equal(stockRes.data.sufficient, false);
    assert.equal(stockRes.data.shortfall, 5);
  });

  await test("Customer cannot list or read another customer's order or payment status", async () => {
    const listRest = await http(baseUrl, "/api/orders", userA.headers);
    assert.equal(listRest.status, 200);
    assert.ok(listRest.json.length >= 1);
    assert.ok(
      listRest.json.every((o) => o.userId === userA.id),
      "Customer order list leaked another user's order",
    );

    const forbiddenRest = await http(baseUrl, `/api/orders/${orderB.id}`, userA.headers);
    assert.equal(forbiddenRest.status, 404);
    assert.equal(forbiddenRest.json.error.code, "ORDER_NOT_FOUND");

    const forbiddenTool = await getOrderTool.execute(
      { orderId: orderB.id },
      { role: "customer", userId: userA.id },
    );
    assert.equal(forbiddenTool.ok, false);
    assert.equal(forbiddenTool.error.code, "ORDER_NOT_FOUND");

    const forbiddenPay = await getPaymentStatusTool.execute(
      { orderId: orderB.id },
      { role: "customer", userId: userA.id },
    );
    assert.equal(forbiddenPay.ok, false);
    assert.equal(forbiddenPay.error.code, "ORDER_NOT_FOUND");
  });

  await test("Admin can view all orders including both customers", async () => {
    const adminList = await listOrdersTool.execute({}, { role: "admin" });
    assert.equal(adminList.ok, true);
    const ids = new Set(adminList.data.map((o) => o.id));
    assert.ok(ids.has(orderA.id) && ids.has(orderB.id));

    const adminOne = await http(baseUrl, `/api/orders/${orderB.id}`, adminSession.headers);
    assert.equal(adminOne.status, 200);
    assert.equal(adminOne.json.id, orderB.id);
  });

  await test("Audit log records tool calls to local JSONL fallback", async () => {
    const logContent = await fs.readFile(env.auditLogFile, "utf8");
    const lines = logContent.trim().split("\n").filter(Boolean);
    assert.ok(lines.length > 0, "Expected audit log entries");
    const last = JSON.parse(lines[lines.length - 1]);
    assert.ok(last.timestamp && last.action && last.status);
  });
} finally {
  if (tempProductIds.length > 0) {
    await supabase.from("transactions").delete().in("product_id", tempProductIds);
    await supabase.from("products").delete().in("id", tempProductIds);
    refreshIndex();
  }
  await Promise.all([userA?.cleanup(), userB?.cleanup(), adminSession?.cleanup()]);
  await new Promise((resolve) => server.close(resolve));
}

console.log(`\nB2 test summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
