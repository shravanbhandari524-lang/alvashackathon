"use client";

import { useCallback, useEffect, useState } from "react";
import ErrorState from "@/components/ErrorState";
import MockCheckoutDialog from "@/components/orders/MockCheckoutDialog";
import OrderList from "@/components/orders/OrderList";
import { getOrders } from "@/lib/api";
import { useRole } from "@/lib/role-context";
import { useCheckout } from "@/lib/useCheckout";

export default function OrdersPage() {
  const { role, userId, currentUser } = useRole();
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    loading: true,
    orders: [],
    error: null,
  });
  const [invoiceError, setInvoiceError] = useState(null);

  const reloadOrders = useCallback(() => {
    setInvoiceError(null);
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setRefreshTick((n) => n + 1);
  }, []);

  const {
    checkoutStatus,
    activeOrderId,
    checkoutError,
    checkoutNotice,
    mockDialog,
    isProcessing,
    startCheckout,
    handleMockSuccess,
    handleMockFail,
    handleMockClose,
    clearCheckoutState,
  } = useCheckout({
    onSuccess: () => {
      reloadOrders();
    },
  });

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

  const bannerError = invoiceError || checkoutError;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-on-surface">
            My Orders
          </h1>
          <p className="mt-0.5 text-sm text-on-surface-variant">
            Wholesale orders &amp; invoices for {currentUser ? currentUser.name : userId}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            clearCheckoutState();
            reloadOrders();
          }}
          className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg border border-outline-variant bg-surface-container-lowest px-3.5 py-2 text-sm font-medium text-on-surface transition-colors hover:bg-surface-container-low sm:self-auto"
        >
          Refresh
        </button>
      </div>

      {checkoutNotice && !bannerError ? (
        <div
          role="status"
          className={`rounded-xl border border-outline-variant px-4 py-3 text-sm ${
            checkoutStatus === "paid"
              ? "bg-secondary-container/70 text-on-secondary-container"
              : "bg-surface-container-low text-on-surface-variant"
          }`}
        >
          {checkoutNotice}
        </div>
      ) : null}

      {bannerError ? (
        <ErrorState
          error={bannerError}
          onRetry={() => {
            setInvoiceError(null);
            clearCheckoutState();
          }}
        />
      ) : null}

      <OrderList
        orders={state.orders}
        loading={state.loading}
        error={state.error}
        onRetry={reloadOrders}
        onPay={(orderId) => {
          setInvoiceError(null);
          startCheckout(orderId);
        }}
        activeOrderId={activeOrderId}
        isProcessing={isProcessing}
        onInvoiceError={(err) => setInvoiceError(err)}
      />

      <MockCheckoutDialog
        dialog={mockDialog}
        disabled={checkoutStatus === "verifying"}
        onSuccess={handleMockSuccess}
        onFail={handleMockFail}
        onClose={handleMockClose}
      />
    </div>
  );
}
