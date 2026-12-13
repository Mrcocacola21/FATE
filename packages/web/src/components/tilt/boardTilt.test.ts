import assert from "node:assert/strict";
import { test } from "node:test";
import { createBoardTilt, projectBoardPoint } from "./boardTilt";

test("the centre of the board stays put", () => {
  const tilt = createBoardTilt(600);
  const point = projectBoardPoint(tilt, 300, 300);
  assert.equal(point.x, 300);
  assert.equal(point.y, 300);
  assert.equal(point.scale, tilt.fit);
});

test("the far edge recedes and the near edge never spills past the board", () => {
  const tilt = createBoardTilt(600);
  const far = projectBoardPoint(tilt, 0, 0);
  const near = projectBoardPoint(tilt, 0, 600);
  assert.ok(far.scale < near.scale);
  assert.ok(far.y > 0 && near.y < 600);
  assert.ok(Math.abs(near.x) < 1e-9, `near corner at ${near.x}`);
  assert.ok(far.x > 0);
});

test("rows further back are drawn higher up", () => {
  const tilt = createBoardTilt(500);
  const ys = [50, 150, 250, 350, 450].map((y) => projectBoardPoint(tilt, 250, y).y);
  for (let i = 1; i < ys.length; i += 1) assert.ok(ys[i] > ys[i - 1]);
});
