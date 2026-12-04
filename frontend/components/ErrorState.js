"use client";

import { toErrorInfo } from "@/lib/api";

export default function ErrorState({ error, onRetry = null }) {
  if (!error) return null;
  const info = toErrorInfo(error);
  const isRateLimit =
    info.code === "RATE_LIMITED" ||
    info.code === "DAILY_QUOTA_EXCEEDED" ||
    error?.status === 429;

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center justify-between gap-3 rounded border px-4 py-3 text-sm ${
        isRateLimit
          ? "border-amber-200 bg-amber-50 text-amber-900"
          : "border-red-200 bg-red-50 text-red-900"
      }`}
    >
      <div>
        <p className="font-medium">
          {isRateLimit
            ? "Too many requests — please pause a moment"
            : `Error (${info.code})`}
        </p>
        <p className={`mt-0.5 ${isRateLimit ? "text-amber-800" : "text-red-700"}`}>
          {info.message}
        </p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className={`rounded border bg-white px-3 py-1.5 text-xs font-medium ${
            isRateLimit
              ? "border-amber-300 text-amber-800 hover:bg-amber-100"
              : "border-red-300 text-red-800 hover:bg-red-100"
          }`}
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}
