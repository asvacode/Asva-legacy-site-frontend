"use client";

import { Button } from "@/components/ui/button";
import { FormData } from "./types";
import { Loader2, ShieldCheck } from "lucide-react";
import usePaystackCheckout from "@/hooks/usePaystackCheckout";
import type { CheckoutOutcome } from "@/lib/payments/checkout";

export default function PaystackStep({
  form,
  onNext,
}: {
  form: FormData;
  onNext: (outcome: CheckoutOutcome) => void;
}) {
  const { start, isLoading, outcome } = usePaystackCheckout({
    onSettled: onNext,
  });

  const AMOUNT = 2000;
  const CURRENCY = "NGN";
  const formattedAmount = `₦${AMOUNT.toLocaleString()}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Complete Payment</h1>
        <p className="text-sm text-gray-500 mt-1">
          Pay{" "}
          <span className="font-semibold text-gray-700">{formattedAmount}</span>{" "}
          to complete your account creation.
        </p>
      </div>

      {/* Summary */}
      <div className="bg-green-50 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-500 uppercase tracking-wide font-medium">
            Amount
          </span>
          <span className="text-2xl font-bold text-green-600">
            {formattedAmount}
          </span>
        </div>

        <div className="h-px bg-green-100" />

        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-500 font-medium">Payment for</span>
          <span className="text-sm font-semibold text-gray-800">
            Account creation
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-500 font-medium">Email</span>
          <span className="text-sm font-semibold text-gray-800 truncate ml-4">
            {form.email}
          </span>
        </div>
      </div>

      {/* Info note */}
      <div className="flex gap-3 bg-gray-50 border border-gray-100 rounded-xl px-4 py-3">
        <ShieldCheck size={16} className="text-green-500 shrink-0 mt-0.5" />
        <p className="text-xs text-gray-600 leading-relaxed">
          You&apos;ll be taken to Paystack&apos;s secure checkout to pay with your card,
          bank transfer or USSD. You&apos;ll be brought back here once it&apos;s done.
        </p>
      </div>

      {outcome && (
        <div
          role="status"
          className={`rounded-lg px-3 py-2 text-sm ${
            outcome.kind === "paid"
              ? "bg-green-50 text-green-700"
              : "bg-amber-50 text-amber-800"
          }`}
        >
          <p>{outcome.message}</p>
          {outcome.kind === "message" && outcome.needsSignIn && (
            <a className="mt-1 inline-block font-semibold underline" href="/login">
              Sign in
            </a>
          )}
          {outcome.kind === "pending" && (
            <button
              type="button"
              onClick={() => onNext(outcome)}
              className="mt-2 inline-block font-semibold underline"
            >
              View pending order status
            </button>
          )}
        </div>
      )}

      {outcome?.kind !== "paid" && (
        <Button
          onClick={() =>
            start({
              email: form.email,
              amount: AMOUNT,
              currency: CURRENCY,
              description: "creating an account",
              purpose: "MEMBERSHIP",
            })
          }
          disabled={isLoading}
          className="bg-green-500 hover:bg-green-600 h-11 rounded-xl"
        >
          {isLoading && <Loader2 className="animate-spin mr-2" size={16} />}
          {isLoading ? "Processing..." : `Proceed to payment (${formattedAmount})`}
        </Button>
      )}
    </div>
  );
}