import type { GameModeId } from "rules";
import { ActiveMatchNotice } from "../matches/ActiveMatchNotice";
import { CompetitiveModeSelector } from "../modes/CompetitiveModeSelector";
import { useEffect, useState } from "react";
import { useAuthStore } from "../auth/authStore";
import { useI18n } from "../i18n";
import { MatchmakingPanel } from "../matchmaking/MatchmakingPanel";
import { useQueue } from "../matchmaking/store";
import { RunePage } from "../features/runes/RunePage";
import { competitiveApi, type CompetitiveRating } from "../play/api";
import { RankEmblem, rankNameKey } from "../ranks/RankEmblem";
import { RankProgress } from "../ranks/RankProgressPanel";
import { formatCompetitiveRating } from "../ranks/rankProgress";
import { SegmentTabs } from "../ui/SegmentTabs";
import { GAME_MODE_IDS, getGameModeName } from "../modes/modeLabels";
import { BotChallenge } from "../play/botMatch";
import { DailyTasksPanel } from "../play/DailyTasksPanel";
import {
  BOT_DIFFICULTIES,
  BotSigil,
  CasualSigil,
  DifficultySeal,
  RatedSigil,
  type BotDifficulty,
} from "../play/PlaySigils";

export type PlayPath = "rated" | "casual" | "bot";

/** The format the shrine is set to: its name and what it means, rewritten when it changes. */
function FormatLine({ mode }: { mode: GameModeId }) {
  const { t } = useI18n();
  return (
    <div className="play-format" data-rune-part="format">
      <p className="play-format__name">{getGameModeName(mode, t)}</p>
      {/* Every format's description shares one cell, only this one shown: the line keeps the
          height of the longest, so a shorter or longer one does not move what stands below. */}
      <p className="play-format__text">
        {GAME_MODE_IDS.map((id) =>
          id === mode ? (
            <span key={id}>{t(`modes.${id}.description`)}</span>
          ) : (
            <span key={id} className="play-format__sizer" aria-hidden="true">
              {t(`modes.${id}.description`)}
            </span>
          ),
        )}
      </p>
    </div>
  );
}

function CasualIdentity({ mode }: { mode: GameModeId }) {
  const { t } = useI18n();
  return (
    <section className="competitive-identity play-casual" aria-label={t("play.casualTitle")}>
      <span className="play-medallion" aria-hidden="true" data-rune-part="emblem" data-rune-focus>
        <CasualSigil />
      </span>
      <p className="competitive-rank-name font-display" data-rune-part="title">
        {t("play.casualTitle")}
      </p>
      <p className="play-lore" data-rune-part="lore">
        {t("play.casualLore")}
      </p>
      <FormatLine mode={mode} />
      <p className="play-note" data-rune-part="note">
        {t("play.casualNote")}
      </p>
    </section>
  );
}

function BotIdentity({
  level,
  mode,
  onChange,
}: {
  level: BotDifficulty;
  mode: GameModeId;
  onChange: (level: BotDifficulty) => void;
}) {
  const { t } = useI18n();
  return (
    <section className="competitive-identity play-bot" aria-label={t("play.bot")}>
      <span className="play-bot__hero" data-rune-part="emblem" data-rune-focus>
        <DifficultySeal level={level} />
      </span>
      <p
        className="competitive-rank-name font-display"
        data-testid="bot-level-name"
        data-rune-part="title"
      >
        {t(`play.levels.${level}`)}
      </p>
      <p className="play-lore" data-rune-part="lore">
        {t(`play.levels.${level}Lore`)}
      </p>
      <FormatLine mode={mode} />
      <div className="play-bot__levels" role="radiogroup" aria-label={t("play.difficulty")}>
        {BOT_DIFFICULTIES.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === level}
            className="play-bot__level"
            data-testid={`bot-level-${value}`}
            onClick={() => onChange(value)}
          >
            <DifficultySeal level={value} />
            <span>{t(`play.levels.${value}`)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function CompetitiveIdentity({
  rating,
  minRatedGames,
  name,
  mode,
}: {
  rating: CompetitiveRating;
  minRatedGames: number;
  name: string;
  /** The format this rating belongs to, named beside it. */
  mode?: GameModeId;
}) {
  const { t } = useI18n();
  const qualified = rating.ratedGames >= minRatedGames;
  const remaining = Math.max(0, minRatedGames - rating.ratedGames);
  return (
    <section className="competitive-identity" aria-label={t("competitive.identity")}>
      <span className="competitive-emblem" data-rune-part="emblem" data-rune-focus>
        <RankEmblem rank={rating.rankTier} calibrating={!qualified} size="hero" decorative />
      </span>
      <p
        className="competitive-rank-name font-display"
        data-testid="competitive-rank-name"
        data-rune-part="rank"
      >
        {t(rankNameKey(rating.rankTier, !qualified))}
      </p>
      <p className="competitive-rating" data-testid="competitive-rating" data-rune-part="rating">
        {formatCompetitiveRating(rating.rating)}
      </p>
      <p className="section-kicker" data-rune-part="format">
        {t("matchmaking.rating")}
        {mode && <> · {getGameModeName(mode, t)}</>}
      </p>
      <div className="competitive-secondary" data-rune-part="secondary">
        <p className="competitive-player">{name}</p>
        <p className="competitive-uncertainty" title={t("leaderboard.uncertaintyHelp")}>
          {t("competitive.uncertainty", { value: Math.round(rating.ratingDeviation) })}
        </p>
      </div>
      {qualified && (
        <div data-rune-part="progress">
          <RankProgress rank={rating.rankTier} value={rating.rankProgress} />
        </div>
      )}
      <div className="qualification-block" data-rune-part="qualification">
        <div className="qualification-label">
          <span>{t(qualified ? "leaderboard.qualified" : "leaderboard.provisional")}</span>
          <span>{t("competitive.games", { count: rating.ratedGames })}</span>
        </div>
        {!qualified && (
          <>
            <progress
              className="qualification-progress"
              value={rating.ratedGames}
              max={minRatedGames}
              aria-label={t("competitive.qualification")}
            />
            <p className="text-sm text-muted">
              {rating.ratedGames} / {minRatedGames} ·{" "}
              {t("leaderboard.untilRanked", { count: remaining })}
            </p>
          </>
        )}
        {qualified && <p className="mt-3 text-sm text-muted">{t("competitive.qualified")}</p>}
      </div>
    </section>
  );
}

export function PlayPage() {
  const { t } = useI18n();
  const user = useAuthStore((s) => s.user);
  const queueState = useQueue((s) => s.status);
  const queueBusy = useQueue((s) => s.busy);
  const queueStatus = queueState.status;
  const [selectedMode, setMode] = useState<GameModeId>("standard");
  const [chosenPath, setPath] = useState<PlayPath>("rated");
  const [botLevel, setBotLevel] = useState<BotDifficulty>("sorcerer");
  const mode = queueState.status === "NOT_QUEUED" ? selectedMode : queueState.gameMode;
  const searching =
    queueStatus === "QUEUED" ||
    queueStatus === "MATCH_PROPOSED" ||
    queueStatus === "MATCHING" ||
    queueStatus === "MATCH_FOUND";
  // A search in progress shows its own queue, whichever tab was open.
  const path: PlayPath =
    queueState.status === "NOT_QUEUED"
      ? chosenPath
      : queueState.matchType === "CASUAL"
        ? "casual"
        : "rated";
  const [data, setData] = useState<{
    owner: string;
    ratings: Record<GameModeId, CompetitiveRating>;
    min: number;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!user) return;
    let active = true;
    setFailed(false);
    const load = () =>
      Promise.all([competitiveApi.ratings(user.id), competitiveApi.config()]).then(
        ([ratings, min]) => {
          if (active) {
            setData({ owner: user.id, ratings, min });
            setFailed(false);
          }
        },
        () => {
          if (active) setFailed(true);
        },
      );
    void load();
    const refresh = () => {
      void load();
    };
    if (typeof window !== "undefined") window.addEventListener("focus", refresh);
    return () => {
      active = false;
      if (typeof window !== "undefined") window.removeEventListener("focus", refresh);
    };
  }, [user, attempt]);
  const current = data?.owner === user?.id ? data : null;
  // Searching turns the page in runes.
  return (
    <RunePage
      turn={searching}
      gather={false}
      // Entering a match, the sealed offer takes the window apart, not this page.
      leave={() => false}
      tone="gold"
      className="play-page competitive-page mx-auto max-w-5xl"
      data-testid="play-page"
    >
      <ActiveMatchNotice />
      <header className="play-header mb-5">
        <p className="section-kicker">
          {t(
            path === "rated"
              ? "competitive.kicker"
              : path === "casual"
                ? "play.casualKicker"
                : "play.botKicker",
          )}
        </p>
        <h1 className="font-display mt-1 text-3xl font-semibold sm:text-4xl">{t("shell.play")}</h1>
        <p className="mt-2 text-sm text-muted">
          {t(
            path === "rated"
              ? "competitive.description"
              : path === "casual"
                ? "play.casualDescription"
                : "play.botDescription",
          )}
        </p>
      </header>
      {!searching && (
        <SegmentTabs
          className="play-paths"
          value={path}
          onChange={setPath}
          ariaLabel={t("play.paths")}
          idPrefix="play-path"
          controls="play-path-panel"
          stretch
          items={[
            {
              value: "rated",
              label: t("play.rated"),
              caption: t("play.ratedCaption"),
              icon: <RatedSigil />,
            },
            {
              value: "casual",
              label: t("play.casual"),
              caption: t("play.casualCaption"),
              icon: <CasualSigil />,
            },
            {
              value: "bot",
              label: t("play.bot"),
              caption: t("play.botCaption"),
              icon: <BotSigil />,
            },
          ]}
        />
      )}
      {/* Choosing another way to play rewrites the altar in runes; another format, its shrine. */}
      <RunePage
        turn={path}
        gather={false}
        leave={() => false}
        tone="gold"
        className="competitive-hub mt-5"
        data-searching={searching}
        data-path={path}
        id="play-path-panel"
        role={searching ? undefined : "tabpanel"}
        aria-labelledby={searching ? undefined : `play-path-${path}`}
      >
        {!searching && (
          <RunePage
            // Another format, or another bot to face, turns the shrine.
            turn={path === "bot" ? `${mode}:${botLevel}` : mode}
            gather={false}
            leave={() => false}
            tone="gold"
            // Only what the change touches is rewritten; the rest of the shrine answers it.
            className="competitive-shrine"
            id="competitive-mode-panel"
            role="tabpanel"
            aria-labelledby={`competitive-mode-${mode}`}
          >
            {path === "casual" ? (
              <CasualIdentity mode={mode} />
            ) : path === "bot" ? (
              <BotIdentity level={botLevel} mode={mode} onChange={setBotLevel} />
            ) : current ? (
              <CompetitiveIdentity
                rating={current.ratings[mode]}
                minRatedGames={current.min}
                mode={mode}
                name={user?.displayName || user?.username || t("competitive.you")}
              />
            ) : (
              <section className="competitive-identity">
                <span className="competitive-emblem" data-rune-part="emblem" data-rune-focus>
                  <RankEmblem size="hero" />
                </span>
                <p className="mt-5 text-sm text-muted" role="status">
                  {t(
                    !user
                      ? "competitive.signInIdentity"
                      : failed
                        ? "competitive.unavailable"
                        : "competitive.loading",
                  )}
                </p>
                {failed && (
                  <button
                    className="btn btn-ghost mt-3"
                    onClick={() => setAttempt((value) => value + 1)}
                  >
                    {t("common.refresh")}
                  </button>
                )}
              </section>
            )}
          </RunePage>
        )}
        <div className="competitive-controls">
          <CompetitiveModeSelector
            value={mode}
            onChange={setMode}
            disabled={searching || queueBusy}
            controls={searching ? undefined : "competitive-mode-panel"}
            stretch
          />
          {path === "bot" ? (
            <BotChallenge difficulty={botLevel} gameMode={mode} />
          ) : (
            <MatchmakingPanel
              selectedMode={mode}
              matchType={path === "casual" ? "CASUAL" : "RATED"}
            />
          )}
          {/* The day's tasks stand beside the rank, under the search: the altar fits one screen. */}
          {!searching && <DailyTasksPanel />}
        </div>
      </RunePage>
    </RunePage>
  );
}
