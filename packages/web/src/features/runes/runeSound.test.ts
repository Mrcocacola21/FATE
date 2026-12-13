import assert from "node:assert/strict";
import test from "node:test";
import { sfxPlayer } from "../sfx/sfxPlayer";
import type { SoundCue } from "../sfx/sfxTypes";
import { shimmerBlock, shimmerPage } from "./runeSound";

test("a page and its blocks changing together shimmer once, as a page", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  t.mock.timers.tick(10_000);
  const cues: SoundCue[] = [];
  t.mock.method(sfxPlayer, "play", (cue: SoundCue | string | undefined) => {
    cues.push(cue as SoundCue);
    return true;
  });
  t.mock.method(sfxPlayer, "ensureAudioReady", async () => true);
  t.mock.method(sfxPlayer, "preload", async () => undefined);
  const clock = t.mock.method(performance, "now", () => Date.now());

  // A block's effect runs first, then the page's, in the same moment.
  shimmerBlock();
  shimmerPage();
  shimmerPage();
  t.mock.timers.tick(100);
  assert.deepEqual(
    cues.map((cue) => cue.key),
    ["common.ui.runePage"],
  );

  // Later a block comes apart and gathers again: one lighter shimmer.
  t.mock.timers.tick(2_000);
  shimmerBlock();
  shimmerBlock();
  t.mock.timers.tick(100);
  shimmerBlock();
  t.mock.timers.tick(100);
  assert.deepEqual(
    cues.map((cue) => cue.key),
    ["common.ui.runePage", "common.ui.runeBlock"],
  );
  clock.mock.restore();
});
