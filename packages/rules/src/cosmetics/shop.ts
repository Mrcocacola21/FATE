import {
  COSMETIC_IDS,
  COSMETIC_KINDS,
  cosmeticUnlock,
  isCosmeticKind,
  type CosmeticIdsByKind,
  type CosmeticKind,
} from "./unlocks";

/**
 * The Shop («Лавка»). Every item whose unlock is `shop` sits on exactly one shelf with one price
 * in essence:
 * - `permanent`: always for sale;
 * - `rotating`: for sale only on the days the daily rotation puts it on the counter;
 * - `relic`: the premium (animated) lot, one per week.
 *
 * The offer is a pure function of the time, so the server (which charges) and the client (which
 * shows the counter and its countdown) agree without storing anything. Days and weeks turn at
 * 00:00 UTC; weeks start on Monday.
 */
export const SHOP_SHELVES = ["permanent", "rotating", "relic"] as const;
export type ShopShelf = (typeof SHOP_SHELVES)[number];

export interface ShopItem<K extends CosmeticKind = CosmeticKind> {
  kind: K;
  id: CosmeticIdsByKind[K];
  price: number;
  shelf: ShopShelf;
}

const item = <K extends CosmeticKind>(
  kind: K,
  id: CosmeticIdsByKind[K],
  price: number,
  shelf: ShopShelf,
): ShopItem => ({ kind, id, price, shelf }) as ShopItem;

export const SHOP_ITEMS: readonly ShopItem[] = [
  item("frame", "bone-thorns", 2200, "permanent"),
  item("dice", "amber", 1400, "permanent"),
  item("dice", "runestone", 1200, "permanent"),
  item("backdrop", "stained-glass", 2400, "permanent"),
  item("title", "reader-of-runes", 600, "permanent"),
  item("title", "keeper-of-the-night-pact", 800, "permanent"),
  item("seal", "night-pact", 900, "rotating"),
  item("seal", "arcane-eye", 1000, "rotating"),
  item("seal", "serpent", 900, "rotating"),
  item("backdrop", "night-library", 2000, "rotating"),
  item("backdrop", "ember-forge", 2600, "rotating"),
  item("title", "crowned-in-ember", 1200, "rotating"),
  item("backdrop", "archivists-grimoire", 2400, "permanent"),
  item("backdrop", "lily-sanctuary", 2400, "rotating"),
  item("backdrop", "sun-sanctuary", 2400, "rotating"),
  // The weekly relic: the animated pieces, one a week in turn.
  item("frame", "living-gold", 6000, "relic"),
  item("backdrop", "candlelit-archive", 5000, "relic"),
  item("dice", "crimson-veins", 4000, "relic"),
  item("frame", "moonlit-arch", 6000, "relic"),
  item("backdrop", "moon-beyond-the-clouds", 5000, "relic"),
  item("backdrop", "awakened-runes", 5000, "relic"),
  // Hero sticker packs, 21 stickers each: three always on the shelf, four in the daily rotation.
  item("pack", "odin", 1500, "permanent"),
  item("pack", "loki", 1500, "permanent"),
  item("pack", "vladTepes", 1500, "permanent"),
  item("pack", "genghisKhan", 1500, "rotating"),
  item("pack", "lechy", 1500, "rotating"),
  item("pack", "donKihote", 1500, "rotating"),
  item("pack", "artemida", 1500, "rotating"),
];

/** How many rotating items are on the counter each day, and the discount on one of them. */
export const SHOP_DAILY_LOTS = 4;
export const SHOP_DAILY_DISCOUNT_PERCENT = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ShopLot {
  kind: CosmeticKind;
  itemId: string;
  /** What it costs now. */
  price: number;
  /** The usual price; above `price` only for the discounted daily lot. */
  basePrice: number;
  shelf: ShopShelf;
}

export interface ShopOffer {
  /** The UTC day this offer belongs to, `YYYY-MM-DD`. */
  day: string;
  /** When the daily counter turns over, epoch milliseconds. */
  dayEndsAt: number;
  /** When the weekly relic changes, epoch milliseconds. */
  weekEndsAt: number;
  permanent: ShopLot[];
  daily: ShopLot[];
  /** Null while there is no premium item to offer. */
  relic: ShopLot | null;
}

export function shopDayKey(now: number): string {
  return new Date(Math.floor(now / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
}

/** FNV-1a then xorshift: a small stable generator, enough to deal the counter from a day key. */
function seeded(seed: string): () => number {
  let state = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    state ^= seed.charCodeAt(index);
    state = Math.imul(state, 0x01000193) >>> 0;
  }
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0x100000000;
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other]!, copy[index]!];
  }
  return copy;
}

const lot = (entry: ShopItem, price = entry.price): ShopLot => ({
  kind: entry.kind,
  itemId: entry.id,
  price,
  basePrice: entry.price,
  shelf: entry.shelf,
});

/** Rounded down to a multiple of 50, so a discount reads as a price, not a calculation. */
const discounted = (price: number) =>
  Math.max(50, Math.floor((price * (100 - SHOP_DAILY_DISCOUNT_PERCENT)) / 100 / 50) * 50);

export function shopOffer(now: number, items: readonly ShopItem[] = SHOP_ITEMS): ShopOffer {
  const dayIndex = Math.floor(now / DAY_MS);
  const day = shopDayKey(now);
  // 1970-01-01 was a Thursday; Monday-based weeks start three days later.
  const weekIndex = Math.floor((dayIndex + 3) / 7);
  const random = seeded(`fate-shop:${day}`);
  const rotating = shuffled(
    items.filter((entry) => entry.shelf === "rotating"),
    random,
  ).slice(0, SHOP_DAILY_LOTS);
  const discountAt = rotating.length > 0 ? Math.floor(random() * rotating.length) : -1;
  const relics = items.filter((entry) => entry.shelf === "relic");
  const relic = relics.length > 0 ? relics[weekIndex % relics.length]! : null;
  return {
    day,
    dayEndsAt: (dayIndex + 1) * DAY_MS,
    weekEndsAt: (weekIndex * 7 + 4) * DAY_MS,
    permanent: items.filter((entry) => entry.shelf === "permanent").map((entry) => lot(entry)),
    daily: rotating.map((entry, index) =>
      lot(entry, index === discountAt ? discounted(entry.price) : entry.price),
    ),
    relic: relic ? lot(relic) : null,
  };
}

/** The lot for an item in this offer, or undefined when it is not for sale right now. */
export function findShopLot(
  offer: ShopOffer,
  kind: CosmeticKind,
  itemId: string,
): ShopLot | undefined {
  return [...offer.permanent, ...offer.daily, ...(offer.relic ? [offer.relic] : [])].find(
    (entry) => entry.kind === kind && entry.itemId === itemId,
  );
}

/** The catalog entry for a shop item, whether or not it is on sale today. */
export function shopItem(kind: unknown, itemId: unknown): ShopItem | undefined {
  if (!isCosmeticKind(kind) || typeof itemId !== "string") return undefined;
  return SHOP_ITEMS.find((entry) => entry.kind === kind && entry.id === itemId);
}

/** Every shop item is a `shop` unlock and every `shop` unlock is sold exactly once. */
export function shopCatalogProblems(items: readonly ShopItem[] = SHOP_ITEMS): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const entry of items) {
    const key = `${entry.kind}:${entry.id}`;
    if (seen.has(key)) problems.push(`${key} is sold twice`);
    seen.add(key);
    if (cosmeticUnlock(entry.kind, entry.id) !== "shop")
      problems.push(`${key} is not a shop unlock`);
    if (!Number.isSafeInteger(entry.price) || entry.price <= 0)
      problems.push(`${key} has no price`);
  }
  for (const kind of COSMETIC_KINDS)
    for (const id of COSMETIC_IDS[kind])
      if (cosmeticUnlock(kind, id) === "shop" && !seen.has(`${kind}:${id}`))
        problems.push(`${kind}:${id} is a shop unlock with no price`);
  return problems;
}
