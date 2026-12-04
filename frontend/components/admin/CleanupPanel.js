"use client";

import { useState } from "react";
import ErrorState from "@/components/ErrorState";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import { previewCleanup, runCleanup } from "@/lib/api";

const TARGET_OPTIONS = [
  {
    id: "audit_events",
    label: "Old Audit Events",
    desc: "Delete audit log records older than the cutoff.",
  },
  {
    id: "notifications",
    label: "Read Notifications",
    desc: "Delete notifications already marked as read (unread items are kept).",
  },
  {
    id: "chat_messages_and_sessions",
    label: "Old Chat Sessions & Messages",
    desc: "Remove stale chat history older than the cutoff.",
  },
  {
    id: "unpaid_orders",
    label: "Expired / Cancelled Unpaid Orders",
    desc: "Delete expired or cancelled orders that were never paid (paid/refunded orders & invoices are NEVER touched).",
  },
  {
    id: "soft_deleted_products",
    label: "Unused Soft-Deleted Products",
    desc: "Permanently purge soft-deleted items with zero orders or transactions.",
  },
  {
    id: "complaints_returns",
    label: "Old Complaints & Returns (Archive Only)",
    desc: "Set archived_at on old complaints & returns without deleting records.",
  },
];

export default function CleanupPanel() {
  const [target, setTarget] = useState("audit_events");
  const [olderThanDays, setOlderThanDays] = useState("30");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [preview, setPreview] = useState(null);
  const [running, setRunning] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");

  async function handlePreview(e) {
    e.preventDefault();
    setError(null);
    setNotice("");
    const days = Number(olderThanDays);
    if (!Number.isInteger(days) || days < 7) {
      setError({ code: "VALIDATION_ERROR", message: "Minimum age is 7 days." });
      return;
    }
    setLoadingPreview(true);
    try {
      const res = await previewCleanup({ target, olderThanDays: days });
      setPreview(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleConfirmRun() {
    if (!preview || running) return;
    setRunning(true);
    setError(null);
    try {
      const res = await runCleanup({
        target: preview.target,
        olderThanDays: preview.olderThanDays,
        confirmed: true,
      });
      setConfirmOpen(false);
      setPreview(null);
      setNotice(
        `Cleanup complete: ${res.count} item(s) ${res.action} for "${res.target}" (older than ${res.olderThanDays} days).`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setRunning(false);
    }
  }

  const activeMeta = TARGET_OPTIONS.find((t) => t.id === target);

  return (
    <section
      aria-label="Data cleanup tools"
      className="space-y-5 rounded-xl border border-outline-variant bg-surface-container-lowest p-5"
    >
      <div>
        <h2 className="text-base font-semibold text-on-surface">
          Data Retention &amp; Cleanup
        </h2>
        <p className="mt-1 text-xs text-on-surface-variant">
          Preview matching records first (minimum 7 days old). Paid orders,
          transactions, invoices, and refund records are strictly protected and
          can never be deleted.
        </p>
      </div>

      {notice ? (
        <div
          role="status"
          className="rounded-lg border border-primary/20 bg-secondary-container/60 px-4 py-2.5 text-sm text-on-secondary-container"
        >
          {notice}
        </div>
      ) : null}

      {error ? <ErrorState error={error} /> : null}

      <form onSubmit={handlePreview} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label
            htmlFor="cleanup-target"
            className="mb-1 block text-xs font-medium text-on-surface"
          >
            Cleanup Target
          </label>
          <select
            id="cleanup-target"
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              setPreview(null);
            }}
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface"
          >
            {TARGET_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          {activeMeta ? (
            <p className="mt-1 text-xs text-on-surface-variant">{activeMeta.desc}</p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="cleanup-days"
            className="mb-1 block text-xs font-medium text-on-surface"
          >
            Older Than (days, min 7)
          </label>
          <input
            id="cleanup-days"
            type="number"
            min="7"
            step="1"
            value={olderThanDays}
            onChange={(e) => {
              setOlderThanDays(e.target.value);
              setPreview(null);
            }}
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm tabular-nums text-on-surface"
          />
        </div>

        <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={loadingPreview}
            className="min-h-10 rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary transition-colors hover:bg-primary disabled:opacity-50"
          >
            {loadingPreview ? "Scanning..." : "Preview Cleanup"}
          </button>
        </div>
      </form>

      {preview ? (
        <div className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-low p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-on-surface">
              Preview Result:{" "}
              <span className="font-semibold tabular-nums">
                {preview.count} matching record(s)
              </span>
            </p>
            {preview.count > 0 ? (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="min-h-9 rounded-lg bg-error px-3.5 py-1.5 text-xs font-medium text-on-error transition-opacity hover:opacity-90"
              >
                Run Cleanup ({preview.count})
              </button>
            ) : null}
          </div>

          {preview.sample?.length ? (
            <ul className="divide-y divide-outline-variant/50 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs">
              {preview.sample.map((item, idx) => (
                <li
                  key={item.id || idx}
                  className="flex items-center justify-between gap-2 px-3 py-2"
                >
                  <span className="truncate font-medium text-on-surface">
                    {item.label}
                  </span>
                  <span className="shrink-0 tabular-nums text-on-surface-variant">
                    {item.createdAt
                      ? new Date(item.createdAt).toLocaleDateString("en-IN")
                      : "—"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-on-surface-variant">
              No records older than {preview.olderThanDays} days match this target.
            </p>
          )}
        </div>
      ) : null}

      {confirmOpen && preview ? (
        <ConfirmDialog
          open
          title="Confirm Data Cleanup"
          message={`Proceed to ${
            preview.target === "complaints_returns" ? "archive" : "permanently delete"
          } ${preview.count} record(s) from "${preview.target}" older than ${
            preview.olderThanDays
          } days? Paid orders and invoices are protected.`}
          confirmLabel={`Confirm Cleanup (${preview.count})`}
          variant="danger"
          loading={running}
          error={error}
          onConfirm={handleConfirmRun}
          onCancel={() => setConfirmOpen(false)}
        />
      ) : null}
    </section>
  );
}
