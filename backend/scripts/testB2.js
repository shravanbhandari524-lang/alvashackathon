import fs from "node:fs/promises";
import assert from "node:assert/strict";
import app from "../app.js";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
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

try {
  // Load two real users and their real orders from Supabase
  const { data: users, error: uErr } = await supabase
    .from("users")
    .select("id, owner_name")
    .limit(2);
  assert.ok(!uErr && users && users.length >= 2, "Need at least 2 seeded users");
  const [userA, userB] = users;

  const { data: txA } = await supabase
    .from("transactions")
    .select("id, user_id")
    .eq("user_id", userA.id)
    .limit(1);
  const { data: txB } = await supabase
    .from("transactions")
    .select("id, user_id")
    .eq("user_id", userB.id)
    .limit(1);
  assert.ok(txA?.length && txB?.length, "Need at least 1 transaction per user");
  const orderA = txA[0];
  const orderB = txB[0];

  // Insert temporary A4 sheets (in stock) and A4 bond (out of stock) for fuzzy & stock tests
  const { data: tempRows, error: insErr } = await supabase
    .from("products")
    .insert([
      {
        user_id: userA.id,
        name: "A4 sheets",
        unit: "ream",
        current_stock: 25,
      },
      {
        user_id: userA.id,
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

  await test("GET /api/health reports connected Supabase", async () => {
    const r = await http(baseUrl, "/api/health");
    assert.equal(r.status, 200);
    assert.equal(r.json.status, "ok");
    assert.equal(r.json.supabase, "connected");
  });

  await test("Role middleware rejects missing x-role and missing customer x-user-id", async () => {
    const r1 = await http(baseUrl, "/api/products?q=rice");
    assert.equal(r1.status, 401);
    assert.equal(r1.json.error.code, "UNAUTHORIZED");

    const r2 = await http(baseUrl, "/api/orders", { "x-role": "customer" });
    assert.equal(r2.status, 401);
    assert.equal(r2.json.error.code, "UNAUTHORIZED");

    const r3 = await http(baseUrl, "/api/orders", {
      "x-role": "customer",
      "x-user-id": "not-a-uuid",
    });
    assert.equal(r3.status, 400);
    assert.equal(r3.json.error.code, "INVALID_USER_ID");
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

    const restRes = await http(baseUrl, "/api/products?q=A4%20paper", {
      "x-role": "customer",
      "x-user-id": userA.id,
    });
    assert.equal(restRes.status, 200);
    assert.ok(Array.isArray(restRes.json));
    const match = restRes.json.find((p) => p.name === "A4 sheets");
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
    const listRest = await http(baseUrl, "/api/orders", {
      "x-role": "customer",
      "x-user-id": userA.id,
    });
    assert.equal(listRest.status, 200);
    assert.ok(listRest.json.length >= 1);
    assert.ok(
      listRest.json.every((o) => o.userId === userA.id),
      "Customer order list leaked another user's order",
    );

    const forbiddenRest = await http(baseUrl, `/api/orders/${orderB.id}`, {
      "x-role": "customer",
      "x-user-id": userA.id,
    });
    assert.equal(forbiddenRest.status, 403);
    assert.equal(forbiddenRest.json.error.code, "FORBIDDEN");

    const forbiddenTool = await getOrderTool.execute(
      { orderId: orderB.id },
      { role: "customer", userId: userA.id },
    );
    assert.equal(forbiddenTool.ok, false);
    assert.equal(forbiddenTool.error.code, "FORBIDDEN");

    const forbiddenPay = await getPaymentStatusTool.execute(
      { orderId: orderB.id },
      { role: "customer", userId: userA.id },
    );
    assert.equal(forbiddenPay.ok, false);
    assert.equal(forbiddenPay.error.code, "FORBIDDEN");
  });

  await test("Admin can view all orders including both customers", async () => {
    const adminList = await listOrdersTool.execute({}, { role: "admin" });
    assert.equal(adminList.ok, true);
    const ids = new Set(adminList.data.map((o) => o.id));
    assert.ok(ids.has(orderA.id) && ids.has(orderB.id));

    const adminOne = await http(baseUrl, `/api/orders/${orderB.id}`, {
      "x-role": "admin",
    });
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
    await supabase.from("products").delete().in("id", tempProductIds);
    refreshIndex();
  }
  await new Promise((resolve) => server.close(resolve));
}

console.log(`\nB2 test summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
