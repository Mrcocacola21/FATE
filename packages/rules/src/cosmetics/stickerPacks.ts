/**
 * Chat stickers. Eight are free and owned by everyone; the rest come in hero packs sold in the
 * Shop. Every pack draws the same base emotions in its hero's own manner (so a "thanks" from Odin
 * looks nothing like one from Loki) and adds stickers only that hero has, taken from their lore
 * and abilities. A pack sticker's id is `<pack>/<emotion>`; the pack id is the hero's id.
 *
 * Only mythological, historical and public-domain heroes get packs: these are sold.
 */

/** The original free set: plain ids, owned by everyone. */
export const FREE_STICKER_IDS = [
  "greetings",
  "well-played",
  "wow",
  "oops",
  "thinking",
  "threat",
  "laugh",
  "salute",
] as const;
export type FreeStickerId = (typeof FREE_STICKER_IDS)[number];

/** The emotions every pack has, each drawn in its hero's character. */
export const BASE_STICKER_EMOTIONS = [
  "greetings",
  "thanks",
  "well-played",
  "good-game",
  "oops",
  "laugh",
  "thinking",
  "wow",
  "threat",
  "sad",
  "salute",
  "waiting",
] as const;
export type BaseStickerEmotion = (typeof BASE_STICKER_EMOTIONS)[number];

/** The packs, in Shop order, with the stickers only that hero has. */
export const STICKER_PACK_SPECIALS = {
  odin: [
    "gungnir",
    "huginn",
    "muninn",
    "sleipnir",
    "one-eyed-wink",
    "runes",
    "mead-horn",
    "valhalla",
    "ragnarok",
  ],
  loki: [
    "illusory-double",
    "shapeshift",
    "sneak",
    "mischief",
    "crocodile-tears",
    "salmon",
    "wildfire",
    "mistletoe",
    "loaded-dice",
  ],
  vladTepes: [
    "stake",
    "intimidate",
    "stake-forest",
    "commander",
    "dragon-order",
    "goblet",
    "bat",
    "coffin-nap",
    "sunlight",
  ],
  genghisKhan: [
    "mongol-charge",
    "khans-decree",
    "parthian-shot",
    "tough",
    "steppe-legend",
    "yurt",
    "kumis",
    "golden-eagle",
    "map-of-the-world",
  ],
  lechy: [
    "lantern",
    "signpost",
    "storm",
    "giant",
    "stump-disguise",
    "mushroom",
    "owl",
    "backward-lapti",
    "echo",
  ],
  donKihote: [
    "windmill",
    "sorrowful-countenance",
    "madness",
    "barber-basin",
    "rocinante",
    "dulcinea",
    "romances",
    "bandaged",
    "knighting",
  ],
  artemida: [
    "bullseye",
    "moonlight",
    "silver-crescent",
    "leap",
    "hidden",
    "hind",
    "hound",
    "empty-quiver",
    "stargazing",
  ],
} as const;

type Specials = typeof STICKER_PACK_SPECIALS;
export type StickerPackId = keyof Specials;
export const STICKER_PACK_IDS = Object.keys(STICKER_PACK_SPECIALS) as StickerPackId[];
export function isStickerPackId(value: unknown): value is StickerPackId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(STICKER_PACK_SPECIALS, value);
}

export type StickerEmotion<P extends StickerPackId = StickerPackId> =
  | BaseStickerEmotion
  | Specials[P][number];
export type PackStickerId = { [P in StickerPackId]: `${P}/${StickerEmotion<P>}` }[StickerPackId];
export type StickerId = FreeStickerId | PackStickerId;

export interface StickerPack<P extends StickerPackId = StickerPackId> {
  id: P;
  /** The hero the pack draws (rules hero id). */
  heroId: P;
  /** Base emotions first, then the hero's own. */
  stickers: readonly PackStickerId[];
}

const packStickers = <P extends StickerPackId>(pack: P): PackStickerId[] =>
  [...BASE_STICKER_EMOTIONS, ...STICKER_PACK_SPECIALS[pack]].map(
    (emotion) => `${pack}/${emotion}` as PackStickerId,
  );

export const STICKER_PACKS: readonly StickerPack[] = STICKER_PACK_IDS.map((id) => ({
  id,
  heroId: id,
  stickers: packStickers(id),
}));

export function stickerPack(id: StickerPackId): StickerPack {
  return STICKER_PACKS.find((pack) => pack.id === id)!;
}

/** Every sticker: the free set, then each pack's. A tuple, so schemas can enumerate it. */
export const STICKER_IDS = [
  ...FREE_STICKER_IDS,
  ...STICKER_PACKS.flatMap((pack) => pack.stickers),
] as unknown as readonly [StickerId, ...StickerId[]];

const STICKER_SET: ReadonlySet<string> = new Set(STICKER_IDS);
export function isStickerId(value: unknown): value is StickerId {
  return typeof value === "string" && STICKER_SET.has(value);
}
export function isFreeStickerId(value: unknown): value is FreeStickerId {
  return typeof value === "string" && (FREE_STICKER_IDS as readonly string[]).includes(value);
}

/** The pack a sticker comes in, or undefined for a free (or unknown) sticker. */
export function stickerPackOf(sticker: string): StickerPackId | undefined {
  if (!isStickerId(sticker) || isFreeStickerId(sticker)) return undefined;
  const pack = sticker.slice(0, sticker.indexOf("/"));
  return isStickerPackId(pack) ? pack : undefined;
}

/** The emotion part of a sticker id: the id itself for a free sticker. */
export function stickerEmotion(sticker: StickerId): string {
  const slash = sticker.indexOf("/");
  return slash < 0 ? sticker : sticker.slice(slash + 1);
}

/** The longest a sticker id may be: direct messages store it in a VARCHAR(32). */
export const STICKER_ID_MAX_LENGTH = 32;

/** Problems with the catalog: packs too small, emotions missing, ids clashing or too long. */
export function stickerCatalogProblems(packs: readonly StickerPack[] = STICKER_PACKS): string[] {
  const problems: string[] = [];
  const seen = new Set<string>(FREE_STICKER_IDS);
  for (const pack of packs) {
    if (pack.stickers.length < 20) problems.push(`${pack.id} has only ${pack.stickers.length} stickers`);
    for (const emotion of BASE_STICKER_EMOTIONS)
      if (!pack.stickers.includes(`${pack.id}/${emotion}` as PackStickerId))
        problems.push(`${pack.id} has no ${emotion}`);
    for (const sticker of pack.stickers) {
      if (seen.has(sticker)) problems.push(`${sticker} is listed twice`);
      seen.add(sticker);
      if (!sticker.startsWith(`${pack.id}/`)) problems.push(`${sticker} is outside its pack`);
      if (sticker.length > STICKER_ID_MAX_LENGTH) problems.push(`${sticker} is too long`);
      if (!/^[a-zA-Z]+\/[a-z]+(?:-[a-z]+)*$/.test(sticker)) problems.push(`${sticker} is not a clean id`);
    }
  }
  return problems;
}
