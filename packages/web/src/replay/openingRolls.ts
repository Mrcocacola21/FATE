import type { PlayerId } from "rules";
import type { ReplayMoment } from "./timeline";

/** Both players' dice of the current initiative attempt, and who won it. */
export interface OpeningRolls {
  dice: Record<PlayerId, number[] | null>;
  /** Set once the attempt is decided; a tie leaves it null and both roll again. */
  winner: PlayerId | null;
  /** True when both rolled the same total, so the attempt is replayed. */
  tie: boolean;
}

const total = (dice: number[]) => dice.reduce((sum, die) => sum + die, 0);

/**
 * Folds a run of initiative rolls in order. A roll after a complete pair starts a new attempt,
 * so a tie shows as its own pair until the re-roll begins.
 */
export function foldOpeningRolls(
  rolls: readonly { player: PlayerId; dice: number[] }[],
): OpeningRolls | null {
  if (!rolls.length) return null;
  let dice: Record<PlayerId, number[] | null> = { P1: null, P2: null };
  for (const roll of rolls) {
    if (dice.P1 && dice.P2) dice = { P1: null, P2: null };
    dice = { ...dice, [roll.player]: roll.dice };
  }
  const complete = dice.P1 && dice.P2;
  const p1 = dice.P1 ? total(dice.P1) : 0;
  const p2 = dice.P2 ? total(dice.P2) : 0;
  return {
    dice,
    winner: complete && p1 !== p2 ? (p1 > p2 ? "P1" : "P2") : null,
    tie: !!complete && p1 === p2,
  };
}

/**
 * The battle initiative roll (Standard and Classic) at a revision, from the public events only.
 * Null before anyone has rolled and once the battle has begun, when the roll is history.
 */
export function battleOpeningRolls(
  moments: readonly ReplayMoment[],
  revision: number,
): OpeningRolls | null {
  const rolls: { player: PlayerId; dice: number[] }[] = [];
  for (const moment of moments) {
    if (moment.revision > revision) break;
    for (const event of moment.events)
      if (event.type === "initiativeRolled") rolls.push({ player: event.player, dice: event.dice });
  }
  const current = moments.find((moment) => moment.revision === revision);
  if (!current || current.round !== null) return null;
  return foldOpeningRolls(rolls);
}
