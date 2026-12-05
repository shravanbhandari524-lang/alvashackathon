import { ApiError, toErrorInfo } from "./errors.js";
import { MOCK_USERS } from "./mocks/data.js";
import {
  isMockStreamFailure,
  mockBulkAdminProducts,
  mockCreateAdminProduct,
  mockCreateCustomerCancellation,
  mockCreateCustomerComplaint,
  mockCreateCustomerReturn,
  mockCreateManualOrder,
  mockCreatePayment,
  mockDecideApproval,
  mockDeleteAdminComplaint,
  mockDeleteAdminOrder,
  mockDeleteAdminProduct,
  mockDeleteAdminReturn,
  mockDownloadInvoice,
  mockGenerateAdminSummary,
  mockGetAdminAlerts,
  mockGetAdminAnalytics,
  mockGetAdminApprovals,
  mockGetAdminAudit,
  mockGetAdminComplaints,
  mockGetAdminMetrics,
  mockGetAdminOrders,
  mockGetAdminProducts,
  mockGetAdminReturns,
  mockGetAdminSummary,
  mockGetAdminSummaryHistory,
  mockGetAuthMe,
  mockGetChatSessionHistory,
  mockGetChatSessions,
  mockGetCustomerComplaints,
  mockGetCustomerReturns,
  mockGetNotifications,
  mockGetOrderById,
  mockGetOrders,
  mockGetProducts,
  mockGetVapidPublicKey,
  mockListPolicies,
  mockLoginWithPassword,
  mockMarkAllNotificationsRead,
  mockMarkNotificationRead,
  mockPreviewCleanup,
  mockReplyToComplaint,
  mockRestoreAdminProduct,
  mockRestockProduct,
  mockRunCleanup,
  mockSendChatMessage,
  mockSignupWithPassword,
  mockSimulateAdminOrderDelivery,
  mockSimulateAdminOrderPayment,
  mockSubscribeAdminEvents,
  mockSubscribePush,
  mockSubscribeUserNotifications,
  mockUnsubscribePush,
  mockUpdateAdminOrderStatus,
  mockUpdateAdminProduct,
  mockUpdatePassword,
  mockUploadPolicy,
  mockVerifyPayment,
  setMockError,
  setMockStreamFailure,
} from "./mocks/handlers.js";

const DEFAULT_TIMEOUT_MS = 4500;
const DEFAULT_TOTAL_TIMEOUT_MS = 8500;
const DEFAULT_MAX_RETRIES = 1;
const RETRY_DELAY_MS = 300;
const STREAM_CONNECT_TIMEOUT_MS = 5000;
const RETRYABLE_STATUSES = new Set([408, 429, 502, 503, 504]);
const TOKEN_STORAGE_KEY = "ops_copilot_jwt";

const defaultCustomer = MOCK_USERS.find((u) => u.role === "customer") || MOCK_USERS[0];

let currentIdentity = {
  role: defaultCustomer.role,
  userId: defaultCustomer.id,
};

let currentAuthToken = null;

export function setAuthToken(token) {
  currentAuthToken = token ? String(token) : null;
  if (typeof window !== "undefined") {
    try {
      if (currentAuthToken) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, currentAuthToken);
      } else {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {}
  }
}

export function getAuthToken() {
  if (currentAuthToken) return currentAuthToken;
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(TOKEN_STORAGE_KEY);
      if (stored) {
        currentAuthToken = stored;
        return stored;
      }
    } catch {}
  }
  return null;
}

export function setApiIdentity({ role, userId }) {
  currentIdentity = {
    role: role === "admin" ? "admin" : "customer",
    userId: String(userId || defaultCustomer.id),
  };
}

export function getApiIdentity() {
  return { ...currentIdentity };
}

export function isMockMode() {
  return process.env.NEXT_PUBLIC_USE_MOCKS === "true";
}

function getBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL || "";
  return raw.replace(/\/+$/, "");
}

export function getApiBaseUrl() {
  return getBaseUrl();
}

async function buildHeaders(extraHeaders = {}, tokenOverride = null) {
  const token = tokenOverride || getAuthToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extraHeaders,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function parseErrorResponse(response) {
  let body = null;
  try {
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      body = await response.json();
    } else if (contentType.includes("text/html")) {
      body = {
        code: `HTTP_${response.status}`,
        message: !getBaseUrl()
          ? "Backend URL is not configured. Set NEXT_PUBLIC_API_BASE_URL in frontend/.env.local or enable NEXT_PUBLIC_USE_MOCKS=true."
          : `Backend returned an HTML ${response.status} page instead of JSON. Check NEXT_PUBLIC_API_BASE_URL.`,
      };
    } else {
      const text = (await response.text()).trim();
      const looksLikeHtml =
        text.startsWith("<!DOCTYPE") ||
        text.startsWith("<!doctype") ||
        text.startsWith("<html");
      body = looksLikeHtml
        ? {
            code: `HTTP_${response.status}`,
            message: !getBaseUrl()
              ? "Backend URL is not configured. Set NEXT_PUBLIC_API_BASE_URL in frontend/.env.local or enable NEXT_PUBLIC_USE_MOCKS=true."
              : `Backend returned an HTML ${response.status} page instead of JSON.`,
          }
        : text
        ? { message: text.slice(0, 240) }
        : null;
    }
  } catch (readErr) {
    if (readErr && readErr.name === "AbortError") {
      throw readErr;
    }
    body = null;
  }

  if (body && body.error && typeof body.error === "object") {
    return new ApiError(
      String(body.error.code || `HTTP_${response.status}`),
      String(body.error.message || response.statusText || "Request failed"),
      response.status
    );
  }

  if (body && (body.code || body.message)) {
    return new ApiError(
      String(body.code || `HTTP_${response.status}`),
      String(body.message || response.statusText || "Request failed"),
      response.status
    );
  }

  const statusCodeMap = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    408: "TIMEOUT",
    429: "RATE_LIMITED",
  };

  const code =
    statusCodeMap[response.status] ||
    (response.status >= 500 ? "SERVER_ERROR" : "HTTP_ERROR");

  return new ApiError(
    code,
    response.statusText || `Request failed with status ${response.status}`,
    response.status
  );
}

function normaliseThrownError(err) {
  if (err instanceof ApiError) {
    return err;
  }
  if (err && err.name === "AbortError") {
    return new ApiError("TIMEOUT", "Request timed out. Please try again.", 408);
  }
  if (err instanceof TypeError) {
    return new ApiError(
      "NETWORK_ERROR",
      "Unable to reach the backend server. Check NEXT_PUBLIC_API_BASE_URL or enable mock mode.",
      0
    );
  }
  const info = toErrorInfo(err);
  return new ApiError(info.code, info.message, err?.status || 0);
}

function shouldRetry(err, method, attempt, maxRetries) {
  if (attempt >= maxRetries) return false;
  if (method !== "GET") return false;
  if (err.code === "TIMEOUT" || err.code === "NETWORK_ERROR") return true;
  return RETRYABLE_STATUSES.has(err.status);
}

async function request(path, options = {}) {
  const {
    method = "GET",
    body,
    headers = {},
    timeoutMs = DEFAULT_TIMEOUT_MS,
    totalTimeoutMs = Math.max(timeoutMs, DEFAULT_TOTAL_TIMEOUT_MS),
    maxRetries = method === "GET" ? DEFAULT_MAX_RETRIES : 0,
    responseType = "json",
    tokenOverride = null,
  } = options;

  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    throw new ApiError(
      "BACKEND_NOT_CONFIGURED",
      "NEXT_PUBLIC_API_BASE_URL is not configured. Set it in frontend/.env.local or set NEXT_PUBLIC_USE_MOCKS=true.",
      0
    );
  }

  const url = `${baseUrl}${path}`;
  const startedAt = Date.now();
  let attempt = 0;

  while (true) {
    const remainingMs = totalTimeoutMs - (Date.now() - startedAt);
    if (remainingMs <= 0) {
      throw new ApiError("TIMEOUT", "Request timed out. Please try again.", 408);
    }

    const attemptTimeoutMs = Math.min(timeoutMs, remainingMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), attemptTimeoutMs);

    try {
      const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
      const requestHeaders = await buildHeaders(
        body !== undefined && !isFormData
          ? { "Content-Type": "application/json", ...headers }
          : headers,
        tokenOverride
      );

      const response = await fetch(url, {
        method,
        headers: requestHeaders,
        body:
          body === undefined
            ? undefined
            : isFormData
            ? body
            : JSON.stringify(body),
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw await parseErrorResponse(response);
      }

      if (responseType === "blob") {
        const blob = await response.blob();
        const disposition = response.headers.get("content-disposition") || "";
        const utf8Match = disposition.match(/filename\*=UTF-8''([^;\s]+)/i);
        const plainMatch = disposition.match(/filename="?([^";]+)"?/i);
        const rawName = utf8Match ? utf8Match[1] : plainMatch ? plainMatch[1] : "";
        let filename = null;
        if (rawName) {
          try {
            filename = decodeURIComponent(rawName.trim());
          } catch {
            filename = rawName.trim();
          }
        }
        return {
          blob,
          filename,
        };
      }

      if (response.status === 204) {
        return null;
      }

      return await response.json();
    } catch (rawError) {
      const err = normaliseThrownError(rawError);
      if (shouldRetry(err, method, attempt, maxRetries)) {
        const delayMs = RETRY_DELAY_MS * (attempt + 1);
        const leftAfterBackoff = totalTimeoutMs - (Date.now() - startedAt) - delayMs;
        if (leftAfterBackoff > 250) {
          attempt += 1;
          await sleep(delayMs);
          continue;
        }
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

function normalizeOrderItem(item = {}) {
  const name = item.name || item.productName || "Unknown item";
  return {
    ...item,
    name,
    productName: item.productName || name,
    quantity: Number(item.quantity ?? 0),
    unitPrice: Number(item.unitPrice ?? 0),
    lineTotal: Number(item.lineTotal ?? 0),
  };
}

function normalizeOrder(order) {
  if (!order || typeof order !== "object") return order;
  return {
    ...order,
    currency: order.currency || "INR",
    subtotal: order.subtotal !== undefined ? Number(order.subtotal) : order.subtotal,
    gstAmount: order.gstAmount !== undefined ? Number(order.gstAmount) : order.gstAmount,
    totalAmount: Number(order.totalAmount ?? 0),
    invoiceUrl:
      order.invoiceUrl ??
      (order.paymentStatus === "paid" && order.id
        ? `/api/invoices/${encodeURIComponent(order.id)}`
        : null),
    items: Array.isArray(order.items) ? order.items.map(normalizeOrderItem) : [],
  };
}

export async function checkHealth() {
  if (isMockMode()) {
    return { status: "ok", supabase: "mock", timestamp: new Date().toISOString() };
  }
  return request("/api/health", { maxRetries: 0 });
}

export async function getAuthMe(tokenOverride = null) {
  if (isMockMode()) {
    return mockGetAuthMe(getApiIdentity());
  }
  return request("/api/auth/me", { maxRetries: 0, tokenOverride });
}

export async function loginWithPassword({ email, password }) {
  if (isMockMode()) {
    return mockLoginWithPassword({ email, password });
  }
  return request("/api/auth/login", {
    method: "POST",
    body: { email, password },
    maxRetries: 0,
  });
}

export async function signupWithPassword({ ownerName, businessName, email, password }) {
  if (isMockMode()) {
    return mockSignupWithPassword({ ownerName, businessName, email, password });
  }
  return request("/api/auth/signup", {
    method: "POST",
    body: { ownerName, businessName, email, password },
    maxRetries: 0,
  });
}

export async function updatePassword({ currentPassword = "", newPassword }) {
  if (isMockMode()) {
    return mockUpdatePassword({ currentPassword, newPassword });
  }
  return request("/api/auth/password", {
    method: "POST",
    body: { currentPassword, newPassword },
    maxRetries: 0,
  });
}

export async function getGoogleAuthStatus() {
  if (isMockMode()) {
    return { configured: true };
  }
  return request("/api/auth/google/status", { maxRetries: 0 });
}

export function getGoogleOAuthStartUrl({ nextPath = "/chat" } = {}) {
  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    throw new ApiError(
      "BACKEND_NOT_CONFIGURED",
      "NEXT_PUBLIC_API_BASE_URL is not configured.",
      0
    );
  }
  const params = new URLSearchParams();
  if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
    params.set("next", nextPath);
  }
  if (typeof window !== "undefined") {
    params.set("origin", window.location.origin);
  }
  return `${baseUrl}/api/auth/google?${params.toString()}`;
}

// Chat (both roles)
export async function getChatSessions({ limit = 25 } = {}) {
  if (isMockMode()) {
    return mockGetChatSessions(getApiIdentity(), { limit });
  }
  const params = new URLSearchParams();
  if (limit) params.set("limit", String(limit));
  const qs = params.toString();
  const data = await request(`/api/chat/sessions${qs ? `?${qs}` : ""}`);
  return Array.isArray(data) ? data : [];
}

export async function getChatSessionHistory(sessionId) {
  if (!sessionId) return { sessionId: null, messages: [] };
  if (isMockMode()) {
    return mockGetChatSessionHistory(sessionId, getApiIdentity());
  }
  return request(`/api/chat/sessions/${encodeURIComponent(sessionId)}`);
}

export async function sendChatMessage({ sessionId = null, message }) {
  if (isMockMode()) {
    return mockSendChatMessage({ sessionId, message }, getApiIdentity());
  }
  return request("/api/chat", {
    method: "POST",
    body: { sessionId, message },
    timeoutMs: 25000,
    totalTimeoutMs: 25000,
  });
}

// Customer endpoints
export async function getProducts(q = "") {
  if (isMockMode()) {
    return mockGetProducts(q);
  }
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  const qs = params.toString();
  return request(`/api/products${qs ? `?${qs}` : ""}`);
}

export async function getOrders({ from = "", to = "", userId = "" } = {}) {
  if (isMockMode()) {
    return mockGetOrders(getApiIdentity(), { from, to });
  }
  const params = new URLSearchParams();
  if (userId) params.set("userId", userId);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  const data = await request(`/api/orders${qs ? `?${qs}` : ""}`);
  return Array.isArray(data) ? data.map(normalizeOrder) : [];
}

export async function getOrderById(id) {
  if (isMockMode()) {
    return mockGetOrderById(id, getApiIdentity());
  }
  const data = await request(`/api/orders/${encodeURIComponent(id)}`);
  return normalizeOrder(data);
}

export async function createPayment({ orderId }) {
  if (isMockMode()) {
    return mockCreatePayment({ orderId }, getApiIdentity());
  }
  return request("/api/payments/create", {
    method: "POST",
    body: { orderId },
  });
}

export async function verifyPayment({
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
}) {
  if (isMockMode()) {
    return mockVerifyPayment(
      { razorpay_order_id, razorpay_payment_id, razorpay_signature },
      getApiIdentity()
    );
  }
  return request("/api/payments/verify", {
    method: "POST",
    body: { razorpay_order_id, razorpay_payment_id, razorpay_signature },
  });
}

export function getInvoiceUrl(orderId) {
  return `${getBaseUrl()}/api/invoices/${encodeURIComponent(orderId)}`;
}

export async function downloadInvoice(orderId) {
  try {
    if (isMockMode()) {
      return await mockDownloadInvoice(orderId, getApiIdentity());
    }
    return await request(`/api/invoices/${encodeURIComponent(orderId)}`, {
      method: "GET",
      responseType: "blob",
    });
  } catch (rawError) {
    const err = normaliseThrownError(rawError);
    if (err.status === 403 || err.code === "FORBIDDEN") {
      throw new ApiError(
        "FORBIDDEN",
        "You do not have permission to download this invoice.",
        403
      );
    }
    if (err.status === 404 || err.code === "NOT_FOUND" || err.code === "INVOICE_NOT_FOUND") {
      throw new ApiError(
        "INVOICE_NOT_FOUND",
        "Invoice is not ready or was not found for this order.",
        404
      );
    }
    throw err;
  }
}

export async function downloadAndSaveInvoice(orderId) {
  const { blob, filename } = await downloadInvoice(orderId);
  if (typeof window !== "undefined") {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename || `invoice-${orderId}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
  return { filename };
}

// Admin endpoints
export async function getAdminProducts({ deleted = false } = {}) {
  if (isMockMode()) {
    return mockGetAdminProducts(getApiIdentity(), { deleted });
  }
  const params = new URLSearchParams();
  if (deleted) params.set("deleted", "true");
  const qs = params.toString();
  return request(`/api/admin/products${qs ? `?${qs}` : ""}`);
}

export async function restoreAdminProduct(id) {
  if (isMockMode()) {
    return mockRestoreAdminProduct(id, getApiIdentity());
  }
  return request(`/api/admin/products/${encodeURIComponent(id)}/restore`, {
    method: "POST",
  });
}

export async function bulkAdminProducts({ ids, action, value, confirmed = true }) {
  if (isMockMode()) {
    return mockBulkAdminProducts({ ids, action, value, confirmed }, getApiIdentity());
  }
  return request("/api/admin/products/bulk", {
    method: "POST",
    body: { ids, action, value, confirmed },
  });
}

export async function createAdminProduct(payload) {
  if (isMockMode()) {
    return mockCreateAdminProduct(payload, getApiIdentity());
  }
  return request("/api/admin/products", {
    method: "POST",
    body: payload,
  });
}

export async function updateAdminProduct(id, payload) {
  if (isMockMode()) {
    return mockUpdateAdminProduct(id, payload, getApiIdentity());
  }
  return request(`/api/admin/products/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: payload,
  });
}

export async function deleteAdminProduct(id) {
  if (isMockMode()) {
    return mockDeleteAdminProduct(id, getApiIdentity());
  }
  return request(`/api/admin/products/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function restockProduct({ productId, quantity }) {
  if (isMockMode()) {
    return mockRestockProduct({ productId, quantity }, getApiIdentity());
  }
  return request("/api/admin/restock", {
    method: "POST",
    body: { productId, quantity },
  });
}

export async function getAdminAlerts() {
  if (isMockMode()) {
    return mockGetAdminAlerts(getApiIdentity());
  }
  return request("/api/admin/alerts");
}

export async function getAdminCustomers() {
  if (isMockMode()) {
    return MOCK_USERS.filter((u) => u.role === "customer").map((u) => ({
      id: u.id,
      businessName: u.name,
      ownerName: u.name,
      email: null,
      phone: null,
      role: "customer",
    }));
  }
  return request("/api/admin/customers");
}

export async function getCorbelAnalytics({ userId } = {}) {
  if (isMockMode()) {
    return null;
  }
  const params = new URLSearchParams();
  if (userId) params.set("userId", userId);
  const qs = params.toString();
  return request(`/api/admin/corbel-analytics${qs ? `?${qs}` : ""}`);
}

export async function getAdminComplaints({ from = "", to = "", status = "", userId = "" } = {}) {
  if (isMockMode()) {
    return mockGetAdminComplaints(getApiIdentity(), { from, to, status });
  }
  const params = new URLSearchParams();
  if (userId) params.set("userId", userId);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (status) params.set("status", status);
  const qs = params.toString();
  return request(`/api/admin/complaints${qs ? `?${qs}` : ""}`);
}

export async function replyToComplaint(id, { message }) {
  if (isMockMode()) {
    return mockReplyToComplaint(id, { message }, getApiIdentity());
  }
  return request(`/api/admin/complaints/${encodeURIComponent(id)}/reply`, {
    method: "POST",
    body: { message },
  });
}

export async function deleteAdminComplaint(id) {
  if (isMockMode()) {
    return mockDeleteAdminComplaint(id, getApiIdentity());
  }
  return request(`/api/admin/complaints/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function getAdminReturns({ from = "", to = "", status = "", userId = "" } = {}) {
  if (isMockMode()) {
    return mockGetAdminReturns(getApiIdentity(), { from, to, status });
  }
  const params = new URLSearchParams();
  if (userId) params.set("userId", userId);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (status) params.set("status", status);
  const qs = params.toString();
  return request(`/api/admin/returns${qs ? `?${qs}` : ""}`);
}

export async function deleteAdminReturn(id) {
  if (isMockMode()) {
    return mockDeleteAdminReturn(id, getApiIdentity());
  }
  return request(`/api/admin/returns/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function getAdminApprovals({ from = "", to = "", status = "" } = {}) {
  if (isMockMode()) {
    return mockGetAdminApprovals(getApiIdentity(), { from, to, status });
  }
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (status) params.set("status", status);
  const qs = params.toString();
  return request(`/api/admin/approvals${qs ? `?${qs}` : ""}`);
}

export async function decideApproval(id, { decision, note = "" }) {
  if (isMockMode()) {
    return mockDecideApproval(id, { decision, note }, getApiIdentity());
  }
  return request(`/api/admin/approvals/${encodeURIComponent(id)}/decision`, {
    method: "POST",
    body: { decision, note },
  });
}

export async function getAdminSummary(date = "") {
  if (isMockMode()) {
    return mockGetAdminSummary(date, getApiIdentity());
  }
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  const qs = params.toString();
  return request(`/api/admin/summary${qs ? `?${qs}` : ""}`);
}

export async function generateAdminSummary(date = "") {
  if (isMockMode()) {
    return mockGenerateAdminSummary({ date }, getApiIdentity());
  }
  return request("/api/admin/summary/generate", {
    method: "POST",
    body: date ? { date } : {},
  });
}

export async function getAdminSummaryHistory({ from = "", to = "" } = {}) {
  if (isMockMode()) {
    return mockGetAdminSummaryHistory({ from, to }, getApiIdentity());
  }
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  return request(`/api/admin/summary/history${qs ? `?${qs}` : ""}`);
}

export async function getAdminAnalytics({ from = "", to = "", groupBy = "day" } = {}) {
  if (isMockMode()) {
    return mockGetAdminAnalytics({ from, to, groupBy }, getApiIdentity());
  }
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (groupBy) params.set("groupBy", groupBy);
  const qs = params.toString();
  return request(`/api/admin/analytics${qs ? `?${qs}` : ""}`);
}

export async function previewCleanup({ target, olderThanDays }) {
  if (isMockMode()) {
    return mockPreviewCleanup({ target, olderThanDays }, getApiIdentity());
  }
  return request("/api/admin/cleanup/preview", {
    method: "POST",
    body: { target, olderThanDays },
  });
}

export async function runCleanup({ target, olderThanDays, confirmed = true }) {
  if (isMockMode()) {
    return mockRunCleanup({ target, olderThanDays, confirmed }, getApiIdentity());
  }
  return request("/api/admin/cleanup/run", {
    method: "POST",
    body: { target, olderThanDays, confirmed },
  });
}

export async function getNotifications({ unread = false, limit = 50 } = {}) {
  if (isMockMode()) {
    return mockGetNotifications({ unread, limit }, getApiIdentity());
  }
  const params = new URLSearchParams();
  if (unread) params.set("unread", "true");
  if (limit) params.set("limit", String(limit));
  const qs = params.toString();
  return request(`/api/notifications${qs ? `?${qs}` : ""}`);
}

export async function markNotificationRead(id) {
  if (isMockMode()) {
    return mockMarkNotificationRead(id, getApiIdentity());
  }
  return request(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: "POST",
  });
}

export async function markAllNotificationsRead() {
  if (isMockMode()) {
    return mockMarkAllNotificationsRead(getApiIdentity());
  }
  return request("/api/notifications/read-all", {
    method: "POST",
  });
}

export async function getPushPublicKey() {
  if (isMockMode()) {
    return mockGetVapidPublicKey();
  }
  return request("/api/push/public-key");
}

export async function subscribePush(subscription) {
  if (isMockMode()) {
    return mockSubscribePush(subscription, getApiIdentity());
  }
  return request("/api/push/subscribe", {
    method: "POST",
    body: subscription,
  });
}

export async function unsubscribePush(endpoint) {
  if (isMockMode()) {
    return mockUnsubscribePush(endpoint, getApiIdentity());
  }
  return request("/api/push/subscribe", {
    method: "DELETE",
    body: { endpoint },
  });
}

export async function getAdminMetrics() {
  if (isMockMode()) {
    return mockGetAdminMetrics(getApiIdentity());
  }
  return request("/api/admin/metrics");
}

export async function getAdminAudit(limit = 50, { from = "", to = "" } = {}) {
  if (isMockMode()) {
    return mockGetAdminAudit(limit, getApiIdentity(), { from, to });
  }
  const params = new URLSearchParams();
  if (limit) params.set("limit", String(limit));
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  return request(`/api/admin/audit${qs ? `?${qs}` : ""}`);
}

export async function createManualOrder({ items, confirmed = true }) {
  if (isMockMode()) {
    return mockCreateManualOrder({ items, confirmed }, getApiIdentity());
  }
  const data = await request("/api/orders", {
    method: "POST",
    body: { items, confirmed },
  });
  return normalizeOrder(data);
}

export async function getCustomerComplaints() {
  if (isMockMode()) {
    return mockGetCustomerComplaints(getApiIdentity());
  }
  return request("/api/complaints");
}

export async function createCustomerComplaint({ orderId, itemName, issue }) {
  if (isMockMode()) {
    return mockCreateCustomerComplaint({ orderId, itemName, issue }, getApiIdentity());
  }
  return request("/api/complaints", {
    method: "POST",
    body: { orderId, itemName, issue },
  });
}

export async function getCustomerReturns() {
  if (isMockMode()) {
    return mockGetCustomerReturns(getApiIdentity());
  }
  return request("/api/returns");
}

export async function createCustomerReturn({
  orderId,
  itemName,
  reason,
  quantity,
  hoursSinceDelivery = 48,
  isOpened = true,
}) {
  if (isMockMode()) {
    return mockCreateCustomerReturn(
      { orderId, itemName, reason, quantity, hoursSinceDelivery, isOpened },
      getApiIdentity(),
    );
  }
  return request("/api/returns", {
    method: "POST",
    body: { orderId, itemName, reason, quantity, hoursSinceDelivery, isOpened },
  });
}

export async function createCustomerCancellation({ orderId, reason }) {
  if (isMockMode()) {
    return mockCreateCustomerCancellation({ orderId, reason }, getApiIdentity());
  }
  return request("/api/cancellations", {
    method: "POST",
    body: { orderId, reason },
  });
}

export async function getAdminOrders({ from = "", to = "", status = "", userId = "", limit } = {}) {
  if (isMockMode()) {
    return mockGetAdminOrders(getApiIdentity(), { from, to, status });
  }
  const params = new URLSearchParams();
  if (userId) params.set("userId", userId);
  if (limit) params.set("limit", String(limit));
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (status) params.set("status", status);
  const qs = params.toString();
  const data = await request(`/api/admin/orders${qs ? `?${qs}` : ""}`);
  return Array.isArray(data) ? data.map(normalizeOrder) : [];
}

export async function updateAdminOrderStatus(id, { status, note = "" }) {
  if (isMockMode()) {
    return mockUpdateAdminOrderStatus(id, { status, note }, getApiIdentity());
  }
  const data = await request(`/api/admin/orders/${encodeURIComponent(id)}/status`, {
    method: "POST",
    body: { status, note },
  });
  return normalizeOrder(data);
}

export async function simulateAdminOrderDelivery(id) {
  if (isMockMode()) {
    return mockSimulateAdminOrderDelivery(id, getApiIdentity());
  }
  return request(`/api/admin/orders/${encodeURIComponent(id)}/simulate-delivery`, {
    method: "POST",
  });
}

export async function simulateAdminOrderPayment(id) {
  if (isMockMode()) {
    return mockSimulateAdminOrderPayment(id, getApiIdentity());
  }
  return request(`/api/admin/orders/${encodeURIComponent(id)}/simulate-payment`, {
    method: "POST",
  });
}

export async function deleteAdminOrder(id) {
  if (isMockMode()) {
    return mockDeleteAdminOrder(id, getApiIdentity());
  }
  return request(`/api/admin/orders/${encodeURIComponent(id)}`, {
    method: "DELETE",
    body: { confirmed: true },
  });
}

function normalizePolicyRecord(row) {
  const rawStatus = String(row?.status || "Uploaded");
  const status = rawStatus.toLowerCase() === "uploaded" ? "Uploaded" : rawStatus;
  return {
    id: String(row?.id || `${row?.name || "policy"}-${row?.uploadedAt || row?.createdAt || ""}`),
    name: String(row?.name || row?.filename || "policy"),
    size: Number(row?.size ?? row?.bytes ?? 0),
    uploadedAt: row?.uploadedAt || row?.createdAt || row?.created_at || row?.date || null,
    status,
  };
}

export async function listPolicies() {
  const data = isMockMode()
    ? await mockListPolicies(getApiIdentity())
    : await request("/api/admin/policies");

  if (Array.isArray(data)) {
    return {
      items: data.map(normalizePolicyRecord),
      note: null,
    };
  }
  const rawList = data?.policies || data?.files || data?.items || [];
  const note =
    typeof data?.note === "string" && data.note.trim() ? data.note.trim() : null;
  return {
    items: Array.isArray(rawList) ? rawList.map(normalizePolicyRecord) : [],
    note,
  };
}

export async function uploadPolicy(file) {
  let data;
  if (isMockMode()) {
    data = await mockUploadPolicy(file, getApiIdentity());
  } else {
    const formData = new FormData();
    formData.append("file", file);
    data = await request("/api/admin/policies", {
      method: "POST",
      body: formData,
      timeoutMs: 15000,
      totalTimeoutMs: 20000,
      maxRetries: 0,
    });
  }
  const rawRecord = data?.file || data?.policy || data?.item || data;
  const note =
    typeof data?.note === "string" && data.note.trim() ? data.note.trim() : null;
  return {
    item: normalizePolicyRecord(rawRecord),
    note,
  };
}

function openEventStream(path, { onEvent, onNotification, onDbChange, onError, onOpen, reconnectMs = 2500 } = {}) {
  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    if (onError) {
      onError(
        new ApiError(
          "BACKEND_NOT_CONFIGURED",
          "NEXT_PUBLIC_API_BASE_URL is not configured. Set it in frontend/.env.local or set NEXT_PUBLIC_USE_MOCKS=true.",
          0
        )
      );
    }
    return () => {};
  }

  const url = `${baseUrl}${path}`;
  let closedByCaller = false;
  let activeController = null;
  let reconnectTimer = null;

  const connect = async () => {
    if (closedByCaller) return;
    const controller = new AbortController();
    activeController = controller;
    let connectTimedOut = false;

    const connectTimer = setTimeout(() => {
      connectTimedOut = true;
      controller.abort();
    }, STREAM_CONNECT_TIMEOUT_MS);

    try {
      const streamHeaders = await buildHeaders({ Accept: "text/event-stream" });
      const response = await fetch(url, {
        method: "GET",
        headers: streamHeaders,
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw await parseErrorResponse(response);
      }
      clearTimeout(connectTimer);

      if (onOpen) onOpen();

      if (!response.body) {
        throw new ApiError("STREAM_UNAVAILABLE", "Response body stream is empty.", 500);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (!closedByCaller) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";

        for (const frame of frames) {
          const lines = frame.split("\n");
          const eventLine = lines.find((line) => line.startsWith("event:"));
          const eventName = eventLine ? eventLine.slice(6).trim() : "message";
          const dataLines = lines
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim());

          if (dataLines.length === 0) continue;
          const payloadText = dataLines.join("\n");
          let parsed;
          try {
            parsed = JSON.parse(payloadText);
          } catch {
            parsed = { raw: payloadText };
          }
          if (eventName === "notification") {
            if (onNotification) onNotification(parsed);
          } else if (eventName === "db_change") {
            if (onDbChange) onDbChange(parsed);
          } else if (onEvent) {
            onEvent(parsed);
          }
        }
      }

      if (!closedByCaller && !controller.signal.aborted) {
        if (onError) {
          onError(new ApiError("STREAM_CLOSED", "Live stream disconnected. Reconnecting...", 0));
        }
        if (reconnectMs > 0) {
          reconnectTimer = setTimeout(connect, reconnectMs);
        }
      }
    } catch (err) {
      clearTimeout(connectTimer);
      if (closedByCaller) return;
      if (connectTimedOut) {
        if (onError) {
          onError(new ApiError("TIMEOUT", "Live stream connection timed out. Reconnecting...", 408));
        }
        if (reconnectMs > 0) {
          reconnectTimer = setTimeout(connect, reconnectMs);
        }
        return;
      }
      if (err?.name === "AbortError") return;
      const mapped = normaliseThrownError(err);
      if (onError) onError(mapped);
      if (reconnectMs > 0 && mapped?.status !== 401 && mapped?.status !== 403) {
        reconnectTimer = setTimeout(connect, reconnectMs);
      }
    }
  };

  connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (activeController) activeController.abort();
  };
}

export function subscribeUserNotifications({ onNotification, onError, onOpen } = {}) {
  if (isMockMode()) {
    return mockSubscribeUserNotifications({ onNotification, onOpen }, getApiIdentity());
  }
  return openEventStream("/api/notifications/stream", {
    onNotification,
    onError,
    onOpen,
  });
}

export function subscribeAdminEvents({ onEvent, onNotification, onDbChange, onError, onOpen } = {}) {
  if (isMockMode()) {
    return mockSubscribeAdminEvents({ onEvent, onError, onOpen }, getApiIdentity());
  }
  return openEventStream("/api/admin/events/stream", {
    onEvent,
    onNotification,
    onDbChange,
    onError,
    onOpen,
  });
}

export { ApiError, toErrorInfo, setMockError, setMockStreamFailure, isMockStreamFailure };
