import assert from "node:assert/strict";
import { test } from "node:test";
import { clampBoardCamera, createBoardTilt, projectBoardPoint } from "./boardTilt";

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

test("an unturned camera keeps the plain tilt", () => {
  const plain = createBoardTilt(600);
  const camera = createBoardTilt(600, { yaw: 0, pitch: 42 });
  assert.equal(camera.fit, plain.fit);
});

test("a board turned half round draws the far corner where the near one was", () => {
  const ahead = createBoardTilt(600);
  const behind = createBoardTilt(600, { yaw: 180, pitch: 42 });
  const near = projectBoardPoint(ahead, 0, 600);
  const turned = projectBoardPoint(behind, 600, 0);
  assert.ok(Math.abs(near.x - turned.x) < 1e-6 && Math.abs(near.y - turned.y) < 1e-6);
});

test("a board turned on the table never spills out of its box", () => {
  for (const yaw of [15, 45, 90, 135, -60]) {
    const tilt = createBoardTilt(600, { yaw, pitch: 64 });
    for (const [x, y] of [
      [0, 0],
      [600, 0],
      [0, 600],
      [600, 600],
    ]) {
      const p = projectBoardPoint(tilt, x, y);
      assert.ok(
        p.x >= -1e-6 && p.x <= 600 + 1e-6 && p.y >= -1e-6 && p.y <= 600 + 1e-6,
        `${yaw}: ${p.x},${p.y}`,
      );
    }
  }
});

test("the camera wraps its turn and holds its pitch in range", () => {
  assert.deepEqual(clampBoardCamera({ yaw: 270, pitch: 90 }), { yaw: -90, pitch: 64 });
  assert.deepEqual(clampBoardCamera({ yaw: -180, pitch: 5 }), { yaw: 180, pitch: 18 });
});
