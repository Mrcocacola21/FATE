import assert from "node:assert/strict";
import { test } from "node:test";
import { COSMETIC_IDS, COSMETIC_KINDS, cosmeticUnlock } from "rules";
import {
  ACHIEVEMENTS,
  DAILY_REWARDS,
  DAILY_TASKS,
  DAILY_TIERS,
  dealDailyTasks,
  playerRecord,
  ratingPeakTarget,
  rerollTask,
  type DailyReroll,
  type DailyTier,
  type PlayedMatch,
} from "../../economy/rewards";
import { RewardService } from "../../services/rewardService";
import { ALICE, BOB, memoryEssence, memoryInventory } from "../essenceTestSupport";

const DAY = "2026-11-28";
const at = (time: string) => new Date(`${DAY}T${time}Z`);

function match(overrides: Partial<PlayedMatch> = {}): PlayedMatch {
  return {
    outcome: "WIN",
    isRated: false,
    bot: null,
    gameMode: "standard",
    finishedAt: at("10:00:00"),
    heroes: [],
    finishReason: "allEnemyUnitsDefeated",
    ...overrides,
  };
}

function harness(start = `${DAY}T12:00:00Z`) {
  let now = Date.parse(start);
  const played: Record<string, PlayedMatch[]> = { [ALICE]: [], [BOB]: [] };
  const peaks: Record<string, number | null> = { [ALICE]: null, [BOB]: null };
  const rerolls = new Map<string, DailyReroll>();
  const secrets = new Map<string, Set<string>>();
  const essence = memoryEssence();
  const repository = {
    async secrets(userId: string) {
      return new Set(secrets.get(userId) ?? []);
    },
    async unlockSecret(userId: string, id: string) {
      const found = secrets.get(userId) ?? new Set<string>();
      if (found.has(id)) return false;
      secrets.set(userId, found.add(id));
      return true;
    },
    async spentToZero(userId: string) {
      return essence
        .ledger()
        .some(
          (row) =>
            row.userId === userId && row.reason === "SHOP_PURCHASE" && row.balanceAfter === 0,
        );
    },
    async playedMatches(userId: string, since?: Date) {
      return (played[userId] ?? []).filter((m) => !since || m.finishedAt >= since);
    },
    async peakRating(userId: string) {
      return peaks[userId] ?? null;
    },
    async reroll(userId: string, day: string) {
      return rerolls.get(`${userId}:${day}`) ?? null;
    },
    async saveReroll(userId: string, day: string, tier: DailyTier, taskId: string) {
      if (rerolls.has(`${userId}:${day}`)) return false;
      rerolls.set(`${userId}:${day}`, { tier, taskId, createdAt: new Date(now) });
      return true;
    },
  };
  const inventory = memoryInventory();
  const service = new RewardService(repository, essence.service, inventory, () => now);
  return {
    service,
    essence,
    inventory,
    played,
    peaks,
    advance: (ms: number) => (now += ms),
  };
}

test("every achievement cosmetic is the reward of exactly one achievement", () => {
  const rewarded = ACHIEVEMENTS.flatMap((entry) =>
    entry.item ? [`${entry.item.kind}:${entry.item.id}`] : [],
  );
  assert.equal(new Set(rewarded).size, rewarded.length);
  const locked = COSMETIC_KINDS.flatMap((kind) =>
    COSMETIC_IDS[kind]
      .filter((id) => cosmeticUnlock(kind, id) === "achievement")
      .map((id) => `${kind}:${id}`),
  );
  assert.deepEqual([...rewarded].sort(), [...locked].sort());
  // Beating the archmage bot earns the crimson-star seal.
  assert.deepEqual(ACHIEVEMENTS.find((entry) => entry.id === "archmage-shadow")?.item, {
    kind: "seal",
    id: "crimson-star",
  });
  assert.equal(new Set(ACHIEVEMENTS.map((entry) => entry.id)).size, ACHIEVEMENTS.length);
});

test("a day deals one task per tier worth 100 essence, the same every time", () => {
  const dealt = dealDailyTasks(ALICE, DAY, null);
  assert.deepEqual(
    dealt.map((entry) => entry.task.tier),
    [...DAILY_TIERS],
  );
  assert.equal(
    dealt.reduce((total, entry) => total + DAILY_REWARDS[entry.task.tier], 0),
    100,
  );
  assert.deepEqual(dealDailyTasks(ALICE, DAY, null), dealt);
  for (const entry of dealt) {
    const next = rerollTask(ALICE, DAY, entry.task);
    assert.equal(next.tier, entry.task.tier);
    assert.notEqual(next.id, entry.task.id);
  }
  assert.ok(DAILY_TIERS.every((tier) => DAILY_TASKS.filter((t) => t.tier === tier).length >= 2));
});

test("rating peaks pay by the tier ladder: everything below at calibration, then each new step", async () => {
  assert.equal(ratingPeakTarget(null), 0);
  assert.equal(ratingPeakTarget(99), 0);
  assert.equal(ratingPeakTarget(349), 30, "Тінь: 100, 200, 300 at 10");
  assert.equal(ratingPeakTarget(350), 80, "entering Серп pays 50");
  assert.equal(ratingPeakTarget(1100), 285, "calibrated at 1100: all below at once");
  assert.equal(ratingPeakTarget(1199.9), 285);
  assert.equal(ratingPeakTarget(1500), 405);
  assert.equal(ratingPeakTarget(2000), 655);
  assert.equal(ratingPeakTarget(2100), 805, "Доля pays 75 every 50");
  for (let rating = 0; rating < 2600; rating += 7)
    assert.ok(ratingPeakTarget(rating + 7) >= ratingPeakTarget(rating), "never goes down");
  const { service, essence, peaks } = harness();
  await service.settle(ALICE);
  assert.equal(essence.balances()[ALICE], 0, "nothing before calibration ends");
  peaks[ALICE] = 1100.4;
  await service.settle(ALICE);
  await service.settle(ALICE);
  assert.equal(essence.balances()[ALICE], 285);
  peaks[ALICE] = 1250;
  await service.settleAll([ALICE, ALICE]);
  assert.equal(essence.balances()[ALICE], 315);
  peaks[ALICE] = 1200;
  await service.settle(ALICE);
  assert.equal(essence.balances()[ALICE], 315, "a lower rating takes nothing back");
  assert.deepEqual(
    essence.ledger().map((row) => [row.reason, row.amount]),
    [
      ["RATING_PEAK", 285],
      ["RATING_PEAK", 30],
    ],
  );
});

test("wins over players pay 20 each, the day's first five only; bots and losses pay nothing", async () => {
  const { service, essence, played } = harness();
  played[ALICE].push(
    match({ bot: "archmage" }),
    match({ outcome: "LOSS" }),
    match({ outcome: "DRAW" }),
  );
  await service.settle(ALICE);
  assert.equal(
    essence.ledger().filter((row) => row.reason === "MATCH_WIN").length,
    0,
    "a bot win, a loss and a draw are not paid",
  );
  for (let i = 0; i < 7; i += 1) {
    played[ALICE].push(match({ isRated: i % 2 === 0, finishedAt: at(`1${i}:00:00`) }));
    await service.settle(ALICE);
  }
  await service.settle(ALICE);
  const wins = essence.ledger().filter((row) => row.reason === "MATCH_WIN");
  assert.deepEqual(
    wins.map((row) => row.amount),
    [20, 20, 20, 20, 20],
    "five a day, each paid once however often settled",
  );
  played[ALICE].push(match({ finishedAt: new Date("2026-11-27T23:00:00Z") }));
  await service.settle(ALICE);
  assert.equal(
    essence.ledger().filter((row) => row.reason === "MATCH_WIN").length,
    5,
    "yesterday's win is not today's",
  );
});

test("finished daily tasks pay once; one reroll a day, only for an unfinished task", async () => {
  const { service, essence, played, advance } = harness();
  const before = await service.daily(ALICE);
  assert.equal(before.tasks.length, 3);
  assert.ok(before.tasks.every((task) => !task.done && task.progress === 0));

  // Enough of everything to finish any easy task.
  const easy = before.tasks.find((task) => task.tier === "easy")!;
  for (let index = 0; index < 3; index += 1)
    played[ALICE]!.push(
      match({ bot: "apprentice", gameMode: "classic", finishedAt: at(`0${index + 1}:00:00`) }),
    );
  const after = await service.daily(ALICE);
  const easyAfter = after.tasks.find((task) => task.tier === "easy")!;
  assert.equal(easyAfter.id, easy.id);
  assert.equal(easyAfter.done, true);
  assert.equal(essence.balances()[ALICE]! >= 25, true);
  const paid = essence.balances()[ALICE];
  await service.daily(ALICE);
  assert.equal(essence.balances()[ALICE], paid, "reading again pays nothing more");

  await assert.rejects(service.rerollDaily(ALICE, "easy"), { code: "DAILY_TASK_DONE" });
  const open = after.tasks.find((task) => !task.done);
  assert.ok(open, "three wins never finish every tier");
  advance(60_000);
  const rerolled = await service.rerollDaily(ALICE, open.tier);
  const swapped = rerolled.tasks.find((task) => task.tier === open.tier)!;
  assert.notEqual(swapped.id, open.id);
  assert.equal(swapped.rerolled, true);
  assert.equal(swapped.progress, 0, "matches before the reroll do not count for the new task");
  assert.equal(rerolled.rerollUsed, true);
  await assert.rejects(service.rerollDaily(ALICE, open.tier), { code: "DAILY_REROLL_USED" });
  // Yesterday's matches never count today.
  played[BOB]!.push(match({ finishedAt: new Date("2026-11-27T23:59:59Z") }));
  const bob = await service.daily(BOB);
  assert.ok(bob.tasks.every((task) => task.progress === 0));
});

test("achievements show progress and pay their essence and item once", async () => {
  const { service, essence, inventory, played } = harness();
  played[ALICE]!.push(match({ bot: "archmage" }));
  const book = await service.achievements(ALICE);
  const archmage = book.items.find((entry) => entry.id === "archmage-shadow")!;
  assert.equal(archmage.state, "done");
  assert.deepEqual(archmage.reward, { essence: 300, item: { kind: "seal", id: "crimson-star" } });
  const hunter = book.items.find((entry) => entry.id === "dragon-hunter")!;
  assert.deepEqual([hunter.state, hunter.progress, hunter.target], ["progress", 1, 10]);
  assert.equal(book.items.find((entry) => entry.id === "rank-destiny")!.state, "locked");

  await assert.rejects(service.claimAchievement(ALICE, "dragon-hunter"), {
    code: "ACHIEVEMENT_NOT_COMPLETE",
  });
  await assert.rejects(service.claimAchievement(ALICE, "no-such-deed"), {
    code: "ACHIEVEMENT_NOT_FOUND",
  });
  const claim = await service.claimAchievement(ALICE, "archmage-shadow");
  assert.deepEqual(claim, {
    id: "archmage-shadow",
    essence: 300,
    item: { kind: "seal", id: "crimson-star" },
    balance: 300,
  });
  assert.equal(await inventory.owns(ALICE, "seal", "crimson-star"), true);
  await assert.rejects(service.claimAchievement(ALICE, "archmage-shadow"), {
    code: "ACHIEVEMENT_ALREADY_CLAIMED",
  });
  assert.equal(essence.balances()[ALICE], 300);
  const claimed = await service.achievements(ALICE);
  const entry = claimed.items.find((item) => item.id === "archmage-shadow")!;
  assert.equal(entry.state, "claimed");
  assert.ok(entry.claimedAt);
  assert.equal(claimed.earned, 300);
});

test("secrets stay hidden until found, then pay like any achievement", async () => {
  const { service, essence, inventory, played } = harness();
  const hidden = await service.achievements(ALICE);
  const secrets = hidden.items.filter((entry) => entry.secret);
  assert.equal(secrets.length, ACHIEVEMENTS.filter((entry) => entry.secret).length);
  assert.ok(
    secrets.every(
      (entry) =>
        entry.id.startsWith("secret-") && entry.reward.essence === 0 && entry.reward.item === null,
    ),
    "an unfound secret names nothing",
  );

  // Reported by the client: only the allowlist, once.
  await assert.rejects(service.discoverSecret(ALICE, "three-doubles"), {
    code: "SECRET_NOT_FOUND",
  });
  assert.deepEqual(await service.discoverSecret(ALICE, "sigil-knock"), {
    id: "sigil-knock",
    isNew: true,
  });
  assert.deepEqual(await service.discoverSecret(ALICE, "sigil-knock"), {
    id: "sigil-knock",
    isNew: false,
  });
  // Recorded live: only live ids.
  assert.equal(await service.unlockLiveSecret(ALICE, "insomnia"), false);
  assert.equal(await service.unlockLiveSecret(ALICE, "three-doubles"), true);

  // From history: a mutual king defeat, a loss to the apprentice, five wins in a row with Guts.
  played[ALICE]!.push(
    match({ outcome: "DRAW", finishReason: "chessMutualKingDefeat", finishedAt: at("01:00:00") }),
    match({ outcome: "LOSS", bot: "apprentice", finishedAt: at("02:00:00") }),
  );
  for (let index = 0; index < 5; index += 1)
    played[ALICE]!.push(
      match({
        heroes: index === 2 ? ["guts", "griffith"] : ["guts"],
        finishedAt: at(`0${index + 3}:00:00`),
      }),
    );
  const book = await service.achievements(ALICE);
  const state = (id: string) => book.items.find((entry) => entry.id === id)?.state;
  for (const id of [
    "sigil-knock",
    "three-doubles",
    "stalemate",
    "apprentice-triumphs",
    "hero-devotee",
  ])
    assert.equal(state(id), "done", id);
  assert.equal(state("silent-victory"), undefined, "still a hidden secret");

  const claim = await service.claimAchievement(ALICE, "sigil-knock");
  assert.deepEqual(claim.item, { kind: "title", id: "knocker-at-the-seal" });
  assert.equal(await inventory.owns(ALICE, "title", "knocker-at-the-seal"), true);
  assert.equal(essence.balances()[ALICE], 50);
});

test("a broken streak does not count toward the devotee", () => {
  const record = (heroes: string[][], outcomes: Array<"WIN" | "LOSS">) =>
    playerRecord(
      heroes.map((squad, index) =>
        match({ heroes: squad, outcome: outcomes[index]!, finishedAt: at(`0${index}:00:00`) }),
      ),
      null,
    ).bestHeroStreak;
  assert.equal(
    record([["a"], ["a"], ["a"], ["a"], ["a"]], ["WIN", "WIN", "LOSS", "WIN", "WIN"]),
    2,
  );
  assert.equal(
    record([["a"], ["a", "b"], ["b"], ["b"], ["b"]], ["WIN", "WIN", "WIN", "WIN", "WIN"]),
    4,
  );
});
