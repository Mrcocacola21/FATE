import { findShopLot, isCosmeticId, shopOffer, type CosmeticKind, type ShopOffer } from "rules";
import { AppError } from "../errors/appError";
import type { CosmeticInventoryService } from "./cosmeticInventoryService";
import { essenceKey, type EssenceService } from "./essenceService";

export const shopItemUnavailable = () =>
  new AppError("SHOP_ITEM_UNAVAILABLE", 409, "This item is not for sale right now.");
export const cosmeticAlreadyOwned = () =>
  new AppError("COSMETIC_ALREADY_OWNED", 409, "You already own this item.");

export interface ShopPurchase {
  kind: CosmeticKind;
  itemId: string;
  price: number;
  balance: number;
}

/**
 * The Shop («Лавка»). What is on sale and at what price is a pure function of the time (rules
 * `shopOffer`), so the price charged is the one the counter shows today. A purchase spends
 * essence and grants the item in one transaction: either both happen or neither does.
 */
export class ShopService {
  constructor(
    private readonly essence: EssenceService,
    private readonly inventory: CosmeticInventoryService,
    private readonly now: () => number = Date.now,
  ) {}

  offer(): ShopOffer {
    return shopOffer(this.now());
  }

  async purchase(userId: string, kind: CosmeticKind, itemId: string): Promise<ShopPurchase> {
    if (!isCosmeticId(kind, itemId)) throw shopItemUnavailable();
    const lot = findShopLot(this.offer(), kind, itemId);
    if (!lot) throw shopItemUnavailable();
    if (await this.inventory.owns(userId, kind, itemId)) throw cosmeticAlreadyOwned();
    return this.essence.transaction(async (tx) => {
      // The debit locks the player's row first, so two purchases by one player run one at a time.
      const spent = await this.essence.debit(
        userId,
        lot.price,
        "SHOP_PURCHASE",
        essenceKey("SHOP_PURCHASE", userId, kind, itemId),
        tx,
      );
      if (!spent.applied) throw cosmeticAlreadyOwned();
      const granted = await this.inventory.grantItem(userId, kind, itemId, "SHOP", tx);
      if (!granted) throw cosmeticAlreadyOwned();
      return { kind, itemId, price: lot.price, balance: spent.balance };
    });
  }
}
