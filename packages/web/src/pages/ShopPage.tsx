import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { CosmeticKind } from "../../../rules/src/cosmetics/unlocks";
import { COSMETIC_KINDS } from "../../../rules/src/cosmetics/unlocks";
import { ApiError } from "../api/client";
import { shopApi, type ShopLot, type ShopOffer } from "../api/shopApi";
import { useAuthStore } from "../auth/authStore";
import { useI18n } from "../i18n";
import { Dialog } from "../ui/Dialog";
import { TacticalIcon } from "../ui/TacticalIcon";
import { Essence } from "../cosmetics/Essence";
import {
  CosmeticArt,
  useCosmeticKindName,
  useCosmeticLore,
  useCosmeticName,
} from "../cosmetics/CosmeticItem";
import { refreshOwnership, useCosmeticAccess, useEssenceBalance } from "../cosmetics/ownership";
import { StickerSheet } from "../cosmetics/StickerPicker";
import { STICKER_PACKS } from "../cosmetics/catalog";
import { useCountdown, useNow } from "../ui/useCountdown";
import { FitPages } from "../ui/FitPages";
import { RunePage } from "../features/runes/RunePage";
import { EssencePackPicker, PaymentReturn } from "../cosmetics/EssencePacks";

/** One day of the counter, for the candle under each lot in the vitrine. */
const DAY_MS = 24 * 60 * 60 * 1000;

type LotState = "owned" | "affordable" | "short" | "guest";

/**
 * The Shop («Лавка»): the weekly relic, today's counter with its countdown, and the permanent
 * shelf. Everything costs essence; a purchase is confirmed in a dialog that shows the balance
 * before and after.
 */
export function ShopPage() {
  const { t } = useI18n();
  const signedIn = useAuthStore((state) => state.status === "authenticated");
  const userId = useAuthStore((state) =>
    state.status === "authenticated" ? (state.user?.id ?? null) : null,
  );
  const balance = useEssenceBalance();
  const access = useCosmeticAccess();
  const kindName = useCosmeticKindName();
  const countdown = useCountdown();
  const now = useNow();
  const [offer, setOffer] = useState<ShopOffer | null>(null);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState<CosmeticKind | "all">("all");
  const [hideOwned, setHideOwned] = useState(false);
  const [confirming, setConfirming] = useState<ShopLot | null>(null);
  const [packsOpen, setPacksOpen] = useState(false);
  // Back from the payment provider's checkout: `?payment=<orderId>`.
  const [params, setParams] = useSearchParams();
  const returnedOrder = params.get("payment");

  const load = useCallback(() => {
    setFailed(false);
    shopApi.offer().then(setOffer, () => setFailed(true));
  }, []);
  useEffect(load, [load]);
  // The counter turns at midnight UTC: fetch the new one when the countdown runs out.
  const turned = offer !== null && now >= offer.dayEndsAt;
  useEffect(() => {
    if (turned) load();
  }, [turned, load]);

  const stateOf = (lot: ShopLot): LotState => {
    if (!signedIn) return "guest";
    if (access(lot.kind, lot.itemId).owned) return "owned";
    if (balance !== null && balance < lot.price) return "short";
    return "affordable";
  };

  const kinds = offer
    ? COSMETIC_KINDS.filter((entry) => offer.permanent.some((lot) => lot.kind === entry))
    : [];
  const shelf = (offer?.permanent ?? []).filter(
    (lot) => (kind === "all" || lot.kind === kind) && !(hideOwned && stateOf(lot) === "owned"),
  );

  return (
    <div className="shop-page">
      <header className="shop-head">
        <div className="min-w-0">
          <p className="section-kicker">{t("shop.kicker")}</p>
          <h1 className="fate-brand text-2xl">{t("shop.title")}</h1>
          <p className="mt-1 text-sm text-muted">{t("shop.subtitle")}</p>
        </div>
        {signedIn && (
          <div className="shop-purse" data-testid="shop-balance">
            <span>
              <span className="shop-purse__label">{t("shop.yourEssence")}</span>
              {balance !== null ? <Essence value={balance} className="shop-purse__amount" /> : "…"}
            </span>
            <button
              type="button"
              className="shop-purse__add"
              title={t("shop.addEssence")}
              aria-label={t("shop.addEssence")}
              onClick={() => setPacksOpen(true)}
            >
              <TacticalIcon name="plus" />
            </button>
          </div>
        )}
      </header>

      {failed && (
        <div className="figure-import-error" role="alert">
          {t("shop.loadFailed")}{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={load}>
            {t("shop.retry")}
          </button>
        </div>
      )}
      {!offer && !failed && <p className="text-sm text-muted">{t("shop.loading")}</p>}

      {offer?.relic && (
        <section className="shop-section shop-section--relic" aria-labelledby="shop-relic-title">
          <SectionRule id="shop-relic-title" title={t("shop.relic")}>
            {t("shop.relicTurns")} <b>{countdown(offer.weekEndsAt - now)}</b>
          </SectionRule>
          <RelicLot lot={offer.relic} state={stateOf(offer.relic)} onBuy={setConfirming} />
        </section>
      )}

      {offer && (
        <section
          className="shop-vitrine"
          aria-labelledby="shop-daily-title"
          data-testid="shop-vitrine"
        >
          <header className="shop-vitrine__head">
            <span aria-hidden="true" />
            <div className="shop-vitrine__title">
              <span className="section-kicker">{t("shop.onlyToday")}</span>
              <h2 id="shop-daily-title">{t("shop.vitrine")}</h2>
            </div>
            <span className="shop-vitrine__clock">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3c1.5 2 2 3.2 2 4.2a2 2 0 0 1-4 0C10 6 10.8 4.6 12 3Z M10 10h4v11h-4Z" />
              </svg>
              <span>
                <b data-testid="shop-daily-countdown">{countdown(offer.dayEndsAt - now)}</b>{" "}
                <small>{t("shop.candlesOut")}</small>
              </span>
            </span>
          </header>
          <div className="shop-vitrine__panes">
            {offer.daily.map((lot) => (
              <LotCard
                key={`${lot.kind}:${lot.itemId}`}
                lot={lot}
                state={stateOf(lot)}
                balance={balance}
                primary
                candle={Math.max(0, Math.min(1, (offer.dayEndsAt - now) / DAY_MS))}
                onBuy={setConfirming}
              />
            ))}
          </div>
        </section>
      )}

      {offer && (
        <section className="shop-section shop-section--shelf" aria-labelledby="shop-shelf-title">
          <SectionRule id="shop-shelf-title" title={t("shop.shelf")}>
            {t("shop.shelfNote")}
          </SectionRule>
          <div className="shop-filters" role="group" aria-label={t("shop.filters")}>
            <button
              type="button"
              className="shop-chip"
              aria-pressed={kind === "all"}
              onClick={() => setKind("all")}
            >
              {t("shop.all")}
            </button>
            {kinds.map((entry) => (
              <button
                key={entry}
                type="button"
                className="shop-chip"
                aria-pressed={kind === entry}
                onClick={() => setKind(entry)}
              >
                {kindName(entry)}
              </button>
            ))}
            {signedIn && (
              <button
                type="button"
                className="shop-chip shop-chip--end"
                aria-pressed={hideOwned}
                onClick={() => setHideOwned((value) => !value)}
              >
                {t("shop.hideOwned")}
              </button>
            )}
          </div>
          {/* On a laptop the shelf turns in leaves beside the vitrine instead of running on. */}
          {/* Another filter rewrites the shelf in runes. */}
          <RunePage
            turn={`${kind}:${hideOwned}`}
            gather={false}
            leave={() => false}
            tone="gold"
            className="shop-shelf-runes"
          >
            <FitPages className="shop-shelf-pages" label={t("shop.shelf")}>
              <div className="shop-lots shop-lots--paged">
                {shelf.map((lot) => (
                  <LotCard
                    key={`${lot.kind}:${lot.itemId}`}
                    lot={lot}
                    state={stateOf(lot)}
                    balance={balance}
                    onBuy={setConfirming}
                  />
                ))}
              </div>
            </FitPages>
            {shelf.length === 0 && <p className="text-sm text-muted">{t("shop.shelfEmpty")}</p>}
          </RunePage>
        </section>
      )}

      {confirming && (
        <PurchaseDialog
          lot={confirming}
          balance={balance ?? 0}
          onClose={() => setConfirming(null)}
          onBought={() => {
            if (userId) void refreshOwnership(userId);
          }}
          onUnavailable={load}
        />
      )}
      {packsOpen && (
        <EssencePackPicker
          onClose={() => setPacksOpen(false)}
          onPaid={(orderId) => {
            setPacksOpen(false);
            const next = new URLSearchParams(params);
            next.set("payment", orderId);
            setParams(next, { replace: true });
          }}
        />
      )}
      {returnedOrder && userId && (
        <PaymentReturn
          orderId={returnedOrder}
          userId={userId}
          onClose={() => {
            const next = new URLSearchParams(params);
            next.delete("payment");
            setParams(next, { replace: true });
          }}
        />
      )}
    </div>
  );
}

function SectionRule({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="shop-rule">
      <h2 id={id} className="shop-rule__title">
        {title}
      </h2>
      <span className="shop-rule__line" aria-hidden="true" />
      {children && <span className="shop-rule__aside">{children}</span>}
    </div>
  );
}

function LotFoot({
  lot,
  state,
  balance,
  primary,
  onBuy,
}: {
  lot: ShopLot;
  state: LotState;
  balance: number | null;
  primary?: boolean;
  onBuy: (lot: ShopLot) => void;
}) {
  const { t } = useI18n();
  if (state === "owned")
    return (
      <div className="shop-lot__foot">
        <span className="shop-lot__owned">{t("shop.owned")}</span>
        <Link
          className="btn btn-secondary btn-sm"
          to={lot.kind === "pack" ? "/regalia?slot=sticker" : "/regalia"}
        >
          {t(lot.kind === "pack" ? "shop.look" : "shop.wear")}
        </Link>
      </div>
    );
  const discounted = lot.price < lot.basePrice;
  return (
    <div className="shop-lot__foot">
      <span className="shop-lot__price">
        <Essence value={lot.price} />
        {discounted && (
          <s className="shop-lot__was">
            <bdi dir="ltr">{lot.basePrice}</bdi>
          </s>
        )}
      </span>
      {state === "guest" ? (
        <Link className="btn btn-secondary btn-sm" to="/login">
          {t("shop.signInToBuy")}
        </Link>
      ) : state === "short" ? (
        <span className="shop-lot__short">
          {t("shop.short", { count: lot.price - (balance ?? 0) })}
        </span>
      ) : (
        <button
          type="button"
          className={primary ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}
          data-testid={`shop-buy-${lot.kind}-${lot.itemId}`}
          onClick={() => onBuy(lot)}
        >
          {t("shop.buy")}
        </button>
      )}
    </div>
  );
}

function LotCard(props: {
  lot: ShopLot;
  state: LotState;
  balance: number | null;
  primary?: boolean;
  /** For a lot in the vitrine: how much of its day is left, 1 to 0, burning down as a candle. */
  candle?: number;
  onBuy: (lot: ShopLot) => void;
}) {
  const { t } = useI18n();
  const name = useCosmeticName();
  const kindName = useCosmeticKindName();
  const { lot, state } = props;
  return (
    <article
      className="shop-lot"
      data-state={state}
      data-testid={`shop-lot-${lot.kind}-${lot.itemId}`}
    >
      {lot.price < lot.basePrice && (
        <span className="shop-lot__discount">
          {t("shop.discount", { percent: Math.round((1 - lot.price / lot.basePrice) * 100) })}
        </span>
      )}
      <div className="shop-lot__art">
        <CosmeticArt kind={lot.kind} id={lot.itemId} />
      </div>
      <div className="shop-lot__body">
        <span className="shop-lot__kind">{kindName(lot.kind)}</span>
        <span className="shop-lot__name">{name(lot.kind, lot.itemId)}</span>
      </div>
      {props.candle !== undefined && (
        <span className="shop-lot__candle" aria-hidden="true">
          <i style={{ width: `${Math.round(props.candle * 100)}%` }} />
        </span>
      )}
      <LotFoot {...props} />
    </article>
  );
}

/** The weekly premium lot: a wider strip with gilded corners, the one primary element here. */
function RelicLot({
  lot,
  state,
  onBuy,
}: {
  lot: ShopLot;
  state: LotState;
  onBuy: (lot: ShopLot) => void;
}) {
  const { t } = useI18n();
  const name = useCosmeticName();
  const kindName = useCosmeticKindName();
  const lore = useCosmeticLore();
  const balance = useEssenceBalance();
  return (
    <article className="shop-relic" data-state={state}>
      <div className="shop-relic__stage">
        <CosmeticArt kind={lot.kind} id={lot.itemId} />
      </div>
      <div className="min-w-0">
        <span className="shop-relic__tag">{t("shop.relicTag", { kind: kindName(lot.kind) })}</span>
        <h3 className="shop-relic__name">{name(lot.kind, lot.itemId)}</h3>
        <p className="text-sm text-muted">{lore(lot.itemId) ?? t("shop.relicNote")}</p>
      </div>
      <div className="shop-relic__buy">
        <LotFoot lot={lot} state={state} balance={balance} primary onBuy={onBuy} />
      </div>
    </article>
  );
}

/** The sticker pack a lot sells, if it sells one. */
const packOf = (lot: ShopLot) =>
  lot.kind === "pack" ? STICKER_PACKS.find((pack) => pack.id === lot.itemId) : undefined;

function PurchaseDialog({
  lot,
  balance,
  onClose,
  onBought,
  onUnavailable,
}: {
  lot: ShopLot;
  balance: number;
  onClose: () => void;
  onBought: () => void;
  onUnavailable: () => void;
}) {
  const { t } = useI18n();
  const name = useCosmeticName();
  const kindName = useCosmeticKindName();
  const lore = useCosmeticLore();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buy = () => {
    setBusy(true);
    setError(null);
    shopApi.purchase(lot.kind, lot.itemId).then(
      (purchase) => {
        setBusy(false);
        setDone(purchase.balance);
        onBought();
      },
      (failure: unknown) => {
        setBusy(false);
        const code = failure instanceof ApiError ? failure.code : "";
        if (code === "SHOP_ITEM_UNAVAILABLE") onUnavailable();
        if (code === "COSMETIC_ALREADY_OWNED") onBought();
        setError(
          code === "INSUFFICIENT_ESSENCE"
            ? t("shop.errorShort")
            : code === "SHOP_ITEM_UNAVAILABLE"
              ? t("shop.errorUnavailable")
              : code === "COSMETIC_ALREADY_OWNED"
                ? t("shop.errorOwned")
                : t("shop.errorFailed"),
        );
      },
    );
  };

  return (
    <Dialog
      title={
        done === null ? t("shop.confirmTitle", { kind: kindName(lot.kind) }) : t("shop.boughtTitle")
      }
      id="shop-confirm-title"
      className="shop-dialog"
      busy={busy}
      onClose={onClose}
    >
      <div className="shop-dialog__item">
        <div className="shop-dialog__art">
          <CosmeticArt kind={lot.kind} id={lot.itemId} />
        </div>
        <div className="min-w-0">
          <p className="shop-dialog__name">{name(lot.kind, lot.itemId)}</p>
          {lore(lot.itemId) && <p className="shop-dialog__lore">{lore(lot.itemId)}</p>}
          {packOf(lot) && (
            <p className="shop-dialog__lore">
              {t("shop.packContents", { count: packOf(lot)!.stickers.length })}
            </p>
          )}
          <p className="text-sm text-muted">
            {done === null ? t("shop.keepsForever") : t("shop.boughtBody")}
          </p>
        </div>
      </div>
      {packOf(lot) && <StickerSheet stickers={packOf(lot)!.stickers} testId="shop-pack-sheet" />}
      {done === null ? (
        <dl className="shop-ledger">
          <div>
            <dt>{t("shop.now")}</dt>
            <dd>
              <Essence value={balance} />
            </dd>
          </div>
          <div>
            <dt>{t("shop.price")}</dt>
            <dd>
              <Essence value={-lot.price} sign />
            </dd>
          </div>
          <div className="shop-ledger__sum">
            <dt>{t("shop.after")}</dt>
            <dd>
              <Essence value={Math.max(0, balance - lot.price)} />
            </dd>
          </div>
        </dl>
      ) : (
        <dl className="shop-ledger">
          <div className="shop-ledger__sum">
            <dt>{t("shop.after")}</dt>
            <dd>
              <Essence value={done} />
            </dd>
          </div>
        </dl>
      )}
      {error && (
        <p className="figure-import-error mt-3" role="alert">
          {error}
        </p>
      )}
      <div className="shop-dialog__actions">
        {done === null ? (
          <>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
              {t("shop.cancel")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              data-testid="shop-confirm"
              onClick={buy}
            >
              {t("shop.buyFor", { price: lot.price })}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t("shop.close")}
            </button>
            <Link
              className="btn btn-primary"
              to={lot.kind === "pack" ? "/regalia?slot=sticker" : "/regalia"}
              onClick={onClose}
            >
              {t("shop.wearInRegalia")}
            </Link>
          </>
        )}
      </div>
    </Dialog>
  );
}
