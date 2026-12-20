"use client";

import { useState } from "react";
import { CheckCircle2, Clock, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormData } from "./types";
import { refreshOrderStatus, type CheckoutOutcome } from "@/lib/payments/checkout";

export default function PendingStep({
  form,
  outcome,
  onOutcomeChange,
  onRetryPayment,
}: {
  form: FormData;
  outcome: CheckoutOutcome | null;
  onOutcomeChange: (outcome: CheckoutOutcome) => void;
  onRetryPayment: () => void;
}) {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  const kind = outcome?.kind ?? "pending";
  const isPaid = kind === "paid";
  const orderId =
    outcome && "order" in outcome ? outcome.order.id : undefined;

  async function handleRefresh() {
    if (orderId === undefined) return;
    setRefreshing(true);
    try {
      const next = await refreshOrderStatus(orderId);
      onOutcomeChange(next);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="flex flex-col items-center text-center gap-5">
      {isPaid ? (
        <CheckCircle2 className="text-green-500" size={50} />
      ) : (
        <Clock className="text-amber-500" size={50} />
      )}

      <h1 className="text-2xl font-bold">
        {isPaid
          ? "Payment confirmed!"
          : kind === "in_progress"
            ? "Confirming your payment..."
            : kind === "order_status"
              ? "Order status update"
              : "You are almost in!"}
      </h1>

      <p className="text-sm text-gray-500 max-w-xs leading-relaxed">
        {outcome?.message ??
          `Hi ${form.username}, your registration is under review. Once our team verifies your payment, you can log in and access your dashboard.`}
      </p>

      <span
        className={`text-xs px-4 py-2 rounded-full ${
          isPaid
            ? "bg-green-100 text-green-700"
            : "bg-amber-100 text-amber-700"
        }`}
      >
        {isPaid
          ? "Payment received"
          : kind === "in_progress"
            ? "Verification in progress"
            : kind === "order_status" && outcome && "order" in outcome
              ? outcome.order.status
              : "Pending verification"}
      </span>

      {!isPaid && orderId !== undefined && (
        <Button
          type="button"
          variant="outline"
          disabled={refreshing}
          onClick={handleRefresh}
          className="h-11 w-full rounded-xl"
        >
          {refreshing ? (
            <Loader2 className="animate-spin mr-2" size={16} />
          ) : (
            <RefreshCw className="mr-2" size={16} />
          )}
          Refresh order status
        </Button>
      )}

      {!isPaid && (kind === "pending" || kind === "order_status") && (
        <Button
          type="button"
          variant="secondary"
          onClick={onRetryPayment}
          className="h-11 w-full rounded-xl"
        >
          Try payment again
        </Button>
      )}

      <Button
        onClick={() => router.push("/login")}
        className="h-11 w-full bg-green-500 hover:bg-green-600 rounded-xl mt-2"
      >
        Go to Login
      </Button>
    </div>
  );
}