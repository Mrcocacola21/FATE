import assert from "node:assert/strict";
import { test } from "node:test";
import { VOID_CLICKS, isVoidClick, nextVoidRun } from "./secrets";

/** A stand-in element: `pressable` is what `closest` finds above it. */
const at = (pressable: boolean) => ({ closest: () => (pressable ? {} : null) });

test("a click on bare page counts, a click on anything pressable does not", () => {
  assert.equal(isVoidClick(at(false)), true);
  assert.equal(isVoidClick(at(true)), false);
  assert.equal(isVoidClick(null), false);
});

test("the run of void clicks grows and a pressed button starts it over", () => {
  let run = 0;
  for (let index = 0; index < VOID_CLICKS - 1; index += 1) run = nextVoidRun(run, at(false));
  assert.equal(run, VOID_CLICKS - 1);
  run = nextVoidRun(run, at(true));
  assert.equal(run, 0);
  run = nextVoidRun(run, at(false));
  assert.equal(run, 1);
});
