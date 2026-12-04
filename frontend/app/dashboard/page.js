"use client";

import { useEffect, useState } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import {
  createAdminProduct,
  deleteAdminProduct,
  getAdminAlerts,
  getAdminComplaints,
  getAdminMetrics,
  getAdminProducts,
  getAdminReturns,
  getAdminSummary,
  replyToComplaint,
  restockProduct,
} from "@/lib/api";
import { useRole } from "@/lib/role-context";

export default function DashboardPage() {
  const { role, userId } = useRole();
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    loading: true,
    error: null,
    summary: null,
    metrics: null,
    alerts: [],
    products: [],
    complaints: [],
    returns: [],
  });
  const [actionError, setActionError] = useState(null);
  const [replyText, setReplyText] = useState({});
  const [newProduct, setNewProduct] = useState({ name: "", unitPrice: "", stock: "" });

  useEffect(() => {
    if (role !== "admin") return undefined;

    let active = true;
    Promise.all([
      getAdminSummary(),
      getAdminMetrics(),
      getAdminAlerts(),
      getAdminProducts(),
      getAdminComplaints(),
      getAdminReturns(),
    ])
      .then(([summary, metrics, alerts, products, complaints, returns]) => {
        if (!active) return;
        setState({
          loading: false,
          error: null,
          summary,
          metrics,
          alerts: Array.isArray(alerts) ? alerts : [],
          products: Array.isArray(products) ? products : [],
          complaints: Array.isArray(complaints) ? complaints : [],
          returns: Array.isArray(returns) ? returns : [],
        });
      })
      .catch((err) => {
        if (!active) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err,
        }));
      });

    return () => {
      active = false;
    };
  }, [role, userId, refreshTick]);

  function reloadDashboard() {
    setActionError(null);
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setRefreshTick((n) => n + 1);
  }

  async function handleRestock(productId) {
    setActionError(null);
    try {
      await restockProduct({ productId, quantity: 10 });
      reloadDashboard();
    } catch (err) {
      setActionError(err);
    }
  }

  async function handleSoftDelete(productId) {
    setActionError(null);
    try {
      await deleteAdminProduct(productId);
      reloadDashboard();
    } catch (err) {
      setActionError(err);
    }
  }

  async function handleAddProduct(e) {
    e.preventDefault();
    if (!newProduct.name.trim()) return;
    setActionError(null);
    try {
      await createAdminProduct({
        name: newProduct.name.trim(),
        unitPrice: Number(newProduct.unitPrice || 0),
        stock: Number(newProduct.stock || 0),
      });
      setNewProduct({ name: "", unitPrice: "", stock: "" });
      reloadDashboard();
    } catch (err) {
      setActionError(err);
    }
  }

  async function handleReplyComplaint(complaintId) {
    const message = replyText[complaintId] || "";
    if (!message.trim()) return;
    setActionError(null);
    try {
      await replyToComplaint(complaintId, { message });
      setReplyText((prev) => ({ ...prev, [complaintId]: "" }));
      reloadDashboard();
    } catch (err) {
      setActionError(err);
    }
  }

  const displayedError = actionError || state.error;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Admin Dashboard</h1>
          <p className="text-xs text-slate-500">
            Daily summary, metrics, low-stock alerts, inventory, complaints, and returns.
          </p>
        </div>
        {role === "admin" ? (
          <button
            type="button"
            onClick={reloadDashboard}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
          >
            Refresh Dashboard
          </button>
        ) : null}
      </div>

      {role !== "admin" ? (
        <Empty
          title="Admin role required"
          description="Switch the role selector in the top bar to Admin to view the owner dashboard."
        />
      ) : state.loading ? (
        <Loading label="Loading admin dashboard..." />
      ) : displayedError ? (
        <ErrorState error={displayedError} onRetry={reloadDashboard} />
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Orders ({state.summary?.date})</p>
              <p className="mt-1 text-xl font-semibold">{state.summary?.orders ?? 0}</p>
            </div>
            <div className="rounded border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Paid Revenue</p>
              <p className="mt-1 text-xl font-semibold">
                {state.summary?.currency || "INR"} {state.summary?.revenue ?? 0}
              </p>
            </div>
            <div className="rounded border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Low Stock Alerts</p>
              <p className="mt-1 text-xl font-semibold">{state.summary?.lowStock ?? 0}</p>
            </div>
            <div className="rounded border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Time Saved (Copilot)</p>
              <p className="mt-1 text-xl font-semibold">
                {state.metrics?.timeSavedPercent ?? 0}% ({state.metrics?.tasksHandled ?? 0} tasks)
              </p>
            </div>
          </section>

          <section className="rounded border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">Low Stock Alerts</h2>
            <div className="mt-3">
              {state.alerts.length === 0 ? (
                <Empty title="No low-stock alerts" description="All inventory levels are healthy." />
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {state.alerts.map((alert) => (
                    <li
                      key={alert.productId}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <span>
                        {alert.name} —{" "}
                        <span className="font-medium text-red-700">
                          {alert.stock} left
                        </span>{" "}
                        (threshold {alert.threshold})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRestock(alert.productId)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100"
                      >
                        Restock +10
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="rounded border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">Inventory</h2>
              <form onSubmit={handleAddProduct} className="flex flex-wrap gap-2 text-xs">
                <input
                  type="text"
                  placeholder="Product name"
                  value={newProduct.name}
                  onChange={(e) => setNewProduct((p) => ({ ...p, name: e.target.value }))}
                  className="rounded border border-slate-300 px-2.5 py-1"
                />
                <input
                  type="number"
                  placeholder="Price (INR)"
                  value={newProduct.unitPrice}
                  onChange={(e) => setNewProduct((p) => ({ ...p, unitPrice: e.target.value }))}
                  className="w-28 rounded border border-slate-300 px-2.5 py-1"
                />
                <input
                  type="number"
                  placeholder="Stock"
                  value={newProduct.stock}
                  onChange={(e) => setNewProduct((p) => ({ ...p, stock: e.target.value }))}
                  className="w-20 rounded border border-slate-300 px-2.5 py-1"
                />
                <button
                  type="submit"
                  className="rounded bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800"
                >
                  Add Item
                </button>
              </form>
            </div>

            <div className="mt-3">
              {state.products.length === 0 ? (
                <Empty title="No products" description="Add your first wholesale SKU above." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2 pr-4">Name</th>
                        <th className="py-2 pr-4">Price</th>
                        <th className="py-2 pr-4">Stock</th>
                        <th className="py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.products.map((product) => (
                        <tr key={product.id} className="border-b border-slate-100">
                          <td className="py-2 pr-4 font-medium">{product.name}</td>
                          <td className="py-2 pr-4">INR {product.unitPrice}</td>
                          <td className="py-2 pr-4">{product.stock}</td>
                          <td className="flex gap-2 py-2">
                            <button
                              type="button"
                              onClick={() => handleRestock(product.id)}
                              className="rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100"
                            >
                              +10
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSoftDelete(product.id)}
                              className="rounded border border-red-200 px-2 py-0.5 text-xs text-red-700 hover:bg-red-50"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900">Complaints</h2>
              <div className="mt-3 space-y-3">
                {state.complaints.length === 0 ? (
                  <Empty title="No complaints" description="No customer complaints logged." />
                ) : (
                  state.complaints.map((cmp) => (
                    <div key={cmp.id} className="rounded border border-slate-200 p-3 text-xs">
                      <div className="flex justify-between font-medium">
                        <span>
                          {cmp.id} ({cmp.customerName})
                        </span>
                        <span>{cmp.status}</span>
                      </div>
                      <p className="mt-1 text-slate-700">{cmp.subject}</p>
                      <div className="mt-2 flex gap-2">
                        <input
                          type="text"
                          value={replyText[cmp.id] || ""}
                          onChange={(e) =>
                            setReplyText((prev) => ({ ...prev, [cmp.id]: e.target.value }))
                          }
                          placeholder="Reply to customer..."
                          className="flex-1 rounded border border-slate-300 px-2 py-1"
                        />
                        <button
                          type="button"
                          onClick={() => handleReplyComplaint(cmp.id)}
                          className="rounded bg-slate-900 px-2.5 py-1 text-white"
                        >
                          Reply
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900">Returns</h2>
              <div className="mt-3 space-y-3">
                {state.returns.length === 0 ? (
                  <Empty title="No return requests" description="No pending or past returns." />
                ) : (
                  state.returns.map((ret) => (
                    <div key={ret.id} className="rounded border border-slate-200 p-3 text-xs">
                      <div className="flex justify-between font-medium">
                        <span>
                          {ret.id} — {ret.orderId}
                        </span>
                        <span>{ret.status}</span>
                      </div>
                      <p className="mt-1 text-slate-700">
                        {ret.item} x{ret.quantity} (INR {ret.refundAmount})
                      </p>
                      <p className="mt-0.5 text-slate-500">Reason: {ret.reason}</p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
