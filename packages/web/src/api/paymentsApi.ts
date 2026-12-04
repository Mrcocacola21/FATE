import { API_BASE } from "./config";
import { ApiError, createApiClient, isRecord, type ApiClient } from "./client";
import { authClient } from "../auth/authStore";

/** An essence pack sold for real money; the price is in minor units (cents) of `currency`. */
export interface EssencePack {
  id: string;
  essence: number;
  bonus: number;
  amountMinor: number;
  currency: string;
}
export interface EssenceCheckout {
  orderId: string;
  url: string;
  provider: string;
}
export type EssenceOrderStatus = "PENDING" | "PAID" | "REFUNDED" | "FAILED";
export interface EssenceOrder {
  id: string;
  packId: string;
  essence: number;
  status: EssenceOrderStatus;
}

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const STATUSES: readonly string[] = ["PENDING", "PAID", "REFUNDED", "FAILED"];

function parsePack(value: unknown): EssencePack | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !isCount(value.essence) ||
    !isCount(value.bonus) ||
    !isCount(value.amountMinor) ||
    typeof value.currency !== "string"
  )
    return null;
  return {
    id: value.id,
    essence: value.essence,
    bonus: value.bonus,
    amountMinor: value.amountMinor,
    currency: value.currency,
  };
}

export function parseEssencePacks(value: unknown): EssencePack[] {
  const payments = isRecord(value) ? value.payments : undefined;
  if (!isRecord(payments) || !Array.isArray(payments.packs)) throw new ApiError("INVALID_RESPONSE");
  return payments.packs.map(parsePack).filter((pack): pack is EssencePack => pack !== null);
}

export function parseEssenceCheckout(value: unknown): EssenceCheckout {
  const checkout = isRecord(value) ? value.checkout : undefined;
  if (
    !isRecord(checkout) ||
    typeof checkout.orderId !== "string" ||
    typeof checkout.url !== "string" ||
    !/^https?:\/\//.test(checkout.url) ||
    typeof checkout.provider !== "string"
  )
    throw new ApiError("INVALID_RESPONSE");
  return { orderId: checkout.orderId, url: checkout.url, provider: checkout.provider };
}

export function parseEssenceOrder(value: unknown): EssenceOrder {
  const order = isRecord(value) ? value.order : undefined;
  if (
    !isRecord(order) ||
    typeof order.id !== "string" ||
    typeof order.packId !== "string" ||
    !isCount(order.essence) ||
    typeof order.status !== "string" ||
    !STATUSES.includes(order.status)
  )
    throw new ApiError("INVALID_RESPONSE");
  return {
    id: order.id,
    packId: order.packId,
    essence: order.essence,
    status: order.status as EssenceOrderStatus,
  };
}

export function createPaymentsApi(publicClient: ApiClient, authenticated: ApiClient) {
  return {
    /** Rejects with PAYMENTS_DISABLED (404) while buying essence is off. */
    packs: () => publicClient.request("/api/payments/packs", parseEssencePacks),
    checkout: (packId: string) =>
      authenticated.request("/api/payments/checkout", parseEssenceCheckout, {
        method: "POST",
        body: JSON.stringify({ packId }),
      }),
    order: (orderId: string) =>
      authenticated.request(`/api/payments/orders/${encodeURIComponent(orderId)}`, parseEssenceOrder),
  };
}
export const paymentsApi = createPaymentsApi(createApiClient(API_BASE), authClient);
