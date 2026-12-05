import { z } from "zod";
import { redactSecret } from "./config.js";
import { extractInvoiceOrderId } from "./format.js";

const REQUEST_TIMEOUT_MS = 25_000;
const RETRY_DELAY_MS = 350;

export const PendingApprovalSchema = z.object({
  id: z.string(),
  kind: z.string(),
  details: z.record(z.string(), z.any()).optional(),
});

export const PaymentRequestSchema = z.object({
  orderId: z.string(),
  amount: z.coerce.number().finite().nonnegative(),
  currency: z.string().optional().default("INR"),
});

export const AttachmentSchema = z.object({
  type: z.string(),
  label: z.string().optional().default("Attachment"),
  url: z.string(),
});

export const ChatResponseSchema = z.object({
  sessionId: z.string(),
  reply: z.string(),
  steps: z.array(z.any()).optional().default([]),
  pendingApproval: PendingApprovalSchema.nullable().optional().default(null),
  paymentRequest: PaymentRequestSchema.nullable().optional().default(null),
  attachments: z.array(AttachmentSchema).optional().default([]),
});

const AuthUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().nullable().optional(),
  name: z.string().optional(),
  businessName: z.string().nullable().optional(),
  role: z.enum(["customer", "admin"]),
});

const AuthResponseSchema = z.object({
  token: z.string().min(1),
  user: AuthUserSchema,
});

const ProductSchema = z.object({
  id: z.string(),
  name: z.string(),
  unitPrice: z.number().nullable().optional(),
  stock: z.coerce.number().default(0),
  inStock: z.boolean().optional().default(true),
});

const OrderItemSchema = z.object({
  productId: z.string().nullable().optional(),
  name: z.string().optional(),
  productName: z.string().optional(),
  unit: z.string().nullable().optional(),
  quantity: z.coerce.number().default(1),
  unitPrice: z.coerce.number().default(0),
  lineTotal: z.coerce.number().default(0),
});

const OrderSchema = z.object({
  id: z.string(),
  status: z.string(),
  paymentStatus: z.string().optional().default("pending"),
  totalAmount: z.coerce.number().default(0),
  currency: z.string().optional().default("INR"),
  invoiceUrl: z.string().nullable().optional(),
  refundStatus: z.string().nullable().optional(),
  refundAmount: z.coerce.number().nullable().optional(),
  fulfillmentHistory: z.array(z.record(z.string(), z.any())).optional().default([]),
  items: z.array(OrderItemSchema).optional().default([]),
  createdAt: z.string().optional(),
});

const PaymentCreateSchema = z.object({
  razorpayOrderId: z.string(),
  amount: z.coerce.number(),
  currency: z.string().optional().default("INR"),
  keyId: z.string().optional(),
});

const NotificationsListSchema = z.object({
  notifications: z.array(z.record(z.string(), z.any())).default([]),
  unreadCount: z.coerce.number().default(0),
});

function buildBearerHeaders(token, extra = {}) {
  return {
    ...extra,
    Authorization: `Bearer ${String(token)}`,
  };
}

function isNetworkFailure(err) {
  if (!err) return false;
  if (err.name === "AbortError" || err.name === "TimeoutError") return true;
  if (err instanceof TypeError) return true;
  const code = err?.cause?.code || err?.code || "";
  return ["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"].includes(
    code,
  );
}

async function fetchWithRetry(url, options, { timeoutMs = REQUEST_TIMEOUT_MS, logger = console } = {}) {
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("Request timed out")), timeoutMs);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      return response;
    } catch (err) {
      lastErr = err;
      const shouldRetry = attempt === 1 && isNetworkFailure(err);
      logger.warn(
        `[backendClient] network request error (attempt ${attempt}/2): ${redactSecret(err?.message || "unknown error")}`,
      );
      if (!shouldRetry) throw err;
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

function parseApiErrorMessage(rawJson, fallback) {
  return String(rawJson?.error?.message || rawJson?.message || fallback);
}

function buildMockOrders() {
  return [
    {
      id: "demo-ord-1001",
      status: "paid",
      paymentStatus: "paid",
      totalAmount: 1450,
      currency: "INR",
      invoiceUrl: "/api/invoices/demo-ord-1001",
      items: [
        { productName: "India Gate Basmati Rice", quantity: 2, unitPrice: 650, lineTotal: 1300 },
        { productName: "Tata Salt 1kg", quantity: 5, unitPrice: 30, lineTotal: 150 },
      ],
      fulfillmentHistory: [
        { status: "paid", note: "Razorpay test payment verified" },
        { status: "processing", note: "Packed at warehouse" },
      ],
      createdAt: new Date().toISOString(),
    },
    {
      id: "demo-ord-1002",
      status: "pending_payment",
      paymentStatus: "pending",
      totalAmount: 480,
      currency: "INR",
      invoiceUrl: null,
      items: [
        { productName: "Classmate Notebook Pack", quantity: 4, unitPrice: 120, lineTotal: 480 },
      ],
      fulfillmentHistory: [],
      createdAt: new Date().toISOString(),
    },
  ];
}

function buildMockProducts(query = "") {
  const all = [
    { id: "prd-mock-1", name: "Basmati Rice Classic 25kg", unitPrice: 2650, stock: 18, inStock: true },
    { id: "prd-mock-2", name: "Tata Salt 1kg", unitPrice: 28, stock: 140, inStock: true },
    { id: "prd-mock-3", name: "Classmate Notebook Pack", unitPrice: 120, stock: 45, inStock: true },
    { id: "prd-mock-4", name: "Kidney beans", unitPrice: 145, stock: 0, inStock: false },
  ];
  const q = String(query || "").trim().toLowerCase();
  if (!q) return all;
  return all.filter((p) => p.name.toLowerCase().includes(q));
}

function buildMockChatResponse(sessionId, message) {
  const lower = String(message || "").toLowerCase();

  if (/\b(invoice|bill|pdf|receipt)\b/.test(lower)) {
    return ChatResponseSchema.parse({
      sessionId,
      reply: "Yeh raha aapke paid order #demo-ord-1001 ka invoice PDF.",
      steps: [{ type: "lookup", name: "get_order", summary: "mock", at: new Date().toISOString() }],
      pendingApproval: null,
      paymentRequest: null,
      attachments: [
        {
          type: "invoice",
          label: "Download Invoice (demo-ord-1001)",
          url: "/api/invoices/demo-ord-1001",
        },
      ],
    });
  }

  if (/\b(return|refund|cancel|damaged|broken|complaint)\b/.test(lower)) {
    return ChatResponseSchema.parse({
      sessionId,
      reply:
        "Aapka return/cancellation request note kar liya hai. Policy check ke baad owner confirmation ke liye bhej diya gaya hai.",
      steps: [{ type: "action", name: "request_return", summary: "mock", at: new Date().toISOString() }],
      pendingApproval: {
        id: "apr-mock-1001",
        kind: "return_request",
        details: { orderId: "demo-ord-1001" },
      },
      paymentRequest: null,
      attachments: [],
    });
  }

  if (/\b(order|pay|payment|buy|rice|namak|salt|tea|bhej|khareed)\b/.test(lower)) {
    return ChatResponseSchema.parse({
      sessionId,
      reply:
        "Order summary: 2x India Gate Basmati Rice (₹650 each) + 5x Tata Salt 1kg (₹30 each).\nTotal: ₹1,450. Order #demo-ord-1001 create ho gaya hai — payment complete karein.",
      steps: [{ type: "action", name: "create_order", summary: "mock", at: new Date().toISOString() }],
      pendingApproval: null,
      paymentRequest: {
        orderId: "demo-ord-1001",
        amount: 1450,
        currency: "INR",
      },
      attachments: [],
    });
  }

  return ChatResponseSchema.parse({
    sessionId,
    reply:
      "Mock mode active hai. Aap prices/stock pooch sakte hain, naya order place kar sakte hain (e.g. '2 bag rice bhej do'), 'invoice' maang sakte hain, ya 'return' test kar sakte hain.",
    steps: [],
    pendingApproval: null,
    paymentRequest: null,
    attachments: [],
  });
}

function buildMockPdfBuffer(orderId) {
  const body = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R >> endobj
4 0 obj << /Length 55 >> stream
BT /F1 12 Tf 20 80 Td (Mock Invoice ${String(orderId).replace(/[^a-zA-Z0-9_-]/g, "")}) Tj ET
endstream endobj
trailer << /Root 1 0 R >>
%%EOF
`;
  return Buffer.from(body, "utf8");
}

export function createBackendClient(config, logger = console) {
  async function requestJson(pathWithQuery, { method = "GET", token, body, schema, label } = {}) {
    const url = `${config.backendBaseUrl}${pathWithQuery}`;
    try {
      const headers = buildBearerHeaders(
        token,
        body !== undefined ? { "Content-Type": "application/json" } : {},
      );
      const res = await fetchWithRetry(
        url,
        {
          method,
          headers,
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        },
        { logger },
      );

      const rawJson = await res.json().catch(() => ({}));
      if (!res.ok) {
        logger.warn(`[backendClient] ${label || `${method} ${pathWithQuery}`} failed HTTP ${res.status}`);
        return {
          ok: false,
          status: res.status,
          code:
            res.status === 401
              ? "UNAUTHORIZED"
              : res.status === 403
                ? "FORBIDDEN"
                : res.status === 404
                  ? "NOT_FOUND"
                  : res.status === 409
                    ? "CONFLICT"
                    : res.status === 429
                      ? "RATE_LIMITED"
                      : "BACKEND_ERROR",
          message: parseApiErrorMessage(rawJson, `Request failed (${res.status}).`),
        };
      }

      if (schema) {
        const parsed = schema.safeParse(rawJson);
        if (!parsed.success) {
          logger.warn(`[backendClient] ${label || pathWithQuery} failed Zod validation`);
          return { ok: false, code: "INVALID_RESPONSE", message: "Unexpected response from backend." };
        }
        return { ok: true, data: parsed.data };
      }

      return { ok: true, data: rawJson };
    } catch (err) {
      logger.error(
        `[backendClient] ${label || pathWithQuery} error: ${redactSecret(err?.message || "unknown", config.telegramBotToken)}`,
      );
      return { ok: false, code: "NETWORK_ERROR", message: "Could not reach backend right now." };
    }
  }

  return {
    async loginCustomer({ email, password }) {
      const normEmail = String(email || "").trim().toLowerCase();
      const plainPassword = String(password || "");
      if (!normEmail || !plainPassword) {
        return { ok: false, code: "VALIDATION_ERROR", message: "Email and password are required." };
      }

      if (config.botMock) {
        if (normEmail.includes("admin") || normEmail === "owner@ashatraders.in") {
          return {
            ok: false,
            code: "ADMIN_FORBIDDEN",
            message: "Admin accounts cannot be used on Telegram. Only customer accounts are allowed.",
          };
        }
        return {
          ok: true,
          mode: "mock",
          token: "mock-customer-jwt",
          user: {
            id: "43ed05df-6a6f-4186-800f-8412190bc6d9",
            email: normEmail,
            name: normEmail.split("@")[0] || "Customer",
            businessName: "Demo Customer Store",
            role: "customer",
          },
        };
      }

      const url = `${config.backendBaseUrl}/api/auth/login`;
      try {
        const res = await fetchWithRetry(
          url,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: normEmail, password: plainPassword }),
          },
          { logger },
        );

        const rawJson = await res.json().catch(() => ({}));
        if (!res.ok) {
          logger.warn(`[backendClient] POST /api/auth/login failed with HTTP ${res.status}`);
          return {
            ok: false,
            status: res.status,
            code: res.status === 401 ? "INVALID_CREDENTIALS" : res.status === 429 ? "RATE_LIMITED" : "AUTH_ERROR",
            message: parseApiErrorMessage(rawJson, "Invalid email or password."),
          };
        }

        const parsed = AuthResponseSchema.safeParse(rawJson);
        if (!parsed.success) {
          return { ok: false, code: "INVALID_RESPONSE", message: "Unexpected login response from backend." };
        }

        if (parsed.data.user.role !== "customer") {
          logger.warn("[backendClient] Rejected non-customer login attempt on Telegram");
          return {
            ok: false,
            code: "ADMIN_FORBIDDEN",
            message: "Admin accounts cannot be used on Telegram. Please use a customer account.",
          };
        }

        return { ok: true, mode: "live", ...parsed.data };
      } catch (err) {
        logger.error(
          `[backendClient] loginCustomer error: ${redactSecret(err?.message || "request failed", config.telegramBotToken)}`,
        );
        return {
          ok: false,
          code: "NETWORK_ERROR",
          message: "Unable to reach backend to sign in right now.",
        };
      }
    },

    async signupCustomer({ ownerName, businessName, email, password }) {
      const cleanName = String(ownerName || "").trim();
      const cleanBiz = String(businessName || "").trim();
      const normEmail = String(email || "").trim().toLowerCase();
      const plainPassword = String(password || "");
      if (!cleanName || !normEmail || plainPassword.length < 6) {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          message: "Name, valid email, and password (min 6 chars) are required.",
        };
      }

      if (config.botMock) {
        return {
          ok: true,
          mode: "mock",
          token: "mock-customer-jwt",
          user: {
            id: "cust-mock-signup-001",
            email: normEmail,
            name: cleanName,
            businessName: cleanBiz || cleanName,
            role: "customer",
          },
        };
      }

      const url = `${config.backendBaseUrl}/api/auth/signup`;
      try {
        const res = await fetchWithRetry(
          url,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ownerName: cleanName,
              ...(cleanBiz ? { businessName: cleanBiz } : {}),
              email: normEmail,
              password: plainPassword,
            }),
          },
          { logger },
        );

        const rawJson = await res.json().catch(() => ({}));
        if (!res.ok) {
          logger.warn(`[backendClient] POST /api/auth/signup failed with HTTP ${res.status}`);
          return {
            ok: false,
            status: res.status,
            code: res.status === 409 ? "EMAIL_EXISTS" : res.status === 429 ? "RATE_LIMITED" : "SIGNUP_ERROR",
            message: parseApiErrorMessage(rawJson, "Could not create customer account."),
          };
        }

        const parsed = AuthResponseSchema.safeParse(rawJson);
        if (!parsed.success || parsed.data.user.role !== "customer") {
          return { ok: false, code: "INVALID_RESPONSE", message: "Unexpected signup response from backend." };
        }

        return { ok: true, mode: "live", ...parsed.data };
      } catch (err) {
        logger.error(
          `[backendClient] signupCustomer error: ${redactSecret(err?.message || "request failed", config.telegramBotToken)}`,
        );
        return {
          ok: false,
          code: "NETWORK_ERROR",
          message: "Unable to reach backend to register right now.",
        };
      }
    },

    async getMe({ token }) {
      if (config.botMock) {
        return {
          ok: true,
          data: {
            id: "43ed05df-6a6f-4186-800f-8412190bc6d9",
            email: "ravi@store.in",
            name: "Ravi",
            businessName: "Ravi Stores",
            role: "customer",
          },
        };
      }
      return requestJson("/api/auth/me", { token, schema: AuthUserSchema, label: "GET /api/auth/me" });
    },

    async listProducts({ query = "", token }) {
      if (config.botMock) {
        return { ok: true, data: buildMockProducts(query) };
      }
      const q = String(query || "").trim();
      const qs = q ? `?q=${encodeURIComponent(q)}` : "";
      return requestJson(`/api/products${qs}`, {
        token,
        schema: z.array(ProductSchema),
        label: "GET /api/products",
      });
    },

    async listOrders({ token }) {
      if (config.botMock) {
        return { ok: true, data: buildMockOrders() };
      }
      return requestJson("/api/orders", {
        token,
        schema: z.array(OrderSchema),
        label: "GET /api/orders",
      });
    },

    async getOrder({ orderId, token }) {
      if (config.botMock) {
        const found = buildMockOrders().find((o) => o.id === orderId);
        if (!found) return { ok: false, status: 404, code: "NOT_FOUND", message: "Order not found." };
        return { ok: true, data: found };
      }
      return requestJson(`/api/orders/${encodeURIComponent(orderId)}`, {
        token,
        schema: OrderSchema,
        label: "GET /api/orders/:id",
      });
    },

    async createPaymentOrder({ orderId, token }) {
      if (config.botMock) {
        const found = buildMockOrders().find((o) => o.id === orderId);
        if (!found) return { ok: false, status: 404, code: "NOT_FOUND", message: "Order not found." };
        if (found.paymentStatus === "paid") {
          return { ok: false, status: 409, code: "CONFLICT", message: "This order is already paid." };
        }
        return {
          ok: true,
          data: {
            razorpayOrderId: `rzp_mock_${orderId}`,
            amount: Math.round(found.totalAmount * 100),
            currency: "INR",
            orderTotalRupees: found.totalAmount,
          },
        };
      }
      return requestJson("/api/payments/create", {
        method: "POST",
        token,
        body: { orderId },
        schema: PaymentCreateSchema,
        label: "POST /api/payments/create",
      });
    },

    async listComplaints({ token }) {
      if (config.botMock) {
        return {
          ok: true,
          data: [
            {
              id: "cmp-mock-1001",
              orderId: "demo-ord-1001",
              item: "Tata Salt 1kg",
              status: "replied",
              issue: "1 packet torn on arrival",
              replies: [{ message: "Replacement added to your next dispatch.", at: new Date().toISOString() }],
            },
          ],
        };
      }
      return requestJson("/api/complaints", {
        token,
        schema: z.array(z.record(z.string(), z.any())),
        label: "GET /api/complaints",
      });
    },

    async createComplaint({ orderId, itemName, issue, token }) {
      if (config.botMock) {
        return {
          ok: true,
          data: { id: "cmp-mock-new", orderId, itemName, issue, status: "open" },
        };
      }
      return requestJson("/api/complaints", {
        method: "POST",
        token,
        body: { orderId, itemName, issue },
        label: "POST /api/complaints",
      });
    },

    async listReturns({ token }) {
      if (config.botMock) {
        return {
          ok: true,
          data: [
            {
              id: "ret-mock-1001",
              orderId: "demo-ord-1001",
              item: "Classmate Notebook Pack",
              status: "pending_approval",
              reason: "Water damaged cover",
            },
          ],
        };
      }
      return requestJson("/api/returns", {
        token,
        schema: z.array(z.record(z.string(), z.any())),
        label: "GET /api/returns",
      });
    },

    async createReturn({ orderId, itemName, reason, token }) {
      if (config.botMock) {
        return {
          ok: true,
          data: {
            id: "ret-mock-new",
            orderId,
            itemName,
            reason,
            status: "pending_approval",
            pendingApproval: { id: "apr-mock-ret", kind: "return_request" },
          },
        };
      }
      return requestJson("/api/returns", {
        method: "POST",
        token,
        body: { orderId, itemName, reason },
        label: "POST /api/returns",
      });
    },

    async createCancellation({ orderId, reason, token }) {
      if (config.botMock) {
        return {
          ok: true,
          data: {
            id: "can-mock-new",
            orderId,
            reason,
            status: "auto_approved",
          },
        };
      }
      return requestJson("/api/cancellations", {
        method: "POST",
        token,
        body: { orderId, reason },
        label: "POST /api/cancellations",
      });
    },

    async listNotifications({ token, unreadOnly = false }) {
      if (config.botMock) {
        return {
          ok: true,
          data: {
            unreadCount: 1,
            notifications: [
              {
                id: "notif-mock-1",
                type: "order_status",
                title: "Order Dispatched",
                body: "Order #demo-ord-1001 has been dispatched.",
                readAt: null,
              },
            ],
          },
        };
      }
      const qs = `?limit=10${unreadOnly ? "&unread=true" : ""}`;
      return requestJson(`/api/notifications${qs}`, {
        token,
        schema: NotificationsListSchema,
        label: "GET /api/notifications",
      });
    },

    async markAllNotificationsRead({ token }) {
      if (config.botMock) {
        return { ok: true, data: { ok: true } };
      }
      return requestJson("/api/notifications/read-all", {
        method: "POST",
        token,
        body: {},
        label: "POST /api/notifications/read-all",
      });
    },

    async sendChatMessage({ sessionId, message, token }) {
      if (config.botMock) {
        return {
          ok: true,
          data: buildMockChatResponse(sessionId, message),
        };
      }

      return requestJson("/api/chat", {
        method: "POST",
        token,
        body: { sessionId, message },
        schema: ChatResponseSchema,
        label: "POST /api/chat",
      });
    },

    async fetchInvoicePdf({ attachment, token, orderId: explicitOrderId }) {
      const orderId = explicitOrderId || extractInvoiceOrderId(attachment);
      if (!orderId) {
        return { ok: false, code: "INVALID_ATTACHMENT", status: 400 };
      }

      if (config.botMock) {
        return {
          ok: true,
          orderId,
          filename: `invoice-${orderId}.pdf`,
          buffer: buildMockPdfBuffer(orderId),
        };
      }

      const url = `${config.backendBaseUrl}/api/invoices/${encodeURIComponent(orderId)}`;
      try {
        const res = await fetchWithRetry(
          url,
          {
            method: "GET",
            headers: buildBearerHeaders(token),
          },
          { logger },
        );

        if (res.status === 401 || res.status === 403 || res.status === 404) {
          logger.warn(`[backendClient] GET /api/invoices/${orderId} returned HTTP ${res.status}`);
          return { ok: false, status: res.status, code: "INVOICE_UNAVAILABLE" };
        }

        if (!res.ok) {
          logger.warn(`[backendClient] GET /api/invoices/${orderId} failed HTTP ${res.status}`);
          return { ok: false, status: res.status, code: "BACKEND_ERROR" };
        }

        const arrBuf = await res.arrayBuffer();
        const buffer = Buffer.from(arrBuf);
        if (buffer.length === 0) {
          return { ok: false, status: 502, code: "EMPTY_PDF" };
        }

        return {
          ok: true,
          orderId,
          filename: `invoice-${orderId}.pdf`,
          buffer,
        };
      } catch (err) {
        logger.error(
          `[backendClient] invoice fetch error: ${redactSecret(err?.message || "unknown", config.telegramBotToken)}`,
        );
        return { ok: false, code: "NETWORK_ERROR" };
      }
    },
  };
}
