import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { PlayerView } from "rules";
import { useI18n } from "../i18n";
import { REPLAY_SPEEDS, type ReplayPlayerState, type ReplaySpeed } from "./player";
import { chronicleLines } from "./ReplayChronicle";
import type { ReplayMoment } from "./timeline";
import type { ReplayMetadata } from "./types";

const percent = (index: number, last: number) => (last > 0 ? (index / last) * 100 : 0);
const speedLabel = (speed: ReplaySpeed) => (speed === 0.5 ? "½×" : `${speed}×`);

/** Where the replay stands, in words: the draft step, the setup, or the round and turn. */
export function useMomentLabel(moments: readonly ReplayMoment[]) {
  const { t } = useI18n();
  return (index: number) => {
    const moment = moments[index];
    if (!moment) return "";
    if (moment.segment === "draft") return t("replay.draft.title");
    if (moment.round === null) return t("replay.player.setup");
    return moment.turn !== null
      ? t("replay.player.roundTurn", { round: moment.round, turn: moment.turn })
      : t("replay.player.round", { round: moment.round });
  };
}

function Glyph({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden="true" className="replay-transport__glyph">
      {children}
    </span>
  );
}

/**
 * The transport: play/pause, steps, speed, effects and a timeline that seeks. The timeline is a
 * native range under its marks, so pointer, touch and keyboard share one control.
 */
export function ReplayControls({
  metadata,
  moments,
  units,
  player,
  effects,
  onToggle,
  onSeek,
  onStep,
  onSpeed,
  onEffects,
}: {
  metadata: ReplayMetadata;
  moments: readonly ReplayMoment[];
  units: PlayerView["rosterUnits"];
  player: ReplayPlayerState;
  effects: boolean;
  onToggle: () => void;
  onSeek: (index: number) => void;
  onStep: (delta: 1 | -1) => void;
  onSpeed: (speed: ReplaySpeed) => void;
  onEffects: (on: boolean) => void;
}) {
  const { t, language } = useI18n();
  const label = useMomentLabel(moments);
  const { index, last } = player;
  const [scrubIndex, setScrubIndex] = useState(index);
  const [scrubbing, setScrubbing] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    setScrubIndex(index);
    setScrubbing(false);
  }, [index]);
  // Debounce range changes; keyboard/touch/pointer share exactly the same request policy.
  useEffect(() => {
    if (!scrubbing) return;
    const timer = setTimeout(() => {
      setScrubbing(false);
      onSeek(scrubIndex);
    }, 180);
    return () => clearTimeout(timer);
  }, [scrubIndex, scrubbing, onSeek]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handler = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        (target instanceof HTMLElement &&
          target.closest("input,textarea,select,button,a,[contenteditable]"))
      )
        return;
      if (event.key === " ") {
        event.preventDefault();
        onToggle();
        return;
      }
      const moves: Record<string, () => void> = {
        ArrowLeft: () => onStep(-1),
        ArrowRight: () => onStep(1),
        Home: () => onSeek(0),
        End: () => onSeek(last),
      };
      if (moves[event.key]) {
        event.preventDefault();
        moves[event.key]();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [last, onSeek, onStep, onToggle]);

  // Round labels thin out when they would touch; every round keeps its tick.
  const timeline = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = timeline.current;
    if (!node) return;
    setWidth(node.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const marks = useMemo(() => {
    const draft = moments
      .map((moment, i) => (moment.segment === "draft" ? i : -1))
      .filter((i) => i >= 0);
    const at = (i: number) => (width * percent(i, last)) / 100;
    let free = draft.length ? at(draft[0]!) + 40 : -Infinity;
    return {
      draft: draft.length ? { from: draft[0], to: draft[draft.length - 1] } : null,
      rounds: moments.flatMap((moment, i) => {
        if (!moment.roundStart || moment.round === null) return [];
        const x = at(i);
        const labelled = !width || x >= free;
        if (labelled) free = x + 8 + String(moment.round).length * 7;
        return [{ index: i, round: moment.round, labelled }];
      }),
      deaths: moments.flatMap((moment, i) => (moment.deaths ? [i] : [])),
    };
  }, [moments, width, last]);
  const shown = scrubbing ? scrubIndex : index;
  const hoverText =
    hover === null
      ? null
      : [
          label(hover),
          chronicleLines(moments[hover]!, hover, metadata, units, t, language)[0]?.text,
        ]
          .filter(Boolean)
          .join(" — ");
  return (
    <div className="replay-transport" data-playing={player.playing ? "true" : undefined}>
      <div
        ref={timeline}
        className="replay-timeline"
        style={{ "--played": `${percent(shown, last)}%` } as CSSProperties}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          if (!box.width) return;
          const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
          setHover(Math.round(ratio * last));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <div className="replay-timeline__rail" aria-hidden="true">
          {marks.draft && (
            <span
              className="replay-timeline__draft"
              style={{
                left: `${percent(marks.draft.from, last)}%`,
                width: `${percent(marks.draft.to - marks.draft.from, last)}%`,
              }}
            />
          )}
          <span className="replay-timeline__played" />
        </div>
        <div className="replay-timeline__marks" aria-hidden="true">
          {marks.draft && (
            <span
              className="replay-timeline__label replay-timeline__label--draft"
              style={{ left: `${percent(marks.draft.from, last)}%` }}
            >
              {t("replay.draft.title")}
            </span>
          )}
          {marks.rounds.map((mark) => (
            <span key={`r${mark.index}`}>
              <span className="replay-timeline__round" style={{ left: `${percent(mark.index, last)}%` }} />
              {mark.labelled && (
                <span className="replay-timeline__label" style={{ left: `${percent(mark.index, last)}%` }}>
                  {mark.round}
                </span>
              )}
            </span>
          ))}
          {marks.deaths.map((mark) => (
            <span key={`d${mark}`} className="replay-timeline__death" style={{ left: `${percent(mark, last)}%` }} />
          ))}
          <span className="replay-timeline__head" style={{ left: `${percent(shown, last)}%` }} />
          {hoverText && hover !== null && (
            <span
              className="replay-timeline__tip"
              style={{ left: `${Math.min(88, Math.max(12, percent(hover, last)))}%` }}
            >
              {hoverText}
            </span>
          )}
        </div>
        <input
          id="replay-scrubber"
          type="range"
          className="replay-timeline__input"
          min={0}
          max={last}
          value={shown}
          aria-label={t("replay.revision")}
          aria-valuetext={`${label(shown)} · ${t("replay.player.step", { index: shown, total: last })}`}
          onChange={(event) => {
            setScrubIndex(Number(event.target.value));
            setScrubbing(true);
          }}
        />
      </div>
      <div className="replay-transport__row">
        <div className="replay-transport__buttons">
          <button
            type="button"
            className="replay-button"
            aria-label={t("replay.beginning")}
            title={t("replay.beginning")}
            disabled={index <= 0}
            onClick={() => onSeek(0)}
          >
            <Glyph>⏮</Glyph>
          </button>
          <button
            type="button"
            className="replay-button"
            aria-label={t("replay.previous")}
            title={t("replay.previous")}
            disabled={index <= 0}
            onClick={() => onStep(-1)}
          >
            <Glyph>‹</Glyph>
          </button>
          <button
            type="button"
            className="replay-play"
            aria-label={t(player.playing ? "replay.player.pause" : "replay.player.play")}
            title={t(player.playing ? "replay.player.pause" : "replay.player.play")}
            aria-pressed={player.playing}
            disabled={last === 0}
            onClick={onToggle}
          >
            {player.playing ? (
              <svg width="18" height="20" viewBox="0 0 18 20" aria-hidden="true">
                <rect x="2" y="1" width="5" height="18" rx="1" />
                <rect x="11" y="1" width="5" height="18" rx="1" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M5 2 L18 10 L5 18 Z" />
              </svg>
            )}
          </button>
          <button
            type="button"
            className="replay-button"
            aria-label={t("replay.next")}
            title={t("replay.next")}
            disabled={index >= last}
            onClick={() => onStep(1)}
          >
            <Glyph>›</Glyph>
          </button>
          <button
            type="button"
            className="replay-button"
            aria-label={t("replay.end")}
            title={t("replay.end")}
            disabled={index >= last}
            onClick={() => onSeek(last)}
          >
            <Glyph>⏭</Glyph>
          </button>
        </div>
        <p
          className="replay-transport__where"
          data-testid="replay-visible-revision"
          data-revision={moments[shown]?.revision}
        >
          <strong>{label(shown)}</strong>
          <span>{t("replay.player.step", { index: shown, total: last })}</span>
        </p>
        <label className="replay-transport__effects">
          <input
            type="checkbox"
            role="switch"
            checked={effects}
            onChange={(event) => onEffects(event.target.checked)}
          />
          <span>{t("replay.player.effects")}</span>
        </label>
        <div className="replay-transport__speed" role="group" aria-label={t("replay.player.speed")}>
          {REPLAY_SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              aria-pressed={player.speed === speed}
              onClick={() => onSpeed(speed)}
            >
              {speedLabel(speed)}
            </button>
          ))}
        </div>
      </div>
      <p className="replay-transport__hint">
        {t("replay.player.spaceShortcut")} · {t("replay.shortcuts")}
      </p>
    </div>
  );
}
