// seed.js -> node ./db/seed.js               (idempotent: seeds users, 48+ categorized products + 2 soft-deleted items, 260+ multilingual aliases, and full-year realistic Vendora AI business data when empty)
//            node ./db/seed.js --fill-revenue (backfills only missing empty revenue months in the current & previous IST years without modifying recent orders, stock, users, or chat)
//            node ./db/seed.js --reset        (clears operational & catalog data in FK-safe order while preserving real registered customer accounts & owner admin ID, then seeds everything cleanly)
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import supabase from "./db.js";
import { GROCERY, SUPPLEMENT } from "./groceryDataset.js";
import { refreshIndex } from "../tools/match.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGS_DIR = path.resolve(__dirname, "../logs");
const reset = process.argv.includes("--reset");
const fillRevenue = process.argv.includes("--fill-revenue");
const NIL_UUID = "00000000-0000-0000-0000-000000000000";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const PRIMARY_OWNER_ID = "ef07e1bb-168b-4087-a30b-d95df621c62d";
const SECONDARY_OWNER_ID = "43ed05df-6a6f-4186-800f-8412190bc6d9";

const DEMO_USERS = [
  {
    id: PRIMARY_OWNER_ID,
    business_name: "Vendora AI",
    owner_name: "Vendora Owner",
    phone: "9999900001",
    email: "owner@vendora.ai",
    role: "admin",
  },
  {
    id: SECONDARY_OWNER_ID,
    business_name: "Ravi Stores",
    owner_name: "Ravi",
    phone: "9999900002",
    role: "customer",
  },
  {
    business_name: "Meena Kirana Store",
    owner_name: "Meena",
    phone: "9999900003",
    role: "customer",
  },
  {
    business_name: "Kiran Stationery Mart",
    owner_name: "Kiran",
    phone: "9999900004",
    role: "customer",
  },
  {
    business_name: "Sri Lakshmi Provisions",
    owner_name: "Lakshmi",
    phone: "9999900005",
    role: "customer",
  },
  {
    business_name: "Ganesh Office Depot",
    owner_name: "Ganesh",
    phone: "9999900006",
    role: "customer",
  },
];

// [name, category, unit, unit_price, current_stock, low_stock_threshold, is_deleted?]
const CATALOG = [
  // Core Grains & Pulses
  ["Rice", "Grains & Pulses", "kg", 60, 120, 20],
  ["Basmati Rice Classic 25kg", "Grains & Pulses", "bag", 2650, 18, 6],
  ["Sona Masoori Rice 25kg", "Grains & Pulses", "bag", 1480, 24, 8],
  ["Wheat", "Grains & Pulses", "kg", 34, 95, 20],
  ["Poha (Flattened Rice)", "Grains & Pulses", "kg", 54, 42, 10],
  ["Bengal Gram", "Grains & Pulses", "kg", 88, 55, 12],
  ["Green Gram", "Grains & Pulses", "kg", 112, 40, 10],
  ["Red Gram", "Grains & Pulses", "kg", 138, 65, 15],
  ["Black Gram", "Grains & Pulses", "kg", 124, 8, 10], // low stock demo
  ["Kidney beans", "Grains & Pulses", "kg", 145, 0, 10], // out-of-stock demo
  ["Peanut", "Grains & Pulses", "kg", 118, 48, 12],

  // Flours & Sweeteners
  ["Wheat Flour", "Flours & Sweeteners", "kg", 40, 85, 15],
  ["Gram Flour", "Flours & Sweeteners", "kg", 92, 50, 10],
  ["Rice Flour", "Flours & Sweeteners", "kg", 52, 36, 10],
  ["Finger Millet Flour", "Flours & Sweeteners", "kg", 64, 28, 10],
  ["Semolina", "Flours & Sweeteners", "kg", 48, 52, 10],
  ["Sugar", "Flours & Sweeteners", "kg", 46, 70, 15],
  ["Jaggery", "Flours & Sweeteners", "kg", 68, 38, 10],
  ["Honey", "Flours & Sweeteners", "kg", 290, 20, 5],

  // Oils, Salt & Spices
  ["Salt", "Oils & Spices", "kg", 22, 65, 15],
  ["Oil", "Oils & Spices", "litre", 142, 45, 12],
  ["Sunflower Oil 1L", "Oils & Spices", "litre", 136, 60, 15],
  ["Mustard Oil 1L", "Oils & Spices", "litre", 162, 30, 10],
  ["Pure Cow Ghee 500ml", "Oils & Spices", "jar", 345, 16, 6],
  ["Turmeric", "Oils & Spices", "kg", 185, 32, 10],
  ["Cumin seeds", "Oils & Spices", "kg", 320, 6, 10], // low stock demo
  ["Mustard seeds", "Oils & Spices", "kg", 98, 34, 10],
  ["Coriander seeds", "Oils & Spices", "kg", 132, 26, 10],
  ["Black Pepper", "Oils & Spices", "kg", 640, 14, 5],
  ["Green Cardamom", "Oils & Spices", "kg", 1850, 4, 5], // low stock demo
  ["Red Chilli Powder", "Oils & Spices", "kg", 240, 28, 10],
  ["Garam Masala Pack", "Oils & Spices", "pack", 110, 40, 10],

  // Beverages & Dry Fruits
  ["Assam CTC Tea 500g", "Snacks & Beverages", "pack", 165, 45, 12],
  ["Filter Coffee Powder 500g", "Snacks & Beverages", "pack", 240, 22, 8],
  ["Cashewnuts 500g", "Dry Fruits & Misc", "pack", 460, 18, 6],
  ["California Almonds 500g", "Dry Fruits & Misc", "pack", 420, 20, 6],
  ["Golden Raisins 500g", "Dry Fruits & Misc", "pack", 195, 25, 8],

  // Stationery & Office Wholesale
  ["A4 sheets", "Stationery & Office", "ream", 260, 55, 12],
  ["Ball Pen Box", "Stationery & Office", "box", 120, 5, 10], // low stock demo
  ["Ruled Register 200p (Pack of 6)", "Stationery & Office", "pack", 360, 32, 10],
  ["Spiral Notebook A4 (Pack of 5)", "Stationery & Office", "pack", 310, 26, 8],
  ["Permanent Marker Black (Box of 10)", "Stationery & Office", "box", 180, 4, 10], // low stock demo
  ["Whiteboard Marker Box (Pack of 10)", "Stationery & Office", "box", 210, 20, 6],
  ["Heavy-Duty Stapler & Pins", "Stationery & Office", "set", 145, 28, 8],
  ["BOPP Packing Tape 2-inch (Roll of 6)", "Stationery & Office", "pack", 225, 35, 10],
  ["Glue Stick Pack (12 pcs)", "Stationery & Office", "pack", 190, 22, 6],
  ["Highlighter Set (Pack of 5)", "Stationery & Office", "pack", 95, 40, 10],
  ["Correction Pen Box (10 pcs)", "Stationery & Office", "box", 175, 19, 6],

  // Soft-deleted legacy items (so Deleted Products tab + Restore UI work cleanly)
  ["Old Cash Ledger 2025", "Stationery & Office", "book", 160, 0, 5, true],
  ["Seasonal Gift Hamper 2025", "Dry Fruits & Misc", "box", 550, 0, 5, true],
];

// Extra multilingual English/Hinglish/Hindi/Kannada/Kanglish aliases beyond groceryDataset.js
const EXTRA_ALIASES = {
  "Basmati Rice Classic 25kg": [
    ["basmati rice", "en"],
    ["basmati chawal", "hi-latn"],
    ["बासमती चावल", "hi"],
    ["biryani rice", "en"],
    ["basmati akki", "kn-latn"],
  ],
  "Sona Masoori Rice 25kg": [
    ["sona masoori", "en"],
    ["sona masuri", "hi-latn"],
    ["masoori chawal", "hi-latn"],
    ["sona akki", "kn-latn"],
    ["ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ", "kn"],
  ],
  "Poha (Flattened Rice)": [
    ["poha", "hi-latn"],
    ["avalakki", "kn-latn"],
    ["flattened rice", "en"],
    ["chivda poha", "hi-latn"],
    ["पोहा", "hi"],
    ["ಅವಲಕ್ಕಿ", "kn"],
  ],
  "Finger Millet Flour": [
    ["ragi flour", "en"],
    ["ragi atta", "hi-latn"],
    ["ragi hittu", "kn-latn"],
    ["ರಾಗಿ ಹಿಟ್ಟು", "kn"],
    ["nachni atta", "hi-latn"],
  ],
  "Sunflower Oil 1L": [
    ["sunflower oil", "en"],
    ["cooking oil", "en"],
    ["tel", "hi-latn"],
    ["sunflower tel", "hi-latn"],
    ["सूरजमुखी तेल", "hi"],
  ],
  "Mustard Oil 1L": [
    ["mustard oil", "en"],
    ["sarson ka tel", "hi-latn"],
    ["sarso tel", "hi-latn"],
    ["सरसों का तेल", "hi"],
  ],
  "Pure Cow Ghee 500ml": [
    ["ghee", "en"],
    ["cow ghee", "en"],
    ["desi ghee", "hi-latn"],
    ["tuppa", "kn-latn"],
    ["ತುಪ್ಪ", "kn"],
    ["घी", "hi"],
  ],
  "Green Cardamom": [
    ["elaichi", "hi-latn"],
    ["hari elaichi", "hi-latn"],
    ["cardamom", "en"],
    ["yelakki", "kn-latn"],
    ["ಏಲಕ್ಕಿ", "kn"],
    ["इलायची", "hi"],
  ],
  "Red Chilli Powder": [
    ["chilli powder", "en"],
    ["mirchi powder", "hi-latn"],
    ["lal mirch", "hi-latn"],
    ["menasinakayi pudi", "kn-latn"],
    ["लाल मिर्च पाउडर", "hi"],
  ],
  "Garam Masala Pack": [
    ["garam masala", "hi-latn"],
    ["masala powder", "en"],
    ["गरम मसाला", "hi"],
  ],
  "Assam CTC Tea 500g": [
    ["tea", "en"],
    ["tea powder", "en"],
    ["chai patti", "hi-latn"],
    ["chaha", "kn-latn"],
    ["चाय पत्ती", "hi"],
  ],
  "Filter Coffee Powder 500g": [
    ["coffee", "en"],
    ["coffee powder", "en"],
    ["kaapi pudi", "kn-latn"],
    ["कॉफ़ी", "hi"],
  ],
  "Cashewnuts 500g": [
    ["kaju", "hi-latn"],
    ["cashew", "en"],
    ["geru beeja", "kn-latn"],
    ["काजू", "hi"],
  ],
  "California Almonds 500g": [
    ["badam", "hi-latn"],
    ["almonds", "en"],
    ["badaami", "kn-latn"],
    ["बादाम", "hi"],
  ],
  "Golden Raisins 500g": [
    ["kishmish", "hi-latn"],
    ["raisins", "en"],
    ["ona drakshi", "kn-latn"],
    ["किशमिश", "hi"],
  ],
  "Ruled Register 200p (Pack of 6)": [
    ["register", "en"],
    ["register copy", "hi-latn"],
    ["notebook pack", "en"],
    ["ledger book", "en"],
  ],
  "Spiral Notebook A4 (Pack of 5)": [
    ["spiral notebook", "en"],
    ["a4 notebook", "en"],
    ["spiral copy", "hi-latn"],
  ],
  "Permanent Marker Black (Box of 10)": [
    ["permanent marker", "en"],
    ["black marker", "en"],
    ["marker pen", "en"],
  ],
  "Whiteboard Marker Box (Pack of 10)": [
    ["whiteboard marker", "en"],
    ["board marker", "en"],
  ],
  "Heavy-Duty Stapler & Pins": [
    ["stapler", "en"],
    ["stapler pins", "en"],
  ],
  "BOPP Packing Tape 2-inch (Roll of 6)": [
    ["packing tape", "en"],
    ["cello tape", "en"],
    ["tape roll", "en"],
    ["brown tape", "en"],
  ],
  "Glue Stick Pack (12 pcs)": [
    ["glue stick", "en"],
    ["fevistick", "hi-latn"],
    ["gum stick", "en"],
  ],
  "Highlighter Set (Pack of 5)": [
    ["highlighter", "en"],
    ["marker set", "en"],
  ],
  "Correction Pen Box (10 pcs)": [
    ["whitener", "en"],
    ["correction pen", "en"],
  ],
};

const norm = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
const splitAlias = (s) =>
  String(s || "")
    .replace(/\([^)]*\)?/g, "")
    .split(/[,/]/)
    .map((x) => x.trim())
    .filter(Boolean);

function istTimestamp(daysAgo, hourIst = 11, minIst = 15) {
  const istNow = new Date(Date.now() + IST_OFFSET_MS);
  const baseDate = new Date(istNow.getTime() - daysAgo * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const hh = String(hourIst).padStart(2, "0");
  const mm = String(minIst).padStart(2, "0");
  return new Date(`${baseDate}T${hh}:${mm}:00.000+05:30`).toISOString();
}

function toIstDateStr(iso) {
  return new Date(new Date(iso).getTime() + IST_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

async function must(label, promise) {
  const { data, error } = await promise;
  if (error) {
    console.error(`❌ ${label}: ${error.message}`);
    process.exit(1);
  }
  console.log(`✅ ${label}${Array.isArray(data) ? ` (${data.length})` : ""}`);
  return data;
}

async function safeDeleteAll(table, key = "id", excludeValue = NIL_UUID) {
  const { error } = await supabase.from(table).delete().neq(key, excludeValue);
  if (error && !/schema cache|does not exist|42P01|PGRST205/i.test(error.message)) {
    console.error(`❌ clear ${table}: ${error.message}`);
    process.exit(1);
  }
}

async function insertIgnoringOptionalCols(table, rows, optionalCols = []) {
  const { data, error } = await supabase.from(table).insert(rows).select();
  if (!error) return data;
  if (optionalCols.some((c) => new RegExp(c, "i").test(error.message || ""))) {
    const stripped = rows.map((r) => {
      const copy = { ...r };
      for (const c of optionalCols) delete copy[c];
      return copy;
    });
    const retry = await supabase.from(table).insert(stripped).select();
    if (!retry.error) return retry.data;
    throw new Error(retry.error.message);
  }
  throw new Error(error.message);
}

function buildSeededOrder({
  createdAt,
  deliveredAt = null,
  refundedAt = null,
  buyer,
  activeProds,
  items,
  qtys,
  status = "delivered",
  idx = 0,
}) {
  const id = crypto.randomUUID();
  const shortHex = id.replace(/-/g, "").slice(0, 6).toUpperCase();
  const istDayStr = toIstDateStr(createdAt);
  const istDay = istDayStr.replace(/-/g, "");

  const lockedItems = [];
  let subtotal = 0;
  for (let j = 0; j < items.length; j++) {
    const prod = activeProds[items[j] % activeProds.length];
    const qty = qtys[j] || 1;
    const unitPrice = Number(prod.unit_price);
    const lineTotal = Number((unitPrice * qty).toFixed(2));
    subtotal = Number((subtotal + lineTotal).toFixed(2));
    lockedItems.push({
      productId: prod.id,
      productName: prod.name,
      unit: prod.unit,
      quantity: qty,
      unitPrice,
      lineTotal,
    });
  }
  const gstAmount = Number((subtotal * 0.05).toFixed(2));
  const totalAmount = Number((subtotal + gstAmount).toFixed(2));

  const isPaidLike = ["paid", "processing", "dispatched", "delivered", "refunded"].includes(status);
  const isRefunded = status === "refunded";
  const createdMs = new Date(createdAt).getTime();
  const paidAt = isPaidLike ? new Date(createdMs + 35 * 60 * 1000).toISOString() : null;

  const history = [];
  if (["processing", "dispatched", "delivered"].includes(status)) {
    history.push({
      status: "processing",
      at: new Date(createdMs + 2 * 3600 * 1000).toISOString(),
      note: "Packed & invoiced at warehouse",
      actor: PRIMARY_OWNER_ID,
    });
  }
  if (["dispatched", "delivered"].includes(status)) {
    history.push({
      status: "dispatched",
      at: new Date(createdMs + 5 * 3600 * 1000).toISOString(),
      note: "Out via local tempo delivery",
      actor: PRIMARY_OWNER_ID,
    });
  }
  if (status === "delivered") {
    history.push({
      status: "delivered",
      at: deliveredAt || new Date(createdMs + 22 * 3600 * 1000).toISOString(),
      note: "Received by store",
      actor: PRIMARY_OWNER_ID,
    });
  }

  return {
    id,
    user_id: buyer.id,
    customer_name: buyer.business_name || buyer.owner_name || "Customer",
    status,
    payment_status: isRefunded
      ? "refunded"
      : isPaidLike
        ? "paid"
        : status === "expired"
          ? "expired"
          : "pending",
    subtotal,
    gst_amount: gstAmount,
    total_amount: totalAmount,
    currency: "INR",
    items: lockedItems,
    razorpay_order_id: `order_seed_${shortHex}`,
    razorpay_payment_id: isPaidLike ? `pay_seed_${shortHex}` : null,
    invoice_number: isPaidLike ? `INV-${istDay}-${shortHex}` : null,
    paid_at: paidAt,
    refund_id: isRefunded ? `rfnd_seed_${shortHex}` : null,
    refund_status: isRefunded ? "processed" : null,
    refund_amount: isRefunded ? totalAmount : null,
    refunded_at: isRefunded
      ? refundedAt || new Date(createdMs + 26 * 3600 * 1000).toISOString()
      : null,
    stock_restored: isRefunded,
    fulfillment_history: history,
    created_at: createdAt,
    _seedIdx: idx,
  };
}

async function persistOrdersTxAndSummaries(orderRows) {
  if (!orderRows.length) return [];
  const cleanRows = orderRows.map(({ _seedIdx, ...rest }) => rest);

  const inserted = [];
  for (let i = 0; i < cleanRows.length; i += 100) {
    const batch = await insertIgnoringOptionalCols(
      "orders",
      cleanRows.slice(i, i + 100),
      ["fulfillment_history", "refund_id", "refund_status", "refund_amount", "refunded_at", "stock_restored"],
    );
    inserted.push(...batch);
  }

  const txRows = [];
  for (const o of cleanRows) {
    if (o.payment_status !== "paid" && o.payment_status !== "refunded") continue;
    for (const item of o.items) {
      txRows.push({
        user_id: o.user_id,
        product_id: item.productId,
        customer_name: o.customer_name,
        qty: item.quantity,
        rate: item.unitPrice,
        status: "paid",
        payment_status: "paid",
        order_id: o.id,
        created_at: o.paid_at || o.created_at,
      });
    }
  }
  for (let i = 0; i < txRows.length; i += 200) {
    await must(
      "insert transaction batch",
      supabase.from("transactions").insert(txRows.slice(i, i + 200)).select("id"),
    );
  }

  const summaryBuckets = new Map();
  for (const o of cleanRows) {
    const day = toIstDateStr(o.created_at);
    if (!summaryBuckets.has(day)) summaryBuckets.set(day, []);
    summaryBuckets.get(day).push(o);
  }
  const summaryRows = [];
  for (const [dateStr, dayOrders] of summaryBuckets.entries()) {
    const paid = dayOrders.filter((o) => o.payment_status === "paid" || o.payment_status === "refunded");
    const grossRevenue = Number(paid.reduce((s, o) => s + Number(o.total_amount), 0).toFixed(2));
    const refunds = Number(paid.reduce((s, o) => s + Number(o.refund_amount || 0), 0).toFixed(2));
    const netRevenue = Number((grossRevenue - refunds).toFixed(2));
    const unitsSold = paid.reduce(
      (s, o) => s + o.items.reduce((a, i) => a + Number(i.quantity || 0), 0),
      0,
    );
    summaryRows.push({
      date: dateStr,
      data: {
        date: dateStr,
        orders: dayOrders.length,
        ordersCount: dayOrders.length,
        paidOrdersCount: paid.length,
        revenue: netRevenue,
        grossRevenue,
        refunds,
        netRevenue,
        unitsSold,
        averageOrderValue: paid.length ? Number((grossRevenue / paid.length).toFixed(2)) : 0,
        returnRate: 0,
        currency: "INR",
      },
      generated_at: new Date(`${dateStr}T21:00:00.000+05:30`).toISOString(),
    });
  }
  if (summaryRows.length) {
    const { error: sumErr } = await supabase
      .from("daily_summaries")
      .upsert(summaryRows, { onConflict: "date" });
    if (sumErr && !/does not exist|schema cache/i.test(sumErr.message || "")) {
      console.warn("[seed] daily_summaries upsert skipped:", sumErr.message);
    } else if (!sumErr) {
      console.log(`✅ Upserted ${summaryRows.length} daily_summaries rows`);
    }
  }
  return inserted;
}

async function fillMissingRevenueMonths({ activeProds, buyersPool }) {
  const istNow = new Date(Date.now() + IST_OFFSET_MS);
  const curYear = istNow.getUTCFullYear();
  const curMonth = istNow.getUTCMonth();
  const startIso = new Date(`${curYear - 1}-01-01T00:00:00.000+05:30`).toISOString();

  const { data: existingOrders, error: ordErr } = await supabase
    .from("orders")
    .select("created_at, payment_status, status")
    .gte("created_at", startIso);
  if (ordErr) throw new Error(ordErr.message);

  const nonEmptyMonths = new Set();
  for (const row of existingOrders || []) {
    if (!["paid", "refunded"].includes(row.payment_status)) continue;
    const istMonth = toIstDateStr(row.created_at).slice(0, 7);
    nonEmptyMonths.add(istMonth);
  }

  // Monthly wholesale templates (distinct product mixes so each month feels organic)
  const monthTemplates = [
    { days: [5, 12, 19, 25], baskets: [[0, 16, 20], [36, 37, 38], [1, 11, 21], [5, 32, 44]], qBase: [8, 4, 3] },
    { days: [4, 11, 18, 24], baskets: [[2, 15, 19], [34, 35, 39], [3, 12, 24], [6, 36, 43]], qBase: [6, 5, 4] },
    { days: [6, 13, 20, 27], baskets: [[0, 7, 22], [37, 40, 42], [4, 13, 23], [11, 33, 45]], qBase: [9, 3, 4] },
    { days: [5, 10, 17, 26], baskets: [[1, 16, 29], [36, 38, 46], [5, 14, 18], [32, 34, 44]], qBase: [7, 4, 3] },
  ];

  const gapRows = [];
  let seq = 0;

  // Fill previous year Jan–Dec so YoY comparisons show real deltas
  for (let m = 0; m < 12; m++) {
    const ymKey = `${curYear - 1}-${String(m + 1).padStart(2, "0")}`;
    if (nonEmptyMonths.has(ymKey)) continue;
    const tpl = monthTemplates[m % monthTemplates.length];
    const scale = 0.72 + ((m % 5) * 0.08);
    for (let k = 0; k < 3; k++) {
      const day = String(tpl.days[k]).padStart(2, "0");
      const dateStr = `${ymKey}-${day}`;
      const createdAt = new Date(`${dateStr}T${10 + k * 2}:20:00.000+05:30`).toISOString();
      const qtys = tpl.qBase.map((q) => Math.max(1, Math.round(q * scale)));
      gapRows.push(
        buildSeededOrder({
          createdAt,
          buyer: buyersPool[(seq + m + k) % buyersPool.length],
          activeProds,
          items: tpl.baskets[k],
          qtys,
          status: "delivered",
          idx: seq++,
        }),
      );
    }
  }

  // Fill current year Jan..curMonth gaps (e.g. Jan–Aug 2026)
  for (let m = 0; m <= curMonth; m++) {
    const ymKey = `${curYear}-${String(m + 1).padStart(2, "0")}`;
    if (nonEmptyMonths.has(ymKey)) continue;
    const tpl = monthTemplates[(m + 1) % monthTemplates.length];
    const scale = 0.85 + ((m % 6) * 0.12);
    for (let k = 0; k < tpl.days.length; k++) {
      const day = String(tpl.days[k]).padStart(2, "0");
      const dateStr = `${ymKey}-${day}`;
      if (dateStr > toIstDateStr(new Date().toISOString())) continue;
      const createdAt = new Date(`${dateStr}T${10 + k * 2}:15:00.000+05:30`).toISOString();
      const qtys = tpl.qBase.map((q, j) => Math.max(1, Math.round((q + ((m + k + j) % 3)) * scale)));
      gapRows.push(
        buildSeededOrder({
          createdAt,
          buyer: buyersPool[(seq + m + k) % buyersPool.length],
          activeProds,
          items: tpl.baskets[k % tpl.baskets.length],
          qtys,
          status: "delivered",
          idx: seq++,
        }),
      );
    }
  }

  if (gapRows.length === 0) {
    console.log("✅ Revenue history already covers all elapsed months cleanly (no gaps)");
    return 0;
  }

  const inserted = await persistOrdersTxAndSummaries(gapRows);
  console.log(`✅ Filled ${inserted.length} missing historical orders across empty revenue months`);
  return inserted.length;
}

async function main() {
  if (reset) {
    for (const [tbl, key, excl] of [
      ["notifications", "id", NIL_UUID],
      ["push_subscriptions", "id", NIL_UUID],
      ["daily_summaries", "date", "1900-01-01"],
      ["admin_chat_history", "id", NIL_UUID],
      ["customer_chat_history", "id", NIL_UUID],
      ["chat_messages", "id", NIL_UUID],
      ["chat_sessions", "session_id", "__never__"],
      ["returns", "id", NIL_UUID],
      ["complaints", "id", NIL_UUID],
      ["approvals", "id", NIL_UUID],
      ["transactions", "id", NIL_UUID],
      ["orders", "id", NIL_UUID],
      ["audit_events", "id", NIL_UUID],
      ["product_alias", "id", NIL_UUID],
      ["products", "id", NIL_UUID],
    ]) {
      await safeDeleteAll(tbl, key, excl);
    }
    // Clean stale E2E/B2 test users while preserving Vendora AI owner + real customers
    await supabase.from("users").delete().ilike("email", "%@example.test");

    await fs.mkdir(LOGS_DIR, { recursive: true });
    await fs.writeFile(
      path.join(LOGS_DIR, "ops_fallback.json"),
      JSON.stringify(
        {
          complaints: [],
          returns: [],
          approvals: [],
          chat_sessions: {},
          admin_chat_history: [],
          customer_chat_history: [],
        },
        null,
        2,
      ),
    );
    await fs.writeFile(
      path.join(LOGS_DIR, "notifications_fallback.json"),
      JSON.stringify({ notifications: [], push_subscriptions: [] }, null, 2),
    );
    await fs.writeFile(path.join(LOGS_DIR, "daily_summaries_fallback.json"), "{}");
    await fs.writeFile(path.join(LOGS_DIR, "alerts_state.json"), "{}");
    await fs.writeFile(path.join(LOGS_DIR, "order_fulfillment_fallback.json"), "{}");
    console.log("✅ Cleared existing operational & catalog tables for clean reset");
  }

  // 1. Ensure Vendora AI owner + demo customers (never overwrites real users)
  const resolvedUsers = [];
  for (const u of DEMO_USERS) {
    let existing = null;
    if (u.id) {
      const { data } = await supabase.from("users").select("*").eq("id", u.id).maybeSingle();
      existing = data;
    }
    if (!existing && u.email) {
      const { data } = await supabase.from("users").select("*").eq("email", u.email).maybeSingle();
      existing = data;
    }
    if (!existing && u.phone) {
      const { data } = await supabase.from("users").select("*").eq("phone", u.phone).maybeSingle();
      existing = data;
    }
    if (existing) {
      resolvedUsers.push(existing);
    } else {
      const inserted = await insertIgnoringOptionalCols("users", [u], ["email", "role"]);
      resolvedUsers.push(inserted[0]);
    }
  }
  // Load all real customer users too so orders can include them cleanly
  const { data: allUsers } = await supabase.from("users").select("*");
  const customers = (allUsers || []).filter((u) => u.role !== "admin");
  const meena = customers.find((u) => /meena/i.test(u.owner_name || "")) || customers[0];
  const kiran = customers.find((u) => /kiran/i.test(u.owner_name || "")) || customers[1] || meena;
  const ravi = customers.find((u) => /ravi/i.test(u.owner_name || "")) || customers[0];
  const buyersPool = customers.length > 0 ? customers : resolvedUsers.filter((u) => u.id !== PRIMARY_OWNER_ID);

  // 2. Seed all 50 catalog items (48 active + 2 soft-deleted) under Vendora AI
  const { data: existingProducts } = await supabase.from("products").select("*");
  const existingByName = new Map((existingProducts || []).map((p) => [p.name.toLowerCase(), p]));
  const productByName = {};

  for (const [name, category, unit, unit_price, stock, low_stock_threshold, isDeleted = false] of CATALOG) {
    const existing = existingByName.get(name.toLowerCase());
    if (existing) {
      const patch = {
        user_id: PRIMARY_OWNER_ID,
        category,
        unit,
        unit_price,
        low_stock_threshold,
        is_deleted: isDeleted,
        deleted_at: isDeleted ? istTimestamp(25, 16, 0) : null,
        ...(reset ? { current_stock: stock } : {}),
      };
      let res = await supabase.from("products").update(patch).eq("id", existing.id).select().single();
      if (res.error && /category/i.test(res.error.message || "")) {
        delete patch.category;
        res = await supabase.from("products").update(patch).eq("id", existing.id).select().single();
      }
      if (res.error) throw new Error(res.error.message);
      productByName[name] = res.data;
    } else {
      const row = {
        user_id: PRIMARY_OWNER_ID,
        name,
        category,
        unit,
        unit_price,
        current_stock: stock,
        low_stock_threshold,
        is_deleted: isDeleted,
        deleted_at: isDeleted ? istTimestamp(25, 16, 0) : null,
      };
      const [inserted] = await insertIgnoringOptionalCols("products", [row], ["category"]);
      productByName[name] = inserted;
    }
  }
  console.log(`✅ Seeded ${Object.keys(productByName).length} wholesale products under Vendora AI`);

  // 3. Seed comprehensive multilingual aliases (groceryDataset + SUPPLEMENT + EXTRA_ALIASES)
  const aliasCatalog = new Map();
  const pushAlias = (prodName, alias, lang, source) => {
    const key = prodName.toLowerCase();
    if (!aliasCatalog.has(key)) aliasCatalog.set(key, []);
    aliasCatalog.get(key).push([alias, lang, source]);
  };

  for (const [en, , knL, kn, hiL, hi, extras = []] of GROCERY) {
    pushAlias(en, en, "en", "seed");
    for (const x of extras) pushAlias(en, x, "en", "seed");
    for (const x of splitAlias(knL)) pushAlias(en, x, "kn-latn", "seed");
    for (const x of splitAlias(kn)) pushAlias(en, x, "kn", "seed");
    for (const x of splitAlias(hiL)) pushAlias(en, x, "hi-latn", "seed");
    for (const x of splitAlias(hi)) pushAlias(en, x, "hi", "seed");
  }
  for (const [en, , aliases] of SUPPLEMENT) {
    pushAlias(en, en, "en", "manual");
    for (const [a, lang] of aliases) pushAlias(en, a, lang, "manual");
  }
  for (const [en, aliases] of Object.entries(EXTRA_ALIASES)) {
    pushAlias(en, en, "en", "manual");
    for (const [a, lang] of aliases) pushAlias(en, a, lang, "manual");
  }

  const aliasRows = [];
  for (const [nameKey, prod] of Object.entries(productByName)) {
    const list = aliasCatalog.get(nameKey.toLowerCase()) || [[prod.name, "en", "manual"]];
    const seen = new Set();
    for (const [alias, lang, source] of list) {
      const alias_norm = norm(alias);
      if (!alias_norm || seen.has(alias_norm)) continue;
      seen.add(alias_norm);
      aliasRows.push({
        product_id: prod.id,
        alias,
        alias_norm,
        lang,
        source,
      });
    }
  }

  for (let i = 0; i < aliasRows.length; i += 250) {
    await must(
      `upsert product aliases batch ${Math.floor(i / 250) + 1}`,
      supabase
        .from("product_alias")
        .upsert(aliasRows.slice(i, i + 250), {
          onConflict: "product_id,alias_norm",
          ignoreDuplicates: true,
        })
        .select("id"),
    );
  }

  // 4. Seed 3+ months (~95 IST days) of multi-month business orders + transactions + fulfillment timelines
  const { count: existingOrderCount } = await supabase
    .from("orders")
    .select("*", { count: "exact", head: true });

  if (reset || !existingOrderCount) {
    const activeProds = Object.values(productByName).filter((p) => !p.is_deleted && Number(p.unit_price) > 0);
    // Deterministic schedule across the last 95 IST days (~3+ months)
    const schedule = [
      // Month -3 (80–95 days ago)
      { daysAgo: 92, items: [0, 16, 20], qtys: [10, 5, 2], status: "delivered" },
      { daysAgo: 89, items: [36, 37, 38], qtys: [3, 4, 2], status: "delivered" },
      { daysAgo: 86, items: [1, 11, 19], qtys: [2, 12, 8], status: "delivered" },
      { daysAgo: 83, items: [5, 6, 7], qtys: [6, 4, 5], status: "delivered" },
      { daysAgo: 80, items: [21, 24, 29], qtys: [5, 2, 1], status: "refunded" },
      { daysAgo: 77, items: [32, 33, 15], qtys: [6, 3, 5], status: "delivered" },
      { daysAgo: 74, items: [39, 43, 44], qtys: [4, 3, 5], status: "delivered" },
      { daysAgo: 71, items: [2, 12, 17], qtys: [2, 8, 4], status: "expired" },
      { daysAgo: 68, items: [3, 11, 20], qtys: [15, 10, 3], status: "delivered" },
      { daysAgo: 64, items: [34, 35, 18], qtys: [3, 2, 3], status: "delivered" },

      // Month -2 (35–62 days ago)
      { daysAgo: 60, items: [0, 7, 21], qtys: [12, 6, 4], status: "delivered" },
      { daysAgo: 57, items: [36, 40, 42], qtys: [5, 2, 3], status: "delivered" },
      { daysAgo: 54, items: [1, 22, 23], qtys: [1, 4, 3], status: "refunded" },
      { daysAgo: 51, items: [4, 15, 16], qtys: [8, 6, 10], status: "delivered" },
      { daysAgo: 48, items: [37, 38, 45], qtys: [6, 3, 4], status: "delivered" },
      { daysAgo: 45, items: [11, 12, 19], qtys: [18, 8, 12], status: "cancelled" },
      { daysAgo: 42, items: [5, 13, 24], qtys: [7, 5, 3], status: "delivered" },
      { daysAgo: 39, items: [32, 34, 35], qtys: [8, 2, 2], status: "delivered" },
      { daysAgo: 36, items: [2, 20, 26], qtys: [3, 5, 4], status: "delivered" },
      { daysAgo: 33, items: [36, 39, 46], qtys: [4, 5, 4], status: "delivered" },

      // Last 30 days (Days 8–31 ago)
      { daysAgo: 30, items: [0, 11, 16], qtys: [15, 10, 8], status: "delivered" },
      { daysAgo: 28, items: [37, 43, 44], qtys: [4, 4, 6], status: "delivered" },
      { daysAgo: 26, items: [1, 21, 23], qtys: [2, 6, 4], status: "refunded" },
      { daysAgo: 24, items: [7, 17, 27], qtys: [8, 5, 3], status: "delivered" },
      { daysAgo: 22, items: [38, 39, 41], qtys: [3, 2, 3], status: "expired" },
      { daysAgo: 20, items: [3, 12, 15], qtys: [12, 6, 6], status: "delivered" },
      { daysAgo: 18, items: [32, 33, 35], qtys: [6, 4, 2], status: "delivered" },
      { daysAgo: 16, items: [36, 40, 42], qtys: [5, 3, 2], status: "delivered" },
      { daysAgo: 14, items: [2, 22, 24], qtys: [2, 4, 3], status: "delivered" },
      { daysAgo: 12, items: [5, 6, 18], qtys: [8, 5, 4], status: "delivered" },
      { daysAgo: 10, items: [11, 20, 29], qtys: [14, 4, 1], status: "delivered" },
      { daysAgo: 8, items: [34, 37, 45], qtys: [3, 5, 3], status: "delivered" },

      // Last 7 days & Today IST (busy recent week + active live pipeline!)
      { daysAgo: 6, items: [0, 16, 21], qtys: [10, 6, 5], status: "delivered" },
      { daysAgo: 6, items: [36, 38], qtys: [4, 3], status: "delivered" },
      { daysAgo: 5, items: [1, 23, 32], qtys: [2, 4, 5], status: "delivered" },
      { daysAgo: 5, items: [4, 7, 19], qtys: [6, 5, 10], status: "refunded" },
      { daysAgo: 4, items: [39, 43, 44], qtys: [3, 4, 4], status: "delivered" },
      { daysAgo: 3, items: [2, 11, 24], qtys: [2, 12, 3], status: "delivered" },
      { daysAgo: 3, items: [34, 35], qtys: [3, 3], status: "delivered" },
      { daysAgo: 2, items: [0, 12, 20], qtys: [8, 5, 4], status: "delivered" },
      { daysAgo: 2, items: [36, 37, 46], qtys: [3, 4, 3], status: "dispatched" },
      { daysAgo: 1, items: [3, 17, 22], qtys: [10, 4, 3], status: "dispatched" },
      { daysAgo: 1, items: [38, 40], qtys: [2, 2], status: "processing" },
      { daysAgo: 0, items: [0, 5, 16], qtys: [6, 4, 5], status: "paid" }, // ready for Simulate Delivery!
      { daysAgo: 0, items: [36, 44], qtys: [2, 3], status: "paid" },     // ready for Simulate Delivery!
      { daysAgo: 0, items: [21, 32], qtys: [3, 2], status: "pending_payment" },
    ];

    const orderRows = [];
    const refundedMeta = [];

    for (let idx = 0; idx < schedule.length; idx++) {
      const row = schedule[idx];
      const buyer = buyersPool[idx % buyersPool.length];
      const createdAt = istTimestamp(row.daysAgo, 10 + (idx % 8), (idx * 13) % 55);
      const built = buildSeededOrder({
        createdAt,
        deliveredAt:
          row.status === "delivered" ? istTimestamp(Math.max(0, row.daysAgo - 1), 10, 45) : null,
        refundedAt:
          row.status === "refunded" ? istTimestamp(Math.max(0, row.daysAgo - 1), 15, 0) : null,
        buyer,
        activeProds,
        items: row.items,
        qtys: row.qtys,
        status: row.status,
        idx,
      });
      orderRows.push(built);

      if (row.status === "refunded") {
        refundedMeta.push({
          orderId: built.id,
          userId: buyer.id,
          item: built.items[0],
          refundId: built.refund_id,
          refundAmount: built.total_amount,
          refundedAt: built.refunded_at,
          createdAt,
        });
      }
    }

    const insertedOrders = await persistOrdersTxAndSummaries(orderRows);
    console.log(`✅ Inserted ${insertedOrders.length} multi-month orders (92 days back to Today IST)`);
    await fillMissingRevenueMonths({ activeProds, buyersPool });

    // 5. Realistic complaints (spanning months: old for archive/cleanup + recent open/replied)
    const deliveredOrders = orderRows.filter((o) => o.status === "delivered");
    const complaintsPayload = [
      {
        user_id: deliveredOrders[0].user_id,
        order_id: deliveredOrders[0].id,
        item_name: deliveredOrders[0].items[0].productName,
        issue: "2 sacks had slightly damp outer stitching on delivery.",
        status: "replied",
        admin_reply: "Inspected photos and replaced 2 sacks with fresh dry stock.",
        replied_at: istTimestamp(88, 15, 0),
        created_at: istTimestamp(89, 12, 30),
      },
      {
        user_id: deliveredOrders[4].user_id,
        order_id: deliveredOrders[4].id,
        item_name: deliveredOrders[4].items[0].productName,
        issue: "Package arrived missing 1 unit from outer carton.",
        status: "replied",
        admin_reply: "Dispatched the missing unit with today's morning vehicle.",
        replied_at: istTimestamp(62, 11, 20),
        created_at: istTimestamp(63, 17, 10),
      },
      {
        user_id: kiran.id,
        order_id: deliveredOrders[Math.min(12, deliveredOrders.length - 1)].id,
        item_name: productByName["A4 sheets"].name,
        issue: "One ream wrapper corner was torn in transit.",
        status: "replied",
        admin_reply: "Added extra bubble wrap note for future stationery dispatches.",
        replied_at: istTimestamp(25, 10, 40),
        created_at: istTimestamp(26, 9, 45),
      },
      {
        user_id: meena.id,
        order_id: deliveredOrders[deliveredOrders.length - 2].id,
        item_name: deliveredOrders[deliveredOrders.length - 2].items[0].productName,
        issue: "Batch label print is smudged on 1 tin.",
        status: "open",
        created_at: istTimestamp(2, 14, 15),
      },
      {
        user_id: kiran.id,
        order_id: deliveredOrders[deliveredOrders.length - 1].id,
        item_name: productByName["Ball Pen Box"].name,
        issue: "2 pens in one box arrived with dry tips.",
        status: "open",
        created_at: istTimestamp(0, 11, 20),
      },
    ];
    await must("insert realistic complaints", supabase.from("complaints").insert(complaintsPayload).select("id"));

    // 6. Realistic returns & approvals (refunded history + auto-approved + 2 pending owner approvals)
    const returnsPayload = [];
    for (const ref of refundedMeta) {
      returnsPayload.push({
        user_id: ref.userId,
        order_id: ref.orderId,
        kind: "return",
        item_name: ref.item.productName,
        quantity: ref.item.quantity,
        reason: "Damaged outer seal found upon delivery inspection",
        policy_citation: "returns_refunds — Return Window and Eligibility",
        status: "approved",
        refund_id: ref.refundId,
        refund_status: "processed",
        refund_amount: ref.refundAmount,
        refunded_at: ref.refundedAt,
        created_at: ref.createdAt,
      });
    }
    // Add 2 auto-approved returns
    returnsPayload.push(
      {
        user_id: ravi.id,
        order_id: deliveredOrders[2].id,
        kind: "return",
        item_name: deliveredOrders[2].items[0].productName,
        quantity: 1,
        reason: "Wrong variant delivered, unopened pack within 24h",
        policy_citation: "returns_refunds — Auto-Approval vs Owner Escalation",
        status: "auto_approved",
        created_at: istTimestamp(47, 13, 15),
      },
      {
        user_id: kiran.id,
        order_id: deliveredOrders[deliveredOrders.length - 3].id,
        kind: "return",
        item_name: deliveredOrders[deliveredOrders.length - 3].items[0].productName,
        quantity: 2,
        reason: "Damaged carton edges reported within 48 hours",
        policy_citation: "returns_refunds — Auto-Approval vs Owner Escalation",
        status: "auto_approved",
        created_at: istTimestamp(7, 16, 20),
      },
    );
    await insertIgnoringOptionalCols(
      "returns",
      returnsPayload,
      ["quantity", "refund_id", "refund_status", "refund_amount", "refunded_at"],
    );

    // 2 Pending escalations so /approvals queue is ready for owner demo
    const pendingRetTargets = [
      { ord: deliveredOrders[deliveredOrders.length - 1], reason: "Opened pack — print smudge on inner pages", hours: 72, isOpened: true },
      { ord: orderRows.find((o) => o.status === "dispatched") || deliveredOrders[deliveredOrders.length - 2], reason: "Need to reduce order quantity post-dispatch", hours: 6, isOpened: false },
    ];
    for (const item of pendingRetTargets) {
      const targetItem = item.ord.items[0];
      const [retRow] = await insertIgnoringOptionalCols(
        "returns",
        [
          {
            user_id: item.ord.user_id,
            order_id: item.ord.id,
            kind: "return",
            item_name: targetItem.productName,
            quantity: 1,
            reason: item.reason,
            policy_citation: "returns_refunds — Auto-Approval vs Owner Escalation",
            status: "pending_approval",
            created_at: istTimestamp(0, 12, 5),
          },
        ],
        ["quantity"],
      );
      const { data: appRow, error: aErr } = await supabase
        .from("approvals")
        .insert({
          kind: "return",
          requested_by: item.ord.user_id,
          details: {
            orderId: item.ord.id,
            returnId: retRow.id,
            itemName: targetItem.productName,
            quantity: 1,
            reason: item.reason,
            hoursSinceDelivery: item.hours,
            isOpened: item.isOpened,
            policyCitation: "returns_refunds — Auto-Approval vs Owner Escalation",
          },
          status: "pending",
          created_at: istTimestamp(0, 12, 6),
        })
        .select()
        .single();
      if (aErr) throw new Error(aErr.message);
      await supabase.from("returns").update({ approval_id: appRow.id }).eq("id", retRow.id);
    }
    console.log("✅ Seeded complaints, returns, refunds, and pending approvals");

    // 8. Seed notifications (unread recent + older read notifications for Cleanup preview)
    const notifRows = [
      {
        user_id: PRIMARY_OWNER_ID,
        type: "out_of_stock",
        title: "Out of Stock: Kidney beans",
        body: "Kidney beans has 0 kg remaining. Restock recommended.",
        link: "/dashboard?tab=alerts",
        read_at: null,
        created_at: istTimestamp(0, 9, 30),
      },
      {
        user_id: PRIMARY_OWNER_ID,
        type: "low_stock",
        title: "Low Stock: Ball Pen Box",
        body: "Ball Pen Box is down to 5 boxes (threshold: 10).",
        link: "/dashboard?tab=alerts",
        read_at: null,
        created_at: istTimestamp(0, 10, 15),
      },
      {
        user_id: PRIMARY_OWNER_ID,
        type: "new_pending_approval",
        title: "Return Approvals Pending (2)",
        body: "Customer return requests awaiting your review in Approvals.",
        link: "/approvals",
        read_at: null,
        created_at: istTimestamp(0, 12, 6),
      },
      {
        user_id: PRIMARY_OWNER_ID,
        type: "daily_summary_ready",
        title: "Monthly Sales Summary Ready",
        body: "Multi-month analytics and IST daily summaries are up to date.",
        link: "/dashboard",
        read_at: istTimestamp(20, 9, 0),
        created_at: istTimestamp(21, 21, 0),
      },
    ];
    await supabase.from("notifications").insert(notifRows);

    // 9. Seed representative audit events spanning 40+ days
    const auditRows = [
      {
        actor: PRIMARY_OWNER_ID,
        role: "admin",
        action: "admin:restock",
        source: "adminService",
        input_summary: { name: "Basmati Rice Classic 25kg", addedQuantity: 10 },
        output_summary: { name: "Basmati Rice Classic 25kg", newStock: 18 },
        status: "ok",
        created_at: istTimestamp(38, 10, 15),
      },
      {
        actor: meena.id,
        role: "customer",
        action: "order:create",
        source: "orderService",
        input_summary: { itemsCount: 3 },
        output_summary: { orderId: orderRows[10].id, totalAmount: orderRows[10].total_amount },
        status: "ok",
        created_at: istTimestamp(30, 10, 20),
      },
      {
        actor: PRIMARY_OWNER_ID,
        role: "admin",
        action: "admin:update_order_status",
        source: "orderService",
        input_summary: { orderId: deliveredOrders[deliveredOrders.length - 1].id, status: "delivered" },
        output_summary: { oldStatus: "dispatched", newStatus: "delivered" },
        status: "ok",
        created_at: istTimestamp(1, 14, 10),
      },
    ];
    await supabase.from("audit_events").insert(auditRows);
  } else if (fillRevenue) {
    const activeProds = Object.values(productByName).filter((p) => !p.is_deleted && Number(p.unit_price) > 0);
    await fillMissingRevenueMonths({ activeProds, buyersPool });
  } else {
    console.log(`✅ orders already present (${existingOrderCount}) — run 'npm run seed -- --fill-revenue' to backfill empty months or '--reset' to rebuild dataset`);
  }

  refreshIndex();
  console.log("\nVendora AI multi-month seed complete!");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ seed failed:", err.message || err);
  process.exit(1);
});
