import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_BUNDLE,
  PAGE_TURN_MS,
  bundleBetween,
  bundleEdge,
  foldAt,
  foldPolygon,
  foldReach,
  progressAtReach,
  leafGoneAt,
  liftedCorner,
  mirrorMatrix,
  riffleBetween,
  turnDirection,
  turnDuration,
} from "./pageTurn";

const W = 800;
const H = 600;
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;

test("the corner starts at the top left, dips down first and ends past the bottom right", () => {
  const start = liftedCorner(W, H, 0);
  // Barely lifted: a few pixels from the corner.
  assert.ok(Math.hypot(start[0], start[1]) < 5);
  const early = liftedCorner(W, H, 0.25);
  assert.ok(early[1] > 0 && early[0] > 0, "moves down and to the right");
  const end = liftedCorner(W, H, 1);
  assert.ok(end[0] > W && end[1] > H, "ends beyond the bottom right");
});

test("a flat page keeps everything; a finished turn leaves nothing behind", () => {
  const atStart = foldPolygon(W, H, foldAt(W, H, 0), "page");
  assert.equal(atStart.length >= 4, true);
  assert.equal(foldPolygon(W, H, foldAt(W, H, 0), "flap").length <= 3, true);
  assert.equal(foldPolygon(W, H, foldAt(W, H, 1), "page").length, 0);
});

test("halfway, the top-left corner is on the flap and the bottom-right stays on the page", () => {
  const fold = foldAt(W, H, 0.4);
  const side = ([x, y]: readonly [number, number]) =>
    (x - fold.mid[0]) * fold.normal[0] + (y - fold.mid[1]) * fold.normal[1];
  assert.ok(side([0, 0]) < 0);
  assert.ok(side([W, H]) > 0);
  const flap = foldPolygon(W, H, fold, "flap");
  assert.ok(flap.some(([x, y]) => x === 0 && y === 0));
});

test("mirroring across the fold sends the page corner onto the lifted corner", () => {
  for (const progress of [0.1, 0.5, 0.8]) {
    const fold = foldAt(W, H, progress);
    const [a, b, c, d, e, f] = mirrorMatrix(fold);
    const mirrored = [a * 0 + c * 0 + e, b * 0 + d * 0 + f];
    const lifted = liftedCorner(W, H, progress);
    assert.ok(close(mirrored[0], lifted[0]) && close(mirrored[1], lifted[1]), `at ${progress}`);
  }
});

test("going up the menu turns back; down, unknown or outside the menu turns forward", () => {
  assert.equal(turnDirection(3, 1), "backward");
  assert.equal(turnDirection(1, 3), "forward");
  assert.equal(turnDirection(-1, 2), "forward");
  assert.equal(turnDirection(2, -1), "forward");
});

test("a jump riffles through the sections in between, at most three, nearest the target last", () => {
  assert.deepEqual(riffleBetween(0, 1), []);
  assert.deepEqual(riffleBetween(0, 3), [1, 2]);
  assert.deepEqual(riffleBetween(4, 1), [3, 2]);
  assert.deepEqual(riffleBetween(0, 6), [3, 4, 5]);
  assert.deepEqual(riffleBetween(6, 0), [3, 2, 1]);
  assert.deepEqual(riffleBetween(-1, 4), []);
});

test("a jump takes the sections between as a bundle inside one leaf, a little slower", () => {
  assert.equal(bundleBetween(0, 1), 0);
  assert.equal(bundleBetween(0, 3), 2);
  assert.equal(bundleBetween(8, 1), MAX_BUNDLE);
  assert.equal(bundleBetween(-1, 9), 0);
  assert.equal(turnDuration(0), PAGE_TURN_MS);
  assert.ok(turnDuration(2) > PAGE_TURN_MS && turnDuration(MAX_BUNDLE) < 1000);
});

test("the bundle shows in the leaf's edge, one line of page edge for each page in it", () => {
  const lines = (bundle: number) => bundleEdge(bundle).split(/,(?![^(]*\))/).length;
  assert.equal(lines(3) - lines(0), 6);
  assert.match(bundleEdge(0), /^inset 0 0 0 1px /);
  assert.match(bundleEdge(2), /^inset 0 0 0 1.5px .*, inset 0 0 0 8px rgb\(0 0 0/);
});

test("a dog-eared leaf starts its turn from the ear and lies back into it", () => {
  const corner = { origin: [9, 0] as const, ear: 24 };
  // At rest the lifted corner sits where the ear lays it: one ear-depth right of and below the corner.
  const [x, y] = liftedCorner(W, H, 0, corner);
  assert.ok(Math.abs(x - 33) < 1 && Math.abs(y - 24) < 1, `lifted corner ${x},${y}`);
  // The flap is the ear's triangle: the corner and the two points an ear-depth along each edge.
  const flap = foldPolygon(W, H, foldAt(W, H, 0, corner), "flap", corner.origin);
  assert.equal(flap.length, 3);
  for (const [px, py] of flap)
    assert.ok(px >= 9 - 0.01 && px <= 34 && py >= 0 && py <= 25, `${px},${py}`);
  // Nothing left of the leaf (the block of pages) is ever part of the turning sheet.
  for (const progress of [0, 0.3, 0.7]) {
    for (const part of ["page", "flap"] as const)
      for (const [px] of foldPolygon(W, H, foldAt(W, H, progress, corner), part, corner.origin))
        assert.ok(px >= 9 - 0.01);
  }
});

test("a leaf turning back starts at the edge of view, not out of sight", () => {
  const corner = { origin: [9, 0] as const, ear: 24 };
  const gone = leafGoneAt(W, H, corner);
  assert.ok(gone > 0.3 && gone < 0.9, `gone at ${gone}`);
  const page = (progress: number) =>
    foldPolygon(W, H, foldAt(W, H, progress, corner), "page", corner.origin);
  // Just before it is gone, a sliver of the leaf is still on the page; just after, nothing.
  assert.ok(page(gone * 0.98).length > 0);
  assert.equal(page(Math.min(1, gone + 0.01)).length, 0);
});

test("the fold's reach from the corner only grows, and maps back to its progress", () => {
  const corner = { origin: [9, 0] as const, ear: 24 };
  let last = -1;
  for (let progress = 0; progress <= 1; progress += 0.05) {
    const reach = foldReach(W, H, progress, corner);
    assert.ok(reach > last);
    last = reach;
    assert.ok(Math.abs(progressAtReach(W, H, reach, corner) - progress) < 1e-4);
  }
});
