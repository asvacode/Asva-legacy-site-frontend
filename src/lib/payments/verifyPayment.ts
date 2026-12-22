import { API_URL } from "../config";
import { PaymentObject } from "@/types/payment.types";

export async function verifyPayment(
  paymentReference: string
) {
  try {
    
    await fetch(`${API_URL}/api/payments/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reference: paymentReference
      }),
    });

    return;
  } catch (e) {
    throw Error(`${e instanceof Error ? e.message : e}`);
  }
}
