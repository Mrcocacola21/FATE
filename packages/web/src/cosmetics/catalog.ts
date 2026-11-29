import { useSyncExternalStore } from "react";
import {
  BACKDROP_IDS,
  DEFAULT_DICE,
  DICE_IDS,
  FREE_STICKER_IDS,
  STICKER_IDS,
  STICKER_PACKS,
  STICKER_PACK_IDS,
  TITLE_IDS,
  isBackdropId,
  isDiceId,
  isFreeStickerId,
  isStickerId,
  isStickerPackId,
  isTitleId,
  stickerEmotion,
  stickerPackOf,
  type BackdropId,
  type DiceId,
  type FreeStickerId,
  type StickerId,
  type StickerPackId,
  type TitleId,
} from "../../../rules/src/cosmetics/catalog";
import { BASE_STICKER_EMOTIONS } from "../../../rules/src/cosmetics/stickerPacks";

/**
 * The player's dice, profile picture, title and the chat stickers: their art, their names and
 * this browser's copy of the player's own choice (the profile is the source of truth).
 */
export {
  BACKDROP_IDS,
  DEFAULT_DICE,
  DICE_IDS,
  FREE_STICKER_IDS,
  STICKER_IDS,
  STICKER_PACKS,
  STICKER_PACK_IDS,
  TITLE_IDS,
  isBackdropId,
  isDiceId,
  isFreeStickerId,
  isStickerId,
  isStickerPackId,
  isTitleId,
  stickerPackOf,
  type BackdropId,
  type DiceId,
  type FreeStickerId,
  type StickerId,
  type StickerPackId,
  type TitleId,
};

const asset = (path: string) => new URL(`../assets/${path}`, import.meta.url).href;

export const DICE_ART: Record<DiceId, string> = {
  bone: asset("dice/bone.webp"),
  obsidian: asset("dice/obsidian.webp"),
  amber: asset("dice/amber.webp"),
  runestone: asset("dice/runestone.webp"),
  "blood-iron": asset("dice/blood-iron.webp"),
  moonsilver: asset("dice/moonsilver.webp"),
  "crimson-veins": asset("dice/crimson-veins.webp"),
};
/** The ink a number is written in on each material, and the glow that lifts it off the face. */
export const DICE_INK: Record<DiceId, { ink: string; glow: string }> = {
  bone: { ink: "#3a2614", glow: "rgb(255 240 210 / 0.6)" },
  obsidian: { ink: "#e6d2ff", glow: "rgb(120 70 200 / 0.9)" },
  amber: { ink: "#2e1404", glow: "rgb(255 220 140 / 0.7)" },
  runestone: { ink: "#dff4ff", glow: "rgb(40 150 255 / 0.9)" },
  "blood-iron": { ink: "#f6d2a0", glow: "rgb(0 0 0 / 0.85)" },
  moonsilver: { ink: "#1d2440", glow: "rgb(255 255 255 / 0.7)" },
  "crimson-veins": { ink: "#fff1dc", glow: "rgb(200 30 40 / 0.95)" },
};
export const BACKDROP_ART: Record<BackdropId, string> = {
  grimoire: asset("backdrops/grimoire.webp"),
  "stained-glass": asset("backdrops/stained-glass.webp"),
  "night-library": asset("backdrops/night-library.webp"),
  "ember-forge": asset("backdrops/ember-forge.webp"),
  "moon-sanctum": asset("backdrops/moon-sanctum.webp"),
  "serpent-marsh": asset("backdrops/serpent-marsh.webp"),
  "archivists-grimoire": asset("backdrops/archivists-grimoire.webp"),
  "lily-sanctuary": asset("backdrops/lily-sanctuary.webp"),
  "sun-sanctuary": asset("backdrops/sun-sanctuary.webp"),
  "candlelit-archive": asset("backdrops/candlelit-archive.webp"),
  "moon-beyond-the-clouds": asset("backdrops/moon-beyond-the-clouds.webp"),
  "awakened-runes": asset("backdrops/awakened-runes.webp"),
};
export const STICKER_ART: Record<FreeStickerId, string> = {
  greetings: asset("stickers/greetings.webp"),
  "well-played": asset("stickers/well-played.webp"),
  wow: asset("stickers/wow.webp"),
  oops: asset("stickers/oops.webp"),
  thinking: asset("stickers/thinking.webp"),
  threat: asset("stickers/threat.webp"),
  laugh: asset("stickers/laugh.webp"),
  salute: asset("stickers/salute.webp"),
};

const camel = (id: string) => id.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
export const diceLabelKey = (id: DiceId) => `cosmetics.dice.${camel(id)}`;
export const backdropLabelKey = (id: BackdropId) => `cosmetics.backdrop.${camel(id)}`;
export const titleLabelKey = (id: TitleId) => `cosmetics.title.${camel(id)}`;
/**
 * Pack sticker art, `stickers/<pack>/<emotion>.webp` (320 px). Read from whatever files exist, so
 * a pack ships before its art: a missing picture falls back to the hero's token (StickerArt).
 * Outside Vite (unit tests under Node) there is no glob, and every pack sticker falls back.
 */
const PACK_ART: Record<string, string> = import.meta.env
  ? import.meta.glob<string>("../assets/stickers/*/*.webp", {
      eager: true,
      query: "?url",
      import: "default",
    })
  : {};

/** A sticker's picture, or null for a pack sticker whose art has not been drawn yet. */
export function stickerArt(id: StickerId): string | null {
  if (isFreeStickerId(id)) return STICKER_ART[id];
  return PACK_ART[`../assets/stickers/${id}.webp`] ?? null;
}

const BASE_EMOTIONS: ReadonlySet<string> = new Set(BASE_STICKER_EMOTIONS);
/** A sticker's name: a free one's own, a base emotion's shared one, or a pack's own sticker. */
export function stickerLabelKey(id: StickerId): string {
  const pack = stickerPackOf(id);
  if (!pack) return `cosmetics.sticker.${camel(id)}`;
  const emotion = stickerEmotion(id);
  return BASE_EMOTIONS.has(emotion)
    ? `cosmetics.emotion.${camel(emotion)}`
    : `cosmetics.packSticker.${pack}.${camel(emotion)}`;
}
/** A pack is named after its hero. */
export const packLabelKey = (id: StickerPackId) => `metadata.heroes.${id}`;
/** A few of a pack's stickers to show it by: a greeting, two of the hero's own, a laugh. */
export function packPreview(id: StickerPackId): StickerId[] {
  const stickers = STICKER_PACKS.find((pack) => pack.id === id)?.stickers ?? [];
  const own = stickers.slice(BASE_STICKER_EMOTIONS.length);
  return [`${id}/greetings`, own[0], own[1], `${id}/laugh`].filter(
    (sticker): sticker is StickerId => typeof sticker === "string" && isStickerId(sticker),
  );
}

/** The shape a die of so many sides is drawn as: a coin, a cube, an octahedron or a decahedron. */
export function dieShape(sides: number): "d2" | "d6" | "d8" | "d10" {
  if (sides <= 2) return "d2";
  if (sides <= 6) return "d6";
  if (sides <= 8) return "d8";
  return "d10";
}

/* This browser's copy of the player's own choices, kept in step with the profile. */
export interface OwnCosmetics {
  dice: DiceId | null;
  backdrop: BackdropId | null;
  title: TitleId | null;
}
const KEY = "FATE_COSMETICS_V1";
const EVENT = "fate-cosmetics-change";
const read = (): OwnCosmetics => {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    return {
      dice: isDiceId(raw.dice) ? raw.dice : null,
      backdrop: isBackdropId(raw.backdrop) ? raw.backdrop : null,
      title: isTitleId(raw.title) ? raw.title : null,
    };
  } catch {
    return { dice: null, backdrop: null, title: null };
  }
};
let current = read();
export function loadOwnCosmetics(): OwnCosmetics {
  return current;
}
export function saveOwnCosmetics(patch: Partial<OwnCosmetics>): void {
  current = { ...current, ...patch };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(current));
  } catch {
    /* Still applies on this page; it is only not remembered. */
  }
  globalThis.dispatchEvent?.(new Event(EVENT));
}
export function useOwnCosmetics(): OwnCosmetics {
  return useSyncExternalStore(
    (onChange) => {
      globalThis.addEventListener?.(EVENT, onChange);
      return () => globalThis.removeEventListener?.(EVENT, onChange);
    },
    () => current,
    () => current,
  );
}
