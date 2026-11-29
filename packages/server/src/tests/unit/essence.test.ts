import assert from "node:assert/strict";
import test from "node:test";
import type { EssenceReason } from "@prisma/client";
import {
  COSMETIC_IDS,
  COSMETIC_KINDS,
  COSMETIC_UNLOCK_TABLE,
  DEFAULT_SEAL,
  DICE_IDS,
  FREE_STICKER_IDS,
  cosmeticUnlock,
  isFreeCosmetic,
} from "rules";
import { AppError } from "../../errors/appError";
import { essenceKey } from "../../services/essenceService";
import type { CosmeticInventoryService } from "../../services/cosmeticInventoryService";
import { ProfileService, equippedCosmetics } from "../../services/profileService";
import type { ProfileRepository } from "../../repositories/profileRepository";

import { ALICE, BOB, memoryEssence, memoryInventory } from "../essenceTestSupport";

const rejectsWith = (code: string) => (error: unknown) =>
  error instanceof AppError && error.code === code;

test("a credit adds essence and writes one ledger row", async () => {
  const store = memoryEssence();
  const key = essenceKey("DAILY", ALICE, "2026-11-28", "win-3");
  assert.equal(key, `daily:${ALICE}:2026-11-28:win-3`);
  const result = await store.service.credit(ALICE, 100, "DAILY", key);
  assert.equal(result.applied, true);
  assert.equal(result.balance, 100);
  assert.deepEqual(
    store.ledger().map(({ amount, balanceAfter, reason }) => ({ amount, balanceAfter, reason })),
    [{ amount: 100, balanceAfter: 100, reason: "DAILY" }],
  );
});

test("the same key pays once, even when two calls race", async () => {
  const store = memoryEssence();
  const key = essenceKey("ACHIEVEMENT", ALICE, "beat-archmage");
  const results = await Promise.all([
    store.service.credit(ALICE, 500, "ACHIEVEMENT", key),
    store.service.credit(ALICE, 500, "ACHIEVEMENT", key),
    store.service.credit(ALICE, 500, "ACHIEVEMENT", key),
  ]);
  assert.deepEqual(
    results.map((result) => result.applied),
    [true, false, false],
  );
  assert.equal(store.balances()[ALICE], 500);
  assert.equal(store.ledger().length, 1);
  assert.equal(results[2]!.transaction.id, results[0]!.transaction.id);
});

test("a key reused for a different movement is refused", async () => {
  const store = memoryEssence();
  const key = essenceKey("GRANT", ALICE, "ticket-1");
  await store.service.credit(ALICE, 50, "GRANT", key);
  await assert.rejects(store.service.credit(ALICE, 60, "GRANT", key), rejectsWith("ESSENCE_KEY_CONFLICT"));
  await assert.rejects(
    store.service.credit(ALICE, 50, "ACHIEVEMENT", key),
    rejectsWith("ESSENCE_KEY_CONFLICT"),
  );
  assert.equal(store.balances()[ALICE], 50);
});

test("a debit spends essence and cannot go below zero", async () => {
  const store = memoryEssence({ [ALICE]: 600, [BOB]: 0 });
  const amber = essenceKey("SHOP_PURCHASE", ALICE, "dice", "amber");
  const spent = await store.service.debit(ALICE, 450, "SHOP_PURCHASE", amber);
  assert.equal(spent.balance, 150);
  assert.equal(spent.transaction.amount, -450);
  await assert.rejects(
    store.service.debit(ALICE, 151, "SHOP_PURCHASE", essenceKey("SHOP_PURCHASE", ALICE, "dice", "runestone")),
    rejectsWith("INSUFFICIENT_ESSENCE"),
  );
  assert.equal(store.balances()[ALICE], 150);
  assert.equal(store.ledger().length, 1);
  // Repeating the purchase that went through charges nothing more.
  const again = await store.service.debit(ALICE, 450, "SHOP_PURCHASE", amber);
  assert.equal(again.applied, false);
  assert.equal(store.balances()[ALICE], 150);
});

test("racing debits never overspend", async () => {
  const store = memoryEssence({ [ALICE]: 1000, [BOB]: 0 });
  const outcomes = await Promise.allSettled(
    ["a", "b", "c"].map((item) =>
      store.service.debit(ALICE, 400, "SHOP_PURCHASE", essenceKey("SHOP_PURCHASE", ALICE, "x", item)),
    ),
  );
  assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 2);
  assert.equal(store.balances()[ALICE], 200);
  assert.equal(store.ledger().length, 2);
});

test("bad amounts, keys, reasons and users are refused before anything moves", async () => {
  const store = memoryEssence();
  const key = essenceKey("GRANT", ALICE, "t");
  for (const amount of [0, -5, 1.5, Number.NaN, 2_000_000])
    await assert.rejects(store.service.credit(ALICE, amount, "GRANT", key));
  await assert.rejects(store.service.credit(ALICE, 5, "GRANT", "grant:someone-else:t"));
  await assert.rejects(store.service.credit(ALICE, 5, "SHOP_PURCHASE" as EssenceReason, key));
  await assert.rejects(store.service.debit(ALICE, 5, "DAILY" as EssenceReason, key));
  const ghost = "00000000-0000-4000-8000-0000000000ff";
  await assert.rejects(
    store.service.credit(ghost, 5, "GRANT", essenceKey("GRANT", ghost, "t")),
    rejectsWith("USER_NOT_FOUND"),
  );
  assert.throws(() => essenceKey("DAILY", ALICE));
  assert.equal(store.ledger().length, 0);
});

test("the wallet lists the balance and the newest rows first", async () => {
  const store = memoryEssence();
  await store.service.credit(ALICE, 100, "DAILY", essenceKey("DAILY", ALICE, "d1"));
  await store.service.credit(ALICE, 40, "RATING_PEAK", essenceKey("RATING_PEAK", ALICE, "1300"));
  await store.service.credit(BOB, 7, "GRANT", essenceKey("GRANT", BOB, "t"));
  const wallet = await store.service.getWallet(ALICE, 10);
  assert.equal(wallet.balance, 140);
  assert.deepEqual(
    wallet.transactions.map((row) => [row.reason, row.amount, row.balanceAfter]),
    [
      ["RATING_PEAK", 40, 140],
      ["DAILY", 100, 100],
    ],
  );
  assert.equal(typeof wallet.transactions[0]!.createdAt, "string");
});

/* Ownership */

test("every catalog item has an unlock, and the free set is the agreed one", () => {
  for (const kind of COSMETIC_KINDS)
    assert.deepEqual(Object.keys(COSMETIC_UNLOCK_TABLE[kind]).sort(), [...COSMETIC_IDS[kind]].sort());
  const free = Object.fromEntries(
    COSMETIC_KINDS.map((kind) => [kind, COSMETIC_IDS[kind].filter((id) => isFreeCosmetic(kind, id))]),
  );
  assert.deepEqual(free, {
    frame: ["moon-gold"],
    seal: ["crimson-eagle"],
    dice: ["bone", "obsidian"],
    backdrop: ["grimoire"],
    title: ["wanderer"],
    sticker: [...FREE_STICKER_IDS],
    pack: [],
  });
  assert.equal(DEFAULT_SEAL, "crimson-eagle");
  assert.equal(cosmeticUnlock("seal", "crimson-star"), "achievement");
  assert.equal(cosmeticUnlock("frame", "bone-thorns"), "shop");
  assert.deepEqual(
    DICE_IDS.filter((id) => cosmeticUnlock("dice", id) === "shop"),
    ["amber", "runestone", "crimson-veins"],
  );
  assert.equal(cosmeticUnlock("dice", "golden"), undefined);
  assert.equal(cosmeticUnlock("dice", "toString"), undefined);
});

test("free items are owned by everyone; others only once granted", async () => {
  const inventory = memoryInventory();
  assert.equal(await inventory.owns(ALICE, "dice", "obsidian"), true);
  assert.equal(await inventory.owns(ALICE, "sticker", "laugh"), true);
  // A pack sticker is owned through its pack, and only that pack.
  assert.equal(await inventory.ownsSticker(ALICE, "loki/thanks"), false);
  assert.equal(await inventory.grantItem(ALICE, "pack", "loki", "SHOP"), true);
  assert.equal(await inventory.ownsSticker(ALICE, "loki/thanks"), true);
  assert.equal(await inventory.ownsSticker(ALICE, "loki/loaded-dice"), true);
  assert.equal(await inventory.ownsSticker(ALICE, "odin/thanks"), false);
  assert.equal(await inventory.ownsSticker(BOB, "loki/thanks"), false);
  await assert.rejects(inventory.assertOwned(BOB, [{ kind: "sticker", id: "loki/thanks" }]), {
    code: "COSMETIC_NOT_OWNED",
  });
  assert.equal(await inventory.owns(ALICE, "dice", "amber"), false);
  assert.equal(await inventory.owns(ALICE, "dice", "not-a-die"), false);
  assert.equal(await inventory.grantItem(ALICE, "dice", "amber", "SHOP"), true);
  assert.equal(await inventory.grantItem(ALICE, "dice", "amber", "SHOP"), false);
  assert.equal(await inventory.grantItem(ALICE, "dice", "bone", "GRANT"), false);
  await assert.rejects(inventory.grantItem(ALICE, "dice", "not-a-die", "GRANT"));
  assert.equal(await inventory.owns(ALICE, "dice", "amber"), true);
  assert.equal(await inventory.owns(BOB, "dice", "amber"), false);
});

function profileServiceFor(inventory: CosmeticInventoryService) {
  const written: unknown[] = [];
  const profiles = {
    updateByUserId: async (_userId: string, patch: unknown) => {
      written.push(patch);
      return {
        userId: ALICE,
        username: "alice",
        displayName: null,
        avatarUrl: null,
        preferredLanguage: "en",
        preferredTheme: "dark",
        friendRequests: "EVERYONE",
        presenceVisibility: "EVERYONE",
        lobbyInvites: "EVERYONE",
        directMessages: "FRIENDS",
        figureFrame: null,
        seal: null,
        dice: null,
        backdrop: null,
        title: null,
        lastSeenAt: null,
        createdAt: new Date(0),
        updatedAt: new Date(0),
        user: { id: ALICE, email: "a@example.test", createdAt: new Date(0) },
      };
    },
  };
  return {
    service: new ProfileService(profiles as unknown as ProfileRepository, inventory),
    written,
  };
}

test("the profile equips free and owned cosmetics and refuses the rest", async () => {
  const inventory = memoryInventory([[ALICE, "SEAL", "crimson-star"]]);
  const { service, written } = profileServiceFor(inventory);
  await service.updateOwnProfile(ALICE, { seal: "crimson-star", dice: "obsidian", title: null });
  await service.updateOwnProfile(ALICE, { figureFrame: "moon-gold", backdrop: "grimoire" });
  assert.equal(written.length, 2);
  for (const patch of [
    { seal: "serpent" },
    { figureFrame: "bone-thorns" },
    { dice: "amber" },
    { backdrop: "stained-glass" },
    { title: "dragon-hunter" },
    { displayName: "Alice", dice: "moonsilver" },
  ] as const)
    await assert.rejects(service.updateOwnProfile(ALICE, patch), (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.code, "COSMETIC_NOT_OWNED");
      assert.equal(error.statusCode, 403);
      return true;
    });
  assert.equal(written.length, 2, "a refused patch writes nothing, not even its other fields");
  assert.deepEqual(equippedCosmetics({ seal: null, dice: "bone", preferredTheme: "dark" }), [
    { kind: "dice", id: "bone" },
  ]);
});
