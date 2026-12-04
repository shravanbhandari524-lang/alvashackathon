"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import StatusBadge from "@/components/admin/StatusBadge";
import {
  createCustomerCancellation,
  createCustomerComplaint,
  createCustomerReturn,
  getCustomerComplaints,
  getCustomerReturns,
  getOrders,
} from "@/lib/api";
import {
  formatComplaintId,
  formatItemName,
  formatOrderId,
  formatPolicyCitation,
  formatReturnId,
} from "@/lib/formatId";
import { useRole } from "@/lib/role-context";

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function SupportContent() {
  const searchParams = useSearchParams();
  const initialOrderId = searchParams?.get("orderId") || "";
  const { role, userId } = useRole();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [orders, setOrders] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [returnsList, setReturnsList] = useState([]);

  // Manual form state
  const [requestType, setRequestType] = useState("complaint"); // complaint | return | cancellation
  const [selectedOrderId, setSelectedOrderId] = useState(initialOrderId);
  const [selectedItemName, setSelectedItemName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [isOpened, setIsOpened] = useState(false);
  const [detailsText, setDetailsText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [formNotice, setFormNotice] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ordRes, cmpRes, retRes] = await Promise.all([
        getOrders(),
        getCustomerComplaints(),
        getCustomerReturns(),
      ]);
      const ordList = Array.isArray(ordRes) ? ordRes : [];
      setOrders(ordList);
      setComplaints(Array.isArray(cmpRes) ? cmpRes : []);
      setReturnsList(Array.isArray(retRes) ? retRes : []);

      setSelectedOrderId((prev) => {
        if (prev && ordList.some((o) => o.id === prev)) return prev;
        return ordList[0]?.id || "";
      });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    Promise.all([
      getOrders(),
      getCustomerComplaints(),
      getCustomerReturns(),
    ])
      .then(([ordRes, cmpRes, retRes]) => {
        if (!active) return;
        const ordList = Array.isArray(ordRes) ? ordRes : [];
        setOrders(ordList);
        setComplaints(Array.isArray(cmpRes) ? cmpRes : []);
        setReturnsList(Array.isArray(retRes) ? retRes : []);
        setSelectedOrderId((prev) => {
          if (prev && ordList.some((o) => o.id === prev)) return prev;
          return ordList[0]?.id || "";
        });
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [role, userId]);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId],
  );

  const availableItems = useMemo(() => activeOrder?.items || [], [activeOrder]);

  const resolvedItemName = useMemo(() => {
    if (
      selectedItemName &&
      availableItems.some((i) => (i.productName || i.name) === selectedItemName)
    ) {
      return selectedItemName;
    }
    return availableItems[0]?.productName || availableItems[0]?.name || "";
  }, [availableItems, selectedItemName]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    setFormNotice("");

    if (!selectedOrderId) {
      setFormError({ code: "VALIDATION_ERROR", message: "Please select an order first." });
      return;
    }
    if (detailsText.trim().length < 3) {
      setFormError({
        code: "VALIDATION_ERROR",
        message: "Please enter a clear description (at least 3 characters).",
      });
      return;
    }

    setSubmitting(true);
    try {
      if (requestType === "complaint") {
        if (!resolvedItemName) {
          throw new Error("Please select an item from the order.");
        }
        const created = await createCustomerComplaint({
          orderId: selectedOrderId,
          itemName: resolvedItemName,
          issue: detailsText.trim(),
        });
        setFormNotice(
          `Complaint ${formatComplaintId(created.id)} logged for the store owner.`,
        );
      } else if (requestType === "return") {
        if (!resolvedItemName) {
          throw new Error("Please select an item from the order.");
        }
        const res = await createCustomerReturn({
          orderId: selectedOrderId,
          itemName: resolvedItemName,
          reason: detailsText.trim(),
          quantity: Number(quantity) || 1,
          isOpened,
          hoursSinceDelivery: 24,
        });
        setFormNotice(
          `${res.message || "Return submitted"} (${formatPolicyCitation(res.policyCitation)})`,
        );
      } else {
        const res = await createCustomerCancellation({
          orderId: selectedOrderId,
          reason: detailsText.trim(),
        });
        setFormNotice(
          `${res.message || "Cancellation processed"} (${formatPolicyCitation(res.policyCitation)})`,
        );
      }
      setDetailsText("");
      await loadAll();
    } catch (err) {
      setFormError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Primary Copilot Banner */}
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-primary/25 bg-secondary-container/45 p-5 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex rounded-full bg-primary-container px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-on-primary">
            Recommended · AI Copilot
          </span>
          <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-on-surface">
            Complaints, Returns &amp; Cancellations
          </h1>
          <p className="mt-0.5 text-sm text-on-surface-variant">
            Use Copilot Chat for instant policy checks and guided resolution, or submit requests manually below.
          </p>
        </div>
        <Link
          href="/chat"
          className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary transition-colors hover:bg-primary"
        >
          Open Copilot Chat →
        </Link>
      </section>

      {loading ? (
        <Loading label="Loading your orders, complaints, and returns..." />
      ) : error ? (
        <ErrorState error={error} onRetry={loadAll} />
      ) : (
        <>
          {/* Manual Submission Form */}
          <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
            <h2 className="text-base font-semibold text-on-surface">
              Manual Support Request
            </h2>
            <p className="mt-0.5 text-xs text-on-surface-variant">
              Submit a complaint, return, or cancellation directly without using chat.
            </p>

            {formNotice ? (
              <div
                role="status"
                className="mt-3 rounded-lg border border-primary/20 bg-secondary-container/60 px-3.5 py-2.5 text-sm text-on-secondary-container"
              >
                {formNotice}
              </div>
            ) : null}

            {formError ? (
              <div className="mt-3">
                <ErrorState error={formError} />
              </div>
            ) : null}

            {orders.length === 0 ? (
              <div className="mt-4">
                <Empty
                  title="No orders yet"
                  description="Place an order in Copilot Chat or Catalog before filing an order complaint, return, or cancellation."
                />
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="support-type"
                      className="mb-1 block text-xs font-medium text-on-surface"
                    >
                      Request Type
                    </label>
                    <select
                      id="support-type"
                      value={requestType}
                      onChange={(e) => setRequestType(e.target.value)}
                      className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface"
                    >
                      <option value="complaint">File Item Complaint</option>
                      <option value="return">Request Item Return / Refund</option>
                      <option value="cancellation">Cancel Order</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="support-order"
                      className="mb-1 block text-xs font-medium text-on-surface"
                    >
                      Order
                    </label>
                    <select
                      id="support-order"
                      value={selectedOrderId}
                      onChange={(e) => setSelectedOrderId(e.target.value)}
                      className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface"
                    >
                      {orders.map((ord) => (
                        <option key={ord.id} value={ord.id}>
                          {formatOrderId(ord.id)} — ₹{ord.totalAmount} ({ord.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {requestType !== "cancellation" ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="support-item"
                        className="mb-1 block text-xs font-medium text-on-surface"
                      >
                        Item in Order
                      </label>
                      <select
                        id="support-item"
                        value={resolvedItemName}
                        onChange={(e) => setSelectedItemName(e.target.value)}
                        className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface"
                      >
                        {availableItems.map((it, idx) => {
                          const rawName = it.productName || it.name;
                          return (
                            <option key={`${rawName}-${idx}`} value={rawName}>
                              {formatItemName(rawName)} (Qty {it.quantity})
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {requestType === "return" ? (
                      <div>
                        <label
                          htmlFor="support-qty"
                          className="mb-1 block text-xs font-medium text-on-surface"
                        >
                          Return Quantity
                        </label>
                        <input
                          id="support-qty"
                          type="number"
                          min="1"
                          step="1"
                          value={quantity}
                          onChange={(e) => setQuantity(e.target.value)}
                          className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm tabular-nums text-on-surface"
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {requestType === "return" ? (
                  <label className="inline-flex items-center gap-2 text-xs text-on-surface-variant">
                    <input
                      type="checkbox"
                      checked={isOpened}
                      onChange={(e) => setIsOpened(e.target.checked)}
                      className="h-4 w-4 rounded border-outline-variant"
                    />
                    <span>Package has been opened (opened packs escalate to owner review)</span>
                  </label>
                ) : null}

                <div>
                  <label
                    htmlFor="support-details"
                    className="mb-1 block text-xs font-medium text-on-surface"
                  >
                    {requestType === "complaint" ? "Issue Description" : "Reason"}
                  </label>
                  <textarea
                    id="support-details"
                    rows={2}
                    value={detailsText}
                    onChange={(e) => setDetailsText(e.target.value)}
                    placeholder={
                      requestType === "complaint"
                        ? "Describe damage, missing quantity, or quality issue..."
                        : "Explain why you want to return or cancel..."
                    }
                    className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-10 rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary transition-colors hover:bg-primary disabled:opacity-50"
                >
                  {submitting
                    ? "Submitting..."
                    : requestType === "complaint"
                    ? "Submit Complaint"
                    : requestType === "return"
                    ? "Submit Return Request"
                    : "Submit Cancellation"}
                </button>
              </form>
            )}
          </section>

          {/* My Complaints + Returns */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="space-y-3">
              <h2 className="text-base font-semibold text-on-surface">
                My Complaints ({complaints.length})
              </h2>
              {complaints.length === 0 ? (
                <Empty
                  title="No complaints filed"
                  description="Complaints you log via Chat or this form appear here with owner replies."
                />
              ) : (
                complaints.map((c) => (
                  <article
                    key={c.id}
                    className="space-y-2 rounded-xl border border-outline-variant bg-surface-container-lowest p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-on-surface">
                        {formatComplaintId(c.id)} · {formatOrderId(c.orderId)}
                      </span>
                      <StatusBadge status={c.status} />
                    </div>
                    <p className="text-xs font-medium text-on-surface">
                      Item: {formatItemName(c.item)}
                    </p>
                    <p className="text-sm text-on-surface-variant">{c.issue}</p>
                    {c.replies?.length ? (
                      <div className="rounded-lg bg-surface-container-low p-3 text-xs">
                        <p className="font-semibold text-primary">
                          Owner Reply · {formatDate(c.replies[0].at)}
                        </p>
                        <p className="mt-1 text-on-surface">{c.replies[0].message}</p>
                      </div>
                    ) : null}
                  </article>
                ))
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-on-surface">
                My Returns &amp; Cancellations ({returnsList.length})
              </h2>
              {returnsList.length === 0 ? (
                <Empty
                  title="No return or cancellation requests"
                  description="Policy-checked return and cancellation requests appear here."
                />
              ) : (
                returnsList.map((r) => (
                  <article
                    key={r.id}
                    className="space-y-2 rounded-xl border border-outline-variant bg-surface-container-lowest p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-on-surface">
                        {formatReturnId(r.id)} · {formatOrderId(r.orderId)}
                      </span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="text-xs font-medium text-on-surface">
                      {formatItemName(r.item)} × {r.quantity || 1}
                    </p>
                    <p className="text-sm text-on-surface-variant">{r.reason}</p>
                    {r.policyOutcome ? (
                      <p className="text-xs text-on-surface-variant">
                        Policy: {formatPolicyCitation(r.policyOutcome)}
                      </p>
                    ) : null}
                    {r.refundStatus ? (
                      <p className="text-xs font-medium text-primary">
                        Refund: {r.refundStatus}
                        {r.refundAmount ? ` · ₹${r.refundAmount}` : ""}
                      </p>
                    ) : null}
                  </article>
                ))
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default function SupportPage() {
  return (
    <Suspense fallback={<Loading label="Loading support..." />}>
      <SupportContent />
    </Suspense>
  );
}
