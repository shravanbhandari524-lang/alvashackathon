import { Bot, GrammyError, HttpError, InlineKeyboard, InputFile } from "grammy";
import { redactSecret } from "./config.js";
import {
  FRIENDLY_BACKEND_FALLBACK,
  cleanMarkdownForTelegram,
  formatAuthRequiredMessage,
  formatComplaintsList,
  formatHelpMessage,
  formatNotificationsList,
  formatOrderDetail,
  formatOrdersList,
  formatPaymentPrompt,
  formatPendingApprovalNotice,
  formatProductsList,
  formatReturnsList,
  formatRupees,
  formatStartGreeting,
  shortCode,
  splitMessage,
} from "./format.js";

const DEFAULT_RATE_LIMIT_MAX = 20;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const TYPING_INTERVAL_MS = 4500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const BOT_COMMANDS = [
  { command: "start", description: "Welcome & quick menu" },
  { command: "products", description: "Browse catalog & live prices" },
  { command: "orders", description: "View your orders & invoices" },
  { command: "order", description: "Order details (/order <id>)" },
  { command: "pay", description: "Get payment link (/pay <orderId>)" },
  { command: "invoice", description: "Download invoice PDF (/invoice <orderId>)" },
  { command: "complaints", description: "View your complaints" },
  { command: "complain", description: "File complaint (/complain id | item | issue)" },
  { command: "returns", description: "View returns & cancellations" },
  { command: "return", description: "Request return (/return id | item | reason)" },
  { command: "cancel", description: "Cancel order (/cancel id | reason)" },
  { command: "notifications", description: "View order & support alerts" },
  { command: "login", description: "Customer sign in (/login email pass)" },
  { command: "signup", description: "Create customer account" },
  { command: "whoami", description: "View signed-in profile" },
  { command: "logout", description: "Sign out" },
  { command: "help", description: "Show all commands & examples" },
];

export function createUserRateLimiter({
  maxRequests = DEFAULT_RATE_LIMIT_MAX,
  windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
} = {}) {
  const buckets = new Map();

  return function allowRequest(userId, now = Date.now()) {
    const key = String(userId ?? "");
    if (!key) return false;

    const cutoff = now - windowMs;
    const prev = buckets.get(key) || [];
    const recent = prev.filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      buckets.set(key, recent);
      return false;
    }

    recent.push(now);
    buckets.set(key, recent);

    if (buckets.size > 2000) {
      for (const [k, list] of buckets.entries()) {
        if (list.length === 0 || list[list.length - 1] <= cutoff) {
          buckets.delete(k);
        }
      }
    }
    return true;
  };
}

function startTypingLoop(ctx, logger) {
  let active = true;
  const trigger = () => {
    if (!active) return;
    ctx.replyWithChatAction("typing").catch((err) => {
      logger.warn(`[bot] typing indicator failed: ${err?.message || "unknown"}`);
    });
  };
  trigger();
  const timer = setInterval(trigger, TYPING_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();

  return () => {
    active = false;
    clearInterval(timer);
  };
}

async function sendLongReply(ctx, text, extra = {}) {
  const chunks = splitMessage(text);
  if (chunks.length === 0) {
    await ctx.reply("Done.", extra);
    return;
  }
  for (let i = 0; i < chunks.length; i++) {
    const isLast = i === chunks.length - 1;
    await ctx.reply(chunks[i], isLast ? extra : {});
  }
}

function buildQuickMenuKeyboard(signedIn) {
  if (!signedIn) return undefined;
  return new InlineKeyboard()
    .text("Catalog", "menu:products")
    .text("My Orders", "menu:orders")
    .row()
    .text("Complaints", "menu:complaints")
    .text("Returns", "menu:returns")
    .row()
    .text("Notifications", "menu:notifications")
    .text("Help", "menu:help");
}

function buildOrderActionsKeyboard(order, frontendBaseUrl) {
  const baseUrl = String(frontendBaseUrl || "http://localhost:3000").replace(/\/+$/, "");
  const orderUrl = `${baseUrl}/orders/${encodeURIComponent(order.id)}`;
  const kb = new InlineKeyboard();
  if (order.paymentStatus === "paid") {
    kb.text("Download Invoice PDF", `inv:${order.id}`);
  } else if (order.status === "pending_payment") {
    kb.text("Prepare Payment", `pay:${order.id}`);
  }
  kb.url("Open on Web", orderUrl);
  return kb;
}

export async function deliverChatResult({
  ctx,
  result,
  token,
  backendClient,
  config,
}) {
  const cleanedReply = cleanMarkdownForTelegram(result.reply);
  await sendLongReply(ctx, cleanedReply || "Done.");

  if (result.pendingApproval) {
    const notice = formatPendingApprovalNotice(result.pendingApproval);
    if (notice) {
      await ctx.reply(notice);
    }
  }

  if (result.paymentRequest) {
    const { text, orderUrl } = formatPaymentPrompt({
      paymentRequest: result.paymentRequest,
      frontendBaseUrl: config.frontendBaseUrl,
    });
    const keyboard = new InlineKeyboard().url("Pay / View Order", orderUrl);
    await ctx.reply(text, { reply_markup: keyboard });
  }

  for (const attachment of result.attachments || []) {
    if (String(attachment?.type || "").toLowerCase() !== "invoice") continue;

    const pdf = await backendClient.fetchInvoicePdf({ attachment, token });
    if (!pdf.ok) {
      if (pdf.status === 403 || pdf.status === 401) {
        await ctx.reply("Invoice access denied for this customer account.");
      } else if (pdf.status === 404) {
        await ctx.reply("Invoice is not ready yet for this order (payment may still be pending).");
      } else {
        await ctx.reply("Could not download the invoice PDF right now. Please try again later.");
      }
      continue;
    }

    const file = new InputFile(pdf.buffer, pdf.filename);
    await ctx.replyWithDocument(file, {
      caption: attachment.label || `Invoice for order ${shortCode(pdf.orderId)}`,
    });
  }
}

export function createTelegramBot({ config, backendClient, linksStore, logger = console }) {
  const bot = new Bot(config.telegramBotToken);
  const allowRequest = createUserRateLimiter();

  async function requireSession(ctx) {
    const tgUserId = ctx.from?.id;
    if (!tgUserId) return null;
    const session = await linksStore.get(tgUserId);
    if (!session?.token) {
      await ctx.reply(formatAuthRequiredMessage());
      return null;
    }
    return { tgUserId, session };
  }

  async function handleBackendError(ctx, tgUserId, res) {
    if (res.code === "UNAUTHORIZED") {
      await linksStore.remove(tgUserId);
      await ctx.reply(
        "Your session expired or is invalid. Please sign in again:\n/login <email> <password>",
      );
      return;
    }
    if (res.code === "RATE_LIMITED") {
      await ctx.reply("You have reached the rate/daily limit. Please try again later.");
      return;
    }
    if (res.message) {
      await ctx.reply(res.message);
      return;
    }
    await ctx.reply(FRIENDLY_BACKEND_FALLBACK);
  }

  /**
   * Resolves a full UUID, mock ID, or short ORD-XXXXXX / prefix code from customer's orders.
   */
  async function resolveOrderId(rawInput, token) {
    const clean = String(rawInput || "").trim().replace(/^#/, "");
    if (!clean) return { ok: false, message: "Please provide an order ID." };
    if (UUID_RE.test(clean) || config.botMock) {
      return { ok: true, orderId: clean };
    }

    const prefix = clean.replace(/^ORD-/i, "").toLowerCase();
    const ordersRes = await backendClient.listOrders({ token });
    if (!ordersRes.ok) {
      return { ok: false, errorRes: ordersRes };
    }
    const matches = (ordersRes.data || []).filter((o) =>
      String(o.id || "").toLowerCase().startsWith(prefix),
    );
    if (matches.length === 1) {
      return { ok: true, orderId: matches[0].id };
    }
    if (matches.length > 1) {
      return {
        ok: false,
        message: `Multiple orders start with "${clean}". Please use the full order ID from /orders.`,
      };
    }
    return { ok: false, message: `No order found matching "${clean}". Run /orders to see your order IDs.` };
  }

  async function showProducts(ctx, query = "") {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const stopTyping = startTypingLoop(ctx, logger);
    let res;
    try {
      res = await backendClient.listProducts({ query, token: authCtx.session.token });
    } finally {
      stopTyping();
    }

    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }
    await sendLongReply(ctx, formatProductsList(res.data, query));
  }

  async function showOrders(ctx) {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const stopTyping = startTypingLoop(ctx, logger);
    let res;
    try {
      res = await backendClient.listOrders({ token: authCtx.session.token });
    } finally {
      stopTyping();
    }

    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }

    const orders = res.data || [];
    const kb = new InlineKeyboard();
    for (const o of orders.slice(0, 5)) {
      const code = shortCode(o.id);
      kb.text(`${code} Details`, `ord:${o.id}`);
      if (o.paymentStatus === "paid") {
        kb.text(`${code} Invoice`, `inv:${o.id}`);
      } else if (o.status === "pending_payment") {
        kb.text(`${code} Pay`, `pay:${o.id}`);
      }
      kb.row();
    }

    await sendLongReply(
      ctx,
      formatOrdersList(orders),
      orders.length > 0 ? { reply_markup: kb } : {},
    );
  }

  async function showOrderDetail(ctx, rawOrderId) {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const stopTyping = startTypingLoop(ctx, logger);
    let resolved;
    let res;
    try {
      resolved = await resolveOrderId(rawOrderId, authCtx.session.token);
      if (resolved.ok) {
        res = await backendClient.getOrder({
          orderId: resolved.orderId,
          token: authCtx.session.token,
        });
      }
    } finally {
      stopTyping();
    }

    if (!resolved.ok) {
      if (resolved.errorRes) {
        await handleBackendError(ctx, authCtx.tgUserId, resolved.errorRes);
      } else {
        await ctx.reply(resolved.message);
      }
      return;
    }

    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }

    await sendLongReply(ctx, formatOrderDetail(res.data), {
      reply_markup: buildOrderActionsKeyboard(res.data, config.frontendBaseUrl),
    });
  }

  async function sendPaymentLink(ctx, rawOrderId) {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const stopTyping = startTypingLoop(ctx, logger);
    let resolved;
    let orderRes;
    let payRes;
    try {
      resolved = await resolveOrderId(rawOrderId, authCtx.session.token);
      if (resolved.ok) {
        orderRes = await backendClient.getOrder({
          orderId: resolved.orderId,
          token: authCtx.session.token,
        });
        if (orderRes.ok) {
          payRes = await backendClient.createPaymentOrder({
            orderId: resolved.orderId,
            token: authCtx.session.token,
          });
        }
      }
    } finally {
      stopTyping();
    }

    if (!resolved.ok) {
      if (resolved.errorRes) await handleBackendError(ctx, authCtx.tgUserId, resolved.errorRes);
      else await ctx.reply(resolved.message);
      return;
    }
    if (!orderRes.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, orderRes);
      return;
    }
    if (!payRes.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, payRes);
      return;
    }

    const { text, orderUrl } = formatPaymentPrompt({
      paymentRequest: {
        orderId: resolved.orderId,
        amount: orderRes.data.totalAmount,
        currency: payRes.data.currency || orderRes.data.currency || "INR",
      },
      frontendBaseUrl: config.frontendBaseUrl,
    });
    const kb = new InlineKeyboard().url("Pay / View Order", orderUrl);
    await ctx.reply(text, { reply_markup: kb });
  }

  async function sendInvoiceByOrderId(ctx, rawOrderId) {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const stopTyping = startTypingLoop(ctx, logger);
    let resolved;
    let pdf;
    try {
      resolved = await resolveOrderId(rawOrderId, authCtx.session.token);
      if (resolved.ok) {
        pdf = await backendClient.fetchInvoicePdf({
          orderId: resolved.orderId,
          token: authCtx.session.token,
        });
      }
    } finally {
      stopTyping();
    }

    if (!resolved.ok) {
      if (resolved.errorRes) await handleBackendError(ctx, authCtx.tgUserId, resolved.errorRes);
      else await ctx.reply(resolved.message);
      return;
    }

    if (!pdf.ok) {
      if (pdf.status === 401) {
        await linksStore.remove(authCtx.tgUserId);
        await ctx.reply("Your session expired. Please /login again.");
      } else if (pdf.status === 403) {
        await ctx.reply("Invoice access denied for this customer account.");
      } else if (pdf.status === 404) {
        await ctx.reply("Invoice is not ready yet for this order (payment may still be pending).");
      } else {
        await ctx.reply("Could not download the invoice PDF right now. Please try again later.");
      }
      return;
    }

    const file = new InputFile(pdf.buffer, pdf.filename);
    await ctx.replyWithDocument(file, {
      caption: `Invoice for order ${shortCode(pdf.orderId)}`,
    });
  }

  async function showComplaints(ctx) {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const stopTyping = startTypingLoop(ctx, logger);
    let res;
    try {
      res = await backendClient.listComplaints({ token: authCtx.session.token });
    } finally {
      stopTyping();
    }

    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }
    await sendLongReply(ctx, formatComplaintsList(res.data));
  }

  async function showReturns(ctx) {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const stopTyping = startTypingLoop(ctx, logger);
    let res;
    try {
      res = await backendClient.listReturns({ token: authCtx.session.token });
    } finally {
      stopTyping();
    }

    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }
    await sendLongReply(ctx, formatReturnsList(res.data));
  }

  async function showNotifications(ctx) {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const stopTyping = startTypingLoop(ctx, logger);
    let res;
    try {
      res = await backendClient.listNotifications({ token: authCtx.session.token });
    } finally {
      stopTyping();
    }

    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }

    const extra =
      res.data.unreadCount > 0
        ? { reply_markup: new InlineKeyboard().text("Mark All Read", "notif:readall") }
        : {};
    await sendLongReply(ctx, formatNotificationsList(res.data), extra);
  }

  bot.catch((err) => {
    const updateId = err?.ctx?.update?.update_id ?? "unknown";
    const e = err?.error;
    if (e instanceof GrammyError) {
      logger.error(
        `[bot] update ${updateId} GrammyError: ${redactSecret(e.description, config.telegramBotToken)}`,
      );
    } else if (e instanceof HttpError) {
      logger.error(
        `[bot] update ${updateId} HttpError: ${redactSecret(e.message, config.telegramBotToken)}`,
      );
    } else {
      logger.error(
        `[bot] update ${updateId} error: ${redactSecret(e?.message || "unknown error", config.telegramBotToken)}`,
      );
    }
    if (err?.ctx?.reply) {
      err.ctx.reply("Something went wrong handling that message. Please try again.").catch(() => {});
    }
  });

  bot.command("start", async (ctx) => {
    const tgUserId = ctx.from?.id;
    const session = tgUserId ? await linksStore.get(tgUserId) : null;
    const kb = buildQuickMenuKeyboard(Boolean(session?.token));
    await ctx.reply(formatStartGreeting({ session }), kb ? { reply_markup: kb } : {});
  });

  bot.command("help", async (ctx) => {
    const tgUserId = ctx.from?.id;
    const session = tgUserId ? await linksStore.get(tgUserId) : null;
    await sendLongReply(ctx, formatHelpMessage({ session }));
  });

  bot.command("login", async (ctx) => {
    const tgUserId = ctx.from?.id;
    if (!tgUserId) {
      await ctx.reply("Unable to identify your Telegram user ID.");
      return;
    }

    if (typeof ctx.deleteMessage === "function") {
      ctx.deleteMessage().catch(() => {});
    }

    const rawArg = String(ctx.match || "").trim();
    const firstSpace = rawArg.search(/\s/);
    if (firstSpace <= 0) {
      await ctx.reply(
        [
          "Usage: /login <email> <password>",
          "Example: /login customer@store.in mypassword",
          "",
          `Note: If you registered via Google Sign-In, set a password once at ${config.frontendBaseUrl}/account (or use /signup with another email).`,
        ].join("\n"),
      );
      return;
    }

    const email = rawArg.slice(0, firstSpace).trim();
    const password = rawArg.slice(firstSpace + 1).trim();
    if (!email || !password) {
      await ctx.reply("Usage: /login <email> <password>");
      return;
    }

    const stopTyping = startTypingLoop(ctx, logger);
    let authRes;
    try {
      authRes = await backendClient.loginCustomer({ email, password });
    } finally {
      stopTyping();
    }

    if (!authRes.ok) {
      logger.warn(`[auth] /login failed for tgUser=${tgUserId}: ${authRes.code || "ERROR"}`);
      const extraHint =
        authRes.code === "INVALID_CREDENTIALS"
          ? `\n\nIf you created this account with Google Sign-In, set a password once at ${config.frontendBaseUrl}/account first, or create a new password account with /signup.`
          : "";
      await ctx.reply(`Sign-in failed: ${authRes.message}${extraHint}`);
      return;
    }

    await linksStore.set(tgUserId, {
      userId: authRes.user.id,
      token: authRes.token,
      email: authRes.user.email || email,
      name: authRes.user.name || null,
      businessName: authRes.user.businessName || null,
    });

    logger.log(`[auth] /login ok for tgUser=${tgUserId} -> customer=${authRes.user.id}`);
    await ctx.reply(
      `Signed in as ${authRes.user.name || authRes.user.email}${authRes.mode === "mock" ? " (mock mode)" : ""}. Tap a tool below or type any message!`,
      { reply_markup: buildQuickMenuKeyboard(true) },
    );
  });

  bot.command("signup", async (ctx) => {
    const tgUserId = ctx.from?.id;
    if (!tgUserId) {
      await ctx.reply("Unable to identify your Telegram user ID.");
      return;
    }

    if (typeof ctx.deleteMessage === "function") {
      ctx.deleteMessage().catch(() => {});
    }

    const rawArg = String(ctx.match || "").trim();
    let ownerName = "";
    let businessName = "";
    let email = "";
    let password = "";

    if (rawArg.includes("|")) {
      const parts = rawArg.split("|").map((p) => p.trim()).filter(Boolean);
      if (parts.length === 3) {
        [ownerName, email, password] = parts;
      } else if (parts.length === 4) {
        [ownerName, businessName, email, password] = parts;
      }
    } else if (rawArg) {
      // Allow space-separated fallback: /signup Your Name email@example.com password123
      const tokens = rawArg.split(/\s+/).filter(Boolean);
      if (tokens.length >= 3) {
        password = tokens[tokens.length - 1];
        email = tokens[tokens.length - 2];
        ownerName = tokens.slice(0, -2).join(" ");
      }
    }

    if (!ownerName || !email || !password) {
      await ctx.reply(
        [
          "Usage: /signup <name> | <email> | <password>",
          "Example: /signup Ravi Kumar | ravi@store.in | pass1234",
          "Optional business name: /signup <name> | <businessName> | <email> | <password>",
        ].join("\n"),
      );
      return;
    }

    const stopTyping = startTypingLoop(ctx, logger);
    let authRes;
    try {
      authRes = await backendClient.signupCustomer({ ownerName, businessName, email, password });
    } finally {
      stopTyping();
    }

    if (!authRes.ok) {
      logger.warn(`[auth] /signup failed for tgUser=${tgUserId}: ${authRes.code || "ERROR"}`);
      const extraHint =
        authRes.code === "CONFLICT" || authRes.code === "EMAIL_EXISTS"
          ? `\n\nUse /login <email> <password> to sign in, or if you registered via Google Sign-In set a password at ${config.frontendBaseUrl}/account.`
          : "";
      await ctx.reply(`Registration failed: ${authRes.message}${extraHint}`);
      return;
    }

    await linksStore.set(tgUserId, {
      userId: authRes.user.id,
      token: authRes.token,
      email: authRes.user.email || email,
      name: authRes.user.name || ownerName,
      businessName: authRes.user.businessName || businessName || ownerName,
    });

    logger.log(`[auth] /signup ok for tgUser=${tgUserId} -> customer=${authRes.user.id}`);
    await ctx.reply(
      `Account created & signed in as ${authRes.user.name || email}${authRes.mode === "mock" ? " (mock mode)" : ""}. Tap a tool below or start ordering!`,
      { reply_markup: buildQuickMenuKeyboard(true) },
    );
  });

  bot.command("whoami", async (ctx) => {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const meRes = await backendClient.getMe({ token: authCtx.session.token });
    if (!meRes.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, meRes);
      return;
    }
    const u = meRes.data;
    await ctx.reply(
      [
        `Name: ${u.name || "—"}`,
        `Business: ${u.businessName || "—"}`,
        `Email: ${u.email || "—"}`,
        `Role: ${u.role}`,
        `Customer ID: ${u.id}`,
      ].join("\n"),
    );
  });

  const handleLogout = async (ctx) => {
    const tgUserId = ctx.from?.id;
    if (!tgUserId) return;

    const removed = await linksStore.remove(tgUserId);
    if (removed) {
      await ctx.reply("Signed out successfully. Use /login <email> <password> to sign in again.");
    } else {
      await ctx.reply("No active customer session found for this Telegram account.");
    }
  };

  bot.command("logout", handleLogout);
  bot.command("unlink", handleLogout);

  bot.command("products", (ctx) => showProducts(ctx, ctx.match || ""));
  bot.command("catalog", (ctx) => showProducts(ctx, ctx.match || ""));
  bot.command("orders", (ctx) => showOrders(ctx));

  bot.command("order", async (ctx) => {
    const arg = String(ctx.match || "").trim();
    if (!arg) {
      await ctx.reply("Usage: /order <orderId>\nTip: Run /orders to see your order IDs.");
      return;
    }
    await showOrderDetail(ctx, arg);
  });

  bot.command("pay", async (ctx) => {
    const arg = String(ctx.match || "").trim();
    if (!arg) {
      await ctx.reply("Usage: /pay <orderId>\nTip: Run /orders to see pending orders.");
      return;
    }
    await sendPaymentLink(ctx, arg);
  });

  bot.command("invoice", async (ctx) => {
    const arg = String(ctx.match || "").trim();
    if (!arg) {
      await ctx.reply("Usage: /invoice <orderId>\nTip: Run /orders to see paid orders.");
      return;
    }
    await sendInvoiceByOrderId(ctx, arg);
  });

  bot.command("complaints", (ctx) => showComplaints(ctx));

  bot.command("complain", async (ctx) => {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const parts = String(ctx.match || "").split("|").map((p) => p.trim()).filter(Boolean);
    if (parts.length < 3) {
      await ctx.reply("Usage: /complain <orderId> | <itemName> | <issue>");
      return;
    }

    const [rawOrderId, itemName, ...issueParts] = parts;
    const issue = issueParts.join(" | ");
    const stopTyping = startTypingLoop(ctx, logger);
    let resolved;
    let res;
    try {
      resolved = await resolveOrderId(rawOrderId, authCtx.session.token);
      if (resolved.ok) {
        res = await backendClient.createComplaint({
          orderId: resolved.orderId,
          itemName,
          issue,
          token: authCtx.session.token,
        });
      }
    } finally {
      stopTyping();
    }

    if (!resolved.ok) {
      if (resolved.errorRes) await handleBackendError(ctx, authCtx.tgUserId, resolved.errorRes);
      else await ctx.reply(resolved.message);
      return;
    }
    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }

    await ctx.reply(
      `Complaint logged (${shortCode(res.data?.id || "new", "CMP")}) for ${itemName} on order ${shortCode(resolved.orderId)}. The store owner will review and reply.`,
    );
  });

  bot.command("returns", (ctx) => showReturns(ctx));

  bot.command("return", async (ctx) => {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const parts = String(ctx.match || "").split("|").map((p) => p.trim()).filter(Boolean);
    if (parts.length < 3) {
      await ctx.reply("Usage: /return <orderId> | <itemName> | <reason>");
      return;
    }

    const [rawOrderId, itemName, ...reasonParts] = parts;
    const reason = reasonParts.join(" | ");
    const stopTyping = startTypingLoop(ctx, logger);
    let resolved;
    let res;
    try {
      resolved = await resolveOrderId(rawOrderId, authCtx.session.token);
      if (resolved.ok) {
        res = await backendClient.createReturn({
          orderId: resolved.orderId,
          itemName,
          reason,
          token: authCtx.session.token,
        });
      }
    } finally {
      stopTyping();
    }

    if (!resolved.ok) {
      if (resolved.errorRes) await handleBackendError(ctx, authCtx.tgUserId, resolved.errorRes);
      else await ctx.reply(resolved.message);
      return;
    }
    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }

    const status = res.data?.status || "submitted";
    const notice = res.data?.pendingApproval
      ? "\n" + formatPendingApprovalNotice(res.data.pendingApproval)
      : "";
    await ctx.reply(
      `Return request for ${itemName} on order ${shortCode(resolved.orderId)}: ${status}.${notice}`,
    );
  });

  bot.command("cancel", async (ctx) => {
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;

    const parts = String(ctx.match || "").split("|").map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2) {
      await ctx.reply("Usage: /cancel <orderId> | <reason>");
      return;
    }

    const [rawOrderId, ...reasonParts] = parts;
    const reason = reasonParts.join(" | ");
    const stopTyping = startTypingLoop(ctx, logger);
    let resolved;
    let res;
    try {
      resolved = await resolveOrderId(rawOrderId, authCtx.session.token);
      if (resolved.ok) {
        res = await backendClient.createCancellation({
          orderId: resolved.orderId,
          reason,
          token: authCtx.session.token,
        });
      }
    } finally {
      stopTyping();
    }

    if (!resolved.ok) {
      if (resolved.errorRes) await handleBackendError(ctx, authCtx.tgUserId, resolved.errorRes);
      else await ctx.reply(resolved.message);
      return;
    }
    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }

    const status = res.data?.status || "submitted";
    const refundInfo = res.data?.refundStatus
      ? ` Refund: ${res.data.refundStatus}${res.data.refundAmount ? ` (${formatRupees(res.data.refundAmount)})` : ""}.`
      : "";
    await ctx.reply(
      `Cancellation for order ${shortCode(resolved.orderId)}: ${status}.${refundInfo}`,
    );
  });

  bot.command("notifications", (ctx) => showNotifications(ctx));

  // Inline menu & action button callbacks
  bot.callbackQuery("menu:products", async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    await showProducts(ctx, "");
  });
  bot.callbackQuery("menu:orders", async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    await showOrders(ctx);
  });
  bot.callbackQuery("menu:complaints", async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    await showComplaints(ctx);
  });
  bot.callbackQuery("menu:returns", async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    await showReturns(ctx);
  });
  bot.callbackQuery("menu:notifications", async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    await showNotifications(ctx);
  });
  bot.callbackQuery("menu:help", async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const tgUserId = ctx.from?.id;
    const session = tgUserId ? await linksStore.get(tgUserId) : null;
    await sendLongReply(ctx, formatHelpMessage({ session }));
  });

  bot.callbackQuery("notif:readall", async (ctx) => {
    await ctx.answerCallbackQuery({ text: "Marking notifications read..." }).catch(() => {});
    const authCtx = await requireSession(ctx);
    if (!authCtx) return;
    const res = await backendClient.markAllNotificationsRead({ token: authCtx.session.token });
    if (!res.ok) {
      await handleBackendError(ctx, authCtx.tgUserId, res);
      return;
    }
    await ctx.reply("All notifications marked as read.");
  });

  bot.callbackQuery(/^ord:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    await showOrderDetail(ctx, ctx.match[1]);
  });

  bot.callbackQuery(/^inv:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery({ text: "Fetching invoice PDF..." }).catch(() => {});
    await sendInvoiceByOrderId(ctx, ctx.match[1]);
  });

  bot.callbackQuery(/^pay:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery({ text: "Preparing payment link..." }).catch(() => {});
    await sendPaymentLink(ctx, ctx.match[1]);
  });

  bot.on("message:text", async (ctx) => {
    const tgUserId = ctx.from?.id;
    if (!tgUserId) return;

    if (!allowRequest(tgUserId)) {
      await ctx.reply("Too many messages in a short time (limit: 20/min). Please wait a minute and try again.");
      return;
    }

    const session = await linksStore.get(tgUserId);
    if (!session?.token) {
      await ctx.reply(formatAuthRequiredMessage());
      return;
    }

    const chatId = ctx.chat?.id ?? tgUserId;
    const sessionId = `tg-${chatId}`;
    const message = String(ctx.msg.text || "").trim();
    if (!message) return;
    if (message.length > 1000) {
      await ctx.reply("Message is too long (maximum 1000 characters). Please shorten it and try again.");
      return;
    }

    const stopTyping = startTypingLoop(ctx, logger);
    let response;
    try {
      response = await backendClient.sendChatMessage({
        sessionId,
        message,
        token: session.token,
      });
    } finally {
      stopTyping();
    }

    if (!response.ok) {
      if (response.code === "UNAUTHORIZED") {
        await linksStore.remove(tgUserId);
        await ctx.reply(
          "Your session expired or is invalid. Please sign in again:\n/login <email> <password>",
        );
      } else if (response.code === "RATE_LIMITED") {
        await ctx.reply("You have reached the chat rate/daily limit. Please try again later.");
      } else {
        await ctx.reply(FRIENDLY_BACKEND_FALLBACK);
      }
      return;
    }

    await deliverChatResult({
      ctx,
      result: response.data,
      token: session.token,
      backendClient,
      config,
      logger,
    });
  });

  bot.on("message", async (ctx) => {
    const tgUserId = ctx.from?.id;
    if (tgUserId && !allowRequest(tgUserId)) {
      return;
    }
    await ctx.reply(
      "Please send a text message or command (/help). Photos, stickers, voice notes, and files are not supported yet.",
    );
  });

  return bot;
}
