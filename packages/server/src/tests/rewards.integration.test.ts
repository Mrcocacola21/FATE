import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { configureTestDatabase } from "./testDatabase";

/**
 * Rewards against real PostgreSQL: match history and the calibrated rating peak are read from
 * the tables, racing settlements pay a peak once, and a claim pays and grants in one go.
 */
async function run() {
  configureTestDatabase();
  Object.assign(process.env, {
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    WEB_ORIGIN: "http://localhost:5173",
    JWT_ACCESS_SECRET: "rewards-integration-access-01234567890123456789012",
    JWT_REFRESH_SECRET: "rewards-integration-refresh-0123456789012345678901",
  });
  const [{ PrismaClient }, { buildServer }] = await Promise.all([
    import("@prisma/client"),
    import("../index"),
  ]);
  const database = new PrismaClient();
  const server = await buildServer();
  const suffix = randomUUID().slice(0, 6);
  const email = `rewards-${suffix}@example.test`;
  let userId = "";
  let matchId = "";
  let playerMatchId = "";
  try {
    const registered = await server.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email, username: `Rewards_${suffix}`, password: "rewards test password" },
    });
    assert.equal(registered.statusCode, 201, registered.body);
    userId = registered.json().user.id;
    const headers = { authorization: `Bearer ${registered.json().accessToken}` };

    // A finished win against the archmage bot, with a squad, and a calibrated peak of 1435.6.
    const now = new Date();
    const match = await database.match.create({
      data: {
        status: "FINISHED",
        isRated: false,
        botDifficulty: "archmage",
        gameMode: "standard",
        seed: 7,
        startedAt: new Date(now.getTime() - 60_000),
        finishedAt: now,
        winnerUserId: userId,
        winnerSeat: "P1",
        loserSeat: "P2",
        finishReason: "allEnemyUnitsDefeated",
        participants: {
          create: [
            {
              userId,
              seat: "P1",
              displayNameSnapshot: `Rewards_${suffix}`,
              outcome: "WIN",
              squad: [{ class: "knight", heroId: "guts" }],
            },
            { userId: null, seat: "P2", displayNameSnapshot: "Archmage", outcome: "LOSS" },
          ],
        },
      },
    });
    matchId = match.id;
    await database.ratingHistory.create({
      data: {
        userId,
        gameMode: "standard",
        ratedGameNumber: 5,
        ratingBefore: 1400,
        ratingAfter: 1435.6,
        ratingDeviationBefore: 200,
        ratingDeviationAfter: 190,
        volatilityBefore: 0.06,
        volatilityAfter: 0.06,
      },
    });

    // Reading the tasks settles them; racing reads pay the peak and each task once.
    const reads = await Promise.all(
      Array.from({ length: 5 }, () => server.inject({ url: "/api/daily", headers })),
    );
    assert.ok(reads.every((read) => read.statusCode === 200));
    const ledger = await database.essenceTransaction.findMany({ where: { userId } });
    assert.deepEqual(
      ledger.filter((row) => row.reason === "RATING_PEAK").map((row) => row.amount),
      [375],
    );
    const daily = reads[0]!.json().daily;
    const paidTasks = ledger.filter((row) => row.reason === "DAILY");
    assert.equal(
      paidTasks.length,
      daily.tasks.filter((task: { done: boolean }) => task.done).length,
    );

    // The archmage win completes "Shadow of the Archmage"; claiming grants crimson-star.
    const book = await server.inject({ url: "/api/achievements", headers });
    const shadow = book
      .json()
      .achievements.items.find((entry: { id: string }) => entry.id === "archmage-shadow");
    assert.equal(shadow.state, "done");
    const fullMoon = book
      .json()
      .achievements.items.find((entry: { id: string }) => entry.id === "rank-full");
    assert.equal(fullMoon.state, "done", "a calibrated 1435 has reached the Full Moon");
    const claims = await Promise.all(
      Array.from({ length: 3 }, () =>
        server.inject({ method: "POST", url: "/api/achievements/archmage-shadow/claim", headers }),
      ),
    );
    assert.equal(claims.filter((claim) => claim.statusCode === 200).length, 1);
    assert.ok(
      claims.every(
        (claim) =>
          claim.statusCode === 200 || claim.json().error.code === "ACHIEVEMENT_ALREADY_CLAIMED",
      ),
    );
    const owned = await database.ownedCosmetic.findMany({ where: { userId } });
    assert.deepEqual(
      owned.map((row) => [row.kind, row.itemId, row.source]),
      [["SEAL", "crimson-star", "ACHIEVEMENT"]],
    );
    const equip = await server.inject({
      method: "PATCH",
      url: "/api/profile",
      headers,
      payload: { seal: "crimson-star" },
    });
    assert.equal(equip.statusCode, 200);

    // One reroll a day, stored.
    const open = daily.tasks.find((task: { done: boolean }) => !task.done);
    if (open) {
      const reroll = await server.inject({
        method: "POST",
        url: "/api/daily/reroll",
        headers,
        payload: { tier: open.tier },
      });
      assert.equal(reroll.statusCode, 200, reroll.body);
      const again = await server.inject({
        method: "POST",
        url: "/api/daily/reroll",
        headers,
        payload: { tier: open.tier },
      });
      assert.equal(again.json().error.code, "DAILY_REROLL_USED");
    }
    // A win over a player (no bot) pays the win bonus, once however many reads race.
    const versus = await database.match.create({
      data: {
        status: "FINISHED",
        isRated: false,
        gameMode: "standard",
        seed: 8,
        startedAt: new Date(now.getTime() - 30_000),
        finishedAt: new Date(now.getTime() + 1_000),
        winnerUserId: userId,
        winnerSeat: "P1",
        loserSeat: "P2",
        finishReason: "allEnemyUnitsDefeated",
        participants: {
          create: [
            { userId, seat: "P1", displayNameSnapshot: `Rewards_${suffix}`, outcome: "WIN" },
            { userId: null, seat: "P2", displayNameSnapshot: "Guest", outcome: "LOSS" },
          ],
        },
      },
    });
    playerMatchId = versus.id;
    await Promise.all(
      Array.from({ length: 3 }, () => server.inject({ url: "/api/daily", headers })),
    );
    const wins = await database.essenceTransaction.findMany({
      where: { userId, reason: "MATCH_WIN" },
    });
    assert.deepEqual(
      wins.map((row) => row.amount),
      [20],
      "the bot win pays no bonus, the player win pays 20 once",
    );
    console.log(
      "Rewards PostgreSQL integration passed: history, calibrated peak once, daily tasks, claim and grant, reroll, win bonus",
    );
  } finally {
    if (matchId) await database.match.deleteMany({ where: { id: matchId } });
    if (playerMatchId) await database.match.deleteMany({ where: { id: playerMatchId } });
    if (userId) await database.ratingHistory.deleteMany({ where: { userId } });
    await database.user.deleteMany({ where: { email } });
    await server.close();
    await database.$disconnect();
  }
}
run().catch((error) => {
  console.error(error);
  process.exit(1);
});
