import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import {
  paymentsApi,
  type EssenceOrder,
  type EssencePack,
} from "../api/paymentsApi";
import { useI18n } from "../i18n";
import { Dialog } from "../ui/Dialog";
import { Essence, EssenceGlyph } from "./Essence";
import { refreshOwnership } from "./ownership";

type PacksState = { status: "loading" } | { status: "off" } | { status: "ready"; packs: EssencePack[] };

/** The price in the reader's own number format, e.g. "$9.99" or "9,99 $". */
function usePrice() {
  const { language } = useI18n();
  return (pack: Pick<EssencePack, "amountMinor" | "currency">) =>
    new Intl.NumberFormat(language, { style: "currency", currency: pack.currency }).format(
      pack.amountMinor / 100,
    );
}

/**
 * «Поповнити Есенцію»: the packs sold for real money. Choosing one and paying sends the
 * player to the provider's hosted checkout; the essence arrives with the provider's webhook,
 * and the Shop shows it on return (PaymentReturn). While payments are off, the old note.
 */
export function EssencePackPicker({
  onClose,
  open = (url: string) => window.location.assign(url),
}: {
  onClose: () => void;
  /** Where the hosted checkout opens; tests pass their own. */
  open?: (url: string) => void;
}) {
  const { t } = useI18n();
  const price = usePrice();
  const [state, setState] = useState<PacksState>({ status: "loading" });
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    paymentsApi.packs().then(
      (packs) => {
        if (!live) return;
        setState(packs.length ? { status: "ready", packs } : { status: "off" });
        // The middle of the shelf is the usual pick; start there.
        setChosen(packs[Math.min(1, packs.length - 1)]?.id ?? null);
      },
      () => live && setState({ status: "off" }),
    );
    return () => {
      live = false;
    };
  }, []);

  const packs = state.status === "ready" ? state.packs : [];
  const selected = packs.find((pack) => pack.id === chosen) ?? null;
  const bestBonus = Math.max(0, ...packs.map((pack) => pack.bonus / (pack.essence - pack.bonus)));

  const pay = () => {
    if (!selected) return;
    setBusy(true);
    setError(false);
    paymentsApi.checkout(selected.id).then(
      (checkout) => open(checkout.url),
      () => {
        setBusy(false);
        setError(true);
      },
    );
  };

  return (
    <Dialog
      title={t("shop.packsTitle")}
      id="shop-packs-title"
      className="shop-dialog essence-packs-dialog"
      busy={busy}
      onClose={onClose}
    >
      <p className="text-sm text-muted">{t("shop.packsBody")}</p>
      {state.status === "loading" && <p className="mt-3 text-sm text-muted">{t("shop.packsLoading")}</p>}
      {state.status === "off" && <p className="mt-3 text-sm">{t("shop.packsSoon")}</p>}
      {state.status === "ready" && (
        <div
          className="essence-packs"
          role="radiogroup"
          aria-labelledby="shop-packs-title"
          data-testid="essence-packs"
        >
          {packs.map((pack) => {
            const percent = Math.round((pack.bonus / (pack.essence - pack.bonus)) * 100);
            const best = pack.bonus > 0 && pack.bonus / (pack.essence - pack.bonus) === bestBonus;
            return (
              <button
                key={pack.id}
                type="button"
                role="radio"
                aria-checked={pack.id === chosen}
                className="essence-pack"
                data-best={best || undefined}
                data-testid={`essence-pack-${pack.id}`}
                disabled={busy}
                onClick={() => setChosen(pack.id)}
              >
                {percent > 0 && (
                  <span className="essence-pack__bonus">{t("shop.packBonus", { percent })}</span>
                )}
                <span className="essence-pack__drop" aria-hidden="true">
                  <EssenceGlyph />
                </span>
                <Essence value={pack.essence} className="essence-pack__amount" />
                <span className="essence-pack__price">{price(pack)}</span>
              </button>
            );
          })}
        </div>
      )}
      {error && (
        <p className="figure-import-error mt-3" role="alert">
          {t("shop.packsFailed")}
        </p>
      )}
      {state.status === "ready" && <p className="essence-packs__fine">{t("shop.packsFine")}</p>}
      <div className="shop-dialog__actions">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
          {state.status === "ready" ? t("shop.cancel") : t("shop.close")}
        </button>
        {selected && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="essence-pay"
            onClick={pay}
          >
            {busy ? t("shop.packsOpening") : t("shop.packsPay", { price: price(selected) })}
          </button>
        )}
      </div>
    </Dialog>
  );
}

/** How often and how long the return page asks whether the webhook has landed. */
const POLL_MS = 2000;
const POLL_LIMIT_MS = 3 * 60 * 1000;

/**
 * Back from the hosted checkout with `?payment=<orderId>`: waits for the provider's webhook
 * (polling the order), then refreshes the wallet and shows what was credited.
 */
export function PaymentReturn({
  orderId,
  userId,
  onClose,
}: {
  orderId: string;
  userId: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [order, setOrder] = useState<EssenceOrder | null>(null);
  const [lost, setLost] = useState(false);
  const [late, setLate] = useState(false);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const poll = () => {
      paymentsApi.order(orderId).then(
        (next) => {
          if (!live) return;
          setOrder(next);
          if (next.status === "PENDING") {
            if (Date.now() - started > POLL_LIMIT_MS) setLate(true);
            else timer = setTimeout(poll, POLL_MS);
          } else void refreshOwnership(userId);
        },
        (failure: unknown) => {
          if (!live) return;
          if (failure instanceof ApiError && failure.status === 404) setLost(true);
          else timer = setTimeout(poll, POLL_MS * 2);
        },
      );
    };
    poll();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [orderId, userId]);

  const status = lost ? "lost" : (order?.status ?? "PENDING");
  return (
    <Dialog
      title={status === "PAID" ? t("shop.paidTitle") : t("shop.payingTitle")}
      id="shop-payment-title"
      className="shop-dialog essence-packs-dialog"
      onClose={onClose}
    >
      <div className="essence-return" data-status={status} data-testid="payment-return">
        <span className="essence-return__drop" aria-hidden="true">
          <EssenceGlyph />
        </span>
        {status === "PAID" && order ? (
          <>
            <Essence value={order.essence} sign className="essence-return__amount" />
            <p className="text-sm text-muted">{t("shop.paidBody")}</p>
          </>
        ) : (
          <p className="text-sm" role="status">
            {status === "PENDING"
              ? t(late ? "shop.payingLate" : "shop.payingBody")
              : status === "FAILED"
                ? t("shop.paymentFailed")
                : status === "REFUNDED"
                  ? t("shop.paymentRefunded")
                  : t("shop.paymentLost")}
          </p>
        )}
      </div>
      <div className="shop-dialog__actions">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          {t("shop.close")}
        </button>
      </div>
    </Dialog>
  );
}
