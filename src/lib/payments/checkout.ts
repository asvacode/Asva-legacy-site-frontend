import {
  clearOrderKey,
  clearAllPaymentKeys,
  clearPaymentKey,
  getOrderKey,
  getPaymentKey,
  replaceOrderKey,
  replacePaymentKey,
} from "../idempotency.ts";
import initializeOrder, { fetchOrder } from "./initializeOrder.ts";
import type { ApiResult } from "./initializeOrder.ts";
import { initializePayment } from "./initializePayment.ts";
import type { PaymentObject } from "../../types/payment.types.ts";

const PAID_STATUSES = new Set(["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"]);
const TERMINAL_ORDER_STATUSES = new Set(["FAILED", "CANCELLED", "EXPIRED"]);
const RETRY_LIMIT = 2;
const TRY_AGAIN_LATER =
  "We couldn't complete this request. Please try again later.";

interface Order {
  id: string | number;
  status: string;
  currentPayment?: {
    accessCode?: string;
    status?: string;
    reference?: string;
  };
}

export type CheckoutOutcome =
  | {
      kind: "popup";
      orderId: string | number;
      accessCode: string;
      paymentReference: string;
      message: string;
    }
  | {
      kind: "paid";
      order: Order;
      message: string;
    }
  | {
      kind: "pending";
      order: Order;
      message: string;
    }
  | {
      kind: "in_progress";
      order: Order;
      message: string;
    }
  | {
      kind: "order_status";
      order: Order;
      message: string;
    }
  | {
      kind: "message";
      message: string;
      needsSignIn?: boolean;
    };

// this type is used to indicate the status of an order after refreshing the order
export type RefreshOutcome = Exclude<CheckoutOutcome, { kind: "popup" }>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 *
 * @param data - The data to be parsed to extract the Order information from
 * @returns `Order` object if the data is successfully parsed and returns `null` if otherwise
 */
function parseOrder(data: unknown): Order | null {
  if (!isRecord(data)) return null;
  const rawOrder = isRecord(data.order) ? data.order : data;

  const id = rawOrder.order_id ?? rawOrder.id;
  const status = rawOrder.status;
  if (
    (typeof id !== "string" && typeof id !== "number") ||
    typeof status !== "string"
  ) {
    return null;
  }

  const currentPayment = isRecord(rawOrder.current_payment)
    ? rawOrder.current_payment
    : isRecord(rawOrder.currentPayment)
      ? rawOrder.currentPayment
      : undefined;

  return {
    id,
    status,
    ...(currentPayment
      ? {
          currentPayment: {
            ...(typeof currentPayment.access_code === "string"
              ? { accessCode: currentPayment.access_code }
              : typeof currentPayment.accessCode === "string"
                ? { accessCode: currentPayment.accessCode }
                : {}),
            ...(typeof currentPayment.status === "string"
              ? { status: currentPayment.status }
              : {}),
            ...(typeof currentPayment.reference === "string"
                ? {reference: currentPayment.reference}
                :{})
          },
        }
      : {}),
  };
}

/**
 *
 * @param data - The data to be parsed to extract the payment information from
 * @returns `status`, `reference` and `accessCode` if the data was successfully parsed and return `null` if otherwise
 */
function parsePayment(data: unknown): {
  status: string;
  reference?: string;
  accessCode?: string;
} | null {
  const rawPayment =
    isRecord(data) && isRecord(data.payment) ? data.payment : data;
  if (!isRecord(rawPayment) || typeof rawPayment.status !== "string") {
    return null;
  }

  return {
    status: rawPayment.status,
    ...(typeof rawPayment.access_code === "string"
      ? { accessCode: rawPayment.access_code }
      : typeof rawPayment.accessCode === "string"
        ? { accessCode: rawPayment.accessCode }
        : {}),
    ...(typeof rawPayment.reference === "string"
      ? { reference: rawPayment.reference }
      : {}),
  };
}

/**
 * Note that, code refers to some text sent from the backend and not the status code
 * @param data - The data to extract the success or error code from
 * @returns `undefined` if data cannot be parse else returns the code
 */
function getResponseErrorCode(data: unknown): string | undefined {
  if (!isRecord(data)) {
    return undefined;
  }
  if (typeof data.code === "string") {
    return data.code;
  }
  if (typeof data.error_code === "string") {
    return data.error_code;
  }
  if (isRecord(data.error) && typeof data.error.code === "string") {
    return data.error.code;
  }
  return undefined;
}

/**
 *
 * @param data unknown object from where the response message is to be extracted
 * @param fallback fallback message for when `data` could not be successfully parse
 * @returns the extracted message or the fallback message
 */
function responseMessage(data: unknown, fallback: string): string {
  if (!isRecord(data)) {
    return fallback;
  }
  for (const key of ["detail", "message", "error"]) {
    if (typeof data[key] === "string") {
      return data[key];
    }
    if (isRecord(data[key]) && typeof data[key].message === "string") {
      return data[key].message;
    }
  }
  return fallback;
}

function fingerprint(checkout: PaymentObject): string {
  return JSON.stringify([
    checkout.userId ?? null,
    checkout.userId === undefined ? checkout.email : null,
    checkout.amount,
    checkout.currency,
    checkout.purpose,
  ]);
}

function isTransient(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function signInPrompt(): Extract<CheckoutOutcome, { kind: "message" }> {
  return {
    kind: "message",
    message: "Please sign in to continue with payment.",
    needsSignIn: true,
  };
}

function paidOutcome(order: Order): Extract<CheckoutOutcome, { kind: "paid" }> {
  clearOrderKey();
  clearPaymentKey(order.id);
  return {
    kind: "paid",
    order,
    message: "Payment confirmed. Your order is paid.",
  };
}

function showRefreshedOrder(order: Order): RefreshOutcome {
  if (PAID_STATUSES.has(order.status)) {
    return paidOutcome(order);
  }
  if (order.status === "PENDING") {
    return {
      kind: "pending",
      order,
      message: "You can try paying again.",
    };
  }
  return {
    kind: "order_status",
    order,
    message: `The current order status is ${order.status}.`,
  };
}

export async function refreshOrderStatus(
  orderId: string | number,
): Promise<RefreshOutcome> {
  let result: ApiResult;
  try {
    result = await fetchOrder(orderId);
  } catch (error) {
    console.error("Unable to refresh order status.", error);
    return { kind: "message", message: TRY_AGAIN_LATER };
  }

  if (result.status === 401 || result.status === 403) {
    return signInPrompt();
  }
  if (result.status === 404) {
    clearOrderKey();
    clearPaymentKey(orderId);
    return {
      kind: "message",
      message: responseMessage(result.data, "This order no longer exists."),
    };
  }
  if (!result.ok) {
    return {
      kind: "message",
      message: responseMessage(result.data, TRY_AGAIN_LATER),
    };
  }

  const order = parseOrder(result.data);
  if (!order) {
    console.error(
      "Order status response did not contain a valid order.",
      result.data,
    );
    return { kind: "message", message: TRY_AGAIN_LATER };
  }

  return showRefreshedOrder(order);
}

/**
 *
 * @param checkout a payment object that will be used to create the order
 * @param orderKey a unique key generated to be used in creating the order
 * @returns `ApiResult` on successful creation and a `null` in the instance of an error
 */
async function requestOrder(
  checkout: PaymentObject,
  orderKey: string,
): Promise<ApiResult | null> {
  try {
    return await initializeOrder(checkout, orderKey);
  } catch (error) {
    console.error(
      "Order request failed before a response was received.",
      error,
    );
    return null;
  }
}

export async function proceedToPayment(
  checkout: PaymentObject,
): Promise<CheckoutOutcome> {
  const checkoutFingerprint = fingerprint(checkout);
  let orderKey = getOrderKey(checkoutFingerprint);
  let replacementUsed = false; // flag that checks if the order key has been previously replaced in the case of a key conflict error
  let paymentKeyReplaced=false;
  let retries = 0;
  let order: Order | null = null;

  while (!order) {
    const result = await requestOrder(checkout, orderKey);
    if (!result || isTransient(result.status)) {
      if (retries < RETRY_LIMIT) {
        retries += 1;
        continue;
      }
      return { kind: "message", message: TRY_AGAIN_LATER };
    }

    if (result.status === 409) {
      if (getResponseErrorCode(result.data) !== "KEY_CONFLICT") {
        console.error("Unexpected order conflict response. It wasn't conflicting idempotency keys that caused this", result.data);
        return { kind: "message", message: TRY_AGAIN_LATER };
      }
      console.error("Order idempotency key conflict; replacing the key.");
      if (replacementUsed) {
        return { kind: "message", message: TRY_AGAIN_LATER };
      }
      clearOrderKey();
      orderKey = replaceOrderKey(checkoutFingerprint);
      replacementUsed = true;
      continue;
    }

    if (result.status === 401 || result.status === 403) {
      return signInPrompt();
    }

    if (result.status >= 400 && result.status < 500) {
      clearOrderKey();
      clearAllPaymentKeys();
      return {
        kind: "message",
        message: responseMessage(
          result.data,
          "The order request was rejected.",
        ),
      };
    }

    if (!result.ok) {
      console.error(
        "Unexpected order response status.",
        result.status,
        result.data,
      );
      return { kind: "message", message: TRY_AGAIN_LATER };
    }

    order = parseOrder(result.data);
    if (!order) {
      console.error(
        "Order response did not contain a valid order.",
        result.data,
      );
      return { kind: "message", message: TRY_AGAIN_LATER };
    }

    if (PAID_STATUSES.has(order.status)) {
      return paidOutcome(order);
    }
    if (order.status === "PENDING") {
      break;
    }
    if (TERMINAL_ORDER_STATUSES.has(order.status)) {
      clearOrderKey();
      clearPaymentKey(order.id);
      if (replacementUsed) {
        return { kind: "message", message: TRY_AGAIN_LATER };
      }
      orderKey = replaceOrderKey(checkoutFingerprint);
      replacementUsed = true;
      order = null;
      continue;
    }

    console.error("Unexpected order status.", order.status, result.data);
    return { kind: "message", message: TRY_AGAIN_LATER };
  }

  let paymentKey = getPaymentKey(order.id);
  retries = 0;

  while (true) {
    let result: ApiResult | null;
    try {
      result = await initializePayment(order.id, paymentKey);
    } catch (error) {
      console.error(
        "Payment request failed before a response was received.",
        error,
      );
      result = null;
    }

    if (!result || isTransient(result.status)) {
      if (retries < RETRY_LIMIT) {
        retries += 1;
        continue;
      }
      return { kind: "message", message: TRY_AGAIN_LATER };
    }

    if (result.status === 409) {
      const code = getResponseErrorCode(result.data);
      if (code === "IN_FLIGHT") {
        clearPaymentKey(order.id);
        const refreshedOrder = await refreshOrderStatus(order.id);
        if (
          refreshedOrder.kind === "paid" ||
          refreshedOrder.kind === "message"
        ) {
          return refreshedOrder;
        }
        if (
          refreshedOrder.order.currentPayment?.accessCode &&
          refreshedOrder.order.currentPayment?.reference
        ) {
          return {
            kind: "popup",
            orderId: order.id,
            accessCode: refreshedOrder.order.currentPayment.accessCode,
            paymentReference: refreshedOrder.order.currentPayment.reference,
            message: "",
          };
        }
        return {
          kind: "in_progress",
          order: refreshedOrder.order,
          message:
            "A payment is already in progress. Please wait while it is confirmed.",
        };
      }
      if(code == "KEY_CONFLICT"){
        if(paymentKeyReplaced){
          return {
            kind: "message", 
            message: TRY_AGAIN_LATER
          }
        }
        clearPaymentKey(order.id);
        paymentKey = replacePaymentKey(order.id);
        paymentKeyReplaced = true;
        continue;
      }
      if (code === "EXHAUSTED") {
        clearOrderKey();
        clearPaymentKey(order.id);
        return {
          kind: "message",
          message:
            "This order has used all allowed payment attempts. Please start again.",
        };
      }
      if (code === "INELIGIBLE") {
        clearPaymentKey(order.id);
        return refreshOrderStatus(order.id);
      }

      console.error("Unexpected payment conflict response.", result.data);
      clearPaymentKey(order.id);
      return { kind: "message", message: TRY_AGAIN_LATER };
    }

    if (result.status === 401 || result.status === 403) {
      return signInPrompt();
    }
    if (result.status === 404) {
      clearOrderKey();
      clearPaymentKey(order.id);
      return {
        kind: "message",
        message: responseMessage(result.data, "This order no longer exists."),
      };
    }
    if (result.status >= 400 && result.status < 500) {
      clearPaymentKey(order.id);
      return {
        kind: "message",
        message: responseMessage(
          result.data,
          "The payment request was rejected.",
        ),
      };
    }
    if (!result.ok) {
      console.error(
        "Unexpected payment response status.",
        result.status,
        result.data,
      );
      clearPaymentKey(order.id);
      return { kind: "message", message: TRY_AGAIN_LATER };
    }

    const payment = parsePayment(result.data);
    if (
      payment?.accessCode &&
      payment?.reference &&
      (payment.status === "PENDING" || payment.status === "PROCESSING")
    ) {
      return {
        kind: "popup",
        orderId: order.id,
        accessCode: payment.accessCode,
        paymentReference: payment.reference,
        message: "",
      };
    }

    clearPaymentKey(order.id);
    return refreshOrderStatus(order.id);
  }
}
