"use client";

import { useEffect, useState } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import { decideApproval, getAdminApprovals } from "@/lib/api";
import { useRole } from "@/lib/role-context";

export default function ApprovalsPage() {
  const { role, userId } = useRole();
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    loading: true,
    approvals: [],
    error: null,
  });
  const [actionError, setActionError] = useState(null);
  const [notes, setNotes] = useState({});

  useEffect(() => {
    if (role !== "admin") return undefined;

    let active = true;
    getAdminApprovals()
      .then((data) => {
        if (!active) return;
        setState({
          loading: false,
          approvals: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          loading: false,
          approvals: [],
          error: err,
        });
      });

    return () => {
      active = false;
    };
  }, [role, userId, refreshTick]);

  function reloadApprovals() {
    setActionError(null);
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setRefreshTick((n) => n + 1);
  }

  async function handleDecision(id, decision) {
    setActionError(null);
    try {
      await decideApproval(id, { decision, note: notes[id] || "" });
      reloadApprovals();
    } catch (err) {
      setActionError(err);
    }
  }

  const displayedError = actionError || state.error;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Owner Approvals</h1>
          <p className="text-xs text-slate-500">
            Returns, price overrides, and bulk restocks requiring owner sign-off.
          </p>
        </div>
        {role === "admin" ? (
          <button
            type="button"
            onClick={reloadApprovals}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
          >
            Refresh
          </button>
        ) : null}
      </div>

      {role !== "admin" ? (
        <Empty
          title="Admin role required"
          description="Switch the role selector in the top bar to Admin to manage approvals."
        />
      ) : state.loading ? (
        <Loading label="Loading approvals..." />
      ) : displayedError ? (
        <ErrorState error={displayedError} onRetry={reloadApprovals} />
      ) : state.approvals.length === 0 ? (
        <Empty
          title="No approval requests"
          description="All pending approvals have been resolved."
        />
      ) : (
        <div className="space-y-3">
          {state.approvals.map((item) => (
            <div
              key={item.id}
              className="rounded border border-slate-200 bg-white p-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  {item.id} — {item.kind}
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                  {item.status}
                </span>
              </div>
              <pre className="mt-2 overflow-x-auto rounded bg-slate-50 p-2 text-xs text-slate-700">
                {JSON.stringify(item.details, null, 2)}
              </pre>
              {item.status === "pending" ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={notes[item.id] || ""}
                    onChange={(e) =>
                      setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder="Optional owner note..."
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleDecision(item.id, "approve")}
                    className="rounded bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision(item.id, "reject")}
                    className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Reject
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
