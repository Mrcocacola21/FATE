import assert from "node:assert/strict";
import { test } from "node:test";
import { glowFromPixels } from "./artGlow";

const pixels = (...rgb: [number, number, number][]) => rgb.flatMap(([r, g, b]) => [r, g, b, 255]);

test("a blue figure on a dark backdrop glows blue", () => {
  const glow = glowFromPixels(pixels([10, 10, 12], [5, 5, 5], [40, 90, 220], [60, 120, 250]));
  const [r, g, b] = glow!.split(" ").map(Number);
  assert.ok(b === 255 && b > g && g > r, glow!);
});

test("greys alone give no colour", () => {
  assert.equal(glowFromPixels(pixels([120, 120, 120], [20, 20, 20])), null);
});
