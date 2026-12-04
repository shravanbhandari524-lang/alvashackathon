"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import { createManualOrder, getProducts } from "@/lib/api";
import { formatItemName, formatOrderId } from "@/lib/formatId";
import { formatINR } from "@/lib/money";
import { useRole } from "@/lib/role-context";

export default function HomePage() {
  const router = useRouter();
  const { role, currentUser } = useRole();
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    loading: true,
    products: [],
    error: null,
  });

  // Manual quick-order cart (itemId -> quantity)
  const [cartQty, setCartQty] = useState({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState(null);
  const [placedOrder, setPlacedOrder] = useState(null);

  useEffect(() => {
    let active = true;
    getProducts(submittedQuery)
      .then((data) => {
        if (!active) return;
        setState({
          loading: false,
          products: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          loading: false,
          products: [],
          error: err,
        });
      });

    return () => {
      active = false;
    };
  }, [submittedQuery, refreshTick, role, currentUser?.id]);

  function handleSearch(e) {
    e.preventDefault();
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setSubmittedQuery(query);
    setRefreshTick((n) => n + 1);
  }

  function handleRetry() {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setRefreshTick((n) => n + 1);
  }

  function adjustQty(product, delta) {
    setCartQty((prev) => {
      const current = Number(prev[product.id] || 0);
      const next = Math.max(0, Math.min(Number(product.stock || 0), current + delta));
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      }
      return { ...prev, [product.id]: next };
    });
  }

  const cartLines = useMemo(() => {
    const byId = new Map(state.products.map((p) => [p.id, p]));
    return Object.entries(cartQty)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([id, qty]) => {
        const p = byId.get(id);
        if (!p) return null;
        const unitPrice = Number(p.unitPrice || 0);
        return {
          productId: p.id,
          name: p.name,
          quantity: Number(qty),
          unitPrice,
          lineTotal: Number((unitPrice * Number(qty)).toFixed(2)),
        };
      })
      .filter(Boolean);
  }, [cartQty, state.products]);

  const subtotal = useMemo(
    () => Number(cartLines.reduce((s, l) => s + l.lineTotal, 0).toFixed(2)),
    [cartLines],
  );
  const gstAmount = Number((subtotal * 0.05).toFixed(2));
  const totalAmount = Number((subtotal + gstAmount).toFixed(2));

  async function handleConfirmOrder() {
    if (!cartLines.length || placing) return;
    setPlacing(true);
    setOrderError(null);
    try {
      const created = await createManualOrder({
        items: cartLines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
        confirmed: true,
      });
      setCartQty({});
      setConfirmOpen(false);
      setPlacedOrder(created);
      router.push(`/orders/${encodeURIComponent(created.id)}`);
    } catch (err) {
      setOrderError(err);
    } finally {
      setPlacing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Primary AI Copilot Highlight */}
      <section className="rounded-xl border border-primary/25 bg-secondary-container/45 p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <span className="inline-flex rounded-full bg-primary-container px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-on-primary">
              Primary · Vendora Assistant
            </span>
            <h1 className="mt-1.5 text-xl font-semibold text-slate-900">
              Asha Traders — Wholesale Storefront
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {role === "admin"
                ? "Manage orders, inventory, analytics & customer escalations via Copilot or Dashboard."
                : "Ask our AI Copilot in English, Hinglish, Hindi or Kannada to order in seconds — or build an order manually below."}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {role === "customer" ? (
              <>
                <Link
                  href="/chat"
                  className="rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary"
                >
                  Open Copilot Chat →
                </Link>
                <Link
                  href="/orders"
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
                >
                  My Orders
                </Link>
                <Link
                  href="/support"
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
                >
                  Complaints &amp; Returns
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/dashboard"
                  className="rounded-lg bg-primary-container px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary"
                >
                  Open Admin Dashboard →
                </Link>
                <Link
                  href="/chat"
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
                >
                  Admin Chat
                </Link>
                <Link
                  href="/approvals"
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
                >
                  Approvals
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      {placedOrder ? (
        <div
          role="status"
          className="rounded-xl border border-primary/20 bg-secondary-container/60 px-4 py-3 text-sm text-on-secondary-container"
        >
          Order {formatOrderId(placedOrder.id)} created ({formatINR(placedOrder.totalAmount)}). Redirecting to payment...
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Wholesale Product Catalog
              </h2>
              <p className="text-xs text-slate-500">
                Live stock &amp; locked wholesale rates. Select quantities to order manually.
              </p>
            </div>
            <form onSubmit={handleSearch} className="flex items-center gap-2">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search rice, pencils, oil..."
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-200"
              >
                Search
              </button>
            </form>
          </div>

          <div className="mt-4">
            {state.loading ? (
              <Loading label="Loading product catalog..." />
            ) : state.error ? (
              <ErrorState error={state.error} onRetry={handleRetry} />
            ) : state.products.length === 0 ? (
              <Empty
                title="No matching products"
                description="Try clearing the search query to see all wholesale items."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2 pr-4">Item</th>
                      <th className="py-2 pr-4">Unit Price</th>
                      <th className="py-2 pr-4">Stock</th>
                      <th className="py-2 pr-4">Availability</th>
                      {role === "customer" ? (
                        <th className="py-2 text-right">Order Qty</th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {state.products.map((item) => {
                      const selectedQty = Number(cartQty[item.id] || 0);
                      return (
                        <tr key={item.id} className="border-b border-slate-100">
                          <td className="py-2.5 pr-4 font-medium text-slate-800">
                            {formatItemName(item.name)}
                          </td>
                          <td className="py-2.5 pr-4 tabular-nums">
                            {formatINR(item.unitPrice)}
                          </td>
                          <td className="py-2.5 pr-4 tabular-nums">{item.stock}</td>
                          <td className="py-2.5 pr-4">
                            {item.inStock ? (
                              <span className="text-xs font-medium text-emerald-700">
                                In Stock
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-red-700">
                                Out of Stock
                              </span>
                            )}
                          </td>
                          {role === "customer" ? (
                            <td className="py-2.5 text-right">
                              {item.inStock ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-label={`Remove ${formatItemName(item.name)}`}
                                    onClick={() => adjustQty(item, -1)}
                                    disabled={selectedQty <= 0}
                                    className="h-7 w-7 rounded border border-slate-300 text-xs font-semibold hover:bg-slate-100 disabled:opacity-40"
                                  >
                                    −
                                  </button>
                                  <span className="w-6 text-center text-xs font-semibold tabular-nums">
                                    {selectedQty}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Add ${formatItemName(item.name)}`}
                                    onClick={() => adjustQty(item, 1)}
                                    disabled={selectedQty >= item.stock}
                                    className="h-7 w-7 rounded border border-slate-300 text-xs font-semibold hover:bg-slate-100 disabled:opacity-40"
                                  >
                                    +
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* Manual Quick-Order Summary Sidebar */}
        <aside className="h-fit rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Manual Order Summary
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Prefer typing naturally?{" "}
            <Link href="/chat" className="font-medium text-primary underline">
              Use Copilot Chat
            </Link>
            .
          </p>

          {cartLines.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              Add items from the catalog using + buttons to place a manual order.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <ul className="divide-y divide-slate-100 text-xs">
                {cartLines.map((line) => (
                  <li
                    key={line.productId}
                    className="flex items-center justify-between gap-2 py-2"
                  >
                    <span>
                      <strong className="font-medium text-slate-800">
                        {line.quantity}× {formatItemName(line.name)}
                      </strong>
                      <span className="block text-slate-500">
                        @ {formatINR(line.unitPrice)} locked rate
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {formatINR(line.lineTotal)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="space-y-1 border-t border-slate-200 pt-3 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatINR(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>GST (5%)</span>
                  <span className="tabular-nums">{formatINR(gstAmount)}</span>
                </div>
                <div className="flex justify-between pt-1 text-sm font-semibold text-slate-900">
                  <span>Total</span>
                  <span className="tabular-nums">{formatINR(totalAmount)}</span>
                </div>
              </div>

              {orderError ? <ErrorState error={orderError} /> : null}

              <button
                type="button"
                onClick={() => {
                  setOrderError(null);
                  setConfirmOpen(true);
                }}
                className="w-full rounded-lg bg-primary-container px-4 py-2.5 text-sm font-medium text-on-primary hover:bg-primary"
              >
                Review &amp; Place Order
              </button>
            </div>
          )}
        </aside>
      </div>

      {confirmOpen ? (
        <ConfirmDialog
          open
          title="Confirm Wholesale Order"
          message={`Confirm ${cartLines.length} item(s) totaling ${formatINR(totalAmount)} (incl. 5% GST)? Next step opens Razorpay Checkout to complete payment.`}
          confirmLabel="Confirm & Proceed to Payment"
          variant="default"
          loading={placing}
          error={orderError}
          onConfirm={handleConfirmOrder}
          onCancel={() => !placing && setConfirmOpen(false)}
        />
      ) : null}
    </div>
  );
}
