"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import DateRangeFilter from "@/components/DateRangeFilter";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import ApprovalsList from "@/components/admin/ApprovalsList";
import DecisionDialog from "@/components/admin/DecisionDialog";
import { decideApproval, getAdminApprovals, subscribeAdminEvents } from "@/lib/api";
import { formatApprovalId } from "@/lib/formatId";
import { useRole } from "@/lib/role-context";

export default function ApprovalsPage() {
  const { role, userId } = useRole();
  const identityKey = `${role}:${userId}`;
  const [dateRange, setDateRange] = useState({ from: "", to: "" });
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    key: identityKey,
    loading: true,
    approvals: [],
    error: null,
  });
  const [dialogState, setDialogState] = useState(null); // null | { approval, decision }
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [bannerNotice, setBannerNotice] = useState("");

  const isIdentityMatched = state.key === identityKey;
  const viewLoading = !isIdentityMatched || state.loading;
  const viewApprovals = isIdentityMatched ? state.approvals : [];
  const viewError = isIdentityMatched ? state.error : null;
  const silentTimerRef = useRef(null);

  const fetchApprovalsQuietly = useCallback(async () => {
    if (role !== "admin") return;
    try {
      const data = await getAdminApprovals({ from: dateRange.from, to: dateRange.to });
      setState({
        key: identityKey,
        loading: false,
        approvals: Array.isArray(data) ? data : [],
        error: null,
      });
    } catch {
      // Keep current list on transient background refresh error
    }
  }, [role, identityKey, dateRange.from, dateRange.to]);

  const scheduleSilentRefresh = useCallback(() => {
    if (silentTimerRef.current) {
      clearTimeout(silentTimerRef.current);
    }
    silentTimerRef.current = setTimeout(() => {
      fetchApprovalsQuietly();
    }, 450);
  }, [fetchApprovalsQuietly]);

  useEffect(() => {
    if (role !== "admin") return undefined;

    let active = true;
    getAdminApprovals({ from: dateRange.from, to: dateRange.to })
      .then((data) => {
        if (!active) return;
        setState({
          key: identityKey,
          loading: false,
          approvals: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          key: identityKey,
          loading: false,
          approvals: [],
          error: err,
        });
      });

    return () => {
      active = false;
    };
  }, [role, identityKey, refreshTick, dateRange.from, dateRange.to]);

  useEffect(() => {
    if (role !== "admin") return undefined;
    let sseOpenedOnce = false;
    let lastFocusRefreshAt = 0;

    const unsubscribe = subscribeAdminEvents({
      onOpen: () => {
        if (sseOpenedOnce) scheduleSilentRefresh();
        sseOpenedOnce = true;
      },
      onDbChange: (change) => {
        if (!change?.table || change.table === "approvals" || change.table === "returns" || change.table === "orders") {
          scheduleSilentRefresh();
        }
      },
      onNotification: () => scheduleSilentRefresh(),
      onEvent: (ev) => {
        if (ev?.action && /^(tool:request_|admin:decide_approval|order|return|approval|db:)/.test(String(ev.action))) {
          scheduleSilentRefresh();
        }
      },
    });

    const pollTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      fetchApprovalsQuietly();
    }, 10_000);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastFocusRefreshAt < 3000) return;
      lastFocusRefreshAt = now;
      fetchApprovalsQuietly();
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleVisibilityOrFocus);
    }

    return () => {
      unsubscribe();
      clearInterval(pollTimer);
      if (silentTimerRef.current) clearTimeout(silentTimerRef.current);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleVisibilityOrFocus);
      }
    };
  }, [role, scheduleSilentRefresh, fetchApprovalsQuietly]);

  function reloadApprovals() {
    setState({ key: identityKey, loading: true, approvals: [], error: null });
    setRefreshTick((n) => n + 1);
  }

  async function handleConfirmDecision({ id, decision, note }) {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const updated = await decideApproval(id, { decision, note });
      setDialogState(null);
      setBannerNotice(`Approval ${formatApprovalId(updated.id)} marked ${updated.status}.`);
      reloadApprovals();
    } catch (err) {
      setSubmitError(err);
    } finally {
      setSubmitting(false);
    }
  }

  if (role !== "admin") {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
            Owner Approvals
          </h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            Admin only — review return requests, price changes, and bulk restocks.
          </p>
        </div>

        <Empty
          title="Admin only"
          description="Sign in with an owner/admin account to review and decide pending approvals."
        />
      </div>
    );
  }

  const pendingCount = viewApprovals.filter((a) => a.status === "pending").length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
            Owner Approvals
          </h1>
          <span className="inline-flex items-center rounded-lg border border-tertiary/20 bg-tertiary-fixed px-2.5 py-0.5 text-xs font-medium tabular-nums text-tertiary">
            {pendingCount} Pending
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setBannerNotice("");
            reloadApprovals();
          }}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-sm font-medium text-on-surface transition-colors hover:bg-surface-container-low"
        >
          Refresh
        </button>
      </section>

      {bannerNotice ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-secondary-container/60 px-4 py-2.5 text-sm text-on-secondary-container"
        >
          <span>{bannerNotice}</span>
          <button
            type="button"
            onClick={() => setBannerNotice("")}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {viewError ? (
        <ErrorState error={viewError} onRetry={reloadApprovals} />
      ) : null}

      <DateRangeFilter
        from={dateRange.from}
        to={dateRange.to}
        onChange={setDateRange}
      />

      <ApprovalsList
        approvals={viewApprovals}
        loading={viewLoading}
        error={viewError}
        onRetry={reloadApprovals}
        onApprove={(approval) => {
          setSubmitError(null);
          setDialogState({ approval, decision: "approve" });
        }}
        onReject={(approval) => {
          setSubmitError(null);
          setDialogState({ approval, decision: "reject" });
        }}
      />

      {dialogState ? (
        <DecisionDialog
          approval={dialogState.approval}
          decision={dialogState.decision}
          loading={submitting}
          error={submitError}
          onConfirm={handleConfirmDecision}
          onCancel={() => {
            if (!submitting) {
              setDialogState(null);
              setSubmitError(null);
            }
          }}
        />
      ) : null}
    </div>
  );
}
