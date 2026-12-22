"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import StepIndicator from "./components/StepIndicator";
import SignUpStep from "./components/SignUpStep";
import { CheckoutOutcome } from "@/lib/payments/checkout";
import * as reactDynamic from "next/dynamic";
const PaystackStep = reactDynamic.default(
  () => import("./components/PaystackStep").then((c) => c.default),
  { ssr: false },
);
import PendingStep from "./components/PendingStep";
import { Step, FormData } from "./components/types";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default function JoinPage() {
  const router = useRouter();

  const [step, setStep] = useState<Step>(1);
  const [formData, setFormData] = useState<FormData>({
    name: "",
    email: "",
    password: "",
    username: "",
  });
  const [checkoutOutcome, setCheckoutOutcome] =
    useState<CheckoutOutcome | null>(null);
  const isPaid = checkoutOutcome?.kind === "paid";
  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center relative">
      {/*  Back Button */}
      <button
        onClick={() => {
          if (step === 3 && !isPaid) setStep(2);
          else if (step === 2) setStep(1);
          else if (step !== 3) router.back();
        }}
        className="absolute top-6 left-6 text-sm text-gray-400 hover:text-white transition"
      >
        ← Back
      </button>

      <div className="w-full max-w-md">
        <StepIndicator current={step} />

        {step === 1 && (
          <SignUpStep
            onNext={(data) => {
              setFormData(data);
              setStep(2);
            }}
          />
        )}

        {step === 2 && (
          <PaystackStep
            form={formData}
            onNext={(outcome) => {
              setCheckoutOutcome(outcome);
              setStep(3);
            }}
          />
        )}

        {step === 3 && (
          <PendingStep
            form={formData}
            outcome={checkoutOutcome}
            onOutcomeChange={setCheckoutOutcome}
            onRetryPayment={() => setStep(2)}
          />
        )}

        <Button
          onClick={() => router.push("/welcome")}
          className="h-11 w-full bg-green-80 hover:bg-green-100 rounded-xl mt-2"
        >
          Go to Welcome
        </Button>
      </div>
    </div>
  );
}
