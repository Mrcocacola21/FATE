import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { PlayerView, ProjectedGameEvent } from "rules";
import { createEmptyGame, makePlayerView } from "../../../../rules/src/index";
import { Board } from "../../components/Board";
import { EventLog } from "../../components/EventLog";
import { HpBar } from "../../components/HpBar";
import { createPersistentStatusFixture } from "../../features/vfx/persistentStatusPreview";
import { setLanguage, translate } from "../../i18n";
import { formatEventMessage } from "../../i18n/eventMessages";
import { buildCombatVisualPlaybackPlan } from "./combatPlayback";
import { snapshotVisualHp, snapshotVisualUnits } from "./visualResolution";
import type { PresentationEvent } from "./types";

function enemyView(hp: number) {
  return {
    boardSize: 9,
    units: {
      source: {
        id: "source",
        owner: "P1",
        class: "knight",
        hp: 8,
        isAlive: true,
        position: { col: 1, row: 2 },
      },
      enemy: {
        id: "enemy",
        owner: "P2",
        class: "spearman",
        hp,
        isAlive: true,
        position: { col: 2, row: 2 },
      },
    },
  } as unknown as PlayerView;
}

function plan(before: PlayerView, after: PlayerView, events: PresentationEvent[]) {
  return buildCombatVisualPlaybackPlan({
    batch: { streamId: "stream", revision: 1, events, view: after },
    startingHpByUnitId: snapshotVisualHp(before),
    startingUnitsByUnitId: snapshotVisualUnits(before),
    finalView: after,
    reducedMotion: false,
  });
}

// An enemy's attack result: the damage is public, the HP left is not in the event.
const maskedHit = {
  type: "attackResolved",
  eventId: "hit",
  attackerId: "source",
  defenderId: "enemy",
  sourceCell: { col: 1, row: 2 },
  targetCell: { col: 2, row: 2 },
  attackerRoll: { dice: [5, 4], sum: 9, isDouble: false },
  defenderRoll: { dice: [1, 2], sum: 3, isDouble: false },
  hit: true,
  damage: 2,
} as PresentationEvent;

test("another side's bar follows exact HP but never prints a number", () => {
  const markup = (current: number) =>
    renderToStaticMarkup(<HpBar current={current} max={6} showText={false} owner="P2" />);
  assert.match(markup(6), /width:100%/);
  assert.match(markup(5), /width:83%/, "one point of damage already moves the bar");
  assert.match(markup(3), /width:50%/);
  assert.equal(markup(3).replace(/<[^>]*>/g, ""), "", "no text at all for another side");
  // Own figures keep their numbers.
  assert.match(renderToStaticMarkup(<HpBar current={3} max={6} showText />), /3\/6/);
});

test("the board prints numbers only on the viewer's own figures", () => {
  setLanguage("en", { setItem: () => undefined });
  const state = createPersistentStatusFixture(createEmptyGame());
  const ownUnit = Object.values(state.units).find((unit) => !unit.isStealthed)!;
  const viewer = ownUnit.owner;
  const view = makePlayerView(state, viewer);
  const markup = renderToStaticMarkup(
    <Board
      view={view}
      playerId={viewer}
      selectedUnitId={null}
      highlightedCells={{}}
      showCoordinates={false}
      onSelectUnit={() => undefined}
      onCellClick={() => undefined}
    />,
  );
  const placed = Object.values(view.units).filter((unit) => unit.isAlive && unit.position);
  const own = placed.filter((unit) => unit.owner === viewer).length;
  assert(placed.length > own, "the fixture shows enemy figures too");
  assert.equal(markup.match(/>\d+\/\d+</g)?.length ?? 0, own, "one HP label per own figure");
});

test("a hit on an enemy plays its damage and lands on the exact HP", () => {
  const p = plan(enemyView(6), enemyView(4), [maskedHit]);
  assert(p.batch.combatCues!.some((cue) => cue.kind === "damage" || cue.kind === "hit"));
  const tween = p.queue.find((item) => item.type === "damageHpTween");
  assert(tween?.type === "damageHpTween");
  assert.equal(tween.damage.previousHp, 6);
  assert.equal(tween.damage.nextHp, 4);
  assert.equal(p.startingHpByUnitId.enemy, 6, "the bar holds until the impact");
  assert.equal(p.finalHpByUnitId.enemy, 4);
});

test("area damage without an attack event still plays on an enemy", () => {
  const aggregate = {
    type: "aoeResolved",
    eventId: "aoe",
    abilityId: "vladForest",
    sourceUnitId: "source",
    sourceCell: { col: 1, row: 2 },
    center: { col: 2, row: 2 },
    radius: 1,
    affectedUnitIds: ["enemy"],
    revealedUnitIds: [],
    damagedUnitIds: ["enemy"],
    damageByUnitId: { enemy: 1 },
  } as PresentationEvent;
  const p = plan(enemyView(6), enemyView(5), [aggregate]);
  assert(
    p.queue.some((item) => item.type === "damageHpTween" && item.damage.targetUnitId === "enemy"),
  );
  assert.equal(p.finalHpByUnitId.enemy, 5);
});

test("a heal on an enemy animates to its exact HP without producing NaN", () => {
  const heal = {
    type: "unitHealed",
    eventId: "heal",
    unitId: "enemy",
    amount: 2,
  } as PresentationEvent;
  const p = plan(enemyView(2), enemyView(4), [heal]);
  const tween = p.queue.find((item) => item.type === "healHpTween");
  assert(tween?.type === "healHpTween");
  assert.equal(tween.previousHp, 2);
  assert.equal(tween.nextHp, 4);
  assert(tween.endsAtMs > tween.startsAtMs);
});

test("log lines drop the HP part when the viewer does not know it", () => {
  setLanguage("en", { setItem: () => undefined });
  const attackMarkup = (extra: object) =>
    renderToStaticMarkup(
      <EventLog events={[{ ...maskedHit, ...extra } as ProjectedGameEvent]} clientLog={[]} />,
    );
  assert.match(attackMarkup({}), /Hit - Damage 2/);
  assert.doesNotMatch(attackMarkup({}), /Defender HP/);
  assert.match(attackMarkup({ defenderHpAfter: 3 }), /Defender HP 3/);

  const heal = formatEventMessage(
    { type: "unitHealed", unitId: "enemy", amount: 2 } as ProjectedGameEvent,
    "en",
    translate,
  );
  assert.equal(heal, "Healed: enemy +2");
  const cost = formatEventMessage(
    {
      type: "heroSelfCost",
      unitId: "enemy",
      sourceAbilityId: "gutsBerserkMode",
      damage: 1,
    } as ProjectedGameEvent,
    "en",
    translate,
  );
  assert.match(cost, /enemy paid 1 HP for/);
  assert.doesNotMatch(cost, /undefined|\(HP/);
});
