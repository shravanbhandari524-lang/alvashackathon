import { ApiError } from "../errors.js";
import {
  INITIAL_MOCK_APPROVALS,
  INITIAL_MOCK_AUDIT,
  INITIAL_MOCK_COMPLAINTS,
  INITIAL_MOCK_METRICS,
  INITIAL_MOCK_ORDERS,
  INITIAL_MOCK_PRODUCTS,
  INITIAL_MOCK_RETURNS,
} from "./data.js";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function delay(ms = 200) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const state = {
  products: clone(INITIAL_MOCK_PRODUCTS).map((p) => ({
    ...p,
    category: p.category || (/rice|salt|oil|dal/i.test(p.name) ? "Groceries" : "Stationery"),
    aliases: p.aliases || [],
  })),
  orders: clone(INITIAL_MOCK_ORDERS),
  complaints: clone(INITIAL_MOCK_COMPLAINTS),
  returns: clone(INITIAL_MOCK_RETURNS),
  approvals: clone(INITIAL_MOCK_APPROVALS),
  metrics: clone(INITIAL_MOCK_METRICS),
  audit: clone(INITIAL_MOCK_AUDIT),
  notifications: [
    {
      id: "notif-mock-001",
      userId: "admin-vendora-001",
      type: "low_stock",
      title: "Low Stock: Camlin Permanent Marker",
      body: "Camlin Permanent Marker Black (Box of 10) is down to 8 units.",
      link: "/dashboard?tab=alerts",
      readAt: null,
      createdAt: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
    },
    {
      id: "notif-mock-002",
      userId: "cust-meena-001",
      type: "order_paid",
      title: "Order Paid — Invoice Ready",
      body: "Payment verified for your wholesale order. Tax invoice is ready.",
      link: "/orders",
      readAt: null,
      createdAt: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
    },
  ],
  pushSubscriptions: [],
  summaryHistory: [],
  policies: [],
  adminChatHistory: {},
  customerChatHistory: {},
  forcedError: null,
  simulateStreamFailure: false,
};

function toIstDateString(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function filterMockByRange(rows, from, to) {
  if (!from && !to) return rows;
  const f = from || to;
  const t = to || from;
  return rows.filter((r) => {
    const key = toIstDateString(r.createdAt || r.timestamp);
    return key ? key >= f && key <= t : true;
  });
}

export function setMockStreamFailure(enabled) {
  state.simulateStreamFailure = Boolean(enabled);
}

export function isMockStreamFailure() {
  return state.simulateStreamFailure;
}

export function setMockError(errorSpec) {
  state.forcedError = errorSpec
    ? new ApiError(
        errorSpec.code || "MOCK_ERROR",
        errorSpec.message || "Simulated API failure.",
        errorSpec.status || 503
      )
    : null;
}

export async function mockGetAuthMe(identity) {
  await delay(60);
  const role = identity?.role === "admin" ? "admin" : "customer";
  return {
    id: identity?.userId || "cust-1",
    email: role === "admin" ? "owner@vendora.ai" : "buyer@example.test",
    name: role === "admin" ? "Vendora Owner" : "Demo Buyer",
    businessName: role === "admin" ? "Vendora AI" : "Demo Kirana Store",
    role,
    hasPassword: true,
    googleLinked: false,
  };
}

export async function mockLoginWithPassword({ email }) {
  await delay(80);
  const isAdmin = String(email || "").toLowerCase().includes("owner") ||
    String(email || "").toLowerCase().includes("admin");
  const user = {
    id: isAdmin ? "admin-1" : "cust-1",
    email: String(email || "buyer@example.test").toLowerCase(),
    name: isAdmin ? "Vendora Owner" : "Demo Buyer",
    businessName: isAdmin ? "Vendora AI" : "Demo Kirana Store",
    role: isAdmin ? "admin" : "customer",
    hasPassword: true,
    googleLinked: false,
  };
  return { token: `mock-jwt-${user.role}`, user };
}

export async function mockSignupWithPassword({ ownerName, businessName, email }) {
  await delay(80);
  return {
    token: "mock-jwt-customer",
    user: {
      id: "cust-1",
      email: String(email || "buyer@example.test").toLowerCase(),
      name: ownerName || "Demo Buyer",
      businessName: businessName || ownerName || "Demo Store",
      role: "customer",
      hasPassword: true,
      googleLinked: false,
    },
  };
}

export async function mockUpdatePassword() {
  await delay(80);
  return {
    ok: true,
    hasPassword: true,
    message: "Password updated successfully.",
  };
}

function maybeThrowForcedError() {
  if (state.forcedError) {
    const err = state.forcedError;
    state.forcedError = null;
    throw err;
  }
}

function assertAdmin(identity) {
  if (!identity || identity.role !== "admin") {
    throw new ApiError("FORBIDDEN", "Admin role is required for this operation.", 403);
  }
}

function recordMockAudit(identity, action, inputSummary, outputSummary, status = "success") {
  const entry = {
    id: `AUD-${Math.floor(1000 + Math.random() * 9000)}`,
    timestamp: new Date().toISOString(),
    actor: identity?.userId || "unknown",
    role: identity?.role || "customer",
    action,
    inputSummary,
    outputSummary,
    status,
  };
  state.audit.unshift(entry);
  return entry;
}

function recordMockChatTurn(identity, text, response) {
  const role = identity?.role === "admin" ? "admin" : "customer";
  const bucket = role === "admin" ? state.adminChatHistory : state.customerChatHistory;
  const userId = identity?.userId || role;
  const sid = response?.sessionId;
  if (!sid) return;
  const existing = bucket[sid] || {
    sessionId: sid,
    userId,
    role,
    title: text.slice(0, 60),
    messages: [],
    updatedAt: new Date().toISOString(),
  };
  const nowUser = new Date().toISOString();
  const nowBot = new Date(Date.now() + 1).toISOString();
  existing.messages.push(
    {
      id: `u-${existing.messages.length + 1}`,
      sender: "user",
      text,
      steps: [],
      pendingApproval: null,
      paymentRequest: null,
      attachments: [],
      createdAt: nowUser,
    },
    {
      id: `a-${existing.messages.length + 2}`,
      sender: "assistant",
      text: response.reply || "",
      steps: response.steps || [],
      pendingApproval: response.pendingApproval || null,
      paymentRequest: response.paymentRequest || null,
      attachments: response.attachments || [],
      createdAt: nowBot,
    }
  );
  existing.updatedAt = nowBot;
  bucket[sid] = existing;
}

export async function mockGetChatSessions(identity, { limit = 25 } = {}) {
  await delay(100);
  maybeThrowForcedError();
  const role = identity?.role === "admin" ? "admin" : "customer";
  const bucket = role === "admin" ? state.adminChatHistory : state.customerChatHistory;
  const userId = identity?.userId || role;
  return Object.values(bucket)
    .filter((s) => s.userId === userId && s.role === role)
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))
    .slice(0, limit)
    .map((s) => ({
      sessionId: s.sessionId,
      role: s.role,
      title: s.title || "Chat session",
      lastMessage: (s.messages.at(-1)?.text || "").slice(0, 64),
      messageCount: s.messages.length,
      updatedAt: s.updatedAt,
    }));
}

export async function mockGetChatSessionHistory(sessionId, identity) {
  await delay(100);
  maybeThrowForcedError();
  const role = identity?.role === "admin" ? "admin" : "customer";
  const bucket = role === "admin" ? state.adminChatHistory : state.customerChatHistory;
  const otherBucket = role === "admin" ? state.customerChatHistory : state.adminChatHistory;
  const userId = identity?.userId || role;
  if (otherBucket[sessionId]) {
    throw new ApiError("FORBIDDEN", "You do not have access to this chat session.", 403);
  }
  const sess = bucket[sessionId];
  if (!sess) {
    throw new ApiError("CHAT_SESSION_NOT_FOUND", "Chat session not found.", 404);
  }
  if (sess.userId !== userId || sess.role !== role) {
    throw new ApiError("FORBIDDEN", "You do not have access to this chat session.", 403);
  }
  return { sessionId: sess.sessionId, role: sess.role, messages: sess.messages };
}

export async function mockSendChatMessage({ sessionId, message }, identity) {
  const response = await generateMockChatResponse({ sessionId, message }, identity);
  recordMockChatTurn(identity, String(message || "").trim(), response);
  return response;
}

async function generateMockChatResponse({ sessionId, message }, identity) {
  await delay(240);
  maybeThrowForcedError();

  const text = String(message || "").trim();
  if (!text) {
    throw new ApiError("VALIDATION_ERROR", "Message cannot be empty.", 400);
  }

  if (text.toLowerCase().includes("simulate error") || text.toLowerCase() === "/error") {
    throw new ApiError(
      "MOCK_CHAT_ERROR",
      "Simulated Vendora AI timeout/error. Please retry or check service status.",
      503
    );
  }

  const now = new Date().toISOString();
  const activeSession = sessionId || `sess-${identity.role}-${Date.now()}`;
  const lower = text.toLowerCase();

  if (identity.role === "admin") {
    if (lower.includes("restock")) {
      const approval =
        state.approvals.find((a) => a.status === "pending" && a.kind === "bulk_restock") ||
        state.approvals.find((a) => a.status === "pending") ||
        null;
      recordMockAudit(
        identity,
        "admin_chat_restock",
        text.slice(0, 80),
        "Prepared restock approval request"
      );
      return {
        sessionId: activeSession,
        reply:
          "Bulk restock requests require owner confirmation. I have queued the restock request in the Approvals queue for your sign-off.",
        steps: [
          {
            type: "tool_call",
            name: "lookup_products_sql",
            summary: "Matched Basmati Rice Classic 5kg (current stock: 18)",
            at: now,
          },
          {
            type: "action",
            name: "queue_restock_approval",
            summary: "Queued bulk_restock for explicit owner approval",
            at: now,
          },
        ],
        pendingApproval: approval,
        paymentRequest: null,
        attachments: [],
      };
    }

    if (lower.includes("low") || lower.includes("stock")) {
      const lowItems = state.products
        .filter((p) => !p.deleted && p.stock <= p.lowStockThreshold)
        .map((p) => `${p.name} (${p.stock} left)`)
        .join(", ");
      recordMockAudit(identity, "admin_chat_alerts", text.slice(0, 80), "Listed low-stock items");
      return {
        sessionId: activeSession,
        reply: lowItems
          ? `Low-stock and out-of-stock items right now: ${lowItems}.`
          : "All active catalog items are above their low-stock thresholds.",
        steps: [
          {
            type: "tool_call",
            name: "get_low_stock_alerts",
            summary: "Checked active catalog stock vs thresholds",
            at: now,
          },
        ],
        pendingApproval: null,
        paymentRequest: null,
        attachments: [],
      };
    }

    if (lower.includes("complaint")) {
      const openComplaints = state.complaints.filter((c) => c.status === "open");
      const summaryText = openComplaints.length
        ? openComplaints.map((c) => `${c.id} (${c.orderId}): ${c.subject}`).join("; ")
        : "No open customer complaints right now.";
      recordMockAudit(
        identity,
        "admin_chat_complaints",
        text.slice(0, 80),
        `Found ${openComplaints.length} open complaints`
      );
      return {
        sessionId: activeSession,
        reply: `Open complaints (${openComplaints.length}): ${summaryText}`,
        steps: [
          {
            type: "tool_call",
            name: "list_open_complaints",
            summary: `Fetched ${openComplaints.length} open complaints`,
            at: now,
          },
        ],
        pendingApproval: null,
        paymentRequest: null,
        attachments: [],
      };
    }

    const paidRevenue = state.orders
      .filter((o) => o.paymentStatus === "paid")
      .reduce((sum, o) => sum + o.totalAmount, 0);
    const pendingOrdersCount = state.orders.filter(
      (o) => o.paymentStatus === "pending"
    ).length;
    const lowCount = state.products.filter(
      (p) => !p.deleted && p.stock <= p.lowStockThreshold
    ).length;
    const pendingApr = state.approvals.find((a) => a.status === "pending") || null;

    recordMockAudit(identity, "admin_chat", text.slice(0, 80), "Returned admin copilot response");
    return {
      sessionId: activeSession,
      reply: `Today's summary: ${state.orders.length} orders (INR ${paidRevenue} paid revenue), ${pendingOrdersCount} pending payments, and ${lowCount} low-stock/out-of-stock SKUs.${
        pendingApr ? ` Pending owner approval ${pendingApr.id} (${pendingApr.kind}) is waiting for review.` : ""
      }`,
      steps: [
        {
          type: "tool_call",
          name: "get_daily_summary",
          summary: "Fetched orders, revenue, and pending payments for today",
          at: now,
        },
        {
          type: "tool_call",
          name: "get_low_stock_alerts",
          summary: `Found ${lowCount} items at or below threshold`,
          at: now,
        },
      ],
      pendingApproval: pendingApr,
      paymentRequest: null,
      attachments: [],
    };
  }

  if (
    lower.includes("return") ||
    lower.includes("cancel") ||
    lower.includes("damaged") ||
    lower.includes("complaint") ||
    lower.includes("kharab") ||
    lower.includes("रिटर्न")
  ) {
    const approval = {
      id: "APR-201",
      kind: "return_request",
      details: {
        orderId: "ORD-1001",
        item: "Classmate A4 Notebook 180p (Pack of 6)",
        reason: text,
        amount: 310,
      },
    };
    recordMockAudit(identity, "customer_chat_return", text.slice(0, 80), "Escalated return to owner");
    return {
      sessionId: activeSession,
      reply:
        "I checked our return policy for damaged stationery items. Since the order is already delivered, I have logged your reason and escalated return request APR-201 (INR 310) for owner approval.",
      steps: [
        {
          type: "rag_lookup",
          name: "policy_hybrid_search",
          summary: "Matched Returns & Damaged Goods Policy section 2.1",
          at: now,
        },
        {
          type: "action",
          name: "escalate_return_approval",
          summary: "Created approval APR-201 for owner review",
          at: now,
        },
      ],
      pendingApproval: approval,
      paymentRequest: null,
      attachments: [],
    };
  }

  if (
    lower.includes("status") ||
    lower.includes("invoice") ||
    lower.includes("bill") ||
    lower.includes("बिल") ||
    lower.includes("ord-1001")
  ) {
    const paidOrder =
      state.orders.find((o) => o.userId === identity.userId && o.paymentStatus === "paid") ||
      state.orders[0];

    recordMockAudit(identity, "customer_chat_status", text.slice(0, 80), `Checked status & invoice for ${paidOrder.id}`);
    return {
      sessionId: activeSession,
      reply: `Order ${paidOrder.id} is confirmed and payment is marked paid (INR ${paidOrder.totalAmount}). You can download your GST invoice below.`,
      steps: [
        {
          type: "tool_call",
          name: "get_order_status",
          summary: `Fetched order ${paidOrder.id} scoped to ${identity.userId}`,
          at: now,
        },
      ],
      pendingApproval: null,
      paymentRequest: null,
      attachments: [
        {
          type: "invoice",
          label: `Invoice_${paidOrder.id}.pdf`,
          url: `/api/invoices/${paidOrder.id}`,
        },
      ],
    };
  }

  if (
    lower.includes("pay") ||
    lower.includes("order") ||
    lower.includes("rice") ||
    lower.includes("confirm") ||
    lower.includes("bhej") ||
    lower.includes("चावल") ||
    lower.includes("भेज")
  ) {
    const pendingOrder =
      state.orders.find((o) => o.userId === identity.userId && o.paymentStatus === "pending") ||
      state.orders.find((o) => o.userId === identity.userId) ||
      state.orders[0];

    recordMockAudit(identity, "customer_chat_order", text.slice(0, 80), `Prepared payment for ${pendingOrder.id}`);
    const isHindiOrHinglish =
      lower.includes("bhej") ||
      lower.includes("aur") ||
      lower.includes("चावल") ||
      lower.includes("भेज");

    return {
      sessionId: activeSession,
      reply: isHindiOrHinglish
        ? `जी बिल्कुल! Order ${pendingOrder.id} ready hai — total INR ${pendingOrder.totalAmount} (locked rate). Payment complete karne ke liye neeche Pay now click karein.`
        : `Order ${pendingOrder.id} is confirmed at locked prices totaling INR ${pendingOrder.totalAmount}. Complete payment below to generate your invoice.`,
      steps: [
        {
          type: "tool_call",
          name: "lookup_products_sql",
          summary: "Verified live stock and locked unit prices in INR",
          at: now,
        },
        {
          type: "action",
          name: "prepare_payment_request",
          summary: `Prepared payment request for ${pendingOrder.id}`,
          at: now,
        },
      ],
      pendingApproval: null,
      paymentRequest: {
        orderId: pendingOrder.id,
        amount: pendingOrder.totalAmount,
        currency: "INR",
      },
      attachments: [],
    };
  }

  if (
    lower.includes("rate") ||
    lower.includes("price") ||
    lower.includes("stock") ||
    lower.includes("salt") ||
    lower.includes("pencil") ||
    lower.includes("notebook") ||
    lower.includes("नमक")
  ) {
    const salt = state.products.find((p) => p.id === "prod-007");
    const pencil = state.products.find((p) => p.id === "prod-001");
    recordMockAudit(identity, "customer_chat_catalog", text.slice(0, 80), "Checked SQL catalog prices & stock");
    return {
      sessionId: activeSession,
      reply: `Live stock & wholesale rates: ${salt.name} is INR ${salt.unitPrice} (${salt.stock} in stock), and ${pencil.name} is INR ${pencil.unitPrice} (${pencil.stock} in stock). Batayein kitna quantity order karna hai?`,
      steps: [
        {
          type: "tool_call",
          name: "lookup_products_sql",
          summary: "Queried live product prices and current stock from SQL",
          at: now,
        },
      ],
      pendingApproval: null,
      paymentRequest: null,
      attachments: [],
    };
  }

  recordMockAudit(identity, "customer_chat", text.slice(0, 80), "Returned normal copilot reply");
  return {
    sessionId: activeSession,
    reply:
      "Namaste! Main Vendora AI hoon. Aap items order kar sakte hain, rate/stock pooch sakte hain, order status check kar sakte hain, ya return/complaint log kar sakte hain.",
    steps: [
      {
        type: "intake",
        name: "classify_intent",
        summary: "Identified general customer inquiry (English / Hinglish / हिंदी supported)",
        at: now,
      },
    ],
    pendingApproval: null,
    paymentRequest: null,
    attachments: [],
  };
}

export async function mockGetProducts(query = "") {
  await delay(160);
  maybeThrowForcedError();

  const q = String(query || "").trim().toLowerCase();
  if (q === "error") {
    throw new ApiError(
      "MOCK_PRODUCT_ERROR",
      "Simulated product catalog error. Please try again.",
      503
    );
  }

  return state.products
    .filter((p) => !p.deleted)
    .filter((p) => (!q ? true : p.name.toLowerCase().includes(q)))
    .map((p) => ({
      id: p.id,
      name: p.name,
      unitPrice: p.unitPrice,
      stock: p.stock,
      inStock: p.stock > 0,
    }));
}

export async function mockGetOrders(identity, { from, to } = {}) {
  await delay(180);
  maybeThrowForcedError();

  const scoped =
    identity.role === "admin"
      ? state.orders.filter((o) => !o.archivedAt)
      : state.orders.filter((o) => o.userId === identity.userId && !o.archivedAt);
  return clone(filterMockByRange(scoped, from, to));
}

export async function mockGetOrderById(id, identity) {
  await delay(150);
  maybeThrowForcedError();

  const order = state.orders.find((o) => o.id === id);
  if (!order || (identity.role !== "admin" && order.userId !== identity.userId)) {
    throw new ApiError("ORDER_NOT_FOUND", `Order ${id} was not found.`, 404);
  }
  return clone(order);
}

export async function mockCreatePayment({ orderId }, identity) {
  await delay(200);
  maybeThrowForcedError();

  const order = state.orders.find((o) => o.id === orderId);
  if (!order || (identity.role !== "admin" && order.userId !== identity.userId)) {
    throw new ApiError("ORDER_NOT_FOUND", `Order ${orderId} was not found.`, 404);
  }

  return {
    razorpayOrderId: `rzp_order_mock_${order.id}`,
    amount: order.totalAmount * 100,
    currency: order.currency || "INR",
    keyId: "rzp_test_mock_key_id",
  };
}

export async function mockVerifyPayment(payload, identity) {
  await delay(220);
  maybeThrowForcedError();

  const rawId = String(payload?.razorpay_order_id || "").replace("rzp_order_mock_", "");
  const order =
    state.orders.find((o) => o.id === rawId) ||
    state.orders.find((o) => o.userId === identity.userId && o.paymentStatus === "pending");

  if (!order) {
    throw new ApiError("PAYMENT_VERIFY_FAILED", "Matching order not found for payment verification.", 404);
  }

  if (order.paymentStatus !== "paid") {
    order.paymentStatus = "paid";
    order.status = "confirmed";
    order.invoiceUrl = `/api/invoices/${order.id}`;
    recordMockAudit(
      identity,
      "verify_payment",
      `order=${order.id}, payment=${payload?.razorpay_payment_id || "mock_pay"}`,
      `Marked ${order.id} as paid`
    );
  }

  return {
    status: "paid",
    orderId: order.id,
    invoiceUrl: order.invoiceUrl,
  };
}

export async function mockDownloadInvoice(orderId, identity) {
  await delay(150);
  maybeThrowForcedError();

  const order = state.orders.find((o) => o.id === orderId);
  if (!order) {
    throw new ApiError("INVOICE_NOT_FOUND", `Invoice for ${orderId} was not found.`, 404);
  }
  if (identity.role !== "admin" && order.userId !== identity.userId) {
    throw new ApiError(
      "FORBIDDEN",
      "You do not have permission to download this invoice.",
      403
    );
  }
  if (order.paymentStatus !== "paid") {
    throw new ApiError(
      "INVOICE_NOT_FOUND",
      `Invoice for ${orderId} is only available after payment is verified.`,
      404
    );
  }

  const lines = [
    `Vendora AI - Tax Invoice (Mock)`,
    `Order: ${order.id}`,
    `Customer: ${order.customerName}`,
    `Payment Status: ${order.paymentStatus}`,
    `Total: INR ${order.totalAmount}`,
  ].join("\n");

  const blob = new Blob([lines], { type: "application/pdf" });
  return {
    blob,
    filename: `invoice-${order.id}.pdf`,
  };
}

export async function mockGetAdminProducts(identity, { deleted = false } = {}) {
  await delay(180);
  maybeThrowForcedError();
  assertAdmin(identity);

  return clone(
    state.products.filter((p) => (deleted ? Boolean(p.deleted) : !p.deleted)),
  );
}

export async function mockCreateAdminProduct(payload, identity) {
  await delay(200);
  maybeThrowForcedError();
  assertAdmin(identity);

  const name = String(payload?.name || "").trim();
  if (!name) {
    throw new ApiError("VALIDATION_ERROR", "Product name is required.", 400);
  }
  if (name.toLowerCase().includes("fail")) {
    throw new ApiError(
      "MOCK_PRODUCT_ERROR",
      "Simulated product creation error. Item was not added.",
      500
    );
  }

  const unitPrice = Number(payload.unitPrice);
  const stock = Number(payload.stock ?? 0);
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    throw new ApiError("VALIDATION_ERROR", "Unit price must be 0 or greater.", 400);
  }
  if (!Number.isInteger(stock) || stock < 0) {
    throw new ApiError("VALIDATION_ERROR", "Initial stock must be a non-negative integer.", 400);
  }

  const created = {
    id: `prod-${String(state.products.length + 1).padStart(3, "0")}`,
    name,
    unit: String(payload.unit || "unit").trim() || "unit",
    unitPrice,
    stock,
    inStock: stock > 0,
    lowStockThreshold: Number(payload.lowStockThreshold || 10),
    deleted: false,
  };
  state.products.unshift(created);
  recordMockAudit(identity, "create_product", created.name, `Created ${created.id} at INR ${created.unitPrice}`);
  return clone(created);
}

export async function mockUpdateAdminProduct(id, patch, identity) {
  await delay(180);
  maybeThrowForcedError();
  assertAdmin(identity);

  const product = state.products.find((p) => p.id === id && !p.deleted);
  if (!product) {
    throw new ApiError("NOT_FOUND", `Product ${id} not found.`, 404);
  }

  if (patch.name !== undefined) {
    const nextName = String(patch.name).trim();
    if (!nextName) {
      throw new ApiError("VALIDATION_ERROR", "Product name cannot be empty.", 400);
    }
    if (nextName.toLowerCase().includes("fail")) {
      throw new ApiError(
        "MOCK_PRODUCT_ERROR",
        "Simulated product update error. Changes were not saved.",
        500
      );
    }
  }

  if (patch.unitPrice !== undefined) {
    const nextPrice = Number(patch.unitPrice);
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      throw new ApiError("VALIDATION_ERROR", "Unit price must be 0 or greater.", 400);
    }
    product.unitPrice = nextPrice;
  }

  if (patch.name !== undefined) product.name = String(patch.name).trim();
  if (patch.category !== undefined) product.category = patch.category || null;
  if (patch.unit !== undefined) product.unit = String(patch.unit).trim() || product.unit;
  if (patch.lowStockThreshold !== undefined) {
    product.lowStockThreshold = Number(patch.lowStockThreshold);
  }
  if (Array.isArray(patch.aliases)) product.aliases = patch.aliases;
  if (patch.stock !== undefined) {
    product.stock = Number(patch.stock);
    product.inStock = product.stock > 0;
  }
  recordMockAudit(identity, "update_product", id, `Updated ${product.name}`);
  return clone(product);
}

export async function mockRestoreAdminProduct(id, identity) {
  await delay(160);
  maybeThrowForcedError();
  assertAdmin(identity);
  const product = state.products.find((p) => p.id === id);
  if (!product) {
    throw new ApiError("NOT_FOUND", `Product ${id} not found.`, 404);
  }
  product.deleted = false;
  recordMockAudit(identity, "restore_product", id, `Restored ${product.name}`);
  return clone(product);
}

export async function mockBulkAdminProducts({ ids = [], action, value, confirmed }, identity) {
  await delay(180);
  maybeThrowForcedError();
  assertAdmin(identity);
  if (confirmed !== true) {
    throw new ApiError("CONFIRMATION_REQUIRED", "Bulk action requires confirmed: true", 400);
  }
  let updatedCount = 0;
  for (const id of ids) {
    const prod = state.products.find((p) => p.id === id && !p.deleted);
    if (!prod) continue;
    if (action === "restock") {
      prod.stock += Number(value || 0);
      prod.inStock = prod.stock > 0;
    } else if (action === "set_threshold") {
      prod.lowStockThreshold = Number(value || 0);
    } else if (action === "soft_delete") {
      prod.deleted = true;
    }
    updatedCount++;
  }
  return { action, updatedCount, failedCount: ids.length - updatedCount, updatedIds: ids, failures: [] };
}

export async function mockDeleteAdminProduct(id, identity) {
  await delay(180);
  maybeThrowForcedError();
  assertAdmin(identity);

  const product = state.products.find((p) => p.id === id && !p.deleted);
  if (!product) {
    throw new ApiError("NOT_FOUND", `Product ${id} not found.`, 404);
  }

  product.deleted = true;
  recordMockAudit(identity, "soft_delete_product", id, `Soft deleted ${product.name}`);
  return { id: product.id, deleted: true };
}

export async function mockRestockProduct({ productId, quantity }, identity) {
  await delay(180);
  maybeThrowForcedError();
  assertAdmin(identity);

  const qty = Number(quantity);
  if (!productId || !Number.isInteger(qty) || qty <= 0) {
    throw new ApiError("VALIDATION_ERROR", "Positive integer restock quantity is required.", 400);
  }
  if (qty === 999) {
    throw new ApiError(
      "MOCK_RESTOCK_ERROR",
      "Simulated restock failure (quantity 999). Stock was not updated.",
      503
    );
  }

  const product = state.products.find((p) => p.id === productId && !p.deleted);
  if (!product) {
    throw new ApiError("NOT_FOUND", `Product ${productId} not found.`, 404);
  }

  product.stock += qty;
  product.inStock = product.stock > 0;
  recordMockAudit(identity, "restock_product", `${productId} +${qty}`, `New stock: ${product.stock}`);
  return clone(product);
}

export async function mockGetAdminAlerts(identity) {
  await delay(160);
  maybeThrowForcedError();
  assertAdmin(identity);

  return clone(
    state.products
      .filter((p) => !p.deleted && p.stock <= p.lowStockThreshold)
      .map((p) => ({
        productId: p.id,
        name: p.name,
        stock: p.stock,
        threshold: p.lowStockThreshold,
        severity: p.stock === 0 ? "out_of_stock" : "low_stock",
      }))
  );
}

export async function mockGetAdminComplaints(identity, { from, to } = {}) {
  await delay(160);
  maybeThrowForcedError();
  assertAdmin(identity);
  return clone(
    filterMockByRange(
      state.complaints.filter((c) => !c.archivedAt),
      from,
      to,
    ),
  );
}

export async function mockReplyToComplaint(id, { message }, identity) {
  await delay(180);
  maybeThrowForcedError();
  assertAdmin(identity);

  const trimmed = String(message || "").trim();
  if (!trimmed) {
    throw new ApiError("VALIDATION_ERROR", "Reply message cannot be empty.", 400);
  }
  if (trimmed.toLowerCase().includes("simulate error")) {
    throw new ApiError(
      "MOCK_REPLY_ERROR",
      "Simulated complaint reply failure. Reply was not sent.",
      503
    );
  }

  const complaint = state.complaints.find((c) => c.id === id);
  if (!complaint) {
    throw new ApiError("NOT_FOUND", `Complaint ${id} not found.`, 404);
  }

  complaint.replies.push({
    message: trimmed,
    at: new Date().toISOString(),
  });
  complaint.status = "replied";
  recordMockAudit(identity, "reply_complaint", id, "Owner replied to complaint");
  return clone(complaint);
}

export async function mockGetAdminReturns(identity, { from, to } = {}) {
  await delay(160);
  maybeThrowForcedError();
  assertAdmin(identity);
  return clone(
    filterMockByRange(
      state.returns.filter((r) => !r.archivedAt),
      from,
      to,
    ),
  );
}

export async function mockGetAdminApprovals(identity, { from, to } = {}) {
  await delay(160);
  maybeThrowForcedError();
  assertAdmin(identity);
  return clone(filterMockByRange(state.approvals, from, to));
}

export async function mockDecideApproval(id, { decision, note }, identity) {
  await delay(190);
  maybeThrowForcedError();
  assertAdmin(identity);

  if (decision !== "approve" && decision !== "reject") {
    throw new ApiError("VALIDATION_ERROR", "Decision must be 'approve' or 'reject'.", 400);
  }

  const trimmedNote = String(note || "").trim();
  if (decision === "reject" && !trimmedNote) {
    throw new ApiError("VALIDATION_ERROR", "A rejection note is required.", 400);
  }
  if (trimmedNote.toLowerCase().includes("simulate error")) {
    throw new ApiError(
      "MOCK_DECISION_ERROR",
      "Simulated approval decision error. Approval status was not changed.",
      503
    );
  }

  const approval = state.approvals.find((a) => a.id === id);
  if (!approval) {
    throw new ApiError("NOT_FOUND", `Approval ${id} not found.`, 404);
  }

  approval.status = decision === "approve" ? "approved" : "rejected";
  approval.note = trimmedNote;
  approval.decidedAt = new Date().toISOString();

  if (approval.kind === "return_request" && approval.details?.returnId) {
    const ret = state.returns.find((r) => r.id === approval.details.returnId);
    if (ret) {
      ret.status = approval.status;
    }
  }

  recordMockAudit(identity, "approval_decision", `${id}: ${decision}`, `Status -> ${approval.status}`);
  return clone(approval);
}

function getTodayISTDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const HISTORICAL_SUMMARIES = {
  "2026-12-03": {
    orders: 6,
    revenue: 6420,
    currency: "INR",
    complaints: 1,
    returns: 0,
    pendingPayments: 1,
    lowStock: 4,
  },
  "2026-12-02": {
    orders: 5,
    revenue: 4890,
    currency: "INR",
    complaints: 0,
    returns: 1,
    pendingPayments: 0,
    lowStock: 3,
  },
};

export async function mockGetAdminSummary(date = "", identity) {
  await delay(170);
  maybeThrowForcedError();
  assertAdmin(identity);

  const todayIST = getTodayISTDate();
  const targetDate = date || todayIST;

  if (targetDate !== todayIST) {
    const preset = HISTORICAL_SUMMARIES[targetDate];
    if (preset) {
      return { date: targetDate, ...clone(preset) };
    }
    const dayNum = Number(targetDate.slice(-2)) || 1;
    return {
      date: targetDate,
      orders: (dayNum % 5) + 1,
      revenue: ((dayNum % 5) + 1) * 850,
      currency: "INR",
      complaints: dayNum % 2,
      returns: dayNum % 3 === 0 ? 1 : 0,
      pendingPayments: dayNum % 2,
      lowStock: 3,
    };
  }

  const lowStockCount = state.products.filter(
    (p) => !p.deleted && p.stock <= p.lowStockThreshold
  ).length;
  const revenue = state.orders
    .filter((o) => o.paymentStatus === "paid")
    .reduce((sum, o) => sum + o.totalAmount, 0);

  return {
    date: targetDate,
    orders: state.orders.length,
    ordersCount: state.orders.length,
    paidOrdersCount: state.orders.filter((o) => o.paymentStatus === "paid").length,
    revenue,
    grossRevenue: revenue,
    refunds: 0,
    netRevenue: revenue,
    unitsSold: state.orders
      .filter((o) => o.paymentStatus === "paid")
      .reduce((sum, o) => sum + (o.items || []).reduce((s, i) => s + Number(i.quantity || 0), 0), 0),
    averageOrderValue: state.orders.length ? Math.round(revenue / state.orders.length) : 0,
    returnRate: 0,
    topProducts: state.products.slice(0, 5).map((p) => ({
      productId: p.id,
      name: p.name,
      units: 3,
      revenue: p.unitPrice * 3,
    })),
    currency: "INR",
    complaints: state.complaints.filter((c) => c.status === "open").length,
    returns: state.returns.filter((r) => r.status === "pending_owner_approval").length,
    pendingPayments: state.orders.filter((o) => o.paymentStatus === "pending").length,
    lowStock: lowStockCount,
  };
}

export async function mockGetAdminMetrics(identity) {
  await delay(150);
  maybeThrowForcedError();
  assertAdmin(identity);
  return clone(state.metrics);
}

export async function mockGetAdminAudit(limit = 50, identity, { from, to } = {}) {
  await delay(160);
  maybeThrowForcedError();
  assertAdmin(identity);
  return clone(filterMockByRange(state.audit, from, to).slice(0, Number(limit) || 50));
}

export async function mockGenerateAdminSummary({ date } = {}, identity) {
  assertAdmin(identity);
  const summary = await mockGetAdminSummary(date || "", identity);
  const entry = { date: summary.date, generatedAt: new Date().toISOString(), data: summary, ...summary };
  state.summaryHistory = [entry, ...state.summaryHistory.filter((h) => h.date !== entry.date)];
  return entry;
}

export async function mockGetAdminSummaryHistory({ from, to } = {}, identity) {
  assertAdmin(identity);
  if (state.summaryHistory.length === 0) {
    const today = await mockGetAdminSummary("", identity);
    state.summaryHistory.push({ date: today.date, generatedAt: new Date().toISOString(), data: today });
  }
  return clone(
    state.summaryHistory.filter((h) => (!from || h.date >= from) && (!to || h.date <= to)),
  );
}

export async function mockGetAdminAnalytics({ from, to } = {}, identity) {
  await delay(170);
  maybeThrowForcedError();
  assertAdmin(identity);
  const endDate = to || getTodayISTDate();
  const startDate = from || getTodayISTDate();
  const paidOrders = filterMockByRange(
    state.orders.filter((o) => o.paymentStatus === "paid" || o.paymentStatus === "refunded"),
    from,
    to,
  );
  const grossRevenue = paidOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const refunds = paidOrders.reduce((s, o) => s + Number(o.refundAmount || 0), 0);
  const netRevenue = grossRevenue - refunds;
  const unitsSold = paidOrders.reduce(
    (s, o) => s + (o.items || []).reduce((acc, i) => acc + Number(i.quantity || 0), 0),
    0,
  );
  return {
    range: { from: startDate, to: endDate, days: 1, groupBy: "day", timezone: "Asia/Kolkata" },
    orders: paidOrders.length,
    grossRevenue,
    refunds,
    netRevenue,
    unitsSold,
    averageOrderValue: paidOrders.length ? Math.round(grossRevenue / paidOrders.length) : 0,
    returnRate: unitsSold > 0 ? Number((1 / unitsSold).toFixed(4)) : 0,
    ordersWithReturnRate: paidOrders.length > 0 ? Number((1 / paidOrders.length).toFixed(4)) : 0,
    topProducts: state.products.slice(0, 5).map((p, idx) => ({
      productId: p.id,
      name: p.name,
      units: 5 - idx,
      revenue: p.unitPrice * (5 - idx),
    })),
    mostReturnedProducts: state.products.slice(0, 2).map((p) => ({
      productId: p.id,
      name: p.name,
      unitsReturned: 1,
      unitsSold: 4,
      returnRate: 0.25,
    })),
    series: [
      {
        date: startDate,
        orders: paidOrders.length,
        revenue: netRevenue,
        unitsSold,
      },
    ],
    currency: "INR",
  };
}

const mockNotifSubscribers = new Set();

function emitMockNotification(userId, type, title, body, link = "/dashboard") {
  const notif = {
    id: `notif-mock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    type,
    title,
    body,
    link,
    readAt: null,
    createdAt: new Date().toISOString(),
  };
  state.notifications.unshift(notif);
  for (const listener of mockNotifSubscribers) {
    try {
      listener(notif);
    } catch {}
  }
  return notif;
}

export async function mockGetNotifications({ unread = false, limit = 200 } = {}, identity) {
  await delay(100);
  const mine = state.notifications.filter((n) => n.userId === identity?.userId);
  const unreadCount = mine.filter((n) => !n.readAt).length;
  const filtered = unread ? mine.filter((n) => !n.readAt) : mine;
  return { notifications: clone(filtered.slice(0, limit)), unreadCount };
}

export async function mockMarkNotificationRead(id, identity) {
  const idx = state.notifications.findIndex(
    (item) => item.id === id && item.userId === identity?.userId,
  );
  if (idx === -1) throw new ApiError("NOT_FOUND", "Notification not found.", 404);
  const [removed] = state.notifications.splice(idx, 1);
  return { ...clone(removed), deleted: true, deletedId: removed.id };
}

export async function mockMarkAllNotificationsRead(identity) {
  const before = state.notifications.length;
  state.notifications = state.notifications.filter((n) => n.userId !== identity?.userId);
  const count = before - state.notifications.length;
  return { deletedCount: count, updatedCount: count };
}

export async function mockGetVapidPublicKey() {
  return { configured: false, publicKey: null };
}

export async function mockSubscribePush(sub, identity) {
  state.pushSubscriptions.push({ userId: identity?.userId, ...sub });
  return { subscribed: true, endpoint: sub?.endpoint };
}

export async function mockUnsubscribePush(endpoint, identity) {
  state.pushSubscriptions = state.pushSubscriptions.filter(
    (s) => !(s.userId === identity?.userId && s.endpoint === endpoint),
  );
  return { unsubscribed: true };
}

export function mockSubscribeUserNotifications({ onNotification, onOpen } = {}, identity) {
  const timer = setTimeout(() => {
    if (onOpen) onOpen();
  }, 50);
  const listener = (notif) => {
    if (!identity?.userId || notif.userId === identity.userId) {
      if (onNotification) onNotification(clone(notif));
    }
  };
  mockNotifSubscribers.add(listener);
  return () => {
    clearTimeout(timer);
    mockNotifSubscribers.delete(listener);
  };
}

export async function mockPreviewCleanup({ target, olderThanDays }, identity) {
  await delay(150);
  assertAdmin(identity);
  return {
    target,
    olderThanDays,
    count: target === "notifications" ? 1 : 2,
    sample: [{ id: "mock-sample-1", label: `Sample ${target} record`, createdAt: new Date(Date.now() - olderThanDays * 86400000).toISOString() }],
  };
}

export async function mockRunCleanup({ target, olderThanDays, confirmed }, identity) {
  await delay(180);
  assertAdmin(identity);
  if (confirmed !== true) {
    throw new ApiError("CONFIRMATION_REQUIRED", "Cleanup requires confirmed: true.", 400);
  }
  return {
    target,
    olderThanDays,
    count: target === "notifications" ? 1 : 2,
    action: target === "complaints_returns" ? "archived" : "deleted",
  };
}

export async function mockCreateManualOrder({ items, confirmed }, identity) {
  await delay(180);
  if (confirmed !== true) {
    throw new ApiError("CONFIRMATION_REQUIRED", "Order must be confirmed first.", 400);
  }
  const lockedItems = [];
  let subtotal = 0;
  for (const item of items || []) {
    const prod = state.products.find((p) => p.id === item.productId && !p.deleted);
    if (!prod) throw new ApiError("PRODUCT_NOT_FOUND", "Product not found.", 404);
    if (prod.stock < item.quantity) {
      throw new ApiError("INSUFFICIENT_STOCK", `Only ${prod.stock} left for ${prod.name}`, 409);
    }
    const lineTotal = Number((prod.unitPrice * item.quantity).toFixed(2));
    subtotal += lineTotal;
    lockedItems.push({
      productId: prod.id,
      productName: prod.name,
      name: prod.name,
      unit: prod.unit,
      quantity: item.quantity,
      unitPrice: prod.unitPrice,
      lineTotal,
    });
  }
  const gstAmount = Number((subtotal * 0.05).toFixed(2));
  const totalAmount = Number((subtotal + gstAmount).toFixed(2));
  const created = {
    id: `ORD-M-${Date.now()}`,
    userId: identity?.userId || "cust-meena-001",
    customerName: identity?.userId === "cust-kiran-002" ? "Kiran Stationery Mart" : "Meena Kirana Store",
    status: "pending_payment",
    paymentStatus: "pending",
    subtotal,
    gstAmount,
    totalAmount,
    currency: "INR",
    items: lockedItems,
    fulfillmentHistory: [],
    createdAt: new Date().toISOString(),
  };
  state.orders.unshift(created);
  return clone(created);
}

export async function mockGetCustomerComplaints(identity) {
  await delay(140);
  return clone(state.complaints.filter((c) => c.userId === identity?.userId || identity?.role === "admin"));
}

export async function mockCreateCustomerComplaint({ orderId, itemName, issue }, identity) {
  await delay(160);
  const created = {
    id: `cmp-mock-${Date.now()}`,
    orderId,
    userId: identity?.userId,
    customerName: "Customer",
    item: itemName,
    item_name: itemName,
    issue,
    status: "open",
    replies: [],
    createdAt: new Date().toISOString(),
  };
  state.complaints.unshift(created);
  return clone(created);
}

export async function mockGetCustomerReturns(identity) {
  await delay(140);
  return clone(state.returns.filter((r) => r.userId === identity?.userId || identity?.role === "admin"));
}

export async function mockCreateCustomerReturn({ orderId, itemName, reason, quantity = 1 }, identity) {
  await delay(160);
  const created = {
    id: `ret-mock-${Date.now()}`,
    orderId,
    userId: identity?.userId,
    kind: "return",
    item: itemName,
    quantity,
    reason,
    policyOutcome: "returns_refunds — Auto-Approval vs Owner Escalation",
    status: "pending_approval",
    createdAt: new Date().toISOString(),
  };
  state.returns.unshift(created);
  return { ...clone(created), policyCitation: created.policyOutcome, message: "Return escalated to owner." };
}

export async function mockCreateCustomerCancellation({ orderId, reason }, identity) {
  await delay(160);
  const order = state.orders.find((o) => o.id === orderId);
  const status = order?.paymentStatus === "paid" ? "pending_approval" : "auto_approved";
  if (order && status === "auto_approved") order.status = "cancelled";
  state.returns.unshift({
    id: `ret-mock-${Date.now()}`,
    orderId,
    userId: identity?.userId,
    kind: "cancellation",
    item: "Order cancellation",
    quantity: 1,
    reason,
    policyOutcome: "cancellation — Cancellation Before Dispatch",
    status,
    createdAt: new Date().toISOString(),
  });
  return {
    status,
    orderId,
    policyCitation: "cancellation — Cancellation Before Dispatch",
    message: status === "auto_approved" ? "Order cancelled automatically." : "Cancellation escalated to owner.",
  };
}

export async function mockGetAdminOrders(identity, { from, to, status } = {}) {
  await delay(160);
  assertAdmin(identity);
  const filtered = filterMockByRange(
    state.orders.filter((o) => !o.archivedAt),
    from,
    to,
  ).filter((o) =>
    status ? String(o.status || "").toLowerCase() === status.toLowerCase() : true,
  );
  return clone(filtered);
}

export async function mockSimulateAdminOrderPayment(id, identity) {
  await delay(180);
  assertAdmin(identity);
  const order = state.orders.find((o) => o.id === id);
  if (!order) throw new ApiError("ORDER_NOT_FOUND", "Order not found.", 404);
  if (order.paymentStatus === "paid") {
    throw new ApiError("ALREADY_PAID", "Order is already paid.", 409);
  }
  if (order.status !== "pending_payment") {
    throw new ApiError("ORDER_NOT_PAYABLE", "Only pending payment orders can be simulated.", 409);
  }
  order.paymentStatus = "paid";
  order.status = "paid";
  order.paidAt = new Date().toISOString();
  order.razorpayPaymentId = `pay_sim_${order.id.slice(0, 8)}`;
  order.invoiceNumber = `INV-SIM-${order.id.slice(0, 4).toUpperCase()}`;
  order.invoiceUrl = `/api/invoices/${order.id}`;
  recordMockAudit(identity, "simulate_payment", id, "Simulated Razorpay test payment");
  return { order: clone(order), invoiceUrl: order.invoiceUrl, invoiceNumber: order.invoiceNumber };
}

export async function mockDeleteAdminOrder(id, identity) {
  await delay(160);
  assertAdmin(identity);
  const idx = state.orders.findIndex((o) => o.id === id);
  if (idx === -1) throw new ApiError("ORDER_NOT_FOUND", "Order not found.", 404);
  const order = state.orders[idx];
  if (order.paymentStatus === "refunded" || order.status === "refunded") {
    throw new ApiError("REFUNDED_ORDER_PROTECTED", "Refunded orders cannot be deleted.", 409);
  }
  if (order.paymentStatus === "paid") {
    order.archivedAt = new Date().toISOString();
    recordMockAudit(identity, "archive_order", id, "Archived paid order from active list");
    return {
      ok: true,
      mode: "archived",
      orderId: id,
      archivedAt: order.archivedAt,
      message: "Paid order archived from active orders list (invoice & analytics preserved).",
    };
  }
  if (order.status === "cancelled" || order.status === "expired") {
    state.orders.splice(idx, 1);
    recordMockAudit(identity, "delete_order", id, "Permanently deleted cancelled order");
    return { ok: true, mode: "deleted", orderId: id, message: "Cancelled order deleted." };
  }
  throw new ApiError("INVALID_ORDER_STATE", "Only paid or cancelled orders can be deleted or archived.", 409);
}

export async function mockDeleteAdminComplaint(id, identity) {
  await delay(150);
  assertAdmin(identity);
  const complaint = state.complaints.find((c) => c.id === id);
  if (!complaint) throw new ApiError("COMPLAINT_NOT_FOUND", "Complaint not found.", 404);
  complaint.archivedAt = new Date().toISOString();
  recordMockAudit(identity, "archive_complaint", id, "Archived complaint from active list");
  return { ok: true, id, archivedAt: complaint.archivedAt };
}

export async function mockDeleteAdminReturn(id, identity) {
  await delay(150);
  assertAdmin(identity);
  const ret = state.returns.find((r) => r.id === id);
  if (!ret) throw new ApiError("RETURN_NOT_FOUND", "Return record not found.", 404);
  ret.archivedAt = new Date().toISOString();
  recordMockAudit(identity, "archive_return", id, "Archived return from active list");
  return { ok: true, id, archivedAt: ret.archivedAt };
}

export async function mockUpdateAdminOrderStatus(id, { status, note = "" }, identity) {
  await delay(160);
  assertAdmin(identity);
  const order = state.orders.find((o) => o.id === id);
  if (!order) throw new ApiError("ORDER_NOT_FOUND", "Order not found.", 404);
  if (order.paymentStatus !== "paid") {
    throw new ApiError("ORDER_NOT_PAID", "Only paid orders can advance fulfillment.", 409);
  }
  order.status = status;
  order.fulfillmentHistory = [
    ...(Array.isArray(order.fulfillmentHistory) ? order.fulfillmentHistory : []),
    { status, at: new Date().toISOString(), note: note || status, actor: identity?.userId || "admin" },
  ];
  return clone(order);
}

export async function mockSimulateAdminOrderDelivery(id, identity) {
  assertAdmin(identity);
  const steps = [];
  let latest;
  for (const st of ["processing", "dispatched", "delivered"]) {
    latest = await mockUpdateAdminOrderStatus(id, { status: st, note: `Simulated ${st}` }, identity);
    steps.push(st);
  }
  return { order: latest, simulatedSteps: steps };
}

const SIMULATED_STREAM_EVENTS = [
  {
    action: "lookup_products_sql",
    role: "customer",
    actor: "cust-meena-001",
    inputSummary: "query='Basmati Rice 5kg'",
    outputSummary: "Returned 1 SKU (INR 540, stock 18)",
    status: "success",
  },
  {
    action: "low_stock_check",
    role: "admin",
    actor: "admin-vendora-001",
    inputSummary: "threshold <= lowStockThreshold",
    outputSummary: "Flagged 5 SKUs needing restock",
    status: "pending_approval",
  },
  {
    action: "rag_policy_search",
    role: "customer",
    actor: "cust-kiran-002",
    inputSummary: "damaged notebook return policy",
    outputSummary: "Matched policy section 2.1 -> escalated",
    status: "escalated",
  },
  {
    action: "payment_webhook_check",
    role: "customer",
    actor: "razorpay_webhook",
    inputSummary: "verify signature for ORD-1002",
    outputSummary: "Awaiting customer UPI confirmation",
    status: "success",
  },
];

export function mockSubscribeAdminEvents({ onEvent, onError, onOpen }, identity) {
  if (!identity || identity.role !== "admin") {
    const err = new ApiError("FORBIDDEN", "Admin role is required for live audit stream.", 403);
    if (onError) onError(err);
    return () => {};
  }

  if (state.simulateStreamFailure) {
    const timer = setTimeout(() => {
      if (onError) {
        onError(
          new ApiError(
            "MOCK_STREAM_ERROR",
            "Simulated SSE connection failure. Reconnecting / falling back to polling.",
            503
          )
        );
      }
    }, 150);
    return () => clearTimeout(timer);
  }

  let closed = false;
  let seq = 0;
  if (onOpen) onOpen();

  const timer = setInterval(() => {
    if (closed) return;
    if (state.simulateStreamFailure) {
      if (onError) {
        onError(
          new ApiError("MOCK_STREAM_ERROR", "Simulated SSE stream drop.", 503)
        );
      }
      return;
    }
    const sample = SIMULATED_STREAM_EVENTS[seq % SIMULATED_STREAM_EVENTS.length];
    seq += 1;
    const entry = {
      id: `AUD-${Date.now()}-${seq}`,
      timestamp: new Date().toISOString(),
      actor: sample.actor,
      role: sample.role,
      action: sample.action,
      inputSummary: sample.inputSummary,
      outputSummary: sample.outputSummary,
      status: sample.status,
    };
    state.audit.unshift(entry);
    if (onEvent) onEvent(clone(entry));
  }, 4500);

  return () => {
    closed = true;
    clearInterval(timer);
  };
}

const POLICY_EXT_RE = /\.(pdf|txt|md)$/i;
const MAX_POLICY_BYTES = 5 * 1024 * 1024;

export async function mockListPolicies(identity) {
  await delay(120);
  assertAdmin(identity);
  maybeThrowForcedError();
  return {
    policies: clone(state.policies),
    note: null,
  };
}

export async function mockUploadPolicy(file, identity) {
  await delay(220);
  assertAdmin(identity);
  maybeThrowForcedError();
  if (!file || !file.name) {
    throw new ApiError("VALIDATION_ERROR", "Please select a policy file to upload.", 400);
  }
  if (!POLICY_EXT_RE.test(file.name)) {
    throw new ApiError("VALIDATION_ERROR", "Only .pdf, .txt, or .md policy files are supported.", 400);
  }
  if (Number(file.size || 0) > MAX_POLICY_BYTES) {
    throw new ApiError("VALIDATION_ERROR", "Policy file exceeds the 5 MB limit.", 400);
  }
  const record = {
    id: `pol-mock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name,
    size: Number(file.size || 0),
    uploadedAt: new Date().toISOString(),
    status: "Uploaded",
  };
  state.policies.unshift(record);
  recordMockAudit(
    identity,
    "admin:upload_policy",
    file.name,
    `Uploaded sample policy (${record.size} bytes)`
  );
  return {
    file: clone(record),
    note: null,
  };
}
