import assert from "node:assert/strict";
import test from "node:test";
import {
  createReplayPlayer,
  replayPlayerReducer as reduce,
  replayStepDelayMs,
  type ReplayPlayerState,
} from "./player";

const at = (index: number, extra: Partial<ReplayPlayerState> = {}) => ({
  ...createReplayPlayer(10, index),
  ...extra,
});

test("play starts from the current position and pause stops it", () => {
  const playing = reduce(at(3), { type: "play" });
  assert.equal(playing.playing, true);
  assert.equal(playing.index, 3);
  assert.equal(reduce(playing, { type: "pause" }).playing, false);
  assert.equal(reduce(playing, { type: "toggle" }).playing, false);
  assert.equal(reduce(at(3), { type: "toggle" }).playing, true);
  // Idempotent: pausing a paused player changes nothing.
  const paused = at(3);
  assert.equal(reduce(paused, { type: "pause" }), paused);
});

test("play at the end watches again from the start", () => {
  const replay = reduce(at(10), { type: "play" });
  assert.equal(replay.index, 0);
  assert.equal(replay.playing, true);
  assert.equal(replay.arrival, "seek");
  // A match with a single position has nothing to play.
  assert.equal(reduce(createReplayPlayer(0), { type: "play" }).playing, false);
});

test("advance moves one step while playing and stops on the final position", () => {
  let state = reduce(at(8), { type: "play" });
  state = reduce(state, { type: "advance" });
  assert.deepEqual([state.index, state.arrival, state.playing], [9, "step", true]);
  state = reduce(state, { type: "advance" });
  assert.deepEqual([state.index, state.playing], [10, false]);
  // A late clock tick after pausing never moves the position.
  assert.equal(reduce(at(4), { type: "advance" }).index, 4);
});

test("seek jumps without playing the skipped events and keeps playing state", () => {
  const playing = reduce(at(2), { type: "play" });
  const sought = reduce(playing, { type: "seek", index: 7 });
  assert.deepEqual([sought.index, sought.arrival, sought.playing], [7, "seek", true]);
  assert.equal(sought.generation, playing.generation + 1);
  assert.equal(reduce(at(2), { type: "seek", index: 99 }).index, 10);
  assert.equal(reduce(at(2), { type: "seek", index: -5 }).index, 0);
  // Seeking to where it stands is no jump at all.
  const same = at(2);
  assert.equal(reduce(same, { type: "seek", index: 2 }), same);
});

test("stepping pauses; forward plays the step, back only shows the position", () => {
  const playing = reduce(at(5), { type: "play" });
  const forward = reduce(playing, { type: "step", delta: 1 });
  assert.deepEqual([forward.index, forward.arrival, forward.playing], [6, "step", false]);
  const back = reduce(playing, { type: "step", delta: -1 });
  assert.deepEqual([back.index, back.arrival, back.playing], [4, "seek", false]);
  assert.equal(reduce(at(10), { type: "step", delta: 1 }).index, 10);
  assert.equal(reduce(at(0), { type: "step", delta: -1 }).index, 0);
});

test("speed takes only the offered values and scales the rest between steps", () => {
  assert.equal(reduce(at(0), { type: "speed", speed: 4 }).speed, 4);
  const state = at(0);
  assert.equal(reduce(state, { type: "speed", speed: 3 as never }), state);
  assert.equal(replayStepDelayMs(1, "battle"), 700);
  assert.equal(replayStepDelayMs(2, "battle"), 350);
  assert.equal(replayStepDelayMs(0.5, "draft"), 3000);
  assert.ok(replayStepDelayMs(4, "quiet") < replayStepDelayMs(1, "quiet"));
});

test("an outside position change is a jump, not a step", () => {
  const synced = reduce(at(1), { type: "sync", index: 2 });
  assert.equal(synced.arrival, "seek");
});
