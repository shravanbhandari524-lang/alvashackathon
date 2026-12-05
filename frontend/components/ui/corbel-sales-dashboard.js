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
  ArrowDown,
  ArrowUp,
  AtSign,
  Bell,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Download,
  Info,
  LayoutGrid,
  LogOut,
  MessageSquare,
  MessageSquareWarning,
  Mic,
  MicOff,
  Moon,
  MoreHorizontal,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShoppingCart,
  Sun,
  Trash2,
  TriangleAlert,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { BorderBeam } from "@/components/ui/border-beam";
import PoliciesSection from "@/components/admin/PoliciesSection";
import MarkdownContent from "@/components/chat/MarkdownContent";
import { useAuth } from "@/lib/role-context";
import {
  installAudioUnlock,
  isNotificationSoundMuted,
  playNotificationChime,
  setNotificationSoundMuted,
} from "@/lib/sound";
import { SPEECH_LANGUAGES, useSpeechToText } from "@/lib/useSpeechToText";
import {
  createAdminProduct,
  decideApproval,
  deleteAdminComplaint,
  deleteAdminOrder,
  deleteAdminProduct,
  deleteAdminReturn,
  downloadAndSaveInvoice,
  getAdminAlerts,
  getCorbelAnalytics,
  getAdminApprovals,
  getAdminAudit,
  getAdminComplaints,
  getAdminCustomers,
  getAdminOrders,
  getAdminProducts,
  getAdminReturns,
  getChatSessionHistory,
  getChatSessions,
  getNotifications,
  getOrders,
  getProducts,
  markAllNotificationsRead,
  markNotificationRead,
  replyToComplaint,
  restockProduct,
  sendChatMessage,
  simulateAdminOrderPayment,
  subscribeAdminEvents,
  toErrorInfo,
  updateAdminOrderStatus,
  updateAdminProduct,
} from "@/lib/api";

/* =========================================================================
   Corbel Operations Dashboard — connected via frontend/lib/api.js
   ========================================================================= */

/* ── motion vocabulary: things arrive fast and settle long ─────────────── */
const EXPO = [0.16, 1, 0.3, 1];
const IN_OUT = [0.65, 0, 0.35, 1];
/* calm: no overshoot anywhere */
const BACK = [0.22, 1, 0.36, 1];

/* ── formatters (INR ₹) ─────────────────────────────────────────────────── */
const money = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? "N/A" : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`);
const money2 = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? "N/A" : `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const moneyK = (n) => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "N/A";
  const v = Number(n);
  if (Math.abs(v) < 1000) return `₹${Math.round(v).toLocaleString("en-IN")}`;
  return `₹${(v / 1000).toFixed(1)}k`;
};
const num = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? "N/A" : Math.round(Number(n)).toLocaleString("en-IN"));
const pct = (n, d = 0) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? "N/A" : `${(Number(n) * 100).toFixed(d)}%`);
const initialsOf = (name) =>
  String(name || "U").replace(/&/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "U";
const hueFromStr = (str) => {
  let h = 0;
  for (const ch of String(str || "")) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h || 200;
};
function relTimeIso(iso) {
  if (!iso) return "—";
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "—";
  const min = Math.max(0, (Date.now() - ts) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${Math.round(min)} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  const d = Math.round(min / 1440);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function computeChartMax(series = []) {
  const top = Math.max(1000, ...series.map((v) => Number(v || 0))) * 1.12;
  const pow = Math.pow(10, Math.floor(Math.log10(top)));
  const niceSteps = [1, 2, 2.5, 4, 5, 8, 10];
  for (const m of niceSteps) {
    const candidate = m * pow;
    if (candidate >= top) return Math.ceil(candidate / 4) * 4;
  }
  return Math.ceil(top / 4) * 4;
}
const fillY = (v, max) => (1 - Math.min(1, max > 0 ? v / max : 0)) * 100;

/* ── order status helpers matching backend schema ──────────────────────── */
const FULFILMENT_NEXT = {
  paid: "processing",
  processing: "dispatched",
  dispatched: "delivered",
  packed: "dispatched",
  shipped: "delivered",
};
const ORDER_STATUS_LABEL = {
  pending_payment: "Pending",
  paid: "Paid",
  processing: "Processing",
  dispatched: "Dispatched",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  expired: "Expired",
  recorded: "Recorded",
};
const ORDER_STATUS_DOT = {
  pending_payment: "var(--cb-warn)",
  paid: "var(--cb-primary)",
  processing: "var(--cb-sea)",
  dispatched: "var(--cb-primary)",
  packed: "var(--cb-sea)",
  shipped: "var(--cb-primary)",
  delivered: "var(--cb-up)",
  cancelled: "var(--cb-down)",
  expired: "var(--cb-faint)",
  recorded: "var(--cb-muted)",
};
const isOrderOpen = (o) => {
  const s = String(o?.status || "");
  return (
    s === "pending_payment" ||
    s === "paid" ||
    s === "processing" ||
    s === "dispatched" ||
    s === "packed" ||
    s === "shipped"
  );
};
const orderItemsCount = (o) => (Array.isArray(o?.items) ? o.items.reduce((s, it) => s + Number(it?.quantity ?? 0), 0) : 0);
const shortOrderId = (id) => (id ? `#${String(id).slice(0, 8)}` : "—");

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
  --color-on-surface:var(--cb-text);--color-on-surface-variant:var(--cb-muted);--color-surface-container-lowest:var(--cb-surface);--color-surface-container-low:var(--cb-surface-2);--color-surface-container:var(--cb-well);--color-outline-variant:var(--cb-line-2);--color-primary:var(--cb-primary);--color-primary-container:var(--cb-primary);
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
  if (v === null || v === undefined || !Number.isFinite(Number(v))) {
    return <span className="cb-delta">N/A</span>;
  }
  const numV = Number(v);
  const down = numV < 0;
  const txt = points ? `${Math.abs(numV * 100).toFixed(1)} pt` : `${Math.abs(numV * 100).toFixed(1)}%`;
  return (
    <span className={`cb-delta ${down ? "is-down" : ""}`}>
      <ArrowUp size={12} strokeWidth={2.4} aria-hidden="true" />
      <span className="sr-only">{down ? "down " : "up "}</span>
      {txt}
    </span>
  );
}

function LoadingPane({ label = "Loading data..." }) {
  return (
    <div className="cb-pane grid min-h-[200px] place-items-center p-8 text-center" role="status" aria-live="polite">
      <div className="grid justify-items-center gap-2.5">
        <RefreshCw size={20} className="cb-muted animate-spin" aria-hidden="true" />
        <p className="cb-muted text-[13px] font-semibold">{label}</p>
      </div>
    </div>
  );
}

function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  const info = toErrorInfo(error);
  return (
    <div className="cb-pane flex flex-wrap items-center justify-between gap-3 border border-[var(--cb-down)] px-4 py-3 text-[13px]" role="alert">
      <span className="flex items-center gap-2 font-medium text-[var(--cb-down)]">
        <TriangleAlert size={16} aria-hidden="true" />
        <span>{info.message}</span>
      </span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="cb-btn cb-btn-sm">
          <RefreshCw size={14} aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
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
  const itemsSig = items.map((it) => `${it.id}:${it.count ?? ""}:${it.label}`).join("|");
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
    if (!animated || reduce || !p) {
      l.stop();
      r.stop();
      l.set(L0);
      r.set(R0);
      animate(op, 1, { duration: p || !animated ? 0 : 0.25 });
      return;
    }
    animate(op, 1, { duration: 0.2 });
    const right = L0 > p[0];
    animate(l, L0, { duration: right ? 0.55 : 0.36, ease: right ? IN_OUT : [0.22, 1, 0.36, 1] });
    animate(r, R0, { duration: right ? 0.36 : 0.55, ease: right ? [0.22, 1, 0.36, 1] : IN_OUT });
  }, [value, reduce, l, r, t, b, op]);
  useLayoutEffect(() => { place(true); }, [place]);
  useLayoutEffect(() => { place(false); }, [itemsSig, place]);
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
  const hasValue = value !== null && value !== undefined && Number.isFinite(Number(value));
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
            {hasValue ? <Count value={Number(value)} format={format} duration={1.1} delay={0.3} /> : "N/A"}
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

function MiniBars({ values = [0, 0, 0], delay }) {
  const max = Math.max(1, ...values.map((v) => Number(v || 0)));
  return (
    <span className="flex h-[42px] items-stretch gap-[5px]">
      {values.map((v, i) => (
        <span key={i} className="cb-well relative w-[13px] overflow-hidden rounded-[5px]">
          <motion.span
            className="absolute inset-0 rounded-[5px]"
            style={{ background: i === values.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${fillY(Number(v || 0) * 0.92, max)}%` }}
            transition={{ duration: 1, ease: EXPO, delay: delay + i * 0.08 }}
          />
        </span>
      ))}
    </span>
  );
}

function Spark({ points = [], delay }) {
  const id = useId().replace(/:/g, "");
  const pts = points.length >= 2 ? points.map((v) => Number(v || 0)) : [0, 0, 0, 0, 0, 0, 0, 0];
  const minVal = Math.min(...pts);
  const maxVal = Math.max(...pts);
  const span = maxVal - minVal;
  const xy = pts.map((v, i) => [
    4 + i * (76 / (pts.length - 1)),
    span > 0 ? 34 - ((v - minVal) / span) * 28 : 26,
  ]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const end = xy[xy.length - 1] ?? [80, 26];
  return (
    <svg viewBox="0 0 84 40" className="h-10 w-[84px] overflow-visible">
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0.28 }} />
          <stop offset="1" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <motion.path d={`${line} L80 40 L4 40 Z`} fill={`url(#${id}g)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: delay + 0.4 }} />
      <motion.path d={line} fill="none" stroke="var(--cb-c1)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: IN_OUT, delay }} />
      <motion.circle cx={end[0]} cy={end[1]} r={3.2} fill="var(--cb-surface)" stroke="var(--cb-c1)" strokeWidth={2.2} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.5, ease: BACK, delay: delay + 0.9 }} />
    </svg>
  );
}

function MiniRing({ share = null, delay }) {
  const valid = share !== null && share !== undefined && Number.isFinite(Number(share));
  const clamped = valid ? Math.max(0, Math.min(1, Number(share))) : 0;
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-well)" />
        {valid && <motion.circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-c3)" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: clamped }} transition={{ duration: 1.2, ease: IN_OUT, delay }} />}
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[11px] font-semibold">
        {valid ? <Count value={clamped * 100} format={(n) => `${Math.round(n)}%`} duration={1.2} delay={delay} /> : "—"}
      </b>
    </span>
  );
}

function Equaliser({ values = [], delay }) {
  const pts = values.length > 0 ? values : [0, 0, 0, 0, 0, 0, 0, 0];
  const max = Math.max(0.05, ...pts.map((v) => Number(v || 0)));
  return (
    <span className="flex h-[42px] items-stretch gap-[3px]">
      {pts.map((v, i) => (
        <span key={i} className="cb-well relative w-[5px] overflow-hidden rounded-[3px]">
          <motion.span
            className="absolute inset-0 rounded-[3px]"
            style={{ background: i === pts.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${fillY(Number(v || 0), max)}%` }}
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

/** Renders numeric score when defined; shows N/A cleanly when no formula is configured. */
function Gauge({ score, scoreD }) {
  const id = useId().replace(/:/g, "");
  const reduce = useReducedMotion();
  const hasScore = score !== null && score !== undefined && Number.isFinite(Number(score));
  const target = hasScore ? Number(score) : 0;
  const v = useMotionValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (!hasScore) { v.set(0); return; }
    if (reduce) { v.set(target); return; }
    const c = animate(v, target, { duration: 1.5, delay: first.current ? 0.35 : 0, ease: IN_OUT });
    first.current = false;
    return () => c.stop();
  }, [hasScore, target, reduce, v]);
  const len = useTransform(v, (x) => x / 100);
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(v, (x) => String(Math.round(x)));
  const [lit, setLit] = useState(-1);
  useMotionValueEvent(v, "change", (x) => {
    if (!hasScore) { setLit(-1); return; }
    const n = x > 0.5 ? Math.round((x / 100) * (TICKS - 1)) : -1;
    setLit((p) => (p === n ? p : n));
  });
  return (
    <div className="relative mx-auto my-auto w-full max-w-[260px] px-2 @[700px]:max-w-[270px] @[1100px]:max-w-[330px] @[1100px]:px-3">
      <svg viewBox="4 8 232 130" className="block h-auto w-full overflow-visible" role="img" aria-label={hasScore ? `Sales score ${target} of 100` : "Sales performance score unavailable"}>
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: "var(--cb-c2)" }} />
            <stop offset=".55" style={{ stopColor: "var(--cb-c1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cb-c4)" }} />
          </linearGradient>
        </defs>
        <g>
          {TICK_LINES.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke="var(--cb-primary)" strokeWidth={2} strokeLinecap="round" style={{ opacity: hasScore && i <= lit ? 0.85 : 0.14, transition: "opacity .25s" }} />
          ))}
        </g>
        <path d={GAUGE_ARC} fill="none" stroke="var(--cb-well)" strokeWidth={16} strokeLinecap="round" />
        {hasScore && <motion.path d={GAUGE_ARC} fill="none" stroke={`url(#${id}g)`} strokeWidth={16} strokeLinecap="round" style={{ pathLength: len }} />}
        {hasScore && <motion.circle r={10} cx={kx} cy={ky} fill="var(--cb-surface)" stroke="var(--cb-primary)" strokeWidth={3} />}
        {hasScore && <motion.circle r={4} cx={kx} cy={ky} fill="var(--cb-primary)" />}
      </svg>
      <div className="absolute inset-x-0 bottom-1 grid justify-items-center gap-0.5">
        <p className="flex items-center gap-1.5">
          {hasScore ? (
            <>
              <motion.b className="text-[32px] font-semibold leading-none tracking-[-0.035em] @[1100px]:text-[36px]">{txt}</motion.b>
              {scoreD !== null && scoreD !== undefined && (
                <span className={`cb-delta ${scoreD < 0 ? "is-down" : ""}`}>
                  <ArrowUp size={12} strokeWidth={2.4} aria-hidden="true" />
                  {scoreD >= 0 ? "+" : "−"}{Math.abs(scoreD)}
                </span>
              )}
            </>
          ) : (
            <b className="text-[32px] font-semibold leading-none tracking-[-0.035em] @[1100px]:text-[36px]">N/A</b>
          )}
        </p>
        <small className="cb-faint text-xs">{hasScore ? "of 100 points" : "No order activity"}</small>
      </div>
    </div>
  );
}

function RevenueChart({ chart }) {
  const curMonth = chart?.currentMonthIndex ?? 11;
  const yr = chart?.year ?? 2026;
  const data = useMemo(() => (Array.isArray(chart?.monthlyRevenue) && chart.monthlyRevenue.length === 12 ? chart.monthlyRevenue : Array(12).fill(0)), [chart]);
  const ordersArr = useMemo(() => (Array.isArray(chart?.monthlyOrders) && chart.monthlyOrders.length === 12 ? chart.monthlyOrders : Array(12).fill(0)), [chart]);
  const yoyArr = useMemo(() => (Array.isArray(chart?.monthlyYoy) && chart.monthlyYoy.length === 12 ? chart.monthlyYoy : Array(12).fill(null)), [chart]);
  const [pinned, setPinned] = useState(curMonth);
  const [shown, setShown] = useState(curMonth);
  const [capKey, setCapKey] = useState(0);
  const [entered, setEntered] = useState(false);
  const [plotRef, plot] = useSize();
  const colsRef = useRef(null);
  const btns = useRef([]);
  const reduce = useReducedMotion();
  useEffect(() => { const t = window.setTimeout(() => setEntered(true), reduce ? 0 : 1200); return () => window.clearTimeout(t); }, [reduce]);

  const max = computeChartMax(data);
  const avg = Number(chart?.averageMonthlyRevenue ?? 0);
  const total = Number(chart?.yearTotalRevenue ?? 0);
  const isFuture = (i) => i > curMonth;
  const v = Number(data[shown] ?? 0);
  const orderCount = Number(ordersArr[shown] ?? 0);
  const yoy = yoyArr[shown] ?? null;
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
  const glide = entered ? { duration: 0.55, ease: EXPO } : { duration: 0.7, ease: EXPO, delay: 1.1 };
  return (
    <>
      <header className="mb-3.5 flex min-h-8 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">Revenue <InfoDot text={`Paid monthly order revenue for ${yr} in INR.`} /></h2>
        <span className="cb-faint text-[12.5px] max-sm:order-3 max-sm:w-full">{money(total)} so far this year</span>
      </header>
      <div className="relative pb-7 @[1100px]:min-h-0 @[1100px]:flex-1">
        <div ref={plotRef} className="relative h-[238px] max-sm:h-[210px] @[1100px]:h-full @[1100px]:min-h-[260px]">
          {/* y axis: five dashed lines */}
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="relative h-0 pl-12 max-sm:pl-[42px]">
                <motion.i className="block origin-left border-t border-dashed border-[var(--cb-line-2)]" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.9, ease: EXPO, delay: 0.3 + i * 0.05 }} />
                <span className="cb-faint absolute left-0 -top-2 w-10 text-right text-[11px] max-sm:w-9">
                  <Count value={max * (1 - i / 4)} format={(n) => (n < 0.5 ? "₹0" : moneyK(n))} duration={0.8} />
                </span>
              </div>
            ))}
          </div>
          {/* dashed average line */}
          <motion.div
            className="pointer-events-none absolute left-12 right-0 top-0 z-[2] h-0 border-t-[1.5px] border-dashed border-[var(--cb-c4)] max-sm:left-[42px]"
            initial={{ opacity: 0, y: H }}
            animate={{ opacity: 1, y: H * (1 - (max > 0 ? avg / max : 0)) }}
            transition={{ duration: 0.9, ease: EXPO, delay: entered ? 0.15 : 0.9 }}
            aria-hidden="true"
          >
            <span className="absolute -top-[21px] right-0 rounded-md bg-[var(--cb-sea-soft)] px-[7px] py-px text-[11px] font-semibold text-[var(--cb-sea)]">avg {moneyK(avg)}</span>
          </motion.div>
          <div
            ref={colsRef}
            role="group"
            aria-label={`Monthly revenue, ${yr}. Use the arrow keys to read each month.`}
            className="absolute inset-y-0 left-12 right-0 grid grid-cols-12 max-sm:left-[42px]"
            onPointerMove={(e) => { if (e.pointerType === "mouse") { const i = nearest(e.clientX); if (i !== shown) setShown(i); } }}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") setShown(pinned); }}
            onClick={(e) => { const i = nearest(e.clientX); setPinned(i); setShown(i); setCapKey((k) => k + 1); }}
          >
            {/* lens bar */}
            <motion.div
              className="pointer-events-none absolute inset-y-0 left-0 z-[1] flex justify-center"
              style={{ width: "calc(100% / 12)" }}
              initial={{ x: "0%", opacity: 0 }}
              animate={{ x: `${shown * 100}%`, opacity: 1 }}
              transition={{ x: glide, opacity: { duration: 0.3, delay: entered ? 0 : 1.0 } }}
              aria-hidden="true"
            >
              <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                <motion.span
                  className={`cb-lens absolute inset-0 rounded-full ${isFuture(shown) ? "is-fc" : ""}`}
                  initial={{ y: "100%" }}
                  animate={{ y: `${fillY(v, max)}%` }}
                  transition={entered ? { duration: 0.55, ease: EXPO } : { duration: 0.75, ease: EXPO, delay: 1.05 }}
                >
                  <motion.span key={capKey} className="absolute left-1/2 top-[7px] -ml-[5px] h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,.3)]" initial={{ scale: capKey ? 1.8 : 1 }} animate={{ scale: 1 }} transition={{ duration: 0.55, ease: BACK }} />
                </motion.span>
              </span>
            </motion.div>
            {MONTHS.map((m, i) => (
              <button
                key={m}
                ref={(el) => { btns.current[i] = el; }}
                type="button"
                tabIndex={i === pinned ? 0 : -1}
                aria-label={`${m} ${yr}: ${moneyK(data[i] ?? 0)}`}
                onFocus={() => setShown(i)}
                onBlur={() => setShown(pinned)}
                onKeyDown={onKey(i)}
                className="group relative flex h-full justify-center rounded-[10px] focus-visible:outline-offset-[-2px]"
              >
                <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                  <motion.span
                    className={`absolute inset-0 rounded-full ${isFuture(i) ? "cb-hatch-fc" : "cb-hatch"}`}
                    initial={{ y: "100%" }}
                    animate={{ y: `${fillY(data[i] ?? 0, max)}%` }}
                    transition={{ duration: entered ? 0.7 : 1.0, ease: EXPO, delay: (entered ? 0.04 : 0.4) + i * 0.03 }}
                  />
                </span>
                <motion.span
                  className={`absolute -bottom-[25px] text-[11px] transition-colors ${i === shown ? "font-semibold" : "cb-faint"}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.4 + i * 0.025 }}
                >
                  {m}
                </motion.span>
              </button>
            ))}
            {/* tooltip */}
            <motion.div
              className="pointer-events-none absolute left-0 top-0 z-[3]"
              style={{ width: "calc(100% / 12)" }}
              initial={{ x: "0%", y: tipY, opacity: 0, scale: 0.9 }}
              animate={{ x: `${shown * 100}%`, y: tipY, opacity: 1, scale: 1 }}
              transition={{ x: glide, y: glide, opacity: { duration: 0.35, delay: entered ? 0 : 1.3 }, scale: { duration: 0.45, ease: BACK, delay: entered ? 0 : 1.3 } }}
              aria-hidden="true"
            >
              <motion.div
                className="cb-tip absolute left-1/2 top-0 min-w-[172px] rounded-xl px-3 py-2.5 text-xs"
                initial={false}
                animate={{ x: `-${10 + (shown / 11) * 80}%` }}
                transition={glide}
              >
                <p className="mb-[7px] flex items-center justify-between gap-2 font-semibold">
                  <span>{MONTHS[shown]} {yr}</span>
                  {isFuture(shown) && <em className="rounded-[5px] bg-[rgba(142,195,234,.25)] px-1.5 py-px text-[11px] not-italic">Upcoming</em>}
                </p>
                <dl className="m-0 grid gap-1">
                  <div className="flex justify-between gap-[18px]"><dt className="opacity-70">Revenue</dt><dd className="m-0 font-semibold"><Count value={v} format={money} duration={0.5} /></dd></div>
                  <div className="flex justify-between gap-[18px]"><dt className="opacity-70">Orders</dt><dd className="m-0 font-semibold"><Count value={orderCount} format={num} duration={0.5} /></dd></div>
                  <div className="flex justify-between gap-[18px]">
                    <dt className="opacity-70">vs last year</dt>
                    <dd className={`m-0 font-semibold ${yoy === null ? "" : yoy >= 0 ? "is-up" : "is-down"}`}>{yoy === null ? "N/A" : `${yoy >= 0 ? "+" : "−"}${Math.abs(yoy * 100).toFixed(1)}%`}</dd>
                  </div>
                </dl>
              </motion.div>
            </motion.div>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{MONTHS[shown]} {yr}: {money(v)} revenue.</p>
      </div>
    </>
  );
}

function DashboardView({ storeName, accounts, activeAccount, onAccountChange, analyticsState, onRetryAnalytics, onGo, toast }) {
  const [exported, setExported] = useState(false);
  const analytics = analyticsState?.data;
  const isAdminView = activeAccount?.id === "admin";
  const curMonthLabel = analytics ? `${MONTHS[analytics.currentMonthIndex] ?? ""} ${analytics.year}, month to date` : "Month to date";

  const doExport = () => {
    if (!analytics) return;
    const summaryRows = [
      ...(isAdminView ? [["Active sales (INR)", analytics.activeSales.value]] : []),
      ["Revenue (INR)", analytics.revenue.value],
      ["Units sold", analytics.unitsSold.value],
      ["Return rate", analytics.returnRate.value === null ? "N/A" : pct(analytics.returnRate.value, 1)],
      ...(isAdminView ? [["Sales score", analytics.salesPerformance.score ?? "N/A"]] : []),
    ];
    const rows = [
      [activeAccount?.storeName || storeName, `Dashboard export (${activeAccount?.label || "Account"})`], [],
      ["Key figure", "Value"], ...summaryRows, [],
      ["Month", `Revenue ${analytics.year} (INR)`],
      ...MONTHS.map((m, i) => [m, Math.round(analytics.chart.monthlyRevenue[i] ?? 0)]),
    ];
    const csv = rows.map((row) => row.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(",")).join("\n");
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url; a.download = `ops-${activeAccount?.id || "report"}-${analytics.year}.csv`; a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {}
    setExported(true);
    window.setTimeout(() => setExported(false), 1600);
    toast(`Exported ops-${activeAccount?.id || "report"}-${analytics.year}.csv`);
  };

  return (
    <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
      <motion.div className="flex flex-wrap items-center justify-between gap-2.5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}>
        <div className="max-sm:flex-1">
          <AccountDropdown accounts={accounts} value={activeAccount?.id} onChange={onAccountChange} adminStoreName={storeName} />
        </div>
        <p className="cb-faint flex items-center gap-1.5 text-[12.5px] max-md:hidden"><Clock size={15} aria-hidden="true" />{curMonthLabel}</p>
        <div className="flex gap-2 max-sm:w-full">
          <button type="button" disabled={!analytics} className="cb-btn cb-btn-ink max-sm:flex-1 disabled:opacity-50" onClick={doExport}>
            <motion.span key={String(exported)} initial={{ scale: 0.72 }} animate={{ scale: 1 }} transition={{ duration: 0.55, ease: BACK }} className="inline-flex">
              {exported ? <Check size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
            </motion.span>
            Export
          </button>
        </div>
      </motion.div>

      {analyticsState?.error && <ErrorBanner error={analyticsState.error} onRetry={onRetryAnalytics} />}
      {analyticsState?.loading && !analytics && <LoadingPane label="Loading analytics from database..." />}

      {analytics && (
        <div className="@container lg:flex lg:min-h-0 lg:flex-1 lg:flex-col" role="region" aria-label={activeAccount?.label || "Dashboard"}>
          <div className="grid grid-cols-12 gap-4 max-sm:gap-3 @[1100px]:min-h-0 @[1100px]:flex-1 @[1100px]:grid-rows-[auto_minmax(280px,1fr)]">
            <section aria-label="Key figures" className={`col-span-12 grid grid-cols-2 gap-4 max-sm:gap-2.5 ${isAdminView ? "@[760px]:grid-cols-4" : "@[760px]:grid-cols-3"}`}>
              {isAdminView && (
                <KpiTile i={0} tone="sky" label="Active sales" tip="Total value of non-cancelled, uncompleted orders. MoM delta compares against last month's open pipeline or same-day sales pace when prior orders are all delivered." value={analytics.activeSales.value} format={money} delta={analytics.activeSales.delta} more="See orders" onMore={() => onGo("orders")}>
                  <MiniBars values={analytics.activeSales.lastThreeMonths} delay={0.35} />
                </KpiTile>
              )}
              <KpiTile i={isAdminView ? 1 : 0} tone="mint" label="Revenue" tip="Paid revenue this month in INR." value={analytics.revenue.value} format={money} delta={analytics.revenue.delta} more="See orders" onMore={() => onGo("orders")}>
                <Spark points={analytics.revenue.sparkPoints} delay={0.35} />
              </KpiTile>
              <KpiTile i={isAdminView ? 2 : 1} tone="lemon" label="Units sold" tip="Total item quantities ordered this month." value={analytics.unitsSold.value} format={num} delta={analytics.unitsSold.delta} more="See orders" onMore={() => onGo("orders")}>
                <MiniRing share={null} delay={0.35} />
              </KpiTile>
              <KpiTile i={isAdminView ? 3 : 2} tone="coral" label="Return rate" tip="Returns recorded this month divided by monthly orders." value={analytics.returnRate.value} format={(n) => pct(n, 1)} delta={analytics.returnRate.delta} points more="See returns" onMore={() => onGo("returns")} className={!isAdminView ? "col-span-2 @[760px]:col-span-1" : ""}>
                <Equaliser values={analytics.returnRate.value !== null ? [analytics.returnRate.value] : []} delay={0.35} />
              </KpiTile>
            </section>

            {isAdminView && (
              <Land i={1} className="cb-ocean col-span-12 flex flex-col p-6 max-sm:p-4 @[700px]:grid @[700px]:grid-cols-2 @[700px]:items-center @[700px]:gap-x-6 @[1100px]:col-span-4 @[1100px]:flex @[1100px]:h-full" label="Sales performance">
                <header className="mb-3 flex min-h-8 items-center @[700px]:col-span-2"><h2 className="flex items-center gap-1.5 text-[15px] font-semibold">Sales performance <InfoDot text="Composite score: 40% paid order rate, 30% MoM revenue trend, 30% low return rate." /></h2></header>
                <Gauge score={analytics.salesPerformance.score} scoreD={analytics.salesPerformance.delta} />
                <div className="flex flex-col @[1100px]:contents">
                  <div className="mt-4 grid gap-1" aria-live="polite">
                    <h3 className="text-sm font-semibold">
                      {analytics.salesPerformance.score !== null && analytics.salesPerformance.score !== undefined
                        ? `Score: ${analytics.salesPerformance.score}/100`
                        : "Score: N/A"}
                    </h3>
                    <p className="cb-muted text-[12.5px]">
                      {analytics.salesPerformance.note || "Based on current month orders, payment completion, and return quality."}
                    </p>
                  </div>
                </div>
              </Land>
            )}

            <Land i={isAdminView ? 2 : 1} className={`cb-pane col-span-12 p-5 max-sm:p-4 @[1100px]:flex @[1100px]:h-full @[1100px]:min-h-0 @[1100px]:flex-col ${isAdminView ? "@[1100px]:col-span-8" : "@[1100px]:col-span-12"}`} label="Revenue">
              <RevenueChart chart={analytics.chart} />
            </Land>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
   Orders
   ========================================================================= */
function StatusDot({ s }) {
  const key = String(s || "recorded");
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium">
      <span className="h-2 w-2 rounded-full" style={{ background: ORDER_STATUS_DOT[key] || "var(--cb-muted)" }} aria-hidden="true" />
      {ORDER_STATUS_LABEL[key] || key}
    </span>
  );
}

function OrdersView({ ordersState, onOpen, onRetry }) {
  const orders = useMemo(() => {
    const raw = Array.isArray(ordersState?.items) ? ordersState.items : [];
    return [...raw].sort(
      (a, b) => (new Date(b?.createdAt || 0).getTime() || 0) - (new Date(a?.createdAt || 0).getTime() || 0),
    );
  }, [ordersState]);
  const [q, setQ] = useState("");
  const shown = orders.filter((o) =>
    !q.trim() || `${o.id} ${o.customerName || ""}`.toLowerCase().includes(q.trim().toLowerCase().replace(/^#/, "")),
  );
  const { open, week, weekRev, avgOrder } = useMemo(() => {
    // eslint-disable-next-line react-hooks/purity
    const cutoff = Date.now() - 7 * 86_400_000;
    const openOrders = orders.filter(isOrderOpen);
    const weekOrders = orders.filter(
      (o) => o.status !== "cancelled" && o.status !== "expired" && new Date(o.createdAt).getTime() >= cutoff,
    );
    const rev = weekOrders.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
    return {
      open: openOrders,
      week: weekOrders,
      weekRev: rev,
      avgOrder: weekOrders.length > 0 ? rev / weekOrders.length : null,
    };
  }, [orders]);
  const stats = [
    { label: "Open orders", value: open.length, f: num, meta: `${money(open.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0))} waiting fulfilment` },
    { label: "Processing", value: orders.filter((o) => o.status === "processing" || o.status === "packed").length, f: num, meta: "Being packed for dispatch" },
    { label: "Orders, last 7 days", value: weekRev, f: money, meta: `${week.length} orders` },
    { label: "Average order", value: avgOrder, f: money2, meta: week.length > 0 ? "Last 7 days" : "No recent orders" },
  ];
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Order figures" className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            className={`${i === 0 ? "cb-tile cb-sky" : "cb-pane"} grid min-w-0 content-start gap-1.5 rounded-[22px] px-5 py-[18px] max-sm:p-4`}
            initial={{ opacity: 0, y: 20, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, ease: EXPO, delay: 0.08 + i * 0.06 }}
          >
            <p className="cb-muted text-[12.5px] font-semibold">{s.label}</p>
            <p className="text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] max-sm:text-[22px]">
              {s.value !== null && s.value !== undefined ? <Count value={s.value} format={s.f} duration={1.0} delay={0.2} /> : "N/A"}
            </p>
            <p className="cb-faint truncate text-[12.5px]">{s.meta}</p>
          </motion.div>
        ))}
      </section>

      {ordersState?.error && <ErrorBanner error={ordersState.error} onRetry={onRetry} />}

      <motion.div className="grid gap-3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.2 }}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <label className="relative min-w-0 flex-[1_1_220px] sm:max-w-[320px]">
            <span className="sr-only">Search orders</span>
            <Search size={16} className="cb-faint pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input className="cb-input rounded-full pl-9 max-md:text-base" placeholder="Search order ID or customer" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
      </motion.div>

      {ordersState?.loading && !orders.length ? (
        <LoadingPane label="Loading orders..." />
      ) : (
        <Land i={4} className="cb-pane overflow-hidden" label="Orders">
          <div className="cb-scroll overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">Order</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold">Customer</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-md:hidden">Placed</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-lg:hidden">Payment</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 text-right font-semibold max-md:hidden">Items</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 text-right font-semibold">Total</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-3.5 pr-5 font-semibold max-sm:hidden">Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((o, i) => {
                  const cust = o.customerName || "Customer";
                  return (
                    <motion.tr
                      key={o.id}
                      tabIndex={0}
                      aria-label={`Order ${shortOrderId(o.id)}, ${cust}, ${ORDER_STATUS_LABEL[o.status] || o.status}`}
                      onClick={() => onOpen(o.id)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(o.id); } }}
                      className="cb-row cursor-pointer border-b border-[var(--cb-line)] last:border-b-0 focus-visible:outline-offset-[-2px]"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 10) * 0.03 }}
                    >
                      <td className="h-[52px] whitespace-nowrap py-1.5 pl-5 pr-3.5 font-mono text-xs font-semibold max-sm:pl-4" title={o.id}>{shortOrderId(o.id)}</td>
                      <td className="whitespace-nowrap px-3.5 py-1.5">
                        <span className="flex items-center gap-2.5 leading-[1.3]">
                          <Avatar m={{ initials: initialsOf(cust), name: cust, hue: hueFromStr(cust) }} size={28} />
                          <span className="min-w-0"><b className="block font-semibold">{cust}</b><small className="cb-faint block text-xs">{o.invoiceNumber || "No invoice yet"}</small></span>
                        </span>
                      </td>
                      <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-md:hidden">{relTimeIso(o.createdAt)}</td>
                      <td className="whitespace-nowrap px-3.5 py-1.5 capitalize max-lg:hidden">{o.paymentStatus || "pending"}</td>
                      <td className="whitespace-nowrap px-3.5 py-1.5 text-right max-md:hidden">{orderItemsCount(o)}</td>
                      <td className="whitespace-nowrap px-3.5 py-1.5 text-right font-semibold">{money2(o.totalAmount)}<span className="block text-left sm:hidden"><StatusDot s={o.status} /></span></td>
                      <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 max-sm:hidden"><StatusDot s={o.status} /></td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && (
              <div className="cb-muted grid place-items-center gap-1.5 px-4 py-14 text-center">
                <b className="font-semibold text-[var(--cb-text)]">No orders found</b>
                <span>{orders.length ? "Clear search to view all orders." : "No orders exist in the database for this account yet."}</span>
              </div>
            )}
          </div>
        </Land>
      )}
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
            transition={{ duration: 0.5, ease: EXPO }}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--cb-line)] px-[22px] py-5">
              <h2 className="truncate text-[20px] font-bold tracking-[-0.02em]">{title}</h2>
              <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="cb-muted ml-auto grid h-9 w-9 flex-none place-items-center rounded-full transition-colors hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"><X size={18} aria-hidden="true" /></button>
            </div>
            <div className="cb-scroll grid flex-1 content-start gap-[18px] overflow-y-auto p-[22px]">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--cb-line)] px-[22px] py-3.5 max-sm:pb-[max(14px,env(safe-area-inset-bottom))]">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

const ORDER_STEPS = ["pending_payment", "paid", "processing", "dispatched", "delivered"];

function OrderSheet({
  order,
  isAdmin,
  onClose,
  onAdvanceStatus,
  onSimulatePayment,
  onDeleteOrder,
  onDownloadInvoice,
  toast,
}) {
  const [held, setHeld] = useState(order);
  const [prevOrder, setPrevOrder] = useState(order);
  const [busyAction, setBusyAction] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (order !== prevOrder) {
    setPrevOrder(order);
    if (order) setHeld(order);
    setConfirmDelete(false);
    setBusyAction(null);
  }
  const o = order ?? held;
  const reach = o ? Math.max(0, ORDER_STEPS.indexOf(o.status)) : 0;
  const nextStatus = isAdmin && o?.paymentStatus === "paid" ? FULFILMENT_NEXT[o.status] : null;
  const isPendingPayment = isAdmin && o && o.status === "pending_payment" && o.paymentStatus !== "paid";
  const canDeleteOrArchive = isAdmin && o && (o.paymentStatus === "paid" || o.status === "cancelled");
  const isPaidOrder = o?.paymentStatus === "paid";

  const handleAdvance = async () => {
    if (!o || !nextStatus) return;
    setBusyAction("advance");
    try { await onAdvanceStatus(o.id, nextStatus); } finally { setBusyAction(null); }
  };

  const handleSimulatePay = async () => {
    if (!o || !onSimulatePayment) return;
    setBusyAction("pay");
    try { await onSimulatePayment(o.id); } finally { setBusyAction(null); }
  };

  const handleDeleteConfirm = async () => {
    if (!o || !onDeleteOrder) return;
    setBusyAction("delete");
    try {
      await onDeleteOrder(o.id);
      setConfirmDelete(false);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyPayLink = async () => {
    if (!o || typeof window === "undefined") return;
    const payUrl = `${window.location.origin}/orders/${o.id}`;
    try {
      await navigator.clipboard.writeText(payUrl);
      toast?.("Copied customer payment link");
    } catch {
      toast?.(`Payment link: ${payUrl}`);
    }
  };

  return (
    <Sheet
      open={!!order}
      onClose={onClose}
      title={o ? `Order ${shortOrderId(o.id)}` : "Order"}
      footer={o && (
        <>
          {canDeleteOrArchive && (
            confirmDelete ? (
              <div className="mr-auto flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!!busyAction}
                  onClick={handleDeleteConfirm}
                  className="cb-btn text-[var(--cb-down)] disabled:opacity-50"
                >
                  {busyAction === "delete"
                    ? "Working..."
                    : isPaidOrder
                      ? "Confirm archive"
                      : "Confirm delete"}
                </button>
                <button
                  type="button"
                  disabled={!!busyAction}
                  onClick={() => setConfirmDelete(false)}
                  className="cb-btn"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!!busyAction}
                onClick={() => setConfirmDelete(true)}
                className="cb-btn mr-auto text-[var(--cb-down)] disabled:opacity-50"
                title={isPaidOrder ? "Archive paid order from active list (keeps invoice & analytics)" : "Delete cancelled order"}
              >
                <Trash2 size={14} aria-hidden="true" />
                {isPaidOrder ? "Archive" : "Delete"}
              </button>
            )
          )}
          {o.invoiceUrl && (
            <button type="button" className="cb-btn" onClick={() => onDownloadInvoice(o.id)}>
              <Download size={15} aria-hidden="true" />
              Invoice PDF
            </button>
          )}
          {nextStatus ? (
            <button type="button" disabled={!!busyAction} className="cb-btn cb-btn-ink disabled:opacity-50" onClick={handleAdvance}>
              {busyAction === "advance" ? "Saving..." : `Mark as ${ORDER_STATUS_LABEL[nextStatus].toLowerCase()}`}
            </button>
          ) : (
            <button type="button" className="cb-btn cb-btn-ink" onClick={onClose}>Done</button>
          )}
        </>
      )}
    >
      {o && (
        <>
          <div className="cb-faint flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
            <StatusDot s={o.status} /><span>Placed {relTimeIso(o.createdAt)}</span>
            {o.invoiceNumber && <span>{o.invoiceNumber}</span>}
          </div>
          {isPendingPayment && (
            <div className="cb-well grid gap-2.5 rounded-[14px] p-3.5 text-[12.5px]">
              <div className="grid gap-0.5">
                <b className="font-semibold text-[var(--cb-text)]">Pending Customer Payment</b>
                <p className="cb-muted">
                  Customer can complete Razorpay test checkout at{" "}
                  <code className="font-mono text-[11.5px]">/orders/{o.id.slice(0, 8)}...</code>{" "}
                  (UPI <code className="font-mono text-[11.5px]">success@razorpay</code> to pay or{" "}
                  <code className="font-mono text-[11.5px]">failure@razorpay</code> to simulate failure), or simulate payment here:
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!!busyAction}
                  onClick={handleSimulatePay}
                  className="cb-btn cb-btn-ink h-8 text-xs disabled:opacity-50"
                >
                  {busyAction === "pay" ? "Simulating payment..." : "Simulate test payment"}
                </button>
                <button
                  type="button"
                  disabled={!!busyAction}
                  onClick={handleCopyPayLink}
                  className="cb-btn h-8 text-xs"
                >
                  <Copy size={13} aria-hidden="true" />
                  Copy customer pay link
                </button>
              </div>
            </div>
          )}
          {ORDER_STEPS.includes(o.status) && (
            <ol className="relative m-0 grid list-none grid-cols-5 p-0" aria-label={`Fulfilment: ${ORDER_STATUS_LABEL[o.status]}`}>
              <span className="cb-well absolute left-[10%] right-[10%] top-[13px] h-[3px] rounded-full" aria-hidden="true">
                <motion.span className="block h-full origin-left rounded-full bg-[var(--cb-primary)]" initial={{ scaleX: 0 }} animate={{ scaleX: reach / 4 }} transition={{ duration: 0.7, ease: EXPO, delay: 0.15 }} />
              </span>
              {ORDER_STEPS.map((s, i) => {
                const done = i <= reach;
                return (
                  <li key={s} className="relative grid justify-items-center gap-1.5 text-center" aria-current={i === reach ? "step" : undefined}>
                    <span className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold ${done ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : "bg-[var(--cb-surface)] shadow-[inset_0_0_0_1.5px_var(--cb-line-2)] cb-faint"}`}>
                      {done ? <Check size={14} strokeWidth={2.6} aria-hidden="true" /> : i + 1}
                    </span>
                    <span className={`text-[11px] ${i === reach ? "font-semibold" : "cb-faint"}`}>{ORDER_STATUS_LABEL[s]}</span>
                  </li>
                );
              })}
            </ol>
          )}
          <section className="grid gap-3 border-t border-[var(--cb-line)] pt-[18px]" aria-label="Items">
            <h3 className="text-[15px] font-semibold">Items</h3>
            <ul className="m-0 grid list-none gap-3 p-0">
              {(o.items || []).map((l, idx) => {
                const nm = l.name || l.productName || "Item";
                return (
                  <li key={`${nm}-${idx}`} className="flex items-center gap-3">
                    <span className="cb-thumb h-10 w-10 rounded-xl text-[13px]" style={{ ["--h"]: String(hueFromStr(nm)) }} aria-hidden="true">{initialsOf(nm)}</span>
                    <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{nm}</b><small className="cb-faint text-xs">{l.quantity} {l.unit || "units"} × {money2(l.unitPrice)}</small></span>
                    <b className="font-semibold">{money2(l.lineTotal)}</b>
                  </li>
                );
              })}
            </ul>
            <dl className="m-0 grid gap-1.5 text-[13.5px]">
              <div className="cb-muted flex justify-between"><dt>Subtotal</dt><dd className="m-0">{money2(o.subtotal ?? o.totalAmount)}</dd></div>
              <div className="cb-muted flex justify-between"><dt>GST</dt><dd className="m-0">{money2(o.gstAmount ?? 0)}</dd></div>
              <div className="flex justify-between border-t border-dashed border-[var(--cb-line-2)] pt-2 text-[15px] font-semibold"><dt>Total ({o.currency || "INR"})</dt><dd className="m-0">{money2(o.totalAmount)}</dd></div>
            </dl>
          </section>
          <section className="grid grid-cols-2 gap-3" aria-label="Customer and payment">
            <div className="cb-well rounded-[14px] p-3.5"><h3 className="cb-faint mb-1 text-xs font-semibold">Customer</h3><p className="text-[13px]">{o.customerName || "Customer"}<br /><span className="cb-faint font-mono text-[11px]">{shortOrderId(o.id)}</span></p></div>
            <div className="cb-well rounded-[14px] p-3.5"><h3 className="cb-faint mb-1 text-xs font-semibold">Payment</h3><p className="text-[13px] capitalize">{o.paymentStatus || "pending"}<br /><span className="cb-muted text-xs">{o.razorpayPaymentId || "Awaiting verification"}</span></p></div>
          </section>
        </>
      )}
    </Sheet>
  );
}

/* =========================================================================
   Settings: the template's own page. Profile with Appearance (theme and the
   four palettes, applied at once) and Notifications. Profile and
   Notifications edit a draft; a save bar rises with Save and Discard.
   Appearance acts straight away.
   ========================================================================= */
const SET_TABS = [
  { id: "profile", label: "Profile" },
  { id: "notifications", label: "Notifications" },
  { id: "policies", label: "Policies" },
];
const NOTIFY = [
  { id: "orders", label: "New orders", desc: "A ping for every order, online or in the shops." },
  { id: "stock", label: "Low stock", desc: "When a product falls below its reorder point." },
  { id: "messages", label: "Customer messages", desc: "New chats, emails and Instagram messages." },
  { id: "weekly", label: "Weekly report", desc: "Sales, top products and visits, every Monday at 8 AM." },
  { id: "marketing", label: "Product news", desc: "New Vendora AI features and tips, about once a month." },
];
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

function SettingsView({ theme, palette, onTheme, onPalette, owner, store, onSave, toast }) {
  const [tab, setTab] = useState("profile");
  const seed = useCallback(() => ({
    name: owner,
    email: "owner@vendora.ai",
    notify: { orders: true, stock: true, messages: true, weekly: true, marketing: false },
  }), [owner]);
  const [saved, setSaved] = useState(seed);
  const [draft, setDraft] = useState(seed);
  const [errs, setErrs] = useState({});
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));

  const save = () => {
    const e = {};
    if (!EMAIL_RE.test(draft.email.trim())) e.email = "Enter an email like name@shop.com";
    setErrs(e);
    if (e.email) {
      setTab("profile");
      toast("Check the highlighted field");
      window.setTimeout(() => document.getElementById("cb-set-email")?.focus(), 80);
      return;
    }
    const next = { ...draft, name: draft.name.trim() || saved.name, email: draft.email.trim() };
    setSaved(next);
    setDraft(next);
    onSave({ name: next.name });
    toast("Settings saved");
  };
  const discard = () => { setDraft(saved); setErrs({}); toast("Changes discarded"); };

  /* a new name from outside (the props) resets both copies */
  const [prevOwner, setPrevOwner] = useState(owner);
  if (prevOwner !== owner) {
    setPrevOwner(owner);
    setSaved((s) => ({ ...s, name: owner }));
    setDraft((d) => ({ ...d, name: owner }));
  }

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
                  <span className="grid min-w-0"><b className="truncate text-[16px] font-semibold">{draft.name || " "}</b><small className="cb-faint text-[12.5px]">Owner · {store}</small></span>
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

          {tab === "policies" && <PoliciesSection toast={toast} />}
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
   Products, Complaints, Returns views (live backend APIs)
   ========================================================================= */
function ProductsView({ productsState, isAdmin, onRetry, onMutate }) {
  const products = useMemo(() => (Array.isArray(productsState?.items) ? productsState.items : []), [productsState]);
  const [q, setQ] = useState("");
  const [activeProductId, setActiveProductId] = useState(null);
  const [creating, setCreating] = useState(false);
  const activeProduct = useMemo(
    () => (activeProductId ? products.find((p) => p.id === activeProductId) ?? null : null),
    [products, activeProductId],
  );

  const shown = products.filter(
    (p) => !q.trim() || `${p.name} ${p.unit || ""} ${p.id}`.toLowerCase().includes(q.trim().toLowerCase()),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <label className="relative min-w-0 flex-[1_1_220px] sm:max-w-[320px]">
          <span className="sr-only">Search products</span>
          <Search size={16} className="cb-faint pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input className="cb-input rounded-full pl-9 max-md:text-base" placeholder="Search product name or ID" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {isAdmin && (
          <button type="button" onClick={() => setCreating(true)} className="cb-btn cb-btn-ink">
            <Plus size={16} aria-hidden="true" />
            Add product
          </button>
        )}
      </div>

      {productsState?.error && <ErrorBanner error={productsState.error} onRetry={onRetry} />}

      {productsState?.loading && !products.length ? (
        <LoadingPane label="Loading product catalogue..." />
      ) : (
        <Land i={0} className="cb-pane overflow-hidden" label="Products">
          <div className="cb-scroll overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">Product</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-sm:hidden">Unit</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 text-right font-semibold">Price (₹)</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-3.5 pr-5 text-right font-semibold max-sm:pr-4">Stock</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p, i) => {
                  const stock = Number(p.stock ?? 0);
                  const lowThresh = Number(p.lowStockThreshold ?? 10);
                  const dotColor = stock <= 0 ? "var(--cb-down)" : stock <= lowThresh ? "var(--cb-warn)" : "var(--cb-up)";
                  return (
                    <motion.tr
                      key={p.id}
                      tabIndex={isAdmin ? 0 : undefined}
                      onClick={() => isAdmin && setActiveProductId(p.id)}
                      onKeyDown={(e) => { if (isAdmin && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setActiveProductId(p.id); } }}
                      className={`cb-row border-b border-[var(--cb-line)] last:border-b-0 ${isAdmin ? "cursor-pointer focus-visible:outline-offset-[-2px]" : ""}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 10) * 0.03 }}
                    >
                      <td className="h-[52px] whitespace-nowrap py-1.5 pl-5 pr-3.5 max-sm:pl-4">
                        <span className="flex items-center gap-2.5">
                          <span className="cb-thumb h-8 w-8 rounded-lg text-[11px]" style={{ ["--h"]: String(hueFromStr(p.name)) }} aria-hidden="true">{initialsOf(p.name)}</span>
                          <b className="font-semibold">{p.name}</b>
                        </span>
                      </td>
                      <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-sm:hidden">{p.unit || "unit"}</td>
                      <td className="whitespace-nowrap px-3.5 py-1.5 text-right font-semibold">{money2(p.unitPrice)}</td>
                      <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 text-right max-sm:pr-4">
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium">
                          <span className="h-2 w-2 rounded-full" style={{ background: dotColor }} aria-hidden="true" />
                          {stock <= 0 ? "Out of stock" : `${num(stock)} in stock`}
                        </span>
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && (
              <div className="cb-muted grid place-items-center gap-1.5 px-4 py-14 text-center">
                <b className="font-semibold text-[var(--cb-text)]">No products found</b>
                <span>{products.length ? "Clear the search to view all items." : "Add a product to populate your catalogue."}</span>
              </div>
            )}
          </div>
        </Land>
      )}

      <ProductSheet
        product={activeProduct}
        creating={creating}
        onClose={() => { setActiveProductId(null); setCreating(false); }}
        onSave={async (payload) => { await onMutate(payload); setActiveProductId(null); setCreating(false); }}
      />
    </div>
  );
}

function ProductSheet({ product, creating, onClose, onSave }) {
  const open = creating || !!product;
  const keyTag = creating ? "new" : (product?.id || "none");
  const [prevTag, setPrevTag] = useState(keyTag);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("unit");
  const [unitPrice, setUnitPrice] = useState("");
  const [stock, setStock] = useState("0");
  const [threshold, setThreshold] = useState("10");
  const [restockQty, setRestockQty] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmPriceChange, setConfirmPriceChange] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  if (keyTag !== prevTag) {
    setPrevTag(keyTag);
    setErr(null);
    setConfirmDelete(false);
    setConfirmPriceChange(false);
    setRestockQty("");
    if (creating) {
      setName("");
      setUnit("kg");
      setUnitPrice("");
      setStock("0");
      setThreshold("10");
    } else if (product) {
      setName(product.name || "");
      setUnit(product.unit || "unit");
      setUnitPrice(String(product.unitPrice ?? 0));
      setStock(String(product.stock ?? 0));
      setThreshold(String(product.lowStockThreshold ?? 10));
    }
  }

  const parsedPriceNum = Number(unitPrice);
  const priceChanged =
    !creating &&
    Boolean(product) &&
    Number.isFinite(parsedPriceNum) &&
    parsedPriceNum > 0 &&
    parsedPriceNum !== Number(product.unitPrice ?? 0);

  const handleSave = async (e) => {
    e.preventDefault();
    setErr(null);
    const priceNum = Number(unitPrice);
    if (!name.trim()) { setErr("Product name is required."); return; }
    if (!Number.isFinite(priceNum) || priceNum <= 0) { setErr("Unit price must be greater than 0."); return; }
    if (priceChanged && !confirmPriceChange) {
      setErr("Please confirm the price change below before saving.");
      return;
    }
    setBusy(true);
    try {
      if (creating) {
        await onSave({
          kind: "create",
          payload: {
            name: name.trim(),
            unit: unit.trim() || "unit",
            unitPrice: priceNum,
            currentStock: Math.max(0, Number(stock) || 0),
            lowStockThreshold: Math.max(0, Number(threshold) || 10),
          },
        });
      } else {
        await onSave({
          kind: "update",
          id: product.id,
          payload: {
            name: name.trim(),
            unit: unit.trim() || "unit",
            unitPrice: priceNum,
            lowStockThreshold: Math.max(0, Number(threshold) || 10),
            ...(priceChanged ? { confirmed: true } : {}),
          },
        });
      }
    } catch (error) {
      setErr(toErrorInfo(error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRestock = async () => {
    const qty = Number(restockQty);
    if (!Number.isFinite(qty) || qty <= 0) { setErr("Enter a positive restock quantity."); return; }
    setErr(null);
    setBusy(true);
    try {
      await onSave({ kind: "restock", id: product.id, quantity: qty });
    } catch (error) {
      setErr(toErrorInfo(error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setErr(null);
    setBusy(true);
    try {
      await onSave({ kind: "delete", id: product.id, name: product.name });
    } catch (error) {
      setErr(toErrorInfo(error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={creating ? "Add product" : (product?.name || "Edit product")}>
      <form onSubmit={handleSave} className="grid gap-3.5">
        {err && <p className="text-[12.5px] font-semibold text-[var(--cb-down)]">{err}</p>}
        <Field label="Product name"><input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Unit"><input className={INPUT} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="kg / packet / ream" /></Field>
          <Field label="Price (₹)"><input className={INPUT} type="number" step="0.01" min="0.01" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} required /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {creating && <Field label="Opening stock"><input className={INPUT} type="number" min="0" value={stock} onChange={(e) => setStock(e.target.value)} /></Field>}
          <Field label="Low-stock alert threshold"><input className={INPUT} type="number" min="0" value={threshold} onChange={(e) => setThreshold(e.target.value)} /></Field>
        </div>
        {priceChanged && (
          <label className="flex items-start gap-2.5 rounded-[14px] border border-[var(--cb-warn)]/40 bg-[var(--cb-warn-soft)] px-3 py-2.5 text-xs font-medium text-[var(--cb-text)] cursor-pointer">
            <input
              type="checkbox"
              checked={confirmPriceChange}
              onChange={(e) => setConfirmPriceChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--cb-primary)]"
            />
            <span>
              Confirm price update from {money2(product.unitPrice)} to {money2(parsedPriceNum)} (existing orders keep their locked prices).
            </span>
          </label>
        )}
        <button type="submit" disabled={busy} className="cb-btn cb-btn-ink w-full disabled:opacity-50">
          {busy ? "Saving..." : creating ? "Create product" : "Save changes"}
        </button>
      </form>

      {!creating && product && (
        <>
          <div className="grid gap-2.5 border-t border-[var(--cb-line)] pt-4">
            <h3 className="text-sm font-semibold">Restock inventory (current: {num(product.stock)} {product.unit || "units"})</h3>
            <div className="flex gap-2">
              <input className={INPUT} type="number" min="1" placeholder="Quantity to add" value={restockQty} onChange={(e) => setRestockQty(e.target.value)} />
              <button type="button" disabled={busy} onClick={handleRestock} className="cb-btn flex-none disabled:opacity-50">Restock</button>
            </div>
          </div>

          <div className="grid gap-2 border-t border-[var(--cb-line)] pt-4">
            {!confirmDelete ? (
              <button type="button" onClick={() => setConfirmDelete(true)} className="cb-btn text-[var(--cb-down)]">
                <Trash2 size={15} aria-hidden="true" />
                Remove from catalogue
              </button>
            ) : (
              <div className="cb-well grid gap-2 rounded-[14px] p-3">
                <p className="text-xs font-semibold">Soft-delete &ldquo;{product.name}&rdquo;? Existing orders keep their locked prices.</p>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={handleDelete} className="cb-btn cb-btn-ink cb-btn-sm disabled:opacity-50">Confirm delete</button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className="cb-btn cb-btn-ghost cb-btn-sm">Cancel</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}

function ComplaintsView({ complaintsState, isAdmin, onRetry, onReply, onDelete }) {
  const list = useMemo(() => (Array.isArray(complaintsState?.items) ? complaintsState.items : []), [complaintsState]);
  const [filter, setFilter] = useState("all");
  const [activeId, setActiveId] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [err, setErr] = useState(null);
  const active = useMemo(
    () => (activeId ? list.find((c) => c.id === activeId) ?? null : null),
    [list, activeId],
  );

  const shown = list.filter((c) => filter === "all" || c.status === filter);
  const submitReply = async (e) => {
    e.preventDefault();
    if (!active || !replyText.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await onReply(active.id, replyText.trim());
      setReplyText("");
      setActiveId(null);
    } catch (error) {
      setErr(toErrorInfo(error).message);
    } finally {
      setBusy(false);
    }
  };
  const handleDelete = async () => {
    if (!active || !onDelete) return;
    setBusy(true);
    setErr(null);
    try {
      await onDelete(active.id);
      setConfirmDelete(false);
      setActiveId(null);
    } catch (error) {
      setErr(toErrorInfo(error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented
          tabs
          label="Complaint status"
          items={[{ id: "all", label: "All" }, { id: "open", label: "Open" }, { id: "replied", label: "Replied" }]}
          value={filter}
          onChange={setFilter}
          counts={{
            all: list.length,
            open: list.filter((c) => c.status === "open").length,
            replied: list.filter((c) => c.status === "replied").length,
          }}
        />
      </div>

      {complaintsState?.error && <ErrorBanner error={complaintsState.error} onRetry={onRetry} />}

      {complaintsState?.loading && !list.length ? (
        <LoadingPane label="Loading complaints..." />
      ) : (
        <Land i={0} className="cb-pane overflow-hidden" label="Complaints">
          <div className="cb-scroll overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">Ticket</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold">Customer</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-md:hidden">Item &amp; issue</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-sm:hidden">Reported</th>
                  <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-3.5 pr-5 font-semibold max-sm:pr-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c, i) => {
                  const cust = c.customerName || "Customer";
                  return (
                    <motion.tr
                      key={c.id}
                      tabIndex={0}
                      onClick={() => { setActiveId(c.id); setReplyText(""); setErr(null); }}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActiveId(c.id); setReplyText(""); setErr(null); } }}
                      className="cb-row cursor-pointer border-b border-[var(--cb-line)] last:border-b-0 focus-visible:outline-offset-[-2px]"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 10) * 0.04 }}
                    >
                      <td className="h-[52px] whitespace-nowrap py-1.5 pl-5 pr-3.5 font-mono text-xs font-semibold max-sm:pl-4">{shortOrderId(c.id)}</td>
                      <td className="whitespace-nowrap px-3.5 py-1.5">
                        <span className="flex items-center gap-2.5">
                          <Avatar m={{ initials: initialsOf(cust), name: cust, hue: hueFromStr(cust) }} size={28} />
                          <span><b className="block font-semibold">{cust}</b><small className="cb-faint block font-mono text-xs">{shortOrderId(c.orderId)}</small></span>
                        </span>
                      </td>
                      <td className="px-3.5 py-1.5 max-md:hidden"><b className="block font-semibold">{c.item || c.item_name}</b><small className="cb-muted block truncate text-xs">{c.issue}</small></td>
                      <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-sm:hidden">{relTimeIso(c.createdAt)}</td>
                      <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 max-sm:pr-4">
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium capitalize">
                          <span className="h-2 w-2 rounded-full" style={{ background: c.status === "open" ? "var(--cb-warn)" : "var(--cb-up)" }} aria-hidden="true" />
                          {c.status || "open"}
                        </span>
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && (
              <div className="cb-muted grid place-items-center gap-1.5 px-4 py-14 text-center">
                <b className="font-semibold text-[var(--cb-text)]">No complaints</b>
                <span>{list.length ? "No complaints match this status." : "No complaints recorded in the database."}</span>
              </div>
            )}
          </div>
        </Land>
      )}

      <Sheet open={!!active} onClose={() => { setActiveId(null); setConfirmDelete(false); setErr(null); }} title={active ? `Complaint ${shortOrderId(active.id)}` : "Complaint"}>
        {active && (
          <>
            <div className="cb-well grid gap-1 rounded-[14px] p-3.5 text-[13px]">
              <b className="font-semibold">{active.customerName} · Order {shortOrderId(active.orderId)}</b>
              <span className="cb-faint text-xs">Item: {active.item || active.item_name}</span>
              <p className="mt-1">{active.issue}</p>
            </div>
            {Array.isArray(active.replies) && active.replies.length > 0 && (
              <div className="grid gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.05em] cb-faint">Owner replies</h3>
                {active.replies.map((r, idx) => (
                  <div key={idx} className="rounded-[12px] bg-[var(--cb-surface)] p-3 text-[13px] shadow-[inset_0_0_0_1px_var(--cb-line)]">
                    <p>{r.message}</p>
                    <small className="cb-faint text-xs">{relTimeIso(r.at)}</small>
                  </div>
                ))}
              </div>
            )}
            <form onSubmit={submitReply} className="grid gap-2.5 border-t border-[var(--cb-line)] pt-4">
              {err && <p className="text-xs font-semibold text-[var(--cb-down)]">{err}</p>}
              <Field label="Reply to customer">
                <input className={INPUT} placeholder="Write resolution message..." value={replyText} onChange={(e) => setReplyText(e.target.value)} required />
              </Field>
              <button type="submit" disabled={busy || !replyText.trim()} className="cb-btn cb-btn-ink disabled:opacity-50">
                {busy ? "Sending..." : "Send reply"}
              </button>
            </form>
            {isAdmin && onDelete && (
              <div className="flex items-center justify-between gap-2 border-t border-[var(--cb-line)] pt-4">
                {confirmDelete ? (
                  <div className="flex w-full gap-2">
                    <button type="button" disabled={busy} onClick={handleDelete} className="cb-btn flex-1 text-[var(--cb-down)] disabled:opacity-50">
                      {busy ? "Removing..." : "Confirm delete"}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setConfirmDelete(false)} className="cb-btn flex-1">
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className="cb-btn w-full text-[var(--cb-down)] disabled:opacity-50">
                    <Trash2 size={14} aria-hidden="true" />
                    Delete complaint
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </Sheet>
    </div>
  );
}

const RETURN_STATUS_LABEL = {
  pending_approval: "Pending approval",
  approved: "Approved",
  rejected: "Rejected",
  refunded: "Refunded",
};

function ReturnsView({ returnsState, isAdmin, onRetry, onDecideApproval, onDelete }) {
  const list = useMemo(() => (Array.isArray(returnsState?.items) ? returnsState.items : []), [returnsState]);
  const [filter, setFilter] = useState("all");
  const [activeId, setActiveId] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [err, setErr] = useState(null);
  const active = useMemo(
    () => (activeId ? list.find((r) => r.id === activeId) ?? null : null),
    [list, activeId],
  );

  const shown = list.filter((r) => filter === "all" || r.status === filter || (filter === "refunded" && r.refundStatus === "processed"));
  const decide = async (decision) => {
    if (!active?.approval_id) return;
    setBusy(true);
    setErr(null);
    try {
      await onDecideApproval(active.approval_id, { decision, note: note.trim() });
      setActiveId(null);
      setNote("");
    } catch (error) {
      setErr(toErrorInfo(error).message);
    } finally {
      setBusy(false);
    }
  };
  const handleDelete = async () => {
    if (!active || !onDelete) return;
    setBusy(true);
    setErr(null);
    try {
      await onDelete(active.id);
      setConfirmDelete(false);
      setActiveId(null);
    } catch (error) {
      setErr(toErrorInfo(error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented
          tabs
          label="Return status"
          items={[
            { id: "all", label: "All" },
            { id: "pending_approval", label: "Pending" },
            { id: "approved", label: "Approved" },
            { id: "rejected", label: "Rejected" },
          ]}
          value={filter}
          onChange={setFilter}
          counts={{
            all: list.length,
            pending_approval: list.filter((r) => r.status === "pending_approval").length,
            approved: list.filter((r) => r.status === "approved").length,
            rejected: list.filter((r) => r.status === "rejected").length,
          }}
        />
      </div>

      {returnsState?.error && <ErrorBanner error={returnsState.error} onRetry={onRetry} />}

      {returnsState?.loading && !list.length ? (
        <LoadingPane label="Loading returns..." />
      ) : (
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
                {shown.map((r, i) => {
                  const cust = r.customerName || "Customer";
                  return (
                    <motion.tr
                      key={r.id}
                      tabIndex={0}
                      onClick={() => { setActiveId(r.id); setNote(""); setErr(null); }}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActiveId(r.id); setNote(""); setErr(null); } }}
                      className="cb-row cursor-pointer border-b border-[var(--cb-line)] last:border-b-0 focus-visible:outline-offset-[-2px]"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 10) * 0.04 }}
                    >
                      <td className="h-[52px] whitespace-nowrap py-1.5 pl-5 pr-3.5 font-mono text-xs font-semibold max-sm:pl-4">{shortOrderId(r.id)}</td>
                      <td className="whitespace-nowrap px-3.5 py-1.5">
                        <span className="flex items-center gap-2.5">
                          <Avatar m={{ initials: initialsOf(cust), name: cust, hue: hueFromStr(cust) }} size={28} />
                          <span><b className="block font-semibold">{cust}</b><small className="cb-faint block font-mono text-xs">{shortOrderId(r.orderId)}</small></span>
                        </span>
                      </td>
                      <td className="px-3.5 py-1.5 max-md:hidden"><b className="block font-semibold">{r.item}</b><small className="cb-faint block text-xs">{r.reason}</small></td>
                      <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-sm:hidden">{relTimeIso(r.createdAt)}</td>
                      <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 max-sm:pr-4">
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium">
                          <span className="h-2 w-2 rounded-full" style={{ background: r.status === "pending_approval" ? "var(--cb-warn)" : r.status === "rejected" ? "var(--cb-down)" : "var(--cb-up)" }} aria-hidden="true" />
                          {RETURN_STATUS_LABEL[r.status] || r.status}
                        </span>
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && (
              <div className="cb-muted grid place-items-center gap-1.5 px-4 py-14 text-center">
                <b className="font-semibold text-[var(--cb-text)]">No returns found</b>
                <span>{list.length ? "No return records match this filter." : "No return or cancellation records exist in the database."}</span>
              </div>
            )}
          </div>
        </Land>
      )}

      <Sheet open={!!active} onClose={() => { setActiveId(null); setConfirmDelete(false); setErr(null); }} title={active ? `Return ${shortOrderId(active.id)}` : "Return"}>
        {active && (
          <>
            <div className="cb-well grid gap-1.5 rounded-[14px] p-3.5 text-[13px]">
              <b className="font-semibold">{active.item} ({active.kind || "return"})</b>
              <span>Customer: {active.customerName} · Order {shortOrderId(active.orderId)}</span>
              <span>Reason: {active.reason}</span>
              {active.policyOutcome && <small className="cb-faint text-xs">Policy: {active.policyOutcome}</small>}
              {active.refundAmount !== null && active.refundAmount !== undefined && (
                <span className="font-semibold">Refund: {money2(active.refundAmount)} ({active.refundStatus || "processed"})</span>
              )}
            </div>
            {err && <p className="text-xs font-semibold text-[var(--cb-down)]">{err}</p>}
            {active.status === "pending_approval" && active.approval_id && (
              <div className="grid gap-2.5 border-t border-[var(--cb-line)] pt-4">
                <Field label="Decision note (optional)">
                  <input className={INPUT} placeholder="Note for audit log & customer" value={note} onChange={(e) => setNote(e.target.value)} />
                </Field>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => decide("approve")} className="cb-btn cb-btn-ink flex-1 disabled:opacity-50">Approve</button>
                  <button type="button" disabled={busy} onClick={() => decide("reject")} className="cb-btn flex-1 text-[var(--cb-down)] disabled:opacity-50">Reject</button>
                </div>
              </div>
            )}
            {isAdmin && onDelete && (
              <div className="flex items-center justify-between gap-2 border-t border-[var(--cb-line)] pt-4">
                {confirmDelete ? (
                  <div className="flex w-full gap-2">
                    <button type="button" disabled={busy} onClick={handleDelete} className="cb-btn flex-1 text-[var(--cb-down)] disabled:opacity-50">
                      {busy ? "Removing..." : "Confirm delete"}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setConfirmDelete(false)} className="cb-btn flex-1">
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className="cb-btn w-full text-[var(--cb-down)] disabled:opacity-50">
                    <Trash2 size={14} aria-hidden="true" />
                    Delete return
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </Sheet>
    </div>
  );
}

/* =========================================================================
   Chat (Live backend /api/chat + approval & attachment handling)
   ========================================================================= */
const CHAT_PROMPTS = [
  "Show today's daily summary",
  "Check low-stock alerts",
  "List pending approvals",
  "Check recent orders",
];

function ChatView({ account, storeName, ownerName, isAdmin, theme = "light", palette = "mono", onGo, onRefreshAfterChat, toast }) {
  const displayStore = account?.storeName ?? storeName;
  const reduce = useReducedMotion();
  const msgSeq = useRef(1);
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatErr, setChatErr] = useState(null);
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const speech = useSpeechToText({
    onTranscript: (text) => setDraft(text),
  });

  const scrollRef = useRef(null);
  const listRef = useRef(null);
  const textareaRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const forceScrollRef = useRef(false);

  const mapHistoryMsgs = useCallback((rows = []) => {
    return (Array.isArray(rows) ? rows : []).map((m, idx) => ({
      id: m.id || `hist-${idx + 1}`,
      role: m.sender === "assistant" ? "assistant" : "user",
      text: String(m.text || ""),
      steps: Array.isArray(m.steps) ? m.steps : [],
      pendingApproval: m.pendingApproval || null,
      paymentRequest: m.paymentRequest || null,
      attachments: Array.isArray(m.attachments) ? m.attachments : [],
    }));
  }, []);

  const refreshSessionsList = useCallback(async () => {
    try {
      const list = await getChatSessions({ limit: 25 });
      if (Array.isArray(list)) setSessions(list);
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }, []);

  const loadHistorySession = useCallback(async (sid) => {
    if (!sid) {
      setSessionId(null);
      setMessages([]);
      setChatErr(null);
      return;
    }
    setHistoryLoading(true);
    setChatErr(null);
    try {
      const data = await getChatSessionHistory(sid);
      setSessionId(data?.sessionId || sid);
      setMessages(mapHistoryMsgs(data?.messages));
      forceScrollRef.current = true;
      stickToBottomRef.current = true;
    } catch (error) {
      setChatErr(toErrorInfo(error).message);
    } finally {
      setHistoryLoading(false);
    }
  }, [mapHistoryMsgs]);

  useEffect(() => {
    let active = true;
    getChatSessions({ limit: 25 })
      .then(async (list) => {
        if (!active) return;
        const rows = Array.isArray(list) ? list : [];
        setSessions(rows);
        if (rows.length > 0) {
          const hist = await getChatSessionHistory(rows[0].sessionId).catch(() => null);
          if (!active || !hist) return;
          setSessionId((prev) => prev || hist.sessionId || rows[0].sessionId);
          setMessages((prev) => (prev.length > 0 ? prev : mapHistoryMsgs(hist.messages)));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [account?.id, mapHistoryMsgs]);

  const scrollToBottom = useCallback((instant = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: instant || reduce ? "auto" : "smooth",
    });
    stickToBottomRef.current = true;
    setIsScrolledUp(false);
  }, [reduce]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = dist <= 72;
    stickToBottomRef.current = nearBottom;
    setIsScrolledUp(!nearBottom && el.scrollHeight > el.clientHeight + 24);
  }, []);

  // Auto-scroll when messages arrive or streaming indicator toggles (unless user intentionally scrolled up)
  useEffect(() => {
    if (!forceScrollRef.current && !stickToBottomRef.current) return;
    forceScrollRef.current = false;
    const raf = window.requestAnimationFrame(() => scrollToBottom(false));
    return () => window.cancelAnimationFrame(raf);
  }, [messages.length, sending, scrollToBottom]);

  // Keep pinned to bottom when inner Markdown/table layout finishes expanding
  useEffect(() => {
    const inner = listRef.current;
    if (!inner || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => {
      if (stickToBottomRef.current && scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);

  // Auto-resize composer textarea cleanly within compact bounds
  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(136, Math.max(44, ta.scrollHeight))}px`;
  }, [draft]);

  const sendMessage = async (raw) => {
    const text = raw.trim();
    if (!text || sending) return;
    speech.cancelListening();
    msgSeq.current += 1;
    const uid = `u-${msgSeq.current}`;
    forceScrollRef.current = true;
    stickToBottomRef.current = true;
    setMessages((prev) => [...prev, { id: uid, role: "user", text }]);
    setDraft("");
    setChatErr(null);
    setSending(true);
    try {
      const res = await sendChatMessage({ sessionId, message: text });
      if (res?.sessionId) setSessionId(res.sessionId);
      msgSeq.current += 1;
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${msgSeq.current}`,
          role: "assistant",
          text: res?.reply || "No reply returned.",
          steps: Array.isArray(res?.steps) ? res.steps : [],
          pendingApproval: res?.pendingApproval || null,
          paymentRequest: res?.paymentRequest || null,
          attachments: Array.isArray(res?.attachments) ? res.attachments : [],
        },
      ]);
      onRefreshAfterChat?.();
      refreshSessionsList();
    } catch (error) {
      setChatErr(toErrorInfo(error).message);
    } finally {
      setSending(false);
    }
  };

  const handleChatApproval = async (approvalId, decision) => {
    try {
      await decideApproval(approvalId, { decision, note: "Decided from Vendora AI chat" });
      toast(`Approval ${decision === "approve" ? "approved" : "rejected"}`);
      onRefreshAfterChat?.();
      refreshSessionsList();
    } catch (error) {
      setChatErr(toErrorInfo(error).message);
    }
  };

  const beamVariant = "colorful";

  return (
    <div className="flex min-w-0 flex-col gap-3.5 lg:min-h-0 lg:flex-1">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="cb-btn !h-8 cursor-default bg-[var(--cb-glass-3)] px-3 text-xs font-semibold shadow-[inset_0_0_0_1px_var(--cb-line-2)] [.cb[data-theme=dark]_&]:bg-white/15">
            {account?.label || "Account"} · {displayStore}
          </span>
          <span className="cb-faint text-xs">
            Vendora AI {sessionId ? `· Session ${sessionId.slice(0, 8)}` : ""} · {ownerName}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sessions.length > 0 && (
            <select
              aria-label="Admin chat history"
              disabled={sending || historyLoading}
              value={sessionId || ""}
              onChange={(e) => loadHistorySession(e.target.value)}
              className="cb-btn cb-btn-sm max-w-[200px] cursor-pointer !px-2.5 text-xs disabled:opacity-50"
            >
              <option value="">History ({sessions.length})</option>
              {sessions.map((s) => (
                <option key={s.sessionId} value={s.sessionId}>
                  {s.title || `Session ${s.sessionId.slice(0, 6)}`}
                </option>
              ))}
            </select>
          )}
          {(messages.length > 0 || sessionId) && (
            <button
              type="button"
              disabled={sending || historyLoading}
              onClick={() => loadHistorySession(null)}
              className="cb-btn cb-btn-sm disabled:opacity-50"
            >
              <Plus size={13} aria-hidden="true" />
              New Chat
            </button>
          )}
          <button type="button" onClick={() => onGo("dashboard")} className="cb-btn cb-btn-sm">
            Back to Dashboard
          </button>
        </div>
      </div>

      {chatErr && (
        <div className="cb-pane flex items-center gap-2 border border-[var(--cb-down)] px-4 py-2.5 text-[13px] text-[var(--cb-down)]" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          <span className="min-w-0 break-words">{chatErr}</span>
        </div>
      )}

      <Land i={0} className="cb-pane relative flex h-[calc(100dvh-230px)] min-h-[440px] min-w-0 flex-1 flex-col overflow-hidden lg:h-auto lg:min-h-0" label="Vendora AI chat">
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div ref={scrollRef} onScroll={handleScroll} className="cb-scroll min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-5 max-sm:p-3.5">
            <div ref={listRef} className="flex min-w-0 flex-col gap-3">
              {messages.length === 0 && (
                <div className="flex min-w-0 justify-start">
                  <div className="min-w-0 max-w-[min(680px,88%)] max-sm:max-w-[94%] rounded-[18px] rounded-bl-[6px] bg-[var(--cb-surface)] px-4 py-3 text-[13.5px] leading-relaxed shadow-[inset_0_0_0_1px_var(--cb-line)]">
                    <p className="cb-faint mb-1 text-[11px] font-semibold uppercase tracking-[0.05em]">Vendora AI</p>
                    <p>Connected to Vendora AI for {displayStore}. Ask to check stock, manage orders, inspect returns/complaints, or run daily summaries.</p>
                  </div>
                </div>
              )}
              {messages.map((m) => {
                const isUser = m.role === "user";
                return (
                  <div key={m.id} className={`flex w-full min-w-0 ${isUser ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`min-w-0 max-w-[min(760px,88%)] overflow-hidden px-4 py-3 text-[13.5px] leading-relaxed max-sm:max-w-[94%] ${
                        isUser
                          ? "rounded-[18px] rounded-br-[6px] bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                          : "rounded-[18px] rounded-bl-[6px] bg-[var(--cb-surface)] text-[var(--cb-text)] shadow-[inset_0_0_0_1px_var(--cb-line)]"
                      }`}
                    >
                      {!isUser && <p className="cb-faint mb-1.5 text-[11px] font-semibold uppercase tracking-[0.05em]">Vendora AI</p>}
                      {isUser ? (
                        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{m.text}</p>
                      ) : (
                        <div className="min-w-0 max-w-full [overflow-wrap:anywhere] [&_.overflow-x-auto]:cb-scroll [&_.overflow-x-auto]:max-w-full [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
                          <MarkdownContent content={m.text} />
                        </div>
                      )}
                      {m.steps?.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {m.steps.map((s, idx) => (
                            <span key={idx} className="cb-well cb-faint max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-semibold">{s.name}: {s.summary}</span>
                          ))}
                        </div>
                      )}
                      {m.pendingApproval && isAdmin && (
                        <div className="cb-well mt-2.5 grid gap-2 rounded-[12px] p-2.5 text-xs">
                          <span className="font-semibold">Approval required: {m.pendingApproval.kind}</span>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => handleChatApproval(m.pendingApproval.id, "approve")} className="cb-btn cb-btn-ink cb-btn-sm">Approve</button>
                            <button type="button" onClick={() => handleChatApproval(m.pendingApproval.id, "reject")} className="cb-btn cb-btn-sm text-[var(--cb-down)]">Reject</button>
                          </div>
                        </div>
                      )}
                      {m.paymentRequest && (
                        <div className="cb-well mt-2.5 rounded-[12px] p-2.5 text-xs">
                          Payment requested: <b>{money2(m.paymentRequest.amount)}</b> ({m.paymentRequest.currency || "INR"}) · Order {shortOrderId(m.paymentRequest.orderId)}
                        </div>
                      )}
                      {m.attachments?.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {m.attachments.map((att, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => att.url?.includes("/invoices/") && downloadAndSaveInvoice(att.url.split("/").pop())}
                              className="cb-btn cb-btn-sm"
                            >
                              <Download size={13} aria-hidden="true" />
                              {att.label || "Download"}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {sending && (
                <div className="flex min-w-0 justify-start">
                  <div className="rounded-[18px] rounded-bl-[6px] bg-[var(--cb-surface)] px-4 py-2.5 text-xs cb-muted shadow-[inset_0_0_0_1px_var(--cb-line)]">
                    Running agent workflow...
                  </div>
                </div>
              )}
            </div>
          </div>

          <AnimatePresence>
            {isScrolledUp && messages.length > 0 && (
              <motion.button
                type="button"
                onClick={() => scrollToBottom(false)}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2 }}
                className="cb-float absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-[var(--cb-shadow-lift)]"
                aria-label="Scroll to latest message"
              >
                <ArrowDown size={13} aria-hidden="true" />
                Jump to latest
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <div className="border-t border-[var(--cb-line)] bg-[var(--cb-surface-2)] p-4 max-sm:p-3.5">
          <div className="cb-noscroll mb-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CHAT_PROMPTS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                onClick={() => sendMessage(chip)}
                className="cb-btn cb-btn-sm !h-7 flex-none whitespace-nowrap !px-2.5 text-xs disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>

          <BorderBeam
            size="md"
            theme={theme === "dark" ? "dark" : "light"}
            colorVariant={beamVariant}
            borderRadius={20}
            active
            strength={1}
            brightness={theme === "dark" ? 1.55 : 1.95}
            saturation={1.65}
            glowSize={1.3}
            className="w-full"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(draft);
              }}
              className="relative w-full overflow-hidden rounded-[20px] bg-[var(--cb-surface)] p-2.5 shadow-[inset_0_0_0_1px_var(--cb-line-2)]"
            >
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="inline-flex h-6 items-center gap-1.5 rounded-full bg-[var(--cb-well)] px-2.5 text-[11.5px] font-semibold text-[var(--cb-muted)] shadow-[inset_0_0_0_1px_var(--cb-line)]"
                    title={`Context: ${displayStore}`}
                  >
                    <AtSign size={13} aria-hidden="true" />
                    <span className="max-w-[180px] truncate">{displayStore}</span>
                  </span>
                  <span className="cb-faint hidden text-[11px] sm:inline">
                    Enter to send · Shift+Enter for new line
                  </span>
                </div>

                <label htmlFor="cb-chat-input" className="sr-only">Message Vendora AI</label>
                <textarea
                  ref={textareaRef}
                  id="cb-chat-input"
                  rows={2}
                  value={draft}
                  onChange={(e) => {
                    speech.clearError();
                    setDraft(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent?.isComposing) {
                      e.preventDefault();
                      sendMessage(draft);
                    }
                  }}
                  disabled={sending}
                  placeholder={`Message Vendora AI for ${displayStore}...`}
                  className="cb-scroll min-h-[44px] max-h-[136px] w-full resize-none bg-transparent px-1 py-0.5 text-[13.5px] leading-[1.45] text-[var(--cb-text)] outline-none placeholder:text-[var(--cb-faint)] disabled:opacity-60"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  {speech.error ? (
                    <span role="alert" className="text-[11px] font-semibold text-[var(--cb-down)]">{speech.error}</span>
                  ) : speech.listening ? (
                    <span role="status" className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--cb-down)]">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--cb-down)]" aria-hidden="true" />
                      Listening ({speech.lang})… tap mic to stop
                    </span>
                  ) : (
                    <span className="cb-faint text-[11px]">Voice or text</span>
                  )}

                  <div className="ml-auto flex items-center gap-1.5">
                    {speech.supported ? (
                      <select
                        aria-label="Voice input language"
                        value={speech.lang}
                        disabled={sending}
                        onChange={(e) => {
                          if (speech.listening) speech.stopListening();
                          speech.setLang(e.target.value);
                        }}
                        className="h-8 rounded-full bg-[var(--cb-well)] px-2 text-[11px] font-semibold text-[var(--cb-muted)] shadow-[inset_0_0_0_1px_var(--cb-line)] outline-none disabled:opacity-50"
                      >
                        {SPEECH_LANGUAGES.map((opt) => (
                          <option key={opt.code} value={opt.code}>{opt.label}</option>
                        ))}
                      </select>
                    ) : null}

                    <button
                      type="button"
                      disabled={sending || !speech.supported}
                      onClick={() => speech.toggleListening(draft)}
                      aria-pressed={speech.listening}
                      aria-label={
                        !speech.supported
                          ? "Voice input unavailable in this browser"
                          : speech.listening
                          ? "Stop voice input"
                          : "Start voice input"
                      }
                      title={
                        !speech.supported
                          ? "Voice input uses Chrome Web Speech API (try Chrome, Edge, or Safari)"
                          : speech.listening
                          ? "Stop voice input"
                          : "Speak your message"
                      }
                      className={`grid h-8 w-8 flex-none place-items-center rounded-full shadow-[inset_0_0_0_1px_var(--cb-line)] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                        speech.listening
                          ? "bg-[var(--cb-down-soft)] text-[var(--cb-down)]"
                          : "bg-[var(--cb-well)] text-[var(--cb-muted)] hover:text-[var(--cb-text)]"
                      }`}
                    >
                      {speech.listening ? <MicOff size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
                    </button>

                    <button
                      type="submit"
                      disabled={sending || !draft.trim()}
                      aria-label={sending ? "Sending message" : "Send message"}
                      className="grid h-8 w-8 flex-none place-items-center rounded-full bg-[var(--cb-pill)] text-[var(--cb-on-pill)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowUp size={15} aria-hidden="true" className={sending ? "animate-pulse" : ""} />
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </BorderBeam>
        </div>
      </Land>
    </div>
  );
}

function AuthGateCard({ signInWithEmail }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const onSubmit = async (e) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await signInWithEmail({ email: email.trim(), password });
    } catch (error) {
      setErr(toErrorInfo(error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="cb-pane w-full max-w-[420px] p-6">
        <div className="mb-5 flex items-center gap-2.5">
          <Logo className="h-6 w-6 flex-none" />
          <div>
            <b className="block text-[17px] font-bold tracking-[-0.02em]">Vendora AI</b>
            <small className="cb-muted text-xs">Sign in to load live database workspace</small>
          </div>
        </div>
        <form onSubmit={onSubmit} className="grid gap-3.5">
          {err && <p className="text-[12.5px] font-semibold text-[var(--cb-down)]">{err}</p>}
          <Field label="Email">
            <input className={INPUT} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@vendora.ai" required autoComplete="email" />
          </Field>
          <Field label="Password">
            <input className={INPUT} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required autoComplete="current-password" />
          </Field>
          <button type="submit" disabled={busy} className="cb-btn cb-btn-ink mt-1 w-full disabled:opacity-50">
            {busy ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <p className="cb-faint mt-4 text-center text-xs">
          Need Google OAuth or customer registration? Use <a href="/login" className="font-semibold underline text-[var(--cb-text)]">/login</a>
        </p>
      </div>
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
  storeName: storeProp = "Vendora AI",
  ownerName: ownerProp = "Owner",
  palette: paletteProp = "mono",
  theme: themeProp = "light",
  className = "",
}) {
  const router = useRouter();
  const { status: authStatus, user, role, signInWithEmail, signOut } = useAuth();
  const isAdmin = role === "admin";
  const reduce = useReducedMotion();

  useEffect(() => {
    if (authStatus === "authenticated" && user && !isAdmin) {
      router.replace("/chat");
    }
  }, [authStatus, user, isAdmin, router]);
  const rootRef = useRef(null);
  const mainRef = useRef(null);
  const [theme, setTheme] = useState(themeProp);
  const [palette, setPalette] = useState(paletteProp);
  const [customOwner, setCustomOwner] = useState(null);
  const ownerName = customOwner ?? user?.name ?? ownerProp;
  const storeName = user?.businessName ?? storeProp;

  const [view, setView] = useState("dashboard");
  const [accountId, setAccountId] = useState("admin");
  const [customers, setCustomers] = useState([]);
  const [analyticsState, setAnalyticsState] = useState({ loading: true, data: null, error: null });
  const [ordersState, setOrdersState] = useState({ loading: true, items: [], error: null });
  const [productsState, setProductsState] = useState({ loading: true, items: [], error: null });
  const [complaintsState, setComplaintsState] = useState({ loading: true, items: [], error: null });
  const [returnsState, setReturnsState] = useState({ loading: true, items: [], error: null });
  const [notices, setNotices] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [soundMuted, setSoundMuted] = useState(() => isNotificationSoundMuted());
  const [reloadTick, setReloadTick] = useState(0);
  const knownNotifIdsRef = useRef(new Set());
  const notifInitRef = useRef(false);
  const liveRefreshTimerRef = useRef(null);

  const [openOrder, setOpenOrder] = useState(null);
  const [bell, setBell] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [moreSheet, setMoreSheet] = useState(false);
  const closeSheet = useCallback(() => setMoreSheet(false), []);

  const toast = useCallback((text) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const reloadAll = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  const scheduleLiveRefresh = useCallback(() => {
    if (liveRefreshTimerRef.current) {
      window.clearTimeout(liveRefreshTimerRef.current);
    }
    liveRefreshTimerRef.current = window.setTimeout(() => {
      setReloadTick((t) => t + 1);
    }, 450);
  }, []);

  const accounts = useMemo(() => {
    if (!isAdmin) {
      return [{
        id: user?.id || "customer",
        label: user?.businessName || user?.name || "Customer",
        badge: "Customer",
        storeName: user?.businessName || storeName,
        subtitle: user?.email || "Customer account",
        ownerName: user?.name || ownerName,
      }];
    }
    return [
      {
        id: "admin",
        label: "Admin",
        badge: "Owner",
        storeName,
        subtitle: "All businesses · Admin console",
        ownerName,
      },
      ...customers.map((c) => ({
        id: c.id,
        label: c.businessName,
        badge: "Customer",
        storeName: c.businessName,
        subtitle: c.email || c.ownerName || "Customer business",
        ownerName: c.ownerName,
      })),
    ];
  }, [isAdmin, user, storeName, ownerName, customers]);

  const effectiveAccountId = useMemo(() => {
    if (!isAdmin) return user?.id || "customer";
    return accounts.some((a) => a.id === accountId) ? accountId : "admin";
  }, [isAdmin, user, accounts, accountId]);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === effectiveAccountId) ?? accounts[0],
    [accounts, effectiveAccountId],
  );

  // Load customer list for Admin account switcher whenever auth/reload changes
  useEffect(() => {
    if (authStatus !== "authenticated" || !isAdmin) return undefined;
    let cancelled = false;
    getAdminCustomers()
      .then((list) => { if (!cancelled && Array.isArray(list)) setCustomers(list); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [authStatus, isAdmin, reloadTick]);

  // Fetch scoped business data whenever authenticated user, selected account, or reloadTick changes
  useEffect(() => {
    if (authStatus !== "authenticated" || !user?.id) return undefined;
    let cancelled = false;
    const scopedUserId = isAdmin && effectiveAccountId !== "admin" ? effectiveAccountId : null;

    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      if (isAdmin) {
        const [anRes, ordRes, prodRes, cmpRes, retRes, notifRes] = await Promise.allSettled([
          getCorbelAnalytics({ userId: scopedUserId }),
          getAdminOrders({ userId: scopedUserId || "", limit: 200 }),
          getAdminProducts(),
          getAdminComplaints({ userId: scopedUserId }),
          getAdminReturns({ userId: scopedUserId }),
          getNotifications({ limit: 200 }),
        ]);
        if (cancelled) return;

        setAnalyticsState(
          anRes.status === "fulfilled"
            ? { loading: false, data: anRes.value, error: null }
            : { loading: false, data: null, error: anRes.reason },
        );
        setOrdersState(
          ordRes.status === "fulfilled"
            ? { loading: false, items: Array.isArray(ordRes.value) ? ordRes.value : [], error: null }
            : { loading: false, items: [], error: ordRes.reason },
        );
        setProductsState(
          prodRes.status === "fulfilled"
            ? { loading: false, items: Array.isArray(prodRes.value) ? prodRes.value : [], error: null }
            : { loading: false, items: [], error: prodRes.reason },
        );
        setComplaintsState(
          cmpRes.status === "fulfilled"
            ? { loading: false, items: Array.isArray(cmpRes.value) ? cmpRes.value : [], error: null }
            : { loading: false, items: [], error: cmpRes.reason },
        );
        setReturnsState(
          retRes.status === "fulfilled"
            ? { loading: false, items: Array.isArray(retRes.value) ? retRes.value : [], error: null }
            : { loading: false, items: [], error: retRes.reason },
        );

        if (notifRes.status === "fulfilled") {
          const rows = Array.isArray(notifRes.value?.notifications) ? notifRes.value.notifications : [];
          if (notifInitRef.current) {
            const incoming = rows.filter(
              (n) => n?.id && !n.readAt && !knownNotifIdsRef.current.has(n.id),
            );
            if (incoming.length > 0) {
              playNotificationChime();
              toast(incoming[0].title || "New notification");
            }
          }
          for (const n of rows) {
            if (n?.id) knownNotifIdsRef.current.add(n.id);
          }
          notifInitRef.current = true;
          setNotices(rows);
          setUnreadCount(Number(notifRes.value?.unreadCount ?? rows.filter((n) => !n.readAt).length));
        }
      } else {
        const [ordRes, prodRes, notifRes] = await Promise.allSettled([
          getOrders(),
          getProducts(""),
          getNotifications({ limit: 200 }),
        ]);
        if (cancelled) return;
        const ordersList = ordRes.status === "fulfilled" && Array.isArray(ordRes.value) ? ordRes.value : [];
        setOrdersState(
          ordRes.status === "fulfilled"
            ? { loading: false, items: ordersList, error: null }
            : { loading: false, items: [], error: ordRes.reason },
        );
        setProductsState(
          prodRes.status === "fulfilled"
            ? { loading: false, items: Array.isArray(prodRes.value) ? prodRes.value : [], error: null }
            : { loading: false, items: [], error: prodRes.reason },
        );
        setAnalyticsState({
          loading: false,
          data: null,
          error: new Error("Analytics summary endpoint is restricted to admin accounts."),
        });
        setComplaintsState({ loading: false, items: [], error: new Error("Admin access required for all-customer complaints.") });
        setReturnsState({ loading: false, items: [], error: new Error("Admin access required for returns management.") });
        if (notifRes.status === "fulfilled") {
          const rows = Array.isArray(notifRes.value?.notifications) ? notifRes.value.notifications : [];
          for (const n of rows) {
            if (n?.id) knownNotifIdsRef.current.add(n.id);
          }
          notifInitRef.current = true;
          setNotices(rows);
          setUnreadCount(Number(notifRes.value?.unreadCount ?? rows.filter((n) => !n.readAt).length));
        } else {
          setNotices([]);
          setUnreadCount(0);
        }
      }
    }, 0);

    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [authStatus, user?.id, isAdmin, effectiveAccountId, reloadTick, toast]);

  // Real-time SSE (audit + notifications + Supabase db_change), focus sync, and periodic DB sync
  useEffect(() => {
    if (authStatus !== "authenticated" || !user?.id) return undefined;
    let active = true;
    let sseOpenedOnce = false;
    let lastFocusRefreshAt = 0;
    installAudioUnlock();

    const formatNotifToast = (notif) => {
      const title = notif?.title || "New update";
      const body = notif?.body ? ` — ${notif.body}` : "";
      return `${title}${body}`;
    };

    const pollTimer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      scheduleLiveRefresh();
    }, 10_000);

    const handleVisibilityOrFocus = () => {
      if (!active) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastFocusRefreshAt < 3000) return;
      lastFocusRefreshAt = now;
      scheduleLiveRefresh();
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleVisibilityOrFocus);
    }

    let unsubscribeSse = () => {};
    if (isAdmin) {
      unsubscribeSse = subscribeAdminEvents({
        onOpen: () => {
          if (!active) return;
          if (sseOpenedOnce) {
            scheduleLiveRefresh();
          }
          sseOpenedOnce = true;
        },
        onDbChange: () => {
          if (!active) return;
          scheduleLiveRefresh();
        },
        onNotification: (notif) => {
          if (!active || !notif?.id) return;
          const isNew = !knownNotifIdsRef.current.has(notif.id);
          knownNotifIdsRef.current.add(notif.id);
          if (isNew && !notif.readAt) {
            playNotificationChime();
            toast(formatNotifToast(notif));
          }
          setNotices((prev) => {
            if (prev.some((n) => n.id === notif.id)) return prev;
            return [notif, ...prev];
          });
          if (isNew && !notif.readAt) {
            setUnreadCount((c) => c + 1);
          }
          scheduleLiveRefresh();
        },
        onEvent: (ev) => {
          if (!active || !ev?.action) return;
          if (/^(order|payment|complaint|return|approval|product|restock|tool:|admin:|auth:signup|auth:google_login|alert:|daily_summary:|invoice:|db:)/.test(String(ev.action))) {
            scheduleLiveRefresh();
          }
        },
      });
    }

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleVisibilityOrFocus);
      }
      if (liveRefreshTimerRef.current) window.clearTimeout(liveRefreshTimerRef.current);
      unsubscribeSse();
    };
  }, [authStatus, user?.id, isAdmin, toast, scheduleLiveRefresh]);

  const handleAccountChange = useCallback((nextId) => {
    setAccountId(nextId);
    setOpenOrder(null);
    setAnalyticsState((s) => ({ ...s, loading: true, data: null, error: null }));
    setOrdersState((s) => ({ ...s, loading: true, items: [], error: null }));
    setComplaintsState((s) => ({ ...s, loading: true, items: [], error: null }));
    setReturnsState((s) => ({ ...s, loading: true, items: [], error: null }));
    const nextAcc = accounts.find((a) => a.id === nextId);
    if (nextAcc) toast(`Switched to ${nextAcc.label}`);
  }, [accounts, toast]);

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
    }).catch(() => {});
  }, [theme, reduce]);
  const toggleTheme = useCallback((btn) => setThemeTo(theme === "dark" ? "light" : "dark", btn), [setThemeTo, theme]);

  const handleAdvanceOrderStatus = async (orderId, nextStatus) => {
    try {
      await updateAdminOrderStatus(orderId, { status: nextStatus });
      toast(`Order ${shortOrderId(orderId)} marked as ${ORDER_STATUS_LABEL[nextStatus]?.toLowerCase() || nextStatus}`);
      reloadAll();
    } catch (error) {
      toast(toErrorInfo(error).message);
    }
  };

  const handleSimulateOrderPayment = async (orderId) => {
    try {
      const res = await simulateAdminOrderPayment(orderId);
      toast(`Simulated test payment for ${shortOrderId(orderId)}${res?.invoiceNumber ? ` · ${res.invoiceNumber}` : ""}`);
      reloadAll();
    } catch (error) {
      toast(toErrorInfo(error).message);
    }
  };

  const handleDeleteOrder = async (orderId) => {
    try {
      const res = await deleteAdminOrder(orderId);
      setOpenOrder(null);
      toast(res?.message || `Updated order ${shortOrderId(orderId)}`);
      reloadAll();
    } catch (error) {
      toast(toErrorInfo(error).message);
    }
  };

  const handleDownloadInvoice = async (orderId) => {
    try {
      await downloadAndSaveInvoice(orderId);
      toast(`Downloaded invoice for ${shortOrderId(orderId)}`);
    } catch (error) {
      toast(toErrorInfo(error).message);
    }
  };

  const handleProductMutate = async (action) => {
    if (action.kind === "create") {
      await createAdminProduct(action.payload);
      toast(`Created product "${action.payload.name}"`);
    } else if (action.kind === "update") {
      await updateAdminProduct(action.id, action.payload);
      toast(`Updated product "${action.payload.name}"`);
    } else if (action.kind === "restock") {
      const res = await restockProduct({ productId: action.id, quantity: action.quantity });
      toast(`Restocked ${res.name} (+${action.quantity})`);
    } else if (action.kind === "delete") {
      await deleteAdminProduct(action.id);
      toast(`Removed "${action.name}"`);
    }
    reloadAll();
  };

  const handleReplyComplaint = async (complaintId, message) => {
    await replyToComplaint(complaintId, { message });
    toast("Complaint reply saved");
    reloadAll();
  };

  const handleDeleteComplaint = async (complaintId) => {
    await deleteAdminComplaint(complaintId);
    toast("Complaint deleted from active list");
    reloadAll();
  };

  const handleDecideApproval = async (approvalId, decisionPayload) => {
    await decideApproval(approvalId, decisionPayload);
    toast(`Return ${decisionPayload.decision === "approve" ? "approved" : "rejected"}`);
    reloadAll();
  };

  const handleDeleteReturn = async (returnId) => {
    await deleteAdminReturn(returnId);
    toast("Return record deleted from active list");
    reloadAll();
  };

  useEffect(() => {
    if (!bell) return;
    const onKey = (e) => { if (e.key === "Escape") setBell(false); };
    const onDown = (e) => { if (!e.target.closest("[data-cb-bell]")) setBell(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onDown); };
  }, [bell]);

  const displayOwnerName = activeAccount?.ownerName ?? ownerName;
  const totalOrders = ordersState.items.length;
  const me = { initials: initialsOf(displayOwnerName), name: displayOwnerName, hue: effectiveAccountId === "admin" ? 206 : hueFromStr(displayOwnerName) };
  const unreadN = unreadCount;

  const notificationIconFor = (type) => {
    const t = String(type || "").toLowerCase();
    if (t.includes("stock")) return TriangleAlert;
    if (t.includes("approval") || t.includes("return") || t.includes("refund")) return RotateCcw;
    if (t.includes("complaint")) return MessageSquareWarning;
    if (t.includes("order") || t.includes("payment")) return ShoppingCart;
    return Bell;
  };

  const handleSelectNotice = async (item) => {
    if (item?.id) {
      setNotices((prev) => prev.filter((n) => n.id !== item.id));
      if (!item.readAt) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      markNotificationRead(item.id).catch(() => {});
    }
    setBell(false);
    const link = String(item?.link || "");
    if (link.startsWith("/approvals") || link.includes("returns")) go("returns");
    else if (link.startsWith("/orders")) go("orders");
    else if (link.includes("complaints")) go("complaints");
    else if (link.includes("products") || String(item?.type || "").includes("stock")) go("products");
    else if (link && link !== "/dashboard") router.push(link);
  };

  const handleDismissNotice = async (item, e) => {
    e?.stopPropagation();
    if (!item?.id) return;
    setNotices((prev) => prev.filter((n) => n.id !== item.id));
    if (!item.readAt) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      await markNotificationRead(item.id);
    } catch {
      // ignore cleanly
    }
  };

  const handleMarkAllNoticesRead = async () => {
    setNotices([]);
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
      toast("Cleared all notifications");
    } catch (error) {
      toast(toErrorInfo(error).message);
    }
  };

  const curTab = tabOf(view);
  const tabItems = TABS.map((id) => ({
    id,
    label: PAGES[id].label,
    count: id === "orders" && totalOrders > 0 ? totalOrders : undefined,
  }));
  const fillView = view === "dashboard" || view === "chat";

  const inSheet = view === "products" || view === "complaints" || view === "returns" || view === "settings";
  const dockBtns = [
    { id: "dashboard", label: "Dashboard", icon: LayoutGrid, current: view === "dashboard" || view === "products" || view === "complaints" || view === "returns" },
    { id: "chat", label: "Chat", icon: MessageSquare, current: view === "chat" },
    { id: "orders", label: "Orders", icon: ShoppingCart, count: totalOrders, current: view === "orders", className: "lg:hidden" },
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

  if (authStatus === "loading") {
    return (
      <div ref={rootRef} data-theme={theme} data-palette={palette} className={`cb relative isolate min-h-screen w-full ${className}`}>
        <style>{STYLE}</style>
        <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true"><i /><i /><i /></div>
        <div className="grid min-h-screen place-items-center p-4"><LoadingPane label="Checking authentication session..." /></div>
      </div>
    );
  }

  if (authStatus !== "authenticated" || !user) {
    return (
      <div ref={rootRef} data-theme={theme} data-palette={palette} className={`cb relative isolate min-h-screen w-full ${className}`}>
        <style>{STYLE}</style>
        <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true"><i /><i /><i /></div>
        <AuthGateCard signInWithEmail={signInWithEmail} />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div ref={rootRef} data-theme={theme} data-palette={palette} className={`cb relative isolate min-h-screen w-full ${className}`}>
        <style>{STYLE}</style>
        <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true"><i /><i /><i /></div>
        <div className="grid min-h-screen place-items-center p-4"><LoadingPane label="Redirecting to Vendora AI..." /></div>
      </div>
    );
  }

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
          {/* dock */}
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
                      <div className="flex items-center justify-between gap-2 border-b border-[var(--cb-line)] px-4 py-3.5">
                        <b className="text-sm font-bold">Notifications {unreadN > 0 ? `(${unreadN})` : ""}</b>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextMuted = !soundMuted;
                              setSoundMuted(nextMuted);
                              setNotificationSoundMuted(nextMuted);
                              if (!nextMuted) {
                                playNotificationChime({ force: true });
                              }
                            }}
                            title={soundMuted ? "Unmute chime sound" : "Mute chime sound"}
                            aria-label={soundMuted ? "Unmute notification sound" : "Mute notification sound"}
                            className="cb-muted inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs font-semibold hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
                          >
                            {soundMuted ? <VolumeX size={13} aria-hidden="true" /> : <Volume2 size={13} aria-hidden="true" />}
                            <span>{soundMuted ? "Muted" : "Ting"}</span>
                          </button>
                          {notices.length > 0 && (
                            <button type="button" className="text-[12.5px] font-semibold text-[var(--cb-primary-ink)] hover:underline" onClick={handleMarkAllNoticesRead}>Mark all read</button>
                          )}
                        </div>
                      </div>
                      <ul className="cb-scroll m-0 max-h-[380px] list-none overflow-y-auto p-0">
                        {notices.length === 0 ? (
                          <li className="cb-muted px-4 py-6 text-center text-xs">No recent alerts or pending notifications.</li>
                        ) : notices.map((n, i) => {
                          const on = !n.readAt;
                          const IconComp = notificationIconFor(n.type);
                          return (
                            <motion.li key={n.id} className={`flex items-start border-b border-[var(--cb-line)] last:border-b-0 ${on ? "bg-[color-mix(in_srgb,var(--cb-primary-soft)_55%,transparent)]" : ""}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03, duration: 0.35 }}>
                              <button
                                type="button"
                                onClick={() => handleSelectNotice(n)}
                                className="flex min-w-0 flex-1 gap-[11px] px-4 py-3 text-left transition-colors hover:bg-[var(--cb-surface-2)]"
                              >
                                <span className="cb-well grid h-8 w-8 flex-none place-items-center rounded-full text-[var(--cb-primary)]"><IconComp size={16} aria-hidden="true" /></span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-start justify-between gap-2">
                                    <b className="block text-[13px] font-semibold leading-snug">{n.title || n.text || "Notification"}</b>
                                    {on && <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-[var(--cb-primary)]" aria-label="Unread" />}
                                  </span>
                                  {n.body && <p className="cb-muted mt-0.5 line-clamp-2 text-[12px] leading-snug">{n.body}</p>}
                                  <small className="cb-faint mt-0.5 block text-[11px]">{relTimeIso(n.createdAt || n.at)}{on ? " · new" : ""}</small>
                                </span>
                              </button>
                              <button
                                type="button"
                                aria-label={`Mark read and delete notification ${n.title || ""}`}
                                title="Mark read & delete"
                                onClick={(e) => handleDismissNotice(n, e)}
                                className="cb-faint mr-2 mt-2.5 grid h-7 w-7 flex-none place-items-center rounded-full transition-colors hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
                              >
                                <X size={13} aria-hidden="true" />
                              </button>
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
            <button type="button" onClick={() => go("dashboard")} className="inline-flex min-w-0 items-center gap-2.5 rounded-[14px] text-left" aria-label="Vendora AI: dashboard">
              <Logo className="h-6 w-6 flex-none" />
              <span className="grid min-w-0 leading-[1.2]">
                <b className="truncate text-[17px] font-bold tracking-[-0.02em] max-md:text-[15px]">Vendora AI</b>
                <small className="cb-muted whitespace-nowrap text-xs max-xl:hidden">Operations Workspace</small>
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
              <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--cb-glass-2)] p-0.5 shadow-[inset_0_0_0_1px_var(--cb-rim)]" title={`${me.name} (${role})`}><Avatar m={me} size={38} /><span className="sr-only">Signed in as {me.name}</span></span>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  window.location.replace("/landing/index.html");
                }}
                aria-label="Sign out"
                title="Sign out"
                className="cb-btn cb-btn-sm !h-9 !px-2.5"
              >
                <LogOut size={15} aria-hidden="true" />
              </button>
            </div>
          </motion.header>

          <main ref={mainRef} className={`cb-scroll min-w-0 flex-1 px-4 pb-[120px] sm:px-6 lg:overflow-y-auto lg:pb-7 lg:pl-[104px] lg:pr-7 ${fillView ? "lg:flex lg:flex-col" : ""}`}>
            <div className="mb-5 flex min-h-12 flex-wrap items-center gap-x-[clamp(20px,2.4vw,36px)] gap-y-3 max-md:mb-4">
              <RiseTitle key={view} text={TITLES[view]} />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={view} className={fillView ? "flex flex-col lg:min-h-0 lg:flex-1" : undefined} exit={{ opacity: 0, y: -8, transition: { duration: 0.2 } }}>
                {view === "dashboard" && (
                  <DashboardView
                    storeName={storeName}
                    accounts={accounts}
                    activeAccount={activeAccount}
                    onAccountChange={handleAccountChange}
                    analyticsState={analyticsState}
                    onRetryAnalytics={reloadAll}
                    onGo={go}
                    toast={toast}
                  />
                )}
                {view === "chat" && (
                  <ChatView
                    account={activeAccount}
                    storeName={storeName}
                    ownerName={displayOwnerName}
                    isAdmin={isAdmin}
                    theme={theme}
                    palette={palette}
                    onGo={go}
                    onRefreshAfterChat={reloadAll}
                    toast={toast}
                  />
                )}
                {view === "orders" && (
                  <OrdersView
                    ordersState={ordersState}
                    onOpen={setOpenOrder}
                    onRetry={reloadAll}
                  />
                )}
                {view === "products" && (
                  <ProductsView
                    productsState={productsState}
                    isAdmin={isAdmin}
                    onRetry={reloadAll}
                    onMutate={handleProductMutate}
                  />
                )}
                {view === "complaints" && (
                  <ComplaintsView
                    complaintsState={complaintsState}
                    isAdmin={isAdmin}
                    onRetry={reloadAll}
                    onReply={handleReplyComplaint}
                    onDelete={handleDeleteComplaint}
                  />
                )}
                {view === "returns" && (
                  <ReturnsView
                    returnsState={returnsState}
                    isAdmin={isAdmin}
                    onRetry={reloadAll}
                    onDecideApproval={handleDecideApproval}
                    onDelete={handleDeleteReturn}
                  />
                )}
                {view === "settings" && (
                  <SettingsView
                    theme={theme}
                    palette={palette}
                    onTheme={setThemeTo}
                    onPalette={setPalette}
                    owner={ownerName}
                    store={storeName}
                    onSave={({ name }) => setCustomOwner(name)}
                    toast={toast}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        <AnimatePresence>
          {moreSheet && <MoreSheet view={view} onGo={go} onClose={closeSheet} />}
        </AnimatePresence>

        <OrderSheet
          order={ordersState.items.find((o) => o.id === openOrder) ?? null}
          isAdmin={isAdmin}
          onClose={() => setOpenOrder(null)}
          onAdvanceStatus={handleAdvanceOrderStatus}
          onSimulatePayment={handleSimulateOrderPayment}
          onDeleteOrder={handleDeleteOrder}
          onDownloadInvoice={handleDownloadInvoice}
          toast={toast}
        />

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
