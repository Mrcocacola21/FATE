/**
 * The optional 2.5D battlefield: the board plane leans back like a table seen from a chair,
 * and each figure stands on it as an upright hologram. The plane is drawn with a CSS
 * transform; the holograms live in a flat layer above it and are placed by projecting
 * their cell through the same transform, so nothing upright inherits the tilt.
 *
 * The camera can walk round the table (yaw) and look down more or less steeply (pitch).
 */

export const BOARD_TILT_DEGREES = 42;
/** How steeply the camera may look down: from almost along the table to almost overhead. */
export const BOARD_PITCH_RANGE = [18, 64] as const;
/** Perspective distance as a multiple of the board's side: the same look at every zoom. */
const PERSPECTIVE_PER_SIDE = 2.4;

/** Where the camera stands, in degrees: turned round the table, and looking down. */
export type BoardCamera = { yaw: number; pitch: number };
export const DEFAULT_BOARD_CAMERA: BoardCamera = { yaw: 0, pitch: BOARD_TILT_DEGREES };

/** Yaw wrapped into (-180, 180], pitch held inside its range. */
export function clampBoardCamera(camera: BoardCamera): BoardCamera {
  const yaw = Number.isFinite(camera.yaw) ? camera.yaw : 0;
  const pitch = Number.isFinite(camera.pitch) ? camera.pitch : BOARD_TILT_DEGREES;
  let wrapped = ((((yaw + 180) % 360) + 360) % 360) - 180;
  if (wrapped === -180) wrapped = 180;
  return {
    yaw: wrapped,
    pitch: Math.min(BOARD_PITCH_RANGE[1], Math.max(BOARD_PITCH_RANGE[0], pitch)),
  };
}

export type BoardTilt = {
  /** Board side in px (labels included): the plane turns about its centre. */
  side: number;
  perspective: number;
  /** Pitch: how far the plane leans back. */
  radians: number;
  /** Yaw: how far the plane is turned on the table. */
  turn: number;
  /** Shrinks the plane so its near edge, which grows toward the viewer, keeps the board's width. */
  fit: number;
};

export function createBoardTilt(
  side: number,
  camera: BoardCamera | number = DEFAULT_BOARD_CAMERA,
): BoardTilt {
  const { yaw, pitch } = clampBoardCamera(
    typeof camera === "number" ? { yaw: 0, pitch: camera } : camera,
  );
  const radians = (pitch * Math.PI) / 180;
  const turn = (yaw * Math.PI) / 180;
  const perspective = side * PERSPECTIVE_PER_SIDE;
  // A square turned on the table reaches further: by this much at 45 degrees (√2).
  const reach = Math.abs(Math.cos(turn)) + Math.abs(Math.sin(turn));
  const fit = perspective / (perspective + (side / 2) * reach * Math.sin(radians)) / reach;
  return { side, perspective, radians, turn, fit };
}

/** The transform for the plane; its origin must be the centre. */
export function boardTiltTransform(tilt: BoardTilt): string {
  const pitch = (tilt.radians * 180) / Math.PI;
  const yaw = (tilt.turn * 180) / Math.PI;
  return `perspective(${tilt.perspective}px) rotateX(${pitch.toFixed(2)}deg) rotateZ(${yaw.toFixed(2)}deg) scale(${tilt.fit.toFixed(4)})`;
}

/** The turn of the plane in degrees, for things on it that keep facing the viewer. */
export const boardTiltYaw = (tilt: BoardTilt) => (tilt.turn * 180) / Math.PI;

/** The direction on the flat board that points at the viewer, as a unit vector. */
export function towardViewer(tilt: BoardTilt): { x: number; y: number } {
  return { x: Math.sin(tilt.turn), y: Math.cos(tilt.turn) };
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
  const fx = (x - half) * tilt.fit;
  const fy = (y - half) * tilt.fit;
  const cos = Math.cos(tilt.turn);
  const sin = Math.sin(tilt.turn);
  const dx = fx * cos - fy * sin;
  const dy = fx * sin + fy * cos;
  const depth = dy * Math.sin(tilt.radians);
  const perspectiveScale = tilt.perspective / (tilt.perspective - depth);
  return {
    x: half + dx * perspectiveScale,
    y: half + dy * Math.cos(tilt.radians) * perspectiveScale,
    scale: tilt.fit * perspectiveScale,
  };
}
