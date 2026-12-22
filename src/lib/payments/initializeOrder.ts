import { API_URL } from "../config.ts";
import type { PaymentObject } from "../../types/payment.types.ts";

export interface ApiResult {
  status: number;
  ok: boolean;
  data: unknown;
}

async function readResponse(response: Response): Promise<ApiResult> {
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // The caller handles an absent or malformed response body explicitly.
  }

  return { status: response.status, ok: response.ok, data };
}

export default async function initializeOrder(
  checkout: PaymentObject,
  idempotencyKey: string,
): Promise<ApiResult> {
  const identity = checkout.userId !== undefined
    ? { user_id: checkout.userId }
    : { guest_email: checkout.email };
  console.log(checkout);
  const response = await fetch(`${API_URL}/api/payments/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...identity,
      amount: checkout.amount,
      currency: checkout.currency,
      purpose: checkout.purpose,
      idempotency_key: idempotencyKey,
    }),
  });

  return readResponse(response);
}

export async function fetchOrder(orderId: string | number): Promise<ApiResult> {
  const response = await fetch(
    `${API_URL}/api/payments/orders/${encodeURIComponent(orderId)}`,
  );
  return readResponse(response);
}
