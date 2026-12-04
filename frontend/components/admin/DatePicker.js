"use client";

export default function DatePicker({
  date,
  onChange,
  onRefresh,
  disabled = false,
}) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 sm:flex-row sm:items-center sm:px-5 sm:py-3.5">
      <div className="flex items-center gap-2 text-on-surface">
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="h-5 w-5 shrink-0 text-on-surface-variant"
        >
          <path
            fillRule="evenodd"
            d="M5.75 2a.75.75 0 0 1 .75.75V4h7V2.75a.75.75 0 0 1 1.5 0V4h.25A2.75 2.75 0 0 1 18 6.75v8.5A2.75 2.75 0 0 1 15.25 18H4.75A2.75 2.75 0 0 1 2 15.25v-8.5A2.75 2.75 0 0 1 4.75 4H5V2.75A.75.75 0 0 1 5.75 2Zm-1 5.5c-.69 0-1.25.56-1.25 1.25v6.5c0 .69.56 1.25 1.25 1.25h10.5c.69 0 1.25-.56 1.25-1.25v-6.5c0-.69-.56-1.25-1.25-1.25H4.75Z"
            clipRule="evenodd"
          />
        </svg>
        <label htmlFor="summary-ist-date" className="text-sm font-medium text-on-surface">
          Daily Summary (IST)
        </label>
      </div>

      <div className="flex items-center gap-2">
        <input
          id="summary-ist-date"
          type="date"
          value={date}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-sm tabular-nums text-on-surface focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container disabled:opacity-60"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={onRefresh}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-sm font-medium text-on-surface transition-colors hover:bg-surface-container-low disabled:opacity-50"
        >
          <span>Refresh</span>
        </button>
      </div>
    </div>
  );
}
