import { BACKDROP_IDS, DICE_IDS, STICKER_IDS, TITLE_IDS } from "./catalog";
import type { BackdropId, DiceId, StickerId, TitleId } from "./catalog";
import {
  STICKER_PACK_IDS,
  isFreeStickerId,
  stickerPackOf,
  type StickerPackId,
} from "./stickerPacks";
import { FIGURE_FRAME_IDS, type FigureFrameId } from "./figureFrames";
import { SEAL_IDS, type SealId } from "./seals";

/**
 * How each cosmetic is obtained. `free` items are owned by every player from the start and are
 * never stored in an inventory; `achievement` and `shop` items must be granted (earned or bought)
 * before a player may equip them. The server enforces this on every profile change; the client
 * only reads it to show what is locked and how to unlock it.
 */
export const COSMETIC_KINDS = [
  "frame",
  "seal",
  "dice",
  "backdrop",
  "title",
  "sticker",
  // A hero's sticker pack: owning it is owning every sticker in it.
  "pack",
] as const;
export type CosmeticKind = (typeof COSMETIC_KINDS)[number];
export function isCosmeticKind(value: unknown): value is CosmeticKind {
  return typeof value === "string" && (COSMETIC_KINDS as readonly string[]).includes(value);
}

/** `pack`: a sticker that comes with its hero's sticker pack and is never sold alone. */
export const COSMETIC_UNLOCKS = ["free", "achievement", "shop", "pack"] as const;
export type CosmeticUnlock = (typeof COSMETIC_UNLOCKS)[number];

export interface CosmeticIdsByKind {
  frame: FigureFrameId;
  seal: SealId;
  dice: DiceId;
  backdrop: BackdropId;
  title: TitleId;
  sticker: StickerId;
  pack: StickerPackId;
}

export const COSMETIC_IDS: { readonly [K in CosmeticKind]: readonly CosmeticIdsByKind[K][] } = {
  frame: FIGURE_FRAME_IDS,
  seal: SEAL_IDS,
  dice: DICE_IDS,
  backdrop: BACKDROP_IDS,
  title: TITLE_IDS,
  sticker: STICKER_IDS,
  pack: STICKER_PACK_IDS,
};

/** Every id of every kind is listed, so adding an item without deciding its unlock fails to compile. */
export const COSMETIC_UNLOCK_TABLE: {
  readonly [K in CosmeticKind]: Readonly<Record<CosmeticIdsByKind[K], CosmeticUnlock>>;
} = {
  frame: {
    "moon-gold": "free",
    "blood-iron": "achievement",
    arcane: "achievement",
    "bone-thorns": "shop",
    "living-gold": "shop",
    "moonlit-arch": "shop",
  },
  seal: {
    "crimson-eagle": "free",
    // The reward for beating the archmage bot; players who stamped it as the old default keep it.
    "crimson-star": "achievement",
    "night-pact": "shop",
    "sovereign-sun": "achievement",
    "arcane-eye": "shop",
    serpent: "shop",
  },
  dice: {
    bone: "free",
    obsidian: "free",
    "blood-iron": "achievement",
    moonsilver: "achievement",
    amber: "shop",
    runestone: "shop",
    "crimson-veins": "shop",
  },
  backdrop: {
    grimoire: "free",
    "night-library": "shop",
    "ember-forge": "shop",
    "serpent-marsh": "achievement",
    "moon-sanctum": "achievement",
    "stained-glass": "shop",
    "archivists-grimoire": "shop",
    "lily-sanctuary": "shop",
    "sun-sanctuary": "shop",
    "candlelit-archive": "shop",
    "moon-beyond-the-clouds": "shop",
    "awakened-runes": "shop",
  },
  title: {
    wanderer: "free",
    "keeper-of-the-night-pact": "shop",
    "reader-of-runes": "shop",
    "iron-oath": "achievement",
    "ash-walker": "achievement",
    "crowned-in-ember": "shop",
    "dragon-hunter": "achievement",
    "voice-of-the-arcane": "achievement",
    // Secret achievements: knocking on the sigil, and playing in the hour of the wolf.
    "knocker-at-the-seal": "achievement",
    "night-watch": "achievement",
  },
  // The free eight, then every pack's stickers, which come only with their pack.
  sticker: Object.fromEntries(
    STICKER_IDS.map((id) => [id, isFreeStickerId(id) ? "free" : "pack"]),
  ) as Record<StickerId, CosmeticUnlock>,
  pack: Object.fromEntries(STICKER_PACK_IDS.map((id) => [id, "shop"])) as Record<
    StickerPackId,
    CosmeticUnlock
  >,
};

export function isCosmeticId<K extends CosmeticKind>(
  kind: K,
  id: unknown,
): id is CosmeticIdsByKind[K] {
  return typeof id === "string" && (COSMETIC_IDS[kind] as readonly string[]).includes(id);
}

/** How an item is unlocked, or undefined for an id that is not in the catalog. */
export function cosmeticUnlock(kind: CosmeticKind, id: string): CosmeticUnlock | undefined {
  const table = COSMETIC_UNLOCK_TABLE[kind] as Readonly<Record<string, CosmeticUnlock>>;
  return Object.prototype.hasOwnProperty.call(table, id) ? table[id] : undefined;
}

/** Every player owns free items. Choosing nothing (the default or none) is always allowed too. */
export function isFreeCosmetic(kind: CosmeticKind, id: string): boolean {
  return cosmeticUnlock(kind, id) === "free";
}

/** The items of a kind that must be earned or bought. */
export function lockedCosmeticIds<K extends CosmeticKind>(kind: K): CosmeticIdsByKind[K][] {
  return COSMETIC_IDS[kind].filter((id) => !isFreeCosmetic(kind, id));
}

/**
 * What must be owned to have an item: the item itself, or for a pack sticker its pack. Undefined
 * when nothing needs owning (a free item) or the id is not in the catalog.
 */
export function cosmeticOwnedVia(
  kind: CosmeticKind,
  id: string,
): { kind: CosmeticKind; id: string } | undefined {
  const unlock = cosmeticUnlock(kind, id);
  if (unlock === undefined || unlock === "free") return undefined;
  if (unlock === "pack") {
    const pack = stickerPackOf(id);
    return pack ? { kind: "pack", id: pack } : undefined;
  }
  return { kind, id };
}
