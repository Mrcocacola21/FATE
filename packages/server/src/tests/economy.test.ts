import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { SHOP_ITEMS, STICKER_PACKS, shopOffer } from "rules";
import { registerQueryValidation } from "../validation/queryValidation";
import { economyRoutes } from "../routes/economyRoutes";
import { ShopService } from "../services/shopService";
import { RewardService } from "../services/rewardService";
import { TokenService } from "../auth/tokens";
import { readAuthConfig } from "../auth/config";
import { essenceKey } from "../services/essenceService";
import { assertDocumentedResponse } from "./assertDocumentedResponse";
import { ALICE, BOB, memoryEssence, memoryInventory } from "./essenceTestSupport";

const NOW = Date.parse("2026-11-28T12:00:00Z");

/** The Shop endpoints without a database: today's counter, buying, and every refusal. */
test("the shop sells today's counter for essence and refuses what it cannot sell", async () => {
  const saved = { ...process.env };
  Object.assign(process.env, {
    JWT_ACCESS_SECRET: "economy-contract-access-secret-01234567890123456789",
    JWT_REFRESH_SECRET: "economy-contract-refresh-secret-0123456789012345678",
  });
  const essence = memoryEssence({ [ALICE]: 0, [BOB]: 0 });
  await essence.service.credit(ALICE, 5000, "GRANT", essenceKey("GRANT", ALICE, "test"));
  const inventory = memoryInventory();
  const server = Fastify();
  registerQueryValidation(server);
  await server.register(economyRoutes, {
    prefix: "/api",
    loadAccount: async (id: string) => ({ id, role: "USER" as const, blockedAt: null }),
    essence: essence.service,
    inventory,
    shop: new ShopService(essence.service, inventory, () => NOW),
  });
  const tokens = new TokenService(readAuthConfig());
  const as = (userId: string) => ({ authorization: `Bearer ${tokens.signAccessToken(userId)}` });
  const buy = (userId: string, kind: string, itemId: string) =>
    server.inject({
      method: "POST",
      url: "/api/shop/purchase",
      headers: as(userId),
      payload: { kind, itemId },
    });
  try {
    const offer = await server.inject({ url: "/api/shop" });
    assert.equal(offer.statusCode, 200);
    assertDocumentedResponse("ShopOffer", offer.json());
    assert.deepEqual(offer.json().shop, shopOffer(NOW));

    const permanent = SHOP_ITEMS.find((entry) => entry.shelf === "permanent")!;
    const bought = await buy(ALICE, permanent.kind, permanent.id);
    assert.equal(bought.statusCode, 200);
    assertDocumentedResponse("ShopPurchase", bought.json());
    assert.deepEqual(bought.json().purchase, {
      kind: permanent.kind,
      itemId: permanent.id,
      price: permanent.price,
      balance: 5000 - permanent.price,
    });
    assert.equal(await inventory.owns(ALICE, permanent.kind, permanent.id), true);

    const again = await buy(ALICE, permanent.kind, permanent.id);
    assert.equal(again.statusCode, 409);
    assert.equal(again.json().error.code, "COSMETIC_ALREADY_OWNED");
    assert.equal(essence.balances()[ALICE], 5000 - permanent.price);

    // The daily lot is charged at today's price, the discount included.
    const discounted = shopOffer(NOW).daily.find((lot) => lot.price < lot.basePrice)!;
    const deal = await buy(ALICE, discounted.kind, discounted.itemId);
    assert.equal(deal.json().purchase.price, discounted.price);

    const offCounter = SHOP_ITEMS.find(
      (entry) =>
        entry.shelf === "rotating" && !shopOffer(NOW).daily.some((lot) => lot.itemId === entry.id),
    )!;
    const notToday = await buy(ALICE, offCounter.kind, offCounter.id);
    assert.equal(notToday.statusCode, 409);
    assert.equal(notToday.json().error.code, "SHOP_ITEM_UNAVAILABLE");

    const free = await buy(ALICE, "frame", "moon-gold");
    assert.equal(free.json().error.code, "SHOP_ITEM_UNAVAILABLE");
    const unknown = await buy(ALICE, "frame", "no-such-frame");
    assert.equal(unknown.json().error.code, "SHOP_ITEM_UNAVAILABLE");

    const poor = await buy(BOB, permanent.kind, permanent.id);
    assert.equal(poor.statusCode, 409);
    assert.equal(poor.json().error.code, "INSUFFICIENT_ESSENCE");
    assert.equal(await inventory.owns(BOB, permanent.kind, permanent.id), false);
    assert.equal(essence.balances()[BOB], 0);

    const badKind = await buy(ALICE, "hat", "x");
    assert.equal(badKind.statusCode, 400);
    const anonymous = await server.inject({
      method: "POST",
      url: "/api/shop/purchase",
      payload: { kind: permanent.kind, itemId: permanent.id },
    });
    assert.equal(anonymous.statusCode, 401);
  } finally {
    await server.close();
    process.env = saved;
  }
});

/** A hero sticker pack is bought whole: every sticker in it is owned at once; none is sold alone. */
test("buying a sticker pack grants every sticker in it", async () => {
  const saved = { ...process.env };
  Object.assign(process.env, {
    JWT_ACCESS_SECRET: "economy-contract-access-secret-01234567890123456789",
    JWT_REFRESH_SECRET: "economy-contract-refresh-secret-0123456789012345678",
  });
  const essence = memoryEssence({ [ALICE]: 0, [BOB]: 0 });
  await essence.service.credit(ALICE, 3000, "GRANT", essenceKey("GRANT", ALICE, "packs"));
  const inventory = memoryInventory();
  const server = Fastify();
  registerQueryValidation(server);
  await server.register(economyRoutes, {
    prefix: "/api",
    loadAccount: async (id: string) => ({ id, role: "USER" as const, blockedAt: null }),
    essence: essence.service,
    inventory,
    shop: new ShopService(essence.service, inventory, () => NOW),
  });
  const tokens = new TokenService(readAuthConfig());
  const buy = (kind: string, itemId: string) =>
    server.inject({
      method: "POST",
      url: "/api/shop/purchase",
      headers: { authorization: `Bearer ${tokens.signAccessToken(ALICE)}` },
      payload: { kind, itemId },
    });
  try {
    const offer = shopOffer(NOW);
    const lot = offer.permanent.find((entry) => entry.kind === "pack")!;
    assert.ok(lot, "a pack is always on the shelf");
    const pack = STICKER_PACKS.find((entry) => entry.id === lot.itemId)!;
    for (const sticker of pack.stickers)
      assert.equal(await inventory.ownsSticker(ALICE, sticker), false);

    const bought = await buy("pack", pack.id);
    assert.equal(bought.statusCode, 200);
    assertDocumentedResponse("ShopPurchase", bought.json());
    assert.deepEqual(bought.json().purchase, {
      kind: "pack",
      itemId: pack.id,
      price: lot.price,
      balance: 3000 - lot.price,
    });
    for (const sticker of pack.stickers)
      assert.equal(await inventory.ownsSticker(ALICE, sticker), true, sticker);
    const other = STICKER_PACKS.find((entry) => entry.id !== pack.id)!;
    assert.equal(await inventory.ownsSticker(ALICE, other.stickers[0]!), false);

    assert.equal((await buy("pack", pack.id)).json().error.code, "COSMETIC_ALREADY_OWNED");
    assert.equal((await buy("sticker", pack.stickers[0]!)).json().error.code, "SHOP_ITEM_UNAVAILABLE");
    assert.equal((await buy("pack", "frisk")).json().error.code, "SHOP_ITEM_UNAVAILABLE");
    assert.equal(essence.balances()[ALICE], 3000 - lot.price);
  } finally {
    await server.close();
    process.env = saved;
  }
});

/** Achievements and daily tasks over HTTP, with match history standing in for the database. */
test("achievements and daily tasks are served, claimed and rerolled", async () => {
  const saved = { ...process.env };
  Object.assign(process.env, {
    JWT_ACCESS_SECRET: "economy-contract-access-secret-01234567890123456789",
    JWT_REFRESH_SECRET: "economy-contract-refresh-secret-0123456789012345678",
  });
  const essence = memoryEssence();
  const inventory = memoryInventory();
  const won = {
    outcome: "WIN" as const,
    isRated: false,
    bot: "archmage",
    gameMode: "standard",
    finishedAt: new Date(NOW - 60_000),
    heroes: ["guts"],
    finishReason: "allEnemyUnitsDefeated",
  };
  const rerolls: string[] = [];
  const repository = {
    playedMatches: async (userId: string) => (userId === ALICE ? [won] : []),
    peakRating: async () => null,
    reroll: async () => null,
    saveReroll: async (_userId: string, _day: string, tier: string) => {
      rerolls.push(tier);
      return true;
    },
    secrets: async () => new Set<string>(),
    unlockSecret: async () => true,
    spentToZero: async () => false,
  };
  const server = Fastify();
  registerQueryValidation(server);
  await server.register(economyRoutes, {
    prefix: "/api",
    loadAccount: async (id: string) => ({ id, role: "USER" as const, blockedAt: null }),
    essence: essence.service,
    inventory,
    rewards: new RewardService(repository, essence.service, inventory, () => NOW),
  });
  const tokens = new TokenService(readAuthConfig());
  const as = (userId: string) => ({ authorization: `Bearer ${tokens.signAccessToken(userId)}` });
  try {
    const book = await server.inject({ url: "/api/achievements", headers: as(ALICE) });
    assert.equal(book.statusCode, 200);
    assertDocumentedResponse("Achievements", book.json());
    const claim = await server.inject({
      method: "POST",
      url: "/api/achievements/archmage-shadow/claim",
      headers: as(ALICE),
    });
    assert.equal(claim.statusCode, 200);
    assertDocumentedResponse("AchievementClaim", claim.json());
    assert.equal(claim.json().claim.item.id, "crimson-star");
    const twice = await server.inject({
      method: "POST",
      url: "/api/achievements/archmage-shadow/claim",
      headers: as(ALICE),
    });
    assert.equal(twice.json().error.code, "ACHIEVEMENT_ALREADY_CLAIMED");
    const early = await server.inject({
      method: "POST",
      url: "/api/achievements/rank-destiny/claim",
      headers: as(BOB),
    });
    assert.equal(early.json().error.code, "ACHIEVEMENT_NOT_COMPLETE");
    const badId = await server.inject({
      method: "POST",
      url: "/api/achievements/NOT%20AN%20ID/claim",
      headers: as(ALICE),
    });
    assert.equal(badId.statusCode, 400);

    const found = await server.inject({
      method: "POST",
      url: "/api/achievements/secrets/hidden-scroll",
      headers: as(ALICE),
    });
    assert.equal(found.statusCode, 200);
    assertDocumentedResponse("SecretDiscovery", found.json());
    const unknown = await server.inject({
      method: "POST",
      url: "/api/achievements/secrets/silent-victory",
      headers: as(ALICE),
    });
    assert.equal(unknown.json().error.code, "SECRET_NOT_FOUND");

    const daily = await server.inject({ url: "/api/daily", headers: as(BOB) });
    assert.equal(daily.statusCode, 200);
    assertDocumentedResponse("DailyTasks", daily.json());
    assert.equal(daily.json().daily.tasks.length, 3);
    const reroll = await server.inject({
      method: "POST",
      url: "/api/daily/reroll",
      headers: as(BOB),
      payload: { tier: "hard" },
    });
    assert.equal(reroll.statusCode, 200);
    assert.deepEqual(rerolls, ["hard"]);
    const badTier = await server.inject({
      method: "POST",
      url: "/api/daily/reroll",
      headers: as(BOB),
      payload: { tier: "legendary" },
    });
    assert.equal(badTier.statusCode, 400);
    const anonymous = await server.inject({ url: "/api/daily" });
    assert.equal(anonymous.statusCode, 401);
  } finally {
    await server.close();
    process.env = saved;
  }
});
