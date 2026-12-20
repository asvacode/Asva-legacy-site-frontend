import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  clearOrderKey,
  clearPaymentKey,
  getOrderKey,
  getPaymentKey,
} from "../idempotency.ts";
import { proceedToPayment } from "./checkout.ts";

const storage = new Map<string, string>();

Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  },
});

const checkout = {
  email: "member@example.test",
  amount: 2000,
  currency: "NGN",
  description: "creating an account",
  purpose: "MEMBERSHIP" as const,
};

function response(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): void {
  globalThis.fetch = (async (input, init) =>
    handler(String(input), init)) as typeof fetch;
}

function requestBody(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

function order(status: string, id = "ord-1", extra: Record<string, unknown> = {}) {
  return { order_id: id, status, ...extra };
}

function pendingPayment() {
  return { status: "PENDING", access_code: "paystack-access-code" };
}

beforeEach(() => {
  storage.clear();
  clearOrderKey();
  for (const id of ["ord-1", "ord-terminal", "ord-paid", "ord-flight", "ord-exhausted"]) {
    clearPaymentKey(id);
  }
});

test("reuses an order key for the same fingerprint and replaces it when inputs change", () => {
  const first = getOrderKey("same-fingerprint");
  assert.equal(getOrderKey("same-fingerprint"), first);
  assert.notEqual(getOrderKey("changed-fingerprint"), first);
});

test("keeps the order key when a pending order proceeds to payment", async () => {
  const sentKeys: unknown[] = [];
  setFetch((url, init) => {
    if (url.endsWith("/api/payments/orders")) {
      sentKeys.push(requestBody(init).idempotency_key);
      return response(200, order("PENDING"));
    }
    return response(200, pendingPayment());
  });

  const outcome = await proceedToPayment(checkout);
  const fingerprint = JSON.stringify([null, checkout.email, 2000, "NGN", "MEMBERSHIP"]);

  assert.equal(outcome.kind, "popup");
  assert.equal(getOrderKey(fingerprint), sentKeys[0]);
});

test("retries order 500 responses twice with the same order key", async () => {
  const sentKeys: unknown[] = [];
  let orderRequests = 0;
  setFetch((url, init) => {
    if (url.endsWith("/api/payments/orders")) {
      orderRequests += 1;
      sentKeys.push(requestBody(init).idempotency_key);
      return orderRequests < 3
        ? response(500, { message: "temporary failure" })
        : response(200, order("PENDING"));
    }
    return response(200, pendingPayment());
  });

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "popup");
  assert.equal(orderRequests, 3);
  assert.equal(new Set(sentKeys).size, 1);
});

test("stops order retries after two retries and retains the key", async () => {
  const sentKeys: unknown[] = [];
  let orderRequests = 0;
  setFetch((url, init) => {
    orderRequests += 1;
    sentKeys.push(requestBody(init).idempotency_key);
    return response(500, { message: "temporary failure" });
  });

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "message");
  assert.equal(orderRequests, 3);
  assert.equal(new Set(sentKeys).size, 1);
});

test("replaces a terminal order key once and stops on a second terminal order", async () => {
  const sentKeys: unknown[] = [];
  let orderRequests = 0;
  setFetch((_url, init) => {
    orderRequests += 1;
    sentKeys.push(requestBody(init).idempotency_key);
    return response(
      200,
      order(orderRequests === 1 ? "FAILED" : "CANCELLED", "ord-terminal"),
    );
  });

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "message");
  assert.match(outcome.message, /try again later/i);
  assert.equal(orderRequests, 2);
  assert.notEqual(sentKeys[0], sentKeys[1]);
});

test("replaces an order key once for KEY_CONFLICT", async () => {
  const sentKeys: unknown[] = [];
  let orderRequests = 0;
  setFetch((url, init) => {
    if (url.endsWith("/api/payments/orders")) {
      orderRequests += 1;
      sentKeys.push(requestBody(init).idempotency_key);
      return orderRequests === 1
        ? response(409, { code: "KEY_CONFLICT" })
        : response(200, order("PENDING"));
    }
    return response(200, pendingPayment());
  });

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "popup");
  assert.notEqual(sentKeys[0], sentKeys[1]);
});

test("a paid order clears its keys and does not start payment", async () => {
  getOrderKey("paid-order-fingerprint");
  getPaymentKey("ord-paid");
  let paymentRequests = 0;
  setFetch((url) => {
    if (url.endsWith("/api/payments/orders")) {
      return response(200, order("SUCCEEDED", "ord-paid"));
    }
    paymentRequests += 1;
    return response(200, pendingPayment());
  });

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "paid");
  assert.equal(paymentRequests, 0);
  assert.equal(storage.has("asva:checkout:order"), false);
  assert.equal(storage.has("asva:checkout:payment:ord-paid"), false);
});

test("reuses the payment key when retrying after a network error", async () => {
  const paymentKeys: unknown[] = [];
  let paymentRequests = 0;
  setFetch((url, init) => {
    if (url.endsWith("/api/payments/orders")) {
      return response(200, order("PENDING"));
    }
    if (url.endsWith("/api/payments/initialize")) {
      paymentRequests += 1;
      paymentKeys.push(requestBody(init).idempotency_key);
      if (paymentRequests === 1) {
        throw new Error("network unavailable");
      }
      return response(200, pendingPayment());
    }
    throw new Error(`Unexpected request: ${url}`);
  });

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "popup");
  assert.equal(paymentRequests, 2);
  assert.equal(paymentKeys[0], paymentKeys[1]);
});

test("keeps the payment key after returning an access code for the popup", async () => {
  setFetch((url) =>
    url.endsWith("/api/payments/orders")
      ? response(200, order("PENDING"))
      : response(200, pendingPayment()),
  );

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "popup");
  assert.ok(storage.has("asva:checkout:payment:ord-1"));
});

test("IN_FLIGHT clears the payment key and keeps the order key", async () => {
  setFetch((url) => {
    if (url.endsWith("/api/payments/orders")) {
      return response(200, order("PENDING", "ord-flight"));
    }
    if (url.endsWith("/api/payments/initialize")) {
      return response(409, { code: "IN_FLIGHT" });
    }
    return response(200, order("PENDING", "ord-flight"));
  });

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "in_progress");
  assert.ok(storage.has("asva:checkout:order"));
  assert.equal(storage.has("asva:checkout:payment:ord-flight"), false);
});

test("EXHAUSTED clears both keys", async () => {
  setFetch((url) => {
    if (url.endsWith("/api/payments/orders")) {
      return response(200, order("PENDING", "ord-exhausted"));
    }
    return response(409, { code: "EXHAUSTED" });
  });

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "message");
  assert.equal(storage.has("asva:checkout:order"), false);
  assert.equal(storage.has("asva:checkout:payment:ord-exhausted"), false);
});

test("continues using in-memory keys when sessionStorage throws", async () => {
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: () => {
        throw new Error("storage unavailable");
      },
      setItem: () => {
        throw new Error("storage unavailable");
      },
      removeItem: () => {
        throw new Error("storage unavailable");
      },
    },
  });
  setFetch((url) =>
    url.endsWith("/api/payments/orders")
      ? response(200, order("PENDING"))
      : response(200, pendingPayment()),
  );

  const outcome = await proceedToPayment(checkout);

  assert.equal(outcome.kind, "popup");
});
