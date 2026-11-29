import assert from "node:assert/strict";
import { test } from "node:test";
import type { GameEvent } from "rules";
import { LiveSecrets, type SecretRoom } from "../../economy/liveSecrets";
import { botIdentity } from "../../bot/identity";

const ALICE = "00000000-0000-4000-8000-00000000000a";
const BOB = "00000000-0000-4000-8000-00000000000b";

function room(overrides: Partial<SecretRoom> = {}): SecretRoom {
  return {
    matchId: "match-1",
    roomMode: "normal",
    state: { units: { a: { owner: "P1" }, b: { owner: "P2" } }, gameOver: null },
    seatIdentities: { P1: { userId: ALICE }, P2: { userId: BOB } },
    ...overrides,
  };
}
const roll = (isDouble: boolean) => ({ dice: isDouble ? [3, 3] : [2, 5], sum: 0, isDouble });
const attack = (attackerDouble: boolean, defenderDouble: boolean, attackerRollIsNew = true) =>
  ({
    type: "attackResolved",
    attackerId: "a",
    defenderId: "b",
    attackerRoll: roll(attackerDouble),
    defenderRoll: roll(defenderDouble),
    attackerRollIsNew,
  }) as unknown as GameEvent;

function harness() {
  const unlocked: string[] = [];
  const secrets = new LiveSecrets(async (userId, id) => void unlocked.push(`${userId}:${id}`));
  return { secrets, unlocked };
}

test("the third double of a match unlocks the secret for whoever rolled it, once", () => {
  const { secrets, unlocked } = harness();
  const live = room();
  secrets.afterAction(live, [attack(true, true)], () => true);
  // A repeated AoE roll is not a new double.
  secrets.afterAction(live, [attack(true, false), attack(true, false, false)], () => true);
  assert.deepEqual(unlocked, []);
  secrets.afterAction(live, [attack(true, true)], () => true);
  secrets.afterAction(live, [attack(true, false)], () => true);
  assert.deepEqual(unlocked, [`${ALICE}:three-doubles`]);
});

test("a silent win over a player counts; surrender, the bot, chat and test rooms do not", () => {
  const over = (reason: "allEnemyUnitsDefeated" | "surrender") => ({
    winnerPlayerId: "P1" as const,
    loserPlayerId: "P2" as const,
    reason,
    endedAtRevision: 9,
  });
  const run = (live: SecretRoom, spoke = false) => {
    const { secrets, unlocked } = harness();
    secrets.afterAction(live, [], () => spoke);
    secrets.afterAction(live, [], () => spoke);
    return unlocked;
  };
  const won = room({ state: { units: {}, gameOver: over("allEnemyUnitsDefeated") } });
  assert.deepEqual(run(won), [`${ALICE}:silent-victory`]);
  assert.deepEqual(run(won, true), []);
  assert.deepEqual(run(room({ state: { units: {}, gameOver: over("surrender") } })), []);
  assert.deepEqual(
    run({
      ...won,
      seatIdentities: { P1: { userId: ALICE }, P2: { userId: botIdentity("archmage").userId } },
    }),
    [],
  );
  assert.deepEqual(run({ ...won, roomMode: "test" }), []);
  assert.deepEqual(run({ ...won, matchId: null }), []);
});

test("only the loser's well-played sticker after the end makes a good loser", () => {
  const { secrets, unlocked } = harness();
  const live = room();
  secrets.afterChat(live, BOB, "well-played");
  live.state.gameOver = {
    winnerPlayerId: "P1",
    loserPlayerId: "P2",
    reason: "allEnemyUnitsDefeated",
    endedAtRevision: 3,
  };
  secrets.afterChat(live, ALICE, "well-played");
  secrets.afterChat(live, BOB, "wow");
  secrets.afterChat(live, BOB, "well-played");
  assert.deepEqual(unlocked, [`${BOB}:good-loser`]);
});
