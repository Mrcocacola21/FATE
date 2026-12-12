import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { SOUND_REGISTRY } from "../assets/sfx/registry";
import { sfxPlayer } from "../features/sfx/sfxPlayer";
import { playUiSfx } from "../features/sfx/uiSfx";
import type { SoundCue } from "../features/sfx/sfxTypes";
import { dustAmount, INTERACTIVE_SELECTOR, isEmptyClickTarget } from "./emptyClickDust";

/** A stand-in element: `closest` answers from the selectors its ancestors would match. */
const element = (matches: string[], tagName = "DIV") => ({
  tagName,
  closest: (selector: string) => {
    const parts = selector.split(",");
    return matches.some((match) => parts.includes(match)) ? {} : null;
  },
});

test("only a click on nothing interactive counts as an empty click", () => {
  assert.equal(isEmptyClickTarget(element([])), true, "plain page space");
  assert.equal(isEmptyClickTarget(element(["button"])), false, "a button or something inside one");
  assert.equal(isEmptyClickTarget(element(["a[href]"])), false, "a link");
  assert.equal(isEmptyClickTarget(element(["input"])), false, "a field");
  assert.equal(isEmptyClickTarget(element(["[role='button']"])), false, "a custom control");
  assert.equal(isEmptyClickTarget(element([".battlefield-frame"])), false, "the battlefield");
  assert.equal(isEmptyClickTarget(element([".shell-sidebar"])), false, "the sidebar");
  assert.equal(isEmptyClickTarget(element(["[data-no-empty-click]"])), false, "an opt-out");
  assert.equal(isEmptyClickTarget(element([], "HTML")), false, "the root, hit by the scrollbar");
  assert.equal(isEmptyClickTarget(null), false);
  assert.equal(isEmptyClickTarget({}), false, "not an element");
  for (const needed of [
    "textarea",
    "select",
    "label",
    "summary",
    "[tabindex]:not([tabindex='-1'])",
  ]) {
    assert(INTERACTIVE_SELECTOR.split(",").includes(needed), `${needed} is left alone`);
  }
});

test("the dust follows the effects setting", () => {
  assert.deepEqual(dustAmount("off"), { motes: 0, glints: 0 });
  assert.deepEqual(dustAmount("light"), { motes: 8, glints: 0 });
  const full = dustAmount("full");
  assert(full.motes > dustAmount("light").motes && full.glints > 0);
  assert(full.motes <= 24, "a click stays cheap");
});

test("the whisper is a short interface cue of its own, made here and kept beside its note", (t) => {
  const definition = SOUND_REGISTRY["common.ui.pageWhisper"];
  assert.equal(definition.category, "ui", "it follows the interface volume and mute");
  assert(definition.gain <= 0.4, "it stays soft");
  const file = fileURLToPath(
    new URL("../assets/sfx/common/ui/parchmentWhisper.wav", import.meta.url),
  );
  assert(existsSync(file));
  assert(existsSync(file.replace(/\.wav$/, ".license.txt")), "its origin is written down");

  t.mock.timers.enable({ apis: ["Date"] });
  t.mock.timers.tick(5000);
  const cues: SoundCue[] = [];
  t.mock.method(sfxPlayer, "play", (cue: SoundCue | string | undefined) => {
    cues.push(cue as SoundCue);
    return true;
  });
  t.mock.method(sfxPlayer, "ensureAudioReady", async () => true);
  t.mock.method(sfxPlayer, "preload", async () => undefined);
  playUiSfx("pageWhisper");
  playUiSfx("pageWhisper");
  assert.equal(cues.length, 1, "a flurry of clicks does not stack whispers");
  assert.equal(cues[0].key, "common.ui.pageWhisper");
});
