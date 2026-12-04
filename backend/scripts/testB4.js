import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import app from "../app.js";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
import { createOrderTool } from "../tools/orders.tool.js";
import { renderInvoicePdfBuffer } from "../invoices/invoiceService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INVOICES_DIR = path.resolve(__dirname, "../logs/invoices");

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

async function http(baseUrl, method, urlPath, { headers = {}, body } = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/pdf")) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, contentType, buffer: buf };
  }
  const json = await res.json().catch(() => null);
  return { status: res.status, contentType, json };
}

await test("PDFKit renders valid PDF invoice buffer", async () => {
  const buf = await renderInvoicePdfBuffer({
    id: "00000000-0000-0000-0000-000000000001",
    userId: "00000000-0000-0000-0000-000000000002",
    customerName: "Test Buyer",
    paymentStatus: "paid",
    invoiceNumber: "INV-TEST-001",
    subtotal: 200,
    gstAmount: 10,
    totalAmount: 210,
    razorpayPaymentId: "pay_test_123",
    items: [
      {
        productName: "A4 sheets",
        unit: "ream",
        quantity: 2,
        unitPrice: 100,
        lineTotal: 200,
      },
    ],
    createdAt: new Date().toISOString(),
  });
  assert.ok(buf.subarray(0, 5).toString("utf8") === "%PDF-");
});

// Check whether owner has applied b4_orders_and_atomic_stock.sql
const { error: ordersProbeErr } = await supabase
  .from("orders")
  .select("id")
  .limit(1);

if (ordersProbeErr) {
  console.log(
    `\nPENDING OWNER SQL: 'orders' table is not in Supabase yet (${ordersProbeErr.message}).`,
  );
  console.log(
    "Apply backend/sql/proposed/b4_orders_and_atomic_stock.sql in Supabase SQL Editor, then run:",
  );
  console.log("  npm run test:b4");
  console.log(`\nPartial B4 check: ${passed} passed, ${failed} failed`);
  process.exit(2);
}

const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const tempProductIds = [];
const tempOrderIds = [];

try {
  const { data: users } = await supabase
    .from("users")
    .select("id, owner_name")
    .limit(2);
  assert.ok(users?.length >= 2, "Need at least 2 seeded users");
  const [customerA, customerB] = users;

  const { data: tempProds, error: pInsErr } = await supabase
    .from("products")
    .insert([
      {
        user_id: customerA.id,
        name: "__B4 Test Notebook__",
        unit: "pack",
        current_stock: 10,
        unit_price: 100,
      },
      {
        user_id: customerA.id,
        name: "__B4 OutOfStock Pen__",
        unit: "box",
        current_stock: 0,
        unit_price: 20,
      },
    ])
    .select();
  assert.ok(!pInsErr && tempProds?.length === 2, pInsErr?.message);
  tempProductIds.push(...tempProds.map((p) => p.id));
  const notebook = tempProds[0];
  const oosPen = tempProds[1];

  await test("create_order rejects out-of-stock and unknown items", async () => {
    const oosRes = await createOrderTool.execute(
      { items: [{ productId: oosPen.id, quantity: 1 }] },
      { role: "customer", userId: customerA.id },
    );
    assert.equal(oosRes.ok, false);
    assert.equal(oosRes.error.code, "INSUFFICIENT_STOCK");

    const unkRes = await createOrderTool.execute(
      { items: [{ productId: "00000000-0000-0000-0000-000000000099", quantity: 1 }] },
      { role: "customer", userId: customerA.id },
    );
    assert.equal(unkRes.ok, false);
    assert.equal(unkRes.error.code, "PRODUCT_NOT_FOUND");
  });

  let order1;
  await test("create_order locks unit price and stores pending_payment", async () => {
    const res = await createOrderTool.execute(
      { items: [{ productId: notebook.id, quantity: 2 }] },
      { role: "customer", userId: customerA.id },
    );
    assert.equal(res.ok, true, res.error?.message);
    order1 = res.data;
    tempOrderIds.push(order1.id);
    assert.equal(order1.status, "pending_payment");
    assert.equal(order1.paymentStatus, "pending");
    assert.equal(order1.subtotal, 200);
    assert.equal(order1.gstAmount, 10);
    assert.equal(order1.totalAmount, 210);

    // Change product catalog price after order creation -> existing order unaffected
    await supabase
      .from("products")
      .update({ unit_price: 999 })
      .eq("id", notebook.id);

    const checkOrder = await http(baseUrl, "GET", `/api/orders/${order1.id}`, {
      headers: { "x-role": "customer", "x-user-id": customerA.id },
    });
    assert.equal(checkOrder.status, 200);
    assert.equal(checkOrder.json.items[0].unitPrice, 100);
    assert.equal(checkOrder.json.totalAmount, 210);
  });

  let rzpOrder;
  await test("POST /api/payments/create creates Razorpay test order in paise", async () => {
    const res = await http(baseUrl, "POST", "/api/payments/create", {
      headers: { "x-role": "customer", "x-user-id": customerA.id },
      body: { orderId: order1.id },
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    rzpOrder = res.json;
    assert.ok(rzpOrder.razorpayOrderId.startsWith("order_"));
    assert.equal(rzpOrder.amount, 21000);
    assert.equal(rzpOrder.currency, "INR");
    assert.ok(rzpOrder.keyId.startsWith("rzp_test_"));
  });

  await test("POST /api/payments/verify rejects invalid signature and leaves stock intact", async () => {
    const res = await http(baseUrl, "POST", "/api/payments/verify", {
      headers: { "x-role": "customer", "x-user-id": customerA.id },
      body: {
        razorpay_order_id: rzpOrder.razorpayOrderId,
        razorpay_payment_id: "pay_bad_sig_001",
        razorpay_signature: "invalid_signature",
      },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.error.code, "INVALID_SIGNATURE");

    const { data: prod } = await supabase
      .from("products")
      .select("current_stock")
      .eq("id", notebook.id)
      .single();
    assert.equal(Number(prod.current_stock), 10);
  });

  const testPaymentId = `pay_test_${Date.now()}`;
  const validSignature = crypto
    .createHmac("sha256", env.razorpayKeySecret)
    .update(`${rzpOrder.razorpayOrderId}|${testPaymentId}`)
    .digest("hex");

  await test("Valid verify marks paid, decrements stock once, creates transaction & invoice", async () => {
    const res = await http(baseUrl, "POST", "/api/payments/verify", {
      headers: { "x-role": "customer", "x-user-id": customerA.id },
      body: {
        razorpay_order_id: rzpOrder.razorpayOrderId,
        razorpay_payment_id: testPaymentId,
        razorpay_signature: validSignature,
      },
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.status, "paid");
    assert.equal(res.json.orderId, order1.id);
    assert.equal(res.json.invoiceUrl, `/api/invoices/${order1.id}`);

    const { data: prod } = await supabase
      .from("products")
      .select("current_stock")
      .eq("id", notebook.id)
      .single();
    assert.equal(Number(prod.current_stock), 8);

    const { data: txRows } = await supabase
      .from("transactions")
      .select("id")
      .eq("order_id", order1.id);
    assert.equal(txRows.length, 1);
  });

  await test("Duplicate verify + duplicate webhook are idempotent (no double stock/tx)", async () => {
    const dupVerify = await http(baseUrl, "POST", "/api/payments/verify", {
      headers: { "x-role": "customer", "x-user-id": customerA.id },
      body: {
        razorpay_order_id: rzpOrder.razorpayOrderId,
        razorpay_payment_id: testPaymentId,
        razorpay_signature: validSignature,
      },
    });
    assert.equal(dupVerify.status, 200);
    assert.equal(dupVerify.json.status, "paid");

    if (env.razorpayWebhookSecret) {
      const whBody = {
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: testPaymentId,
              order_id: rzpOrder.razorpayOrderId,
              status: "captured",
            },
          },
        },
      };
      const raw = JSON.stringify(whBody);
      const whSig = crypto
        .createHmac("sha256", env.razorpayWebhookSecret)
        .update(raw)
        .digest("hex");

      const whRes = await fetch(`${baseUrl}/api/payments/webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": whSig,
        },
        body: raw,
      });
      assert.equal(whRes.status, 200);
    }

    const { data: prod } = await supabase
      .from("products")
      .select("current_stock")
      .eq("id", notebook.id)
      .single();
    assert.equal(Number(prod.current_stock), 8);

    const { data: txRows } = await supabase
      .from("transactions")
      .select("id")
      .eq("order_id", order1.id);
    assert.equal(txRows.length, 1);
  });

  await test("GET /api/invoices/:orderId downloads PDF for owner and blocks other customers", async () => {
    const ownPdf = await http(baseUrl, "GET", `/api/invoices/${order1.id}`, {
      headers: { "x-role": "customer", "x-user-id": customerA.id },
    });
    assert.equal(ownPdf.status, 200);
    assert.ok(ownPdf.contentType.includes("application/pdf"));
    assert.equal(ownPdf.buffer.subarray(0, 5).toString("utf8"), "%PDF-");

    const otherPdf = await http(baseUrl, "GET", `/api/invoices/${order1.id}`, {
      headers: { "x-role": "customer", "x-user-id": customerB.id },
    });
    assert.equal(otherPdf.status, 403);
  });

  await test("Stock changed before payment is caught by POST /api/payments/create", async () => {
    const resOrder = await createOrderTool.execute(
      { items: [{ productId: notebook.id, quantity: 3 }] },
      { role: "customer", userId: customerA.id },
    );
    assert.equal(resOrder.ok, true);
    const order2 = resOrder.data;
    tempOrderIds.push(order2.id);

    // Simulate concurrent buyer dropping stock below 3
    await supabase
      .from("products")
      .update({ current_stock: 1 })
      .eq("id", notebook.id);

    const payCreate = await http(baseUrl, "POST", "/api/payments/create", {
      headers: { "x-role": "customer", "x-user-id": customerA.id },
      body: { orderId: order2.id },
    });
    assert.equal(payCreate.status, 409);
    assert.equal(payCreate.json.error.code, "INSUFFICIENT_STOCK");
  });

  if (env.razorpayWebhookSecret) {
    await test("payment.failed webhook keeps order unpaid and stock untouched", async () => {
      await supabase
        .from("products")
        .update({ current_stock: 5 })
        .eq("id", notebook.id);

      const resOrder = await createOrderTool.execute(
        { items: [{ productId: notebook.id, quantity: 1 }] },
        { role: "customer", userId: customerA.id },
      );
      assert.equal(resOrder.ok, true);
      const order3 = resOrder.data;
      tempOrderIds.push(order3.id);

      const payCreate = await http(baseUrl, "POST", "/api/payments/create", {
        headers: { "x-role": "customer", "x-user-id": customerA.id },
        body: { orderId: order3.id },
      });
      assert.equal(payCreate.status, 200);

      const raw = JSON.stringify({
        event: "payment.failed",
        payload: {
          payment: {
            entity: {
              id: `pay_fail_${Date.now()}`,
              order_id: payCreate.json.razorpayOrderId,
              error_description: "Payment declined in test",
            },
          },
        },
      });
      const whSig = crypto
        .createHmac("sha256", env.razorpayWebhookSecret)
        .update(raw)
        .digest("hex");

      const whRes = await fetch(`${baseUrl}/api/payments/webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": whSig,
        },
        body: raw,
      });
      assert.equal(whRes.status, 200);

      const orderCheck = await http(baseUrl, "GET", `/api/orders/${order3.id}`, {
        headers: { "x-role": "customer", "x-user-id": customerA.id },
      });
      assert.equal(orderCheck.json.status, "pending_payment");
      assert.equal(orderCheck.json.paymentStatus, "failed");

      const { data: prod } = await supabase
        .from("products")
        .select("current_stock")
        .eq("id", notebook.id)
        .single();
      assert.equal(Number(prod.current_stock), 5);
    });
  }
} finally {
  if (tempOrderIds.length > 0) {
    await supabase.from("transactions").delete().in("order_id", tempOrderIds);
    await supabase.from("orders").delete().in("id", tempOrderIds);
    for (const oid of tempOrderIds) {
      await fs.rm(path.join(INVOICES_DIR, `${oid}.pdf`), { force: true });
    }
  }
  if (tempProductIds.length > 0) {
    await supabase.from("products").delete().in("id", tempProductIds);
  }
  await new Promise((resolve) => server.close(resolve));
}

console.log(`\nB4 test summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
