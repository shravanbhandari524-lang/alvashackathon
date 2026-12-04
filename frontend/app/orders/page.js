"use client";

import { useCallback, useEffect, useState } from "react";
import DateRangeFilter from "@/components/DateRangeFilter";
import ErrorState from "@/components/ErrorState";
import MockCheckoutDialog from "@/components/orders/MockCheckoutDialog";
import OrderList from "@/components/orders/OrderList";
import { getOrders } from "@/lib/api";
import { useRole } from "@/lib/role-context";
import { useCheckout } from "@/lib/useCheckout";

export default function OrdersPage() {
  const { role, userId, currentUser } = useRole();
  const identityKey = `${role}:${userId}`;
  const [dateRange, setDateRange] = useState({ from: "", to: "" });
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    key: identityKey,
    loading: true,
    orders: [],
    error: null,
  });
  const [invoiceErrorState, setInvoiceErrorState] = useState({
    key: identityKey,
    error: null,
  });

  const isIdentityMatched = state.key === identityKey;
  const viewLoading = !isIdentityMatched || state.loading;
  const viewOrders = isIdentityMatched ? state.orders : [];
  const viewError = isIdentityMatched ? state.error : null;
  const invoiceError =
    invoiceErrorState.key === identityKey ? invoiceErrorState.error : null;

  const reloadOrders = useCallback(() => {
    setInvoiceErrorState({ key: identityKey, error: null });
    setState({ key: identityKey, loading: true, orders: [], error: null });
    setRefreshTick((n) => n + 1);
  }, [identityKey]);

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
    getOrders({ from: dateRange.from, to: dateRange.to })
      .then((data) => {
        if (!active) return;
        setState({
          key: identityKey,
          loading: false,
          orders: Array.isArray(data) ? data : [],
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          key: identityKey,
          loading: false,
          orders: [],
          error: err,
        });
      });

    return () => {
      active = false;
    };
  }, [refreshTick, identityKey, dateRange.from, dateRange.to]);

  const bannerError = invoiceError || (isIdentityMatched ? checkoutError : null);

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

      {checkoutNotice && isIdentityMatched && !bannerError ? (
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
            setInvoiceErrorState({ key: identityKey, error: null });
            clearCheckoutState();
          }}
        />
      ) : null}

      <DateRangeFilter
        from={dateRange.from}
        to={dateRange.to}
        onChange={setDateRange}
      />

      <OrderList
        orders={viewOrders}
        loading={viewLoading}
        error={viewError}
        onRetry={reloadOrders}
        onPay={(orderId) => {
          setInvoiceErrorState({ key: identityKey, error: null });
          startCheckout(orderId);
        }}
        activeOrderId={activeOrderId}
        isProcessing={isProcessing}
        onInvoiceError={(err) =>
          setInvoiceErrorState({ key: identityKey, error: err })
        }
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
