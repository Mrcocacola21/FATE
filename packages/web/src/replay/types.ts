import type { MatchType } from "../matches/matchType";
import type { DraftEvent, ReplayView } from "rules";
import type { MatchOpponent, MatchOutcome } from "../matches/types";

export type { ReplayView } from "rules";
export interface ReplayParticipant extends MatchOpponent {
  outcome: MatchOutcome | null;
  /** The figure frame this player wore in the match; null wore none. */
  figureFrame?: string | null;
  /** The dice the player rolls with now; matches do not record them. */
  dice?: string | null;
}
export interface ReplayTimelineEntry {
  revision: number;
  actorSeat: "P1" | "P2" | null;
  actionType: string;
  createdAt: string;
}
export type ReplayDraftEvent = DraftEvent & {
  revision: number;
  /** Bans, picks and skipped bans are numbered steps; privilege choices are not. */
  step?: number;
  round?: 1 | 2;
};
export interface ReplayDraft {
  legacy: boolean;
  startRevision: number;
  events: ReplayDraftEvent[];
}
export interface ReplayMetadata {
  matchId: string;
  status: "FINISHED";
  matchType: MatchType;
  gameMode: string;
  initialRevision: number;
  finalRevision: number;
  participants: ReplayParticipant[];
  winnerSeat: "P1" | "P2" | null;
  finishReason: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  timeline: ReplayTimelineEntry[];
  draft: ReplayDraft | null;
}
export interface ReplayStateResponse {
  matchId: string;
  revision: number;
  state: ReplayView;
  action: ReplayTimelineEntry | null;
}
/** One public event as a live spectator received it. */
export type ReplayEvent = import("rules").DeliveredGameEvent;
export interface ReplayEventsResponse {
  matchId: string;
  revisions: { revision: number; events: ReplayEvent[] }[];
  /** Who each figure is, from the public final position. */
  units: ReplayRosterUnit[];
}
export interface ReplayRosterUnit {
  id: string;
  owner: "P1" | "P2";
  class: import("rules").UnitClass;
  heroId?: string;
  figureId?: string;
}
