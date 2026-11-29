import { useEffect, useState } from "react";
import { Link } from "react-router";
import { essenceApi, type EssenceTransaction } from "../../../api/essenceApi";
import { rewardsApi } from "../../../api/rewardsApi";
import { useAuthStore } from "../../../auth/authStore";
import { useI18n } from "../../../i18n";
import { Essence } from "../../../cosmetics/Essence";
import { refreshOwnership } from "../../../cosmetics/ownership";

/** Payments the server makes when a match ends. Achievements are claimed in the book instead. */
const MATCH_REASONS = new Set(["MATCH_WIN", "RATING_PEAK", "DAILY"]);
/** The server settles rewards just after the result; look a few times while it does. */
const LOOKS_MS = [800, 3000, 7000];
/** Rows written this long before the result appeared still belong to it (clock skew). */
const SKEW_MS = 30_000;

export interface MatchPayoutState {
  rows: EssenceTransaction[];
  total: number;
  achievementsReady: number;
}

/** What the match that just ended paid this player, read from their essence ledger. */
export function useMatchPayout(active: boolean): MatchPayoutState {
  const userId = useAuthStore((state) =>
    state.status === "authenticated" ? (state.user?.id ?? null) : null,
  );
  const [since] = useState(() => Date.now() - SKEW_MS);
  const [state, setState] = useState<MatchPayoutState>({
    rows: [],
    total: 0,
    achievementsReady: 0,
  });
  useEffect(() => {
    if (!active || !userId) return;
    let alive = true;
    let seen = 0;
    const look = async () => {
      try {
        const [wallet, book] = await Promise.all([
          essenceApi.wallet(20),
          rewardsApi.achievements().catch(() => null),
        ]);
        if (!alive) return;
        const rows = wallet.transactions
          .filter((row) => MATCH_REASONS.has(row.reason) && Date.parse(row.createdAt) >= since)
          .reverse();
        if (rows.length !== seen) void refreshOwnership(userId);
        seen = rows.length;
        setState({
          rows,
          total: rows.reduce((sum, row) => sum + row.amount, 0),
          achievementsReady: book?.items.filter((entry) => entry.state === "done").length ?? 0,
        });
      } catch {
        /* The payout is shown when it can be read; the ledger keeps it either way. */
      }
    };
    const timers = LOOKS_MS.map((delay) => globalThis.setTimeout(() => void look(), delay));
    return () => {
      alive = false;
      timers.forEach((timer) => globalThis.clearTimeout(timer));
    };
  }, [active, userId, since]);
  return state;
}

/** The essence ledger of the match in the result dialog, line by line. */
export function MatchPayout({ payout }: { payout: MatchPayoutState }) {
  const { t } = useI18n();
  if (payout.rows.length === 0 && payout.achievementsReady === 0) return null;
  return (
    <section
      className="match-payout"
      aria-labelledby="match-payout-title"
      data-testid="match-payout"
    >
      <h3 id="match-payout-title" className="match-payout__title">
        {t("payout.title")}
      </h3>
      <dl className="shop-ledger match-payout__ledger">
        {payout.rows.map((row) => (
          <div key={row.id} data-reason={row.reason}>
            <dt>
              {row.reason === "RATING_PEAK" ? (
                <>
                  {t("payout.ratingPeak")}
                  <small>{t("payout.ratingPeakNote")}</small>
                </>
              ) : row.reason === "MATCH_WIN" ? (
                <>
                  {t("payout.win")}
                  <small>{t("payout.winNote")}</small>
                </>
              ) : (
                t("payout.daily")
              )}
            </dt>
            <dd>
              <Essence value={row.amount} sign />
            </dd>
          </div>
        ))}
        {payout.achievementsReady > 0 && (
          <div>
            <dt>{t("payout.achievementsReady", { count: payout.achievementsReady })}</dt>
            <dd>
              <Link to="/achievements">{t("payout.openBook")}</Link>
            </dd>
          </div>
        )}
        {payout.rows.length > 0 && (
          <div className="shop-ledger__sum">
            <dt>{t("payout.total")}</dt>
            <dd>
              <Essence value={payout.total} sign />
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
