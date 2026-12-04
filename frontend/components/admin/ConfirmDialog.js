"use client";

import ErrorState from "@/components/ErrorState";

export default function ConfirmDialog({
  open = false,
  title = "Confirm Action",
  message = "",
  confirmLabel = "Confirm",
  variant = "default", // default | danger
  loading = false,
  error = null,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  const confirmClasses =
    variant === "danger"
      ? "bg-error text-on-error hover:opacity-90"
      : "bg-primary-container text-on-primary hover:bg-primary";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/45 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md space-y-4 rounded-xl border border-outline-variant bg-surface-container-lowest p-5 text-on-surface sm:p-6">
        <div className="flex items-center gap-2 border-b border-outline-variant/65 pb-3">
          {variant === "danger" ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-5 w-5 shrink-0 text-error"
            >
              <path
                fillRule="evenodd"
                d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 5Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
                clipRule="evenodd"
              />
            </svg>
          ) : null}
          <h2 id="confirm-dialog-title" className="text-base font-semibold tracking-tight text-on-surface">
            {title}
          </h2>
        </div>

        <p className="text-sm leading-relaxed text-on-surface-variant">{message}</p>

        {error ? <ErrorState error={error} /> : null}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="min-h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-sm font-medium text-on-surface transition-colors hover:bg-surface-container-low disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`min-h-10 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${confirmClasses}`}
          >
            {loading ? "Saving..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
