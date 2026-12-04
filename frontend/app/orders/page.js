"use client";

import { useEffect, useState } from "react";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import {
  createPayment,
  downloadInvoice,
  getOrderById,
  getOrders,
  verifyPayment,
} from "@/lib/api";
import { useRole } from "@/lib/role-context";

export default function OrdersPage() {
  const { role, userId } = useRole();
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    loading: true,
    orders: [],
    error: null,
  });
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    let active = true;
    getOrders()
      .then((data) => {
        if (!active) return;
        setState({
          loading: false,
          orders: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          loading: false,
          orders: [],
          error: err,
        });
      });

    return () => {
      active = false;
    };
  }, [refreshTick, role, userId]);

  function reloadOrders() {
    setSelectedOrder(null);
    setActionError(null);
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setRefreshTick((n) => n + 1);
  }

  async function handleSelectOrder(orderId) {
    setDetailLoading(true);
    setActionError(null);
    try {
      const detail = await getOrderById(orderId);
      setSelectedOrder(detail);
    } catch (err) {
      setActionError(err);
    } finally {
      setDetailLoading(false);
    }
  }

  async function handlePayOrder(orderId) {
    setActionError(null);
    setStatusMessage("");
    try {
      const created = await createPayment({ orderId });
      const verified = await verifyPayment({
        razorpay_order_id: created.razorpayOrderId,
        razorpay_payment_id: `pay_mock_${orderId}`,
        razorpay_signature: "mock_signature",
      });
      setStatusMessage(`Payment ${verified.status} for ${verified.orderId}.`);
      reloadOrders();
      await handleSelectOrder(orderId);
    } catch (err) {
      setActionError(err);
    }
  }

  async function handleDownloadInvoice(orderId) {
    setActionError(null);
    try {
      const { blob, filename } = await downloadInvoice(orderId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err);
    }
  }

  const displayedError = actionError || state.error;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Orders</h1>
          <p className="text-xs text-slate-500">
            Scoped to x-user-id: {userId} (x-role: {role})
          </p>
        </div>
        <button
          type="button"
          onClick={reloadOrders}
          className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
        >
          Refresh Orders
        </button>
      </div>

      {statusMessage ? (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {statusMessage}
        </div>
      ) : null}

      {state.loading ? (
        <Loading label="Loading orders..." />
      ) : displayedError ? (
        <ErrorState error={displayedError} onRetry={reloadOrders} />
      ) : state.orders.length === 0 ? (
        <Empty
          title="No orders found"
          description="This customer has not placed any orders yet."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            {state.orders.map((order) => (
              <div
                key={order.id}
                className="rounded border border-slate-200 bg-white p-4 text-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">{order.id}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                    {order.paymentStatus}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {order.customerName} — {order.currency || "INR"} {order.totalAmount}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectOrder(order.id)}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    View Details
                  </button>
                  {order.paymentStatus !== "paid" ? (
                    <button
                      type="button"
                      onClick={() => handlePayOrder(order.id)}
                      className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      Pay Test (Razorpay)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDownloadInvoice(order.id)}
                      className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                    >
                      Download Invoice
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">Order Details</h2>
            <div className="mt-3">
              {detailLoading ? (
                <Loading label="Loading order details..." />
              ) : !selectedOrder ? (
                <Empty
                  title="Select an order"
                  description="Click 'View Details' on an order to inspect locked item prices."
                />
              ) : (
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Order: {selectedOrder.id}</span>
                    <span>Status: {selectedOrder.status}</span>
                  </div>
                  <ul className="divide-y divide-slate-100 border-y border-slate-200 py-1">
                    {(selectedOrder.items || []).map((item, idx) => (
                      <li key={`${item.productId}-${idx}`} className="flex justify-between py-2 text-xs">
                        <span>
                          {item.name} x {item.quantity} (@ INR {item.unitPrice})
                        </span>
                        <span className="font-medium">INR {item.lineTotal}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex justify-between font-semibold">
                    <span>Total</span>
                    <span>
                      {selectedOrder.currency || "INR"} {selectedOrder.totalAmount}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
