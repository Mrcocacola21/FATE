import assert from "node:assert/strict";
import {
  SHOP_DAILY_LOTS,
  SHOP_ITEMS,
  findShopLot,
  shopCatalogProblems,
  shopOffer,
  type ShopItem,
} from "../../cosmetics/shop";

const DAY = 24 * 60 * 60 * 1000;
const at = (iso: string) => Date.parse(iso);

export function testShopCatalogMatchesUnlocks(): void {
  assert.deepEqual(shopCatalogProblems(), []);
}

export function testShopOfferIsStableWithinADayAndTurnsAtMidnightUtc(): void {
  const morning = shopOffer(at("2026-11-28T00:00:01Z"));
  const night = shopOffer(at("2026-11-28T23:59:59Z"));
  assert.deepEqual(morning, night);
  assert.equal(morning.day, "2026-11-28");
  assert.equal(morning.dayEndsAt, at("2026-11-29T00:00:00Z"));
  // 2026-11-28 is a Saturday; the week turns on Monday.
  assert.equal(morning.weekEndsAt, at("2026-11-30T00:00:00Z"));
  assert.equal(morning.daily.length, SHOP_DAILY_LOTS);
  assert.equal(new Set(morning.daily.map((lot) => lot.itemId)).size, SHOP_DAILY_LOTS);
  assert.ok(morning.daily.every((lot) => lot.shelf === "rotating"));
  assert.equal(morning.daily.filter((lot) => lot.price < lot.basePrice).length, 1);
  assert.ok(morning.daily.every((lot) => lot.price % 50 === 0));
  assert.equal(
    morning.permanent.length,
    SHOP_ITEMS.filter((entry) => entry.shelf === "permanent").length,
  );
  assert.equal(morning.relic?.shelf, "relic");

  const days = new Set<string>();
  for (let index = 0; index < 14; index += 1) {
    const offer = shopOffer(at("2026-11-28T12:00:00Z") + index * DAY);
    days.add(
      offer.daily
        .map((lot) => lot.itemId)
        .sort()
        .join(","),
    );
  }
  assert.ok(days.size > 1, "the counter changes from day to day");
}

export function testShopSellsRotatingItemsOnlyOnTheirDay(): void {
  const offer = shopOffer(at("2026-11-28T12:00:00Z"));
  const absent = SHOP_ITEMS.find(
    (entry) => entry.shelf === "rotating" && !offer.daily.some((lot) => lot.itemId === entry.id),
  );
  assert.ok(absent);
  assert.equal(findShopLot(offer, absent.kind, absent.id), undefined);
  const permanent = SHOP_ITEMS.find((entry) => entry.shelf === "permanent")!;
  assert.equal(findShopLot(offer, permanent.kind, permanent.id)?.price, permanent.price);
}

export function testShopRelicChangesWeekly(): void {
  const relics: ShopItem[] = [
    { kind: "frame", id: "arcane", price: 6000, shelf: "relic" },
    { kind: "frame", id: "blood-iron", price: 6000, shelf: "relic" },
  ];
  const monday = shopOffer(at("2026-11-30T00:00:00Z"), relics);
  const sunday = shopOffer(at("2026-12-06T23:59:59Z"), relics);
  const nextMonday = shopOffer(at("2026-12-07T00:00:00Z"), relics);
  assert.equal(monday.relic?.itemId, sunday.relic?.itemId);
  assert.notEqual(monday.relic?.itemId, nextMonday.relic?.itemId);
  assert.equal(monday.weekEndsAt, at("2026-12-07T00:00:00Z"));
}
