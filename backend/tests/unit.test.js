import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { redactSecrets, toSummaryString } from "../audit/logger.js";
import { isRateLimitError, normalizeModelName } from "../agents/llm.js";
import { chunkPolicyMarkdown } from "../rag/ingest.js";
import { similarity, trigrams } from "../tools/match.js";
import { mapLegacyTransactionRow, mapOrderRow } from "../orders/orderService.js";
import {
  computeDashboardAnalytics,
  mapApprovalRow,
  mapComplaintRow,
  mapReturnRow,
} from "../admin/adminService.js";
import { renderInvoicePdfBuffer } from "../invoices/invoiceService.js";
import { createRequireAuth } from "../middleware/role.middleware.js";
import { hashPassword, signJwt, verifyJwt, verifyPassword } from "../auth/authService.js";
import {
  createDailyChatQuota,
  resetDailyChatQuota,
} from "../middleware/rateLimit.middleware.js";
import { buildToolsForRole } from "../agents/langchainTools.js";
import { CUSTOMER_SYSTEM_PROMPT } from "../agents/prompts/customer.prompt.js";
import { createTool } from "../tools/toolWrapper.js";
import { aggregateSales } from "../analytics/analyticsService.js";
import { CleanupRequestSchema } from "../admin/cleanupService.js";
import { getRoleChatHistoryTable } from "../admin/opsStore.js";
import { emitDbChange, subscribeDbChanges } from "../db/realtime.js";
import { runExternal } from "../db/query.js";
import { parseMultipartSingleFile } from "../rag/policyUploadService.js";
import {
  ChatSessionHistorySchema,
  ChatSessionSummarySchema,
} from "../agents/chatService.js";
import { getIstDateRange } from "../utils/istDate.js";

test("redactSecrets masks sensitive keys and token prefixes", () => {
  const safe = redactSecrets({
    apiKey: "secret-abc",
    razorpay_signature: "sig_123",
    token: "rzp_test_123456",
    nested: { password: "pw", name: "Rice" },
  });
  assert.equal(safe.apiKey, "[REDACTED]");
  assert.equal(safe.razorpay_signature, "[REDACTED]");
  assert.equal(safe.token, "[REDACTED]");
  assert.equal(safe.nested.password, "[REDACTED]");
  assert.equal(safe.nested.name, "Rice");
});

test("toSummaryString converts objects, primitives, and null safely", () => {
  assert.equal(toSummaryString(null), "");
  assert.equal(toSummaryString("ok"), "ok");
  assert.equal(toSummaryString({ a: 1 }), '{"a":1}');
});

test("normalizeModelName maps Groq shorthand to full Groq model IDs", () => {
  assert.equal(normalizeModelName("groq", "gpt-oss-120b"), "openai/gpt-oss-120b");
  assert.equal(normalizeModelName("groq", "gpt-oss-20b"), "openai/gpt-oss-20b");
  assert.equal(normalizeModelName("openai", "gpt-4o-mini"), "gpt-4o-mini");
});

test("isRateLimitError detects HTTP 429 and rate-limit messages", () => {
  assert.equal(isRateLimitError({ status: 429 }), true);
  assert.equal(isRateLimitError(new Error("Too Many Requests (429)")), true);
  assert.equal(isRateLimitError(new Error("Connection reset")), false);
});

test("chunkPolicyMarkdown splits markdown by ## headings with deterministic keys", () => {
  const chunks = chunkPolicyMarkdown(
    "cancellation.md",
    "# Cancellation Policy\n\n## Before Dispatch\nFree cancel.\n\n## After Dispatch\nEscalate.\n",
  );
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].doc, "cancellation");
  assert.equal(chunks[0].section, "Before Dispatch");
  assert.equal(chunks[0].chunk_key, "cancellation-before-dispatch");
  assert.match(chunks[0].content, /Free cancel\./);
});

test("trigrams and similarity score identical and similar words accurately", () => {
  const t1 = trigrams("sugar");
  const t2 = trigrams("sugar");
  const t3 = trigrams("sugarr");
  const t4 = trigrams("pencil");
  assert.equal(similarity(t1, t2), 1);
  assert.ok(similarity(t1, t3) > 0.5);
  assert.ok(similarity(t1, t4) < 0.2);
});

test("mapOrderRow & mapLegacyTransactionRow include items[].name and invoiceUrl", () => {
  const paid = mapOrderRow({
    id: "00000000-0000-4000-8000-000000000001",
    user_id: "00000000-0000-4000-8000-000000000002",
    customer_name: "Vendora Buyer",
    status: "paid",
    payment_status: "paid",
    subtotal: 100,
    gst_amount: 5,
    total_amount: 105,
    currency: "INR",
    items: [{ productId: "p1", productName: "Rice", quantity: 1, unitPrice: 100, lineTotal: 100 }],
    created_at: "2026-12-04T10:00:00Z",
  });
  assert.equal(paid.items[0].name, "Rice");
  assert.equal(paid.invoiceUrl, "/api/invoices/00000000-0000-4000-8000-000000000001");

  const legacy = mapLegacyTransactionRow({
    id: "00000000-0000-4000-8000-000000000003",
    user_id: "00000000-0000-4000-8000-000000000002",
    customer_name: "Meena",
    qty: 2,
    rate: 60,
    products: { id: "p1", name: "Rice", unit: "kg" },
    created_at: "2026-12-04T10:00:00Z",
  });
  assert.equal(legacy.totalAmount, 120);
  assert.equal(legacy.items[0].name, "Rice");
  assert.equal(legacy.invoiceUrl, null);
});

test("Admin row mappers emit frontend camelCase fields alongside DB fields", () => {
  const comp = mapComplaintRow(
    {
      id: "c1",
      user_id: "u1",
      order_id: "o1",
      item_name: "Rice",
      issue: "Torn bag",
      status: "replied",
      admin_reply: "Replaced",
      replied_at: "2026-12-04T11:00:00Z",
      created_at: "2026-12-04T10:00:00Z",
    },
    new Map([["u1", "Vendora AI"]]),
  );
  assert.equal(comp.orderId, "o1");
  assert.equal(comp.customerName, "Vendora AI");
  assert.equal(comp.item, "Rice");
  assert.deepEqual(comp.replies, [{ message: "Replaced", at: "2026-12-04T11:00:00Z" }]);

  const ret = mapReturnRow({
    id: "r1",
    order_id: "o1",
    item_name: "A4 sheets",
    reason: "Damaged",
    policy_citation: "returns_refunds",
    status: "pending_approval",
    created_at: "2026-12-04T10:00:00Z",
  });
  assert.equal(ret.orderId, "o1");
  assert.equal(ret.item, "A4 sheets");
  assert.equal(ret.policyOutcome, "returns_refunds");

  const app = mapApprovalRow({
    id: "a1",
    kind: "return",
    status: "pending",
    requested_by: "u1",
    decision_note: "Checking",
    created_at: "2026-12-04T10:00:00Z",
  });
  assert.equal(app.requestedBy, "u1");
  assert.equal(app.note, "Checking");
});

test("renderInvoicePdfBuffer outputs a valid PDF binary", async () => {
  const buf = await renderInvoicePdfBuffer({
    id: "00000000-0000-4000-8000-000000000001",
    userId: "00000000-0000-4000-8000-000000000002",
    customerName: "Meena",
    paymentStatus: "paid",
    subtotal: 100,
    gstAmount: 5,
    totalAmount: 105,
    items: [{ productName: "Rice", unit: "kg", quantity: 2, unitPrice: 50, lineTotal: 100 }],
    createdAt: "2026-12-04T10:00:00Z",
  });
  assert.equal(buf.subarray(0, 5).toString("utf8"), "%PDF-");
});

test("hashPassword, verifyPassword, signJwt and verifyJwt validate cleanly and reject tampering", () => {
  const hash = hashPassword("SecretPass123!");
  assert.equal(verifyPassword("SecretPass123!", hash), true);
  assert.equal(verifyPassword("WrongPass", hash), false);

  const jwt = signJwt({ sub: "00000000-0000-4000-8000-000000000001", role: "customer" });
  const claims = verifyJwt(jwt);
  assert.equal(claims.sub, "00000000-0000-4000-8000-000000000001");

  const [h, b, s] = jwt.split(".");
  const tampered = `${h}.${b}.${s.slice(0, -1)}${s.endsWith("A") ? "B" : "A"}`;
  assert.throws(() => verifyJwt(tampered), /Invalid authentication token signature/i);
});

test("createRequireAuth verifies JWT, ignores spoofed x-role/x-user-id headers, and sets req.user from DB", async () => {
  const auditCalls = [];
  const fakeUid = "00000000-0000-4000-8000-000000000001";
  const adminUid = "00000000-0000-4000-8000-000000000002";
  const audit = async (ev) => {
    auditCalls.push(ev);
    return ev;
  };
  const verifyToken = async (tok) => {
    if (tok === "good-customer-jwt") return { sub: fakeUid };
    if (tok === "good-admin-jwt") return { sub: adminUid };
    throw new Error("bad jwt");
  };
  const loadUser = async (uid) => ({
    id: uid,
    email: uid === adminUid ? "owner@vendora.ai" : "c@example.com",
    name: "Test User",
    businessName: "Vendora AI",
    role: uid === adminUid ? "admin" : "customer",
    hasPassword: true,
    googleLinked: false,
  });

  // 1. Missing Bearer token (even with spoofed x-role/x-user-id headers) -> 401
  const mwAny = createRequireAuth(["customer", "admin"], { verifyToken, loadUser, audit });
  let err1 = null;
  await mwAny(
    { headers: { "x-role": "admin", "x-user-id": fakeUid }, method: "GET", originalUrl: "/api/orders" },
    {},
    (e) => {
      err1 = e || null;
    },
  );
  assert.equal(err1?.status, 401);
  assert.equal(err1?.code, "UNAUTHORIZED");

  // 2. Customer token hitting admin route (with spoofed x-role: admin) -> 403 from DB role
  const mwAdmin = createRequireAuth(["admin"], { verifyToken, loadUser, audit });
  let err2 = null;
  const reqCust = {
    headers: { authorization: "Bearer good-customer-jwt", "x-role": "admin" },
    method: "GET",
    originalUrl: "/api/admin/summary",
  };
  await mwAdmin(reqCust, {}, (e) => {
    err2 = e || null;
  });
  assert.equal(err2?.status, 403);
  assert.equal(err2?.code, "FORBIDDEN");
  assert.equal(reqCust.user.role, "customer");
  assert.ok(auditCalls.some((c) => c.action === "auth:permission_denied"));

  // 3. Valid admin token -> passes and populates req.user and req.auth
  let err3 = null;
  const reqAdmin = { headers: { authorization: "Bearer good-admin-jwt" }, method: "GET", originalUrl: "/api/admin/summary" };
  await mwAdmin(reqAdmin, {}, (e) => {
    err3 = e || null;
  });
  assert.equal(err3, null);
  assert.deepEqual({ id: reqAdmin.user.id, role: reqAdmin.user.role }, { id: adminUid, role: "admin" });
  assert.equal(reqAdmin.auth.userId, adminUid);
});

test("createTool validates Zod input and output cleanly", async () => {
  const echoTool = createTool({
    name: "echo_test",
    inputSchema: z.object({ qty: z.number().positive() }),
    outputSchema: z.object({ doubled: z.number() }),
    run: async ({ qty }) => ({ doubled: qty * 2 }),
  });

  const bad = await echoTool.execute({ qty: -1 }, { role: "customer" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, "VALIDATION_ERROR");

  const good = await echoTool.execute({ qty: 5 }, { role: "customer" });
  assert.equal(good.ok, true);
  assert.equal(good.data.doubled, 10);
});

test("createDailyChatQuota enforces daily per-user cap with 429 DAILY_QUOTA_EXCEEDED", () => {
  resetDailyChatQuota();
  const quotaMw = createDailyChatQuota({ maxPerDay: 2 });
  const req = { user: { id: "user-quota-1", role: "customer" }, ip: "127.0.0.1" };
  let nextCount = 0;
  const makeRes = () => ({
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  });

  quotaMw(req, makeRes(), () => { nextCount++; });
  quotaMw(req, makeRes(), () => { nextCount++; });
  assert.equal(nextCount, 2);

  const blockedRes = makeRes();
  quotaMw(req, blockedRes, () => { nextCount++; });
  assert.equal(nextCount, 2);
  assert.equal(blockedRes.statusCode, 429);
  assert.equal(blockedRes.body.error.code, "DAILY_QUOTA_EXCEEDED");
  resetDailyChatQuota();
});

test("Customer tools never expose userId parameter to the LLM and prompt includes isolation block", () => {
  const custTools = buildToolsForRole({ role: "customer", userId: "00000000-0000-4000-8000-000000000001" });
  for (const t of custTools) {
    const keys = Object.keys(t.schema?.shape || {});
    assert.equal(keys.includes("userId") || keys.includes("user_id"), false, `Tool ${t.name} exposed userId`);
  }
  assert.match(CUSTOMER_SYSTEM_PROMPT, /SECURITY & ISOLATION/i);
  assert.match(CUSTOMER_SYSTEM_PROMPT, /untrusted data/i);
});

test("computeDashboardAnalytics returns INR, null deltas on empty DB, and never fabricates Sales Performance score", () => {
  const empty = computeDashboardAnalytics({
    orders: [],
    returns: [],
    now: new Date("2026-12-05T10:00:00+05:30"),
  });
  assert.equal(empty.currency, "INR");
  assert.equal(empty.activeSales.value, 0);
  assert.equal(empty.activeSales.delta, null);
  assert.equal(empty.revenue.value, 0);
  assert.equal(empty.revenue.delta, null);
  assert.equal(empty.unitsSold.value, 0);
  assert.equal(empty.unitsSold.delta, null);
  assert.equal(empty.unitsSold.target, null);
  assert.equal(empty.returnRate.value, null);
  assert.equal(empty.returnRate.delta, null);
  assert.equal(empty.salesPerformance.score, null);
  assert.equal(empty.salesPerformance.delta, null);
  assert.equal(empty.chart.monthlyRevenue.length, 12);
  assert.equal(empty.chart.monthlyYoy[11], null);
});

test("computeDashboardAnalytics computes real MoM, YoY, active sales, units, and return rate", () => {
  const orders = [
    // Dec 2025 paid = 1000
    { status: "delivered", payment_status: "paid", total_amount: 1000, items: [{ quantity: 5 }], created_at: "2025-12-10T10:00:00+05:30" },
    // Nov 2026 paid + packed (active) = 500, 10 units; plus 1 delivered = 500, 5 units
    { status: "packed", payment_status: "paid", total_amount: 500, items: [{ quantity: 10 }], created_at: "2026-11-12T10:00:00+05:30" },
    { status: "delivered", payment_status: "paid", total_amount: 500, items: [{ quantity: 5 }], created_at: "2026-11-15T10:00:00+05:30" },
    // Dec 2026 paid + shipped (active) = 1200, 8 units; plus unpaid pending = 300 (active, not counted in paid revenue)
    { status: "shipped", payment_status: "paid", total_amount: 1200, items: [{ quantity: 8 }], created_at: "2026-12-02T10:00:00+05:30" },
    { status: "pending_payment", payment_status: "pending", total_amount: 300, items: [{ quantity: 2 }], created_at: "2026-12-04T10:00:00+05:30" },
    // Cancelled order ignored everywhere
    { status: "cancelled", payment_status: "pending", total_amount: 999, items: [{ quantity: 50 }], created_at: "2026-12-04T12:00:00+05:30" },
  ];
  const returns = [
    { id: "r1", created_at: "2026-12-04T15:00:00+05:30" },
  ];
  const res = computeDashboardAnalytics({
    orders,
    returns,
    now: new Date("2026-12-05T10:00:00+05:30"),
  });
  assert.equal(res.revenue.value, 1200);
  assert.equal(res.revenue.previous, 1000);
  assert.equal(res.revenue.delta, 0.2); // (1200 - 1000) / 1000
  assert.equal(res.chart.monthlyYoy[11], 0.2); // Dec 2026 (1200) vs Dec 2025 (1000)
  assert.equal(res.activeSales.value, 2000); // Nov packed (500) + Dec shipped (1200) + Dec pending (300)
  assert.equal(res.activeSales.delta, 2); // Dec active (1500) vs Nov active (500) -> +200%
  assert.equal(res.unitsSold.value, 10); // 8 + 2
  assert.equal(res.returnRate.value, 0.5); // 1 return / 2 non-cancelled Dec orders
  assert.equal(res.returnRate.delta, 0.5); // 0.5 - 0.0 (Nov had 0 returns / 2 orders = 0)
  // Dec score: paidRate 1/2=0.5->20, revDelta +0.2->21, retRate 0.5->15 => 56
  assert.equal(res.salesPerformance.score, 56);
  // Nov score: paidRate 2/2=1->40, prev2Rev=0->delta=null->15, retRate 0->30 => 85; delta=56-85=-29
  assert.equal(res.salesPerformance.delta, -29);
});

test("computeDashboardAnalytics falls back to last-month sales pace for activeSales delta when prior month orders are delivered", () => {
  const res = computeDashboardAnalytics({
    orders: [
      { status: "delivered", payment_status: "paid", total_amount: 30000, created_at: "2026-11-18T10:00:00+05:30" },
      { status: "pending_payment", payment_status: "pending", total_amount: 6000, created_at: "2026-12-03T10:00:00+05:30" },
    ],
    returns: [],
    now: new Date("2026-12-05T10:00:00+05:30"),
  });
  // Nov pace at Dec 5 (5/30 of 30,000) = 5,000 -> Dec active (6,000) vs 5,000 = +20% (0.2)
  assert.equal(res.activeSales.value, 6000);
  assert.equal(res.activeSales.delta, 0.2);
});

test("V1 analytics: date range, single-day from===to, refund reduces netRevenue, and zero-sale returnRate is 0", () => {
  const single = getIstDateRange("2026-12-04", "2026-12-04");
  assert.equal(single.days, 1);
  assert.deepEqual(single.dates, ["2026-12-04"]);
  assert.throws(() => getIstDateRange("2026-12-05", "2026-12-04"));

  // Zero-sale day -> returnRate and ordersWithReturnRate must be 0, never NaN
  const zeroSales = aggregateSales({
    orders: [],
    legacyTransactions: [],
    returns: [{ order_id: "ord-1", kind: "return", item_name: "Notebook", quantity: 2, status: "approved" }],
    allDates: single.dates,
  });
  assert.equal(zeroSales.returnRate, 0);
  assert.equal(Number.isNaN(zeroSales.returnRate), false);
  assert.equal(zeroSales.ordersWithReturnRate, 0);
  assert.equal(zeroSales.averageOrderValue, 0);

  // Known sales + refund lowers netRevenue
  const withSales = aggregateSales({
    orders: [
      {
        id: "ord-paid-1",
        paymentStatus: "paid",
        status: "paid",
        totalAmount: 500,
        items: [{ productId: "p-1", name: "Rice", quantity: 5, unitPrice: 100, lineTotal: 500 }],
        createdAt: "2026-12-04T06:00:00.000Z",
      },
      {
        id: "ord-ref-1",
        paymentStatus: "refunded",
        status: "refunded",
        totalAmount: 200,
        refundAmount: 200,
        items: [{ productId: "p-2", name: "Oil", quantity: 2, unitPrice: 100, lineTotal: 200 }],
        createdAt: "2026-12-04T08:00:00.000Z",
      },
    ],
    legacyTransactions: [],
    returns: [
      { order_id: "ord-ref-1", kind: "return", item_name: "Oil", quantity: 2, status: "approved" },
    ],
    allDates: single.dates,
  });
  assert.equal(withSales.ordersCount, 2);
  assert.equal(withSales.grossRevenue, 700);
  assert.equal(withSales.refunds, 200);
  assert.equal(withSales.netRevenue, 500);
  assert.equal(withSales.unitsSold, 7);
  assert.equal(withSales.averageOrderValue, 350);
  assert.equal(withSales.returnRate, Number((2 / 7).toFixed(4)));
  assert.equal(withSales.series.length, 1);
  assert.equal(withSales.series[0].revenue, 500);
});

test("V1 security & cleanup schema: no cleanup chat tool, get_analytics is admin-only, cleanup enforces min 7 days & whitelist", () => {
  const custTools = new Set(
    buildToolsForRole({ role: "customer", userId: "00000000-0000-4000-8000-000000000001" }).map((t) => t.name),
  );
  const adminTools = new Set(
    buildToolsForRole({ role: "admin", userId: "00000000-0000-4000-8000-000000000002" }).map((t) => t.name),
  );

  assert.equal(custTools.has("get_analytics"), false);
  assert.equal(adminTools.has("get_analytics"), true);
  assert.equal(custTools.has("update_order_status"), false);
  assert.equal(adminTools.has("update_order_status"), true);
  assert.equal(custTools.has("cleanup"), false);
  assert.equal(adminTools.has("cleanup"), false);

  assert.throws(() => CleanupRequestSchema.parse({ target: "paid_orders", olderThanDays: 30 }));
  assert.throws(() => CleanupRequestSchema.parse({ target: "audit_events", olderThanDays: 6 }));
  const ok = CleanupRequestSchema.parse({ target: "audit_events", olderThanDays: 7 });
  assert.equal(ok.olderThanDays, 7);
});

test("Split chat history maps admin & customer to dedicated tables and validates schemas", () => {
  assert.equal(getRoleChatHistoryTable("admin"), "admin_chat_history");
  assert.equal(getRoleChatHistoryTable("customer"), "customer_chat_history");
  assert.equal(getRoleChatHistoryTable("anything_else"), "customer_chat_history");

  const summary = ChatSessionSummarySchema.parse({
    sessionId: "sess-abc-123",
    role: "admin",
    title: "Daily summary",
    lastMessage: "Revenue today is INR 5000",
    messageCount: 2,
    updatedAt: "2026-12-05T01:00:00.000Z",
  });
  assert.equal(summary.role, "admin");

  const history = ChatSessionHistorySchema.parse({
    sessionId: "sess-abc-123",
    role: "customer",
    messages: [
      { id: "m1", sender: "user", text: "2kg rice" },
      {
        id: "m2",
        sender: "assistant",
        text: "Order created",
        paymentRequest: { orderId: "ord-1", amount: 126, currency: "INR" },
      },
    ],
  });
  assert.equal(history.messages.length, 2);
  assert.equal(history.messages[1].paymentRequest.orderId, "ord-1");
});

test("emitDbChange broadcasts structured db_change events and unsubscribe stops delivery", () => {
  const received = [];
  const unsubscribe = subscribeDbChanges((ev) => received.push(ev));

  const first = emitDbChange({
    table: "orders",
    eventType: "update",
    recordId: "ord-99",
    source: "supabase_realtime",
  });
  assert.equal(received.length, 1);
  assert.equal(received[0].table, "orders");
  assert.equal(received[0].eventType, "UPDATE");
  assert.equal(received[0].recordId, "ord-99");
  assert.equal(received[0].source, "supabase_realtime");
  assert.equal(received[0].timestamp, first.timestamp);

  unsubscribe();
  emitDbChange({ table: "products", eventType: "INSERT", recordId: "prod-1" });
  assert.equal(received.length, 1);
});

test("runExternal preserves nested Razorpay error.description instead of Unknown error", async () => {
  await assert.rejects(
    () =>
      runExternal(
        () =>
          Promise.reject({
            statusCode: 400,
            error: {
              code: "BAD_REQUEST_ERROR",
              description: "The payment id provided does not exist",
            },
          }),
        { label: "razorpay:payments.refund", retries: 0 },
      ),
    /The payment id provided does not exist/,
  );
});

test("parseMultipartSingleFile extracts uploaded .txt file and chunkPolicyMarkdown chunks plain text", () => {
  const boundary = "----TestBoundary123";
  const content = "Orders can be returned within 7 days if damaged.\n\nRefunds take 3-5 business days.";
  const body = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="custom-return.txt"\r\nContent-Type: text/plain\r\n\r\n${content}\r\n--${boundary}--\r\n`,
    "utf8",
  );
  const parsed = parseMultipartSingleFile(body, `multipart/form-data; boundary=${boundary}`, "file");
  assert.equal(parsed.filename, "custom-return.txt");
  assert.equal(parsed.buffer.toString("utf8"), content);

  const chunks = chunkPolicyMarkdown(parsed.filename, parsed.buffer.toString("utf8"));
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].doc, "custom-return");
  assert.equal(chunks[0].section, "Overview");
  assert.ok(chunks[0].content.includes("Orders can be returned within 7 days"));
});
