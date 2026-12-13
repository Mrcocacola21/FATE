import { resolveSound } from "../../assets/sfx/resolver";
import { preloadCoreSounds } from "./audioPreload";
import { ensureAudioReady, sfxPlayer } from "./sfxPlayer";

let prepared = false;
let sequence = 0;
const lastPlayedAt = new Map<UiSfxKind, number>();
const lastTake = new Map<UiSfxKind, string>();

export type UiSfxKind =
  | "actionInvalid"
  | "pageTurn"
  | "bookOpen"
  | "bookPlace"
  | "bookCloseCreak"
  | "bookClose"
  | "pageWhisper"
  | "pageButton"
  | "runePage"
  | "runeBlock";

/** Reusable gesture entry point for shell, board and selected action controls. */
export function prepareAudioFromGesture(): void {
  void ensureAudioReady();
  if (!prepared) {
    prepared = true;
    void preloadCoreSounds("ui");
  }
}

/**
 * The interface cues: a rejected action, the book itself (a page turning between sections, the
 * cover opening and closing), a soft parchment whisper when the mouse clicks an empty part of a
 * page, a muted glassy tick for a button pressed on a page (the sidebar keeps its own) and a
 * shimmer as a page is written out of runes (a lighter one for a block of it).
 */
export function playUiSfx(kind: UiSfxKind): void {
  prepareAudioFromGesture();
  const now = Date.now();
  if (now - (lastPlayedAt.get(kind) ?? -Infinity) < 90) return;
  lastPlayedAt.set(kind, now);
  // A cue with several takes never plays the same take twice in a row.
  let id = `ui:${++sequence}`;
  let sound = resolveSound(`common.ui.${kind}`, id);
  for (let tries = 0; sound && sound.src === lastTake.get(kind) && tries < 8; tries++) {
    id = `ui:${++sequence}`;
    sound = resolveSound(`common.ui.${kind}`, id);
  }
  if (!sound) return;
  lastTake.set(kind, sound.src);
  sfxPlayer.play({ ...sound, id });
}

/** Plays a cue in step with an animation; the returned function cancels it if not yet heard. */
export function scheduleUiSfx(kind: UiSfxKind, delayMs: number): () => void {
  if (typeof window === "undefined") return () => undefined;
  const timer = window.setTimeout(() => playUiSfx(kind), Math.max(0, delayMs));
  return () => window.clearTimeout(timer);
}
