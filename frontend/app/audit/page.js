"use client";

import { useEffect, useState } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import { getAdminAudit, subscribeAdminEvents } from "@/lib/api";
import { useRole } from "@/lib/role-context";

export default function AuditPage() {
  const { role, userId } = useRole();
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    loading: true,
    events: [],
    error: null,
  });
  const [streamStatus, setStreamStatus] = useState("disconnected");

  useEffect(() => {
    if (role !== "admin") return undefined;

    let active = true;
    getAdminAudit(50)
      .then((data) => {
        if (!active) return;
        setState({
          loading: false,
          events: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          loading: false,
          events: [],
          error: err,
        });
      });

    return () => {
      active = false;
    };
  }, [role, userId, refreshTick]);

  useEffect(() => {
    if (role !== "admin") return undefined;

    const unsubscribe = subscribeAdminEvents({
      onOpen: () => setStreamStatus("connected"),
      onEvent: (event) => {
        setState((prev) => ({
          ...prev,
          events: [event, ...prev.events].slice(0, 50),
        }));
      },
      onError: (err) => {
        setStreamStatus("error");
        setState((prev) => ({ ...prev, error: err }));
      },
    });

    return () => {
      unsubscribe();
    };
  }, [role, userId]);

  function reloadAudit() {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setRefreshTick((n) => n + 1);
  }

  const displayedStreamStatus = role === "admin" ? streamStatus : "disconnected";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Audit Trail</h1>
          <p className="text-xs text-slate-500">
            SSE stream status: <span className="font-medium">{displayedStreamStatus}</span>
          </p>
        </div>
        {role === "admin" ? (
          <button
            type="button"
            onClick={reloadAudit}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
          >
            Reload Audit Log
          </button>
        ) : null}
      </div>

      {role !== "admin" ? (
        <Empty
          title="Admin role required"
          description="Switch the role selector in the top bar to Admin to inspect audit events."
        />
      ) : state.loading ? (
        <Loading label="Loading audit log..." />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={reloadAudit} />
      ) : state.events.length === 0 ? (
        <Empty
          title="No audit events"
          description="Actions performed by agents and admins will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded border border-slate-200 bg-white p-4">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Input</th>
                <th className="py-2 pr-3">Output</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {state.events.map((ev, idx) => (
                <tr key={ev.id || `${ev.timestamp}-${idx}`} className="border-b border-slate-100">
                  <td className="py-2 pr-3 whitespace-nowrap text-slate-500">{ev.timestamp}</td>
                  <td className="py-2 pr-3 font-mono">{ev.actor}</td>
                  <td className="py-2 pr-3">{ev.role}</td>
                  <td className="py-2 pr-3 font-medium">{ev.action}</td>
                  <td className="py-2 pr-3">{ev.inputSummary}</td>
                  <td className="py-2 pr-3">{ev.outputSummary}</td>
                  <td className="py-2">{ev.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
