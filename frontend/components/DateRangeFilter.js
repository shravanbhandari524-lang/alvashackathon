"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

function getIstToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addIstDays(dateStr, delta) {
  const base = new Date(`${dateStr}T12:00:00.000+05:30`);
  const next = new Date(base.getTime() + delta * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(next);
}

const PRESETS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last7", label: "Last 7 days" },
  { id: "last30", label: "Last 30 days" },
  { id: "month", label: "This month" },
  { id: "custom", label: "Custom" },
];

export function computePresetRange(presetId) {
  const today = getIstToday();
  if (presetId === "today") return { from: today, to: today };
  if (presetId === "yesterday") {
    const y = addIstDays(today, -1);
    return { from: y, to: y };
  }
  if (presetId === "last7") {
    return { from: addIstDays(today, -6), to: today };
  }
  if (presetId === "last30") {
    return { from: addIstDays(today, -29), to: today };
  }
  if (presetId === "month") {
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }
  return { from: "", to: "" };
}

function detectPreset(from, to) {
  if (!from && !to) return "";
  for (const p of PRESETS) {
    if (p.id === "custom") continue;
    const range = computePresetRange(p.id);
    if (range.from === from && range.to === to) return p.id;
  }
  return "custom";
}

function DateRangeFilterInner({
  from = "",
  to = "",
  onChange,
  allowClear = true,
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [customMode, setCustomMode] = useState(false);

  const urlFrom = searchParams?.get("from") || "";
  const urlTo = searchParams?.get("to") || "";

  // Sync URL query params -> parent callback on initial mount if present
  useEffect(() => {
    if ((urlFrom || urlTo) && (urlFrom !== from || urlTo !== to)) {
      onChange?.({ from: urlFrom, to: urlTo });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlFrom, urlTo]);

  function applyRange(nextFrom, nextTo) {
    const params = new URLSearchParams(searchParams?.toString() || "");
    if (nextFrom) params.set("from", nextFrom);
    else params.delete("from");
    if (nextTo) params.set("to", nextTo);
    else params.delete("to");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    onChange?.({ from: nextFrom, to: nextTo });
  }

  const activePreset = customMode ? "custom" : detectPreset(from, to);

  return (
    <div
      role="region"
      aria-label="IST Date range filter"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-3"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-on-surface-variant">
          IST Range:
        </span>
        {PRESETS.map((preset) => {
          const isActive = activePreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                if (preset.id === "custom") {
                  setCustomMode(true);
                  return;
                }
                setCustomMode(false);
                const range = computePresetRange(preset.id);
                applyRange(range.from, range.to);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? "bg-primary-container text-on-primary"
                  : "border border-outline-variant bg-surface-container-low text-on-surface hover:bg-surface-container"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
        {allowClear && (from || to) ? (
          <button
            type="button"
            onClick={() => {
              setCustomMode(false);
              applyRange("", "");
            }}
            className="rounded-lg px-2 py-1 text-xs font-medium text-on-surface-variant hover:text-on-surface hover:underline"
          >
            All dates
          </button>
        ) : null}
      </div>

      {activePreset === "custom" || (from && to) ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-on-surface-variant">
            <span>From</span>
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => {
                setCustomMode(true);
                applyRange(e.target.value, to || e.target.value);
              }}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1 text-xs tabular-nums text-on-surface"
            />
          </label>
          <label className="flex items-center gap-1.5 text-on-surface-variant">
            <span>To</span>
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => {
                setCustomMode(true);
                applyRange(from || e.target.value, e.target.value);
              }}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1 text-xs tabular-nums text-on-surface"
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}

export default function DateRangeFilter(props) {
  return (
    <Suspense
      fallback={
        <div className="h-12 rounded-xl border border-outline-variant bg-surface-container-lowest" />
      }
    >
      <DateRangeFilterInner {...props} />
    </Suspense>
  );
}
