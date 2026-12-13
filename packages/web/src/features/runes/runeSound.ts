import { playUiSfx } from "../sfx/uiSfx";

/*
 * The sound of rune writing: a page written out of runes shimmers, and a block of a page that
 * comes apart or gathers shimmers lighter.
 *
 * Every change is heard: a page switched again while its shimmer still rings cuts that shimmer
 * short (it fades in a few milliseconds, the cue holds one voice) and starts a fresh take, so
 * quick clicking through tabs neither goes silent nor piles shimmers on top of each other.
 * One change is one cue: the calls of a single moment (a page and its parts, a block that
 * comes apart and gathers again, React's development double mount) sound once, and a block
 * that changes along with its page is covered by the page's shimmer.
 */

/** Calls closer than this belong to the same change. */
const SAME_CHANGE_MS = 120;
/** A block waits this long, so a page written in the same moment (its effect may run after
    the block's) takes the cue instead. */
const BLOCK_WAIT_MS = 40;

let lastPage = -Infinity;
let lastBlock = -Infinity;
let pendingBlock: ReturnType<typeof setTimeout> | null = null;

const now = () => (typeof performance === "undefined" ? Date.now() : performance.now());

export function shimmerPage(): void {
  if (now() - lastPage < SAME_CHANGE_MS) return;
  lastPage = now();
  playUiSfx("runePage");
}

export function shimmerBlock(): void {
  if (pendingBlock || now() - lastBlock < SAME_CHANGE_MS) return;
  pendingBlock = setTimeout(() => {
    pendingBlock = null;
    if (now() - lastPage < SAME_CHANGE_MS + BLOCK_WAIT_MS) return;
    if (now() - lastBlock < SAME_CHANGE_MS) return;
    lastBlock = now();
    playUiSfx("runeBlock");
  }, BLOCK_WAIT_MS);
}
