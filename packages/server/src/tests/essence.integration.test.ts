import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { configureTestDatabase } from "./testDatabase";

/** Essence and the cosmetics inventory against real PostgreSQL: row locks, unique keys, CHECKs. */
async function run() {
  configureTestDatabase();
  Object.assign(process.env, {
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    WEB_ORIGIN: "http://localhost:5173",
    JWT_ACCESS_SECRET: "essence-integration-access-0123456789012345678901",
    JWT_REFRESH_SECRET: "essence-integration-refresh-012345678901234567890",
  });
  const [{ PrismaClient }, { buildServer }, essenceModule, inventoryModule, repositories, inventoryRepo] =
    await Promise.all([
      import("@prisma/client"),
      import("../index"),
      import("../services/essenceService"),
      import("../services/cosmeticInventoryService"),
      import("../repositories/essenceRepository"),
      import("../repositories/cosmeticInventoryRepository"),
    ]);
  const { EssenceService, essenceKey } = essenceModule;
  const database = new PrismaClient();
  const server = await buildServer();
  const essence = new EssenceService(new repositories.EssenceRepository(database));
  const inventory = new inventoryModule.CosmeticInventoryService(
    new inventoryRepo.CosmeticInventoryRepository(database),
  );
  const suffix = randomUUID().slice(0, 6);
  const email = `essence-${suffix}@example.test`;
  try {
    const registered = await server.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email, username: `Essence_${suffix}`, password: "essence test password" },
    });
    assert.equal(registered.statusCode, 201, registered.body);
    const userId: string = registered.json().user.id;
    const headers = { authorization: `Bearer ${registered.json().accessToken}` };

    // Ten racing credits with one key pay once.
    const key = essenceKey("ACHIEVEMENT", userId, "first-win");
    const credits = await Promise.all(
      Array.from({ length: 10 }, () => essence.credit(userId, 300, "ACHIEVEMENT", key)),
    );
    assert.equal(credits.filter((result) => result.applied).length, 1);
    assert.equal(await essence.getBalance(userId), 300);

    // Racing debits with different keys never overspend; the CHECK is the last line.
    const debits = await Promise.allSettled(
      ["a", "b", "c", "d"].map((item) =>
        essence.debit(userId, 100, "SHOP_PURCHASE", essenceKey("SHOP_PURCHASE", userId, "test", item)),
      ),
    );
    assert.equal(debits.filter((result) => result.status === "fulfilled").length, 3);
    const refused = debits.find((result) => result.status === "rejected");
    assert.equal((refused as PromiseRejectedResult).reason.code, "INSUFFICIENT_ESSENCE");
    assert.equal(await essence.getBalance(userId), 0);
    await assert.rejects(database.user.update({ where: { id: userId }, data: { essence: -1 } }));

    // A purchase is a debit and a grant in one transaction: a failed grant refunds the debit.
    await essence.credit(userId, 450, "GRANT", essenceKey("GRANT", userId, "test-top-up"));
    await assert.rejects(
      database.$transaction(async (tx) => {
        await essence.debit(userId, 450, "SHOP_PURCHASE", essenceKey("SHOP_PURCHASE", userId, "dice", "amber"), tx);
        throw new Error("grant failed");
      }),
    );
    assert.equal(await essence.getBalance(userId), 450);
    await database.$transaction(async (tx) => {
      await essence.debit(userId, 450, "SHOP_PURCHASE", essenceKey("SHOP_PURCHASE", userId, "dice", "amber"), tx);
      assert.equal(await inventory.grantItem(userId, "dice", "amber", "SHOP", tx), true);
    });
    assert.equal(await essence.getBalance(userId), 0);
    assert.equal(await inventory.grantItem(userId, "dice", "amber", "SHOP"), false);

    const wallet = await server.inject({ url: "/api/profile/essence", headers });
    assert.equal(wallet.statusCode, 200);
    assert.equal(wallet.json().essence.balance, 0);
    assert.deepEqual(
      wallet.json().essence.transactions.map((row: { amount: number }) => row.amount),
      [-450, 450, -100, -100, -100, 300],
    );

    // Equipping: free and owned items pass, the rest are refused.
    const patch = (payload: object) =>
      server.inject({ method: "PATCH", url: "/api/profile", headers, payload });
    assert.equal((await patch({ dice: "amber" })).statusCode, 200);
    assert.equal((await patch({ seal: "crimson-eagle", title: "wanderer" })).statusCode, 200);
    const locked = await patch({ seal: "crimson-star" });
    assert.equal(locked.statusCode, 403);
    assert.equal(locked.json().error.code, "COSMETIC_NOT_OWNED");
    const owned = await server.inject({ url: "/api/profile/inventory", headers });
    assert.deepEqual(
      owned.json().inventory.items.map((item: { kind: string; itemId: string; source: string }) => [
        item.kind,
        item.itemId,
        item.source,
      ]),
      [["dice", "amber", "SHOP"]],
    );
    console.log("Essence PostgreSQL integration passed: idempotent credits, atomic debits, purchase transaction, ownership");
  } finally {
    await database.user.deleteMany({ where: { email } });
    await server.close();
    await database.$disconnect();
  }
}
run().catch((error) => {
  console.error(error);
  process.exit(1);
});
