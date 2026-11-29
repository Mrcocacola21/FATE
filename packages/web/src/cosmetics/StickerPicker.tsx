import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { useI18n } from "../i18n";
import { getTokenSrc } from "../assets/registry";
import { SHOP_ITEMS } from "../../../rules/src/cosmetics/shop";
import {
  FREE_STICKER_IDS,
  STICKER_PACKS,
  isStickerId,
  packLabelKey,
  stickerArt,
  stickerLabelKey,
  stickerPackOf,
  type StickerId,
  type StickerPackId,
} from "./catalog";
import { useCosmeticAccess } from "./ownership";
import { Essence } from "./Essence";

/**
 * A sticker's picture. A pack sticker whose art is not drawn yet shows its hero's token instead,
 * so a pack can ship before its art does.
 */
export function StickerArt({ sticker, className }: { sticker: StickerId; className?: string }) {
  const art = stickerArt(sticker);
  if (art) return <img className={className} src={art} alt="" draggable={false} />;
  const pack = stickerPackOf(sticker);
  return (
    <span className={`sticker-fallback ${className ?? ""}`} data-pack={pack} aria-hidden="true">
      <img src={getTokenSrc(pack ?? "_missing")} alt="" draggable={false} />
    </span>
  );
}

/** A sticker's name, as its alt text: a pack sticker is prefixed with its hero. */
export function useStickerName() {
  const { t } = useI18n();
  return (sticker: StickerId) => {
    const pack = stickerPackOf(sticker);
    const name = t(stickerLabelKey(sticker));
    return pack ? t("cosmetics.packStickerName", { pack: t(packLabelKey(pack)), name }) : name;
  };
}

/** A sticker as it shows in a chat: the chibi itself, pressed in like a seal. */
export function StickerImage({ sticker, size = 112 }: { sticker: string; size?: number }) {
  const name = useStickerName();
  if (!isStickerId(sticker)) return null;
  const art = stickerArt(sticker);
  if (art)
    return (
      <img
        className="chat-sticker"
        src={art}
        alt={name(sticker)}
        title={name(sticker)}
        width={size}
        height={size}
        draggable={false}
        data-testid="chat-sticker"
      />
    );
  return (
    <span
      className="chat-sticker chat-sticker--fallback"
      role="img"
      aria-label={name(sticker)}
      title={name(sticker)}
      style={{ ["--sticker-size" as string]: `${size}px` }}
      data-testid="chat-sticker"
    >
      <StickerArt sticker={sticker} />
      <span className="chat-sticker__caption" aria-hidden="true">
        {name(sticker)}
      </span>
    </span>
  );
}

type Tab = "free" | StickerPackId;
const packPrice = (pack: StickerPackId) =>
  SHOP_ITEMS.find((entry) => entry.kind === "pack" && entry.id === pack)?.price ?? null;

/**
 * The open sticker case: a tab for the free set and one per hero pack. An owned pack's stickers
 * are sent at a tap; an unowned one shows its stickers dimmed and the way to the Shop.
 */
export function StickerCase({
  tab,
  onTab,
  onPick,
}: {
  tab: Tab;
  onTab: (tab: Tab) => void;
  onPick: (sticker: StickerId) => void;
}) {
  const { t } = useI18n();
  const access = useCosmeticAccess();
  const name = useStickerName();
  const owned = (pack: StickerPackId) => access("pack", pack).owned;
  const stickers: readonly StickerId[] =
    tab === "free" ? FREE_STICKER_IDS : (STICKER_PACKS.find((pack) => pack.id === tab)?.stickers ?? []);
  const locked = tab !== "free" && !owned(tab);
  const price = tab === "free" ? null : packPrice(tab);
  return (
    <>
      <div className="sticker-case__tabs" role="tablist" aria-label={t("cosmetics.stickerPacks")}>
        <button
          type="button"
          role="tab"
          className="sticker-case__tab"
          aria-selected={tab === "free"}
          title={t("cosmetics.stickerFreeSet")}
          aria-label={t("cosmetics.stickerFreeSet")}
          data-testid="sticker-tab-free"
          onClick={() => onTab("free")}
        >
          <StickerArt sticker="greetings" />
        </button>
        {STICKER_PACKS.map((pack) => (
          <button
            key={pack.id}
            type="button"
            role="tab"
            className="sticker-case__tab"
            aria-selected={tab === pack.id}
            data-locked={owned(pack.id) ? undefined : "pack"}
            title={t(packLabelKey(pack.id))}
            aria-label={t(packLabelKey(pack.id))}
            data-testid={`sticker-tab-${pack.id}`}
            onClick={() => onTab(pack.id)}
          >
            <img src={getTokenSrc(pack.heroId)} alt="" draggable={false} />
          </button>
        ))}
      </div>
      <div className="sticker-case__grid" role="tabpanel" data-locked={locked ? "pack" : undefined}>
        {stickers.map((sticker) =>
          locked ? (
            <span
              key={sticker}
              className="sticker-picker__item"
              title={name(sticker)}
              data-testid={`sticker-${sticker}`}
              data-locked="pack"
            >
              <StickerArt sticker={sticker} />
            </span>
          ) : (
            <button
              key={sticker}
              type="button"
              className="sticker-picker__item"
              title={name(sticker)}
              aria-label={name(sticker)}
              data-testid={`sticker-${sticker}`}
              onClick={() => onPick(sticker)}
            >
              <StickerArt sticker={sticker} />
            </button>
          ),
        )}
      </div>
      {locked && (
        <div className="sticker-case__locked" data-testid="sticker-pack-locked">
          <span>
            {t("cosmetics.stickerPackLocked", {
              pack: t(packLabelKey(tab)),
              count: stickers.length,
            })}
          </span>
          <Link className="btn btn-secondary btn-sm" to="/shop">
            {t("cosmetics.stickerPackToShop")}
            {price !== null && <Essence value={price} />}
          </Link>
        </div>
      )}
    </>
  );
}

/**
 * The seal button beside a chat's input: it opens the sticker case, and a chosen sticker is sent
 * at once, as a message of its own.
 */
export function StickerPicker({
  onPick,
  disabled = false,
}: {
  onPick: (sticker: StickerId) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("free");
  const [place, setPlace] = useState<{ right: number; bottom: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // The case opens above the button, on the page itself, so no panel around the chat clips it.
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const button = root.current?.getBoundingClientRect();
    if (!button) return;
    setPlace({
      right: Math.max(8, window.innerWidth - button.right),
      bottom: window.innerHeight - button.top + 8,
    });
  }, [open]);
  const listId = useId();
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !root.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="sticker-picker" ref={root}>
      <button
        type="button"
        className="sticker-picker__toggle"
        aria-label={t("cosmetics.stickers")}
        title={t("cosmetics.stickers")}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        data-testid="sticker-toggle"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3l2.2 5.6L20 9.3l-4.4 3.9 1.3 5.8L12 16l-4.9 3 1.3-5.8L4 9.3l5.8-.7Z" />
        </svg>
      </button>
      {open ? (
        <div
          className="sticker-picker__pack"
          id={listId}
          role="dialog"
          aria-label={t("cosmetics.stickers")}
          style={place ? { right: place.right, bottom: place.bottom } : { visibility: "hidden" }}
        >
          <StickerCase
            tab={tab}
            onTab={setTab}
            onPick={(sticker) => {
              setOpen(false);
              onPick(sticker);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

/** Every sticker of a set, laid out to look at (the Shop's dialog, the Regalia sticker page). */
export function StickerSheet({
  stickers,
  locked = false,
  testId,
}: {
  stickers: readonly StickerId[];
  locked?: boolean;
  testId?: string;
}) {
  const name = useStickerName();
  return (
    <div className="sticker-sheet" data-locked={locked ? "pack" : undefined} data-testid={testId}>
      {stickers.map((sticker) => (
        <span key={sticker} title={name(sticker)} data-sticker={sticker}>
          <StickerArt sticker={sticker} />
        </span>
      ))}
    </div>
  );
}
