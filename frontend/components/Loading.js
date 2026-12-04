"use client";

export default function Loading({ label = "Loading..." }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700"
    >
      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
      <span>{label}</span>
    </div>
  );
}
