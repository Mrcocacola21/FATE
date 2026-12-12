// Generates the vellum texture the pages, cards and buttons are printed on
// (src/assets/paper/vellum-shade.webp and vellum-light.webp). It is our own work, made here
// from noise, so it carries no third-party licence.
//
// A height map (soft cockling, pores and faint veins) is lit by an SVG distant light. Where the
// relief faces away from the light it becomes black shade, where it faces the light white
// highlight; each is kept as alpha over a flat colour, so either tile is almost pure alpha and
// compresses to a few tens of KB. The map is made periodic over a 3×3 field and the middle tile
// is cut out, so the tile is seamless although lighting reads its neighbours.
//
//   node packages/web/scripts/generate-paper-texture.mjs
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright-core";
import sharp from "sharp";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(webRoot, "src", "assets", "paper");

/** Tile size in CSS pixels. */
const T = 384;
/** How much of the full relief is kept in the tile; the stylesheet only ever lowers it. */
const STRENGTH = 0.45;
const ELEVATION = 55;

const noise = (freq, octaves, seed, name, type = "fractalNoise") => `
<feTurbulence type="${type}" baseFrequency="${freq}" numOctaves="${octaves}" seed="${seed}" stitchTiles="stitch" x="0" y="0" width="${T}" height="${T}" result="${name}0"/>
<feTile in="${name}0" x="0" y="0" width="${3 * T}" height="${3 * T}" result="${name}1"/>
<feColorMatrix in="${name}1" result="${name}" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0"/>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${3 * T}" height="${3 * T}">
<filter id="vellum" x="0" y="0" width="${3 * T}" height="${3 * T}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
  ${noise(0.012, 3, 2, "cockle")}
  ${noise(0.7, 1, 5, "pores")}
  ${noise("0.01 0.03", 2, 11, "veins", "turbulence")}
  <feComponentTransfer in="veins" result="vein"><feFuncA type="table" tableValues="1 0.2 0 0 0 0 0 0 0 0"/></feComponentTransfer>
  <feComposite in="cockle" in2="pores" operator="arithmetic" k2="1" k3="0.18" result="skin"/>
  <feComposite in="skin" in2="vein" operator="arithmetic" k2="1" k3="-0.1" result="height"/>
  <feDiffuseLighting in="height" surfaceScale="3.2" diffuseConstant="1" lighting-color="#fff">
    <feDistantLight azimuth="225" elevation="${ELEVATION}"/>
  </feDiffuseLighting>
</filter>
<rect width="${3 * T}" height="${3 * T}" filter="url(#vellum)"/>
</svg>`;

/** The browser to render with: PLAYWRIGHT_CHROMIUM, else an installed Edge or Chrome. */
async function launchBrowser() {
  if (process.env.PLAYWRIGHT_CHROMIUM)
    return chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM });
  for (const channel of ["msedge", "chrome", undefined]) {
    try {
      return await chromium.launch(channel ? { channel } : {});
    } catch {
      // Try the next browser.
    }
  }
  throw new Error("No Chromium found: set PLAYWRIGHT_CHROMIUM to a Chromium executable.");
}

const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  // The lit surface of the middle tile, one grey value per pixel.
  const lit = await page.evaluate(
    async ({ svg, T }) => {
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = T;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, -T, -T);
      const { data } = context.getImageData(0, 0, T, T);
      return Array.from({ length: T * T }, (_, index) => data[index * 4]);
    },
    { svg, T },
  );
  // A flat surface lit from this elevation: neither shade nor highlight.
  const flat = Math.sin((ELEVATION * Math.PI) / 180) * 255;
  const shade = Buffer.alloc(T * T * 4);
  const light = Buffer.alloc(T * T * 4);
  lit.forEach((value, index) => {
    const amount = Math.min(255, Math.round(Math.abs(value - flat) * 3 * STRENGTH));
    light.fill(255, index * 4, index * 4 + 3);
    if (value < flat) shade[index * 4 + 3] = amount;
    else light[index * 4 + 3] = amount;
  });
  await mkdir(outDir, { recursive: true });
  for (const [name, pixels] of [
    ["vellum-shade.webp", shade],
    ["vellum-light.webp", light],
  ]) {
    const file = path.join(outDir, name);
    const info = await sharp(pixels, { raw: { width: T, height: T, channels: 4 } })
      .webp({ quality: 70, alphaQuality: 70, effort: 6 })
      .toFile(file);
    console.log(`${path.relative(webRoot, file)}: ${T}×${T}, ${(info.size / 1024).toFixed(1)} KB`);
  }
} finally {
  await browser.close();
}
