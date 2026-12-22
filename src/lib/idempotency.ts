interface StoredOrderKey {
  fingerprint: string;
  key: string;
}

const ORDER_STORAGE_KEY = "asva:checkout:order";
const PAYMENT_STORAGE_PREFIX = "asva:checkout:payment:";

let orderEntry: StoredOrderKey | null = null;
let orderEntryLoaded = false;
const paymentEntries = new Map<string, string | null>();

function createUuidV4(): string {
  const cryptoApi = globalThis.crypto;

  if (typeof cryptoApi?.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }

  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("Secure random number generation is unavailable.");
  }

  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readOrderEntry(): StoredOrderKey | null {
  if (orderEntryLoaded) {
    return orderEntry;
  }

  orderEntryLoaded = true;
  try {
    const stored = globalThis.sessionStorage.getItem(ORDER_STORAGE_KEY);
    if (!stored) {
      return null;
    }

    const parsed: unknown = JSON.parse(stored);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "fingerprint" in parsed &&
      typeof parsed.fingerprint === "string" &&
      "key" in parsed &&
      typeof parsed.key === "string"
    ) {
      orderEntry = { fingerprint: parsed.fingerprint, key: parsed.key };
    }
  } catch {
    orderEntry = null;
  }

  return orderEntry;
}

function saveOrderEntry(entry: StoredOrderKey): void {
  orderEntry = entry;
  orderEntryLoaded = true;
  try {
    globalThis.sessionStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // Keep the entry in memory when sessionStorage is unavailable.
  }
}

export function getOrderKey(fingerprint: string): string {
  const stored = readOrderEntry();
  if (stored?.fingerprint === fingerprint) {
    return stored.key;
  }

  const entry = { fingerprint, key: createUuidV4() };
  saveOrderEntry(entry);
  return entry.key;
}

export function replaceOrderKey(fingerprint: string): string {
  const entry = { fingerprint, key: createUuidV4() };
  saveOrderEntry(entry);
  return entry.key;
}

export function clearOrderKey(): void {
  orderEntry = null;
  orderEntryLoaded = true;
  try {
    globalThis.sessionStorage.removeItem(ORDER_STORAGE_KEY);
  } catch {
    // Keep the in-memory clear when sessionStorage is unavailable.
  }
}

export function getPaymentKey(orderId: string | number): string {
  const storageKey = `${PAYMENT_STORAGE_PREFIX}${orderId}`;
  if (paymentEntries.has(storageKey)) {
    return paymentEntries.get(storageKey) ?? createAndSavePaymentKey(storageKey);
  }

  try {
    const stored = globalThis.sessionStorage.getItem(storageKey);
    if (stored) {
      paymentEntries.set(storageKey, stored);
      return stored;
    }
  } catch {
    // Fall back to the in-memory key below.
  }

  return createAndSavePaymentKey(storageKey);
}

function createAndSavePaymentKey(storageKey: string): string {
  const key = createUuidV4();
  paymentEntries.set(storageKey, key);
  try {
    globalThis.sessionStorage.setItem(storageKey, key);
  } catch {
    // Keep the key in memory when sessionStorage is unavailable.
  }
  return key;
}

export function clearPaymentKey(orderId: string | number): void {
  const storageKey = `${PAYMENT_STORAGE_PREFIX}${orderId}`;
  paymentEntries.delete(storageKey);
  try {
    globalThis.sessionStorage.removeItem(storageKey);
  } catch {
    // Keep the in-memory clear when sessionStorage is unavailable.
  }
}

export function replacePaymentKey(orderId: string | number): string {
  const storageKey = `${PAYMENT_STORAGE_PREFIX}${orderId}`;
  clearPaymentKey(orderId);
  return createAndSavePaymentKey(storageKey);
}

export function clearAllPaymentKeys(): void {
  const keys = new Set(paymentEntries.keys());

  try {
    const storage = globalThis.sessionStorage;
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(PAYMENT_STORAGE_PREFIX)) {
        keys.add(key);
      }
    }
  } catch {
    // In-memory payment keys are still cleared below.
  }

  for (const key of keys) {
    paymentEntries.set(key, null);
    try {
      globalThis.sessionStorage.removeItem(key);
    } catch {
      // Keep the in-memory clear when sessionStorage is unavailable.
    }
  }
}
