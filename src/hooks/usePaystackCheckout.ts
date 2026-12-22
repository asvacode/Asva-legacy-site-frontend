"use client";

import Paystack from "@paystack/inline-js";
import { useRef, useState } from "react";
import { PaymentObject } from "@/types/payment.types";
import {
  CheckoutOutcome,
  proceedToPayment,
  refreshOrderStatus,
} from "@/lib/payments/checkout";
import { verifyPayment } from "@/lib/payments/verifyPayment";

export default function usePaystackCheckout(callbacks?: {
  onSettled?: (outcome: CheckoutOutcome) => void;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const [outcome, setOutcome] = useState<CheckoutOutcome | null>(null);
  const processingPayment = useRef(false);

  function cleanup() {
    processingPayment.current = false;
    setIsLoading(false);
  }

  async function start(paymentDetail: PaymentObject) {
    if (processingPayment.current) {
      return;
    }

    processingPayment.current = true;
    setIsLoading(true);
    setOutcome(null);

    try {
      const result = await proceedToPayment(paymentDetail);
      if (result.kind !== "popup") {
        setOutcome(result);
        cleanup();
        if (["paid", "in_progress"].includes(result.kind)) {
          callbacks?.onSettled?.(result);
        }
        return;
      }

      const popup = new Paystack();
      popup.resumeTransaction(result.accessCode, {
        onSuccess: () => {
          void (async () => {
            setIsLoading(true);
            await verifyPayment(result.paymentReference);
            const refreshed = await refreshOrderStatus(result.orderId);
            setOutcome(refreshed);
            cleanup();
            callbacks?.onSettled?.(refreshed);
          })();
        },
        onCancel: () => {
          void (async () => {
            setIsLoading(true);
            try {
              await verifyPayment(result.paymentReference);
            } catch {
              // Ignore verification errors on close; order refresh will still report current state.
            }

            const refreshed = await refreshOrderStatus(result.orderId);
            cleanup();

            if (refreshed.kind === "paid" || refreshed.kind === "in_progress") {
              setOutcome(refreshed);
              callbacks?.onSettled?.(refreshed);
              return;
            }

            if (
              refreshed.kind === "pending" ||
              refreshed.kind === "order_status"
            ) {
              setOutcome(refreshed);
              return;
            }

            if (refreshed.kind === "message" && refreshed.needsSignIn) {
              setOutcome(refreshed);
              return;
            }

            setOutcome({
              kind: "message",
              message:
                "The payment window was closed before completion. If your card was declined, you can try again with another payment method.",
            });
          })();
        },
        onError: (paymentError) => {
          setOutcome({
            kind: "message",
            message: paymentError.message,
          });
          cleanup();
        },
      });
    } catch (error) {
      setOutcome({
        kind: "message",
        message:
          error instanceof Error
            ? error.message
            : "Error when processing payment. Try again later.",
      });
      cleanup();
    }
  }

  return { start, isLoading, outcome };
}
