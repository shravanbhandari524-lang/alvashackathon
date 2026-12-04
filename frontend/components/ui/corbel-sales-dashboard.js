"use client";
/**
 * Corbel — Sales Analytics Dashboard, a free piece by Code and Chill.
 * Full Corbel app, every page: https://codeandchill.store/templates/corbel?utm_source=21st&utm_medium=code
 */

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from "motion/react";
import {
  ArrowUp,
  Bell,
  Check,
  ChevronDown,
  Clock,
  Download,
  Globe,
  Info,
  LayoutGrid,
  Mail,
  MessageSquare,
  MessageSquareWarning,
  Moon,
  MoreHorizontal,
  Package,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShoppingCart,
  Store,
  Sun,
  TriangleAlert,
  X,
} from "lucide-react";

/* =========================================================================
   Corbel: a sales dashboard for a shop that sells online and in store.
   Working views in one component: the Dashboard (count-ups, the sales
   gauge, monthly bars with a travelling lens, a visits heatmap and a donut)
   and Orders (a status-filtered queue with a fulfilment sheet). Settings
   works too (profile, appearance,
   store, notifications, team). Every other page of the template sits in
   the nav as a preview of what it holds. Light and dark, four palettes.
   ========================================================================= */

/* ── motion vocabulary: things arrive fast and settle long ─────────────── */
const EXPO = [0.16, 1, 0.3, 1];
const IN_OUT = [0.65, 0, 0.35, 1];
/* calm: no overshoot anywhere */
const BACK = [0.22, 1, 0.36, 1];

/* ── formatters ─────────────────────────────────────────────────────────── */
const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
const money2 = (n) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const moneyK = (n) => `$${(n / 1000).toFixed(1)}k`;
const num = (n) => Math.round(n).toLocaleString("en-US");
const pct = (n, d = 0) => `${(n * 100).toFixed(d)}%`;
const initialsOf = (name) =>
  name.replace(/&/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
function relTime(min) {
  if (min < 1) return "just now";
  if (min < 60) return `${Math.round(min)} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  const d = Math.round(min / 1440);
  return d === 1 ? "yesterday" : `${d} days ago`;
}
/* the dashboard is pinned to one day, so every figure and date agrees */

/* ── accounts & numbers behind the dashboard ────────────────────────────── */
const YEAR = 2026;
const MONTH = 9;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ACCOUNTS = [
  {
    id: "admin",
    label: "Admin",
    badge: "Owner",
    storeName: null,
    subtitle: "Online and two shops",
    ownerName: null,
    rev: {
      cur: [18.8, 21.5, 26.2, 24.0, 29.1, 38.5, 34.3, 31.4, 36.7, 39.5, 42.3, 49.8],
      prev: [15.3, 17.1, 20.9, 19.7, 23.8, 30.2, 27.3, 25.4, 29.1, 30.5, 34.9, 44.2],
    },
    aov: 71,
    unitTarget: 5000,
    eq: [0.42, 0.55, 0.5, 0.68, 0.61, 0.74, 0.58, 0.82, 0.7, 0.9],
    kpi: {
      active: 48320, activeD: 0.142,
      units: 3842, unitsD: 0.064,
      ret: 0.024, retD: -0.004,
      score: 86, scoreD: 3,
      note: ["Ahead of plan", "Both channels beat last month. Online did most of the lifting."],
    },
  },
  {
    id: "asha",
    label: "Asha Traders",
    badge: "Wholesale",
    storeName: "Asha Traders",
    subtitle: "Stationery & Kirana Wholesale",
    ownerName: "Asha Devi",
    rev: {
      cur: [22.4, 24.1, 27.8, 26.5, 31.2, 35.6, 33.8, 37.2, 41.0, 44.6, 47.5, 52.0],
      prev: [18.0, 19.4, 22.1, 21.8, 25.6, 29.0, 28.1, 30.4, 33.9, 36.2, 39.8, 44.5],
    },
    aov: 94,
    unitTarget: 6000,
    eq: [0.32, 0.44, 0.39, 0.52, 0.48, 0.6, 0.45, 0.66, 0.54, 0.72],
    kpi: {
      active: 54180, activeD: 0.168,
      units: 4610, unitsD: 0.092,
      ret: 0.018, retD: -0.006,
      score: 91, scoreD: 5,
      note: ["Strong wholesale demand", "Bulk stationery reorders and festival packs lifted monthly volume."],
    },
  },
  {
    id: "meena",
    label: "Meena Kirana Store",
    badge: "Retail",
    storeName: "Meena Kirana Store",
    subtitle: "Neighborhood Grocery & Staples",
    ownerName: "Meena Verma",
    rev: {
      cur: [9.4, 10.2, 11.8, 11.2, 13.5, 15.1, 14.4, 15.9, 17.2, 18.4, 19.6, 22.1],
      prev: [8.1, 8.7, 9.9, 9.6, 11.4, 12.8, 12.1, 13.2, 14.5, 15.3, 16.8, 19.2],
    },
    aov: 38,
    unitTarget: 2500,
    eq: [0.48, 0.62, 0.54, 0.7, 0.64, 0.76, 0.6, 0.84, 0.72, 0.88],
    kpi: {
      active: 19640, activeD: 0.084,
      units: 1940, unitsD: 0.048,
      ret: 0.014, retD: -0.002,
      score: 82, scoreD: 2,
      note: ["Steady daily footfall", "Repeat household baskets and low return rates kept margins healthy."],
    },
  },
  {
    id: "kiran",
    label: "Kiran Stationery Mart",
    badge: "B2B & Retail",
    storeName: "Kiran Stationery Mart",
    subtitle: "Office, School & Paper Supplies",
    ownerName: "Kiran Patel",
    rev: {
      cur: [14.2, 15.8, 19.4, 17.9, 21.3, 28.4, 24.6, 22.1, 25.8, 27.9, 30.4, 34.8],
      prev: [12.8, 14.0, 16.9, 16.2, 18.8, 24.1, 21.5, 19.8, 22.4, 24.6, 27.0, 31.1],
    },
    aov: 62,
    unitTarget: 3500,
    eq: [0.52, 0.66, 0.58, 0.74, 0.68, 0.82, 0.7, 0.88, 0.78, 0.92],
    kpi: {
      active: 29450, activeD: 0.114,
      units: 2785, unitsD: 0.056,
      ret: 0.032, retD: 0.004,
      score: 77, scoreD: -1,
      note: ["School & office restocks on track", "Higher return rate from damaged paper packs; courier review queued."],
    },
  },
];
const accountOf = (id) => ACCOUNTS.find((a) => a.id === id) ?? ACCOUNTS[0];
const revenue = (accountId, year) => accountOf(accountId).rev[year].slice();
function axisMax(accountId) {
  const top = Math.max(...revenue(accountId, "cur"), ...revenue(accountId, "prev")) * 1.04;
  const step = [5, 10, 15, 20, 25, 30].find((st) => st * 4 >= top) ?? 30;
  return step * 4;
}
const fillY = (v, max) => (1 - Math.min(1, v / max)) * 100;

/* ── orders ─────────────────────────────────────────────────────────────── */
const FLOW = ["pending", "paid", "packed", "shipped", "delivered"];
const STATUS_LABEL = { pending: "Pending", paid: "Paid", packed: "Packed", shipped: "Shipped", delivered: "Delivered" };
const STATUS_DOT = { pending: "var(--cb-warn)", paid: "var(--cb-primary)", packed: "var(--cb-sea)", shipped: "var(--cb-primary)", delivered: "var(--cb-up)" };
const STAFF = ["Leo Tanaka", "Jonah Okafor"];
const PRODUCTS = {
  "Stoneware Mug, Fog": [24, 210], "Linen Tea Towels, set of 3": [32, 30], "Oak Serving Board": [58, 35],
  "Copper Watering Can": [74, 20], "Ceramic Planter, Sand": [38, 40], "Waffle Bath Towel": [42, 190],
  "Brass Desk Lamp": [129, 45], "Walnut Pen Tray": [36, 25], "Glass Carafe, 1 L": [28, 195],
  "Wool Throw, Moss": [118, 110], "Beeswax Candles, pair": [22, 48], "Cast Iron Skillet": [64, 230], "Pour-over Kettle": [89, 200],
};
const L = (name, qty) => ({ name, qty, price: PRODUCTS[name]?.[0] ?? 0, hue: PRODUCTS[name]?.[1] ?? 200 });
function seedOrder(id, customer, city, hue, placed, channel, payment, status, lines, street) {
  const reach = FLOW.indexOf(status);
  const history = FLOW.slice(0, reach + 1).map((s, i) => ({
    status: s,
    ago: Math.max(2, placed - i * (placed / (reach + 1.4))),
    by: i === 0 ? "Checkout" : i === 1 ? "Payment" : STAFF[(id.charCodeAt(id.length - 1) + i) % 2] ?? "Leo Tanaka",
  }));
  return { id, customer, city, hue, channel, payment, status, placed, lines, history, address: channel === "store" ? "Collected in store" : `${street}, ${city}` };
}
const SEED_ORDERS = [
  seedOrder("#10482", "Sofia Bianchi", "Brooklyn, NY", 181, 22, "online", "Apple Pay", "pending", [L("Oak Serving Board", 1), L("Beeswax Candles, pair", 2)], "412 Willow St"),
  seedOrder("#10481", "Ravi Kapoor", "Phoenix, AZ", 60, 100, "online", "Card", "pending", [L("Stoneware Mug, Fog", 2)], "88 Cedar St"),
  seedOrder("#10480", "Hana Sato", "San Diego, CA", 350, 190, "online", "PayPal", "pending", [L("Wool Throw, Moss", 1)], "731 Maple St"),
  seedOrder("#10479", "Amara Okoye", "Austin, TX", 25, 300, "store", "Card", "paid", [L("Brass Desk Lamp", 1), L("Walnut Pen Tray", 1)], ""),
  seedOrder("#10478", "Wren & Field Café", "Denver, CO", 150, 420, "online", "Card", "packed", [L("Stoneware Mug, Fog", 24), L("Glass Carafe, 1 L", 12)], "19 Birch St"),
  seedOrder("#10477", "Theo Lindqvist", "Seattle, WA", 200, 560, "online", "Apple Pay", "paid", [L("Pour-over Kettle", 1)], "506 Alder St"),
  seedOrder("#10476", "Marcus Hale", "Chicago, IL", 215, 700, "store", "Cash", "delivered", [L("Cast Iron Skillet", 1), L("Linen Tea Towels, set of 3", 1)], ""),
  seedOrder("#10475", "Elena Marsh", "Portland, OR", 330, 900, "online", "Card", "shipped", [L("Wool Throw, Moss", 1), L("Beeswax Candles, pair", 1)], "240 Willow St"),
  seedOrder("#10474", "The Linen Room", "Charleston, SC", 209, 1150, "online", "Card", "shipped", [L("Waffle Bath Towel", 18)], "77 Maple St"),
  seedOrder("#10473", "Oliver Grant", "Boston, MA", 45, 1500, "store", "Card", "delivered", [L("Ceramic Planter, Sand", 2)], ""),
  seedOrder("#10472", "Kofi Mensah", "Atlanta, GA", 170, 1900, "online", "PayPal", "delivered", [L("Copper Watering Can", 1)], "903 Cedar St"),
  seedOrder("#10471", "Greta Novak", "Minneapolis, MN", 209, 2400, "store", "Apple Pay", "delivered", [L("Glass Carafe, 1 L", 1), L("Stoneware Mug, Fog", 2)], ""),
  seedOrder("#10470", "Ines Duarte", "Miami, FL", 10, 2900, "online", "Card", "packed", [L("Linen Tea Towels, set of 3", 1), L("Beeswax Candles, pair", 1)], "15 Alder St"),
  seedOrder("#10469", "Clara Jensen", "Madison, WI", 190, 3500, "store", "Card", "delivered", [L("Walnut Pen Tray", 1)], ""),
];
const subtotal = (o) => o.lines.reduce((s, l) => s + l.qty * l.price, 0);
const shippingOf = (o) => (o.channel === "store" || subtotal(o) > 75 ? 0 : 6.5);
const orderTotal = (o) => subtotal(o) + shippingOf(o);
const itemsOf = (o) => o.lines.reduce((s, l) => s + l.qty, 0);
const isOpen = (o) => o.status === "pending" || o.status === "paid" || o.status === "packed";

/* ── notifications ──────────────────────────────────────────────────────── */
const NOTICES = [
  { id: "n1", icon: ShoppingCart, text: "New order #10482 from Sofia Bianchi", ago: 22 },
  { id: "n2", icon: MessageSquare, text: "Sofia Bianchi sent you a message", ago: 4 },
  { id: "n3", icon: TriangleAlert, text: "Enamel Colander is out of stock", ago: 180 },
  { id: "n4", icon: Package, text: "Wren & Field Café order is packed", ago: 300 },
];

/* =========================================================================
   Styles: tokens per palette and theme, the tiles, a few keyframes.
   ========================================================================= */
const STYLE = `
.cb{
  --cb-bg:#e6ecef;--cb-mesh-a:#bcd9f2;--cb-mesh-b:#bfe6d6;--cb-mesh-c:#f6cfc7;
  --cb-glass:rgba(255,255,255,.5);--cb-glass-2:rgba(255,255,255,.66);--cb-glass-3:rgba(255,255,255,.86);--cb-rim:rgba(255,255,255,.82);
  --cb-float:#fbfcfd;--cb-surface:#fbfcfd;--cb-surface-2:rgba(255,255,255,.55);
  --cb-well:rgba(20,32,42,.06);--cb-line:rgba(20,32,42,.09);--cb-line-2:rgba(20,32,42,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.7) inset,0 24px 48px -30px rgba(28,60,82,.3);
  --cb-shadow-lift:0 1px 2px rgba(20,32,42,.05),0 14px 30px -16px rgba(28,60,82,.3);
  --cb-shadow-pop:0 24px 60px -18px rgba(20,40,56,.34),0 2px 6px rgba(20,40,56,.08);
  --cb-text:#14202a;--cb-muted:#4c5a65;--cb-faint:#5f6d78;
  --cb-primary:#2a6f9a;--cb-primary-2:#8ec3ea;--cb-primary-ink:#1d5578;--cb-primary-soft:#d6e8f5;
  --cb-pill:#14202a;--cb-on-pill:#f3f7f8;--cb-dock:#14202a;--cb-on-dock:#f3f7f8;
  --cb-sky:#a9d2f1;--cb-mint:#a7e1ca;--cb-coral:#f6b4a3;--cb-lemon:#f1e08f;
  --cb-ocean:#1f4d6a;--cb-oc-1:#a9d2f1;--cb-oc-2:#a7e1ca;--cb-oc-3:#f1e08f;--cb-sat:1;
  --cb-c1:#2a6f9a;--cb-c2:#8ec3ea;--cb-c3:#2f9a7e;--cb-c4:#df7659;--cb-c5:#cf9426;
  --cb-hatch:rgba(42,111,154,.22);--cb-hatch-bg:rgba(42,111,154,.05);
  --cb-heat-0:#e3ebef;--cb-heat-1:#cbe1f0;--cb-heat-2:#98c5e5;--cb-heat-3:#5a9bc8;--cb-heat-4:#2a6f9a;
  --cb-up:#22735c;--cb-up-soft:#d5eee4;--cb-down:#b1412a;--cb-down-soft:#f8e1da;
  --cb-warn:#85580a;--cb-warn-soft:#f5ead2;--cb-sea:#1b6e78;--cb-sea-soft:#d3ecee;
  --background:var(--cb-bg);--foreground:var(--cb-text);--muted-foreground:var(--cb-muted);--border:var(--cb-line);--card:var(--cb-float);
  color-scheme:light;color:var(--cb-text);background:var(--cb-bg);
  font-family:'Urbanist','Avenir Next','Avenir','Segoe UI Variable Display','Segoe UI','Helvetica Neue',ui-sans-serif,system-ui,-apple-system,sans-serif;
  font-size:14px;font-weight:500;line-height:1.45;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;
}
.cb[data-theme="dark"]{
  --cb-bg:#0c1216;--cb-mesh-a:rgba(70,140,200,.32);--cb-mesh-b:rgba(46,160,128,.24);--cb-mesh-c:rgba(230,120,95,.15);
  --cb-glass:rgba(255,255,255,.05);--cb-glass-2:rgba(255,255,255,.085);--cb-glass-3:#1d272e;--cb-rim:rgba(255,255,255,.075);
  --cb-float:#1a242b;--cb-surface:#172129;--cb-surface-2:rgba(255,255,255,.06);
  --cb-well:rgba(255,255,255,.065);--cb-line:rgba(255,255,255,.085);--cb-line-2:rgba(255,255,255,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 24px 48px -30px rgba(0,0,0,.7);
  --cb-shadow-lift:0 1px 2px rgba(0,0,0,.3),0 14px 32px -16px rgba(0,0,0,.75);
  --cb-shadow-pop:0 24px 60px -18px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.08);
  --cb-text:#e8eef1;--cb-muted:#a7b3bb;--cb-faint:#8d9aa3;
  --cb-primary:#79b6e3;--cb-primary-2:#a9d2f1;--cb-primary-ink:#a9d2f1;--cb-primary-soft:rgba(121,182,227,.15);
  --cb-pill:#e8eef1;--cb-on-pill:#0f171c;--cb-dock:rgba(255,255,255,.08);--cb-on-dock:#e8eef1;--cb-ocean:#24597a;
  --cb-c1:#79b6e3;--cb-c2:#b8daf3;--cb-c3:#5fcaa8;--cb-c4:#f09a82;--cb-c5:#e7b552;
  --cb-hatch:rgba(140,195,235,.26);--cb-hatch-bg:rgba(140,195,235,.06);
  --cb-heat-0:#172128;--cb-heat-1:#1d3a50;--cb-heat-2:#27597b;--cb-heat-3:#3e83b4;--cb-heat-4:#8ec3ea;
  --cb-up:#6fd3b0;--cb-up-soft:rgba(111,211,176,.13);--cb-down:#f2937c;--cb-down-soft:rgba(242,147,124,.13);
  --cb-warn:#e8bd62;--cb-warn-soft:rgba(232,189,98,.13);--cb-sea:#6ccbd3;--cb-sea-soft:rgba(108,203,211,.13);
  color-scheme:dark;
}
.cb[data-palette="mono"]{
  --cb-bg:#efefed;--cb-mesh-a:#e1e1de;--cb-mesh-b:#f9f9f7;--cb-mesh-c:#e6e6e3;
  --cb-glass:rgba(255,255,255,.64);--cb-glass-2:rgba(255,255,255,.78);--cb-glass-3:rgba(255,255,255,.94);--cb-rim:rgba(255,255,255,.92);
  --cb-float:#fcfcfb;--cb-surface:#fcfcfb;
  --cb-well:rgba(17,17,17,.06);--cb-line:rgba(17,17,17,.09);--cb-line-2:rgba(17,17,17,.17);
  --cb-shadow:0 1px 0 rgba(255,255,255,.8) inset,0 22px 44px -30px rgba(0,0,0,.22);
  --cb-text:#121212;--cb-muted:#4f4f4c;--cb-faint:#636360;
  --cb-primary:#121212;--cb-primary-2:#a3a39e;--cb-primary-ink:#121212;--cb-primary-soft:#e4e4e1;
  --cb-pill:#121212;--cb-on-pill:#f6f6f4;--cb-dock:#121212;--cb-on-dock:#f6f6f4;
  --cb-sky:#121212;--cb-mint:#ffffff;--cb-lemon:#e2e2de;--cb-coral:#d2d2cd;
  --cb-ocean:#121212;--cb-oc-1:#ffffff;--cb-oc-2:#8e8e89;--cb-oc-3:#cfcfca;
  --cb-c1:#121212;--cb-c2:#b4b4af;--cb-c3:#6a6a66;--cb-c4:#8e8e89;--cb-c5:#c8c8c3;
  --cb-hatch:rgba(0,0,0,.16);--cb-hatch-bg:rgba(0,0,0,.035);
  --cb-heat-0:#e8e8e5;--cb-heat-1:#d0d0cc;--cb-heat-2:#a6a6a1;--cb-heat-3:#696965;--cb-heat-4:#121212;
  --cb-sea:#3f3f3c;--cb-sea-soft:#e4e4e1;--cb-sat:0;
}
.cb[data-palette="mono"][data-theme="dark"]{
  --cb-bg:#0b0b0b;--cb-mesh-a:rgba(255,255,255,.05);--cb-mesh-b:rgba(255,255,255,.025);--cb-mesh-c:rgba(255,255,255,.035);
  --cb-glass:rgba(255,255,255,.045);--cb-glass-2:rgba(255,255,255,.08);--cb-glass-3:#202020;--cb-rim:rgba(255,255,255,.075);
  --cb-float:#1a1a1a;--cb-surface:#161616;
  --cb-well:rgba(255,255,255,.065);--cb-line:rgba(255,255,255,.085);--cb-line-2:rgba(255,255,255,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 24px 48px -30px rgba(0,0,0,.8);
  --cb-text:#ededeb;--cb-muted:#a9a9a5;--cb-faint:#8e8e8a;
  --cb-primary:#ededeb;--cb-primary-2:#6c6c68;--cb-primary-ink:#ffffff;--cb-primary-soft:rgba(255,255,255,.1);
  --cb-pill:#ededeb;--cb-on-pill:#111111;--cb-dock:rgba(255,255,255,.08);--cb-on-dock:#ededeb;
  --cb-sky:#f0f0ee;--cb-mint:#d6d6d2;--cb-lemon:#c2c2bd;--cb-coral:#ababa6;--cb-ocean:#222222;
  --cb-c1:#ededeb;--cb-c2:#6c6c68;--cb-c3:#a9a9a5;--cb-c4:#8e8e8a;--cb-c5:#c4c4bf;
  --cb-hatch:rgba(255,255,255,.2);--cb-hatch-bg:rgba(255,255,255,.04);
  --cb-heat-0:#1a1a1a;--cb-heat-1:#2e2e2e;--cb-heat-2:#4c4c4a;--cb-heat-3:#8a8a86;--cb-heat-4:#ededeb;
  --cb-sea:#c4c4bf;--cb-sea-soft:rgba(255,255,255,.1);
}
.cb[data-palette="ocean"]{
  --cb-bg:#e4ebf0;--cb-mesh-a:#b4d3ef;--cb-mesh-b:#b6e2e6;--cb-mesh-c:#cfe0f3;
  --cb-sky:#9fcbef;--cb-mint:#9fdce0;--cb-lemon:#cfe3f5;--cb-coral:#8fc6d6;
  --cb-ocean:#173f5f;--cb-oc-1:#9fcbef;--cb-oc-2:#9fdce0;--cb-oc-3:#ffffff;
}
.cb[data-palette="ocean"][data-theme="dark"]{
  --cb-bg:#0a1118;--cb-mesh-a:rgba(60,130,200,.34);--cb-mesh-b:rgba(40,160,170,.24);--cb-mesh-c:rgba(90,140,210,.16);
  --cb-ocean:#1e4c70;
}
.cb[data-palette="sage"]{
  --cb-bg:#e9ebe4;--cb-mesh-a:#cfe3c8;--cb-mesh-b:#e6e2c6;--cb-mesh-c:#c9e2d6;
  --cb-primary:#2f6b4f;--cb-primary-2:#9ccdb2;--cb-primary-ink:#245640;--cb-primary-soft:#dcede3;
  --cb-sky:#bfe0c4;--cb-mint:#a9dcc6;--cb-lemon:#ece2a8;--cb-coral:#e9c9a7;
  --cb-ocean:#234a3a;--cb-oc-1:#bfe0c4;--cb-oc-2:#ece2a8;--cb-oc-3:#ffffff;
  --cb-c1:#2f6b4f;--cb-c2:#9ccdb2;--cb-c3:#5c9a3e;--cb-c4:#d0864f;--cb-c5:#c79a2a;
  --cb-hatch:rgba(47,107,79,.22);--cb-hatch-bg:rgba(47,107,79,.05);
  --cb-heat-0:#e5ebe3;--cb-heat-1:#cfe5d6;--cb-heat-2:#9fcbb0;--cb-heat-3:#5f9e7c;--cb-heat-4:#2f6b4f;
}
.cb[data-palette="sage"][data-theme="dark"]{
  --cb-bg:#0c120f;--cb-mesh-a:rgba(80,160,110,.28);--cb-mesh-b:rgba(200,180,90,.14);--cb-mesh-c:rgba(60,150,130,.2);
  --cb-primary:#8fd1ad;--cb-primary-2:#b9e3c8;--cb-primary-ink:#b9e3c8;--cb-primary-soft:rgba(143,209,173,.15);--cb-ocean:#2a5845;
  --cb-c1:#8fd1ad;--cb-c2:#c9e8d3;--cb-c3:#a6d36f;--cb-c4:#f0a576;--cb-c5:#e7c159;
  --cb-hatch:rgba(150,215,175,.26);--cb-hatch-bg:rgba(150,215,175,.06);
  --cb-heat-0:#151d18;--cb-heat-1:#1d3a2b;--cb-heat-2:#295c43;--cb-heat-3:#3f8d64;--cb-heat-4:#8fd1ad;
}
@layer components{
.cb *,.cb *::before,.cb *::after{box-sizing:border-box}
.cb button{cursor:pointer}
.cb :focus-visible{outline:2px solid var(--cb-text);outline-offset:2px}
.cb ::selection{background:var(--cb-sky);color:#14202a}
.cb-muted{color:var(--cb-muted)}.cb-faint{color:var(--cb-faint)}
.cb-pane{position:relative;min-width:0;border-radius:22px;background:var(--cb-glass);box-shadow:inset 0 0 0 1px var(--cb-rim),var(--cb-shadow)}
.cb-float{background:var(--cb-float);box-shadow:var(--cb-shadow-pop),inset 0 0 0 1px var(--cb-line)}
.cb-well{background:var(--cb-well)}
.cb-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:40px;padding:0 16px;border-radius:999px;background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line-2);font-weight:600;font-size:13.5px;white-space:nowrap;transition:background-color .2s,color .2s}
.cb-btn:hover{background:var(--cb-glass-3)}
.cb-btn-ink{background:var(--cb-pill);color:var(--cb-on-pill);box-shadow:none}
.cb-btn-ink:hover{background:color-mix(in srgb,var(--cb-pill) 84%,var(--cb-primary))}
.cb-btn-ghost{background:transparent;box-shadow:none;color:var(--cb-muted)}
.cb-btn-ghost:hover{background:var(--cb-well);color:var(--cb-text)}
.cb-btn-sm{height:34px;padding:0 13px;font-size:12.5px}
.cb-input{width:100%;height:40px;padding:0 14px;border:0;border-radius:14px;background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line-2);color:var(--cb-text);font:inherit;transition:box-shadow .2s}
.cb-input::placeholder{color:var(--cb-faint)}
.cb-input:focus{outline:none;box-shadow:inset 0 0 0 1.5px var(--cb-text)}
.cb-av{display:inline-grid;place-items:center;flex:none;border-radius:50%;font-weight:700;letter-spacing:.02em;
  background:hsl(var(--h) calc(62% * var(--cb-sat)) 88%);color:hsl(var(--h) calc(45% * var(--cb-sat)) 24%)}
.cb[data-theme="dark"] .cb-av{background:hsl(var(--h) calc(32% * var(--cb-sat)) 28%);color:hsl(var(--h) calc(80% * var(--cb-sat)) 88%)}
.cb-thumb{display:inline-grid;place-items:center;flex:none;font-weight:700;
  background:hsl(var(--h) calc(52% * var(--cb-sat)) 85%);color:hsl(var(--h) calc(42% * var(--cb-sat)) 24%)}
.cb[data-theme="dark"] .cb-thumb{background:hsl(var(--h) calc(30% * var(--cb-sat)) 28%);color:hsl(var(--h) calc(75% * var(--cb-sat)) 88%)}
.cb-delta{display:inline-flex;align-items:center;gap:2px;height:20px;padding:0 7px 0 5px;border-radius:999px;background:var(--cb-up-soft);color:var(--cb-up);font-size:11px;font-weight:700}
.cb-delta.is-down{background:var(--cb-down-soft);color:var(--cb-down)}
.cb-delta.is-down svg{transform:rotate(180deg)}
/* solid tiles: a tile re-points the tokens its contents read */
.cb-tile{
  --cb-text:#14202a;--cb-muted:rgba(20,32,42,.76);--cb-faint:rgba(20,32,42,.7);
  --cb-well:rgba(20,32,42,.08);--cb-line:rgba(20,32,42,.12);--cb-line-2:rgba(20,32,42,.2);
  --cb-surface:rgba(255,255,255,.7);--cb-up:#1b5e4a;--cb-up-soft:rgba(255,255,255,.55);--cb-down:#8f3220;--cb-down-soft:rgba(255,255,255,.55);
  --cb-primary:#14202a;--cb-primary-ink:#14202a;--cb-c1:#14202a;--cb-c2:rgba(20,32,42,.32);--cb-c3:#14202a;--cb-rim:rgba(255,255,255,.4);
  color:var(--cb-text);border-radius:22px;
}
.cb-sky{background:var(--cb-sky)}.cb-mint{background:var(--cb-mint)}.cb-lemon{background:var(--cb-lemon)}.cb-coral{background:var(--cb-coral)}
.cb-ocean,.cb[data-palette="mono"]:not([data-theme="dark"]) .cb-sky{
  --cb-text:#f3f7f8;--cb-muted:rgba(243,247,248,.78);--cb-faint:rgba(243,247,248,.7);
  --cb-well:rgba(255,255,255,.12);--cb-line:rgba(255,255,255,.14);--cb-line-2:rgba(255,255,255,.24);
  --cb-surface:var(--cb-ocean);--cb-up:#8fe3c4;--cb-up-soft:rgba(143,227,196,.16);--cb-down:#ffb3a1;--cb-down-soft:rgba(255,179,161,.16);
  --cb-primary:#f3f7f8;--cb-primary-ink:#f3f7f8;--cb-c1:var(--cb-oc-1);--cb-c2:var(--cb-oc-2);--cb-c4:var(--cb-oc-3);--cb-rim:rgba(255,255,255,.1);
  color:var(--cb-text);
}
.cb-ocean{background:var(--cb-ocean);border-radius:22px}
.cb-hatch{background:repeating-linear-gradient(-45deg,var(--cb-hatch) 0 2px,transparent 2px 7px),var(--cb-hatch-bg)}
.cb-hatch-fc{border:1.5px dashed color-mix(in srgb,var(--cb-primary) 50%,transparent);background:repeating-linear-gradient(-45deg,color-mix(in srgb,var(--cb-hatch) 55%,transparent) 0 2px,transparent 2px 7px)}
.cb-lens{background:linear-gradient(180deg,var(--cb-primary-2),var(--cb-primary) 40%,var(--cb-primary-ink));box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
.cb-lens.is-fc{background:repeating-linear-gradient(-45deg,rgba(255,255,255,.28) 0 2px,transparent 2px 7px),linear-gradient(180deg,var(--cb-primary-2),var(--cb-primary))}
.cb-tip{background:var(--cb-pill);color:var(--cb-on-pill);box-shadow:var(--cb-shadow-pop)}
.cb-tip .is-up{color:#5ee6b4}.cb-tip .is-down{color:#ff9ea2}
.cb[data-theme="dark"] .cb-tip .is-up{color:#08775a}.cb[data-theme="dark"] .cb-tip .is-down{color:#c22d34}
.cb-mesh i{position:absolute;border-radius:50%;filter:blur(60px);opacity:.95}
.cb-mesh i:nth-child(1){width:62vmax;height:62vmax;left:-18vmax;top:-24vmax;background:radial-gradient(closest-side,var(--cb-mesh-a),transparent);animation:cb-drift-a 26s ease-in-out infinite alternate}
.cb-mesh i:nth-child(2){width:70vmax;height:70vmax;right:-24vmax;bottom:-30vmax;background:radial-gradient(closest-side,var(--cb-mesh-b),transparent);animation:cb-drift-b 32s ease-in-out infinite alternate}
.cb-mesh i:nth-child(3){width:46vmax;height:46vmax;right:8vmax;top:-16vmax;background:radial-gradient(closest-side,var(--cb-mesh-c),transparent);animation:cb-drift-c 22s ease-in-out infinite alternate}
@keyframes cb-drift-a{to{transform:translate3d(8vmax,6vmax,0) scale(1.08)}}
@keyframes cb-drift-b{to{transform:translate3d(-7vmax,-5vmax,0) scale(1.1)}}
@keyframes cb-drift-c{to{transform:translate3d(-6vmax,7vmax,0) scale(.92)}}
.cb-ping::after{content:'';position:absolute;inset:-4px;border-radius:50%;border:1.5px solid currentColor;opacity:0;animation:cb-ping 2.2s cubic-bezier(.2,.6,.3,1) infinite}
@keyframes cb-ping{0%{transform:scale(.4);opacity:.9}80%,100%{transform:scale(1.5);opacity:0}}
.cb-dock-btn{position:relative;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;opacity:.74;transition:opacity .2s,background-color .2s}
.cb-dock-btn:hover,.cb-dock-btn:focus-visible,.cb-dock-btn[aria-current="page"],.cb-dock-btn[aria-expanded="true"]{opacity:1;background:rgba(255,255,255,.13)}
.cb-dock-btn:focus-visible{outline-color:var(--cb-on-dock)}
.cb-dock-btn[aria-current="page"]::after{content:'';position:absolute;right:3px;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:var(--cb-mint)}
.cb[data-palette="mono"]:not([data-theme="dark"]) .cb-dock-btn[aria-current="page"]::after{background:#fff}
.cb-tipr{position:absolute;left:calc(100% + 14px);top:50%;translate:0 -50%;padding:6px 10px;border-radius:10px;background:var(--cb-float);color:var(--cb-text);box-shadow:var(--cb-shadow-pop);font-size:12.5px;font-weight:600;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .18s}
.cb-dock-btn:hover .cb-tipr,.cb-dock-btn:focus-visible .cb-tipr{opacity:1}
@media (max-width:1023.98px){
  .cb-dock-btn[aria-current="page"]::after{right:auto;left:50%;top:auto;bottom:3px;margin:0 0 0 -2.5px}
  .cb-tipr{display:none}
}
.cb-scroll{scrollbar-width:thin;scrollbar-color:var(--cb-line-2) transparent}
.cb-noscroll{scrollbar-width:none}.cb-noscroll::-webkit-scrollbar{display:none}
.cb-fade-x{-webkit-mask-image:linear-gradient(90deg,transparent,#000 14px,#000 calc(100% - 14px),transparent);mask-image:linear-gradient(90deg,transparent,#000 14px,#000 calc(100% - 14px),transparent)}
.cb-row{transition:background-color .15s}
.cb-row:hover{background:var(--cb-surface-2)}
.cb-dock-btn[data-on="true"]{opacity:1;background:rgba(255,255,255,.13)}
.cb-dock-btn[data-on="true"]::after{content:'';position:absolute;left:50%;bottom:3px;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:var(--cb-mint)}
.cb[data-palette="mono"]:not([data-theme="dark"]) .cb-dock-btn[data-on="true"]::after{background:#fff}
@media (prefers-reduced-motion:reduce){.cb-mesh i,.cb-ping::after{animation:none}}
}
::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}
`;

/* =========================================================================
   Small pieces
   ========================================================================= */
function Logo({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <g transform="rotate(-30 12 12)">
        <circle cx="7.3" cy="3.2" r="1.45" />
        <rect x="5.5" y="4.7" width="3.6" height="14.6" rx="1.8" />
        <rect x="14.9" y="4.7" width="3.6" height="14.6" rx="1.8" />
        <circle cx="16.7" cy="20.8" r="1.45" />
      </g>
    </svg>
  );
}

function Avatar({ m, size = 36, ring = false }) {
  return (
    <span
      className="cb-av"
      style={{ ["--h"]: String(m.hue), width: size, height: size, fontSize: size <= 28 ? 11 : 12, boxShadow: ring ? "0 0 0 2px var(--cb-bg)" : undefined }}
      aria-hidden="true"
    >
      {m.initials}
    </span>
  );
}

/** A figure that counts to its value, through a formatter, from where it is. */
function Count({ value, format, duration = 1.2, delay = 0, className }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (reduce) { mv.set(value); return; }
    const c = animate(mv, value, { duration, delay, ease: [0.33, 1, 0.68, 1] });
    return () => c.stop();
  }, [value, duration, delay, reduce, mv]);
  return <motion.span className={className}>{text}</motion.span>;
}

function Delta({ v, points = false }) {
  const down = v < 0;
  const txt = points ? `${Math.abs(v * 100).toFixed(1)} pt` : `${Math.abs(v * 100).toFixed(1)}%`;
  return (
    <span className={`cb-delta ${down ? "is-down" : ""}`}>
      <ArrowUp size={12} strokeWidth={2.4} aria-hidden="true" />
      <span className="sr-only">{down ? "down " : "up "}</span>
      {txt}
    </span>
  );
}

function InfoDot({ text }) {
  return (
    <span className="cb-faint inline-grid place-items-center rounded-full" tabIndex={0} role="note" aria-label={text} title={text}>
      <Info size={14} aria-hidden="true" />
    </span>
  );
}

/** Equal-column segmented control: the pill only ever moves on x. */
function Segmented({ items, value, onChange, label, small = false, tabs = false, counts }) {
  const i = Math.max(0, items.findIndex((x) => x.id === value));
  const onKey = (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const n = (i + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
    const next = items[n];
    if (!next) return;
    onChange(next.id);
    const btn = e.currentTarget.querySelectorAll("button")[n];
    btn?.focus();
  };
  return (
    <div
      role={tabs ? "tablist" : "group"}
      aria-label={label}
      onKeyDown={onKey}
      className="cb-well relative inline-grid auto-cols-fr grid-flow-col rounded-full p-[3px]"
    >
      <span className="pointer-events-none absolute inset-y-[3px] left-[3px]" style={{ width: `calc((100% - 6px) / ${items.length})` }} aria-hidden="true">
        <motion.span
          className="block h-full rounded-full bg-[var(--cb-glass-3)] shadow-[0_2px_8px_rgba(20,40,56,.1)] [.cb[data-theme=dark]_&]:bg-white/15"
          initial={false}
          animate={{ x: `${i * 100}%` }}
          transition={{ duration: 0.5, ease: EXPO }}
        />
      </span>
      {items.map((it) => {
        const on = it.id === value;
        const n = counts?.[it.id];
        return (
          <button
            key={it.id}
            type="button"
            role={tabs ? "tab" : undefined}
            aria-selected={tabs ? on : undefined}
            aria-pressed={tabs ? undefined : on}
            tabIndex={tabs && !on ? -1 : 0}
            onClick={() => onChange(it.id)}
            className={`relative z-[1] inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors ${small ? "h-7 px-[11px] text-xs" : "h-8 px-3.5 text-[12.5px]"} ${on ? "" : "cb-muted hover:text-[var(--cb-text)]"}`}
          >
            {it.label}
            {n !== undefined && (
              <span className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-[18px] transition-colors ${on ? "bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]" : "cb-well cb-faint"}`}>{n}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Accessible pill account selector matching the segmented/floating surfaces. */
function AccountDropdown({ accounts, value, onChange, adminStoreName }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const current = accounts.find((a) => a.id === value) ?? accounts[0];

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onDown); };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative inline-block max-sm:w-full">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Business account"
        onClick={() => setOpen((o) => !o)}
        className="cb-btn !h-[38px] gap-2.5 bg-[var(--cb-glass-3)] px-3.5 text-[12.5px] shadow-[0_2px_8px_rgba(20,40,56,.08),inset_0_0_0_1px_var(--cb-line-2)] hover:bg-[var(--cb-float)] max-sm:w-full max-sm:justify-between [.cb[data-theme=dark]_&]:bg-white/15 [.cb[data-theme=dark]_&]:hover:bg-white/20"
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold">{current.label}</span>
          <span className="cb-well cb-faint rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none">{current.badge}</span>
        </span>
        <ChevronDown size={15} className={`cb-muted flex-none transition-transform duration-200 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            aria-label="Available accounts"
            className="cb-float absolute left-0 top-[calc(100%+8px)] z-30 m-0 min-w-[264px] list-none rounded-[18px] p-1.5 max-sm:w-full"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.14 } }}
            transition={{ duration: 0.25, ease: BACK }}
          >
            {accounts.map((acc) => {
              const on = acc.id === current.id;
              const sub = acc.storeName ? acc.subtitle : `${adminStoreName} · ${acc.subtitle}`;
              return (
                <li key={acc.id} role="option" aria-selected={on}>
                  <button
                    type="button"
                    onClick={() => { onChange(acc.id); setOpen(false); }}
                    className={`flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-left transition-colors ${on ? "bg-[var(--cb-well)]" : "hover:bg-[var(--cb-surface-2)]"}`}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                        <span className="truncate">{acc.label}</span>
                        <span className="cb-well cb-faint rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none">{acc.badge}</span>
                      </span>
                      <span className="cb-faint block truncate text-[11.5px]">{sub}</span>
                    </span>
                    {on && <Check size={15} className="flex-none text-[var(--cb-primary-ink)]" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Tabs with a pill whose two edges travel on their own: it stretches toward
    the new tab, never scales, and the label turns light exactly at its edge. */
function PillTabs({ items, value, onSelect, label, variant }) {
  const track = useRef(null);
  const l = useMotionValue(0);
  const r = useMotionValue(0);
  const t = useMotionValue(0);
  const b = useMotionValue(0);
  const op = useMotionValue(0);
  const clip = useTransform([l, r, t, b], ([a, c, d, e]) => `inset(${d}px ${c}px ${e}px ${a}px round 999px)`);
  const prev = useRef(null);
  const reduce = useReducedMotion();
  const place = useCallback((animated) => {
    const box = track.current;
    if (!box) return;
    const el = value ? box.querySelector(`[data-tab="${value}"]`) : null;
    if (!el || !el.offsetWidth) { animate(op, 0, { duration: 0.2 }); prev.current = null; return; }
    const W = box.scrollWidth, H = box.offsetHeight;
    const L0 = el.offsetLeft, R0 = W - (el.offsetLeft + el.offsetWidth);
    t.set(el.offsetTop); b.set(H - (el.offsetTop + el.offsetHeight));
    const p = prev.current;
    prev.current = [L0, R0];
    if (!animated || reduce || !p) { l.set(L0); r.set(R0); animate(op, 1, { duration: p || !animated ? 0 : 0.25 }); return; }
    animate(op, 1, { duration: 0.2 });
    const right = L0 > p[0];
    animate(l, L0, { duration: right ? 0.55 : 0.36, ease: right ? IN_OUT : [0.22, 1, 0.36, 1] });
    animate(r, R0, { duration: right ? 0.36 : 0.55, ease: right ? [0.22, 1, 0.36, 1] : IN_OUT });
  }, [value, reduce, l, r, t, b, op]);
  useLayoutEffect(() => { place(true); }, [place]);
  useEffect(() => {
    const box = track.current;
    if (!box) return;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(box);
    return () => ro.disconnect();
  }, [place]);
  const ink = variant === "ink";
  const labelRow = (copy) =>
    items.map((it) => {
      const on = it.id === value;
      const inner = (
        <>
          {it.label}
          {it.count ? (
            <span className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-4 ${copy ? (ink ? "bg-white/20 [.cb[data-theme=dark]_&]:bg-black/15" : "cb-well") : "cb-well"}`}>{it.count}</span>
          ) : null}
          {it.trail}
          {!copy && it.sr ? <span className="sr-only">{it.sr}</span> : null}
        </>
      );
      const cls = `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold ${ink ? "px-4 py-2.5 text-[13.5px]" : "px-[15px] py-2 text-[13.5px]"}`;
      return copy ? (
        <span key={it.id} className={cls}>{inner}</span>
      ) : (
        <button
          key={it.id}
          type="button"
          data-tab={it.id}
          aria-current={(it.current ?? on) ? "page" : undefined}
          {...it.attrs}
          onClick={() => onSelect(it.id)}
          className={`${cls} relative z-[1] transition-colors ${ink ? (on ? "" : "hover:bg-[var(--cb-well)]") : on ? "" : "cb-muted hover:text-[var(--cb-text)]"}`}
        >
          {inner}
        </button>
      );
    });
  return (
    <nav aria-label={label} className={`cb-noscroll min-w-0 max-w-full overflow-x-auto rounded-full ${ink ? "bg-[var(--cb-glass)] shadow-[inset_0_0_0_1px_var(--cb-rim)]" : "bg-[var(--cb-glass)] shadow-[inset_0_0_0_1px_var(--cb-rim),var(--cb-shadow)] backdrop-blur-md"}`}>
      <div ref={track} className="relative flex w-max gap-0.5 p-1">
        {labelRow(false)}
        <motion.span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-[2] flex gap-0.5 p-1 ${ink ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : "bg-[var(--cb-glass-3)] [.cb[data-theme=dark]_&]:bg-white/15"}`}
          style={{ clipPath: clip, opacity: op }}
        >
          {labelRow(true)}
        </motion.span>
      </div>
    </nav>
  );
}

/** Letters ride up out of a per-word mask. */
function RiseTitle({ text }) {
  const words = text.split(" ");
  let n = 0;
  return (
    <h1 aria-label={text} className="whitespace-nowrap text-[28px] font-semibold leading-[1.04] tracking-[-0.025em] lg:text-[clamp(28px,2.4vw,38px)]">
      {words.map((w, wi) => (
        <span key={`${text}-${wi}`} aria-hidden="true">
          <span className="inline-block overflow-hidden pb-[.08em] align-top -mb-[.08em]">
            {[...w].map((c, ci) => {
              const d = n++ * 0.02;
              return (
                <motion.span key={ci} className="inline-block" initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ duration: 0.8, ease: EXPO, delay: d }}>
                  {c}
                </motion.span>
              );
            })}
          </span>
          {wi < words.length - 1 ? " " : null}
        </span>
      ))}
    </h1>
  );
}

/** A card landing in reading order: up, a touch of scale, settle. */
function Land({ i = 0, className = "", children, as = "section", label }) {
  const Comp = as === "section" ? motion.section : motion.div;
  return (
    <Comp
      aria-label={label}
      className={className}
      initial={{ opacity: 0, y: 26, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.9, ease: EXPO, delay: 0.05 + i * 0.07 }}
    >
      {children}
    </Comp>
  );
}

function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { if (e) setSize({ w: e.contentRect.width, h: e.contentRect.height }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/* =========================================================================
   Dashboard
   ========================================================================= */
function KpiTile({ i, tone, label, tip, value, format, delta, points, more, onMore, className = "", children }) {
  return (
    <motion.article
      className={`cb-tile cb-${tone} grid min-w-0 gap-4 px-5 pb-5 pt-[22px] max-sm:gap-3 max-sm:px-3.5 max-sm:py-4 ${className}`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.27 + i * 0.08 }}
      whileHover={{ y: -3, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } }}
    >
      <h2 className="cb-muted flex items-center gap-1.5 text-[12.5px] font-semibold">{label} <InfoDot text={tip} /></h2>
      <div className="flex items-end justify-between gap-3">
        <div className="grid min-w-0 gap-2.5">
          <p className="whitespace-nowrap text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] max-sm:text-[22px]">
            <Count value={value} format={format} duration={1.3} delay={0.45} />
          </p>
          <p className="cb-faint flex flex-wrap items-center gap-1.5 text-[12.5px]"><Delta v={delta} points={points} /><span className="max-sm:hidden">vs last month</span></p>
        </div>
        <div className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">{children}</div>
      </div>
      <button type="button" onClick={onMore} className="cb-muted inline-flex w-full items-center gap-1.5 border-t border-dashed border-[var(--cb-line-2)] pt-3 text-left text-[12.5px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs">
        {more}
      </button>
    </motion.article>
  );
}

function MiniBars({ values, delay }) {
  const max = Math.max(...values);
  return (
    <span className="flex h-[42px] items-stretch gap-[5px]">
      {values.map((v, i) => (
        <span key={i} className="cb-well relative w-[13px] overflow-hidden rounded-[5px]">
          <motion.span
            className="absolute inset-0 rounded-[5px]"
            style={{ background: i === values.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${fillY(v * 0.92, max)}%` }}
            transition={{ duration: 1, ease: EXPO, delay: delay + i * 0.08 }}
          />
        </span>
      ))}
    </span>
  );
}

function Spark({ accountId, delay }) {
  const id = useId().replace(/:/g, "");
  const r = revenue(accountId, "cur");
  const pts = Array.from({ length: 8 }, (_, i) => r[(MONTH - 7 + i + 12) % 12] ?? 0);
  const lo = Math.min(...pts) * 0.9, hi = Math.max(...pts);
  const xy = pts.map((v, i) => [4 + i * (76 / 7), 34 - ((v - lo) / (hi - lo)) * 28]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const end = xy[xy.length - 1] ?? [80, 20];
  return (
    <svg viewBox="0 0 84 40" className="h-10 w-[84px] overflow-visible" key={accountId}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0.28 }} />
          <stop offset="1" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <motion.path d={`${line} L80 40 L4 40 Z`} fill={`url(#${id}g)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: delay + 0.6 }} />
      <motion.path d={line} fill="none" stroke="var(--cb-c1)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3, ease: IN_OUT, delay }} />
      <motion.circle cx={end[0]} cy={end[1]} r={3.2} fill="var(--cb-surface)" stroke="var(--cb-c1)" strokeWidth={2.2} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.5, ease: BACK, delay: delay + 1.15 }} />
    </svg>
  );
}

function MiniRing({ share, delay }) {
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-well)" />
        <motion.circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-c3)" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: share }} transition={{ duration: 1.4, ease: IN_OUT, delay }} />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[11px] font-semibold"><Count value={share * 100} format={(n) => `${Math.round(n)}%`} duration={1.4} delay={delay} /></b>
    </span>
  );
}

function Equaliser({ values, delay }) {
  return (
    <span className="flex h-[42px] items-stretch gap-[3px]">
      {values.map((v, i) => (
        <span key={i} className="cb-well relative w-[5px] overflow-hidden rounded-[3px]">
          <motion.span
            className="absolute inset-0 rounded-[3px]"
            style={{ background: i === values.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${fillY(v, 1)}%` }}
            transition={{ duration: 0.9, ease: EXPO, delay: delay + i * 0.04 }}
          />
        </span>
      ))}
    </span>
  );
}

const TICKS = 31;
const GAUGE_ARC = "M30 125 A90 90 0 0 1 210 125";
const r2dp = (n) => Math.round(n * 100) / 100;
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = Math.PI - (i / (TICKS - 1)) * Math.PI;
  const r1 = 104, r2 = i % 5 === 0 ? 113 : 109;
  return { x1: r2dp(120 + r1 * Math.cos(a)), y1: r2dp(125 - r1 * Math.sin(a)), x2: r2dp(120 + r2 * Math.cos(a)), y2: r2dp(125 - r2 * Math.sin(a)) };
});

/** One tweened value drives the arc, the knob, the ticks and the figure. */
function Gauge({ score, scoreD }) {
  const id = useId().replace(/:/g, "");
  const reduce = useReducedMotion();
  const v = useMotionValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (reduce) { v.set(score); return; }
    const c = animate(v, score, { duration: 1.7, delay: first.current ? 0.45 : 0, ease: IN_OUT });
    first.current = false;
    return () => c.stop();
  }, [score, reduce, v]);
  const len = useTransform(v, (x) => x / 100);
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(v, (x) => String(Math.round(x)));
  const [lit, setLit] = useState(-1);
  useMotionValueEvent(v, "change", (x) => {
    const n = x > 0.5 ? Math.round((x / 100) * (TICKS - 1)) : -1;
    setLit((p) => (p === n ? p : n));
  });
  return (
    <div className="relative mx-auto my-auto w-full max-w-[380px] px-2 @[700px]:max-w-[360px] @[1100px]:max-w-[520px] @[1100px]:px-3">
      <svg viewBox="4 8 232 130" className="block h-auto w-full overflow-visible" role="img" aria-label={`Sales score ${score} of 100`}>
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: "var(--cb-c2)" }} />
            <stop offset=".55" style={{ stopColor: "var(--cb-c1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cb-c4)" }} />
          </linearGradient>
        </defs>
        <g>
          {TICK_LINES.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke="var(--cb-primary)" strokeWidth={2} strokeLinecap="round" style={{ opacity: i <= lit ? 0.85 : 0.14, transition: "opacity .25s" }} />
          ))}
        </g>
        <path d={GAUGE_ARC} fill="none" stroke="var(--cb-well)" strokeWidth={16} strokeLinecap="round" />
        <motion.path d={GAUGE_ARC} fill="none" stroke={`url(#${id}g)`} strokeWidth={16} strokeLinecap="round" style={{ pathLength: len }} />
        <motion.circle r={10} cx={kx} cy={ky} fill="var(--cb-surface)" stroke="var(--cb-primary)" strokeWidth={3} />
        <motion.circle r={4} cx={kx} cy={ky} fill="var(--cb-primary)" />
      </svg>
      <div className="absolute inset-x-0 bottom-1 grid justify-items-center gap-0.5">
        <p className="flex items-center gap-1.5">
          <motion.b className="text-[36px] font-semibold leading-none tracking-[-0.035em] @[1100px]:text-[42px]">{txt}</motion.b>
          <span className={`cb-delta ${scoreD < 0 ? "is-down" : ""}`}><ArrowUp size={12} strokeWidth={2.4} aria-hidden="true" />{scoreD >= 0 ? "+" : "−"}{Math.abs(scoreD)}</span>
        </p>
        <small className="cb-faint text-xs">of 100 points</small>
      </div>
    </div>
  );
}

function RevenueChart({ accountId }) {
  const [pinned, setPinned] = useState(MONTH);
  const [shown, setShown] = useState(MONTH);
  const [capKey, setCapKey] = useState(0);
  const [entered, setEntered] = useState(false);
  const [plotRef, plot] = useSize();
  const colsRef = useRef(null);
  const btns = useRef([]);
  const reduce = useReducedMotion();
  useEffect(() => { const t = window.setTimeout(() => setEntered(true), reduce ? 0 : 1500); return () => window.clearTimeout(t); }, [reduce]);
  const cur = revenue(accountId, "cur"), prev = revenue(accountId, "prev");
  const data = cur;
  const max = axisMax(accountId);
  const aov = accountOf(accountId).aov;
  const isFc = (i) => i > MONTH;
  const done = data.filter((_, i) => !isFc(i));
  const avg = done.reduce((a, b) => a + b, 0) / done.length;
  const total = done.reduce((a, b) => a + b, 0) * 1000;
  const yr = YEAR;
  const v = data[shown] ?? 0;
  const yoy = ((cur[shown] ?? 0) - (prev[shown] ?? 1)) / (prev[shown] ?? 1);
  const H = plot.h || 238;
  const barTop = (H * fillY(v, max)) / 100;
  const tipY = Math.max(-10, barTop - 96 - 14);
  const nearest = (x) => {
    const box = colsRef.current?.getBoundingClientRect();
    if (!box || !box.width) return shown;
    return Math.max(0, Math.min(11, Math.floor(((x - box.left) / box.width) * 12)));
  };
  const onKey = (i) => (e) => {
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? 11 : -1;
    if (n < 0 || n > 11) return;
    e.preventDefault();
    setPinned(n); setShown(n);
    btns.current[n]?.focus();
  };
  const glide = entered ? { duration: 0.55, ease: EXPO } : { duration: 0.7, ease: EXPO, delay: 1.5 };
  return (
    <>
      <header className="mb-3.5 flex min-h-8 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">Revenue <InfoDot text={`Monthly revenue. November and December ${YEAR} are the forecast.`} /></h2>
        <span className="cb-faint text-[12.5px] max-sm:order-3 max-sm:w-full">{money(total)} so far this year</span>
      </header>
      <div className="relative pb-7 @[1100px]:min-h-0 @[1100px]:flex-1">
        <div ref={plotRef} className="relative h-[238px] max-sm:h-[210px] @[1100px]:h-full @[1100px]:min-h-[260px]">
          {/* y axis: five dashed lines, labels count to the new scale */}
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="relative h-0 pl-11 max-sm:pl-[38px]">
                <motion.i className="block origin-left border-t border-dashed border-[var(--cb-line-2)]" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.1, ease: EXPO, delay: 0.55 + i * 0.06 }} />
                <span className="cb-faint absolute left-0 -top-2 w-9 text-right text-[11px] max-sm:w-8">
                  <Count value={max * (1 - i / 4)} format={(n) => (n < 0.5 ? "$0" : `$${Math.round(n)}k`)} duration={0.9} />
                </span>
              </div>
            ))}
          </div>
          {/* the dashed average line */}
          <motion.div
            className="pointer-events-none absolute left-11 right-0 top-0 z-[2] h-0 border-t-[1.5px] border-dashed border-[var(--cb-c4)] max-sm:left-[38px]"
            initial={{ opacity: 0, y: H }}
            animate={{ opacity: 1, y: H * (1 - avg / max) }}
            transition={{ duration: 1, ease: EXPO, delay: entered ? 0.15 : 1.3 }}
            aria-hidden="true"
          >
            <span className="absolute -top-[21px] right-0 rounded-md bg-[var(--cb-sea-soft)] px-[7px] py-px text-[11px] font-semibold text-[var(--cb-sea)]">avg {moneyK(avg * 1000)}</span>
          </motion.div>
          <div
            ref={colsRef}
            role="group"
            aria-label={`Monthly revenue, ${yr}. Use the arrow keys to read each month.`}
            className="absolute inset-y-0 left-11 right-0 grid grid-cols-12 max-sm:left-[38px]"
            onPointerMove={(e) => { if (e.pointerType === "mouse") { const i = nearest(e.clientX); if (i !== shown) setShown(i); } }}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") setShown(pinned); }}
            onClick={(e) => { const i = nearest(e.clientX); setPinned(i); setShown(i); setCapKey((k) => k + 1); }}
          >
            {/* the lens: one highlighted bar that glides between months */}
            <motion.div
              className="pointer-events-none absolute inset-y-0 left-0 z-[1] flex justify-center"
              style={{ width: "calc(100% / 12)" }}
              initial={{ x: "0%", opacity: 0 }}
              animate={{ x: `${shown * 100}%`, opacity: 1 }}
              transition={{ x: glide, opacity: { duration: 0.3, delay: entered ? 0 : 1.4 } }}
              aria-hidden="true"
            >
              <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                <motion.span
                  className={`cb-lens absolute inset-0 rounded-full ${isFc(shown) ? "is-fc" : ""}`}
                  initial={{ y: "100%" }}
                  animate={{ y: `${fillY(v, max)}%` }}
                  transition={entered ? { duration: 0.6, ease: EXPO } : { duration: 0.8, ease: EXPO, delay: 1.5 }}
                >
                  <motion.span key={capKey} className="absolute left-1/2 top-[7px] -ml-[5px] h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,.3)]" initial={{ scale: capKey ? 1.8 : 1 }} animate={{ scale: 1 }} transition={{ duration: 0.6, ease: BACK }} />
                </motion.span>
              </span>
            </motion.div>
            {MONTHS.map((m, i) => (
              <button
                key={m}
                ref={(el) => { btns.current[i] = el; }}
                type="button"
                tabIndex={i === pinned ? 0 : -1}
                aria-label={`${m} ${yr}: ${moneyK((data[i] ?? 0) * 1000)}${isFc(i) ? " forecast" : ""}`}
                onFocus={() => setShown(i)}
                onBlur={() => setShown(pinned)}
                onKeyDown={onKey(i)}
                className="group relative flex h-full justify-center rounded-[10px] focus-visible:outline-offset-[-2px]"
              >
                <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                  <motion.span
                    className={`absolute inset-0 rounded-full ${isFc(i) ? "cb-hatch-fc" : "cb-hatch"}`}
                    initial={{ y: "100%" }}
                    animate={{ y: `${fillY(data[i] ?? 0, max)}%` }}
                    transition={{ duration: entered ? 0.77 : 1.1, ease: EXPO, delay: (entered ? 0.05 : 0.55) + i * (entered ? 0.03 : 0.045) }}
                  />
                </span>
                <motion.span
                  className={`absolute -bottom-[25px] text-[11px] transition-colors ${i === shown ? "font-semibold" : "cb-faint"}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.5 + i * 0.03 }}
                >
                  {m}
                </motion.span>
              </button>
            ))}
            {/* the tooltip rides with the lens */}
            <motion.div
              className="pointer-events-none absolute left-0 top-0 z-[3]"
              style={{ width: "calc(100% / 12)" }}
              initial={{ x: "0%", y: tipY, opacity: 0, scale: 0.9 }}
              animate={{ x: `${shown * 100}%`, y: tipY, opacity: 1, scale: 1 }}
              transition={{ x: glide, y: glide, opacity: { duration: 0.4, delay: entered ? 0 : 1.95 }, scale: { duration: 0.5, ease: BACK, delay: entered ? 0 : 1.95 } }}
              aria-hidden="true"
            >
              <motion.div
                className="cb-tip absolute left-1/2 top-0 min-w-[164px] rounded-xl px-3 py-2.5 text-xs"
                initial={false}
                animate={{ x: `-${10 + (shown / 11) * 80}%` }}
                transition={glide}
              >
                <p className="mb-[7px] flex items-center justify-between gap-2 font-semibold">
                  <span>{MONTHS[shown]} {yr}</span>
                  {isFc(shown) && <em className="rounded-[5px] bg-[rgba(142,195,234,.25)] px-1.5 py-px text-[11px] not-italic">Forecast</em>}
                </p>
                <dl className="m-0 grid gap-1">
                  <div className="flex justify-between gap-[18px]"><dt className="opacity-70">Revenue</dt><dd className="m-0 font-semibold"><Count value={v * 1000} format={money} duration={0.6} /></dd></div>
                  <div className="flex justify-between gap-[18px]"><dt className="opacity-70">Orders</dt><dd className="m-0 font-semibold"><Count value={(v * 1000) / aov} format={num} duration={0.6} /></dd></div>
                  <div className="flex justify-between gap-[18px]">
                    <dt className="opacity-70">vs last year</dt>
                    <dd className={`m-0 font-semibold ${yoy === null ? "" : yoy >= 0 ? "is-up" : "is-down"}`}>{yoy === null ? "—" : `${yoy >= 0 ? "+" : "−"}${Math.abs(yoy * 100).toFixed(1)}%`}</dd>
                  </div>
                </dl>
              </motion.div>
            </motion.div>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{MONTHS[shown]} {yr}: {money(v * 1000)} revenue{isFc(shown) ? " (forecast)" : ""}.</p>
      </div>
    </>
  );
}

function DashboardView({ storeName, accountId, onAccountChange, onGo, toast }) {
  const [exported, setExported] = useState(false);
  const acc = accountOf(accountId);
  const isAdmin = acc.id === "admin";
  const k = acc.kpi;
  const r = revenue(acc.id, "cur");
  const rev = (r[MONTH] ?? 0) * 1000, prevRev = (r[MONTH - 1] ?? 1) * 1000;
  const last3 = [r[MONTH - 2] ?? 0, r[MONTH - 1] ?? 0, r[MONTH] ?? 0];
  const doExport = () => {
    const label = acc.id;
    const summaryRows = [
      ...(isAdmin ? [["Active sales", k.active]] : []),
      ["Revenue", rev],
      ["Units sold", k.units],
      ["Return rate", pct(k.ret, 1)],
      ...(isAdmin ? [["Sales score", k.score]] : []),
    ];
    const rows = [
      [acc.storeName || storeName, `Dashboard export (${acc.label})`], [],
      ["Key figure", "Value"], ...summaryRows, [],
      ["Month", `Revenue ${YEAR} (USD)`], ...MONTHS.map((m, i) => [m + (i > MONTH ? " (forecast)" : ""), Math.round((r[i] ?? 0) * 1000)]),
    ];
    const csv = rows.map((row) => row.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(",")).join("\n");
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url; a.download = `corbel-${label}-${YEAR}.csv`; a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { /* a sandboxed preview may block downloads: the toast still confirms */ }
    setExported(true);
    window.setTimeout(() => setExported(false), 1600);
    toast(`Exported corbel-${label}-${YEAR}.csv`);
  };
  return (
    <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
      <motion.div className="flex flex-wrap items-center justify-between gap-2.5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15 }}>
        <div className="max-sm:flex-1">
          <AccountDropdown accounts={ACCOUNTS} value={acc.id} onChange={onAccountChange} adminStoreName={storeName} />
        </div>
        <p className="cb-faint flex items-center gap-1.5 text-[12.5px] max-md:hidden"><Clock size={15} aria-hidden="true" />October {YEAR}, month to date</p>
        <div className="flex gap-2 max-sm:w-full">
          <button type="button" className="cb-btn cb-btn-ink max-sm:flex-1" onClick={doExport}>
            <motion.span key={String(exported)} initial={{ scale: 0.72 }} animate={{ scale: 1 }} transition={{ duration: 0.55, ease: BACK }} className="inline-flex">
              {exported ? <Check size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
            </motion.span>
            Export
          </button>
        </div>
      </motion.div>

      <div className="@container lg:flex lg:min-h-0 lg:flex-1 lg:flex-col" role="region" aria-label={acc.label}>
        <div className="grid grid-cols-12 gap-4 max-sm:gap-3 @[1100px]:min-h-0 @[1100px]:flex-1 @[1100px]:grid-rows-[auto_minmax(280px,1fr)]">
          <section aria-label="Key figures" className={`col-span-12 grid grid-cols-2 gap-4 max-sm:gap-2.5 ${isAdmin ? "@[760px]:grid-cols-4" : "@[760px]:grid-cols-3"}`}>
            {isAdmin && (
              <KpiTile i={0} tone="sky" label="Active sales" tip="Value of orders placed but not yet delivered." value={k.active} format={money} delta={k.activeD} more="See orders" onMore={() => onGo("orders")}>
                <MiniBars values={last3} delay={0.45} />
              </KpiTile>
            )}
            <KpiTile i={isAdmin ? 1 : 0} tone="mint" label="Revenue" tip="Revenue this month for the active account." value={rev} format={money} delta={(rev - prevRev) / prevRev} more="See orders" onMore={() => onGo("orders")}>
              <Spark accountId={acc.id} delay={0.45} />
            </KpiTile>
            <KpiTile i={isAdmin ? 2 : 1} tone="lemon" label="Units sold" tip="Items sold this month against the monthly target." value={k.units} format={num} delta={k.unitsD} more="See orders" onMore={() => onGo("orders")}>
              <MiniRing share={Math.min(1, k.units / acc.unitTarget)} delay={0.45} />
            </KpiTile>
            <KpiTile i={isAdmin ? 3 : 2} tone="coral" label="Return rate" tip="Share of delivered orders returned or refunded this month." value={k.ret} format={(n) => pct(n, 1)} delta={k.retD} points more="See returns" onMore={() => onGo("returns")} className={!isAdmin ? "col-span-2 @[760px]:col-span-1" : ""}>
              <Equaliser values={acc.eq} delay={0.45} />
            </KpiTile>
          </section>

          {isAdmin && (
            <Land i={1} className="cb-ocean col-span-12 flex flex-col p-6 max-sm:p-4 @[700px]:grid @[700px]:grid-cols-2 @[700px]:items-center @[700px]:gap-x-6 @[1100px]:col-span-4 @[1100px]:flex @[1100px]:h-full" label="Sales performance">
              <header className="mb-3 flex min-h-8 items-center @[700px]:col-span-2"><h2 className="flex items-center gap-1.5 text-[15px] font-semibold">Sales performance <InfoDot text="A score out of 100 from revenue, orders and return rate against plan." /></h2></header>
              <Gauge score={k.score} scoreD={k.scoreD} />
              <div className="flex flex-col @[1100px]:contents">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={`${acc.id}-${k.note[0]}`} className="mt-4 grid gap-1" aria-live="polite" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: 0.2 } }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
                    <h3 className="text-sm font-semibold">{k.note[0]}</h3>
                    <p className="cb-muted text-[12.5px]">{k.note[1]}</p>
                  </motion.div>
                </AnimatePresence>
              </div>
            </Land>
          )}

          <Land i={isAdmin ? 2 : 1} className={`cb-pane col-span-12 p-5 max-sm:p-4 @[1100px]:flex @[1100px]:h-full @[1100px]:min-h-0 @[1100px]:flex-col ${isAdmin ? "@[1100px]:col-span-8" : "@[1100px]:col-span-12"}`} label="Revenue">
            <RevenueChart accountId={acc.id} />
          </Land>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   Orders
   ========================================================================= */
const ORDER_TABS = [
  { id: "all", label: "All" }, { id: "pending", label: "Pending" }, { id: "paid", label: "Paid" },
  { id: "packed", label: "Packed" }, { id: "shipped", label: "Shipped" }, { id: "delivered", label: "Delivered" },
];

function StatusDot({ s }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium">
      <span className="h-2 w-2 rounded-full" style={{ background: STATUS_DOT[s] }} aria-hidden="true" />
      {STATUS_LABEL[s]}
    </span>
  );
}

function OrdersView({ orders, onOpen }) {
  const [tab, setTab] = useState("all");
  const [ch, setCh] = useState("all");
  const [q, setQ] = useState("");
  const counts = useMemo(() => {
    const c = { all: orders.length };
    FLOW.forEach((s) => { c[s] = orders.filter((o) => o.status === s).length; });
    return c;
  }, [orders]);
  const shown = orders.filter((o) =>
    (tab === "all" || o.status === tab) && (ch === "all" || o.channel === ch) &&
    (!q.trim() || `${o.id} ${o.customer} ${o.city}`.toLowerCase().includes(q.trim().toLowerCase().replace(/^#/, ""))));
  const open = orders.filter(isOpen);
  const week = orders.filter((o) => o.placed < 7 * 1440);
  const weekRev = week.reduce((s, o) => s + orderTotal(o), 0);
  const stats = [
    { label: "Open orders", value: open.length, f: num, meta: `${money(open.reduce((s, o) => s + orderTotal(o), 0))} waiting to ship` },
    { label: "Ready to ship", value: orders.filter((o) => o.status === "packed").length, f: num, meta: "Packed and labelled" },
    { label: "Sales, last 7 days", value: weekRev, f: money, meta: `${week.length} orders` },
    { label: "Average order", value: weekRev / Math.max(1, week.length), f: money2, meta: "Online and in store" },
  ];
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Order figures" className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            className={`${i === 0 ? "cb-tile cb-sky" : "cb-pane"} grid min-w-0 content-start gap-1.5 rounded-[22px] px-5 py-[18px] max-sm:p-4`}
            initial={{ opacity: 0, y: 26, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.9, ease: EXPO, delay: 0.1 + i * 0.07 }}
          >
            <p className="cb-muted text-[12.5px] font-semibold">{s.label}</p>
            <p className="text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] max-sm:text-[22px]"><Count value={s.value} format={s.f} duration={1.1} delay={0.3} /></p>
            <p className="cb-faint truncate text-[12.5px]">{s.meta}</p>
          </motion.div>
        ))}
      </section>

      <motion.div className="grid gap-3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.3 }}>
        <div className="cb-noscroll -m-[3px] overflow-x-auto p-[3px]">
          <div className="min-w-max">
            <Segmented tabs label="Order status" items={ORDER_TABS} value={tab} onChange={setTab} counts={counts} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Channel">
            {[["all", "All channels"], ["online", "Online"], ["store", "In store"]].map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={ch === id}
                onClick={() => setCh(id)}
                className={`h-8 rounded-full px-[13px] text-[12.5px] font-semibold transition-colors ${ch === id ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : "cb-muted bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)] hover:text-[var(--cb-text)]"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="relative ml-auto min-w-0 flex-[1_1_220px] sm:max-w-[320px]">
            <span className="sr-only">Search orders</span>
            <Search size={16} className="cb-faint pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input className="cb-input rounded-full pl-9 max-md:text-base" placeholder="Order, customer or city" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
      </motion.div>

      <Land i={4} className="cb-pane overflow-hidden" label="Orders">
        <div className="cb-scroll overflow-x-auto">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">Order</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold">Customer</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-md:hidden">Placed</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-lg:hidden">Channel</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 text-right font-semibold max-md:hidden">Items</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 text-right font-semibold">Total</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-3.5 pr-5 font-semibold max-sm:hidden">Status</th>
              </tr>
            </thead>
            <tbody key={`${tab}-${ch}`}>
              {shown.map((o, i) => (
                <motion.tr
                  key={o.id}
                  tabIndex={0}
                  aria-label={`Order ${o.id}, ${o.customer}, ${STATUS_LABEL[o.status]}`}
                  onClick={() => onOpen(o.id)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(o.id); } }}
                  className="cb-row cursor-pointer border-b border-[var(--cb-line)] last:border-b-0 focus-visible:outline-offset-[-2px]"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 10) * 0.035 + 0.1 }}
                >
                  <td className="h-[52px] whitespace-nowrap py-1.5 pl-5 pr-3.5 font-semibold tracking-[.01em] max-sm:pl-4">{o.id}</td>
                  <td className="whitespace-nowrap px-3.5 py-1.5">
                    <span className="flex items-center gap-2.5 leading-[1.3]">
                      <Avatar m={{ initials: initialsOf(o.customer), name: o.customer, hue: o.hue }} size={28} />
                      <span className="min-w-0"><b className="block font-semibold">{o.customer}</b><small className="cb-faint block text-xs">{o.city}</small></span>
                    </span>
                  </td>
                  <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-md:hidden">{relTime(o.placed)}</td>
                  <td className="whitespace-nowrap px-3.5 py-1.5 max-lg:hidden">
                    <span className="cb-muted inline-flex items-center gap-1.5">{o.channel === "online" ? <Globe size={15} aria-hidden="true" /> : <Store size={15} aria-hidden="true" />}{o.channel === "online" ? "Online" : "In store"}</span>
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-1.5 text-right max-md:hidden">{itemsOf(o)}</td>
                  <td className="whitespace-nowrap px-3.5 py-1.5 text-right font-semibold">{money2(orderTotal(o))}<span className="block text-left sm:hidden"><StatusDot s={o.status} /></span></td>
                  <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 max-sm:hidden"><StatusDot s={o.status} /></td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          {!shown.length && (
            <div className="cb-muted grid place-items-center gap-1.5 px-4 py-14 text-center">
              <b className="font-semibold text-[var(--cb-text)]">No orders here</b>
              <span>Try another status or clear the search.</span>
            </div>
          )}
        </div>
      </Land>
    </div>
  );
}

/** A side sheet that floats inside the window, like a drawer card. */
function Sheet({ open, onClose, title, children, footer }) {
  const closeRef = useRef(null);
  const back = useRef(null);
  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const t = window.setTimeout(() => closeRef.current?.focus(), 60);
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(t); window.removeEventListener("keydown", onKey); back.current?.focus(); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70]">
          <motion.div className="absolute inset-0 bg-[rgba(14,24,32,.28)] backdrop-blur-[6px] [.cb[data-theme=dark]_&]:bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === "string" ? title : "Details"}
            className="cb-float absolute bottom-3 right-3 top-3 flex w-[min(460px,calc(100vw-24px))] flex-col overflow-hidden rounded-[28px] max-sm:inset-0 max-sm:w-full max-sm:rounded-none"
            initial={{ x: "105%" }}
            animate={{ x: 0 }}
            exit={{ x: "105%" }}
            transition={{ duration: 0.55, ease: EXPO }}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--cb-line)] px-[22px] py-5">
              <h2 className="text-[22px] font-bold tracking-[-0.02em]">{title}</h2>
              <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="cb-muted ml-auto grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"><X size={18} aria-hidden="true" /></button>
            </div>
            <div className="cb-scroll grid flex-1 content-start gap-[18px] overflow-y-auto p-[22px]">{children}</div>
            {footer && <div className="flex items-center justify-end gap-2 border-t border-[var(--cb-line)] px-[22px] py-3.5 max-sm:pb-[max(14px,env(safe-area-inset-bottom))]">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function OrderSheet({ order, onClose, onAdvance }) {
  const [held, setHeld] = useState(order);
  const [prevOrder, setPrevOrder] = useState(order);
  if (order !== prevOrder) {
    setPrevOrder(order);
    if (order) setHeld(order);
  }
  const o = order ?? held;
  const reach = o ? FLOW.indexOf(o.status) : 0;
  const next = o ? FLOW[reach + 1] : undefined;
  return (
    <Sheet
      open={!!order}
      onClose={onClose}
      title={o ? `Order ${o.id}` : "Order"}
      footer={o && (next ? (
        <button type="button" className="cb-btn cb-btn-ink" onClick={() => onAdvance(o.id)}>Mark as {STATUS_LABEL[next].toLowerCase()}</button>
      ) : (
        <button type="button" className="cb-btn cb-btn-ink" onClick={onClose}>Done</button>
      ))}
    >
      {o && (
        <>
          <div className="cb-faint flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
            <StatusDot s={o.status} /><span>Placed {relTime(o.placed)}</span>
            <span className="inline-flex items-center gap-1.5">{o.channel === "online" ? <Globe size={14} aria-hidden="true" /> : <Store size={14} aria-hidden="true" />}{o.channel === "online" ? "Online" : "In store"}</span>
          </div>
          {/* the stepper: its line grows to the current step */}
          <ol className="relative m-0 grid list-none grid-cols-5 p-0" aria-label={`Fulfilment: ${STATUS_LABEL[o.status]}`}>
            <span className="cb-well absolute left-[10%] right-[10%] top-[13px] h-[3px] rounded-full" aria-hidden="true">
              <motion.span className="block h-full origin-left rounded-full bg-[var(--cb-primary)]" initial={{ scaleX: 0 }} animate={{ scaleX: reach / 4 }} transition={{ duration: 0.8, ease: EXPO, delay: 0.25 }} />
            </span>
            {FLOW.map((s, i) => {
              const done = i <= reach;
              return (
                <li key={s} className="relative grid justify-items-center gap-1.5 text-center" aria-current={i === reach ? "step" : undefined}>
                  <motion.span
                    className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold ${done ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : "bg-[var(--cb-surface)] shadow-[inset_0_0_0_1.5px_var(--cb-line-2)] cb-faint"}`}
                    initial={false}
                    animate={{ scale: i === reach ? [0.7, 1.12, 1] : 1 }}
                    transition={{ duration: 0.6, ease: BACK, delay: 0.25 + i * 0.08 }}
                  >
                    {done ? <Check size={14} strokeWidth={2.6} aria-hidden="true" /> : i + 1}
                  </motion.span>
                  <span className={`text-[11px] ${i === reach ? "font-semibold" : "cb-faint"}`}>{STATUS_LABEL[s]}</span>
                </li>
              );
            })}
          </ol>
          <section className="grid gap-3 border-t border-[var(--cb-line)] pt-[18px]" aria-label="Items">
            <h3 className="text-[15px] font-semibold">Items</h3>
            <ul className="m-0 grid list-none gap-3 p-0">
              {o.lines.map((l) => (
                <li key={l.name} className="flex items-center gap-3">
                  <span className="cb-thumb h-10 w-10 rounded-xl text-[13px]" style={{ ["--h"]: String(l.hue) }} aria-hidden="true">{initialsOf(l.name)}</span>
                  <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{l.name}</b><small className="cb-faint text-xs">{l.qty} × {money2(l.price)}</small></span>
                  <b className="font-semibold">{money2(l.qty * l.price)}</b>
                </li>
              ))}
            </ul>
            <dl className="m-0 grid gap-1.5 text-[13.5px]">
              <div className="cb-muted flex justify-between"><dt>Subtotal</dt><dd className="m-0">{money2(subtotal(o))}</dd></div>
              <div className="cb-muted flex justify-between"><dt>Shipping</dt><dd className="m-0">{shippingOf(o) ? money2(shippingOf(o)) : "Free"}</dd></div>
              <div className="flex justify-between border-t border-dashed border-[var(--cb-line-2)] pt-2 text-[15px] font-semibold"><dt>Total</dt><dd className="m-0">{money2(orderTotal(o))}</dd></div>
            </dl>
          </section>
          <section className="grid grid-cols-2 gap-3" aria-label="Delivery and payment">
            <div className="cb-well rounded-[14px] p-3.5"><h3 className="cb-faint mb-1 text-xs font-semibold">{o.channel === "store" ? "Pickup" : "Ship to"}</h3><p className="text-[13px]">{o.customer}<br />{o.address}</p></div>
            <div className="cb-well rounded-[14px] p-3.5"><h3 className="cb-faint mb-1 text-xs font-semibold">Payment</h3><p className="text-[13px]">{o.payment}<br /><span className="cb-muted">{o.status === "pending" ? "Authorised, not captured" : "Captured"}</span></p></div>
          </section>
          <section className="grid gap-3 border-t border-[var(--cb-line)] pt-[18px]" aria-label="Activity">
            <h3 className="text-[15px] font-semibold">Activity</h3>
            <ol className="m-0 grid list-none gap-3 p-0">
              <AnimatePresence initial={false}>
                {[...o.history].reverse().map((h) => (
                  <motion.li key={h.status} layout className="flex gap-3" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
                    <span className="mt-1.5 h-2 w-2 flex-none rounded-full" style={{ background: STATUS_DOT[h.status] }} aria-hidden="true" />
                    <span className="grid"><b className="text-[13.5px] font-semibold">{h.status === "pending" ? "Order placed" : `Marked as ${STATUS_LABEL[h.status].toLowerCase()}`}</b><small className="cb-faint text-xs">{relTime(h.ago)} · {h.by}</small></span>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>
          </section>
        </>
      )}
    </Sheet>
  );
}

/* =========================================================================
   Settings: the template's own page. Profile with Appearance (theme and the
   four palettes, applied at once), Store, Notifications and Team. Profile,
   Store and Notifications edit a draft; a save bar rises with Save and
   Discard. Appearance and Team act straight away.
   ========================================================================= */
const SET_TABS = [
  { id: "profile", label: "Profile" },
  { id: "store", label: "Store" },
  { id: "notifications", label: "Notifications" },
  { id: "team", label: "Team" },
];
const NOTIFY = [
  { id: "orders", label: "New orders", desc: "A ping for every order, online or in the shops." },
  { id: "stock", label: "Low stock", desc: "When a product falls below its reorder point." },
  { id: "messages", label: "Customer messages", desc: "New chats, emails and Instagram messages." },
  { id: "weekly", label: "Weekly report", desc: "Sales, top products and visits, every Monday at 8 AM." },
  { id: "marketing", label: "Product news", desc: "New Corbel features and tips, about once a month." },
];
const ZONES = [
  ["America/Los_Angeles", "Pacific time, Los Angeles"], ["America/Denver", "Mountain time, Denver"],
  ["America/Chicago", "Central time, Chicago"], ["America/New_York", "Eastern time, New York"],
  ["Europe/London", "United Kingdom, London"], ["Europe/Berlin", "Central Europe, Berlin"],
];
const ROLES = ["Admin", "Store manager", "Marketing", "Fulfilment", "Support", "Viewer"];
/** The palettes on offer; each swatch shows its four tile colours. */
const PALETTE_OPTS = [
  { id: "mono", label: "Mono", sw: ["#121212", "#ffffff", "#e2e2de", "#a6a6a1"] },
  { id: "pastel", label: "Pastel", sw: ["#a9d2f1", "#a7e1ca", "#f1e08f", "#f6b4a3"] },
  { id: "ocean", label: "Ocean", sw: ["#173f5f", "#9fcbef", "#9fdce0", "#8fc6d6"] },
  { id: "sage", label: "Sage", sw: ["#234a3a", "#bfe0c4", "#ece2a8", "#e9c9a7"] },
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CALM = [0.22, 1, 0.36, 1];

function Switch({ on, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-7 w-12 flex-none items-center rounded-full p-[3px] transition-colors duration-300 ${on ? "bg-[var(--cb-pill)]" : "bg-[var(--cb-line-2)]"}`}
    >
      <motion.span
        aria-hidden="true"
        className={`block h-[22px] w-[22px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,.2)] ${on ? "bg-[var(--cb-on-pill)]" : "bg-white"}`}
        initial={false}
        animate={{ x: on ? 20 : 0 }}
        transition={{ duration: 0.4, ease: CALM }}
      />
    </button>
  );
}

function Field({ label, children, hint, err, wide = false }) {
  return (
    <label className={`grid min-w-0 gap-1.5 ${wide ? "sm:col-span-2" : ""}`}>
      <span className="cb-muted text-[12.5px] font-semibold">{label}</span>
      {children}
      {err ? <span className="text-[12px] font-semibold text-[var(--cb-down)]">{err}</span> : hint ? <span className="cb-faint text-[12px]">{hint}</span> : null}
    </label>
  );
}

function SetCard({ i, title, sub, children, action }) {
  return (
    <motion.section
      aria-label={title}
      className="cb-pane grid gap-[18px] p-4 sm:px-[22px] sm:py-5"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: CALM, delay: 0.05 + i * 0.07 }}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
          <p className="cb-faint mt-0.5 text-[13px]">{sub}</p>
        </div>
        {action}
      </header>
      {children}
    </motion.section>
  );
}

function Row({ title, desc, children, id }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <span className="grid min-w-0 flex-1 basis-[220px] gap-px">
        <b id={id} className="font-semibold">{title}</b>
        <small className="cb-faint text-[12.5px]">{desc}</small>
      </span>
      {children}
    </div>
  );
}

function PalettePicker({ value, onChange }) {
  const refs = useRef([]);
  const onKey = (i) => (e) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + PALETTE_OPTS.length) % PALETTE_OPTS.length;
    const opt = PALETTE_OPTS[n];
    if (!opt) return;
    onChange(opt.id);
    refs.current[n]?.focus();
  };
  return (
    <div role="radiogroup" aria-labelledby="cb-set-pal" className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4">
      {PALETTE_OPTS.map((p, i) => {
        const on = p.id === value;
        return (
          <button
            key={p.id}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(p.id)}
            onKeyDown={onKey(i)}
            className={`relative flex items-center gap-2.5 rounded-[14px] p-2 pr-3.5 text-[13px] font-semibold transition-[background-color,box-shadow] duration-300 ${on ? "bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1.5px_var(--cb-text)]" : "bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line-2)] hover:bg-[var(--cb-glass-3)]"}`}
          >
            <span aria-hidden="true" className="grid h-8 w-8 flex-none grid-cols-2 overflow-hidden rounded-[10px] shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]">
              {p.sw.map((c) => <i key={c} style={{ background: c }} />)}
            </span>
            {p.label}
            <AnimatePresence initial={false}>
              {on && (
                <motion.span
                  aria-hidden="true"
                  className="ml-auto grid h-[18px] w-[18px] place-items-center rounded-full bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7 }}
                  transition={{ duration: 0.35, ease: CALM }}
                >
                  <Check size={11} strokeWidth={3} />
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        );
      })}
    </div>
  );
}

const INPUT = "cb-input";

function SettingsView({ theme, palette, onTheme, onPalette, owner, store, onSave, toast, team }) {
  const [tab, setTab] = useState("profile");
  const seed = useCallback(() => ({
    name: owner, email: "mara@corbelsupply.co", store, currency: "USD", timezone: "America/New_York",
    notify: { orders: true, stock: true, messages: true, weekly: true, marketing: false },
    shops: {
      main: { street: "118 Main Street", city: "Beacon, NY 12508", hours: "Mon–Sat, 10 AM – 6 PM" },
      harbor: { street: "4 Harbor Walk", city: "Cold Spring, NY 10516", hours: "Wed–Sun, 11 AM – 7 PM" },
    },
  }), [owner, store]);
  const [saved, setSaved] = useState(seed);
  const [draft, setDraft] = useState(seed);
  const [errs, setErrs] = useState({});
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const setShop = (k, f, v) => setDraft((d) => ({ ...d, shops: { ...d.shops, [k]: { ...d.shops[k], [f]: v } } }));

  const save = () => {
    const e = {};
    if (!EMAIL_RE.test(draft.email.trim())) e.email = "Enter an email like name@shop.com";
    if (!draft.store.trim()) e.store = "Your store needs a name";
    setErrs(e);
    if (e.email || e.store) {
      const go = e.email ? "profile" : "store";
      setTab(go);
      toast("Check the highlighted field");
      window.setTimeout(() => document.getElementById(e.email ? "cb-set-email" : "cb-set-store")?.focus(), 80);
      return;
    }
    const next = { ...draft, name: draft.name.trim() || saved.name, email: draft.email.trim(), store: draft.store.trim() };
    setSaved(next);
    setDraft(next);
    onSave({ name: next.name, store: next.store });
    toast("Settings saved");
  };
  const discard = () => { setDraft(saved); setErrs({}); toast("Changes discarded"); };

  /* team: acts at once */
  const [mates, setMates] = useState(() => [
    { name: owner, email: "mara@corbelsupply.co", role: "Owner", hue: 206 },
    ...team.slice(1).map((m, i) => ({ name: m.name, email: `${m.name.split(" ")[0]?.toLowerCase() ?? "team"}@corbelsupply.co`, role: ROLES[[1, 2, 3, 4][i] ?? 5] ?? "Viewer", hue: m.hue })),
  ]);
  /* a new name or store from outside (the props) resets both copies */
  const [prevSync, setPrevSync] = useState({ owner, store });
  if (prevSync.owner !== owner || prevSync.store !== store) {
    setPrevSync({ owner, store });
    setSaved((s) => ({ ...s, name: owner, store }));
    setDraft((d) => ({ ...d, name: owner, store }));
    setMates((ms) => ms.map((m, i) => (i === 0 ? { ...m, name: owner } : m)));
  }
  const [invite, setInvite] = useState({ email: "", role: "Support" });
  const [invErr, setInvErr] = useState(null);
  const SEATS = 10;
  const sendInvite = (e) => {
    e.preventDefault();
    const v = invite.email.trim().toLowerCase();
    const msg = !EMAIL_RE.test(v) ? "Enter an email like name@shop.com" : mates.some((m) => m.email.toLowerCase() === v) ? "That person is already on the team" : mates.length >= SEATS ? `Your plan has ${SEATS} seats` : null;
    setInvErr(msg);
    if (msg) return;
    setMates((ms) => [...ms, { name: v, email: v, role: invite.role, hue: 40 + ms.length * 47, pending: true }]);
    setInvite({ email: "", role: "Support" });
    toast(`Invite sent to ${v}`);
  };
  const pending = mates.filter((m) => m.pending).length;

  return (
    <div className="grid gap-4 pb-2">
      <div className="cb-noscroll -mx-1 overflow-x-auto px-1 py-0.5">
        <Segmented items={SET_TABS} value={tab} onChange={setTab} label="Settings sections" tabs />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          role="tabpanel"
          aria-label={SET_TABS.find((t) => t.id === tab)?.label}
          className="grid gap-4"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6, transition: { duration: 0.18 } }}
          transition={{ duration: 0.45, ease: CALM }}
        >
          {tab === "profile" && (
            <>
              <SetCard i={0} title="Your profile" sub="How you appear to your team and on order notes.">
                <div className="flex items-center gap-3.5">
                  <Avatar m={{ initials: initialsOf(draft.name) || "MR", name: draft.name, hue: 206 }} size={56} />
                  <span className="grid min-w-0"><b className="truncate text-[16px] font-semibold">{draft.name || " "}</b><small className="cb-faint text-[12.5px]">Owner · {saved.store}</small></span>
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Full name"><input className={INPUT} value={draft.name} maxLength={60} autoComplete="name" onChange={(e) => set("name", e.target.value)} /></Field>
                  <Field label="Email" err={errs.email}>
                    <input id="cb-set-email" className={INPUT} type="email" value={draft.email} autoComplete="email" aria-invalid={!!errs.email}
                      onChange={(e) => { set("email", e.target.value); if (errs.email && EMAIL_RE.test(e.target.value.trim())) setErrs((x) => ({ ...x, email: undefined })); }} />
                  </Field>
                  <Field label="Role" hint="Only another owner can change this."><input className={`${INPUT} cb-muted`} value="Owner" readOnly aria-readonly="true" /></Field>
                </div>
              </SetCard>
              <SetCard i={1} title="Appearance" sub="Applies straight away, on this device.">
                <Row title="Theme" desc="Dark is easier on the eyes in the evening.">
                  <Segmented
                    items={[{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }]}
                    value={theme}
                    label="Theme"
                    onChange={(t) => onTheme(t, document.activeElement instanceof HTMLElement ? document.activeElement : null)}
                  />
                </Row>
                <div className="border-t border-[var(--cb-line)] pt-4">
                  <Row id="cb-set-pal" title="Colour" desc="Black and white by default. Status colours keep their meaning in every palette.">
                    <PalettePicker value={palette} onChange={onPalette} />
                  </Row>
                </div>
              </SetCard>
            </>
          )}

          {tab === "store" && (
            <>
              <SetCard i={0} title="Store details" sub="Shown on receipts, invoices and the top bar.">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Store name" err={errs.store} wide>
                    <input id="cb-set-store" className={INPUT} value={draft.store} maxLength={40} aria-invalid={!!errs.store}
                      onChange={(e) => { set("store", e.target.value); if (errs.store && e.target.value.trim()) setErrs((x) => ({ ...x, store: undefined })); }} />
                  </Field>
                  <Field label="Currency">
                    <select className={INPUT} value={draft.currency} onChange={(e) => set("currency", e.target.value)}>
                      <option value="USD">US dollar (USD)</option><option value="EUR">Euro (EUR)</option><option value="GBP">British pound (GBP)</option>
                    </select>
                  </Field>
                  <Field label="Time zone">
                    <select className={INPUT} value={draft.timezone} onChange={(e) => set("timezone", e.target.value)}>
                      {ZONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </Field>
                </div>
              </SetCard>
              <SetCard i={1} title="Shops" sub="Where customers collect orders and walk in.">
                <div className="grid gap-4 md:grid-cols-2">
                  {[["main", "Main St shop"], ["harbor", "Harbor shop"]].map(([k, name]) => (
                    <fieldset key={k} className="grid min-w-0 gap-3 rounded-[16px] bg-[var(--cb-glass-2)] p-3.5 shadow-[inset_0_0_0_1px_var(--cb-line)]">
                      <legend className="sr-only">{name}</legend>
                      <b className="flex items-center gap-2 text-[14px] font-semibold"><Store size={16} aria-hidden="true" className="cb-muted" />{name}</b>
                      <Field label="Street address"><input className={INPUT} value={draft.shops[k].street} onChange={(e) => setShop(k, "street", e.target.value)} /></Field>
                      <Field label="Town and ZIP"><input className={INPUT} value={draft.shops[k].city} onChange={(e) => setShop(k, "city", e.target.value)} /></Field>
                      <Field label="Opening hours"><input className={INPUT} value={draft.shops[k].hours} onChange={(e) => setShop(k, "hours", e.target.value)} /></Field>
                    </fieldset>
                  ))}
                </div>
              </SetCard>
            </>
          )}

          {tab === "notifications" && (
            <SetCard i={0} title="Email me about" sub="Sent to the email on your profile.">
              <ul className="m-0 grid list-none p-0">
                {NOTIFY.map((n) => (
                  <li key={n.id} className="border-b border-[var(--cb-line)] py-3.5 first:pt-0 last:border-b-0 last:pb-0">
                    <Row title={n.label} desc={n.desc}>
                      <Switch on={draft.notify[n.id]} label={n.label} onChange={(v) => set("notify", { ...draft.notify, [n.id]: v })} />
                    </Row>
                  </li>
                ))}
              </ul>
            </SetCard>
          )}

          {tab === "team" && (
            <SetCard i={0} title="Team" sub={`${mates.length} of ${SEATS} seats used · ${pending} pending`}>
              <div className="cb-well h-2 overflow-hidden rounded-full" role="img" aria-label={`${mates.length} of ${SEATS} seats used`}>
                <motion.span className="block h-full origin-left rounded-full bg-[var(--cb-primary)]" initial={{ scaleX: 0 }} animate={{ scaleX: mates.length / SEATS }} transition={{ duration: 0.8, ease: CALM }} />
              </div>
              <form onSubmit={sendInvite} noValidate className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,180px)_auto] sm:items-start">
                <Field label="Invite by email" err={invErr}>
                  <input className={INPUT} type="email" placeholder="name@corbelsupply.co" value={invite.email} aria-invalid={!!invErr} autoComplete="off" onChange={(e) => { setInvite((x) => ({ ...x, email: e.target.value })); if (invErr) setInvErr(null); }} />
                </Field>
                <Field label="Role">
                  <select className={INPUT} value={invite.role} onChange={(e) => setInvite((x) => ({ ...x, role: e.target.value }))}>
                    {ROLES.map((r) => <option key={r}>{r}</option>)}
                  </select>
                </Field>
                <button type="submit" className="cb-btn cb-btn-ink sm:mt-[25px]"><Plus size={16} aria-hidden="true" />Invite</button>
              </form>
              <ul className="m-0 grid list-none gap-0 p-0">
                <AnimatePresence initial={false}>
                  {mates.map((m, i) => {
                    const you = i === 0;
                    return (
                      <motion.li
                        key={m.email}
                        layout
                        className="flex flex-wrap items-center gap-3 border-b border-[var(--cb-line)] py-3 last:border-b-0"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, transition: { duration: 0.2 } }}
                        transition={{ duration: 0.45, ease: CALM }}
                      >
                        {m.pending
                          ? <span className="cb-well grid h-9 w-9 flex-none place-items-center rounded-full" aria-hidden="true"><Mail size={16} /></span>
                          : <Avatar m={{ initials: initialsOf(m.name) || "MR", name: m.name, hue: m.hue }} size={36} />}
                        <span className="grid min-w-0 flex-1 basis-[160px]">
                          <b className="truncate font-semibold">{m.pending ? m.email : m.name}{you ? <span className="cb-well ml-2 rounded-full px-2 py-0.5 text-[11px]">You</span> : null}</b>
                          <small className="cb-faint truncate text-[12.5px]">{m.pending ? "Invite pending" : m.email}</small>
                        </span>
                        {you ? (
                          <span className="cb-muted text-[13px] font-semibold">Owner</span>
                        ) : (
                          <span className="flex items-center gap-1.5">
                            <label>
                              <span className="sr-only">Role for {m.name}</span>
                              <select className={`${INPUT} h-9 w-[150px] text-[13px]`} value={m.role} onChange={(e) => { const r = e.target.value; setMates((ms) => ms.map((x) => (x.email === m.email ? { ...x, role: r } : x))); toast(`${m.pending ? m.email : m.name} is now ${r}`); }}>
                                {ROLES.map((r) => <option key={r}>{r}</option>)}
                              </select>
                            </label>
                            <button type="button" aria-label={m.pending ? `Cancel invite for ${m.email}` : `Remove ${m.name}`} onClick={() => { setMates((ms) => ms.filter((x) => x.email !== m.email)); toast(m.pending ? "Invite cancelled" : `${m.name} removed`); }} className="cb-muted grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]">
                              <X size={16} aria-hidden="true" />
                            </button>
                          </span>
                        )}
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </SetCard>
          )}
        </motion.div>
      </AnimatePresence>

      {/* the save bar: rises while the draft differs */}
      <AnimatePresence>
        {dirty && (
          <motion.div
            role="region"
            aria-label="Unsaved changes"
            className="cb-float sticky bottom-[96px] z-20 flex items-center gap-2 rounded-full p-1.5 pl-4 lg:bottom-3"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30, transition: { duration: 0.25 } }}
            transition={{ duration: 0.5, ease: CALM }}
          >
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">You have unsaved changes</span>
            <button type="button" className="cb-btn cb-btn-ghost cb-btn-sm" onClick={discard}>Discard</button>
            <button type="button" className="cb-btn cb-btn-ink cb-btn-sm" onClick={save}>Save</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* =========================================================================
   The nav: five top-level sections + Settings
   ========================================================================= */
const PAGES = {
  dashboard: { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
  orders: { id: "orders", label: "Orders", icon: ShoppingCart },
  products: { id: "products", label: "Products", icon: Package },
  complaints: { id: "complaints", label: "Complaints", icon: MessageSquareWarning },
  returns: { id: "returns", label: "Returns", icon: RotateCcw },
  chat: { id: "chat", label: "Chat", icon: MessageSquare },
  settings: { id: "settings", label: "Settings", icon: Settings },
};
const TITLES = Object.fromEntries(Object.values(PAGES).map((p) => [p.id, p.label]));

const TABS = ["dashboard", "orders", "products", "complaints", "returns"];
const tabOf = (v) => (TABS.includes(v) ? v : null);

/** The phone's More sheet: remaining top-level pages + Settings. */
const PHONE_MORE = [
  {
    id: "primary",
    label: "Pages",
    items: [{ id: "products" }, { id: "complaints" }, { id: "returns" }],
  },
  { id: "tools", label: "Tools", items: [{ id: "settings" }] },
];

/* =========================================================================
   Products, Complaints, Returns views
   ========================================================================= */
const PRODUCT_ROWS = Object.entries(PRODUCTS).map(([name, [price, hue]], i) => {
  const stock = [28, 14, 6, 19, 32, 0, 9, 24, 41, 7, 52, 11, 16][i] ?? 15;
  return { sku: `CB-${101 + i}`, name, price, hue, stock };
});

function ProductsView() {
  const [q, setQ] = useState("");
  const shown = PRODUCT_ROWS.filter(
    (p) => !q.trim() || `${p.name} ${p.sku}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="relative min-w-0 flex-[1_1_220px] sm:max-w-[320px]">
          <span className="sr-only">Search products</span>
          <Search size={16} className="cb-faint pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input className="cb-input rounded-full pl-9 max-md:text-base" placeholder="Product or SKU" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <Land i={0} className="cb-pane overflow-hidden" label="Products">
        <div className="cb-scroll overflow-x-auto">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">Product</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-sm:hidden">SKU</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 text-right font-semibold">Price</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-3.5 pr-5 text-right font-semibold max-sm:pr-4">Stock</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p, i) => (
                <motion.tr
                  key={p.sku}
                  className="cb-row border-b border-[var(--cb-line)] last:border-b-0"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 10) * 0.03 }}
                >
                  <td className="h-[52px] whitespace-nowrap py-1.5 pl-5 pr-3.5 max-sm:pl-4">
                    <span className="flex items-center gap-2.5">
                      <span className="cb-thumb h-8 w-8 rounded-lg text-[11px]" style={{ ["--h"]: String(p.hue) }} aria-hidden="true">{initialsOf(p.name)}</span>
                      <b className="font-semibold">{p.name}</b>
                    </span>
                  </td>
                  <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-sm:hidden">{p.sku}</td>
                  <td className="whitespace-nowrap px-3.5 py-1.5 text-right font-semibold">{money2(p.price)}</td>
                  <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 text-right max-sm:pr-4">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium">
                      <span className="h-2 w-2 rounded-full" style={{ background: p.stock === 0 ? "var(--cb-down)" : p.stock < 10 ? "var(--cb-warn)" : "var(--cb-up)" }} aria-hidden="true" />
                      {p.stock === 0 ? "Out of stock" : `${p.stock} in stock`}
                    </span>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          {!shown.length && (
            <div className="cb-muted grid place-items-center gap-1.5 px-4 py-14 text-center">
              <b className="font-semibold text-[var(--cb-text)]">No matching products</b>
              <span>Clear the search to view the full catalogue.</span>
            </div>
          )}
        </div>
      </Land>
    </div>
  );
}

const COMPLAINTS_LIST = [
  { id: "CMP-204", customer: "Sofia Bianchi", hue: 181, order: "#10482", summary: "Beeswax candle arrived slightly bent", status: "open", ago: 35 },
  { id: "CMP-203", customer: "Ravi Kapoor", hue: 60, order: "#10481", summary: "Requested glaze photo before dispatch", status: "open", ago: 130 },
  { id: "CMP-202", customer: "Elena Marsh", hue: 330, order: "#10475", summary: "Tracking link took extra hour to update", status: "resolved", ago: 840 },
  { id: "CMP-201", customer: "Marcus Hale", hue: 215, order: "#10476", summary: "Missing gift receipt in pickup bag", status: "resolved", ago: 1440 },
];

function ComplaintsView() {
  const [filter, setFilter] = useState("all");
  const shown = COMPLAINTS_LIST.filter((c) => filter === "all" || c.status === filter);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented
          tabs
          label="Complaint status"
          items={[{ id: "all", label: "All" }, { id: "open", label: "Open" }, { id: "resolved", label: "Resolved" }]}
          value={filter}
          onChange={setFilter}
          counts={{
            all: COMPLAINTS_LIST.length,
            open: COMPLAINTS_LIST.filter((c) => c.status === "open").length,
            resolved: COMPLAINTS_LIST.filter((c) => c.status === "resolved").length,
          }}
        />
      </div>
      <Land i={0} className="cb-pane overflow-hidden" label="Complaints">
        <div className="cb-scroll overflow-x-auto">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">Ticket</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold">Customer</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-md:hidden">Summary</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-sm:hidden">Reported</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-3.5 pr-5 font-semibold max-sm:pr-4">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c, i) => (
                <motion.tr
                  key={c.id}
                  className="cb-row border-b border-[var(--cb-line)] last:border-b-0"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: i * 0.04 }}
                >
                  <td className="h-[52px] whitespace-nowrap py-1.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">{c.id}</td>
                  <td className="whitespace-nowrap px-3.5 py-1.5">
                    <span className="flex items-center gap-2.5">
                      <Avatar m={{ initials: initialsOf(c.customer), name: c.customer, hue: c.hue }} size={28} />
                      <span><b className="block font-semibold">{c.customer}</b><small className="cb-faint block text-xs">{c.order}</small></span>
                    </span>
                  </td>
                  <td className="cb-muted px-3.5 py-1.5 max-md:hidden">{c.summary}</td>
                  <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-sm:hidden">{relTime(c.ago)}</td>
                  <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 max-sm:pr-4">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium">
                      <span className="h-2 w-2 rounded-full" style={{ background: c.status === "open" ? "var(--cb-warn)" : "var(--cb-up)" }} aria-hidden="true" />
                      {c.status === "open" ? "Open" : "Resolved"}
                    </span>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </Land>
    </div>
  );
}

const RETURNS_LIST = [
  { id: "RET-108", customer: "Hana Sato", hue: 350, order: "#10480", item: "Wool Throw, Moss", reason: "Colour exchange", status: "requested", ago: 95 },
  { id: "RET-107", customer: "Oliver Grant", hue: 45, order: "#10473", item: "Ceramic Planter, Sand", reason: "Size too small", status: "approved", ago: 620 },
  { id: "RET-106", customer: "Kofi Mensah", hue: 170, order: "#10472", item: "Copper Watering Can", reason: "Ordered duplicate", status: "refunded", ago: 1850 },
];

function ReturnsView() {
  const [filter, setFilter] = useState("all");
  const shown = RETURNS_LIST.filter((r) => filter === "all" || r.status === filter);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented
          tabs
          label="Return status"
          items={[{ id: "all", label: "All" }, { id: "requested", label: "Requested" }, { id: "approved", label: "Approved" }, { id: "refunded", label: "Refunded" }]}
          value={filter}
          onChange={setFilter}
          counts={{
            all: RETURNS_LIST.length,
            requested: RETURNS_LIST.filter((r) => r.status === "requested").length,
            approved: RETURNS_LIST.filter((r) => r.status === "approved").length,
            refunded: RETURNS_LIST.filter((r) => r.status === "refunded").length,
          }}
        />
      </div>
      <Land i={0} className="cb-pane overflow-hidden" label="Returns">
        <div className="cb-scroll overflow-x-auto">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">Return</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold">Customer</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-md:hidden">Item &amp; reason</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-sm:hidden">Requested</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-3.5 pr-5 font-semibold max-sm:pr-4">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <motion.tr
                  key={r.id}
                  className="cb-row border-b border-[var(--cb-line)] last:border-b-0"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: i * 0.04 }}
                >
                  <td className="h-[52px] whitespace-nowrap py-1.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">{r.id}</td>
                  <td className="whitespace-nowrap px-3.5 py-1.5">
                    <span className="flex items-center gap-2.5">
                      <Avatar m={{ initials: initialsOf(r.customer), name: r.customer, hue: r.hue }} size={28} />
                      <span><b className="block font-semibold">{r.customer}</b><small className="cb-faint block text-xs">{r.order}</small></span>
                    </span>
                  </td>
                  <td className="px-3.5 py-1.5 max-md:hidden"><b className="block font-semibold">{r.item}</b><small className="cb-faint block text-xs">{r.reason}</small></td>
                  <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-sm:hidden">{relTime(r.ago)}</td>
                  <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 max-sm:pr-4">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium">
                      <span className="h-2 w-2 rounded-full" style={{ background: r.status === "requested" ? "var(--cb-warn)" : r.status === "approved" ? "var(--cb-primary)" : "var(--cb-up)" }} aria-hidden="true" />
                      {r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                    </span>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      </Land>
    </div>
  );
}

/* =========================================================================
   Chat (AI Operations Copilot — mock mode)
   ========================================================================= */
const CHAT_PROMPTS = [
  "Summarize monthly performance",
  "Check open orders",
  "Any low-stock alerts?",
  "Review return rate & returns",
];

function copilotReply(prompt, account, displayStore, orders) {
  const q = prompt.toLowerCase();
  const isAdmin = account.id === "admin";
  const rev = (account.rev.cur[MONTH] ?? 0) * 1000;
  const openN = orders.filter(isOpen).length;
  const outStock = PRODUCT_ROWS.filter((p) => p.stock === 0).map((p) => p.name);
  const lowStock = PRODUCT_ROWS.filter((p) => p.stock > 0 && p.stock <= 10).map((p) => `${p.name} (${p.stock})`);
  const openReturns = RETURNS_LIST.filter((r) => r.status !== "refunded").length;
  const openComplaints = COMPLAINTS_LIST.filter((c) => c.status !== "resolved").length;

  if (q.includes("order") || q.includes("deliver") || q.includes("pending")) {
    return `${displayStore} currently has ${openN} open orders across pending, paid, and packed stages.${isAdmin ? ` Active sales total ${money(account.kpi.active)} (${pct(account.kpi.activeD, 1)} vs last month).` : ""} Open the Orders tab to advance fulfilment stages.`;
  }
  if (q.includes("stock") || q.includes("product") || q.includes("inventory")) {
    return `Inventory check for ${displayStore}: ${outStock.length} item out of stock (${outStock.join(", ") || "none"}) and ${lowStock.length} low-stock items (${lowStock.join(", ") || "none"}). Total units sold this month: ${num(account.kpi.units)}.`;
  }
  if (q.includes("return") || q.includes("complaint") || q.includes("refund")) {
    return `${displayStore}'s return rate is ${pct(account.kpi.ret, 1)} (${openReturns} active returns and ${openComplaints} open complaints in queue). Check the Returns and Complaints tabs to review or approve requests.`;
  }
  return isAdmin
    ? `${displayStore} (${account.label}) snapshot for October ${YEAR}: Revenue is ${money(rev)}, Active sales ${money(account.kpi.active)}, Units sold ${num(account.kpi.units)}, Return rate ${pct(account.kpi.ret, 1)}, and Sales score ${account.kpi.score}/100 (${account.kpi.note[0]}).`
    : `${displayStore} (${account.label}) snapshot for October ${YEAR}: Revenue is ${money(rev)}, Units sold ${num(account.kpi.units)}, and Return rate ${pct(account.kpi.ret, 1)}.`;
}

function ChatView({ account, storeName, ownerName, orders, onGo }) {
  const displayStore = account.storeName ?? storeName;
  const msgSeq = useRef(10);
  const [threads, setThreads] = useState({});
  const [draft, setDraft] = useState("");
  const scrollRef = useRef(null);

  const history = threads[account.id] ?? [
    {
      id: `init-${account.id}`,
      role: "assistant",
      text: `Operations Copilot ready for ${displayStore} (${account.label}). Ask about monthly revenue, open orders, low stock, complaints, or return rate—all using current mock workspace data.`,
    },
  ];

  const sendMessage = (raw) => {
    const text = raw.trim();
    if (!text) return;
    msgSeq.current += 1;
    const uid = `u-${msgSeq.current}`;
    msgSeq.current += 1;
    const aid = `a-${msgSeq.current}`;
    const reply = copilotReply(text, account, displayStore, orders);
    setThreads((prev) => {
      const base = prev[account.id] ?? history;
      return { ...prev, [account.id]: [...base, { id: uid, role: "user", text }, { id: aid, role: "assistant", text: reply }] };
    });
    setDraft("");
    window.setTimeout(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }, 20);
  };

  const onSubmit = (e) => {
    e.preventDefault();
    sendMessage(draft);
  };

  return (
    <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="cb-btn !h-8 cursor-default bg-[var(--cb-glass-3)] px-3 text-xs font-semibold shadow-[inset_0_0_0_1px_var(--cb-line-2)] [.cb[data-theme=dark]_&]:bg-white/15">
            {account.label} · {displayStore}
          </span>
          <span className="cb-faint text-xs">Mock copilot · signed in as {ownerName}</span>
        </div>
        <button type="button" onClick={() => onGo("dashboard")} className="cb-btn cb-btn-sm">
          Back to Dashboard
        </button>
      </div>

      <Land i={0} className="cb-pane flex min-h-[420px] flex-1 flex-col overflow-hidden lg:min-h-0" label="Operations Copilot chat">
        <div ref={scrollRef} className="cb-scroll flex-1 space-y-3 overflow-y-auto p-5 max-sm:p-4">
          {history.map((m) => {
            const isUser = m.role === "user";
            return (
              <div key={m.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[min(640px,88%)] px-4 py-3 text-[13.5px] leading-relaxed ${
                    isUser
                      ? "rounded-[18px] rounded-br-[6px] bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                      : "rounded-[18px] rounded-bl-[6px] bg-[var(--cb-surface)] text-[var(--cb-text)] shadow-[inset_0_0_0_1px_var(--cb-line)]"
                  }`}
                >
                  {!isUser && <p className="cb-faint mb-1 text-[11px] font-semibold uppercase tracking-[0.05em]">Operations Copilot</p>}
                  <p>{m.text}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-[var(--cb-line)] bg-[var(--cb-surface-2)] p-4 max-sm:p-3">
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {CHAT_PROMPTS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => sendMessage(chip)}
                className="cb-btn cb-btn-sm !h-7 !px-2.5 text-xs"
              >
                {chip}
              </button>
            ))}
          </div>
          <form onSubmit={onSubmit} className="flex items-center gap-2">
            <label htmlFor="cb-chat-input" className="sr-only">Message operations copilot</label>
            <input
              id="cb-chat-input"
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Ask about ${displayStore} orders, inventory, returns, or revenue...`}
              className="cb-input flex-1"
            />
            <button type="submit" className="cb-btn cb-btn-ink flex-none" aria-label="Send message">
              <ArrowUp size={16} aria-hidden="true" />
              Send
            </button>
          </form>
        </div>
      </Land>
    </div>
  );
}

/* ── The phone's More sheet ────────────────────────────────────────────── */
function MoreSheet({ view, onGo, onClose }) {
  const ref = useRef(null);
  const close = useCallback(() => { onClose(); document.getElementById("cb-more-btn")?.focus(); }, [onClose]);
  useEffect(() => {
    (ref.current?.querySelector("[aria-current=page]") ?? ref.current?.querySelector("[data-sheet-item]"))?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key !== "Tab" || !ref.current) return;
      const els = [...ref.current.querySelectorAll("button")];
      const first = els[0], last = els[els.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    const mq = window.matchMedia("(min-width: 1024px)");
    const wide = () => { if (mq.matches) onClose(); };
    document.addEventListener("keydown", onKey);
    mq.addEventListener("change", wide);
    return () => { document.removeEventListener("keydown", onKey); mq.removeEventListener("change", wide); };
  }, [close, onClose]);
  return (
    <>
      <motion.button
        type="button"
        tabIndex={-1}
        aria-label="Close more pages"
        onClick={close}
        className="fixed inset-0 z-[44] cursor-default bg-[rgba(10,16,20,.32)] backdrop-blur-[2px] lg:hidden"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      />
      <motion.div
        ref={ref}
        id="cb-more-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="More pages"
        className="cb-float cb-scroll fixed inset-x-3 bottom-[calc(max(12px,env(safe-area-inset-bottom))+68px)] z-[45] mx-auto max-h-[calc(100dvh-110px)] max-w-[380px] overflow-y-auto rounded-[24px] p-2 text-[var(--cb-text)] lg:hidden"
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.98, transition: { duration: 0.16 } }}
        transition={{ duration: 0.35, ease: BACK }}
        style={{ transformOrigin: "bottom center" }}
      >
        <div className="flex items-center justify-between px-2.5 pb-0.5 pt-1">
          <p className="text-[15px] font-bold">More</p>
          <button type="button" onClick={close} aria-label="Close" className="cb-muted grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {PHONE_MORE.map((g) => (
          <nav key={g.id} aria-labelledby={`cb-more-${g.id}`} className="mt-0.5">
            <p id={`cb-more-${g.id}`} className="cb-faint px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em]">{g.label}</p>
            <ul className="m-0 grid list-none gap-0.5 p-0">
              {g.items.map(({ id, sub }) => {
                const p = PAGES[id];
                const on = id === view;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      data-sheet-item=""
                      aria-current={on ? "page" : undefined}
                      onClick={() => { onGo(id); close(); }}
                      className={`flex h-11 w-full items-center gap-3 rounded-[14px] pr-3 text-left text-[14.5px] font-semibold transition-colors ${sub ? "pl-9" : "pl-3"} ${on ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : "hover:bg-[var(--cb-well)]"}`}
                    >
                      <p.icon size={sub ? 16 : 18} aria-hidden="true" className={on ? "" : "cb-muted"} />
                      {p.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        ))}
      </motion.div>
    </>
  );
}

/* =========================================================================
   The shell
   ========================================================================= */

export default function CorbelDashboard({
  storeName: storeProp = "Corbel Supply Co.",
  ownerName: ownerProp = "Mara Reyes",
  palette: paletteProp = "mono",
  theme: themeProp = "light",
  className = "",
}) {
  const reduce = useReducedMotion();
  const rootRef = useRef(null);
  const mainRef = useRef(null);
  const [theme, setTheme] = useState(themeProp);
  /* props set the starting look and names; Settings owns them afterwards */
  const [palette, setPalette] = useState(paletteProp);
  const [ownerName, setOwnerName] = useState(ownerProp);
  const [storeName, setStoreName] = useState(storeProp);
  const [prevProps, setPrevProps] = useState({ themeProp, paletteProp, ownerProp, storeProp });
  if (
    prevProps.themeProp !== themeProp ||
    prevProps.paletteProp !== paletteProp ||
    prevProps.ownerProp !== ownerProp ||
    prevProps.storeProp !== storeProp
  ) {
    setPrevProps({ themeProp, paletteProp, ownerProp, storeProp });
    if (prevProps.themeProp !== themeProp) setTheme(themeProp);
    if (prevProps.paletteProp !== paletteProp) setPalette(paletteProp);
    if (prevProps.ownerProp !== ownerProp) setOwnerName(ownerProp);
    if (prevProps.storeProp !== storeProp) setStoreName(storeProp);
  }
  const [view, setView] = useState("dashboard");
  const [accountId, setAccountId] = useState("admin");
  const [orders, setOrders] = useState(SEED_ORDERS);
  const [openOrder, setOpenOrder] = useState(null);
  const [bell, setBell] = useState(false);
  const [unread, setUnread] = useState(() => new Set(["n1", "n2", "n3"]));
  const [toasts, setToasts] = useState([]);
  const [moreSheet, setMoreSheet] = useState(false);
  const closeSheet = useCallback(() => setMoreSheet(false), []);

  const team = useMemo(() => [
    { initials: initialsOf(ownerName) || "MR", name: ownerName, hue: 206 },
    { initials: "JO", name: "Jonah Okafor", hue: 162 },
    { initials: "AP", name: "Ana Petrova", hue: 12 },
    { initials: "LT", name: "Leo Tanaka", hue: 181 },
    { initials: "PS", name: "Priya Shah", hue: 330 },
  ], [ownerName]);

  const toast = useCallback((text) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2800);
  }, []);

  const go = useCallback((v) => {
    setView(v);
    setBell(false);
    mainRef.current?.scrollTo({ top: 0 });
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023.98px)").matches) {
      const top = rootRef.current?.getBoundingClientRect().top ?? 0;
      if (top < 0) window.scrollBy({ top, behavior: reduce ? "auto" : "smooth" });
    }
  }, [reduce]);

  const setThemeTo = useCallback((next, btn) => {
    if (next === theme) return;
    const flip = () => { if (rootRef.current) rootRef.current.dataset.theme = next; setTheme(next); };
    const doc = document;
    if (!doc.startViewTransition || reduce || !btn) { flip(); return; }
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    doc.startViewTransition(flip).ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
        { duration: 620, easing: "cubic-bezier(.65,0,.35,1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => { /* the wipe is decoration */ });
  }, [theme, reduce]);
  const toggleTheme = useCallback((btn) => setThemeTo(theme === "dark" ? "light" : "dark", btn), [setThemeTo, theme]);

  const advance = (id) => {
    let label = "";
    setOrders((os) => os.map((o) => {
      if (o.id !== id) return o;
      const next = FLOW[FLOW.indexOf(o.status) + 1];
      if (!next) return o;
      label = STATUS_LABEL[next].toLowerCase();
      return { ...o, status: next, history: [...o.history, { status: next, ago: 0, by: ownerName }] };
    }));
    window.setTimeout(() => { if (label) toast(`Order ${id} marked as ${label}`); }, 0);
  };

  /* close the bell on Esc or an outside click */
  useEffect(() => {
    if (!bell) return;
    const onKey = (e) => { if (e.key === "Escape") setBell(false); };
    const onDown = (e) => { if (!e.target.closest("[data-cb-bell]")) setBell(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onDown); };
  }, [bell]);

  const activeAccount = accountOf(accountId);
  const displayStoreName = activeAccount.storeName ?? storeName;
  const displaySubtitle = activeAccount.subtitle;
  const displayOwnerName = activeAccount.ownerName ?? ownerName;
  const openOrders = orders.filter(isOpen).length;
  const me = activeAccount.id === "admin"
    ? team[0]
    : { initials: initialsOf(displayOwnerName) || "SB", name: displayOwnerName, hue: 162 };
  const unreadN = unread.size;

  /* the top tabs: all five primary pages */
  const curTab = tabOf(view);
  const tabItems = TABS.map((id) => ({
    id,
    label: PAGES[id].label,
    count: id === "orders" ? openOrders : undefined,
  }));
  const fillView = view === "dashboard" || view === "chat";

  /* sidebar order: Dashboard, Chat, Settings | Notifications, Theme */
  const inSheet = view === "products" || view === "complaints" || view === "returns" || view === "settings";
  const dockBtns = [
    { id: "dashboard", label: "Dashboard", icon: LayoutGrid, current: view === "dashboard" || view === "products" || view === "complaints" || view === "returns" },
    { id: "chat", label: "Chat", icon: MessageSquare, current: view === "chat" },
    { id: "orders", label: "Orders", icon: ShoppingCart, count: openOrders, current: view === "orders", className: "lg:hidden" },
    { id: "settings", label: "Settings", icon: Settings, current: view === "settings", className: "max-lg:hidden" },
    { id: "more", label: "More pages", icon: MoreHorizontal, expanded: moreSheet, className: "lg:hidden" },
    { id: "bell", label: "Notifications", icon: Bell, expanded: bell, bell: true },
    { id: "theme", label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme", icon: theme === "dark" ? Sun : Moon },
  ];
  const handleDockClick = (id, el) => {
    if (id === "dashboard" || id === "chat" || id === "orders" || id === "settings") go(id);
    else if (id === "more") { setBell(false); setMoreSheet((o) => !o); }
    else if (id === "bell") setBell((b) => !b);
    else if (id === "theme") toggleTheme(el);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={rootRef}
        data-theme={theme}
        data-palette={palette}
        className={`cb relative isolate w-full min-w-0 overflow-x-clip lg:h-[100dvh] lg:overflow-hidden ${className}`}
      >
        <style>{STYLE}</style>
        <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden lg:absolute" aria-hidden="true"><i /><i /><i /></div>

        <div className="relative flex w-full flex-col lg:h-full">
          {/* the dock: a dark pill at the left edge (lg+), a bar at the bottom below */}
          <div className="fixed inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 flex justify-center lg:absolute lg:inset-x-auto lg:bottom-0 lg:left-5 lg:top-0 lg:items-center">
            <motion.nav
              aria-label="Workspace and tools"
              data-cb-bell=""
              className="relative flex gap-1 rounded-full bg-[var(--cb-dock)] p-1.5 text-[var(--cb-on-dock)] shadow-[0_20px_40px_-18px_rgba(10,20,30,.5)] lg:flex-col lg:p-2 [.cb[data-theme=dark]_&]:shadow-[inset_0_0_0_1px_var(--cb-line),0_20px_40px_-18px_rgba(0,0,0,.6)] [.cb[data-theme=dark]_&]:backdrop-blur-[18px]"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7, ease: EXPO, delay: 0.1 }}
            >
              {dockBtns.map((b) => (
                <div key={b.id} className="contents">
                  {b.id === "bell" && <span className="mx-1 my-2.5 w-px bg-white/15 lg:mx-2.5 lg:my-1 lg:h-px lg:w-auto" aria-hidden="true" />}
                  <button
                    type="button"
                    id={b.id === "more" ? "cb-more-btn" : undefined}
                    onClick={(e) => handleDockClick(b.id, e.currentTarget)}
                    aria-label={b.count ? `${b.label}, ${b.count} open` : b.id === "more" && inSheet ? `${b.label}, showing ${PAGES[view].label}` : b.label}
                    aria-current={b.current ? "page" : undefined}
                    aria-expanded={b.bell || b.id === "more" ? b.expanded : undefined}
                    aria-haspopup={b.bell || b.id === "more" ? "dialog" : undefined}
                    aria-controls={b.id === "more" && b.expanded ? "cb-more-sheet" : undefined}
                    data-on={b.id === "more" && inSheet ? "true" : undefined}
                    className={`cb-dock-btn ${b.className ?? ""}`}
                  >
                    <motion.span key={b.id === "theme" ? theme : b.id} className="inline-flex" initial={b.id === "theme" ? { opacity: 0, scale: 0.8 } : false} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45, ease: BACK }}>
                      <b.icon size={18} aria-hidden="true" />
                    </motion.span>
                    {b.count ? <span className="absolute right-px top-0.5 h-[18px] min-w-[18px] rounded-full bg-[var(--cb-coral)] px-[5px] text-center text-[11px] font-bold leading-[18px] text-[#14202a]">{b.count}</span> : null}
                    {b.bell && unreadN > 0 && <span className="absolute right-[11px] top-[10px] h-2 w-2 rounded-full bg-[var(--cb-down)] shadow-[0_0_0_2px_var(--cb-dock)]" aria-hidden="true" />}
                    <span className="cb-tipr">{b.id === "theme" ? "Theme" : b.label}</span>
                  </button>
                </div>
              ))}

              {/* notifications */}
              <AnimatePresence>
                {bell && (
                  <div className="absolute bottom-[calc(100%+10px)] left-1/2 w-[min(360px,calc(100vw-24px))] -translate-x-1/2 lg:bottom-auto lg:left-[calc(100%+14px)] lg:top-1/2 lg:translate-x-0 lg:-translate-y-1/2">
                    <motion.div
                      role="dialog"
                      aria-label="Notifications"
                      className="cb-float overflow-hidden rounded-[22px] text-[var(--cb-text)]"
                      initial={{ opacity: 0, scale: 0.95, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97, y: 4, transition: { duration: 0.15 } }}
                      transition={{ duration: 0.35, ease: BACK }}
                    >
                      <div className="flex items-center justify-between border-b border-[var(--cb-line)] px-4 py-3.5">
                        <b className="text-sm font-bold">Notifications</b>
                        <button type="button" className="text-[12.5px] font-semibold text-[var(--cb-primary-ink)] hover:underline" onClick={() => setUnread(new Set())}>Mark all read</button>
                      </div>
                      <ul className="m-0 list-none p-0">
                        {NOTICES.map((n, i) => {
                          const on = unread.has(n.id);
                          return (
                            <motion.li key={n.id} className={`flex gap-[11px] border-b border-[var(--cb-line)] px-4 py-3 transition-colors last:border-b-0 ${on ? "bg-[color-mix(in_srgb,var(--cb-primary-soft)_55%,transparent)]" : ""}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.04, duration: 0.4 }}>
                              <span className="cb-well grid h-8 w-8 flex-none place-items-center rounded-full text-[var(--cb-primary)]"><n.icon size={16} aria-hidden="true" /></span>
                              <span className="min-w-0"><p className="text-[13.5px]">{n.text}</p><small className="cb-faint text-xs">{relTime(n.ago)}{on ? " · new" : ""}</small></span>
                            </motion.li>
                          );
                        })}
                      </ul>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>
            </motion.nav>
          </div>

          {/* top bar */}
          <motion.header
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3.5 px-4 pb-3 pt-4 sm:px-6 lg:grid-cols-[auto_1fr_auto] lg:gap-5 lg:pb-5 lg:pl-[104px] lg:pr-7 lg:pt-[22px]"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EXPO }}
          >
            <button type="button" onClick={() => go("dashboard")} className="inline-flex min-w-0 items-center gap-2.5 rounded-[14px] text-left" aria-label={`${displayStoreName}: dashboard`}>
              <Logo className="h-6 w-6 flex-none" />
              <span className="grid min-w-0 leading-[1.2]">
                <b className="truncate text-[17px] font-bold tracking-[-0.02em] max-md:text-[15px]">{displayStoreName}</b>
                <small className="cb-muted whitespace-nowrap text-xs max-xl:hidden">{displaySubtitle}</small>
              </span>
            </button>
            <div className="relative hidden min-w-0 justify-self-center lg:block">
              <PillTabs
                variant="ink"
                label="Primary"
                value={curTab}
                onSelect={go}
                items={tabItems}
              />
            </div>
            <div className="flex items-center gap-2.5 justify-self-end">
              <div className="flex px-1 max-xl:hidden" aria-label="Team online: 4 people" role="img">
                {team.slice(0, 3).map((m, i) => <span key={m.initials} className="relative -ml-1.5 first:ml-0" style={{ zIndex: 4 - i }}><Avatar m={m} size={28} ring /></span>)}
                <span className="relative -ml-1.5 grid h-7 w-7 place-items-center rounded-full bg-[var(--cb-glass-3)] text-[11px] font-bold shadow-[0_0_0_2px_var(--cb-bg)] cb-muted">+2</span>
              </div>
              {me && <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--cb-glass-2)] p-0.5 shadow-[inset_0_0_0_1px_var(--cb-rim)]" title={me.name}><Avatar m={me} size={38} /><span className="sr-only">Signed in as {me.name}</span></span>}
            </div>
          </motion.header>

          <main ref={mainRef} className={`cb-scroll min-w-0 flex-1 px-4 pb-[120px] sm:px-6 lg:overflow-y-auto lg:pb-7 lg:pl-[104px] lg:pr-7 ${fillView ? "lg:flex lg:flex-col" : ""}`}>
            {/* page head: the title */}
            <div className="mb-5 flex min-h-12 flex-wrap items-center gap-x-[clamp(20px,2.4vw,36px)] gap-y-3 max-md:mb-4">
              <RiseTitle key={view} text={TITLES[view]} />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={view} className={fillView ? "flex flex-col lg:min-h-0 lg:flex-1" : undefined} exit={{ opacity: 0, y: -8, transition: { duration: 0.2 } }}>
                {view === "dashboard" && (
                  <DashboardView
                    storeName={storeName}
                    accountId={accountId}
                    onAccountChange={(nextId) => {
                      setAccountId(nextId);
                      toast(`Switched to ${accountOf(nextId).label}`);
                    }}
                    onGo={go}
                    toast={toast}
                  />
                )}
                {view === "chat" && (
                  <ChatView
                    account={activeAccount}
                    storeName={storeName}
                    ownerName={displayOwnerName}
                    orders={orders}
                    onGo={go}
                  />
                )}
                {view === "orders" && <OrdersView orders={orders} onOpen={setOpenOrder} />}
                {view === "products" && <ProductsView />}
                {view === "complaints" && <ComplaintsView />}
                {view === "returns" && <ReturnsView />}
                {view === "settings" && (
                  <SettingsView
                    theme={theme}
                    palette={palette}
                    onTheme={setThemeTo}
                    onPalette={setPalette}
                    owner={ownerName}
                    store={storeName}
                    onSave={({ name, store }) => { setOwnerName(name); setStoreName(store); }}
                    toast={toast}
                    team={team}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        <AnimatePresence>
          {moreSheet && <MoreSheet view={view} onGo={go} onClose={closeSheet} />}
        </AnimatePresence>

        <OrderSheet order={orders.find((o) => o.id === openOrder) ?? null} onClose={() => setOpenOrder(null)} onAdvance={advance} />

        {/* toasts */}
        <div className="pointer-events-none fixed inset-x-3 bottom-[92px] z-[90] grid justify-items-center gap-2 lg:bottom-[18px]" role="status" aria-live="polite">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                layout
                className="pointer-events-auto flex max-w-[min(400px,calc(100vw-36px))] items-center gap-2.5 rounded-full bg-[var(--cb-pill)] py-2.5 pl-2.5 pr-4 text-[13.5px] font-semibold text-[var(--cb-on-pill)] shadow-[var(--cb-shadow-pop)]"
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.2 } }}
                transition={{ duration: 0.45, ease: BACK }}
              >
                <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full bg-[var(--cb-mint)] text-[#14202a] shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]"><Check size={14} strokeWidth={2.4} aria-hidden="true" /></span>
                {t.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
}
