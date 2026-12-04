"use client";

import { toErrorInfo } from "@/lib/api";

export default function ErrorState({ error, onRetry = null }) {
  if (!error) return null;
  const info = toErrorInfo(error);

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
    >
      <div>
        <p className="font-medium">
          Error ({info.code})
        </p>
        <p className="mt-0.5 text-red-700">{info.message}</p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="rounded border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}
