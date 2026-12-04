import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AIMessage } from "@langchain/core/messages";
import app from "../app.js";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
import { handleChat } from "../agents/chatService.js";
import { checkStockTool } from "../tools/products.tool.js";
import { createComplaintTool, requestReturnTool } from "../tools/support.tool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INVOICES_DIR = path.resolve(__dirname, "../logs/invoices");

let passed = 0;
let failed = 0;

async function scenario(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name} -> ${err.message}`);
  }
}

function scriptedModel(handler) {
  let round = 0;
  const runnable = {
    bindTools: () => runnable,
    invoke: async (msgs) => {
      round++;
      return handler(msgs, round);
    },
  };
  return runnable;
}

async function api(baseUrl, method, urlPath, { headers = {}, body } = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/pdf")) {
    return { status: res.status, ct, buffer: Buffer.from(await res.arrayBuffer()) };
  }
  return { status: res.status, ct, json: await res.json().catch(() => null) };
}

const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const { port } = server.address();
const baseUrl = process.env.BASE_URL || `http://127.0.0.1:${port}`;

const tempProductIds = [];
const tempOrderIds = [];

try {
  const { data: users } = await supabase.from("users").select("id").limit(1);
  assert.ok(users?.length >= 1, "Need at least 1 user in Supabase");
  const customerId = users[0].id;
  const custHeaders = { "x-role": "customer", "x-user-id": customerId };
  const adminHeaders = { "x-role": "admin" };

  // Seed 2 demo products via Admin REST
  const p1Res = await api(baseUrl, "POST", "/api/admin/products", {
    headers: adminHeaders,
    body: {
      name: "__E2E Demo Notebook__",
      unit: "pack",
      unitPrice: 100,
      currentStock: 15,
      lowStockThreshold: 14,
    },
  });
  assert.equal(p1Res.status, 201, JSON.stringify(p1Res.json));
  const notebook = p1Res.json;
  tempProductIds.push(notebook.id);

  const p2Res = await api(baseUrl, "POST", "/api/admin/products", {
    headers: adminHeaders,
    body: {
      name: "__E2E OOS Marker__",
      unit: "box",
      unitPrice: 50,
      currentStock: 0,
      lowStockThreshold: 5,
    },
  });
  assert.equal(p2Res.status, 201, JSON.stringify(p2Res.json));
  const oosMarker = p2Res.json;
  tempProductIds.push(oosMarker.id);

  await scenario("Security: customer is blocked (403) from admin routes", async () => {
    for (const [m, p] of [
      ["GET", "/api/admin/products"],
      ["GET", "/api/admin/alerts"],
      ["GET", "/api/admin/summary"],
      ["GET", "/api/admin/audit"],
    ]) {
      const r = await api(baseUrl, m, p, { headers: custHeaders });
      assert.equal(r.status, 403, `${m} ${p} returned ${r.status}`);
    }
  });

  let happyOrderId = null;

  await scenario("Scenario 1 (Happy path): Hinglish order -> confirm -> Razorpay test pay -> PDF invoice -> stock & tx updated", async () => {
    const sid = `e2e-happy-${Date.now()}`;
    const m1 = scriptedModel((_msgs, round) => {
      if (round === 1) {
        return new AIMessage({
          content: "",
          tool_calls: [
            { id: "s1", name: "search_products", args: { query: "Notebook" } },
            { id: "s2", name: "check_stock", args: { productId: notebook.id, quantity: 2 } },
          ],
        });
      }
      return new AIMessage("2 pack __E2E Demo Notebook__ @ INR 100 + GST = INR 210. Confirm karein?");
    });

    const t1 = await handleChat({
      sessionId: sid,
      message: "Mujhe 2 notebook chahiye",
      auth: { role: "customer", userId: customerId },
      overrideModels: { primary: m1 },
    });
    assert.equal(t1.paymentRequest, null);

    const m2 = scriptedModel((msgs, round) => {
      if (round === 1) {
        return new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "c1",
              name: "create_order",
              args: { items: [{ productId: notebook.id, quantity: 2 }] },
            },
          ],
        });
      }
      const out = JSON.parse(msgs.at(-1).content);
      happyOrderId = out.data.id;
      return new AIMessage(`Order ${happyOrderId} created. Please complete payment.`);
    });

    const t2 = await handleChat({
      sessionId: sid,
      message: "Haan confirm, order kar do",
      auth: { role: "customer", userId: customerId },
      overrideModels: { primary: m2 },
    });
    assert.ok(happyOrderId && t2.paymentRequest?.orderId === happyOrderId);
    tempOrderIds.push(happyOrderId);

    // Razorpay create & verify
    const payCreate = await api(baseUrl, "POST", "/api/payments/create", {
      headers: custHeaders,
      body: { orderId: happyOrderId },
    });
    assert.equal(payCreate.status, 200, JSON.stringify(payCreate.json));
    assert.equal(payCreate.json.amount, 21000);

    const rzpPayId = `pay_e2e_${Date.now()}`;
    const sig = crypto
      .createHmac("sha256", env.razorpayKeySecret)
      .update(`${payCreate.json.razorpayOrderId}|${rzpPayId}`)
      .digest("hex");

    const payVerify = await api(baseUrl, "POST", "/api/payments/verify", {
      headers: custHeaders,
      body: {
        razorpay_order_id: payCreate.json.razorpayOrderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: sig,
      },
    });
    assert.equal(payVerify.status, 200, JSON.stringify(payVerify.json));
    assert.equal(payVerify.json.status, "paid");

    // Invoice download
    const inv = await api(baseUrl, "GET", payVerify.json.invoiceUrl, {
      headers: custHeaders,
    });
    assert.equal(inv.status, 200);
    assert.equal(inv.buffer.subarray(0, 5).toString("utf8"), "%PDF-");

    // Stock updated: 15 -> 13 (which also triggers lowStockThreshold <= 14!)
    const { data: prod } = await supabase
      .from("products")
      .select("current_stock")
      .eq("id", notebook.id)
      .single();
    assert.equal(Number(prod.current_stock), 13);
  });

  await scenario("Scenario 2 (Error recovery): out-of-stock check & graceful chat fallback", async () => {
    const stock = await checkStockTool.execute(
      { productId: oosMarker.id, quantity: 3 },
      { role: "customer", userId: customerId },
    );
    assert.equal(stock.ok, true);
    assert.equal(stock.data.inStock, false);
    assert.equal(stock.data.sufficient, false);

    const chatRes = await api(baseUrl, "POST", "/api/chat", {
      headers: custHeaders,
      body: { message: "Check out of stock marker" },
    });
    assert.equal(chatRes.status, 200);
    assert.ok(typeof chatRes.json.reply === "string" && chatRes.json.reply.length > 0);
  });

  await scenario("Scenario 3 (Complaint & Return): policy check + escalation -> owner views, replies, decides", async () => {
    const ret = await requestReturnTool.execute(
      {
        orderId: happyOrderId,
        itemName: "__E2E Demo Notebook__",
        reason: "Water damaged pages after delivery",
        hoursSinceDelivery: 72,
        isOpened: true,
      },
      { role: "customer", userId: customerId },
    );
    assert.equal(ret.ok, true, ret.error?.message);
    assert.equal(ret.data.status, "pending_approval");
    const approvalId = ret.data.pendingApproval.id;

    const comp = await createComplaintTool.execute(
      {
        orderId: happyOrderId,
        itemName: "__E2E Demo Notebook__",
        issue: "Damaged spine on 1 pack",
      },
      { role: "customer", userId: customerId },
    );
    assert.equal(comp.ok, true, comp.error?.message);
    const complaintId = comp.data.id;

    const compList = await api(baseUrl, "GET", "/api/admin/complaints", {
      headers: adminHeaders,
    });
    assert.equal(compList.status, 200);
    assert.ok(compList.json.some((c) => c.id === complaintId));

    const retList = await api(baseUrl, "GET", "/api/admin/returns", {
      headers: adminHeaders,
    });
    assert.equal(retList.status, 200);
    assert.ok(retList.json.some((r) => r.order_id === happyOrderId));

    const replyRes = await api(
      baseUrl,
      "POST",
      `/api/admin/complaints/${complaintId}/reply`,
      {
        headers: adminHeaders,
        body: { message: "Replacement pack approved and dispatched today." },
      },
    );
    assert.equal(replyRes.status, 200);
    assert.equal(replyRes.json.status, "replied");

    const decRes = await api(
      baseUrl,
      "POST",
      `/api/admin/approvals/${approvalId}/decision`,
      {
        headers: adminHeaders,
        body: { decision: "approve", note: "Approved in E2E demo" },
      },
    );
    assert.equal(decRes.status, 200);
    assert.equal(decRes.json.status, "approved");
  });

  await scenario("Scenario 4 (Admin): low-stock alerts (non-repeating), restock, price lock check, summary, metrics, audit, SSE & soft delete", async () => {
    // 1. Price update must NOT alter past order
    const patchRes = await api(baseUrl, "PATCH", `/api/admin/products/${notebook.id}`, {
      headers: adminHeaders,
      body: { unitPrice: 150 },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.unitPrice, 150);

    const pastOrder = await api(baseUrl, "GET", `/api/orders/${happyOrderId}`, {
      headers: custHeaders,
    });
    assert.equal(pastOrder.json.items[0].unitPrice, 100);

    // 2. Alerts: first poll marks isNew: true; second poll suppresses repeat (isNew: false)
    const alerts1 = await api(baseUrl, "GET", "/api/admin/alerts", {
      headers: adminHeaders,
    });
    assert.equal(alerts1.status, 200);
    const nb1 = alerts1.json.find((a) => a.id === notebook.id);
    assert.ok(nb1 && nb1.stock === 13 && nb1.isNew === true);

    const alerts2 = await api(baseUrl, "GET", "/api/admin/alerts", {
      headers: adminHeaders,
    });
    const nb2 = alerts2.json.find((a) => a.id === notebook.id);
    assert.ok(nb2 && nb2.isNew === false);

    // 3. Connect live SSE stream and trigger a restock -> verify SSE receives live audit event
    const ac = new AbortController();
    const ssePromise = (async () => {
      const sseRes = await fetch(`${baseUrl}/api/admin/events/stream`, {
        headers: adminHeaders,
        signal: ac.signal,
      });
      assert.equal(sseRes.status, 200);
      const reader = sseRes.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        if (buf.includes("admin:restock")) {
          ac.abort();
          return buf;
        }
      }
      return buf;
    })();

    // Give SSE listener a moment to register, then restock
    await new Promise((r) => setTimeout(r, 150));
    const restockRes = await api(baseUrl, "POST", "/api/admin/restock", {
      headers: adminHeaders,
      body: { productId: notebook.id, quantity: 10 },
    });
    assert.equal(restockRes.status, 200);
    assert.equal(restockRes.json.stock, 23);

    const ssePayload = await Promise.race([
      ssePromise.catch((e) => {
        if (e.name === "AbortError") return "admin:restock";
        throw e;
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("SSE timeout")), 5000)),
    ]);
    assert.ok(ssePayload.includes("admin:restock"), "Expected SSE audit stream to receive restock event");

    // 4. Summary, metrics, audit, soft delete
    const summaryRes = await api(baseUrl, "GET", "/api/admin/summary", {
      headers: adminHeaders,
    });
    assert.equal(summaryRes.status, 200);
    assert.ok(summaryRes.json.ordersCount >= 1 && summaryRes.json.revenue >= 210);

    const metricsRes = await api(baseUrl, "GET", "/api/admin/metrics", {
      headers: adminHeaders,
    });
    assert.equal(metricsRes.status, 200);
    assert.ok(
      metricsRes.json.tasksHandled >= 1 &&
        metricsRes.json.manualBaselineSeconds === env.manualBaselineSeconds,
    );

    const auditRes = await api(baseUrl, "GET", "/api/admin/audit?limit=20", {
      headers: adminHeaders,
    });
    assert.equal(auditRes.status, 200);
    assert.ok(Array.isArray(auditRes.json) && auditRes.json.length > 0);
    const auditText = JSON.stringify(auditRes.json);
    assert.equal(auditText.includes(env.razorpayKeySecret), false, "Secret leaked in audit log!");

    const delRes = await api(baseUrl, "DELETE", `/api/admin/products/${notebook.id}`, {
      headers: adminHeaders,
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.isDeleted, true);
  });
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

console.log(`\nE2E Demo Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
