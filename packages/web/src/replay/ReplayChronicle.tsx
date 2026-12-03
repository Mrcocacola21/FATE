import { useEffect, useMemo, useRef } from "react";
import type { PlayerId, PlayerView, ProjectedGameEvent } from "rules";
import { useI18n, type Language, type Translate } from "../i18n";
import { eventUnitName, formatEventMessage } from "../i18n/eventMessages";
import { eventGlyph, shouldDisplayEvent } from "../components/EventLog";
import { Die } from "../cosmetics/Die";
import { describeReplayDraftStep, replayDraftView } from "./ReplayDraft";
import type { ReplayMoment } from "./timeline";
import type { ReplayMetadata } from "./types";

type Units = PlayerView["rosterUnits"];

export interface ChronicleLine {
  revision: number;
  index: number;
  seat: PlayerId | null;
  glyph: string;
  text: string;
  attack?: {
    attacker: number[];
    defender: number[];
    attackerSeat: PlayerId | null;
    defenderSeat: PlayerId | null;
    hit: boolean | null;
  };
}

const ownerOf = (units: Units, id: unknown): PlayerId | null =>
  typeof id === "string" ? (units[id]?.owner ?? null) : null;

/** The readable lines of one revision: its public events, or its draft step. */
export function chronicleLines(
  moment: ReplayMoment,
  index: number,
  metadata: ReplayMetadata,
  units: Units,
  t: Translate,
  language: Language,
): ChronicleLine[] {
  const action = metadata.timeline.find((entry) => entry.revision === moment.revision);
  const actor = action?.actorSeat ?? null;
  if (moment.segment === "draft" && metadata.draft) {
    const names = {
      P1: metadata.participants.find((p) => p.seat === "P1")?.displayName ?? "P1",
      P2: metadata.participants.find((p) => p.seat === "P2")?.displayName ?? "P2",
    };
    const view = replayDraftView(metadata.draft, moment.revision);
    const steps = view.steps.filter((item) => item.revision === moment.revision);
    if (steps.length)
      return steps.map((step) => ({
        revision: moment.revision,
        index,
        seat: step.player,
        glyph: step.kind === "pick" ? "✓" : "⊘",
        text: describeReplayDraftStep(step, names, t, language),
      }));
    const roll = metadata.draft.events.find(
      (event) => event.revision === moment.revision && event.type === "roll",
    );
    if (roll && roll.type === "roll")
      return [
        {
          revision: moment.revision,
          index,
          seat: roll.player,
          glyph: "⚄",
          text: `${names[roll.player]} · ${roll.dice.join(" + ")} = ${roll.dice.reduce((a, b) => a + b, 0)}`,
        },
      ];
    return [];
  }
  const events = moment.events as ProjectedGameEvent[];
  return events
    .filter((event) => shouldDisplayEvent(event, events))
    .filter((event) => event.type !== "turnStarted" && event.type !== "roundStarted")
    // Combat rolls show as dice on their attack line.
    .filter(
      (event) =>
        event.type !== "rollResolved" || !/_(attacker|defender)Roll$/.test(String(event.rollKind)),
    )
    .flatMap((event): ChronicleLine[] => {
      if (event.type === "attackResolved") {
        return [
          {
            revision: moment.revision,
            index,
            seat: ownerOf(units, event.attackerId) ?? actor,
            glyph: "⚔",
            text: t("log.attackTitle", {
              attacker: eventUnitName(event.attackerId, language, t, units),
              defender: eventUnitName(event.defenderId, language, t, units),
            }),
            attack: {
              attacker: event.attackerRoll?.dice ?? [],
              defender: event.defenderRoll?.dice ?? [],
              attackerSeat: ownerOf(units, event.attackerId),
              defenderSeat: ownerOf(units, event.defenderId),
              hit: event.hit ?? null,
            },
          },
        ];
      }
      const text = formatEventMessage(event, language, t, units);
      if (!text) return [];
      const fields = event as unknown as Record<string, unknown>;
      const subject = fields.unitId ?? fields.casterId ?? fields.sourceUnitId;
      return [
        {
          revision: moment.revision,
          index,
          seat: ownerOf(units, subject) ?? actor,
          glyph: eventGlyph(event),
          text,
        },
      ];
    });
}

/** The match as a list of what happened, grouped by round; a line takes the replay there. */
export function ReplayChronicle({
  metadata,
  moments,
  index,
  units,
  dice,
  onSeek,
}: {
  metadata: ReplayMetadata;
  moments: ReplayMoment[];
  index: number;
  units: Units;
  dice: Record<PlayerId, string | null | undefined>;
  onSeek: (index: number) => void;
}) {
  const { t, language } = useI18n();
  const groups = useMemo(() => {
    const result: { key: string; title: string; lines: ChronicleLine[] }[] = [];
    moments.forEach((moment, i) => {
      const lines = chronicleLines(moment, i, metadata, units, t, language);
      if (!lines.length) return;
      const title =
        moment.segment === "draft"
          ? t("replay.draft.title")
          : moment.segment === "setup"
            ? t("replay.player.setup")
            : moment.round === null
              ? t("replay.player.setup")
              : t("replay.player.round", { round: moment.round });
      const key = `${moment.segment}:${moment.round ?? "-"}`;
      const last = result[result.length - 1];
      if (last?.key === key) last.lines.push(...lines);
      else result.push({ key, title, lines });
    });
    return result;
  }, [moments, metadata, units, t, language]);
  const list = useRef<HTMLOListElement>(null);
  // The current line stays in view as playback moves, without scrolling the page.
  useEffect(() => {
    const root = list.current;
    const current = root?.querySelector<HTMLElement>('[data-current="true"]');
    if (!root || !current || typeof root.scrollTo !== "function") return;
    // Measured from the list itself: the line's offsetParent is not the scrolling list.
    const top =
      root.scrollTop +
      current.getBoundingClientRect().top -
      root.getBoundingClientRect().top -
      root.clientHeight / 2 +
      current.clientHeight / 2;
    root.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    // The lines arrive after the position on a direct entry; follow them too.
  }, [index, groups]);
  const currentRevision = moments[index]?.revision ?? 0;
  // The latest line at or before the current position is the one being watched.
  let currentLine = -1;
  for (const group of groups)
    for (const line of group.lines) if (line.index <= index) currentLine = line.index;
  return (
    <aside className="replay-chronicle" aria-label={t("replay.player.chronicle")}>
      <h2 className="replay-chronicle__title">{t("replay.player.chronicle")}</h2>
      {groups.length === 0 ? (
        <p className="replay-chronicle__empty">{t("replay.player.noEvents")}</p>
      ) : (
        <ol ref={list} className="replay-chronicle__list" data-revision={currentRevision}>
          {groups.map((group) => (
            <li key={group.key} className="replay-chronicle__group">
              <h3 className="replay-chronicle__round">{group.title}</h3>
              <ol>
                {group.lines.map((line, i) => (
                  <li key={`${line.revision}:${i}`}>
                    <button
                      type="button"
                      className="replay-chronicle__line"
                      data-seat={line.seat ?? undefined}
                      data-current={line.index === currentLine ? "true" : undefined}
                      data-future={line.index > index ? "true" : undefined}
                      onClick={() => onSeek(line.index)}
                    >
                      <span className="replay-chronicle__glyph" aria-hidden="true">
                        {line.glyph}
                      </span>
                      <span className="replay-chronicle__text">
                        {line.text}
                        {line.attack && (
                          <span className="replay-chronicle__dice">
                            {line.attack.attacker.map((value, d) => (
                              <Die
                                key={`a${d}`}
                                value={value}
                                dice={line.attack!.attackerSeat ? dice[line.attack!.attackerSeat] : null}
                                className="replay-chronicle__die"
                              />
                            ))}
                            <span aria-hidden="true">·</span>
                            {line.attack.defender.map((value, d) => (
                              <Die
                                key={`d${d}`}
                                value={value}
                                dice={line.attack!.defenderSeat ? dice[line.attack!.defenderSeat] : null}
                                className="replay-chronicle__die"
                              />
                            ))}
                            <strong data-hit={String(line.attack.hit === true)}>
                              {line.attack.hit === true
                                ? t("log.hit")
                                : line.attack.hit === false
                                  ? t("log.miss")
                                  : ""}
                            </strong>
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
