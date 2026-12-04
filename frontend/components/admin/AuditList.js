"use client";

import { useMemo, useState } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import AuditEventRow from "@/components/admin/AuditEventRow";
import {
  formatAuditAction,
  formatAuditActor,
  formatAuditRole,
  formatAuditSummary,
} from "@/lib/formatAudit";

const STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "success", label: "Success" },
  { id: "pending_approval", label: "Pending Approval" },
  { id: "escalated", label: "Escalated" },
  { id: "error", label: "Error" },
];

export default function AuditList({
  events = [],
  loading = false,
  error = null,
  onRetry,
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      const evStatus = String(ev.status || "").toLowerCase();
      if (statusFilter !== "all") {
        if (statusFilter === "success") {
          if (evStatus !== "success" && evStatus !== "ok") return false;
        } else if (evStatus !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      const haystacks = [
        ev.actor,
        formatAuditActor(ev.actor, ev.role),
        ev.role,
        formatAuditRole(ev.role),
        ev.action,
        formatAuditAction(ev.action),
        ev.inputSummary,
        formatAuditSummary(ev.inputSummary, ev.input_summary),
        ev.outputSummary,
        formatAuditSummary(ev.outputSummary, ev.output_summary),
      ];
      return haystacks.some((h) => String(h || "").toLowerCase().includes(q));
    });
  }, [events, search, statusFilter]);

  return (
    <div className="space-y-4">
      <section className="flex flex-col justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-3 lg:flex-row lg:items-center">
        <div className="relative max-w-md flex-1">
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
          >
            <path
              fillRule="evenodd"
              d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
              clipRule="evenodd"
            />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search audit events"
            placeholder="Search by person, activity, item, or order (e.g. ORD-...)"
            className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest py-1.5 pr-3 pl-9 text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary-container focus:outline-none focus:ring-1 focus:ring-primary-container"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((pill) => {
            const active = statusFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`min-h-8 rounded-lg border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary-container bg-primary-container text-on-primary"
                    : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </section>

      {loading ? (
        <Loading label="Loading audit log..." />
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : filteredEvents.length === 0 ? (
        <Empty
          title="No matching audit events"
          description={
            events.length === 0
              ? "Actions performed by customers, the copilot, and the owner will appear here."
              : "Try adjusting your search query or status filter."
          }
        />
      ) : (
        <section className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/75 bg-surface-container-low text-xs font-medium uppercase tracking-wide text-on-surface-variant">
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">
                    Time (IST)
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">
                    Who
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">
                    Role
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5">
                    Activity
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Request Details
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Result
                  </th>
                  <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-right">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filteredEvents.map((event, idx) => (
                  <AuditEventRow
                    key={event.id || `${event.timestamp}-${idx}`}
                    event={event}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-outline-variant/75 bg-surface-container-low px-4 py-2.5 text-xs tabular-nums text-on-surface-variant">
            <span>
              Showing {filteredEvents.length} of {events.length} events
            </span>
            <span>IST (UTC+05:30)</span>
          </div>
        </section>
      )}
    </div>
  );
}
