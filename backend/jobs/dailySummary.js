import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cron from "node-cron";
import { computeDailySummary } from "../analytics/analyticsService.js";
import { logEvent } from "../audit/logger.js";
import { env } from "../config/env.js";
import supabase from "../db/db.js";
import { runExternal } from "../db/query.js";
import { notifyAdmin } from "../notifications/notify.js";
import { AppError } from "../middleware/error.middleware.js";
import { getIstDateRange, getTodayIstDate } from "../utils/istDate.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FALLBACK_FILE = path.resolve(
  __dirname,
  "../logs/daily_summaries_fallback.json",
);

let summaryTableAvailable = null;
let cronTask = null;

function isMissingTable(error) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /schema cache|does not exist|daily_summaries/i.test(error.message || "")
  );
}

async function readFallback() {
  try {
    const raw = await fs.readFile(FALLBACK_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeFallback(map) {
  await fs.mkdir(path.dirname(FALLBACK_FILE), { recursive: true });
  await fs.writeFile(FALLBACK_FILE, JSON.stringify(map, null, 2), "utf8");
}

/**
 * Compute and idempotently upsert a daily summary row (1 row per IST date),
 * log an audit event, and notify the store owner.
 */
export async function generateDailySummary({
  date = null,
  actor = "system",
  skipNotify = false,
} = {}) {
  const targetDate = date || getTodayIstDate();
  const summary = await computeDailySummary({ date: targetDate });
  const generatedAt = new Date().toISOString();

  if (summaryTableAvailable !== false) {
    const res = await runExternal(
      () =>
        supabase
          .from("daily_summaries")
          .upsert(
            {
              date: summary.date,
              data: summary,
              generated_at: generatedAt,
            },
            { onConflict: "date" },
          )
          .select("*")
          .single(),
      { label: "supabase:upsert_daily_summary" },
    );

    if (!res.error && res.data) {
      summaryTableAvailable = true;
    } else if (isMissingTable(res.error)) {
      summaryTableAvailable = false;
    } else if (res.error) {
      throw new AppError(502, "DB_ERROR", `Failed to store daily summary: ${res.error.message}`);
    }
  }

  if (summaryTableAvailable === false) {
    const fallback = await readFallback();
    fallback[summary.date] = {
      date: summary.date,
      data: summary,
      generated_at: generatedAt,
    };
    await writeFallback(fallback);
  }

  await logEvent({
    actor,
    role: actor === "system" ? "system" : "admin",
    action: "daily_summary:generate",
    source: "dailySummaryJob",
    input: { date: summary.date },
    output: {
      ordersCount: summary.ordersCount,
      netRevenue: summary.netRevenue,
      unitsSold: summary.unitsSold,
    },
    status: "ok",
  });

  if (!skipNotify) {
    await notifyAdmin("daily_summary_ready", {
      title: `Daily Summary Ready (${summary.date})`,
      body: `${summary.paidOrdersCount} paid orders · Net ₹${summary.netRevenue} · ${summary.unitsSold} units sold`,
      link: `/dashboard?date=${summary.date}`,
    });
  }

  return {
    date: summary.date,
    generatedAt,
    data: summary,
    ...summary,
  };
}

/**
 * List stored daily summaries for an IST date range [from, to].
 */
export async function listDailySummaryHistory({ from, to } = {}) {
  const range = getIstDateRange(from, to, { defaultDays: 30, maxDays: 366 });

  if (summaryTableAvailable !== false) {
    const res = await runExternal(
      () =>
        supabase
          .from("daily_summaries")
          .select("date, data, generated_at")
          .gte("date", range.from)
          .lte("date", range.to)
          .order("date", { ascending: false }),
      { label: "supabase:list_daily_summaries" },
    );
    if (!res.error) {
      summaryTableAvailable = true;
      return (res.data || []).map((r) => ({
        date: r.date,
        generatedAt: r.generated_at,
        data: r.data || {},
      }));
    }
    if (isMissingTable(res.error)) {
      summaryTableAvailable = false;
    } else {
      throw new AppError(502, "DB_ERROR", `Failed to load summary history: ${res.error.message}`);
    }
  }

  const fallback = await readFallback();
  return Object.values(fallback)
    .filter((r) => r.date >= range.from && r.date <= range.to)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((r) => ({
      date: r.date,
      generatedAt: r.generated_at,
      data: r.data || {},
    }));
}

/** Start the IST daily summary cron (call from index.js only, never tests). */
export function startDailySummaryCron() {
  if (cronTask) return cronTask;
  const expr = env.dailySummaryCron || "0 21 * * *";
  if (!cron.validate(expr)) {
    console.error(`[cron] Invalid DAILY_SUMMARY_CRON expression "${expr}", falling back to "0 21 * * *"`);
  }
  const activeExpr = cron.validate(expr) ? expr : "0 21 * * *";

  cronTask = cron.schedule(
    activeExpr,
    () => {
      generateDailySummary({ actor: "system" }).catch((err) => {
        console.error("[cron] dailySummary failed:", err?.message || err);
        logEvent({
          actor: "system",
          role: "system",
          action: "daily_summary:generate",
          source: "dailySummaryJob",
          input: { cron: activeExpr },
          output: { message: err?.message || "Cron execution error" },
          status: "error",
        }).catch(() => {});
      });
    },
    {
      name: "daily-summary-ist",
      timezone: "Asia/Kolkata",
      noOverlap: true,
      unref: true,
    },
  );
  return cronTask;
}

export function stopDailySummaryCron() {
  if (cronTask) {
    cronTask.stop();
    cronTask = null;
  }
}
