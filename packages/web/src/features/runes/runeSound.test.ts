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

test("quick switching is heard every time, one shimmer per switch", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  t.mock.timers.tick(50_000);
  const cues: SoundCue[] = [];
  t.mock.method(sfxPlayer, "play", (cue: SoundCue | string | undefined) => {
    cues.push(cue as SoundCue);
    return true;
  });
  t.mock.method(sfxPlayer, "ensureAudioReady", async () => true);
  t.mock.method(sfxPlayer, "preload", async () => undefined);
  const clock = t.mock.method(performance, "now", () => Date.now());
  // Four tab switches 250 ms apart, each rewriting the page (twice, as in development).
  for (let i = 0; i < 4; i++) {
    shimmerPage();
    shimmerPage();
    t.mock.timers.tick(250);
  }
  assert.deepEqual(
    cues.map((cue) => cue.key),
    Array(4).fill("common.ui.runePage"),
  );
  // Four quick block changes, 200 ms apart.
  for (let i = 0; i < 4; i++) {
    shimmerBlock();
    shimmerBlock();
    // The block's short wait runs out first (mocked timers jump to the end of a tick).
    t.mock.timers.tick(40);
    t.mock.timers.tick(160);
  }
  assert.equal(cues.filter((cue) => cue.key === "common.ui.runeBlock").length, 4);
  clock.mock.restore();
});
