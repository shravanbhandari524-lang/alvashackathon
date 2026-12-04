"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  createPayment,
  getOrderById,
  isMockMode,
  verifyPayment,
} from "@/lib/api";
import { loadRazorpayScript } from "@/lib/razorpay";

const VERIFY_POLL_ATTEMPTS = 3;
const VERIFY_POLL_INTERVAL_MS = 1500;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollOrderPaidStatus(orderId, attempts = VERIFY_POLL_ATTEMPTS) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const order = await getOrderById(orderId);
      if (order?.paymentStatus === "paid") {
        return {
          status: "paid",
          orderId: order.id,
          invoiceUrl: order.invoiceUrl || `/api/invoices/${order.id}`,
        };
      }
    } catch {
      // Continue remaining poll attempts when checking webhook completion.
    }
    if (i < attempts - 1) {
      await sleep(VERIFY_POLL_INTERVAL_MS);
    }
  }
  return null;
}

export function useCheckout({ onSuccess } = {}) {
  const inProgressRef = useRef(false);
  const tabLeftDuringCheckoutRef = useRef(false);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  const [state, setState] = useState({
    status: "idle", // idle | creating | modal_open | verifying | polling | paid | cancelled | error
    activeOrderId: null,
    paidOrderId: null,
    invoiceUrl: null,
    error: null,
    notice: "",
    mockDialog: null,
  });

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden" && inProgressRef.current) {
        tabLeftDuringCheckoutRef.current = true;
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const clearCheckoutState = useCallback(() => {
    if (inProgressRef.current) return;
    setState({
      status: "idle",
      activeOrderId: null,
      paidOrderId: null,
      invoiceUrl: null,
      error: null,
      notice: "",
      mockDialog: null,
    });
  }, []);

  const completePaidState = useCallback(async (verified) => {
    inProgressRef.current = false;
    tabLeftDuringCheckoutRef.current = false;
    setState({
      status: "paid",
      activeOrderId: null,
      paidOrderId: verified.orderId,
      invoiceUrl: verified.invoiceUrl || `/api/invoices/${verified.orderId}`,
      error: null,
      notice: `Payment verified for order ${verified.orderId}. Your invoice is ready to download.`,
      mockDialog: null,
    });
    if (onSuccessRef.current) {
      await onSuccessRef.current(verified);
    }
  }, []);

  const verifyOrPollOrder = useCallback(
    async (orderId, rzpPayload) => {
      setState((prev) => ({
        ...prev,
        status: "verifying",
        error: null,
        notice: "Verifying payment with server...",
        mockDialog: null,
      }));

      try {
        const verified = await verifyPayment(rzpPayload);
        if (verified?.status === "paid") {
          await completePaidState(verified);
          return;
        }
        throw new ApiError(
          "PAYMENT_NOT_CONFIRMED",
          "Payment verification did not confirm paid status. Checking order status...",
          400
        );
      } catch (verifyErr) {
        setState((prev) => ({
          ...prev,
          status: "polling",
          notice: "Verification interrupted. Checking whether payment completed...",
        }));

        const polled = await pollOrderPaidStatus(orderId);
        if (polled?.status === "paid") {
          await completePaidState(polled);
          return;
        }

        inProgressRef.current = false;
        tabLeftDuringCheckoutRef.current = false;
        setState((prev) => ({
          ...prev,
          status: "error",
          activeOrderId: null,
          error:
            verifyErr instanceof ApiError
              ? verifyErr
              : new ApiError(
                  "PAYMENT_VERIFY_FAILED",
                  verifyErr?.message ||
                    "Payment verification failed. Your order remains unpaid until confirmed.",
                  0
                ),
          notice: "",
          mockDialog: null,
        }));
      }
    },
    [completePaidState]
  );

  const startCheckout = useCallback(
    async (orderId) => {
      if (!orderId || inProgressRef.current) return;

      inProgressRef.current = true;
      tabLeftDuringCheckoutRef.current = false;

      setState({
        status: "creating",
        activeOrderId: orderId,
        paidOrderId: null,
        invoiceUrl: null,
        error: null,
        notice: "Preparing Razorpay test order...",
        mockDialog: null,
      });

      let paymentOrder;
      try {
        paymentOrder = await createPayment({ orderId });
      } catch (err) {
        inProgressRef.current = false;
        setState({
          status: "error",
          activeOrderId: null,
          paidOrderId: null,
          invoiceUrl: null,
          error: err,
          notice: "",
          mockDialog: null,
        });
        return;
      }

      if (isMockMode()) {
        setState((prev) => ({
          ...prev,
          status: "modal_open",
          notice: "",
          mockDialog: {
            orderId,
            razorpayOrderId: paymentOrder.razorpayOrderId,
            amount: paymentOrder.amount,
            currency: paymentOrder.currency,
            keyId: paymentOrder.keyId,
          },
        }));
        return;
      }

      let RazorpayConstructor;
      try {
        RazorpayConstructor = await loadRazorpayScript();
      } catch (scriptErr) {
        inProgressRef.current = false;
        setState({
          status: "error",
          activeOrderId: null,
          paidOrderId: null,
          invoiceUrl: null,
          error: new ApiError(
            "RAZORPAY_SCRIPT_ERROR",
            scriptErr?.message ||
              "Could not load Razorpay Checkout. Check your network and try again.",
            0
          ),
          notice: "",
          mockDialog: null,
        });
        return;
      }

      let settled = false;

      try {
        const rzp = new RazorpayConstructor({
          key: paymentOrder.keyId,
          amount: String(paymentOrder.amount),
          currency: paymentOrder.currency || "INR",
          name: "Asha Traders",
          description: `Order ${orderId}`,
          order_id: paymentOrder.razorpayOrderId,
          handler: async (rzpResponse) => {
            if (settled) return;
            settled = true;
            await verifyOrPollOrder(orderId, {
              razorpay_order_id: rzpResponse.razorpay_order_id,
              razorpay_payment_id: rzpResponse.razorpay_payment_id,
              razorpay_signature: rzpResponse.razorpay_signature,
            });
          },
          modal: {
            confirm_close: true,
            ondismiss: async () => {
              if (settled) return;
              settled = true;

              if (tabLeftDuringCheckoutRef.current) {
                setState((prev) => ({
                  ...prev,
                  status: "polling",
                  notice: "Checking order status after returning to tab...",
                }));
                const polled = await pollOrderPaidStatus(orderId, 2);
                if (polled?.status === "paid") {
                  await completePaidState(polled);
                  return;
                }
              }

              inProgressRef.current = false;
              tabLeftDuringCheckoutRef.current = false;
              setState({
                status: "cancelled",
                activeOrderId: null,
                paidOrderId: null,
                invoiceUrl: null,
                error: null,
                notice: "Checkout was closed before payment completed. Order remains unpaid.",
                mockDialog: null,
              });
            },
          },
        });

        rzp.on("payment.failed", (failureResponse) => {
          if (settled) return;
          settled = true;
          inProgressRef.current = false;
          tabLeftDuringCheckoutRef.current = false;

          const reason =
            failureResponse?.error?.description ||
            failureResponse?.error?.reason ||
            "Payment failed at Razorpay gateway. Your order remains unpaid.";

          setState({
            status: "error",
            activeOrderId: null,
            paidOrderId: null,
            invoiceUrl: null,
            error: new ApiError(
              failureResponse?.error?.code || "PAYMENT_FAILED",
              reason,
              400
            ),
            notice: "",
            mockDialog: null,
          });
        });

        setState((prev) => ({
          ...prev,
          status: "modal_open",
          notice: "Complete payment in Razorpay Checkout...",
        }));

        rzp.open();
      } catch (openErr) {
        settled = true;
        inProgressRef.current = false;
        tabLeftDuringCheckoutRef.current = false;
        setState({
          status: "error",
          activeOrderId: null,
          paidOrderId: null,
          invoiceUrl: null,
          error: new ApiError(
            "RAZORPAY_OPEN_ERROR",
            openErr?.message || "Unable to open Razorpay Checkout.",
            0
          ),
          notice: "",
          mockDialog: null,
        });
      }
    },
    [completePaidState, verifyOrPollOrder]
  );

  const handleMockSuccess = useCallback(async () => {
    const dialog = state.mockDialog;
    if (!dialog) return;
    await verifyOrPollOrder(dialog.orderId, {
      razorpay_order_id: dialog.razorpayOrderId,
      razorpay_payment_id: `pay_mock_${dialog.orderId}`,
      razorpay_signature: "mock_signature",
    });
  }, [state.mockDialog, verifyOrPollOrder]);

  const handleMockFail = useCallback(() => {
    inProgressRef.current = false;
    tabLeftDuringCheckoutRef.current = false;
    setState({
      status: "error",
      activeOrderId: null,
      paidOrderId: null,
      invoiceUrl: null,
      error: new ApiError(
        "PAYMENT_FAILED",
        "Simulated payment failure (failure@razorpay). Your order remains unpaid.",
        400
      ),
      notice: "",
      mockDialog: null,
    });
  }, []);

  const handleMockClose = useCallback(() => {
    inProgressRef.current = false;
    tabLeftDuringCheckoutRef.current = false;
    setState({
      status: "cancelled",
      activeOrderId: null,
      paidOrderId: null,
      invoiceUrl: null,
      error: null,
      notice: "Checkout was closed before payment completed. Order remains unpaid.",
      mockDialog: null,
    });
  }, []);

  const isProcessing =
    state.status === "creating" ||
    state.status === "modal_open" ||
    state.status === "verifying" ||
    state.status === "polling";

  return {
    checkoutStatus: state.status,
    activeOrderId: state.activeOrderId,
    paidOrderId: state.paidOrderId,
    invoiceUrl: state.invoiceUrl,
    checkoutError: state.error,
    checkoutNotice: state.notice,
    mockDialog: state.mockDialog,
    isProcessing,
    startCheckout,
    handleMockSuccess,
    handleMockFail,
    handleMockClose,
    clearCheckoutState,
  };
}
