import assert from "node:assert/strict";
import test from "node:test";
import { parseShopOffer, parseShopPurchase } from "./shopApi";
import { parseAchievementClaim, parseAchievements, parseDailyTasks } from "./rewardsApi";
import { shopOffer } from "../../../rules/src/cosmetics/shop";

test("the shop offer round-trips and unknown lots are dropped, not fatal", () => {
  const offer = shopOffer(Date.parse("2026-11-28T12:00:00Z"));
  assert.deepEqual(parseShopOffer({ shop: offer }), offer);
  const odd = parseShopOffer({
    shop: {
      ...offer,
      daily: [
        ...offer.daily,
        { kind: "hat", itemId: "x", price: 1, basePrice: 1, shelf: "rotating" },
      ],
    },
  });
  assert.equal(odd.daily.length, offer.daily.length);
  assert.throws(() => parseShopOffer({ shop: { day: "2026-11-28" } }));
  assert.deepEqual(
    parseShopPurchase({ purchase: { kind: "dice", itemId: "amber", price: 1400, balance: 600 } }),
    { kind: "dice", itemId: "amber", price: 1400, balance: 600 },
  );
  assert.throws(() =>
    parseShopPurchase({ purchase: { kind: "dice", itemId: "amber", price: -1, balance: 0 } }),
  );
});

test("achievements, claims and daily tasks are read defensively", () => {
  const book = parseAchievements({
    achievements: {
      earned: 300,
      items: [
        {
          id: "archmage-shadow",
          category: "bots",
          target: 1,
          progress: 1,
          reward: { essence: 300, item: { kind: "seal", id: "crimson-star" } },
          state: "claimed",
          claimedAt: "2026-11-28T10:00:00.000Z",
        },
        {
          id: "broken",
          category: "nowhere",
          target: 1,
          progress: 0,
          reward: { essence: 1 },
          state: "locked",
        },
      ],
    },
  });
  assert.equal(book.items.length, 1);
  assert.deepEqual(book.items[0]!.reward.item, { kind: "seal", id: "crimson-star" });
  assert.deepEqual(
    parseAchievementClaim({ claim: { id: "first-blood", essence: 150, item: null, balance: 150 } }),
    { id: "first-blood", essence: 150, item: null, balance: 150 },
  );
  const daily = parseDailyTasks({
    daily: {
      day: "2026-11-28",
      endsAt: Date.parse("2026-11-29T00:00:00Z"),
      rerollUsed: false,
      tasks: [
        {
          id: "win-1",
          tier: "medium",
          target: 1,
          progress: 1,
          reward: 35,
          rerolled: false,
          done: true,
        },
        {
          id: "x",
          tier: "legendary",
          target: 1,
          progress: 0,
          reward: 1,
          rerolled: false,
          done: false,
        },
      ],
    },
  });
  assert.deepEqual(
    daily.tasks.map((task) => task.id),
    ["win-1"],
  );
  assert.throws(() => parseDailyTasks({ daily: { day: "2026-11-28" } }));
});
