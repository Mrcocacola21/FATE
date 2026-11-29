import { Link } from "react-router";
import { useI18n } from "../i18n";
import { SHOP_ITEMS } from "../../../rules/src/cosmetics/shop";
import { BASE_STICKER_EMOTIONS } from "../../../rules/src/cosmetics/stickerPacks";
import { FREE_STICKER_IDS, STICKER_PACKS, packLabelKey } from "./catalog";

/** An unowned pack is shown by a few of the stickers only its hero has. */
const LOCKED_PREVIEW = 6;
import { useCosmeticAccess } from "./ownership";
import { StickerSheet } from "./StickerPicker";
import { Essence } from "./Essence";
import { getTokenSrc } from "../assets/registry";

/**
 * The Regalia sticker page: nothing to wear, only what the player can send. The free set, then
 * every hero pack: owned ones in full, the rest as a dimmed glimpse with the way to the Shop.
 */
export function StickerCollection() {
  const { t } = useI18n();
  const access = useCosmeticAccess();
  const packs = [...STICKER_PACKS].sort(
    (a, b) => Number(access("pack", b.id).owned) - Number(access("pack", a.id).owned),
  );
  return (
    <div className="sticker-collection">
      <p className="text-sm text-muted">{t("cosmetics.subtitle.sticker")}</p>
      <section className="sticker-collection__set" aria-labelledby="sticker-set-free">
        <h3 id="sticker-set-free" className="sticker-collection__title">
          {t("cosmetics.stickerFreeSet")}
          <span className="sticker-collection__count">{FREE_STICKER_IDS.length}</span>
        </h3>
        <StickerSheet stickers={FREE_STICKER_IDS} testId="sticker-set-free" />
      </section>
      {packs.map((pack) => {
        const owned = access("pack", pack.id).owned;
        const price = SHOP_ITEMS.find((entry) => entry.kind === "pack" && entry.id === pack.id)?.price;
        return (
          <section
            key={pack.id}
            className="sticker-collection__set"
            aria-labelledby={`sticker-set-${pack.id}`}
            data-locked={owned ? undefined : "pack"}
          >
            <h3 id={`sticker-set-${pack.id}`} className="sticker-collection__title">
              <img src={getTokenSrc(pack.heroId)} alt="" draggable={false} />
              {t(packLabelKey(pack.id))}
              <span className="sticker-collection__count">{pack.stickers.length}</span>
              {!owned && (
                <Link className="btn btn-secondary btn-sm sticker-collection__shop" to="/shop">
                  {t("cosmetics.stickerPackToShop")}
                  {price !== undefined && <Essence value={price} />}
                </Link>
              )}
            </h3>
            <StickerSheet
              stickers={
                owned
                  ? pack.stickers
                  : pack.stickers.slice(
                      BASE_STICKER_EMOTIONS.length,
                      BASE_STICKER_EMOTIONS.length + LOCKED_PREVIEW,
                    )
              }
              locked={!owned}
              testId={`sticker-set-${pack.id}`}
            />
          </section>
        );
      })}
    </div>
  );
}
