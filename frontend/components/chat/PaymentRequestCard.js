"use client";

import Link from "next/link";
import ErrorState from "@/components/ErrorState";
import InvoiceButton from "@/components/orders/InvoiceButton";
import MockCheckoutDialog from "@/components/orders/MockCheckoutDialog";
import PayButton from "@/components/orders/PayButton";
import { formatOrderId } from "@/lib/formatId";
import { formatPaymentRequestAmount } from "@/lib/money";
import { useCheckout } from "@/lib/useCheckout";

export default function PaymentRequestCard({
  paymentRequest,
  onPaymentSuccess = null,
}) {
  const {
    checkoutStatus,
    paidOrderId,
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
    onSuccess: async (verified) => {
      if (onPaymentSuccess) {
        await onPaymentSuccess(verified);
      }
    },
  });

  if (!paymentRequest) return null;

  const isPaid =
    checkoutStatus === "paid" && paidOrderId === paymentRequest.orderId;

  return (
    <div className="space-y-3 rounded-lg bg-surface-container-low p-3.5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-on-surface-variant">
              Payment Request ·{" "}
              <Link
                href={`/orders/${encodeURIComponent(paymentRequest.orderId)}`}
                title={paymentRequest.orderId}
                className="text-primary hover:underline"
              >
                {formatOrderId(paymentRequest.orderId)}
              </Link>
            </span>
            {isPaid ? (
              <span className="rounded-full bg-secondary-container px-2 py-0.5 text-xs font-medium text-on-secondary-container">
                Paid
              </span>
            ) : null}
          </div>
          <span className="text-xl font-semibold tracking-tight tabular-nums text-on-surface">
            {formatPaymentRequestAmount(
              paymentRequest.amount,
              paymentRequest.currency
            )}
          </span>
        </div>

        {isPaid ? (
          <InvoiceButton
            orderId={paymentRequest.orderId}
            label="Download Invoice"
          />
        ) : (
          <PayButton
            onPay={() => startCheckout(paymentRequest.orderId)}
            isProcessing={isProcessing}
            disabled={isProcessing}
          />
        )}
      </div>

      {!isPaid ? (
        <p className="text-xs text-on-surface-variant">
          Test UPI: <span className="font-mono text-on-surface">success@razorpay</span>{" "}
          succeeds ·{" "}
          <span className="font-mono text-on-surface">failure@razorpay</span> fails
        </p>
      ) : null}

      {checkoutNotice && !checkoutError ? (
        <p
          role="status"
          className={`text-xs ${
            isPaid
              ? "font-medium text-primary"
              : "text-on-surface-variant"
          }`}
        >
          {checkoutNotice}
        </p>
      ) : null}

      {checkoutError ? (
        <ErrorState
          error={checkoutError}
          onRetry={() => {
            clearCheckoutState();
            startCheckout(paymentRequest.orderId);
          }}
        />
      ) : null}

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
