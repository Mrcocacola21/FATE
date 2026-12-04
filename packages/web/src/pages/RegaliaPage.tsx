import { useEffect, useState } from "react";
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
import { conjure, streamRunes } from "../features/runes/runeMagic";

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
            onClickCapture={(event) => carryToMirror(event.target, slot)}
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
  // The mirror changes only when the runes of a chosen piece reach it.
  const frame = useLanded(useFrameChoice(), "frame");
  const seal = useLanded(useSealChoice(), "seal");
  const own = useOwnCosmetics();
  const dice = useLanded(own.dice, "dice");
  const backdrop = useLanded(own.backdrop, "backdrop");
  const title = useLanded(own.title, "title");
  const backdropStill = useBackdropStill(backdrop);
  const name = user ? user.displayName || user.username : t("regalia.guest");
  return (
    <aside className="regalia-mirror" aria-label={t("regalia.mirror")}>
      <p className="section-kicker">{t("regalia.mirror")}</p>
      <div className="regalia-card">
        <div
          className="regalia-card__backdrop"
          data-mirror="backdrop"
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
          <span className="min-w-0" data-mirror="title">
            <span className="regalia-card__name">{name}</span>
            {title && <span className="regalia-card__title">{t(titleLabelKey(title))}</span>}
          </span>
        </div>
      </div>
      <p className="section-kicker">{t("regalia.inBattle")}</p>
      <div className="regalia-battle">
        <span className="regalia-tile">
          <span
            className="frame-preview regalia-figure"
            data-framed={frame ?? undefined}
            data-mirror="frame"
          >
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
            <img src={SEAL_ART[seal]} alt="" draggable={false} data-mirror="seal" />
            <span>
              <strong>{t(SEAL_LABEL_KEYS[seal])}</strong>
              {t("regalia.sealCaption")}
            </span>
          </div>
          <div className="regalia-bit">
            <span data-mirror="dice">
              <Die value={6} dice={dice} className="regalia-die" />
            </span>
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

/**
 * A piece chosen in the slot's grid is carried to the mirror: runes leave its card and stream to
 * where it is worn (the figure's frame, the seal, the die, the banner, the title), which then
 * takes it with a whirl. Locked pieces and the one already worn are left alone.
 */
function carryToMirror(target: EventTarget, slot: string) {
  if (!(target instanceof Element)) return;
  const card = target.closest<HTMLElement>("button[aria-pressed]");
  if (!card || card.matches("[aria-pressed='true'], [data-locked], :disabled")) return;
  const to = document.querySelector<HTMLElement>(`.regalia-mirror [data-mirror="${slot}"]`);
  if (!to) return;
  card.dataset.chosen = "";
  window.setTimeout(() => delete card.dataset.chosen, 700);
  const landed = streamRunes(card, to, { tone: "gold", count: 16, duration: 760 });
  landing.set(slot, landed);
  void landed.then(() => {
    if (landing.get(slot) === landed) landing.delete(slot);
    void conjure(to, { tone: "gold", count: 10 });
  });
}

/** The runes of a piece on their way to the mirror, by slot. */
const landing = new Map<string, Promise<void>>();

/**
 * What the mirror shows for a slot: the chosen value, but only once its runes have landed (at
 * once when nothing is flying: another device's change, reduced effects, the first render).
 */
function useLanded<T>(value: T, slot: string): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (Object.is(value, shown)) return;
    const flying = landing.get(slot);
    if (!flying) {
      setShown(value);
      return;
    }
    let live = true;
    void flying.then(() => {
      if (live) setShown(value);
    });
    return () => {
      live = false;
    };
  }, [value, shown, slot]);
  return shown;
}
