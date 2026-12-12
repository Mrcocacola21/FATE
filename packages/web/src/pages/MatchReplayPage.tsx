import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Link, useParams, useSearchParams } from "react-router";
import type { PlayerId, PlayerView } from "rules";
import { useAuthStore } from "../auth/authStore";
import { ApiError } from "../api/client";
import { useI18n } from "../i18n";
import { ReplayHeader } from "../replay/ReplayHeader";
import { ReplayBoard, replayBoardView } from "../replay/ReplayBoard";
import { ReplayControls } from "../replay/ReplayControls";
import { ReplayActionInfo } from "../replay/ReplayActionInfo";
import { ReplayChronicle } from "../replay/ReplayChronicle";
import { ReplayError } from "../replay/ReplayError";
import { ReplayDraftTable } from "../replay/ReplayDraft";
import { ReplayOpeningDice } from "../replay/ReplayOpeningRolls";
import { battleOpeningRolls } from "../replay/openingRolls";
import { parseRevision, replayRevisions } from "../replay/navigation";
import { useReplayEvents, useReplayMetadata, useReplayState } from "../replay/useReplay";
import {
  createReplayPlayer,
  replayPlayerReducer,
  replayStepDelayMs,
  type ReplaySpeed,
} from "../replay/player";
import { buildReplayMoments } from "../replay/timeline";
import type { ReplayMetadata } from "../replay/types";
import type { BoardEventBatch } from "../game/effects/types";
import type { PresentationToken } from "../game/effects/presentationSession";
import type { RollIdentity } from "../game/effects/CombatRollFeedback";

export function MatchReplayPage() {
  const { id = "" } = useParams();
  const owner = useAuthStore((state) => state.user?.id);
  return <ReplayPage key={`${owner}:${id}`} id={id} />;
}
function ReplayPage({ id }: { id: string }) {
  const { t } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const result = useReplayMetadata(id, attempt);
  return (
    <section
      className="replay-page mx-auto min-w-0 w-full"
      aria-labelledby="replay-title"
      data-testid="replay-page"
    >
      <Link to={`/matches/${encodeURIComponent(id)}`} className="replay-back">
        {t("replay.back")}
      </Link>
      {!result && <p role="status">{t("matches.loading")}</p>}
      {Boolean(result?.error) && (
        <ReplayError error={result?.error} retry={() => setAttempt((value) => value + 1)} />
      )}
      {result?.data && <ReplayViewer key={id} metadata={result.data} />}
    </section>
  );
}

/** The smallest scale the draft table takes before its stage scrolls instead. */
const MIN_STAGE_SCALE = 0.62;
/**
 * Scales the draft table down to its stage, as the board fits itself, so a short screen keeps the
 * whole draft in view. Below MIN_STAGE_SCALE the stage scrolls rather than shrink text further.
 */
function useStageFit(stage: RefObject<HTMLDivElement | null>, selector: string, active: boolean) {
  useLayoutEffect(() => {
    const root = stage.current;
    const content = root?.querySelector<HTMLElement>(selector);
    if (!active || !root || !content) return;
    const fit = () => {
      // Transforms do not change layout size, so offsetHeight is the natural height.
      const natural = content.offsetHeight;
      const scale = natural ? Math.max(MIN_STAGE_SCALE, Math.min(1, root.clientHeight / natural)) : 1;
      content.style.transform = scale < 1 ? `scale(${scale})` : "";
      // Give back the space the scaled table no longer takes, so nothing scrolls into blank.
      content.style.marginBottom = scale < 1 ? `${-(natural * (1 - scale))}px` : "";
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    observer.observe(content);
    return () => {
      observer.disconnect();
      content.style.transform = "";
      content.style.marginBottom = "";
    };
  }, [stage, selector, active]);
}

const SPEED_KEY = "fate-replay-speed";
function storedSpeed(): ReplaySpeed {
  try {
    const value = Number(localStorage.getItem(SPEED_KEY));
    return value === 0.5 || value === 2 || value === 4 ? value : 1;
  } catch {
    return 1;
  }
}

export function ReplayViewer({ metadata }: { metadata: ReplayMetadata }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const revisions = useMemo(() => replayRevisions(metadata), [metadata]);
  const query = params.get("revision");
  const urlRevision = query === null ? metadata.initialRevision : parseRevision(query, revisions);
  const [player, dispatch] = useReducer(replayPlayerReducer, undefined, () =>
    createReplayPlayer(
      revisions.length - 1,
      Math.max(0, revisions.indexOf(urlRevision ?? metadata.initialRevision)),
      storedSpeed(),
    ),
  );
  // Browser back/forward and typed URLs move the player; the player writes its position back.
  useEffect(() => {
    if (urlRevision === null) return;
    dispatch({ type: "sync", index: revisions.indexOf(urlRevision) });
  }, [urlRevision, revisions]);
  const positionRevision = revisions[player.index];
  const playing = player.playing;
  useEffect(() => {
    if (urlRevision === positionRevision) return;
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set("revision", String(positionRevision));
        return next;
      },
      // Playback moves on its own; it does not fill the browser history with every action.
      { replace: playing },
    );
    // Only a change of position writes the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positionRevision]);
  const invalid = urlRevision === null;
  const revision = invalid ? null : positionRevision;
  const upcoming = playing ? (revisions[player.index + 1] ?? null) : null;
  const { response, loading, error, retry } = useReplayState(metadata.matchId, revision, upcoming);
  useEffect(() => {
    if (error) dispatch({ type: "pause" });
  }, [error]);

  const events = useReplayEvents(metadata.matchId);
  const moments = useMemo(
    () => buildReplayMoments(metadata, events?.data ?? null),
    [metadata, events?.data],
  );
  const units = useMemo(() => {
    const roster: PlayerView["rosterUnits"] = {};
    for (const unit of events?.data?.units ?? [])
      roster[unit.id] = {
        ...unit,
        isAlive: true,
        isPlaced: true,
        isStealthed: false,
        hpVisibility: "hidden",
      } as PlayerView["rosterUnits"][string];
    return roster;
  }, [events?.data]);
  const identity = useMemo<RollIdentity>(() => {
    const seat = (player: PlayerId) => metadata.participants.find((p) => p.seat === player);
    return {
      names: { P1: seat("P1")?.displayName ?? "P1", P2: seat("P2")?.displayName ?? "P2" },
      dice: { P1: seat("P1")?.dice ?? null, P2: seat("P2")?.dice ?? null },
    };
  }, [metadata]);

  // Effects: only a single step forward plays its events, as the live match did.
  const [effects, setEffects] = useState(true);
  const [batches, setBatches] = useState<BoardEventBatch[]>([]);
  const [presenting, setPresenting] = useState(false);
  const token = useRef<PresentationToken>({ cancelled: false });
  const sessionKey = `replay:${metadata.matchId}:${player.generation}:${effects}`;
  useEffect(() => {
    token.current.cancelled = true;
    token.current = { cancelled: false };
    setBatches([]);
    setPresenting(false);
  }, [sessionKey]);
  const view = useMemo(() => (response ? replayBoardView(response.state) : null), [response]);
  const played = useRef<string | null>(null);
  useEffect(() => {
    if (!response || !view || response.revision !== revision) return;
    const key = `${player.generation}:${response.revision}`;
    if (played.current === key) return;
    played.current = key;
    if (!effects || player.arrival !== "step") return;
    const step = moments.find((moment) => moment.revision === response.revision);
    if (!step?.events.length) return;
    setBatches((current) => [
      ...current,
      {
        streamId: `replay:${metadata.matchId}`,
        revision: response.revision,
        events: step.events,
        view,
        presentationToken: token.current,
        receivedAt: Date.now(),
      },
    ]);
  }, [response, view, revision, player.generation, player.arrival, effects, moments, metadata.matchId]);
  const consumed = useCallback(
    (done: BoardEventBatch[]) => setBatches((current) => current.filter((b) => !done.includes(b))),
    [],
  );

  // The playback clock: rest on a step once it is loaded and its effects are over.
  const ready = !!response && response.revision === revision && !loading;
  const busy = batches.length > 0 || presenting;
  const moment = moments[player.index];
  const kind =
    moment?.segment === "draft" ? "draft" : moment?.events.length ? "battle" : "quiet";
  useEffect(() => {
    if (!playing || !ready || busy) return;
    const timer = setTimeout(
      () => dispatch({ type: "advance" }),
      replayStepDelayMs(player.speed, kind),
    );
    return () => clearTimeout(timer);
  }, [playing, ready, busy, player.speed, player.index, kind]);

  const seek = useCallback((index: number) => dispatch({ type: "seek", index }), []);
  const step = useCallback((delta: 1 | -1) => dispatch({ type: "step", delta }), []);
  const toggle = useCallback(() => dispatch({ type: "toggle" }), []);
  const speed = useCallback((value: ReplaySpeed) => {
    dispatch({ type: "speed", speed: value });
    try {
      localStorage.setItem(SPEED_KEY, String(value));
    } catch {
      /* A per-viewer convenience only. */
    }
  }, []);
  const navigate = useCallback(
    (target: number) => {
      const index = revisions.indexOf(target);
      if (index >= 0) seek(index);
    },
    [revisions, seek],
  );

  const draft = metadata.draft;
  // During the draft the board is an empty lobby; the draft table takes its place.
  const inDraft =
    !!draft &&
    !!response &&
    response.state.phase === "lobby" &&
    response.revision >= draft.startRevision;
  const stage = useRef<HTMLDivElement>(null);
  useStageFit(stage, ".replay-draft", inDraft);
  // Standard and Classic: the initiative dice stay over the board until the battle begins.
  const initiative =
    response && !inDraft ? battleOpeningRolls(moments, response.revision) : null;
  return (
    <div className="replay-viewer" data-playing={playing ? "true" : undefined}>
      <ReplayHeader metadata={metadata} />
      <div className="replay-main">
        <div className="replay-stage-column">
          {initiative && response && (
            <ReplayOpeningDice
              rolls={initiative}
              names={identity.names}
              dice={identity.dice}
              revision={response.revision}
              verdict="winner"
              testId="replay-initiative-dice"
            />
          )}
          <div
            ref={stage}
            className={inDraft ? "replay-draft-stage relative" : "replay-board-stage relative"}
            aria-busy={loading}
          >
            {response &&
              view &&
              (inDraft && draft ? (
                <ReplayDraftTable
                  metadata={metadata}
                  draft={draft}
                  revision={response.revision}
                  onNavigate={navigate}
                />
              ) : (
                <ReplayBoard
                  view={view}
                  playerFrames={{
                    P1: metadata.participants.find((p) => p.seat === "P1")?.figureFrame ?? null,
                    P2: metadata.participants.find((p) => p.seat === "P2")?.figureFrame ?? null,
                  }}
                  batches={batches}
                  onBatchesConsumed={consumed}
                  sessionKey={sessionKey}
                  effects={effects}
                  onPresentationActiveChange={setPresenting}
                  rollIdentity={identity}
                />
              ))}
            {loading && !playing && (
              <p role="status" className="replay-loading">
                {t("replay.loadingRevision", { revision: revision ?? 0 })}
              </p>
            )}
          </div>
          {response && (
            <ReplayActionInfo
              metadata={metadata}
              revision={response.revision}
              moment={moments.find((item) => item.revision === response.revision)}
              units={units}
            />
          )}
        </div>
        <ReplayChronicle
          metadata={metadata}
          moments={moments}
          index={player.index}
          units={units}
          dice={identity.dice}
          onSeek={seek}
        />
      </div>
      {invalid && <ReplayError error={new ApiError("INVALID_REPLAY_REVISION")} />}
      {Boolean(error) && <ReplayError error={error} retry={retry} />}
      {events?.failed && (
        <p role="status" className="replay-notice">
          {t("replay.player.eventsUnavailable")}
        </p>
      )}
      <ReplayControls
        metadata={metadata}
        moments={moments}
        units={units}
        player={player}
        effects={effects}
        onToggle={toggle}
        onSeek={seek}
        onStep={step}
        onSpeed={speed}
        onEffects={setEffects}
      />
    </div>
  );
}
