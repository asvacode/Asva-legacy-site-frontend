import { API_URL } from "../config.ts";
import type { ApiResult } from "./initializeOrder.ts";

async function readResponse(response: Response): Promise<ApiResult> {
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // The caller handles an absent or malformed response body explicitly.
  }

  return { status: response.status, ok: response.ok, data };
}

export async function initializePayment(
  orderId: string | number,
  idempotencyKey: string,
): Promise<ApiResult> {
  const response = await fetch(`${API_URL}/api/payments/initialize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      order_id: orderId,
      idempotency_key: idempotencyKey,
    }),
  });

  return readResponse(response);
}
