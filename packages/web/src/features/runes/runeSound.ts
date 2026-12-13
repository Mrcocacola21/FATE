import { playUiSfx } from "../sfx/uiSfx";

/*
 * The sound of rune writing: a page written out of runes shimmers, and a block of a page that
 * comes apart or gathers shimmers lighter. One cue for one change: a page's parts (or a block
 * that comes apart and gathers again in the same moment) do not each sound, and a block that
 * changes along with its page is covered by the page's shimmer.
 */

const PAGE_SPAN_MS = 900;
const BLOCK_SPAN_MS = 600;
/** A block waits this long, so a page written in the same moment (its effect may run after
    the block's) takes the cue instead. */
const BLOCK_WAIT_MS = 40;

let lastPage = -Infinity;
let lastBlock = -Infinity;
let pendingBlock: ReturnType<typeof setTimeout> | null = null;

const now = () => (typeof performance === "undefined" ? Date.now() : performance.now());

export function shimmerPage(): void {
  if (now() - lastPage < PAGE_SPAN_MS) return;
  lastPage = now();
  playUiSfx("runePage");
}

export function shimmerBlock(): void {
  if (pendingBlock || now() - lastBlock < BLOCK_SPAN_MS) return;
  pendingBlock = setTimeout(() => {
    pendingBlock = null;
    if (now() - lastPage < PAGE_SPAN_MS || now() - lastBlock < BLOCK_SPAN_MS) return;
    lastBlock = now();
    playUiSfx("runeBlock");
  }, BLOCK_WAIT_MS);
}
