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

export const ESSENCE_PACKS: readonly EssencePack[] = [
  { id: "essence-500", essence: 500, bonus: 0, amountMinor: 499, currency: PAYMENT_CURRENCY },
  { id: "essence-1200", essence: 1200, bonus: 200, amountMinor: 999, currency: PAYMENT_CURRENCY },
  { id: "essence-2600", essence: 2600, bonus: 600, amountMinor: 1999, currency: PAYMENT_CURRENCY },
  { id: "essence-6000", essence: 6000, bonus: 2000, amountMinor: 3999, currency: PAYMENT_CURRENCY },
];

export const PACK_IDS = ESSENCE_PACKS.map((pack) => pack.id) as [string, ...string[]];

export function findPack(id: string): EssencePack | undefined {
  return ESSENCE_PACKS.find((pack) => pack.id === id);
}
