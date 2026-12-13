import type { CSSProperties } from "react";

/**
 * Where each portrait's face is: x and y of its centre and its height, in percent of the painting.
 * The small token closes in on that face, whatever the pose of the half-length painting.
 */
const FACES: Record<string, readonly [x: number, y: number, height: number]> = {
  artemida: [44, 23, 11],
  asgore: [45, 21, 14],
  chicken: [35, 25, 30],
  chikatilo: [50, 16, 14],
  donKihote: [52, 20, 9],
  duolingo: [50, 22, 28],
  "duolingo-berserker": [62, 17, 25],
  elCidCompeador: [50, 13, 14],
  falseTrailToken: [50, 16, 14],
  femto: [50, 15, 18],
  frisk: [48, 31, 17],
  genghisKhan: [50, 24, 15],
  "grand-kaiser": [46, 36, 18],
  griffith: [42, 26, 14],
  grozny: [50, 25, 24],
  guts: [50, 27, 20],
  hassan: [48, 18, 16],
  jackRipper: [47, 27, 18],
  jebe: [45, 30, 11],
  kaladin: [45, 14, 13],
  kaneki: [52, 32, 22],
  "kaneki-centipede": [48, 33, 16],
  lechy: [50, 20, 22],
  loki: [56, 28, 16],
  luche: [55, 26, 16],
  mettaton: [42, 18, 20],
  odin: [48, 25, 15],
  papyrus: [49, 20, 20],
  riverPerson: [50, 17, 18],
  sans: [45, 31, 25],
  undyne: [50, 23, 15],
  "undyne-undying": [52, 33, 15],
  "engineering-miracle": [51, 31, 13],
  "frisk-genocide": [50, 42, 28],
  "guts-berserk": [40, 29, 20],
  "mettaton-ex": [43, 23, 15],
  "mettaton-neo": [47, 16, 12],
  "papyrus-unbeliever": [52, 29, 17],
  "sans-unbeliever": [56, 27, 21],
  vladTepes: [48, 28, 14],
  zoro: [57, 20, 14],
};
const DEFAULT_FACE = [50, 22, 16] as const;

/** Paintings are 4:5, tokens 34x40: covered by width, the painting runs this many token heights. */
const PAINTING_HEIGHT = (1.25 * 34) / 40;
/** The face fills about a quarter of the token, with the shoulders below it. */
const FACE_SHARE = 0.24;
/** Where the face sits, from the token's top: a little above the middle, leaving room for the shoulders. */
const FACE_LEVEL = 0.4;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

/**
 * Scales the painting about the one point that brings the face to its place in the token, held back
 * at the edges so the painting always covers the token.
 */
export function portraitTokenStyle(heroId: string): CSSProperties {
  const [x, y, height] = FACES[heroId] ?? DEFAULT_FACE;
  const zoom = clamp(FACE_SHARE / ((height / 100) * PAINTING_HEIGHT), 1.01, 2);
  const origin = (face: number, target: number) => (target - zoom * face) / (1 - zoom);
  const lowest = Math.min(1, (zoom * PAINTING_HEIGHT - 1) / (zoom - 1));
  return {
    objectPosition: "50% 0%",
    transformOrigin: `${percent(clamp(origin(x / 100, 0.5), 0, 1))} ${percent(
      clamp(origin((y / 100) * PAINTING_HEIGHT, FACE_LEVEL), 0, lowest),
    )}`,
    transform: `scale(${zoom.toFixed(3)})`,
  };
}
