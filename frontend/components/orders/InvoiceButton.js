"use client";

import { useState } from "react";
import { downloadAndSaveInvoice, toErrorInfo } from "@/lib/api";

export default function InvoiceButton({
  orderId,
  disabled = false,
  label = "Download Invoice",
  onError = null,
}) {
  const [downloading, setDownloading] = useState(false);
  const [localError, setLocalError] = useState(null);

  async function handleDownload() {
    if (!orderId || disabled || downloading) return;
    setDownloading(true);
    setLocalError(null);
    try {
      await downloadAndSaveInvoice(orderId);
    } catch (err) {
      const info = toErrorInfo(err);
      if (onError) {
        onError(err);
      } else {
        setLocalError(info);
      }
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-col items-stretch gap-1">
      <button
        type="button"
        disabled={disabled || downloading}
        onClick={handleDownload}
        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-outline-variant bg-surface-container-lowest px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-surface-container-low disabled:cursor-not-allowed disabled:text-on-surface-variant disabled:opacity-55"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="h-4 w-4 shrink-0"
        >
          <path d="M10.75 2.75a.75.75 0 0 0-1.5 0v8.614L6.295 8.235a.75.75 0 1 0-1.09 1.03l4.25 4.5a.75.75 0 0 0 1.09 0l4.25-4.5a.75.75 0 0 0-1.09-1.03l-2.955 3.129V2.75Z" />
          <path d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5Z" />
        </svg>
        <span>{downloading ? "Downloading..." : label}</span>
      </button>
      {localError ? (
        <p role="alert" className="text-xs text-error">
          {localError.message}
        </p>
      ) : null}
    </div>
  );
}
