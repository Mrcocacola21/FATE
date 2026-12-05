/**
 * Essence packs sold for real money. Real money buys the same essence players earn in matches:
 * one currency, cosmetics only, nothing that changes play. Prices are in minor units (cents)
 * of `PAYMENT_CURRENCY`; the provider's own price (and any local-currency conversion it does)
 * is linked per pack through PAYMENTS_PRICE_IDS (docs/payments.md).
 */
export const PAYMENT_CURRENCY = "USD";

export interface EssencePack {
  id: string;
  /** Essence credited, bonus included. */
  essence: number;
  /** The part of `essence` that is bonus over the base rate, for the «+N%» ribbon. */
  bonus: number;
  amountMinor: number;
  currency: string;
}

/** About 400 essence per dollar; larger packs add a bonus. The smallest stays at $2.99 or more, below which the provider's fixed fee eats the price. */
export const ESSENCE_PACKS: readonly EssencePack[] = [
  { id: "essence-1200", essence: 1200, bonus: 0, amountMinor: 299, currency: PAYMENT_CURRENCY },
  { id: "essence-2200", essence: 2200, bonus: 200, amountMinor: 499, currency: PAYMENT_CURRENCY },
  { id: "essence-4800", essence: 4800, bonus: 800, amountMinor: 999, currency: PAYMENT_CURRENCY },
  { id: "essence-10000", essence: 10000, bonus: 2000, amountMinor: 1999, currency: PAYMENT_CURRENCY },
];

export const PACK_IDS = ESSENCE_PACKS.map((pack) => pack.id) as [string, ...string[]];

/** The public price list (the /pricing page): what is sold and for how much, whether or not buying is on. */
export function essenceCatalog(available: boolean) {
  return {
    available,
    currency: PAYMENT_CURRENCY,
    packs: ESSENCE_PACKS.map(({ id, essence, bonus, amountMinor, currency }) => ({
      id,
      essence,
      bonus,
      amountMinor,
      currency,
    })),
  };
}

export function findPack(id: string): EssencePack | undefined {
  return ESSENCE_PACKS.find((pack) => pack.id === id);
}
