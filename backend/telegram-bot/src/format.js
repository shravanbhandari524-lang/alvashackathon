const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;

/**
 * UNCONFIRMED UNIT ASSUMPTION (centralised):
 * Whether POST /api/chat `paymentRequest.amount` is in rupees or paise is not
 * explicitly specified in AGENTS.md section 7. Change this flag in ONE place if
 * the backend ever switches units (false = rupees, true = paise).
 */
export const PAYMENT_AMOUNT_IS_PAISE = false;

export const FRIENDLY_BACKEND_FALLBACK =
  "Maaf kijiye, abhi store assistant server se connect nahi ho paa raha hai. Kripya thodi der baad dubara try karein.\n" +
  "(Sorry, I could not reach the store assistant right now. Please try again in a moment.)";

export function convertPaymentAmount(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num < 0) return 0;
  return PAYMENT_AMOUNT_IS_PAISE ? num / 100 : num;
}

export function formatRupees(amount, currency = "INR") {
  const num = Number(amount);
  if (!Number.isFinite(num)) return "—";
  const curr = String(currency || "INR").toUpperCase();
  if (curr === "INR") {
    return `₹${num.toLocaleString("en-IN", {
      minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${curr} ${num.toFixed(2)}`;
}

export function formatPaymentAmount(amount, currency = "INR") {
  return formatRupees(convertPaymentAmount(amount), currency);
}

export function shortCode(id, prefix = "ORD") {
  const raw = String(id || "").trim();
  if (!raw) return "—";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(raw)) {
    return `${prefix}-${raw.slice(0, 6).toUpperCase()}`;
  }
  return raw;
}

/**
 * Cleans Markdown tables/headings from LLM replies into clean Telegram plain text
 * without losing table columns or crashing on MarkdownV2 escaping.
 */
export function cleanMarkdownForTelegram(text) {
  const lines = String(text ?? "").split("\n");
  const out = [];

  for (const line of lines) {
    const trimmed = line.trim();
    // Skip Markdown table separator rows like |---|---|---|
    if (/^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(trimmed)) {
      continue;
    }
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const cells = trimmed
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim().replace(/\*\*/g, ""))
        .filter(Boolean);
      if (cells.length > 0) {
        out.push(`• ${cells.join(" | ")}`);
      }
      continue;
    }
    const cleaned = line
      .replace(/^#{1,6}\s+/g, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1");
    out.push(cleaned);
  }

  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function splitMessage(text, maxLen = TELEGRAM_MAX_MESSAGE_LENGTH) {
  const input = String(text ?? "").trim();
  if (!input) return [];
  if (input.length <= maxLen) return [input];

  const chunks = [];
  let remaining = input;

  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen);
    let splitAt = slice.lastIndexOf("\n\n");
    if (splitAt < Math.floor(maxLen * 0.5)) {
      splitAt = slice.lastIndexOf("\n");
    }
    if (splitAt < Math.floor(maxLen * 0.5)) {
      splitAt = slice.lastIndexOf(" ");
    }
    if (splitAt <= 0) {
      splitAt = maxLen;
    }

    const head = remaining.slice(0, splitAt).trimEnd();
    if (head) chunks.push(head);
    remaining = remaining.slice(splitAt).trimStart();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

export function formatPendingApprovalNotice(pendingApproval) {
  if (!pendingApproval) return null;
  const kind = pendingApproval.kind
    ? ` (${String(pendingApproval.kind).replace(/_/g, " ")})`
    : "";
  return `Note: Your request${kind} requires owner review. The store owner has been notified and will review it shortly.`;
}

export function formatPaymentPrompt({ paymentRequest, frontendBaseUrl }) {
  const orderId = String(paymentRequest.orderId);
  const amountText = formatPaymentAmount(
    paymentRequest.amount,
    paymentRequest.currency || "INR",
  );
  const baseUrl = String(frontendBaseUrl || "http://localhost:3000").replace(/\/+$/, "");
  const orderUrl = `${baseUrl}/orders/${encodeURIComponent(orderId)}`;

  const text = [
    `Order ${shortCode(orderId)} is ready for payment.`,
    `Order ID: ${orderId}`,
    `Amount due: ${amountText} (${paymentRequest.currency || "INR"})`,
    `Tap the button below to complete payment on the web checkout page.`,
  ].join("\n");

  return { text, orderUrl, orderId, amountText };
}

export function extractInvoiceOrderId(attachment) {
  const rawUrl = String(attachment?.url || "").trim();
  const match = rawUrl.match(/\/api\/invoices\/([^/?#]+)/i);
  if (match?.[1]) return decodeURIComponent(match[1]);
  return null;
}

export function formatProductsList(products, query = "") {
  if (!products.length) {
    return query
      ? `No matching products found for "${query}". Try a shorter keyword or /products.`
      : "No products are currently available in the catalog.";
  }

  const lines = [
    query ? `Catalog search for "${query}" (${products.length}):` : `Catalog (${products.length} items):`,
    "",
  ];
  for (const p of products.slice(0, 20)) {
    const price = p.unitPrice !== null && p.unitPrice !== undefined ? formatRupees(p.unitPrice) : "—";
    const stockNote = p.inStock ? `${p.stock} in stock` : "Out of stock";
    lines.push(`• ${p.name} — ${price} (${stockNote})`);
  }
  lines.push("");
  lines.push("To order, just type naturally, e.g. \"2 kg Rice aur 3 Tata Salt bhej do\".");
  return lines.join("\n");
}

export function formatOrdersList(orders) {
  if (!orders.length) {
    return "You have no orders yet. Send a message like \"2 bag Basmati rice bhej do\" to place your first order!";
  }

  const lines = [`Your recent orders (${orders.length}):`, ""];
  for (const o of orders.slice(0, 8)) {
    const code = shortCode(o.id);
    const total = formatRupees(o.totalAmount, o.currency || "INR");
    const itemsPreview = (o.items || [])
      .slice(0, 2)
      .map((it) => `${it.quantity}× ${it.productName || it.name || "Item"}`)
      .join(", ");
    lines.push(
      `• ${code} | ${total} | Order: ${o.status} | Payment: ${o.paymentStatus}${itemsPreview ? `\n  Items: ${itemsPreview}` : ""}`,
    );
  }
  return lines.join("\n");
}

export function formatOrderDetail(order) {
  const lines = [
    `Order ${shortCode(order.id)}`,
    `Full ID: ${order.id}`,
    `Order Status: ${order.status}`,
    `Payment Status: ${order.paymentStatus}`,
    `Total: ${formatRupees(order.totalAmount, order.currency || "INR")}`,
    "",
    "Items:",
  ];

  for (const it of order.items || []) {
    lines.push(
      `• ${it.quantity}× ${it.productName || it.name || "Item"} @ ${formatRupees(it.unitPrice)} = ${formatRupees(it.lineTotal)}`,
    );
  }

  if (order.refundStatus) {
    lines.push("");
    lines.push(
      `Refund: ${order.refundStatus}${order.refundAmount ? ` (${formatRupees(order.refundAmount)})` : ""}`,
    );
  }

  if (Array.isArray(order.fulfillmentHistory) && order.fulfillmentHistory.length > 0) {
    lines.push("");
    lines.push("Timeline:");
    for (const h of order.fulfillmentHistory.slice(-4)) {
      lines.push(`• ${h.status || "update"}${h.note ? ` — ${h.note}` : ""}`);
    }
  }

  return lines.join("\n");
}

export function formatComplaintsList(complaints) {
  if (!complaints.length) {
    return [
      "You have no complaints logged.",
      "To file one via command: /complain <orderId> | <itemName> | <issue>",
      "Or just describe the issue in chat.",
    ].join("\n");
  }

  const lines = [`Your complaints (${complaints.length}):`, ""];
  for (const c of complaints.slice(0, 8)) {
    lines.push(`• ${shortCode(c.id, "CMP")} | Order ${shortCode(c.orderId)} | ${c.item || c.item_name} — ${c.status}`);
    lines.push(`  Issue: ${c.issue || c.subject || ""}`);
    const latestReply = Array.isArray(c.replies) && c.replies.length ? c.replies[c.replies.length - 1] : null;
    if (latestReply?.message) {
      lines.push(`  Owner reply: ${latestReply.message}`);
    }
  }
  return lines.join("\n");
}

export function formatReturnsList(returns) {
  if (!returns.length) {
    return [
      "You have no return or cancellation requests.",
      "Commands: /return <orderId> | <itemName> | <reason> or /cancel <orderId> | <reason>",
      "Or just ask in chat.",
    ].join("\n");
  }

  const lines = [`Your returns & cancellations (${returns.length}):`, ""];
  for (const r of returns.slice(0, 8)) {
    const label = r.item || r.item_name || "Order cancellation";
    lines.push(`• ${shortCode(r.id, "RET")} | Order ${shortCode(r.orderId)} | ${label} — ${r.status}`);
    if (r.reason) lines.push(`  Reason: ${r.reason}`);
    if (r.refundStatus) {
      lines.push(`  Refund: ${r.refundStatus}${r.refundAmount ? ` (${formatRupees(r.refundAmount)})` : ""}`);
    }
  }
  return lines.join("\n");
}

export function formatNotificationsList({ notifications = [], unreadCount = 0 }) {
  if (!notifications.length) {
    return "No notifications yet.";
  }

  const lines = [`Notifications (${unreadCount} unread):`, ""];
  for (const n of notifications.slice(0, 10)) {
    const tag = n.readAt ? "" : "[NEW] ";
    lines.push(`• ${tag}${n.title}: ${n.body}`);
  }
  return lines.join("\n");
}

export function formatAuthRequiredMessage() {
  return [
    "You are not signed in yet (customer accounts only).",
    "",
    "Sign in with your email & password:",
    "/login <email> <password>",
    "",
    "Or create a new customer account:",
    "/signup <name> | <email> | <password>",
  ].join("\n");
}

export function formatStartGreeting({ session }) {
  const lines = [
    "Namaste! Welcome to Vendora AI on Telegram (Customers Only).",
    "",
    "Everything you can do here (English, Hinglish, Hindi):",
    "• Browse catalog & live prices (/products)",
    "• Place orders & pay via Razorpay (/orders, /pay)",
    "• Download GST invoice PDFs (/invoice)",
    "• File & track complaints (/complaints, /complain)",
    "• Request cancellations & returns (/returns, /return, /cancel)",
    "• Check order updates & alerts (/notifications)",
    "",
  ];
  if (session?.token) {
    const label = session.name || session.email || session.userId;
    lines.push(`Signed in as: ${label}`);
    lines.push("Tap a quick action below or send any message to chat!");
  } else {
    lines.push("To get started, sign in with your customer account:");
    lines.push("/login <email> <password>");
    lines.push("Or register a new customer account:");
    lines.push("/signup <name> | <email> | <password>");
  }
  return lines.join("\n");
}

export function formatHelpMessage({ session }) {
  const lines = [
    "Vendora AI Telegram Tools (Customer Only):",
    "",
    "Account:",
    "/login <email> <password> — Sign in as a customer",
    "/signup <name> | <email> | <password> — Create customer account",
    "/whoami — View your profile",
    "/logout — Sign out (alias: /unlink)",
    "",
    "Shopping & Orders:",
    "/products [query] — Search catalog, prices & stock",
    "/orders — List your orders (with Pay & Invoice buttons)",
    "/order <orderId> — Order details & timeline",
    "/pay <orderId> — Get Razorpay web checkout link",
    "/invoice <orderId> — Download PDF invoice here",
    "",
    "Support & Alerts:",
    "/complaints — View complaints & owner replies",
    "/complain <orderId> | <item> | <issue> — File a complaint",
    "/returns — View returns & refund status",
    "/return <orderId> | <item> | <reason> — Request a return",
    "/cancel <orderId> | <reason> — Request cancellation",
    "/notifications — View order & support alerts",
    "",
    "Or just chat naturally in English / Hinglish:",
    "• \"Tata Salt ka rate aur stock batao\"",
    "• \"2 bag Basmati rice bhej do\"",
    "• \"Mera last order status aur invoice bhejo\"",
    "",
    session?.token
      ? `Status: Signed in as ${session.email || session.name || session.userId}`
      : "Status: Not signed in yet. Use /login <email> <password>",
  ];
  return lines.join("\n");
}
