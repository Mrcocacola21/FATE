// Draws the FATE mouse cursors and writes them to public/cursors as PNG at 32 px and 64 px (@2x).
// The art is a gilt arrowhead with a crystal set in it; the state shows in the crystal and in
// gilt corners like the ones on the Grimoire panels, never in a pasted-on badge. Over something to
// press it lights up: brighter metal, a blazing crystal and a warm glow around it.
// Run: npm run -w web generate:cursors
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import sharp from "sharp";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(webRoot, "public", "cursors");

const INK = "#160b04";
// The arrowhead in a 64-unit box with its tip at (4, 4); every arrow state is moved by ARROW_SHIFT
// so the tip (the hotspot) stays at the same place, with room for the hover corner around it.
const OUTER = [
  [4, 4],
  [41, 14],
  [46, 27],
  [27, 46],
  [14, 41],
];
const ARROW_SHIFT = 6;
const inset = (points, factor, [cx, cy]) =>
  points.map(([x, y]) => [cx + (x - cx) * factor, cy + (y - cy) * factor]);
const INNER = inset(OUTER, 0.56, [25, 25]).map(([x, y], i) =>
  i === 0 ? [x + 1.5, y + 1.5] : [x, y],
);
const pts = (list) => list.map((p) => p.map((v) => v.toFixed(2)).join(" ")).join(" L");
const poly = (list) => `M${pts(list)}Z`;

// Light to dark.
const METAL = {
  gold: ["#fff6cf", "#f4d27a", "#d9a446", "#9a6618", "#5a3608"],
  bright: ["#ffffff", "#fff3c0", "#ffd05a", "#d48a1c", "#8a520a"],
  iron: ["#d9d6d0", "#a8a39b", "#7d776f", "#4f4a44", "#2b2724"],
};
const GEM = {
  amber: ["#fff3c2", "#ffb347", "#e0621b", "#8f2a0c", "#4a1206"],
  blaze: ["#ffffff", "#fff1a0", "#ffb02e", "#d0560f", "#6a1f06"],
  dead: ["#8a8580", "#5c5752", "#3d3935", "#26231f", "#141210"],
  blood: ["#ffd0d6", "#ff5a6e", "#c8162e", "#7a0716", "#3a020a"],
};

const shadowFilter = `<defs><filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.5"/></filter><filter id="halo" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>`;

export function arrowhead(metal, gem, { crack = false, halo = null, rays = false } = {}) {
  const m = METAL[metal];
  const g = GEM[gem];
  let s = `<path d="${poly(OUTER)}" transform="translate(2.5 3.5)" fill="#000" opacity=".5" filter="url(#shadow)"/>`;
  // A glow around the whole silhouette: warm enough to show on parchment, bright on the dark.
  if (halo) {
    s += `<path d="${poly(OUTER)}" fill="${halo}" stroke="${halo}" stroke-width="7" stroke-linejoin="round" opacity=".95" filter="url(#halo)"/>`;
  }
  s += `<path d="${poly(OUTER)}" fill="${INK}" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>`;
  // The frame: one facet per edge, lit from the top left.
  const frameShade = [m[0], m[2], m[3], m[4], m[1]];
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    s += `<path d="${poly([OUTER[i], OUTER[j], INNER[j], INNER[i]])}" fill="${frameShade[i]}"/>`;
  }
  for (let i = 0; i < 5; i++) {
    s += `<path d="M${pts([OUTER[i], INNER[i]])}" stroke="${m[0]}" stroke-opacity=".5" stroke-width=".7"/>`;
  }
  s += `<path d="M${pts([OUTER[4], OUTER[0], OUTER[1]])}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1" stroke-linejoin="round"/>`;
  // The crystal: facets around a core.
  const core = [
    INNER.reduce((sum, p) => sum + p[0], 0) / 5 - 2,
    INNER.reduce((sum, p) => sum + p[1], 0) / 5 - 2,
  ];
  const gemShade = [g[1], g[2], g[3], g[4], g[2]];
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    s += `<path d="${poly([INNER[i], INNER[j], core])}" fill="${gemShade[i]}" stroke="${g[4]}" stroke-width=".5"/>`;
  }
  s += `<path d="${poly([INNER[0], core, INNER[4]])}" fill="${g[0]}" opacity=".55"/>`;
  s += `<circle cx="${core[0] - 2}" cy="${core[1] - 2}" r="1.5" fill="#fff" opacity="${gem === "dead" ? 0.2 : 0.9}"/>`;
  if (crack) {
    const [cx, cy] = core;
    s += `<path d="M${INNER[0][0] + 2} ${INNER[0][1] + 3}L${cx} ${cy}L${cx + 3} ${cy + 6}L${INNER[2][0] - 2} ${INNER[2][1]}M${cx} ${cy}L${cx - 4} ${cy + 7}" fill="none" stroke="#000" stroke-width="1.3" stroke-linejoin="round"/>`;
  }
  s += `<path d="${poly(OUTER)}" fill="none" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`;
  if (rays) {
    // Light breaking out of the crystal through the frame.
    const [cx, cy] = core;
    const ray = (a, len, w) => {
      const x = cx + Math.cos(a) * len,
        y = cy + Math.sin(a) * len;
      return `<path d="M${cx} ${cy}L${x.toFixed(2)} ${y.toFixed(2)}" stroke="#fffbe0" stroke-width="${w}" stroke-linecap="round" opacity=".9"/>`;
    };
    s +=
      ray(-2.6, 14, 1.4) +
      ray(-1.05, 14, 1.4) +
      ray(0.5, 13, 1.2) +
      ray(2.1, 13, 1.2) +
      ray(-1.85, 10, 1) +
      ray(-0.3, 10, 1);
    s += `<circle cx="${cx}" cy="${cy}" r="3.2" fill="#fffbe6"/>`;
  }
  return s;
}

/** Gilt corners, like the ones on the Grimoire panels: the first `count` of top-left, top-right, bottom-right, bottom-left. */
export function corners(cx, cy, r, color, count, len) {
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]
    .slice(0, count)
    .map(([sx, sy]) => {
      const x = cx + sx * r;
      const y = cy + sy * r;
      const d = `M${x} ${y - sy * len}L${x} ${y}L${x - sx * len} ${y}`;
      return `<path d="${d}" fill="none" stroke="${INK}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join("");
}

function textBar() {
  const m = METAL.gold;
  const g = GEM.amber;
  const bar = "M24 8H40L35 13V51L40 56H24L29 51V13Z";
  return `<path d="${bar}" transform="translate(2.5 3)" fill="#000" opacity=".5" filter="url(#shadow)"/>
<path d="${bar}" fill="${INK}" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>
<path d="M24 8H32V56H24L29 51V13Z" fill="${m[1]}"/><path d="M32 8H40L35 13V51L40 56H32Z" fill="${m[3]}"/>
<path d="M29 13H35M29 51H35" stroke="${m[0]}" stroke-width=".8"/>
<path d="M32 24L36 32L32 40L28 32Z" fill="${g[2]}" stroke="${INK}" stroke-width="1"/><path d="M32 24L28 32L32 32Z" fill="${g[1]}"/><path d="M32 40L36 32L32 32Z" fill="${g[3]}"/>
<path d="M25.5 9.5L30 13.5V50" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width=".9"/>`;
}

export const shifted = (body) =>
  `<g transform="translate(${ARROW_SHIFT} ${ARROW_SHIFT})">${body}</g>`;
const tip = 4 + ARROW_SHIFT;

// Hotspots are in 64-unit art; the CSS gives them at 32 px (halved).
export const CURSORS = {
  default: { art: shifted(arrowhead("gold", "amber")), hotspot: [tip, tip] },
  // The metal brightens, the crystal blazes white-gold and a warm glow rings the whole arrowhead,
  // orange enough to stand out on the parchment pages as well as on the dark ones.
  pointer: { art: shifted(arrowhead("bright", "blaze", { halo: "#ff7a1a" })), hotspot: [tip, tip] },
  text: { art: textBar(), hotspot: [32, 32] },
  "not-allowed": { art: shifted(arrowhead("iron", "dead", { crack: true })), hotspot: [tip, tip] },
  target: {
    art:
      `<g transform="translate(13 13) scale(.78)">${arrowhead("gold", "blood")}</g>` +
      corners(16, 16, 12, "#ff8090", 4, 7),
    hotspot: [16, 16],
  },
};

export const svg = (art) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${shadowFilter}${art}</svg>`;

const runDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly) await writeCursors();

async function writeCursors() {
  await mkdir(outDir, { recursive: true });
  for (const [name, { art }] of Object.entries(CURSORS)) {
    const source = Buffer.from(svg(art));
    for (const [suffix, size] of [
      ["", 32],
      ["@2x", 64],
    ]) {
      const png = await sharp(source, { density: 72 * (size / 64) * 4 })
        .resize(size, size)
        .png({ compressionLevel: 9 })
        .toBuffer();
      await writeFile(resolve(outDir, `${name}${suffix}.png`), png);
    }
  }
  console.log(
    Object.entries(CURSORS)
      .map(([name, { hotspot }]) => `${name}: hotspot ${hotspot[0] / 2} ${hotspot[1] / 2} at 32 px`)
      .join("\n"),
  );
}
