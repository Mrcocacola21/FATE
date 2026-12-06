/**
 * Engraved ability icons: `<heroId>/<abilityId>.webp` (Loki's tricks by option id), shared
 * emblems in `shared/`, core actions in `actions/`, and one frame per ability type in `frames/`.
 * Read from whatever files exist, so a missing picture keeps the SVG rune (GrimoireRune).
 * Outside Vite (unit tests under Node) there is no glob, and every rune stays an SVG.
 */
const FILES: Record<string, string> = import.meta.env
  ? import.meta.glob<string>("./**/*.webp", { eager: true, query: "?url", import: "default" })
  : {};

/** Abilities that share one emblem: every "+N max HP", God, Commander and borrowed trait. */
export const SHARED_ABILITY_ICONS: Readonly<Record<string, string>> = {
  vladPolkovodets: "commander",
  genghisKhanLegendOfTheSteppes: "legendOfTheSteppes",
  lechyNaturalStealth: "naturalStealth",
  lokiNaturalStealth: "naturalStealth",
  sansSpearmanFeature: "spearmanTrait",
  undyneSpearmanMulticlass: "spearmanTrait",
  artemidaGod: "godhood",
  femtoGodHp: "godhood",
  lokiGod: "godhood",
  odinGod: "godhood",
  genghisKhanTough: "vitality1",
  chikatiloTough: "vitality1",
  donKihoteHardy: "vitality1",
  friskTough: "vitality1",
  jackRipperResilient: "vitality1",
  jebeDurable: "vitality1",
  hassanTough: "vitality1",
  kaladinTough: "vitality1",
  riverPersonTough: "vitality1",
  undyneTough: "vitality1",
  elCidLongLived: "vitality2",
  vladLongLived: "vitality2",
  duolingoLongLived: "vitality2",
  gutsLongLived: "vitality2",
  lucheLongLived: "vitality2",
  mettatonLongLiver: "vitality2",
  papyrusLongLived: "vitality2",
  sansLongLiver: "vitality2",
  groznyGiant: "vitality3",
  lechyGiant: "vitality3",
  asgoreGiant: "vitality3",
};

export const ABILITY_FRAME_KINDS = ["passive", "active", "impulse", "phantasm"] as const;
export type AbilityFrameKind = (typeof ABILITY_FRAME_KINDS)[number];

/** The file stem an ability's icon lives under (its own id unless it shares an emblem). */
export function abilityIconStem(abilityId: string): string {
  return SHARED_ABILITY_ICONS[abilityId] ?? abilityId;
}

/** Path keys as the glob reports them, built once: an ability's stem is unique across folders. */
function indexAbilities(files: Record<string, string>): Map<string, string> {
  const byStem = new Map<string, string>();
  for (const [path, url] of Object.entries(files)) {
    const [, folder, stem] = path.match(/^\.\/([^/]+)\/([^/]+)\.webp$/) ?? [];
    if (!folder || !stem || folder === "frames" || folder === "actions") continue;
    byStem.set(stem, url);
  }
  return byStem;
}
const ABILITY_ICONS = indexAbilities(FILES);

export function abilityIconUrl(abilityId: string): string | null {
  return ABILITY_ICONS.get(abilityIconStem(abilityId)) ?? null;
}

export function actionIconUrl(action: string): string | null {
  return FILES[`./actions/${action}.webp`] ?? null;
}

export function abilityFrameUrl(kind: string | undefined): string | null {
  const frame = (ABILITY_FRAME_KINDS as readonly string[]).includes(kind ?? "") ? kind : "active";
  return FILES[`./frames/${frame}.webp`] ?? null;
}
