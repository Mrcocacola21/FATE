import { API_BASE } from "./config";
import { ApiError, createApiClient, isRecord, type ApiClient } from "./client";
import { authClient } from "../auth/authStore";
import { isCosmeticKind, type CosmeticKind } from "../../../rules/src/cosmetics/unlocks";
import {
  SHOP_SHELVES,
  type ShopLot,
  type ShopOffer,
  type ShopShelf,
} from "../../../rules/src/cosmetics/shop";

export type { ShopLot, ShopOffer };

export interface ShopPurchase {
  kind: CosmeticKind;
  itemId: string;
  price: number;
  balance: number;
}

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isShelf = (value: unknown): value is ShopShelf =>
  typeof value === "string" && (SHOP_SHELVES as readonly string[]).includes(value);

function parseLot(value: unknown): ShopLot | null {
  if (
    !isRecord(value) ||
    !isCosmeticKind(value.kind) ||
    typeof value.itemId !== "string" ||
    !isCount(value.price) ||
    !isCount(value.basePrice) ||
    !isShelf(value.shelf)
  )
    return null;
  return {
    kind: value.kind,
    itemId: value.itemId,
    price: value.price,
    basePrice: value.basePrice,
    shelf: value.shelf,
  };
}
const lots = (value: unknown): ShopLot[] =>
  Array.isArray(value) ? value.map(parseLot).filter((lot): lot is ShopLot => lot !== null) : [];

export function parseShopOffer(value: unknown): ShopOffer {
  const shop = isRecord(value) ? value.shop : undefined;
  if (
    !isRecord(shop) ||
    typeof shop.day !== "string" ||
    !isCount(shop.dayEndsAt) ||
    !isCount(shop.weekEndsAt)
  )
    throw new ApiError("INVALID_RESPONSE");
  return {
    day: shop.day,
    dayEndsAt: shop.dayEndsAt,
    weekEndsAt: shop.weekEndsAt,
    permanent: lots(shop.permanent),
    daily: lots(shop.daily),
    relic: parseLot(shop.relic),
  };
}

export function parseShopPurchase(value: unknown): ShopPurchase {
  const purchase = isRecord(value) ? value.purchase : undefined;
  if (
    !isRecord(purchase) ||
    !isCosmeticKind(purchase.kind) ||
    typeof purchase.itemId !== "string" ||
    !isCount(purchase.price) ||
    !isCount(purchase.balance)
  )
    throw new ApiError("INVALID_RESPONSE");
  return {
    kind: purchase.kind,
    itemId: purchase.itemId,
    price: purchase.price,
    balance: purchase.balance,
  };
}

export function createShopApi(publicClient: ApiClient, authenticated: ApiClient) {
  return {
    offer: () => publicClient.request("/api/shop", parseShopOffer),
    purchase: (kind: CosmeticKind, itemId: string) =>
      authenticated.request("/api/shop/purchase", parseShopPurchase, {
        method: "POST",
        body: JSON.stringify({ kind, itemId }),
      }),
  };
}
export const shopApi = createShopApi(createApiClient(API_BASE), authClient);
