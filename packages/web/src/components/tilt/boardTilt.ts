/**
 * The optional 2.5D battlefield: the board plane leans back like a table seen from a chair,
 * and each figure stands on it as an upright hologram. The plane is drawn with a CSS
 * transform; the holograms live in a flat layer above it and are placed by projecting
 * their cell through the same transform, so nothing upright inherits the tilt.
 */

export const BOARD_TILT_DEGREES = 42;
/** Perspective distance as a multiple of the board's side: the same look at every zoom. */
const PERSPECTIVE_PER_SIDE = 2.4;

export type BoardTilt = {
  /** Board side in px (labels included): the plane rotates about its centre. */
  side: number;
  perspective: number;
  radians: number;
  /** Shrinks the plane so its near edge, which grows toward the viewer, keeps the board's width. */
  fit: number;
};

export function createBoardTilt(side: number, degrees = BOARD_TILT_DEGREES): BoardTilt {
  const radians = (degrees * Math.PI) / 180;
  const perspective = side * PERSPECTIVE_PER_SIDE;
  const fit = perspective / (perspective + (side / 2) * Math.sin(radians));
  return { side, perspective, radians, fit };
}

/** The transform for the plane; its origin must be the centre. */
export function boardTiltTransform(tilt: BoardTilt): string {
  const degrees = (tilt.radians * 180) / Math.PI;
  return `perspective(${tilt.perspective}px) rotateX(${degrees.toFixed(2)}deg) scale(${tilt.fit.toFixed(4)})`;
}

/**
 * Where a point of the flat board (px from its top-left corner) ends up on screen, in the same
 * box, and how much bigger or smaller things standing there look.
 */
export function projectBoardPoint(
  tilt: BoardTilt,
  x: number,
  y: number,
): { x: number; y: number; scale: number } {
  const half = tilt.side / 2;
  const dx = (x - half) * tilt.fit;
  const dy = (y - half) * tilt.fit;
  const depth = dy * Math.sin(tilt.radians);
  const perspectiveScale = tilt.perspective / (tilt.perspective - depth);
  return {
    x: half + dx * perspectiveScale,
    y: half + dy * Math.cos(tilt.radians) * perspectiveScale,
    scale: tilt.fit * perspectiveScale,
  };
}
