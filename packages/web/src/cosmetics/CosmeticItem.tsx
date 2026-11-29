import type { CosmeticKind } from "../../../rules/src/cosmetics/unlocks";
import { useI18n } from "../i18n";
import { FRAME_LABEL_KEYS, isFrameId } from "../figures/frames";
import { SEAL_ART, SEAL_LABEL_KEYS, isSealId } from "../seals/seals";
import { getTokenArchSrc } from "../assets/registry";
import { TacticalIcon } from "../ui/TacticalIcon";
import {
  BACKDROP_ART,
  backdropLabelKey,
  diceLabelKey,
  isBackdropId,
  isDiceId,
  isStickerId,
  isStickerPackId,
  isTitleId,
  packLabelKey,
  packPreview,
  stickerLabelKey,
  titleLabelKey,
} from "./catalog";
import { StickerArt } from "./StickerPicker";
import { Die } from "./Die";
import { BackdropMotion, FrameArt } from "./motion";

/** The translation key for any cosmetic's name, or undefined for an id this client does not know. */
export function cosmeticLabelKey(kind: CosmeticKind, id: string): string | undefined {
  switch (kind) {
    case "frame":
      return isFrameId(id) ? FRAME_LABEL_KEYS[id] : undefined;
    case "seal":
      return isSealId(id) ? SEAL_LABEL_KEYS[id] : undefined;
    case "dice":
      return isDiceId(id) ? diceLabelKey(id) : undefined;
    case "backdrop":
      return isBackdropId(id) ? backdropLabelKey(id) : undefined;
    case "title":
      return isTitleId(id) ? titleLabelKey(id) : undefined;
    case "sticker":
      return isStickerId(id) ? stickerLabelKey(id) : undefined;
    case "pack":
      return isStickerPackId(id) ? packLabelKey(id) : undefined;
  }
}

export function useCosmeticName() {
  const { t } = useI18n();
  return (kind: CosmeticKind, id: string) => {
    const key = cosmeticLabelKey(kind, id);
    return key ? t(key) : id;
  };
}

/** Items with a line of lore of their own (the premium pieces), keyed by id. */
const LORE_IDS = new Set([
  "candlelit-archive",
  "moon-beyond-the-clouds",
  "awakened-runes",
  "archivists-grimoire",
  "lily-sanctuary",
  "sun-sanctuary",
  "living-gold",
  "moonlit-arch",
  "crimson-veins",
]);
const camelId = (id: string) => id.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** A cosmetic's line of lore, or undefined for one without. */
export function useCosmeticLore() {
  const { t } = useI18n();
  return (id: string) => (LORE_IDS.has(id) ? t(`cosmeticLore.${camelId(id)}`) : undefined);
}

/** The tab label of a cosmetic kind ("Frame", "Seal", ...). */
export function useCosmeticKindName() {
  const { t } = useI18n();
  return (kind: CosmeticKind) =>
    kind === "frame"
      ? t("figureSet.tabFrame")
      : kind === "seal"
        ? t("figureSet.tabSeal")
        : kind === "sticker"
          ? t("cosmetics.stickerPreview")
          : kind === "pack"
            ? t("cosmetics.stickerPack")
            : t(`cosmetics.tab.${kind}`);
}

/**
 * A cosmetic as a picture: a frame worn by a figure, a seal, a die, a backdrop, a title in
 * gilded italics or a sticker. Decorative; the caption beside it names the item.
 */
export function CosmeticArt({
  kind,
  id,
  heroId = "guts",
}: {
  kind: CosmeticKind;
  id: string;
  /** The figure that wears a frame. */
  heroId?: string;
}) {
  const name = useCosmeticName();
  const art = (() => {
    switch (kind) {
      case "frame":
        return (
          <span className="frame-preview cosmetic-art__frame" data-framed={id}>
            <img
              className="frame-preview__art"
              src={getTokenArchSrc(heroId)}
              alt=""
              draggable={false}
            />
            {isFrameId(id) && <FrameArt frame={id} className="frame-preview__frame" />}
          </span>
        );
      case "seal":
        return isSealId(id) ? <img src={SEAL_ART[id]} alt="" draggable={false} /> : null;
      case "dice":
        return <Die value={6} dice={id} className="cosmetic-art__die" />;
      case "backdrop":
        return isBackdropId(id) ? (
          <>
            <img
              className="cosmetic-art__backdrop"
              src={BACKDROP_ART[id]}
              alt=""
              draggable={false}
            />
            <BackdropMotion backdrop={id} className="cosmetic-art__backdrop" />
          </>
        ) : null;
      case "title":
        return <span className="cosmetic-art__title">{name(kind, id)}</span>;
      case "sticker":
        return isStickerId(id) ? <StickerArt sticker={id} /> : null;
      case "pack":
        // A fan of the pack's stickers: a greeting, two of the hero's own, a laugh.
        return isStickerPackId(id) ? (
          <span className="cosmetic-art__pack">
            {packPreview(id).map((sticker) => (
              <StickerArt key={sticker} sticker={sticker} />
            ))}
          </span>
        ) : null;
    }
  })();
  return (
    <span className="cosmetic-art" data-kind={kind} aria-hidden="true">
      {art ?? <TacticalIcon name="unit" />}
    </span>
  );
}
