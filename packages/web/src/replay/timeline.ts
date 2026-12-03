import type { ReplayEvent, ReplayEventsResponse, ReplayMetadata } from "./types";

/** One position on the replay timeline, as the scrubber and the chronicle read it. */
export interface ReplayMoment {
  revision: number;
  /** Lobby setup, the draft (privileges, bans, picks) or the placement and battle. */
  segment: "setup" | "draft" | "battle";
  /** The round this position belongs to; null before the first round starts. */
  round: number | null;
  /** The turn number at this position, when known. */
  turn: number | null;
  /** True when this revision starts a new round. */
  roundStart: boolean;
  /** Figures that died at this revision. */
  deaths: number;
  events: ReplayEvent[];
}

/**
 * The timeline from public data only: the revision list, the draft timeline and the spectator
 * events. Round boundaries come from roundStarted events; nothing is guessed from state.
 */
export function buildReplayMoments(
  metadata: ReplayMetadata,
  log: ReplayEventsResponse | null,
): ReplayMoment[] {
  const byRevision = new Map(log?.revisions.map((entry) => [entry.revision, entry.events]));
  const draftEnd = metadata.draft?.events.length
    ? Math.max(...metadata.draft.events.map((event) => event.revision))
    : null;
  let round: number | null = null;
  let turn: number | null = null;
  let battle = false;
  const revisions = [metadata.initialRevision, ...metadata.timeline.map((entry) => entry.revision)];
  return revisions.map((revision) => {
    const events = byRevision.get(revision) ?? [];
    const action = metadata.timeline.find((entry) => entry.revision === revision);
    if (action?.actionType === "startGame") battle = true;
    let roundStart = false;
    for (const event of events) {
      if (event.type === "battleStarted" && round === null) {
        round = 1;
        roundStart = true;
      } else if (event.type === "roundStarted") {
        if (round !== event.roundNumber) roundStart = true;
        round = event.roundNumber;
      } else if (event.type === "turnStarted") {
        turn = event.turnNumber;
        if (round === null) {
          round = 1;
          roundStart = true;
        }
      }
    }
    const inDraft =
      !battle &&
      metadata.draft !== null &&
      revision >= metadata.draft.startRevision &&
      (draftEnd === null || revision <= draftEnd);
    return {
      revision,
      segment: battle ? "battle" : inDraft ? "draft" : "setup",
      round,
      turn,
      roundStart,
      deaths: events.filter((event) => event.type === "unitDied").length,
      events,
    };
  });
}
