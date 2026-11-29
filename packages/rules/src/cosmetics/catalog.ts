/**
 * The rest of the player's cosmetics, beside figure frames and seals. Pure presentation: no rule
 * reads these and they never enter GameState. Shared here so the server and the web client
 * accept the same lists. Every player has the defaults (null); the others are cosmetics.
 */

/** The dice a player rolls with: a material, shown on every die of theirs. */
export const DICE_IDS = [
  "bone",
  "obsidian",
  "amber",
  "runestone",
  "blood-iron",
  "moonsilver",
  // Animated: crimson light pulses in the cracks.
  "crimson-veins",
] as const;
export type DiceId = (typeof DICE_IDS)[number];
export const DEFAULT_DICE: DiceId = "bone";
export function isDiceId(value: unknown): value is DiceId {
  return typeof value === "string" && (DICE_IDS as readonly string[]).includes(value);
}

/** The picture behind a player's profile and mini-profile card. */
export const BACKDROP_IDS = [
  "grimoire",
  "stained-glass",
  "night-library",
  "ember-forge",
  "moon-sanctum",
  "serpent-marsh",
  "archivists-grimoire",
  "lily-sanctuary",
  "sun-sanctuary",
  // Animated: a looping video over the still first frame.
  "candlelit-archive",
  "moon-beyond-the-clouds",
  "awakened-runes",
] as const;
export type BackdropId = (typeof BACKDROP_IDS)[number];
export function isBackdropId(value: unknown): value is BackdropId {
  return typeof value === "string" && (BACKDROP_IDS as readonly string[]).includes(value);
}

/** The title written under a player's name. */
export const TITLE_IDS = [
  "wanderer",
  "keeper-of-the-night-pact",
  "dragon-hunter",
  "reader-of-runes",
  "iron-oath",
  "ash-walker",
  "crowned-in-ember",
  "voice-of-the-arcane",
  "knocker-at-the-seal",
  "night-watch",
] as const;
export type TitleId = (typeof TITLE_IDS)[number];
export function isTitleId(value: unknown): value is TitleId {
  return typeof value === "string" && (TITLE_IDS as readonly string[]).includes(value);
}

/**
 * Stickers a player sends instead of words: in the match's chat and in private messages. A fixed
 * set, never free text, so nothing needs moderating. Eight are free; the rest come in hero packs.
 */
export * from "./stickerPacks";
