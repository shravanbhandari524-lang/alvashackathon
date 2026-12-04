"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Empty from "@/components/Empty";
import ErrorState from "@/components/ErrorState";
import Loading from "@/components/Loading";
import MockCheckoutDialog from "@/components/orders/MockCheckoutDialog";
import OrderDetail from "@/components/orders/OrderDetail";
import { getOrderById } from "@/lib/api";
import { useRole } from "@/lib/role-context";
import { useCheckout } from "@/lib/useCheckout";

function OrderDetailContent() {
  const params = useParams();
  const orderId = decodeURIComponent(String(params?.id || ""));
  const { role, userId } = useRole();
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    loading: true,
    order: null,
    error: null,
  });
  const [invoiceError, setInvoiceError] = useState(null);

  const reloadOrder = useCallback(() => {
    if (!orderId) return;
    setInvoiceError(null);
    setState((prev) => ({ ...prev, loading: true, error: null }));
    setRefreshTick((n) => n + 1);
  }, [orderId]);

  const {
    checkoutStatus,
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
      reloadOrder();
    },
  });

  useEffect(() => {
    if (!orderId) return undefined;

    let active = true;
    getOrderById(orderId)
      .then((data) => {
        if (!active) return;
        setState({
          loading: false,
          order: data || null,
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          loading: false,
          order: null,
          error: err,
        });
      });

    return () => {
      active = false;
    };
  }, [orderId, refreshTick, role, userId]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {invoiceError ? (
        <ErrorState
          error={invoiceError}
          onRetry={() => setInvoiceError(null)}
        />
      ) : null}

      {state.loading ? (
        <Loading label={`Loading order ${orderId}...`} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={reloadOrder} />
      ) : !state.order ? (
        <Empty
          title="Order not found"
          description="This order could not be found for your account."
        />
      ) : (
        <OrderDetail
          order={state.order}
          onPay={(id) => {
            setInvoiceError(null);
            startCheckout(id);
          }}
          isProcessing={isProcessing}
          checkoutStatus={checkoutStatus}
          checkoutError={checkoutError}
          checkoutNotice={checkoutNotice}
          onRetryCheckout={() => {
            clearCheckoutState();
            startCheckout(state.order.id);
          }}
          onInvoiceError={(err) => setInvoiceError(err)}
        />
      )}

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

export default function OrderDetailPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <Suspense fallback={<Loading label="Loading order details..." />}>
        <OrderDetailContent />
      </Suspense>
    </div>
  );
}
