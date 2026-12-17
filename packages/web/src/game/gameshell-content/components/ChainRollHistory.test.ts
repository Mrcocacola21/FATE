import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProjectedGameEvent } from "rules";
import { chainRollHistory } from "./ChainRollHistory";

const attack = (defenderId: string, chainId?: string) =>
  ({
    type: "attackResolved",
    attackerId: "a",
    defenderId,
    sourceCell: null,
    targetCell: null,
    attackerRoll: { dice: [4, 3], sum: 7 },
    defenderRoll: { dice: [2, 1], sum: 3 },
    hit: true,
    damage: 1,
    ...(chainId ? { chainId, visualBatchId: chainId, deferVisuals: true } : {}),
  }) as unknown as ProjectedGameEvent;

test("only the attacks already rolled in the pending roll's chain are listed", () => {
  const events = [
    attack("old"),
    attack("other", "combat-chain-3"),
    { type: "turnStarted", player: "P1", turnNumber: 2 } as ProjectedGameEvent,
    attack("first", "combat-chain-7"),
    attack("second", "combat-chain-7"),
  ];
  const history = chainRollHistory(events, "combat-chain-7");
  assert.deepEqual(
    history.map((event) => event.defenderId),
    ["first", "second"],
  );
});

test("a roll outside any chain shows no earlier rolls", () => {
  assert.deepEqual(chainRollHistory([attack("x", "combat-chain-1")], undefined), []);
});
