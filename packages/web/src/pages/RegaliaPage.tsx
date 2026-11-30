import { useState } from "react";
import { useLocation } from "react-router";
import { useAuthStore } from "../auth/authStore";
import { useI18n } from "../i18n";
import { SegmentTabs } from "../ui/SegmentTabs";
import { HERO_CATALOG } from "../figures/catalog";
import { BASE_CLASSES } from "../figures/types";
import { loadFigureSetState } from "../figures/storage";
import { FramePicker } from "../figures/FramePicker";
import { FRAME_LABEL_KEYS, useFrameChoice } from "../figures/frames";
import { SealPicker } from "../seals/SealPicker";
import { SEAL_ART, SEAL_LABEL_KEYS, useSealChoice } from "../seals/seals";
import { CosmeticPicker, useSyncedCosmetics } from "../cosmetics/CosmeticPicker";
import { StickerCollection } from "../cosmetics/StickerCollection";
import {
  DEFAULT_DICE,
  backdropLabelKey,
  diceLabelKey,
  titleLabelKey,
  useOwnCosmetics,
} from "../cosmetics/catalog";
import { Die } from "../cosmetics/Die";
import { getTokenArchSrc } from "../assets/registry";
import { Avatar } from "../profile/Avatar";
import { BackdropMotion, FrameArt, useBackdropStill } from "../cosmetics/motion";
import { FitPages } from "../ui/FitPages";
import { RunePage } from "../features/runes/RunePage";

const SLOTS = ["frame", "seal", "dice", "backdrop", "title", "sticker"] as const;
type Slot = (typeof SLOTS)[number];
const isSlot = (value: string | null): value is Slot =>
  value !== null && (SLOTS as readonly string[]).includes(value);

/** The first figure of the player's squad that has arch art, to wear the frame in the preview. */
function previewHeroId(): string {
  const selection = loadFigureSetState(HERO_CATALOG).selection;
  return (
    BASE_CLASSES.map((slot) => selection[slot]).find(
      (heroId) => getTokenArchSrc(heroId) !== getTokenArchSrc("_missing"),
    ) ?? "guts"
  );
}

/**
 * Regalia: everything a player wears, apart from the squad. A mirror on one side shows how
 * others see them; the slots and their pickers sit on the other.
 */
export function RegaliaPage() {
  const { t } = useI18n();
  // `?slot=sticker` opens a slot directly, e.g. from a pack just bought in the Shop.
  const { search } = useLocation();
  const [slot, setSlot] = useState<Slot>(() => {
    const asked = new URLSearchParams(search).get("slot");
    return isSlot(asked) ? asked : "frame";
  });
  const [heroId] = useState(previewHeroId);
  return (
    <div className="regalia-page">
      <header className="figure-header">
        <div>
          <h1 className="fate-brand text-2xl">{t("regalia.title")}</h1>
          <p className="mt-1 text-sm text-muted">{t("regalia.subtitle")}</p>
        </div>
      </header>
      <div className="regalia-layout">
        <RegaliaMirror heroId={heroId} />
        <div className="regalia-slots min-w-0">
          <SegmentTabs
            className="figure-sections"
            value={slot}
            items={SLOTS.map((id) => ({
              value: id,
              label:
                id === "frame"
                  ? t("figureSet.tabFrame")
                  : id === "seal"
                    ? t("figureSet.tabSeal")
                    : t(`cosmetics.tab.${id}`),
              testId: `regalia-slot-${id}`,
            }))}
            onChange={setSlot}
            ariaLabel={t("regalia.slots")}
            idPrefix="regalia-slot"
            controls="regalia-panel"
          />
          {/* Another slot rewrites its pieces in runes. */}
          <RunePage
            turn={slot}
            gather={false}
            leave={() => false}
            tone="gold"
            id="regalia-panel"
            className="regalia-panel"
            role="tabpanel"
            aria-labelledby={`regalia-slot-${slot}`}
          >
            {/* The slot's pieces turn in leaves when they are more than one screen holds. */}
            <FitPages key={slot} className="regalia-pages" label={t("regalia.slots")}>
              {slot === "frame" ? (
                <FramePicker previewHeroId={heroId} />
              ) : slot === "seal" ? (
                <SealPicker />
              ) : slot === "sticker" ? (
                <StickerCollection />
              ) : (
                <CosmeticPicker kind={slot} />
              )}
            </FitPages>
          </RunePage>
        </div>
      </div>
    </div>
  );
}

/** How the others see the player: their card, and a figure, seal and dice as they come to battle. */
function RegaliaMirror({ heroId }: { heroId: string }) {
  const { t } = useI18n();
  useSyncedCosmetics();
  const user = useAuthStore((state) => (state.status === "authenticated" ? state.user : null));
  const frame = useFrameChoice();
  const seal = useSealChoice();
  const { dice, backdrop, title } = useOwnCosmetics();
  const backdropStill = useBackdropStill(backdrop);
  const name = user ? user.displayName || user.username : t("regalia.guest");
  return (
    <aside className="regalia-mirror" aria-label={t("regalia.mirror")}>
      <p className="section-kicker">{t("regalia.mirror")}</p>
      <div className="regalia-card">
        <div
          className="regalia-card__backdrop"
          style={backdropStill ? { backgroundImage: backdropStill } : undefined}
          role="img"
          aria-label={backdrop ? t(backdropLabelKey(backdrop)) : t("cosmetics.none")}
        >
          <BackdropMotion backdrop={backdrop} />
        </div>
        <div className="regalia-card__row">
          <span className="regalia-card__arch">
            <Avatar
              username={user?.username ?? "?"}
              displayName={user?.displayName}
              avatarUrl={user?.avatarUrl ?? null}
              arch
            />
          </span>
          <span className="min-w-0">
            <span className="regalia-card__name">{name}</span>
            {title && <span className="regalia-card__title">{t(titleLabelKey(title))}</span>}
          </span>
        </div>
      </div>
      <p className="section-kicker">{t("regalia.inBattle")}</p>
      <div className="regalia-battle">
        <span className="regalia-tile">
          <span className="frame-preview regalia-figure" data-framed={frame ?? undefined}>
            <img
              className="frame-preview__art"
              src={getTokenArchSrc(heroId)}
              alt=""
              draggable={false}
            />
            {frame && <FrameArt frame={frame} className="frame-preview__frame" />}
          </span>
        </span>
        <div className="regalia-bits">
          <div className="regalia-bit">
            <img src={SEAL_ART[seal]} alt="" draggable={false} />
            <span>
              <strong>{t(SEAL_LABEL_KEYS[seal])}</strong>
              {t("regalia.sealCaption")}
            </span>
          </div>
          <div className="regalia-bit">
            <Die value={6} dice={dice} className="regalia-die" />
            <span>
              <strong>{t(diceLabelKey(dice ?? DEFAULT_DICE))}</strong>
              {t("regalia.diceCaption")}
            </span>
          </div>
          <div className="regalia-bit regalia-bit--frame">
            <span>
              <strong>{frame ? t(FRAME_LABEL_KEYS[frame]) : t("figureSet.frameNone")}</strong>
              {t("regalia.frameCaption")}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
