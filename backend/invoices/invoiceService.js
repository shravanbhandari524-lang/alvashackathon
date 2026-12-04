import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { logEvent } from "../audit/logger.js";
import { getOrderByIdScoped } from "../orders/orderService.js";
import { AppError } from "../middleware/error.middleware.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INVOICES_DIR = path.resolve(__dirname, "../logs/invoices");

function formatINR(amount) {
  return `INR ${Number(amount || 0).toFixed(2)}`;
}

function formatIstDate(iso) {
  try {
    return new Date(iso || Date.now()).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return String(iso || "");
  }
}

/** Render a PDF invoice buffer for a paid order. */
export function renderInvoicePdfBuffer(order, seller = null) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const sellerName =
      seller?.business_name || "Bharat Wholesale Ops Copilot";
    const sellerOwner = seller?.owner_name ? `Owner: ${seller.owner_name}` : "";
    const sellerPhone = seller?.phone ? `Phone: ${seller.phone}` : "";
    const invoiceNumber =
      order.invoiceNumber || `INV-${order.id.slice(0, 8).toUpperCase()}`;

    // Header
    doc.fontSize(20).text("TAX INVOICE", { align: "right" });
    doc.moveUp();
    doc.fontSize(16).text(sellerName, { align: "left" });
    if (sellerOwner || sellerPhone) {
      doc
        .fontSize(10)
        .fillColor("#444444")
        .text([sellerOwner, sellerPhone].filter(Boolean).join(" | "));
    }
    doc.moveDown();

    doc.strokeColor("#cccccc").moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(0.8);

    // Invoice & Order Metadata
    doc.fillColor("#000000").fontSize(10);
    doc.text(`Invoice Number: ${invoiceNumber}`);
    doc.text(`Invoice Date (IST): ${formatIstDate(order.paidAt || order.createdAt)}`);
    doc.text(`Order ID: ${order.id}`);
    doc.text(`Payment ID: ${order.razorpayPaymentId || "N/A"}`);
    doc.text(`Payment Status: ${String(order.paymentStatus || "paid").toUpperCase()}`);
    doc.moveDown(0.5);
    doc.text(`Billed To: ${order.customerName || "Customer"} (ID: ${order.userId || "N/A"})`);
    doc.moveDown(1);

    // Table Header
    const tableTop = doc.y;
    doc.fontSize(10).font("Helvetica-Bold");
    doc.text("Item", 50, tableTop, { width: 200 });
    doc.text("Qty", 260, tableTop, { width: 60, align: "right" });
    doc.text("Unit Price", 330, tableTop, { width: 95, align: "right" });
    doc.text("Line Total", 435, tableTop, { width: 110, align: "right" });
    doc.moveDown(0.4);
    doc.strokeColor("#888888").moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(0.5);

    // Table Rows
    doc.font("Helvetica").fontSize(10);
    for (const item of order.items || []) {
      const y = doc.y;
      const label = item.unit
        ? `${item.productName} (${item.unit})`
        : item.productName;
      doc.text(label, 50, y, { width: 200 });
      doc.text(String(item.quantity), 260, y, { width: 60, align: "right" });
      doc.text(formatINR(item.unitPrice), 330, y, { width: 95, align: "right" });
      doc.text(formatINR(item.lineTotal), 435, y, { width: 110, align: "right" });
      doc.moveDown(0.6);
    }

    doc.moveDown(0.4);
    doc.strokeColor("#cccccc").moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(0.6);

    // Totals
    doc.fontSize(10).font("Helvetica");
    doc.text(`Subtotal: ${formatINR(order.subtotal)}`, { align: "right" });
    doc.text(`GST: ${formatINR(order.gstAmount)}`, { align: "right" });
    doc.fontSize(12).font("Helvetica-Bold");
    doc.text(`Grand Total: ${formatINR(order.totalAmount)}`, { align: "right" });
    doc.moveDown(1.5);

    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#666666")
      .text("Thank you for your business. Prices are locked as of order confirmation.", {
        align: "center",
      });

    doc.end();
  });
}

/**
 * Retrieve or generate (once) the PDF invoice for a paid order, enforcing ownership.
 */
export async function getInvoicePdf(orderId, auth) {
  const order = await getOrderByIdScoped(orderId, auth);

  if (order.paymentStatus !== "paid" && order.paymentStatus !== "refunded") {
    throw new AppError(
      409,
      "ORDER_NOT_PAID",
      "Invoice is only available after payment is verified",
    );
  }

  const invoiceNumber =
    order.invoiceNumber || `INV-${order.id.slice(0, 8).toUpperCase()}`;
  const filePath = path.join(INVOICES_DIR, `${order.id}.pdf`);
  const filename = `${invoiceNumber}.pdf`;

  try {
    const cached = await fs.readFile(filePath);
    return { buffer: cached, filename, invoiceNumber };
  } catch {
    // Generate once and cache on disk
  }

  let seller = null;
  if (order.userId) {
    const { data } = await runExternal(
      () =>
        supabase
          .from("users")
          .select("business_name, owner_name, phone")
          .eq("id", order.userId)
          .maybeSingle(),
      { label: "supabase:invoice_seller" },
    );
    seller = data || null;
  }

  const buffer = await renderInvoicePdfBuffer(order, seller);
  await fs.mkdir(INVOICES_DIR, { recursive: true });
  await fs.writeFile(filePath, buffer);

  await logEvent({
    actor: auth.userId || auth.role || "system",
    role: auth.role || "system",
    action: "invoice:generate",
    source: "invoiceService",
    input: { orderId: order.id },
    output: { invoiceNumber, bytes: buffer.length },
    status: "ok",
  });

  return { buffer, filename, invoiceNumber };
}
