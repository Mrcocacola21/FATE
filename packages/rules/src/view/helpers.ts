import {
  ArenaEffectState,
  ForestMarker,
  GameState,
  PlayerId,
  UnitState,
  makeEmptyTurnEconomy,
} from "../model";
import { getForestMarkers } from "../forest";
import { VisibleStakeMarker } from "./types";
import { canPlayerKnowUnitExactPosition } from "../visibility";
import { getChikatiloMarkStatusForViewer, stripChikatiloPrivateState } from "../chikatiloMark";

export function isStealthedEnemyVisibleToPlayer(
  state: GameState,
  playerId: PlayerId,
  enemy: UnitState,
): boolean {
  if (!enemy.isStealthed) return false;
  return canPlayerKnowUnitExactPosition(state, playerId, enemy.id);
}

export function cloneForestMarkers(state: GameState): ForestMarker[] {
  return getForestMarkers(state).map((marker) => ({
    owner: marker.owner,
    position: { ...marker.position },
  }));
}

export function cloneUnit(unit: UnitState): UnitState {
  const turn = unit.turn ?? makeEmptyTurnEconomy();
  return {
    ...unit,
    position: unit.position ? { ...unit.position } : null,
    bunker: unit.bunker ? { ...unit.bunker } : undefined,
    movementDisabledNextTurn: unit.movementDisabledNextTurn,
    ownTurnsStarted: unit.ownTurnsStarted,
    stormStartTurnResolvedTurnNumber: unit.stormStartTurnResolvedTurnNumber,
    tyrantFinishedAllyIds: unit.tyrantFinishedAllyIds ? [...unit.tyrantFinishedAllyIds] : undefined,
    tyrantMovementSources: unit.tyrantMovementSources?.map((source) => ({
      ...source,
      movementClasses: [...source.movementClasses],
    })),
    charges: { ...unit.charges },
    cooldowns: { ...unit.cooldowns },
    turn: { ...turn },
    genghisKhanDiagonalMoveActive: unit.genghisKhanDiagonalMoveActive,
    genghisKhanDecreeMovePending: unit.genghisKhanDecreeMovePending,
    genghisKhanMongolChargeActive: unit.genghisKhanMongolChargeActive,
    genghisKhanAttackedThisTurn: unit.genghisKhanAttackedThisTurn
      ? [...unit.genghisKhanAttackedThisTurn]
      : unit.genghisKhanAttackedThisTurn,
    genghisKhanAttackedLastTurn: unit.genghisKhanAttackedLastTurn
      ? [...unit.genghisKhanAttackedLastTurn]
      : unit.genghisKhanAttackedLastTurn,
    papyrusUnbelieverActive: unit.papyrusUnbelieverActive,
    papyrusLongBoneMode: unit.papyrusLongBoneMode,
    papyrusLineAxis: unit.papyrusLineAxis,
    papyrusBoneStatus: unit.papyrusBoneStatus
      ? { ...unit.papyrusBoneStatus }
      : unit.papyrusBoneStatus,
    sansUnbelieverUnlocked: unit.sansUnbelieverUnlocked,
    sansMoveLockArmed: unit.sansMoveLockArmed,
    sansMoveLockSourceId: unit.sansMoveLockSourceId,
    sansBoneFieldStatus: unit.sansBoneFieldStatus
      ? { ...unit.sansBoneFieldStatus }
      : unit.sansBoneFieldStatus,
    sansLastAttackCurseSourceId: unit.sansLastAttackCurseSourceId,
    mettatonRating: unit.mettatonRating,
    mettatonExUnlocked: unit.mettatonExUnlocked,
    mettatonNeoUnlocked: unit.mettatonNeoUnlocked,
    undyneImmortalUsed: unit.undyneImmortalUsed,
    undyneImmortalActive: unit.undyneImmortalActive,
    duolingoHitTargetsThisTurn: unit.duolingoHitTargetsThisTurn
      ? [...unit.duolingoHitTargetsThisTurn]
      : undefined,
    duolingoHitTargetsLastTurn: unit.duolingoHitTargetsLastTurn
      ? [...unit.duolingoHitTargetsLastTurn]
      : undefined,
    jackKnownHpByTarget: unit.jackKnownHpByTarget ? { ...unit.jackKnownHpByTarget } : undefined,
  };
}

export function maskStealthedEnemy(unit: UnitState): UnitState {
  const masked = stripChikatiloPrivateState(cloneUnit(unit));
  masked.charges = {};
  masked.cooldowns = {};
  masked.stealthTurnsLeft = 0;
  masked.stealthDuration = undefined;
  masked.lastChargedTurn = undefined;
  return masked;
}

export function clonePublicUnit(unit: UnitState): UnitState {
  const projected = stripChikatiloPrivateState(cloneUnit(unit));
  projected.jackKnownHpByTarget = undefined;
  projected.tyrantFinishedAllyIds = undefined;
  projected.tyrantMovementSources = undefined;
  projected.lechyGuideTravelerTargetId = undefined;
  projected.riverBoatCarryAllyId = undefined;
  projected.donMadDelusionOrigin = undefined;
  // Hassan's private assignment changes this threshold on selected allies.
  projected.stealthSuccessMinRoll = undefined;
  // Death does not authorize a formerly hidden current or stasis position.
  if (!unit.isAlive && unit.isStealthed) {
    projected.position = null;
    projected.courtStasis = undefined;
  }
  return projected;
}

/**
 * A live battle figure as seen from another side. Its counters and turn economy are the owner's:
 * charge events already go only to the owner, and a failed stealth attempt or a placed trap must
 * not show through these fields. HP is public, like the wounds on a tabletop figure, so the
 * board's bar drops with every hit; the client draws it without numbers for the other side.
 * Hidden figures never reach this projection, so their HP stays private.
 */
export function maskForeignUnit(unit: UnitState): UnitState {
  const projected = clonePublicUnit(unit);
  projected.charges = {};
  projected.cooldowns = {};
  projected.lastChargedTurn = undefined;
  projected.turn = makeEmptyTurnEconomy();
  projected.stealthAttemptedThisTurn = false;
  projected.stealthTurnsLeft = 0;
  projected.stealthDuration = undefined;
  projected.hasMovedThisTurn = false;
  projected.hasAttackedThisTurn = false;
  projected.hasActedThisTurn = false;
  projected.jackTrapPlacedTurnNumber = undefined;
  if (!unit.isAlive) projected.hp = 0;
  return projected;
}

export function cloneEnemyUnitForPlayer(
  state: GameState,
  playerId: PlayerId,
  unit: UnitState,
): UnitState {
  const projected = maskForeignUnit(unit);
  const markStatus = getChikatiloMarkStatusForViewer(state, playerId, unit.id);
  if (markStatus) {
    projected.chikatiloMarkStatus = markStatus;
  }
  return projected;
}

function collectVisibleStakeMarkers(
  state: GameState,
  isVisible: (marker: GameState["stakeMarkers"][number]) => boolean,
): VisibleStakeMarker[] {
  const stakeMarkersMap = new Map<string, VisibleStakeMarker>();
  for (const marker of state.stakeMarkers) {
    if (!isVisible(marker)) continue;
    const key = `${marker.position.col},${marker.position.row}`;
    const existing = stakeMarkersMap.get(key);
    stakeMarkersMap.set(key, {
      position: { ...marker.position },
      isRevealed: (existing?.isRevealed ?? false) || marker.isRevealed,
    });
  }
  return Array.from(stakeMarkersMap.values());
}

export function collectPlayerStakeMarkers(
  state: GameState,
  playerId: PlayerId,
): VisibleStakeMarker[] {
  return collectVisibleStakeMarkers(
    state,
    (marker) => marker.owner === playerId || marker.isRevealed,
  );
}

export function collectSpectatorStakeMarkers(state: GameState): VisibleStakeMarker[] {
  return collectVisibleStakeMarkers(state, (marker) => marker.isRevealed);
}

function isArenaEffectSourceVisible(
  state: GameState,
  recipient: PlayerId | "spectator",
  sourceUnitId: string,
): boolean {
  const unit = state.units[sourceUnitId];
  if (!unit) return false;
  if (!unit.isAlive) return !unit.isStealthed || recipient === unit.owner;
  if (recipient === "spectator") return !unit.isStealthed;
  return canPlayerKnowUnitExactPosition(state, recipient, sourceUnitId);
}

export function cloneArenaEffectsForRecipient(
  state: GameState,
  recipient: PlayerId | "spectator",
): ArenaEffectState[] {
  const effects = Array.isArray(state.arenaEffects) ? state.arenaEffects : [];
  return effects
    .filter((effect) => effect.remaining > 0)
    .map((effect) => {
      const sourceUnitId = effect.sourceUnitId;
      const sourceVisible = !sourceUnitId || isArenaEffectSourceVisible(state, recipient, sourceUnitId);
      return {
        ...effect,
        sourceUnitId:
          sourceUnitId && sourceVisible
            ? sourceUnitId
            : undefined,
        sourceAbilityId: sourceVisible ? effect.sourceAbilityId : undefined,
      };
    });
}
