import { AppError } from "../middleware/error.middleware.js";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Return current calendar date in IST (Asia/Kolkata) as YYYY-MM-DD. */
export function getTodayIstDate() {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Add deltaDays to an IST YYYY-MM-DD date string. */
export function addDaysIst(dateStr, deltaDays) {
  if (!DATE_RE.test(String(dateStr || ""))) {
    throw new AppError(400, "VALIDATION_ERROR", "date must be YYYY-MM-DD");
  }
  const base = new Date(`${dateStr}T12:00:00.000+05:30`);
  if (Number.isNaN(base.getTime())) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid date: ${dateStr}`);
  }
  return new Date(base.getTime() + deltaDays * 86_400_000 + IST_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

/** Convert an ISO timestamp string to an IST YYYY-MM-DD date key. */
export function toIstDateKey(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Return inclusive UTC ISO bounds for one IST calendar day. */
export function getIstDayRange(dateStr) {
  const target = dateStr || getTodayIstDate();
  if (!DATE_RE.test(target)) {
    throw new AppError(400, "VALIDATION_ERROR", "date must be YYYY-MM-DD");
  }
  const startDate = new Date(`${target}T00:00:00.000+05:30`);
  if (Number.isNaN(startDate.getTime())) {
    throw new AppError(400, "VALIDATION_ERROR", `Invalid date: ${target}`);
  }
  return {
    date: target,
    start: startDate.toISOString(),
    end: new Date(`${target}T23:59:59.999+05:30`).toISOString(),
  };
}

/**
 * Validate and build an inclusive IST date range [from, to].
 * Defaults to the last `defaultDays` days (inclusive of today).
 */
export function getIstDateRange(fromStr, toStr, { defaultDays = 7, maxDays = 366 } = {}) {
  const today = getTodayIstDate();
  const to = toStr || today;
  const from = fromStr || (toStr ? toStr : addDaysIst(to, -(defaultDays - 1)));

  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    throw new AppError(400, "VALIDATION_ERROR", "from and to must be YYYY-MM-DD dates");
  }
  const startDt = new Date(`${from}T00:00:00.000+05:30`);
  const endDt = new Date(`${to}T23:59:59.999+05:30`);
  if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime())) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid from or to date");
  }
  if (from > to) {
    throw new AppError(400, "VALIDATION_ERROR", "from date must be on or before to date");
  }

  const days = Math.floor((endDt.getTime() - startDt.getTime()) / 86_400_000) + 1;
  if (days > maxDays) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Date range cannot exceed ${maxDays} days`,
    );
  }

  const dates = [];
  for (let i = 0; i < days; i++) {
    dates.push(addDaysIst(from, i));
  }

  return {
    from,
    to,
    start: startDt.toISOString(),
    end: endDt.toISOString(),
    days,
    dates,
  };
}

/** Parse optional filter range when either from or to may be omitted. */
export function parseOptionalIstRange(fromStr, toStr) {
  if (!fromStr && !toStr) return null;
  const from = fromStr || toStr;
  const to = toStr || fromStr;
  return getIstDateRange(from, to, { maxDays: 3660 });
}
