import { useCallback, useEffect, useState } from "react";
import { rewardsApi, type DailyTasks, type DailyTier } from "../api/rewardsApi";
import { ApiError } from "../api/client";
import { useAuthStore } from "../auth/authStore";
import { useI18n } from "../i18n";
import { Essence } from "../cosmetics/Essence";
import { refreshOwnership } from "../cosmetics/ownership";
import { useCountdown, useNow } from "../ui/useCountdown";

const TIER_RUNE: Record<DailyTier, string> = { easy: "◆", medium: "✦", hard: "ϟ" };

/**
 * Today's three tasks on the Play page, where the player chooses what to play. A finished task
 * pays as its match ends; one unfinished task a day may be swapped for another of its tier.
 */
export function DailyTasksPanel() {
  const { t, language } = useI18n();
  const userId = useAuthStore((state) =>
    state.status === "authenticated" ? (state.user?.id ?? null) : null,
  );
  const [daily, setDaily] = useState<DailyTasks | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const countdown = useCountdown();
  const now = useNow();

  const load = useCallback(() => {
    setFailed(false);
    rewardsApi.daily().then(
      (next) => {
        setDaily((previous) => {
          // A task that turned done while away has just paid: the sidebar balance follows.
          if (
            userId &&
            previous &&
            next.tasks.some((task, index) => task.done && !previous.tasks[index]?.done)
          )
            void refreshOwnership(userId);
          return next;
        });
      },
      () => setFailed(true),
    );
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    load();
    const refresh = () => load();
    globalThis.addEventListener?.("focus", refresh);
    return () => globalThis.removeEventListener?.("focus", refresh);
  }, [userId, load]);
  const turned = daily !== null && now >= daily.endsAt;
  useEffect(() => {
    if (turned) load();
  }, [turned, load]);

  if (!userId) return null;

  const reroll = (tier: DailyTier) => {
    setBusy(true);
    setError(null);
    rewardsApi.reroll(tier).then(
      (next) => {
        setBusy(false);
        setDaily(next);
      },
      (failure: unknown) => {
        setBusy(false);
        setError(
          failure instanceof ApiError && failure.code === "DAILY_REROLL_USED"
            ? t("daily.rerollUsed")
            : t("daily.rerollFailed"),
        );
        load();
      },
    );
  };

  const paid =
    daily?.tasks.filter((task) => task.done).reduce((sum, task) => sum + task.reward, 0) ?? 0;
  const total = daily?.tasks.reduce((sum, task) => sum + task.reward, 0) ?? 0;
  const format = (value: number) => new Intl.NumberFormat(language).format(value);

  // Under the arch, below the search: a ruled line and three small cards, each a rune in a ring.
  return (
    <section className="daily-oaths" aria-labelledby="daily-title" data-testid="daily-tasks">
      <header className="daily-oaths__head">
        <h2 id="daily-title" className="daily-oaths__title">
          {t("daily.title")}
        </h2>
        {daily && (
          <span className="daily-oaths__meta">
            <span>
              <Essence value={paid} /> / {format(total)}
            </span>
            <span>
              {t("daily.resetsIn")} <b>{countdown(daily.endsAt - now)}</b>
            </span>
          </span>
        )}
      </header>
      {failed && (
        <p className="text-sm text-muted" role="alert">
          {t("daily.loadFailed")}{" "}
          <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
            {t("shop.retry")}
          </button>
        </p>
      )}
      {!daily && !failed && <p className="text-sm text-muted">{t("daily.loading")}</p>}
      {daily && (
        <ol className="daily-oaths__row">
          {daily.tasks.map((task) => {
            const share = Math.min(1, task.progress / task.target);
            const text = t(`daily.task.${task.id}`, { count: task.target });
            return (
              <li
                key={task.tier}
                className="daily-oath"
                data-state={task.done ? "done" : "progress"}
                data-testid={`daily-task-${task.tier}`}
              >
                <span className="daily-oath__ring" aria-hidden="true">
                  <svg viewBox="0 0 52 52">
                    <circle className="daily-oath__track" cx="26" cy="26" r="23" />
                    {share > 0 && (
                      <circle
                        className="daily-oath__fill"
                        cx="26"
                        cy="26"
                        r="23"
                        pathLength={100}
                        strokeDasharray={`${share * 100} 100`}
                      />
                    )}
                  </svg>
                  <span className="daily-oath__rune">{task.done ? "✓" : TIER_RUNE[task.tier]}</span>
                </span>
                <span className="min-w-0">
                  <span className="daily-oath__text">{text}</span>
                  <span className="daily-oath__sub">
                    <bdi dir="ltr">
                      {format(task.progress)} / {format(task.target)}
                    </bdi>
                    <Essence value={task.reward} sign={task.done} />
                  </span>
                </span>
                {!task.done && !daily.rerollUsed && (
                  <button
                    type="button"
                    className="daily-oath__swap"
                    disabled={busy}
                    title={`${t("daily.reroll")} · ${t("daily.rerollLeft")}`}
                    aria-label={`${t("daily.reroll")}: ${text}`}
                    onClick={() => reroll(task.tier)}
                  >
                    ↻
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {error && (
        <p className="figure-import-error mt-2" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
