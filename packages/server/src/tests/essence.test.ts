import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { registerQueryValidation } from "../validation/queryValidation";
import { profileRoutes } from "../routes/profileRoutes";
import { ProfileService } from "../services/profileService";
import type { ProfileRepository, ProfileWithOwner } from "../repositories/profileRepository";
import { TokenService } from "../auth/tokens";
import { readAuthConfig } from "../auth/config";
import { essenceKey } from "../services/essenceService";
import { assertDocumentedResponse } from "./assertDocumentedResponse";
import { ALICE, BOB, memoryEssence, memoryInventory } from "./essenceTestSupport";

/** The essence and inventory endpoints and the ownership check on PATCH /api/profile, without a database. */
test("own essence, own inventory and equipping only owned cosmetics", async () => {
  const saved = { ...process.env };
  Object.assign(process.env, {
    JWT_ACCESS_SECRET: "essence-contract-access-secret-0123456789012345678",
    JWT_REFRESH_SECRET: "essence-contract-refresh-secret-012345678901234567",
  });
  const essence = memoryEssence({ [ALICE]: 0, [BOB]: 0 });
  await essence.service.credit(ALICE, 100, "DAILY", essenceKey("DAILY", ALICE, "2026-11-28", "play-1"));
  await essence.service.credit(ALICE, 250, "ACHIEVEMENT", essenceKey("ACHIEVEMENT", ALICE, "first-win"));
  const inventory = memoryInventory([[ALICE, "SEAL", "crimson-star"]]);

  let stored: ProfileWithOwner = {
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
    seal: "crimson-star",
    dice: null,
    backdrop: null,
    title: null,
    lastSeenAt: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    user: { id: ALICE, email: "alice@example.test", createdAt: new Date(0) },
  };
  const profiles = {
    findByUserId: async () => stored,
    updateByUserId: async (_userId: string, patch: Partial<ProfileWithOwner>) =>
      (stored = { ...stored, ...patch }),
  } as unknown as ProfileRepository;

  const server = Fastify();
  registerQueryValidation(server);
  await server.register(profileRoutes, {
    prefix: "/api",
    loadAccount: async (id: string) => ({ id, role: "USER" as const, blockedAt: null }),
    profiles: new ProfileService(profiles, inventory),
    inventory,
    essence: essence.service,
  });
  const tokens = new TokenService(readAuthConfig());
  const as = (userId: string) => ({ authorization: `Bearer ${tokens.signAccessToken(userId)}` });
  try {
    const wallet = await server.inject({ url: "/api/profile/essence", headers: as(ALICE) });
    assert.equal(wallet.statusCode, 200);
    assertDocumentedResponse("EssenceWallet", wallet.json());
    assert.equal(wallet.json().essence.balance, 350);
    assert.deepEqual(
      wallet.json().essence.transactions.map((row: { reason: string }) => row.reason),
      ["ACHIEVEMENT", "DAILY"],
    );
    // The key itself is internal: it names other things the player may not yet know about.
    assert(!("idempotencyKey" in wallet.json().essence.transactions[0]));
    const limited = await server.inject({ url: "/api/profile/essence?limit=1", headers: as(ALICE) });
    assert.equal(limited.json().essence.transactions.length, 1);
    const badLimit = await server.inject({ url: "/api/profile/essence?limit=0", headers: as(ALICE) });
    assert.equal(badLimit.statusCode, 400);
    const empty = await server.inject({ url: "/api/profile/essence", headers: as(BOB) });
    assert.deepEqual(empty.json().essence, { balance: 0, transactions: [] });

    const owned = await server.inject({ url: "/api/profile/inventory", headers: as(ALICE) });
    assert.equal(owned.statusCode, 200);
    assertDocumentedResponse("CosmeticInventory", owned.json());
    assert.deepEqual(
      owned.json().inventory.items.map((item: { kind: string; itemId: string }) => [item.kind, item.itemId]),
      [["seal", "crimson-star"]],
    );

    for (const url of ["/api/profile/essence", "/api/profile/inventory"])
      assert.equal((await server.inject({ url })).statusCode, 401);

    const patch = (payload: object) =>
      server.inject({ method: "PATCH", url: "/api/profile", headers: as(ALICE), payload });
    const free = await patch({ dice: "obsidian", backdrop: "grimoire", title: "wanderer" });
    assert.equal(free.statusCode, 200);
    assert.equal(free.json().profile.dice, "obsidian");
    assert.equal((await patch({ seal: "crimson-star" })).statusCode, 200);
    assert.equal((await patch({ seal: "crimson-eagle" })).statusCode, 200);
    assert.equal((await patch({ figureFrame: null, seal: null, dice: null })).statusCode, 200);

    const locked = await patch({ displayName: "Alice", dice: "amber" });
    assert.equal(locked.statusCode, 403);
    assert.equal(locked.json().error.code, "COSMETIC_NOT_OWNED");
    assert.deepEqual(locked.json().error.details, { kind: "dice", itemId: "amber" });
    assert.equal(stored.displayName, null, "a refused patch changes nothing");
    for (const payload of [
      { seal: "serpent" },
      { figureFrame: "bone-thorns" },
      { backdrop: "moon-sanctum" },
      { title: "iron-oath" },
    ])
      assert.equal((await patch(payload)).statusCode, 403);

    await inventory.grantItem(ALICE, "dice", "amber", "SHOP");
    const bought = await patch({ dice: "amber" });
    assert.equal(bought.statusCode, 200);
    assert.equal(bought.json().profile.dice, "amber");
  } finally {
    await server.close();
    process.env = saved;
  }
});
