import { useEffect, useState } from "react";
import { Link } from "react-router";
import { paymentsApi, type EssenceCatalog } from "../api/paymentsApi";
import { Essence, EssenceGlyph } from "../cosmetics/Essence";
import { useI18n } from "../i18n";

/*
 * The public price list the payment provider's seller review asks for (docs/payments.md). It
 * shows the packs even while buying is off, and needs no account. In English, like the Terms,
 * Refund and Privacy pages it sits beside: reviewers read it in English.
 */

const TITLE = "Pricing";
const UPDATED = "Prices in US dollars. Last updated: December 5, 2026";
const INTRO =
  "FATE is free to play. Everything that affects a match is open to every player from the start. Essence is the game's currency: you earn it by playing (matches, daily tasks, achievements) or buy it in packs, and spend it in the Shop on cosmetic items only: frames, seals, dice, backdrops, titles and sticker packs.";
const LOADING = "Loading prices…";
const FAILED = "The price list could not be loaded right now. Please try again in a minute.";
const SOON = "Essence packs are not on sale yet. These are the prices they will have.";
const BUY = "Buy in the Shop";
const BONUS = (percent: number) => `+${percent}% bonus`;
const ESSENCE = "Essence";
const ONE_TIME = "one-time";
const DETAILS = [
  "One-time purchases. No subscriptions and no recurring charges.",
  "Essence arrives in your account instantly after payment.",
  "Sales tax or VAT may be added at checkout depending on your country, and the checkout can show the price in your local currency.",
  "Essence has no cash value and cannot be transferred, sold or withdrawn. It never gives an advantage in play.",
  "Purchases are processed by Paddle.com, our Merchant of Record.",
];
const POLICIES = "See the Terms of Service and the Refund Policy:";
const TERMS = "Terms of Service";
const REFUNDS = "Refund Policy";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type State =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; catalog: EssenceCatalog };

/** /pricing: every Essence pack with its price, open to everyone. */
export function PricingPage() {
  const { t } = useI18n();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let live = true;
    paymentsApi.catalog().then(
      (catalog) => live && setState({ status: "ready", catalog }),
      () => live && setState({ status: "failed" }),
    );
    return () => {
      live = false;
    };
  }, []);

  return (
    <article className="legal-page pricing-page" lang="en" dir="ltr" data-testid="pricing">
      <p className="section-kicker">{t("legal.pricing")}</p>
      <h1 className="fate-brand text-2xl">{TITLE}</h1>
      <p className="mt-1 text-sm text-muted">{UPDATED}</p>
      <p className="mt-4 text-sm leading-relaxed">{INTRO}</p>

      {state.status === "loading" && (
        <p className="mt-5 text-sm text-muted" role="status">
          {LOADING}
        </p>
      )}
      {state.status === "failed" && (
        <p className="figure-import-error mt-5" role="alert">
          {FAILED}
        </p>
      )}
      {state.status === "ready" && (
        <>
          {!state.catalog.available && <p className="pricing-page__soon">{SOON}</p>}
          <ul className="pricing-page__packs" data-testid="pricing-packs">
            {state.catalog.packs.map((pack) => {
              const percent = Math.round((pack.bonus / (pack.essence - pack.bonus)) * 100);
              return (
                <li key={pack.id} className="pricing-pack" data-testid={`pricing-${pack.id}`}>
                  {percent > 0 && <span className="essence-pack__bonus">{BONUS(percent)}</span>}
                  <span className="essence-pack__drop" aria-hidden="true">
                    <EssenceGlyph />
                  </span>
                  <Essence value={pack.essence} className="essence-pack__amount" />
                  <span className="pricing-pack__unit">{ESSENCE}</span>
                  <span className="pricing-pack__price">
                    {usd.format(pack.amountMinor / 100)}
                    <small>{ONE_TIME}</small>
                  </span>
                </li>
              );
            })}
          </ul>
          {state.catalog.available && (
            <p className="mt-4">
              <Link className="btn btn-primary" to="/shop">
                {BUY}
              </Link>
            </p>
          )}
        </>
      )}

      <ul className="pricing-page__details">
        {DETAILS.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="mt-3 text-sm">
        {POLICIES} <Link to="/terms">{TERMS}</Link>
        {" · "}
        <Link to="/refunds">{REFUNDS}</Link>
      </p>
    </article>
  );
}
