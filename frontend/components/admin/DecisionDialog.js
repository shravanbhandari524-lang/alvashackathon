"use client";

import { useState } from "react";
import ErrorState from "@/components/ErrorState";

function summarizeApprovalDetails(details) {
  if (!details || typeof details !== "object") return "";
  return Object.entries(details)
    .filter(([key]) => key !== "currency")
    .map(([key, value]) => `${key}: ${value}`)
    .join(" · ");
}

export default function DecisionDialog({
  approval = null,
  decision = "approve", // approve | reject
  loading = false,
  error = null,
  onConfirm,
  onCancel,
}) {
  const [note, setNote] = useState("");
  const [validationError, setValidationError] = useState("");

  if (!approval) return null;

  const isReject = decision === "reject";
  const summaryText = summarizeApprovalDetails(approval.details);

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = note.trim();
    if (isReject && !trimmed) {
      setValidationError("Please enter a rejection reason note.");
      return;
    }
    setValidationError("");
    onConfirm({
      id: approval.id,
      decision,
      note: trimmed,
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="decision-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/45 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-xl border border-outline-variant bg-surface-container-lowest p-5 text-on-surface sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/65 pb-3.5">
          <div>
            <h2
              id="decision-dialog-title"
              className="text-lg font-semibold tracking-tight tabular-nums text-on-surface"
            >
              {isReject ? "Confirm Rejection" : "Confirm Approval"} — {approval.id}
            </h2>
            <p className="mt-0.5 text-xs text-on-surface-variant">
              {isReject
                ? `Rejecting this ${approval.kind} request declines it and logs your reason.`
                : `Approving this ${approval.kind} request marks it approved and records the owner sign-off.`}
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            aria-label="Close dialog"
            className="rounded-lg px-2 py-1 text-xs font-medium text-on-surface-variant transition-colors hover:bg-surface-container-low disabled:opacity-50"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {summaryText ? (
            <div className="rounded-lg bg-surface-container-low p-3.5 text-xs leading-relaxed text-on-surface">
              {summaryText}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="decision-note"
              className="mb-1.5 block text-xs font-medium text-on-surface"
            >
              Decision Note {isReject ? "(Required for Reject)" : "(Optional for Approve)"}
            </label>
            <textarea
              id="decision-note"
              rows={3}
              value={note}
              disabled={loading}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                isReject
                  ? "Explain why this request is rejected (type 'simulate error' in mock mode to test error handling)..."
                  : "Optional owner note (type 'simulate error' in mock mode to test error handling)..."
              }
              className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container disabled:opacity-60"
            />
          </div>

          {validationError ? (
            <p role="alert" className="text-xs font-medium text-error">
              {validationError}
            </p>
          ) : null}

          {error ? <ErrorState error={error} /> : null}

          <div className="flex items-center justify-end gap-2.5 border-t border-outline-variant/65 pt-4">
            <button
              type="button"
              disabled={loading}
              onClick={onCancel}
              className="min-h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-4 py-2 text-sm font-medium text-on-surface transition-colors hover:bg-surface-container-low disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className={`min-h-10 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
                isReject
                  ? "bg-error text-on-error hover:opacity-90"
                  : "bg-primary-container text-on-primary hover:bg-primary"
              }`}
            >
              {loading
                ? "Submitting..."
                : isReject
                ? "Confirm Reject"
                : "Confirm Approve"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
