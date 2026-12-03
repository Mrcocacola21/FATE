/**
 * The replay player as a pure state machine: a position on the revision list, whether it plays,
 * and at what speed. It never fetches or renders; the page drives it and reads it.
 */
export const REPLAY_SPEEDS = [0.5, 1, 2, 4] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

export interface ReplayPlayerState {
  /** Index into the revision list. */
  index: number;
  /** The last index; the final position. */
  last: number;
  playing: boolean;
  speed: ReplaySpeed;
  /**
   * How the current position was reached. Only a single step forward ("step") plays that
   * revision's events; a jump shows the position as it stands.
   */
  arrival: "step" | "seek";
  /** Bumped on every jump, so running presentations of the old position are dropped. */
  generation: number;
}

export type ReplayPlayerAction =
  | { type: "play" }
  | { type: "pause" }
  | { type: "toggle" }
  | { type: "seek"; index: number }
  | { type: "step"; delta: 1 | -1 }
  /** The playback clock: the current step has been watched. */
  | { type: "advance" }
  | { type: "speed"; speed: ReplaySpeed }
  /** The position changed outside the player (browser back/forward, a typed URL). */
  | { type: "sync"; index: number };

export function createReplayPlayer(
  last: number,
  index = 0,
  speed: ReplaySpeed = 1,
): ReplayPlayerState {
  const top = Math.max(0, last);
  return {
    index: clamp(index, top),
    last: top,
    playing: false,
    speed,
    arrival: "seek",
    generation: 0,
  };
}

const clamp = (index: number, last: number) =>
  Math.min(last, Math.max(0, Number.isFinite(index) ? Math.trunc(index) : 0));

const jump = (state: ReplayPlayerState, index: number): ReplayPlayerState => {
  const target = clamp(index, state.last);
  if (target === state.index) return state;
  return { ...state, index: target, arrival: "seek", generation: state.generation + 1 };
};

export function replayPlayerReducer(
  state: ReplayPlayerState,
  action: ReplayPlayerAction,
): ReplayPlayerState {
  switch (action.type) {
    case "play":
      if (state.playing) return state;
      // Play at the end watches the match again from the start.
      if (state.index >= state.last)
        return { ...jump(state, 0), playing: state.last > 0 };
      return { ...state, playing: true };
    case "pause":
      return state.playing ? { ...state, playing: false } : state;
    case "toggle":
      return replayPlayerReducer(state, { type: state.playing ? "pause" : "play" });
    case "seek":
      return jump(state, action.index);
    case "sync":
      return action.index === state.index ? state : jump(state, action.index);
    case "step": {
      const paused = state.playing ? { ...state, playing: false } : state;
      if (action.delta < 0) return jump(paused, state.index - 1);
      if (state.index >= state.last) return paused;
      return { ...paused, index: state.index + 1, arrival: "step" };
    }
    case "advance": {
      if (!state.playing) return state;
      if (state.index >= state.last) return { ...state, playing: false };
      const index = state.index + 1;
      return { ...state, index, arrival: "step", playing: index < state.last };
    }
    case "speed":
      return REPLAY_SPEEDS.includes(action.speed) && action.speed !== state.speed
        ? { ...state, speed: action.speed }
        : state;
  }
}

/** What kind of moment the player rests on, which decides how long it rests. */
export type ReplayStepKind = "draft" | "battle" | "quiet";
const BASE_DELAY_MS: Record<ReplayStepKind, number> = {
  // A draft step has no animation: the pause is all the viewer gets to read it.
  draft: 1500,
  // After a battle step's effects have finished playing.
  battle: 700,
  // Setup, placement and turn passes with nothing to show.
  quiet: 450,
};
/** How long playback rests on a step once its effects are over. */
export function replayStepDelayMs(speed: ReplaySpeed, kind: ReplayStepKind): number {
  return Math.round(BASE_DELAY_MS[kind] / speed);
}
