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
  /** What the provider would charge this buyer, formatted (local currency, tax); null if unknown. */
  localizedPrice: string | null;
}
/** What the browser needs to open Paddle's overlay; the client token is public by design. */
export interface PaddleClientConfig {
  environment: "sandbox" | "production";
  clientToken: string;
}
export interface EssencePackOffer {
  provider: string;
  checkout: PaddleClientConfig | null;
  /** The player's next paid order is doubled. */
  firstPurchaseBonus: boolean;
  packs: EssencePack[];
}
/** The public price list (/pricing); `available` says whether packs can be bought right now. */
export interface EssenceCatalog {
  available: boolean;
  packs: EssencePack[];
}
export interface EssenceCheckout {
  orderId: string;
  /** A hosted page to go to, or null when the overlay opens `transactionId`. */
  url: string | null;
  transactionId: string | null;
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
    localizedPrice: typeof value.localizedPrice === "string" ? value.localizedPrice : null,
  };
}

function parseClientConfig(value: unknown): PaddleClientConfig | null {
  if (
    !isRecord(value) ||
    (value.environment !== "sandbox" && value.environment !== "production") ||
    typeof value.clientToken !== "string" ||
    value.clientToken.length === 0
  )
    return null;
  return { environment: value.environment, clientToken: value.clientToken };
}

export function parseEssencePacks(value: unknown): EssencePackOffer {
  const payments = isRecord(value) ? value.payments : undefined;
  if (
    !isRecord(payments) ||
    !Array.isArray(payments.packs) ||
    typeof payments.provider !== "string"
  )
    throw new ApiError("INVALID_RESPONSE");
  return {
    provider: payments.provider,
    checkout: parseClientConfig(payments.checkout),
    firstPurchaseBonus: payments.firstPurchaseBonus === true,
    packs: payments.packs.map(parsePack).filter((pack): pack is EssencePack => pack !== null),
  };
}

export function parseEssenceCatalog(value: unknown): EssenceCatalog {
  const catalog = isRecord(value) ? value.catalog : undefined;
  if (!isRecord(catalog) || !Array.isArray(catalog.packs) || typeof catalog.available !== "boolean")
    throw new ApiError("INVALID_RESPONSE");
  return {
    available: catalog.available,
    packs: catalog.packs.map(parsePack).filter((pack): pack is EssencePack => pack !== null),
  };
}

export function parseEssenceCheckout(value: unknown): EssenceCheckout {
  const checkout = isRecord(value) ? value.checkout : undefined;
  const url = isRecord(checkout) ? checkout.url : undefined;
  const transactionId = isRecord(checkout) ? checkout.transactionId : undefined;
  if (
    !isRecord(checkout) ||
    typeof checkout.orderId !== "string" ||
    typeof checkout.provider !== "string" ||
    // Only an http(s) page is ever opened.
    !(url === null || url === undefined || (typeof url === "string" && /^https?:\/\//.test(url))) ||
    !(transactionId === null || transactionId === undefined || typeof transactionId === "string") ||
    (typeof url !== "string" && typeof transactionId !== "string")
  )
    throw new ApiError("INVALID_RESPONSE");
  return {
    orderId: checkout.orderId,
    url: typeof url === "string" ? url : null,
    transactionId: typeof transactionId === "string" ? transactionId : null,
    provider: checkout.provider,
  };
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

export function createPaymentsApi(authenticated: ApiClient, publicClient: ApiClient) {
  return {
    /** The public price list; answers even while buying is off, and needs no account. */
    catalog: () => publicClient.request("/api/payments/catalog", parseEssenceCatalog),
    /** Rejects with PAYMENTS_DISABLED (404) while buying essence is off. Signed in, so the first-purchase bonus is personal. */
    packs: () => authenticated.request("/api/payments/packs", parseEssencePacks),
    checkout: (packId: string) =>
      authenticated.request("/api/payments/checkout", parseEssenceCheckout, {
        method: "POST",
        body: JSON.stringify({ packId }),
      }),
    order: (orderId: string) =>
      authenticated.request(
        `/api/payments/orders/${encodeURIComponent(orderId)}`,
        parseEssenceOrder,
      ),
  };
}
export const paymentsApi = createPaymentsApi(authClient, createApiClient(API_BASE));
