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
  const identityKey = `${role}:${userId}`;
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState({
    key: identityKey,
    loading: true,
    order: null,
    error: null,
  });
  const [invoiceErrorState, setInvoiceErrorState] = useState({
    key: identityKey,
    error: null,
  });

  const isIdentityMatched = state.key === identityKey;
  const viewLoading = !isIdentityMatched || state.loading;
  const viewOrder = isIdentityMatched ? state.order : null;
  const viewError = isIdentityMatched ? state.error : null;
  const invoiceError =
    invoiceErrorState.key === identityKey ? invoiceErrorState.error : null;

  const reloadOrder = useCallback(() => {
    if (!orderId) return;
    setInvoiceErrorState({ key: identityKey, error: null });
    setState({ key: identityKey, loading: true, order: null, error: null });
    setRefreshTick((n) => n + 1);
  }, [orderId, identityKey]);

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
          key: identityKey,
          loading: false,
          order: data || null,
          error: null,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          key: identityKey,
          loading: false,
          order: null,
          error: err,
        });
      });

    return () => {
      active = false;
    };
  }, [orderId, refreshTick, identityKey]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {invoiceError ? (
        <ErrorState
          error={invoiceError}
          onRetry={() => setInvoiceErrorState({ key: identityKey, error: null })}
        />
      ) : null}

      {viewLoading ? (
        <Loading label={`Loading order ${orderId}...`} />
      ) : viewError ? (
        <ErrorState error={viewError} onRetry={reloadOrder} />
      ) : !viewOrder ? (
        <Empty
          title="Order not found"
          description="This order could not be found for your account."
        />
      ) : (
        <OrderDetail
          order={viewOrder}
          onPay={(id) => {
            setInvoiceErrorState({ key: identityKey, error: null });
            startCheckout(id);
          }}
          isProcessing={isProcessing}
          checkoutStatus={isIdentityMatched ? checkoutStatus : "idle"}
          checkoutError={isIdentityMatched ? checkoutError : null}
          checkoutNotice={isIdentityMatched ? checkoutNotice : ""}
          onRetryCheckout={() => {
            clearCheckoutState();
            startCheckout(viewOrder.id);
          }}
          onInvoiceError={(err) =>
            setInvoiceErrorState({ key: identityKey, error: err })
          }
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
