import type { ProjectedGameEvent, PlayerView } from "rules";
import {
  ABILITY_KAISER_CARPET_STRIKE,
  ABILITY_VLAD_INTIMIDATE,
  ABILITY_RIVER_PERSON_BOAT,
} from "../../rulesHints";
import { heroAoeEffect, heroCueId, sameAbilityResolution } from "../../game/effects/heroPresentation";
import {
  REMAINING_CASTS,
  REMAINING_AREAS,
  remainingStatusSignature,
  chargeReadyAbilities,
} from "../../game/effects/remainingHeroPresentation";
import { GASTER_TIMING, isGasterResolution } from "../../game/effects/sansPresentation";
import { FIREBALL_TIMING, isFireballResolution } from "../../game/effects/asgorePresentation";
import {
  isHeroId,
  type CommonSfxCategory,
  type HeroId,
  type HeroSfxCategory,
  type SfxKey,
} from "../../assets/sfx/registry";
import { getCommonSfx, getHeroSfx, resolveSound } from "../../assets/sfx/resolver";
import type { SoundKey } from "../../assets/sfx/registry";
import type { PresentationEvent } from "../../game/effects/types";
import { isPresentedRoll, type CombatPresentationCue } from "../../game/effects/combatPlayback";
import type { SfxEvent, SfxLookup, SfxPlaybackRequest } from "./sfxTypes";
import {
  riverStage,
  riverMovementCue,
  type TransportPresentationCue,
} from "../../game/effects/riverPresentation";
import { confirmedMovement } from "../../game/effects/movementPresentation";

const BASIC_ATTACK_KEYS: Partial<Record<HeroId, SoundKey>> = {
  asgore: "hero.asgore.basic.attack",
  elCidCompeador: "hero.elCidCompeador.basic.attack",
  "grand-kaiser": "hero.grand-kaiser.basic.attack",
  luche: "hero.luche.basic.attack",
  undyne: "hero.undyne.basic.attack",
  vladTepes: "hero.vladTepes.basic.attack",
};
const DEATH_KEYS: Partial<Record<HeroId, SoundKey>> = {
  asgore: "hero.asgore.basic.death",
  frisk: "hero.frisk.basic.death",
  mettaton: "hero.mettaton.basic.death",
  sans: "hero.sans.basic.death",
  undyne: "hero.undyne.basic.death",
  riverPerson: "hero.riverPerson.basic.death",
};
/** A single die sounds like one die; a pair (or more) tumbles together. */
function rollSoundKey(dice: readonly number[] | undefined): SoundKey {
  return dice?.length === 1 ? "common.combat.dieRoll" : "common.combat.diceRoll";
}

function deathSoundKey(view: PlayerView, unitId: string): SoundKey {
  const heroId = heroIdForUnit(view, unitId);
  return (heroId && DEATH_KEYS[heroId]) || "common.combat.death";
}

function heroLookup(
  heroId: HeroId,
  category: HeroSfxCategory,
  key: string,
  commonCategory: CommonSfxCategory,
  genericCommonKey?: string,
): SfxLookup {
  return {
    sfxKey: `hero.${heroId}.${category}.${key}` as SfxKey,
    heroId,
    category,
    key,
    commonCategory,
    genericCommonKey,
  };
}

export function mapSfxEventToLookup(event: SfxEvent): SfxLookup {
  switch (event.type) {
    case "unitAttack":
      return heroLookup(event.heroId, "basic", "attack", "combat");
    case "unitHit":
      return heroLookup(event.heroId, "basic", "hit", "combat");
    case "unitDeath":
      return heroLookup(event.heroId, "basic", "death", "combat");
    case "unitMove":
      return heroLookup(event.heroId, "basic", "move", "movement");
    case "abilityUsed":
      return heroLookup(event.heroId, "abilities", event.abilityId, "combat", "ability");
    case "phantasmUsed":
      return heroLookup(event.heroId, "phantasms", event.phantasmId, "combat", "phantasm");
    case "transformation":
      return heroLookup(
        event.heroId,
        "transformations",
        event.transformationId ?? "transform",
        "combat",
        "transform",
      );
    case "statusApplied":
      if (event.heroId) {
        return heroLookup(event.heroId, "statuses", event.statusId, "status", "applied");
      }
      return {
        sfxKey: `common.status.${event.statusId}`,
        key: event.statusId,
        commonCategory: "status",
        genericCommonKey: "applied",
      };
  }
}

export function resolveSfxEvent(event: SfxEvent): string | undefined {
  const lookup = mapSfxEventToLookup(event);
  const exact =
    lookup.heroId && lookup.category
      ? getHeroSfx(lookup.heroId, lookup.category, lookup.key)
      : getCommonSfx(lookup.commonCategory, lookup.key);
  if (exact || !lookup.genericCommonKey) return exact;
  return getCommonSfx(lookup.commonCategory, lookup.genericCommonKey);
}

function heroIdForUnit(view: PlayerView, unitId: string | undefined): HeroId | undefined {
  if (!unitId) return undefined;
  const heroId = view.units[unitId]?.heroId;
  return isHeroId(heroId) ? heroId : undefined;
}

export function mapGameEventToSfxEvents(event: ProjectedGameEvent, view: PlayerView): SfxEvent[] {
  switch (event.type) {
    case "attackResolved": {
      const events: SfxEvent[] = [];
      const attackerHeroId = heroIdForUnit(view, event.attackerId);
      if (attackerHeroId && event.attackerRollIsNew !== false) {
        events.push({ type: "unitAttack", heroId: attackerHeroId });
      }
      const defenderHeroId = heroIdForUnit(view, event.defenderId);
      if (defenderHeroId && event.hit) {
        events.push({ type: "unitHit", heroId: defenderHeroId });
      }
      return events;
    }
    case "unitDied": {
      const heroId = heroIdForUnit(view, event.unitId);
      return heroId ? [{ type: "unitDeath", heroId }] : [];
    }
    case "unitMoved": {
      const heroId = heroIdForUnit(view, event.unitId);
      return heroId ? [{ type: "unitMove", heroId }] : [];
    }
    case "abilityUsed": {
      const heroId = heroIdForUnit(view, event.unitId);
      if (!heroId) return [];
      const abilityKind = view.abilitiesByUnitId?.[event.unitId]?.find(
        (ability) => ability.id === event.abilityId,
      )?.kind;
      return abilityKind === "phantasm"
        ? [{ type: "phantasmUsed", heroId, phantasmId: event.abilityId }]
        : [{ type: "abilityUsed", heroId, abilityId: event.abilityId }];
    }
    case "unitTransformed":
      return isHeroId(event.fromHeroId)
        ? [{ type: "transformation", heroId: event.fromHeroId }]
        : [];
    case "papyrusBoneApplied":
      return [
        {
          type: "statusApplied",
          heroId: "papyrus",
          statusId: `${event.boneType}Bone`,
        },
      ];
    case "stealthEntered": {
      const heroId = heroIdForUnit(view, event.unitId);
      return heroId ? [{ type: "statusApplied", heroId, statusId: "stealth" }] : [];
    }
    default:
      return [];
  }
}

export function mapEventBatchToSfx(params: {
  events: PresentationEvent[];
  view: PlayerView;
  revision: number;
  presentationId?: string;
  streamId?: string;
  eventDelaysMs?: readonly number[];
  eventSfxDelaysMs?: readonly number[];
  combatCues?: readonly CombatPresentationCue[];
  transportCues?: readonly TransportPresentationCue[];
}): SfxPlaybackRequest[] {
  const requests: SfxPlaybackRequest[] = [];
  // Bounded one-shots end at the reached segment. No loop/timer survives a pause.
  const riverCues =
    params.transportCues ??
    params.events.flatMap((event, eventIndex) => {
      const stage = riverStage(event);
      const movement = confirmedMovement(event);
      const transport = stage
        ? { ...stage, atMs: params.eventDelaysMs?.[eventIndex] ?? 0 }
        : movement
          ? riverMovementCue(event, {
              ...movement,
              kind: "movement",
              id: "fallback",
              eventIndex,
              atMs: params.eventDelaysMs?.[eventIndex] ?? 0,
              durationMs: 160,
            })
          : null;
      return transport && "abilityUseId" in event && event.abilityUseId
        ? [
            {
              ...transport,
              eventIndex,
              abilityUseId: event.abilityUseId,
              id: `${params.streamId ?? params.presentationId ?? "live"}:${event.eventId ?? eventIndex}:transport`,
            },
          ]
        : [];
    });
  for (const cue of riverCues) {
    if (!params.events[cue.eventIndex]?.eventId) continue;
    const key: SoundKey | undefined =
      cue.kind === "travel"
        ? "hero.riverPerson.abilities.riverBoat.move"
        : cue.kind === "pickup"
          ? "hero.riverPerson.abilities.riverBoat.pickup"
          : cue.kind === "activation"
            ? "hero.riverPerson.phantasms.riverTraLaLa"
            : cue.kind === "drop"
              ? "hero.riverPerson.abilities.riverBoat.disembark"
              : cue.kind === "interrupted"
                ? "hero.riverPerson.abilities.riverBoat.interrupted"
                : undefined;
    if (!key) continue;
    const id = `${cue.id}:audio:${key}`;
    const sound = resolveSound(key, id);
    if (sound)
      requests.push({
        ...sound,
        id,
        delayMs: cue.atMs,
        ...(cue.durationMs > 0 ? { durationMs: cue.durationMs } : {}),
      });
  }
  for (const [eventIndex, event] of params.events.entries()) {
    if (!event.eventId) continue;
    const baseDelay =
      params.eventSfxDelaysMs?.[eventIndex] ?? params.eventDelaysMs?.[eventIndex] ?? 0;
    if (
      event.type === "attackResolved" &&
      event.attackerRollIsNew !== false &&
      event.attackerId &&
      event.sourceCell
    ) {
      const heroId = heroIdForUnit(params.view, event.attackerId);
      const key = event.attackSignature === "friskPrecisionStrike" && heroId === "frisk"
        ? "hero.frisk.phantasms.friskGenocide.precisionStrike"
        : event.isBasicAttack === true && !event.abilityId && !event.abilityUseId && heroId
          ? BASIC_ATTACK_KEYS[heroId] : undefined;
      const id = `${params.streamId ?? params.presentationId ?? "live"}:${event.eventId}:attack:${key}`;
      const sound = key && resolveSound(key, id);
      const outcome = params.combatCues?.find(
        (cue) => cue.eventIndex === eventIndex && (cue.kind === "hit" || cue.kind === "miss"),
      );
      if (sound && !requests.some((request) => request.id === id))
        requests.push({
          ...sound,
          id,
          delayMs:
            outcome && "attackAtMs" in outcome ? (outcome.attackAtMs ?? baseDelay) : baseDelay,
        });
    }
    if (isFireballResolution(event)) {
      const outcome = params.combatCues?.find(
        (cue) => cue.eventIndex === eventIndex && (cue.kind === "hit" || cue.kind === "miss"),
      );
      const impactMs = outcome?.atMs ?? baseDelay + FIREBALL_TIMING.travelMs;
      const namespace = params.streamId ?? params.presentationId ?? "live";
      if (event.sourceCell && event.targetCell) {
        const id = heroCueId(namespace, event, "travelAudio");
        const sound = resolveSound("hero.asgore.abilities.asgoreFireball.travel", id);
        if (sound && !requests.some((request) => request.id === id))
          requests.push({
            ...sound,
            id,
            delayMs: Math.max(0, impactMs - FIREBALL_TIMING.travelMs),
            durationMs: FIREBALL_TIMING.travelMs,
          });
      }
      if (event.hit) {
        const id = heroCueId(namespace, event, "impactAudio");
        const sound = resolveSound("hero.asgore.abilities.asgoreFireball.impact", id);
        if (sound && !requests.some((request) => request.id === id))
          requests.push({ ...sound, id, delayMs: impactMs });
      }
      continue;
    }
    if (isGasterResolution(event)) {
      for (const [key, offset] of [
        ["hero.sans.abilities.sansGasterBlaster.charge", GASTER_TIMING.chargeMs],
        ["hero.sans.abilities.sansGasterBlaster.fire", GASTER_TIMING.fireMs],
      ] as const) {
        const id = heroCueId(params.streamId ?? params.presentationId ?? "live", event, key);
        if (requests.some((request) => request.id === id)) continue;
        const sound = resolveSound(key, id);
        if (sound) requests.push({ ...sound, id, delayMs: baseDelay + offset });
      }
      continue;
    }
    const statusSignature = remainingStatusSignature(event);
    let key: SoundKey | undefined = statusSignature?.sfx;
    const freshTransition = [
      "kanekiFormEntered",
      "friskOnePathUnlocked",
      "friskFriendshipWon",
      "lokiSpinCommitted",
      "stakeTriggered",
      "unitPlaced",
    ].includes(event.type);
    if (event.type === "unitPlaced" && heroIdForUnit(params.view, event.unitId) === "kaneki")
      key = "hero.kaneki.basic.deployed";
    else if (event.type === "kanekiFormEntered" && event.form === "scolopendra")
      key = "hero.kaneki.transformations.kanekiScolopendra";
    else if (event.type === "friskOnePathUnlocked")
      key = "hero.frisk.phantasms.friskOnePath.unlock";
    else if (event.type === "friskFriendshipWon") key = "hero.frisk.abilities.powerOfFriendship";
    else if (event.type === "lokiSpinCommitted") key = "hero.loki.phantasms.lokiLaught.spin";
    else if (event.type === "stakeTriggered") key = "hero.vladTepes.abilities.vladStakes.trigger";
    else if (event.type === "aoeResolved" && event.abilityId === "gutsBerserkMode")
      key = "hero.guts.phantasms.gutsBerserkMode.sweep";
    else if (event.type === "abilityUsed" && event.abilityUseId && REMAINING_CASTS[event.abilityId])
      key = REMAINING_CASTS[event.abilityId].sfx;
    else if (event.type === "aoeResolved" && event.abilityId && REMAINING_AREAS[event.abilityId])
      key = REMAINING_AREAS[event.abilityId].sfx;
    else if (event.type === "snarePlaced") key = "hero.jackRipper.abilities.jackRipperSnares.place";
    else if (event.type === "snareTriggered")
      key = "hero.jackRipper.abilities.jackRipperSnares.trigger";
    else if (event.type === "lokiChickenGroupApplied" && event.targetIds.length)
      key = "hero.loki.phantasms.lokiChicken";
    else if (event.type === "chargesUpdated" && chargeReadyAbilities(event, params.view).length)
      key = "common.status.ready";
    else if (event.type === "unitHealed" && event.amount > 0) key = "common.status.heal";
    else if (event.type === "papyrusBonePunished" && event.damage > 0)
      key = "common.status.bonePunish";
    else if (event.type === "stealthEntered" && event.success !== false)
      key = "common.status.stealthEnter";
    else if (
      event.type === "abilityUsed" &&
      event.abilityUseId &&
      event.abilityId === ABILITY_RIVER_PERSON_BOAT
    )
      key = "hero.riverPerson.abilities.riverBoat.launch";
    else if (event.type === "riverBoatmanGranted") key = "hero.riverPerson.abilities.riverBoatman";
    else if (
      event.type === "abilityUsed" &&
      event.abilityUseId &&
      event.abilityId === "asgoreFireball"
    )
      key = "hero.asgore.abilities.asgoreFireball.cast";
    else if (
      event.type === "abilityUsed" &&
      event.abilityUseId &&
      event.abilityId === "asgoreFireParade"
    )
      key = "hero.asgore.abilities.asgoreFireParade.cast";
    else if (event.type === "asgoreSoulParadeResolved" && event.asgoreId)
      key = "hero.asgore.abilities.asgoreSoulParade.reveal";
    else if (event.type === "sansLastAttackApplied")
      key = "hero.sans.abilities.sansLastAttack.apply";
    else if (event.type === "sansLastAttackTick") key = "hero.sans.abilities.sansLastAttack.tick";
    else if (event.type === "sansLastAttackRemoved")
      key = "hero.sans.abilities.sansLastAttack.remove";
    else if (event.type === "aoeResolved") {
      const effect = heroAoeEffect(event.abilityId);
      key =
        effect === "doraImpact"
          ? "hero.grand-kaiser.abilities.kaiserDora"
          : effect === "carpetImpact"
            ? "hero.grand-kaiser.abilities.kaiserCarpetStrike.impact"
            : effect === "forestEruption"
              ? "hero.vladTepes.abilities.vladForest.impact"
              : undefined;
    } else if (event.type === "abilityUsed" && event.abilityId === ABILITY_KAISER_CARPET_STRIKE) {
      key = "hero.grand-kaiser.abilities.kaiserCarpetStrike.launch";
    } else if (event.type === "bunkerEntered") key = "hero.grand-kaiser.statuses.bunker.enter";
    else if (event.type === "bunkerExited") key = "hero.grand-kaiser.statuses.bunker.exit";
    else if (event.type === "stakesPlaced") key = "hero.vladTepes.abilities.vladStakes.place";
    else if (event.type === "intimidateResolved" && event.abilityId === ABILITY_VLAD_INTIMIDATE)
      key = "hero.vladTepes.abilities.intimidatingStare";
    if (!key) continue;
    // Periodic status events have their own identities, never a reused ability-use ID.
    const id =
      freshTransition ||
      statusSignature ||
      event.type === "snareTriggered" ||
      event.type === "chargesUpdated" ||
      event.type === "unitHealed" ||
      event.type === "papyrusBonePunished" ||
      event.type === "stealthEntered" ||
      event.type === "sansLastAttackApplied" ||
      event.type === "sansLastAttackTick" ||
      event.type === "sansLastAttackRemoved" ||
      event.type === "asgoreSoulParadeResolved"
        ? `${params.streamId ?? params.presentationId ?? "live"}:${event.eventId}:${key}`
        : heroCueId(params.streamId ?? params.presentationId ?? "live", event, key);
    if (requests.some((request) => request.id === id)) continue;
    const sound = resolveSound(key, id);
    // A sweep starts with its first confirmed strike, rather than the summary
    // or every defender. Its offset comes from the existing shared plan.
    const sweepAttackIndex = event.type === "aoeResolved" && event.abilityId === "gutsBerserkMode"
      ? params.events.findIndex((candidate) => candidate.type === "attackResolved" &&
          sameAbilityResolution(event, candidate)) : -1;
    const sweepAttack = params.combatCues?.find((cue) => cue.eventIndex === sweepAttackIndex &&
      (cue.kind === "hit" || cue.kind === "miss"));
    const signatureDelay = sweepAttack && "attackAtMs" in sweepAttack
      ? sweepAttack.attackAtMs
      : sweepAttackIndex >= 0 ? params.eventDelaysMs?.[sweepAttackIndex] : undefined;
    if (sound)
      requests.push({
        ...sound,
        id,
        delayMs: signatureDelay ?? params.eventSfxDelaysMs?.[eventIndex] ?? params.eventDelaysMs?.[eventIndex] ?? 0,
        ...(statusSignature?.unitId ? { authorizedUnitId: statusSignature.unitId } : {}),
      });
  }
  // Every other die the player sees thrown (initiative, a Trickster's or Berserker's move, Bunker,
  // Court, the Moon...) clatters too, at its event's beat; the presented combat and Stealth rolls
  // sound with their dice card below.
  params.events.forEach((gameEvent, eventIndex) => {
    if (gameEvent.type !== "rollResolved" || !gameEvent.eventId || isPresentedRoll(gameEvent.rollKind))
      return;
    if (!gameEvent.dice?.length) return;
    const key = rollSoundKey(gameEvent.dice);
    const id = `${params.streamId ?? params.presentationId ?? "live"}:${gameEvent.eventId}:audio:${key}`;
    const sound = resolveSound(key, id);
    if (sound)
      requests.push({
        ...sound,
        id,
        delayMs: params.eventSfxDelaysMs?.[eventIndex] ?? params.eventDelaysMs?.[eventIndex] ?? 0,
      });
  });
  if (params.combatCues) {
    for (const cue of params.combatCues) {
      if (!params.events[cue.eventIndex]?.eventId || cue.kind === "heal") continue;
      if (cue.kind === "death" && params.events[cue.eventIndex]?.type !== "unitDied") continue;
      if (params.events[cue.eventIndex]?.type === "sansLastAttackTick") continue;
      if (cue.kind === "hit" && isFireballResolution(params.events[cue.eventIndex])) continue;
      const key: SoundKey =
        cue.kind === "roll"
          ? rollSoundKey(cue.roll.dice)
          : cue.kind === "miss"
            ? "common.combat.miss"
            : cue.kind === "death"
              ? deathSoundKey(params.view, cue.unitId)
              : "common.combat.hit";
      const id = `${cue.id}:audio:${key}`;
      const sound = resolveSound(key, id);
      if (sound) requests.push({ ...sound, id, delayMs: cue.atMs });
    }
    return requests;
  }
  params.events.forEach((gameEvent, eventIndex) => {
    // Live event identity comes from authorized ingress, never state/HP diffs.
    if (!gameEvent.eventId) return;
    let key: SoundKey;
    switch (gameEvent.type) {
      case "rollResolved":
        if (!isPresentedRoll(gameEvent.rollKind)) return;
        key = rollSoundKey(gameEvent.dice);
        break;
      case "attackResolved":
        if (isFireballResolution(gameEvent) && gameEvent.hit) return;
        key = gameEvent.hit ? "common.combat.hit" : "common.combat.miss";
        break;
      case "unitDied":
        key = deathSoundKey(params.view, gameEvent.unitId);
        break;
      default:
        return;
    }
    const id = `${params.streamId ?? params.presentationId ?? "live"}:${gameEvent.eventId}:audio:${key}`;
    const sound = resolveSound(key, id);
    if (sound)
      requests.push({
        ...sound,
        id,
        delayMs:
          (params.eventSfxDelaysMs?.[eventIndex] ?? params.eventDelaysMs?.[eventIndex] ?? 0) +
          (isFireballResolution(gameEvent) ? FIREBALL_TIMING.travelMs : 0),
      });
  });
  return requests;
}
