import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import app from "../app.js";
import { previewCleanup, runCleanup } from "../admin/cleanupService.js";
import supabase from "../db/db.js";
import { generateDailySummary } from "../jobs/dailySummary.js";
import { createOrder } from "../orders/orderService.js";
import { finalizePaidOrder } from "../payments/razorpayService.js";
import { savePushSubscription } from "../notifications/notify.js";
import { getTodayIstDate } from "../utils/istDate.js";
import { createTestAuthSession } from "./_authHelper.js";

const INVOICES_DIR = path.resolve(process.cwd(), "logs", "invoices");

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

async function api(baseUrl, method, urlPath, { headers = {}, body } = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return {
    status: res.status,
    json: await res.json().catch(() => null),
  };
}

const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

let custA = null;
let custB = null;
let admin = null;
const tempOrderIds = [];
const tempProductIds = [];
const cleanupBackDates = [];

try {
  custA = await createTestAuthSession({ role: "customer", name: "V1 Customer A" });
  custB = await createTestAuthSession({ role: "customer", name: "V1 Customer B" });
  admin = await createTestAuthSession({ role: "admin", name: "V1 Admin" });

  // Create a clean test product for V1 verification
  const pRes = await api(baseUrl, "POST", "/api/admin/products", {
    headers: admin.headers,
    body: {
      name: "__V1 Verification Notebook__",
      category: "Stationery",
      unit: "pack",
      unitPrice: 100,
      currentStock: 25,
      lowStockThreshold: 5,
      aliases: ["v1 copy"],
    },
  });
  assert.equal(pRes.status, 201, JSON.stringify(pRes.json));
  const prod = pRes.json;
  tempProductIds.push(prod.id);

  await scenario("1 & 2 & 3. Analytics: single-day range works, refund reduces netRevenue, zero-sale returnRate=0", async () => {
    const emptyDay = "2020-01-01";
    const emptyRes = await api(
      baseUrl,
      "GET",
      `/api/admin/analytics?from=${emptyDay}&to=${emptyDay}&groupBy=day`,
      { headers: admin.headers },
    );
    assert.equal(emptyRes.status, 200, JSON.stringify(emptyRes.json));
    assert.equal(emptyRes.json.range.from, emptyDay);
    assert.equal(emptyRes.json.range.to, emptyDay);
    assert.equal(emptyRes.json.returnRate, 0);
    assert.equal(Number.isNaN(emptyRes.json.returnRate), false);
    assert.equal(emptyRes.json.series.length, 1);

    const today = getTodayIstDate();
    const before = await api(
      baseUrl,
      "GET",
      `/api/admin/analytics?from=${today}&to=${today}&groupBy=day`,
      { headers: admin.headers },
    );
    assert.equal(before.status, 200);

    const order = await createOrder({
      userId: custA.id,
      customerName: "V1 Customer A",
      items: [{ productId: prod.id, quantity: 2 }],
    });
    tempOrderIds.push(order.id);
    await finalizePaidOrder({
      orderId: order.id,
      razorpayPaymentId: `pay_v1_${Date.now()}`,
      actor: custA.id,
      role: "customer",
      source: "v1_test",
    });

    const afterPaid = await api(
      baseUrl,
      "GET",
      `/api/admin/analytics?from=${today}&to=${today}&groupBy=day`,
      { headers: admin.headers },
    );
    assert.equal(afterPaid.status, 200);
    assert.ok(afterPaid.json.grossRevenue >= before.json.grossRevenue + order.totalAmount);

    // Record refund on that order and verify netRevenue drops
    await supabase
      .from("orders")
      .update({
        status: "refunded",
        payment_status: "refunded",
        refund_id: `rfnd_v1_${Date.now()}`,
        refund_status: "processed",
        refund_amount: order.totalAmount,
        refunded_at: new Date().toISOString(),
      })
      .eq("id", order.id);

    const afterRefund = await api(
      baseUrl,
      "GET",
      `/api/admin/analytics?from=${today}&to=${today}&groupBy=day`,
      { headers: admin.headers },
    );
    assert.equal(afterRefund.status, 200);
    assert.ok(afterRefund.json.refunds >= before.json.refunds + order.totalAmount);
    assert.ok(afterRefund.json.netRevenue < afterPaid.json.netRevenue);
  });

  await scenario("4. Customer notification isolation & /api/admin/* block", async () => {
    for (const ep of [
      "/api/admin/analytics",
      "/api/admin/summary/history",
      "/api/admin/products/bulk",
    ]) {
      const m = ep.includes("bulk") ? "POST" : "GET";
      const blocked = await api(baseUrl, m, ep, {
        headers: custA.headers,
        body: m === "POST" ? {} : undefined,
      });
      assert.equal(blocked.status, 403, `${ep} should block customer`);
    }

    const listA = await api(baseUrl, "GET", "/api/notifications", { headers: custA.headers });
    assert.equal(listA.status, 200);
    assert.ok(Array.isArray(listA.json.notifications) && listA.json.notifications.length >= 1);
    const notifIdA = listA.json.notifications[0].id;

    // Customer B must not see A's notifications or mark them read
    const listB = await api(baseUrl, "GET", "/api/notifications", { headers: custB.headers });
    assert.equal(listB.status, 200);
    assert.equal(
      listB.json.notifications.some((n) => n.id === notifIdA),
      false,
    );

    const markByB = await api(baseUrl, "POST", `/api/notifications/${notifIdA}/read`, {
      headers: custB.headers,
    });
    assert.equal(markByB.status, 404);
  });

  await scenario("5. Daily summary generation is idempotent per IST date", async () => {
    const testDate = "2020-02-02";
    cleanupBackDates.push(testDate);
    const s1 = await generateDailySummary({ date: testDate, actor: admin.id, skipNotify: true });
    const s2 = await generateDailySummary({ date: testDate, actor: admin.id, skipNotify: true });
    assert.equal(s1.date, testDate);
    assert.equal(s2.date, testDate);

    const hist = await api(
      baseUrl,
      "GET",
      `/api/admin/summary/history?from=${testDate}&to=${testDate}`,
      { headers: admin.headers },
    );
    assert.equal(hist.status, 200);
    assert.equal(
      hist.json.filter((h) => h.date === testDate).length,
      1,
      "Idempotent daily summary must keep exactly 1 row per date",
    );
  });

  await scenario("6. Cleanup preview deletes nothing, requires confirmed:true, never deletes paid orders", async () => {
    const oldDate = new Date(Date.now() - 40 * 86_400_000).toISOString();

    const paidOld = await createOrder({
      userId: custA.id,
      customerName: "V1 Paid Protected",
      items: [{ productId: prod.id, quantity: 1 }],
    });
    tempOrderIds.push(paidOld.id);
    await supabase
      .from("orders")
      .update({
        status: "paid",
        payment_status: "paid",
        razorpay_payment_id: `pay_keep_${Date.now()}`,
        created_at: oldDate,
      })
      .eq("id", paidOld.id);

    const unpaidOld = await createOrder({
      userId: custA.id,
      customerName: "V1 Expired Disposable",
      items: [{ productId: prod.id, quantity: 1 }],
    });
    tempOrderIds.push(unpaidOld.id);
    await supabase
      .from("orders")
      .update({
        status: "expired",
        payment_status: "expired",
        created_at: oldDate,
      })
      .eq("id", unpaidOld.id);

    const prev = await previewCleanup({ target: "unpaid_orders", olderThanDays: 30 });
    assert.ok(prev.count >= 1);

    // Both orders still exist after preview
    const { data: afterPreview } = await supabase
      .from("orders")
      .select("id")
      .in("id", [paidOld.id, unpaidOld.id]);
    assert.equal(afterPreview.length, 2);

    // Run without confirmed: true must fail with 400
    const unconfirmed = await api(baseUrl, "POST", "/api/admin/cleanup/run", {
      headers: admin.headers,
      body: { target: "unpaid_orders", olderThanDays: 30, confirmed: false },
    });
    assert.equal(unconfirmed.status, 400);

    // Confirmed run deletes only unpaid expired order; paid order stays untouched
    const ran = await runCleanup({
      target: "unpaid_orders",
      olderThanDays: 30,
      confirmed: true,
      actor: admin.id,
    });
    assert.ok(ran.count >= 1);

    const { data: paidCheck } = await supabase
      .from("orders")
      .select("id, payment_status")
      .eq("id", paidOld.id)
      .maybeSingle();
    assert.equal(paidCheck?.id, paidOld.id);
    assert.equal(paidCheck?.payment_status, "paid");

    const { data: unpaidCheck } = await supabase
      .from("orders")
      .select("id")
      .eq("id", unpaidOld.id)
      .maybeSingle();
    assert.equal(unpaidCheck, null);
  });

  await scenario("7. Editing product price / category / aliases / bulk / restore preserves existing order locked price", async () => {
    const order = await createOrder({
      userId: custA.id,
      customerName: "V1 Lock Check",
      items: [{ productId: prod.id, quantity: 1 }],
    });
    tempOrderIds.push(order.id);
    const lockedUnitPrice = order.items[0].unitPrice;
    const lockedTotal = order.totalAmount;

    // Price change without confirmed: true fails
    const unconfPatch = await api(baseUrl, "PATCH", `/api/admin/products/${prod.id}`, {
      headers: admin.headers,
      body: { unitPrice: 250 },
    });
    assert.equal(unconfPatch.status, 400);

    // Price change + category + aliases with confirmed: true succeeds
    const confPatch = await api(baseUrl, "PATCH", `/api/admin/products/${prod.id}`, {
      headers: admin.headers,
      body: {
        name: "__V1 Updated Notebook__",
        category: "Office Supplies",
        lowStockThreshold: 8,
        aliases: ["v1 copy", "v1 notebook"],
        unitPrice: 250,
        confirmed: true,
      },
    });
    assert.equal(confPatch.status, 200, JSON.stringify(confPatch.json));
    assert.equal(confPatch.json.unitPrice, 250);

    // Existing order still has original locked price
    const orderCheck = await api(baseUrl, "GET", `/api/orders/${order.id}`, {
      headers: custA.headers,
    });
    assert.equal(orderCheck.status, 200);
    assert.equal(orderCheck.json.items[0].unitPrice, lockedUnitPrice);
    assert.equal(orderCheck.json.totalAmount, lockedTotal);

    // Bulk soft-delete + deleted list + restore
    const bulkDel = await api(baseUrl, "POST", "/api/admin/products/bulk", {
      headers: admin.headers,
      body: { ids: [prod.id], action: "soft_delete", confirmed: true },
    });
    assert.equal(bulkDel.status, 200);
    assert.equal(bulkDel.json.updatedCount, 1);

    const deletedList = await api(baseUrl, "GET", "/api/admin/products?deleted=true", {
      headers: admin.headers,
    });
    assert.equal(deletedList.status, 200);
    assert.ok(deletedList.json.some((p) => p.id === prod.id));

    const restoreRes = await api(baseUrl, "POST", `/api/admin/products/${prod.id}/restore`, {
      headers: admin.headers,
    });
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.json.isDeleted, false);
  });

  await scenario("8. Failing Web Push send does not break order payment flow", async () => {
    await savePushSubscription(custB.id, {
      endpoint: `https://push.example.test/gone-${Date.now()}`,
      keys: { p256dh: "dGVzdC1wMjU2ZGg=", auth: "dGVzdC1hdXRo" },
    });

    const failingPushClient = {
      sendNotification: async () => {
        const err = new Error("Push endpoint gone");
        err.statusCode = 410;
        throw err;
      },
    };

    const order = await createOrder({
      userId: custB.id,
      customerName: "V1 Push Resilience",
      items: [{ productId: prod.id, quantity: 1 }],
    });
    tempOrderIds.push(order.id);

    const finalized = await finalizePaidOrder({
      orderId: order.id,
      razorpayPaymentId: `pay_push_${Date.now()}`,
      actor: custB.id,
      role: "customer",
      source: "v1_push_test",
      overridePushClient: failingPushClient,
    });
    assert.equal(finalized.orderId, order.id);
    assert.ok(finalized.invoiceNumber);
  });

  await scenario("9. Customer manual order/complaint/return + Admin order fulfillment & delivery simulation", async () => {
    // Customer manual order requires confirmed:true
    const unconf = await api(baseUrl, "POST", "/api/orders", {
      headers: custA.headers,
      body: { items: [{ productId: prod.id, quantity: 1 }], confirmed: false },
    });
    assert.equal(unconf.status, 400);

    const createdOrd = await api(baseUrl, "POST", "/api/orders", {
      headers: custA.headers,
      body: { items: [{ productId: prod.id, quantity: 1 }], confirmed: true },
    });
    assert.equal(createdOrd.status, 201, JSON.stringify(createdOrd.json));
    const manualOrderId = createdOrd.json.id;
    tempOrderIds.push(manualOrderId);

    // Unpaid order cannot be marked processing
    const unpaidAdvance = await api(baseUrl, "POST", `/api/admin/orders/${manualOrderId}/status`, {
      headers: admin.headers,
      body: { status: "processing" },
    });
    assert.equal(unpaidAdvance.status, 409);

    // Customer cannot call admin orders endpoints
    const blocked = await api(baseUrl, "GET", "/api/admin/orders", { headers: custA.headers });
    assert.equal(blocked.status, 403);

    // Finalize payment then simulate delivery: paid -> processing -> dispatched -> delivered
    await finalizePaidOrder({
      orderId: manualOrderId,
      razorpayPaymentId: `pay_sim_${Date.now()}`,
      actor: custA.id,
      role: "customer",
      source: "v1_sim_test",
    });

    const simRes = await api(
      baseUrl,
      "POST",
      `/api/admin/orders/${manualOrderId}/simulate-delivery`,
      { headers: admin.headers },
    );
    assert.equal(simRes.status, 200, JSON.stringify(simRes.json));
    assert.deepEqual(simRes.json.simulatedSteps, ["processing", "dispatched", "delivered"]);
    assert.equal(simRes.json.order.status, "delivered");
    assert.equal(simRes.json.order.fulfillmentHistory.length, 3);

    // Customer manual complaint + list own complaints
    const cmpRes = await api(baseUrl, "POST", "/api/complaints", {
      headers: custA.headers,
      body: {
        orderId: manualOrderId,
        itemName: "__V1 Updated Notebook__",
        issue: "Corner bend noticed on delivery",
      },
    });
    assert.equal(cmpRes.status, 201, JSON.stringify(cmpRes.json));

    const myCmps = await api(baseUrl, "GET", "/api/complaints", { headers: custA.headers });
    assert.equal(myCmps.status, 200);
    assert.ok(myCmps.json.some((c) => c.id === cmpRes.json.id));

    const otherCmps = await api(baseUrl, "GET", "/api/complaints", { headers: custB.headers });
    assert.equal(otherCmps.status, 200);
    assert.equal(otherCmps.json.some((c) => c.id === cmpRes.json.id), false);
  });
} finally {
  if (tempOrderIds.length > 0) {
    await supabase.from("complaints").delete().in("order_id", tempOrderIds);
    await supabase.from("returns").delete().in("order_id", tempOrderIds);
    await supabase.from("transactions").delete().in("order_id", tempOrderIds);
    await supabase.from("orders").delete().in("id", tempOrderIds);
    for (const oid of tempOrderIds) {
      await fs.rm(path.join(INVOICES_DIR, `${oid}.pdf`), { force: true });
    }
  }
  if (tempProductIds.length > 0) {
    await supabase.from("product_alias").delete().in("product_id", tempProductIds);
    await supabase.from("products").delete().in("id", tempProductIds);
  }
  if (cleanupBackDates.length > 0) {
    try {
      await supabase.from("daily_summaries").delete().in("date", cleanupBackDates);
    } catch {}
  }
  await Promise.all([custA?.cleanup(), custB?.cleanup(), admin?.cleanup()]);
  await new Promise((resolve) => server.close(resolve));
}

console.log(`\nV1 test summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
