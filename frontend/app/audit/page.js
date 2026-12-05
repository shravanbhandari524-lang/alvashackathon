"use client";

import { useState } from "react";
import DateRangeFilter from "@/components/DateRangeFilter";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import AuditList from "@/components/admin/AuditList";
import LiveStatusIndicator from "@/components/admin/LiveStatusIndicator";
import {
  isMockMode,
  isMockStreamFailure,
  setMockStreamFailure,
} from "@/lib/api";
import { useRole } from "@/lib/role-context";
import { useLiveAudit } from "@/lib/useLiveAudit";

export default function AuditPage() {
  const { role, userId } = useRole();
  const [dateRange, setDateRange] = useState({ from: "", to: "" });
  const {
    events,
    loading,
    error,
    streamError,
    connectionStatus,
    isPollingFallback,
    reload,
    reconnectStream,
  } = useLiveAudit({ role, userId, limit: 50, from: dateRange.from, to: dateRange.to });

  const mocksEnabled = isMockMode();
  const [simulatingFailure, setSimulatingFailure] = useState(() =>
    isMockStreamFailure()
  );

  function handleToggleStreamFailure() {
    const next = !simulatingFailure;
    setMockStreamFailure(next);
    setSimulatingFailure(next);
    reconnectStream();
  }

  if (role !== "admin") {
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
            Audit Trail
          </h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            Admin only — inspect auditable tool calls, decisions, and live event stream.
          </p>
        </div>

        <Empty
          title="Admin only"
          description="Sign in with an owner/admin account to inspect audit events and the live stream."
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <section className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
              Audit Trail
            </h1>
            <LiveStatusIndicator
              status={connectionStatus}
              isPollingFallback={isPollingFallback}
            />
          </div>
          <p className="text-sm text-on-surface-variant">
            Real-time operational event stream &amp; Vendora AI action log
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {mocksEnabled ? (
            <button
              type="button"
              onClick={handleToggleStreamFailure}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-medium text-on-surface transition-colors hover:bg-surface-container-low"
            >
              <span>
                {simulatingFailure
                  ? "Restore Live Stream"
                  : "Simulate Stream Error"}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              reload();
              reconnectStream();
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary-container px-3.5 py-1.5 text-xs font-medium text-on-primary transition-colors hover:bg-primary"
          >
            Reload
          </button>
        </div>
      </section>

      {streamError && connectionStatus !== "live" ? (
        <ErrorState
          error={streamError}
          onRetry={() => {
            if (mocksEnabled && simulatingFailure) {
              setMockStreamFailure(false);
              setSimulatingFailure(false);
            }
            reconnectStream();
          }}
        />
      ) : null}

      <DateRangeFilter
        from={dateRange.from}
        to={dateRange.to}
        onChange={setDateRange}
      />

      <AuditList
        events={events}
        loading={loading}
        error={error}
        onRetry={reload}
      />
    </div>
  );
}
