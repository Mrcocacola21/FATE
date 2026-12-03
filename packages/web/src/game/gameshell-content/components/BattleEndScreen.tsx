import type { GameShellViewModel } from "../hooks/useGameShellViewModel";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDialogFocus } from "../../../ui/useDialogFocus";
import { type GameOverResult, type PlayerId, type PlayerView, type UnitState } from "rules";
import { useI18n } from "../../../i18n";
import { getUnitFigureDisplayName } from "../../../i18n/displayMetadata";
import { Essence } from "../../../cosmetics/Essence";
import { MatchPayout, useMatchPayout } from "./MatchPayout";

export type BattleEndPerspective = "winner" | "loser" | "spectator";
export type BattleEndOverlayEvent = "resultArrived" | "viewBoard" | "results";

export function getBattleEndOverlayState(current: boolean, event: BattleEndOverlayEvent): boolean {
  if (event === "viewBoard") return false;
  if (event === "results" || event === "resultArrived") return true;
  return current;
}

export function getBattleEndPerspective(
  result: GameOverResult,
  viewer: PlayerId | null,
): BattleEndPerspective {
  if (viewer === result.winnerPlayerId) return "winner";
  if (viewer === result.loserPlayerId) return "loser";
  return "spectator";
}

export function isBattleUnit(unit: UnitState): boolean {
  // Mirrors rules/isRealRosterUnit without pulling a runtime rules constant into Vite.
  return unit.heroId !== "falseTrailToken" && !unit.id.startsWith("debug-marker-");
}

function ResultUnitList({
  title,
  units,
  showHp,
}: {
  title: string;
  units: UnitState[];
  showHp?: boolean;
}) {
  const { language, t } = useI18n();
  return (
    <section className="battle-result__list rounded-xl border border-white/10 bg-black/20 p-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200/70">
        {title}
      </h3>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {units.length ? (
          units.map((unit) => (
            <span
              key={unit.id}
              className="battle-result__chip rounded-full border border-stone-600/70 bg-stone-950/65 px-2.5 py-1 text-xs text-stone-200"
            >
              {getUnitFigureDisplayName(unit, { language, t })}
              {showHp ? ` · ${Math.max(0, unit.hp)} HP` : ""}
            </span>
          ))
        ) : (
          <span className="text-sm text-stone-400">{t("game.battleEnd.none")}</span>
        )}
      </div>
    </section>
  );
}

export function BattleEndScreen({ vm }: { vm: GameShellViewModel }) {
  const { t } = useI18n();
  const view = vm.view as PlayerView | null;
  const result = view?.gameOver ?? null;
  const hasResult = !!result;
  const resultRevision = result?.endedAtRevision ?? null;
  const [open, setOpen] = useState(view?.phase === "ended" && !!result);
  const dialogRef = useRef<HTMLElement>(null);
  useDialogFocus(open && hasResult, dialogRef, () => setOpen(false));

  useEffect(() => {
    if (view?.phase === "ended" && hasResult) {
      setOpen((current) => getBattleEndOverlayState(current, "resultArrived"));
    }
  }, [view?.phase, hasResult, resultRevision]);

  const summary = useMemo(() => {
    if (!view || !result) return null;
    const units = Object.values(view.units).filter(isBattleUnit);
    return {
      survivors: units.filter((unit) => unit.owner === result.winnerPlayerId && unit.isAlive),
      defeated: units.filter((unit) => unit.owner === result.loserPlayerId && !unit.isAlive),
    };
  }, [view, result]);

  const viewer = (vm.seat ??
    (vm.role === "P1" || vm.role === "P2" ? vm.role : null)) as PlayerId | null;
  // Only a player of the match is paid; hooks run before the early return below.
  const payout = useMatchPayout(view?.phase === "ended" && hasResult && viewer !== null);

  if (!view || view.phase !== "ended" || !result || !summary) return null;

  const perspective = getBattleEndPerspective(result, viewer);
  const names: Partial<Record<PlayerId, string | null>> = vm.roomMeta?.playerNames ?? {};
  const winnerName = names[result.winnerPlayerId] || t(`roles.${result.winnerPlayerId}`);
  const loserName = names[result.loserPlayerId] || t(`roles.${result.loserPlayerId}`);
  const title = t(`game.battleEnd.${perspective}.title`);
  const subtitle =
    perspective === "winner"
      ? t("game.battleEnd.winner.subtitle")
      : perspective === "loser"
        ? t("game.battleEnd.loser.subtitle")
        : t("game.battleEnd.spectator.subtitle", { player: winnerName });
  const reason =
    result.reason === "allEnemyUnitsDefeated"
      ? t(perspective === "loser" ? "game.battleEnd.reasonAllied" : "game.battleEnd.reasonEnemy")
      : t(
          result.reason === "disconnect" && perspective !== "winner"
            ? "game.battleEnd.reasons.disconnectOwn"
            : `game.battleEnd.reasons.${result.reason}`,
        );

  return (
    <>
      {open ? (
        <div
          className="modal-backdrop fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-5"
          data-testid="battle-end-overlay"
          role="presentation"
        >
          <section
            ref={dialogRef}
            aria-labelledby="battle-end-title"
            aria-modal="true"
            className="battle-result modal-card relative flex max-h-dvh w-full flex-col overflow-hidden border border-amber-400/25 sm:max-h-[90dvh] sm:max-w-[640px] sm:rounded-2xl"
            data-perspective={perspective}
            role="dialog"
          >
            <div className="battle-result__rule h-1 shrink-0 bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
            {/* The summary scrolls on a short screen; the two ways out stay pinned below it. */}
            <div className="battle-result__body min-h-0 flex-1 overflow-y-auto px-4 pt-6 sm:px-8 sm:pt-8 [@media(max-height:820px)]:pt-4">
              <header className="text-center">
                <p className="battle-result__kicker text-[10px] font-semibold uppercase tracking-[0.42em] text-amber-300/60">
                  {t("game.battleEnd.kicker")}
                </p>
                <h2
                  id="battle-end-title"
                  className={`battle-result__title mt-2 font-serif text-4xl font-black uppercase tracking-[0.08em] sm:text-6xl ${
                    perspective === "loser" ? "text-rose-300" : "text-amber-300"
                  }`}
                >
                  {title}
                </h2>
                <p className="mt-2 text-lg font-semibold text-stone-100 sm:text-xl">{subtitle}</p>
                <p className="mt-1 text-sm text-stone-400">
                  {t("game.battleEnd.winnerLine", { winner: winnerName })}
                </p>
              </header>

              <div className="my-5 grid grid-cols-2 gap-2 sm:my-6 sm:gap-3">
                <div
                  className="battle-result__stat rounded-xl border border-amber-400/15 bg-amber-400/[0.06] p-3"
                  data-side="winner"
                >
                  <span className="block text-[10px] uppercase tracking-[0.18em] text-stone-500">
                    {t("game.battleEnd.winnerLabel")}
                  </span>
                  <strong className="mt-1 block truncate text-sm text-amber-200">
                    {winnerName}
                  </strong>
                </div>
                <div
                  className="battle-result__stat rounded-xl border border-white/10 bg-white/[0.03] p-3"
                  data-side="loser"
                >
                  <span className="block text-[10px] uppercase tracking-[0.18em] text-stone-500">
                    {t("game.battleEnd.loserLabel")}
                  </span>
                  <strong className="mt-1 block truncate text-sm text-stone-200">
                    {loserName}
                  </strong>
                </div>
              </div>

              <div className="battle-result__reason rounded-xl border border-white/10 bg-white/[0.035] px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-[10px] uppercase tracking-[0.18em] text-stone-500">
                      {t("game.battleEnd.reason")}
                    </span>
                    <span className="mt-1 block text-sm font-medium text-stone-100">{reason}</span>
                  </div>
                  {result.endedAtTurn ? (
                    <span className="rounded-full border border-stone-700 px-2.5 py-1 text-xs text-stone-400">
                      {t("game.battleEnd.turn", { turn: result.endedAtTurn })}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <ResultUnitList
                  title={t("game.battleEnd.survivors")}
                  units={summary.survivors}
                  showHp
                />
                <ResultUnitList title={t("game.battleEnd.defeated")} units={summary.defeated} />
              </div>

              {perspective !== "spectator" && <MatchPayout payout={payout} />}
            </div>
            <div
              className="battle-result__actions grid shrink-0 gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:grid-cols-2 sm:px-8 sm:pb-7 [@media(max-height:820px)]:pb-4 [@media(max-height:820px)]:pt-3"
              data-testid="battle-end-actions"
            >
              <button
                type="button"
                className="btn btn-primary min-h-12 w-full"
                data-testid="battle-end-view-board"
                onClick={() => setOpen((current) => getBattleEndOverlayState(current, "viewBoard"))}
              >
                {t("game.battleEnd.viewBoard")}
              </button>
              <button
                type="button"
                className="btn btn-secondary min-h-12 w-full"
                data-testid="battle-end-leave"
                disabled={vm.leavingRoom}
                onClick={vm.handleLeave}
              >
                {vm.leavingRoom ? t("game.leaving") : t("game.battleEnd.backToLobby")}
              </button>
            </div>
          </section>
        </div>
      ) : (
        <div
          className="battle-end-banner fixed left-1/2 top-2 z-[70] flex w-[calc(100%-1rem)] max-w-lg -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-stone-950/95 px-3 py-2.5 shadow-2xl backdrop-blur sm:top-4 sm:px-4"
          data-testid="battle-end-banner"
          role="status"
        >
          <p className="min-w-0 truncate text-sm font-medium text-stone-200">
            {t("game.battleEnd.banner", { winner: winnerName })}
            {perspective !== "spectator" && payout.total > 0 && (
              <>
                {" · "}
                <Essence value={payout.total} sign className="battle-end-banner__essence" />
              </>
            )}
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm shrink-0"
            data-testid="battle-end-results"
            onClick={() => setOpen((current) => getBattleEndOverlayState(current, "results"))}
          >
            {t("game.battleEnd.results")}
          </button>
        </div>
      )}
    </>
  );
}
