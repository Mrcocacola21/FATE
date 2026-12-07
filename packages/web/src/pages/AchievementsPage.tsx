import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import {
  ACHIEVEMENT_CATEGORIES,
  rewardsApi,
  type Achievement,
  type AchievementBook,
  type AchievementCategory,
} from "../api/rewardsApi";
import { useAuthStore } from "../auth/authStore";
import { useI18n } from "../i18n";
import { Essence } from "../cosmetics/Essence";
import { CosmeticArt, useCosmeticKindName, useCosmeticName } from "../cosmetics/CosmeticItem";
import { refreshOwnership } from "../cosmetics/ownership";
import { flyEssence } from "../cosmetics/essenceFlight";
import { RankEmblem } from "../ranks/RankEmblem";
import { RunePage } from "../features/runes/RunePage";
import { FitPages } from "../ui/FitPages";

/** The rank entries and the tier each one names. */
const RANK_TIERS: Record<string, string> = {
  "rank-full": "FULL",
  "rank-eclipse": "ECLIPSE",
  "rank-black-moon": "BLACK_MOON",
  "rank-nova": "NOVA",
  "rank-destiny": "DESTINY",
};

const CATEGORY_GLYPH: Record<AchievementCategory, string> = {
  victories: "⚔",
  bots: "✶",
  heroes: "◇",
  ranks: "☾",
  secrets: "✶",
};

/**
 * The book of deeds: achievements by category, what is ready to claim on top, the rank ladder,
 * then what is in progress, claimed and not yet begun.
 */
export function AchievementsPage() {
  const { t } = useI18n();
  const userId = useAuthStore((state) =>
    state.status === "authenticated" ? (state.user?.id ?? null) : null,
  );
  const [book, setBook] = useState<AchievementBook | null>(null);
  const [failed, setFailed] = useState(false);
  const [category, setCategory] = useState<AchievementCategory | "all">("all");
  const [claiming, setClaiming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    rewardsApi.achievements().then(setBook, () => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const claim = async (entries: Achievement[], button?: Element) => {
    setClaiming(true);
    setNotice(null);
    let total = 0;
    try {
      for (const entry of entries) total += (await rewardsApi.claim(entry.id)).essence;
      // The essence flies from the button into the balance, which counts up as it lands.
      void flyEssence(button, total);
      setNotice(t("achievements.claimedNotice", { count: total }));
    } catch {
      setNotice(t("achievements.claimFailed"));
    } finally {
      setClaiming(false);
      load();
      if (userId) void refreshOwnership(userId);
    }
  };

  const items = book?.items ?? [];
  const shown = items.filter((entry) => category === "all" || entry.category === category);
  const ready = shown.filter((entry) => entry.state === "done");
  const ranks =
    category === "all" || category === "ranks"
      ? items.filter((entry) => entry.id in RANK_TIERS)
      : [];
  const rest = shown.filter((entry) => !(entry.id in RANK_TIERS) && entry.state !== "done");
  const groups = [
    {
      key: "progress",
      title: t("achievements.inProgress"),
      entries: rest.filter((e) => e.state === "progress"),
    },
    {
      key: "claimed",
      title: t("achievements.claimed"),
      entries: rest.filter((e) => e.state === "claimed"),
    },
    {
      key: "locked",
      title: t("achievements.locked"),
      entries: rest.filter((e) => e.state === "locked"),
    },
  ].filter((group) => group.entries.length > 0);
  const total = items.length;
  const finished = items.filter((entry) => entry.state === "claimed").length;
  const readyTotal = ready.reduce((sum, entry) => sum + entry.reward.essence, 0);

  return (
    <section className="achievements-page" aria-labelledby="achievements-title">
      <header className="shop-head">
        <div className="min-w-0">
          <p className="section-kicker">{t("achievements.kicker")}</p>
          <h1 id="achievements-title" className="fate-brand text-2xl">
            {t("achievements.title")}
          </h1>
          <p className="mt-1 text-sm text-muted">{t("achievements.subtitle")}</p>
        </div>
        <Link className="btn btn-ghost btn-sm" to="/profile">
          {t("achievements.backToProfile")}
        </Link>
      </header>
      {failed && (
        <div className="figure-import-error" role="alert">
          {t("achievements.loadFailed")}{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={load}>
            {t("shop.retry")}
          </button>
        </div>
      )}
      {!book && !failed && <p className="text-sm text-muted">{t("achievements.loading")}</p>}
      {book && (
        <div className="achievements-layout">
          <nav className="achievements-cats" aria-label={t("achievements.categories")}>
            <CategoryButton
              label={t("achievements.all")}
              count={`${finished} / ${total}`}
              current={category === "all"}
              alert={items.some((entry) => entry.state === "done")}
              onClick={() => setCategory("all")}
            />
            {ACHIEVEMENT_CATEGORIES.map((entry) => {
              const inCategory = items.filter((item) => item.category === entry);
              return (
                <CategoryButton
                  key={entry}
                  label={t(`achievements.category.${entry}`)}
                  count={`${inCategory.filter((item) => item.state === "claimed").length} / ${inCategory.length}`}
                  current={category === entry}
                  alert={inCategory.some((item) => item.state === "done")}
                  onClick={() => setCategory(entry)}
                />
              );
            })}
            <div className="achievements-tally">
              <span>{t("achievements.earned")}</span>
              <Essence value={book.earned} className="achievements-tally__amount" />
              <span>
                {t("achievements.bookFilled", {
                  percent: total ? Math.round((finished / total) * 100) : 0,
                })}
              </span>
              <span className="achievement-bar" aria-hidden="true">
                <i style={{ width: `${total ? (finished / total) * 100 : 0}%` }} />
              </span>
            </div>
          </nav>
          {/* Another category rewrites its entries in runes; the entries turn like leaves,
              as many rows to a leaf as the screen holds. */}
          <RunePage
            turn={category}
            gather={false}
            leave={() => false}
            tone="gold"
            className="achievements-turn"
          >
            <FitPages key={category} className="achievements-pages" label={t("achievements.title")}>
              {notice && (
                <p className="achievements-notice" role="status">
                  {notice}
                </p>
              )}
              {ready.length > 0 && (
                <>
                  <Rule title={t("achievements.ready")} aside={String(ready.length)} />
                  {ready.map((entry) => (
                    <AchievementRow key={entry.id} entry={entry} />
                  ))}
                  <div className="achievements-claim">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={claiming}
                      data-testid="achievements-claim-all"
                      onClick={(event) => void claim(ready, event.currentTarget)}
                    >
                      {t("achievements.claimAll")} · <Essence value={readyTotal} />
                    </button>
                  </div>
                </>
              )}
              {ranks.length > 0 && (
                <>
                  <Rule
                    title={t("achievements.category.ranks")}
                    aside={t("achievements.ranksNote")}
                  />
                  <ol className="achievements-ladder">
                    {ranks.map((entry) => (
                      <RankRung key={entry.id} entry={entry} />
                    ))}
                  </ol>
                </>
              )}
              {groups.map((group) => (
                <div key={group.key}>
                  <Rule title={group.title} />
                  {group.entries.map((entry) => (
                    <AchievementRow key={entry.id} entry={entry} />
                  ))}
                </div>
              ))}
            </FitPages>
          </RunePage>
        </div>
      )}
    </section>
  );
}

function CategoryButton({
  label,
  count,
  current,
  alert,
  onClick,
}: {
  label: string;
  count: string;
  current: boolean;
  alert: boolean;
  onClick: () => void;
}) {
  const { t } = useI18n();
  return (
    <button type="button" className="achievements-cat" aria-current={current} onClick={onClick}>
      <span>
        {label}
        {alert && (
          <i
            className="achievements-cat__dot"
            title={t("achievements.readyHint")}
            aria-hidden="true"
          />
        )}
      </span>
      <b>{count}</b>
    </button>
  );
}

function Rule({ title, aside }: { title: string; aside?: string }) {
  return (
    <div className="shop-rule achievements-rule">
      <h2 className="shop-rule__title">{title}</h2>
      <span className="shop-rule__line" aria-hidden="true" />
      {aside && <span className="shop-rule__aside">{aside}</span>}
    </div>
  );
}

function Reward({ entry }: { entry: Achievement }) {
  const name = useCosmeticName();
  const kindName = useCosmeticKindName();
  const item = entry.reward.item;
  return (
    <span className="achievement-reward">
      {item && (
        <span
          className="achievement-reward__thumb"
          title={`${kindName(item.kind)}: ${name(item.kind, item.id)}`}
        >
          <CosmeticArt kind={item.kind} id={item.id} />
        </span>
      )}
      <Essence value={entry.reward.essence} />
    </span>
  );
}

/** A secret not yet found: no name, no condition, no reward, only a question mark. */
function HiddenRow({ entry }: { entry: Achievement }) {
  const { t } = useI18n();
  return (
    <article
      className="achievement-row"
      data-state="locked"
      data-secret=""
      data-testid={`achievement-${entry.id}`}
    >
      <span className="achievement-medal" aria-hidden="true">
        ?
      </span>
      <span className="min-w-0">
        <span className="achievement-row__name">{t("achievements.secretName")}</span>
        <span className="achievement-row__text">{t("achievements.secretText")}</span>
      </span>
      <span className="achievement-row__progress">{t("achievements.secretHidden")}</span>
      <span className="achievement-reward">
        <span className="essence-amount">?</span>
      </span>
    </article>
  );
}

function AchievementRow({ entry }: { entry: Achievement }) {
  return entry.secret && entry.id.startsWith("secret-") ? (
    <HiddenRow entry={entry} />
  ) : (
    <FoundRow entry={entry} />
  );
}

function FoundRow({ entry }: { entry: Achievement }) {
  const { t, language } = useI18n();
  const name = useCosmeticName();
  const kindName = useCosmeticKindName();
  const percent = Math.round((entry.progress / entry.target) * 100);
  const format = (value: number) => new Intl.NumberFormat(language).format(value);
  return (
    <article
      className="achievement-row"
      data-state={entry.state}
      data-testid={`achievement-${entry.id}`}
    >
      <span className="achievement-medal" aria-hidden="true">
        {entry.id in RANK_TIERS ? (
          <RankEmblem rank={RANK_TIERS[entry.id]} size="small" decorative />
        ) : entry.reward.item && !entry.secret ? (
          <CosmeticArt kind={entry.reward.item.kind} id={entry.reward.item.id} />
        ) : (
          CATEGORY_GLYPH[entry.category]
        )}
      </span>
      <span className="min-w-0">
        <span className="achievement-row__name">{t(`achievements.entry.${entry.id}.name`)}</span>
        <span className="achievement-row__text">
          {t(`achievements.entry.${entry.id}.text`, { count: entry.target })}
          {entry.reward.item && (
            <>
              {" "}
              {t("achievements.itemReward", {
                kind: kindName(entry.reward.item.kind).toLocaleLowerCase(language),
                name: name(entry.reward.item.kind, entry.reward.item.id),
              })}
            </>
          )}
        </span>
      </span>
      <span className="achievement-row__progress">
        {entry.state === "claimed" ? (
          <span className="achievement-row__claimed">
            {t("achievements.claimedOn", {
              date: entry.claimedAt ? new Date(entry.claimedAt).toLocaleDateString(language) : "",
            })}
          </span>
        ) : (
          <>
            <span className="achievement-row__count">
              <span>{entry.state === "done" ? t("achievements.complete") : `${percent}%`}</span>
              <bdi dir="ltr">
                {format(entry.progress)} / {format(entry.target)}
              </bdi>
            </span>
            <span className="achievement-bar" aria-hidden="true">
              <i style={{ width: `${percent}%` }} />
            </span>
          </>
        )}
      </span>
      <Reward entry={entry} />
    </article>
  );
}

function RankRung({ entry }: { entry: Achievement }) {
  const { t } = useI18n();
  const name = useCosmeticName();
  return (
    <li className="achievements-rung" data-state={entry.state}>
      <RankEmblem rank={RANK_TIERS[entry.id]} size="medium" decorative />
      <span className="achievements-rung__name">
        {t(`achievements.entry.${entry.id}.name`)}
        {entry.state === "claimed" && (
          <span className="achievements-rung__check" aria-label={t("achievements.claimed")}>
            {" "}
            ✓
          </span>
        )}
      </span>
      <span className="achievements-rung__reward">
        <Essence value={entry.reward.essence} />
        {entry.reward.item && <span>+ {name(entry.reward.item.kind, entry.reward.item.id)}</span>}
        {entry.state === "done" && (
          <span className="achievements-rung__ready">{t("achievements.toClaim")}</span>
        )}
      </span>
    </li>
  );
}

/** On the player's own profile: how full the book is, what waits to be claimed, and the way in. */
export function AchievementsSummary() {
  const { t } = useI18n();
  const [book, setBook] = useState<AchievementBook | null>(null);
  useEffect(() => {
    let alive = true;
    rewardsApi.achievements().then(
      (next) => {
        if (alive) setBook(next);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  if (!book) return null;
  const claimed = book.items.filter((entry) => entry.state === "claimed").length;
  const ready = book.items.filter((entry) => entry.state === "done").length;
  return (
    <Link className="achievements-summary" to="/achievements" data-testid="achievements-summary">
      <span className="achievements-summary__title">{t("achievements.title")}</span>
      <span className="achievements-summary__count">
        <bdi dir="ltr">
          {claimed} / {book.items.length}
        </bdi>
      </span>
      <span className="achievement-bar" aria-hidden="true">
        <i style={{ width: `${book.items.length ? (claimed / book.items.length) * 100 : 0}%` }} />
      </span>
      {ready > 0 && (
        <span className="achievements-summary__ready">
          {t("achievements.readyCount", { count: ready })}
        </span>
      )}
      <span className="achievements-summary__open">{t("achievements.open")} →</span>
    </Link>
  );
}
