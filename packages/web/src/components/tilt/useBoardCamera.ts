import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { clampBoardCamera, DEFAULT_BOARD_CAMERA, type BoardCamera } from "./boardTilt";

const STORAGE_KEY = "FATE_BOARD_CAMERA";
/** Degrees the board turns per pixel dragged sideways, and the camera tips per pixel up or down. */
const YAW_PER_PX = 0.4;
const PITCH_PER_PX = 0.25;
/** A step of the turn buttons and keys. */
export const BOARD_TURN_STEP = 45;
const TWEEN_MS = 320;

function readStored(): BoardCamera {
  if (typeof window === "undefined") return DEFAULT_BOARD_CAMERA;
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as unknown;
    if (stored && typeof stored === "object" && "yaw" in stored && "pitch" in stored)
      return clampBoardCamera(stored as BoardCamera);
  } catch {
    /* A broken value is forgotten. */
  }
  return DEFAULT_BOARD_CAMERA;
}

/**
 * The 2.5D camera: turned round the board and looking down at it. It turns by dragging with the
 * right (or middle) mouse button over `area`, by steps with the buttons and keys, and glides
 * back to straight on; where it stands is kept between visits.
 */
export function useBoardCamera(area: RefObject<HTMLElement | null>, enabled: boolean) {
  const [camera, setCamera] = useState(readStored);
  const [turning, setTurning] = useState(false);
  const live = useRef(camera);
  live.current = camera;
  const tween = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined" || turning) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(camera));
  }, [camera, turning]);

  const stopTween = () => {
    if (tween.current) cancelAnimationFrame(tween.current);
    tween.current = 0;
  };
  useEffect(() => stopTween, []);

  /** Glides to `target`, turning the short way round. */
  const glideTo = useCallback((target: BoardCamera) => {
    stopTween();
    const from = live.current;
    const goal = clampBoardCamera(target);
    let delta = goal.yaw - from.yaw;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    if (Math.abs(delta) < 0.01 && Math.abs(goal.pitch - from.pitch) < 0.01) return;
    if (typeof window === "undefined" || typeof requestAnimationFrame === "undefined") {
      setCamera(goal);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / TWEEN_MS);
      const eased = 1 - (1 - t) ** 3;
      setCamera(
        clampBoardCamera({
          yaw: from.yaw + delta * eased,
          pitch: from.pitch + (goal.pitch - from.pitch) * eased,
        }),
      );
      tween.current = t < 1 ? requestAnimationFrame(step) : 0;
    };
    tween.current = requestAnimationFrame(step);
  }, []);

  const turnBy = useCallback(
    (degrees: number) => {
      // Steps land on whole steps, so a few presses always come back to square.
      const yaw = Math.round((live.current.yaw + degrees) / BOARD_TURN_STEP) * BOARD_TURN_STEP;
      glideTo({ yaw, pitch: live.current.pitch });
    },
    [glideTo],
  );
  const reset = useCallback(() => glideTo(DEFAULT_BOARD_CAMERA), [glideTo]);

  useEffect(() => {
    const element = area.current;
    if (!element || !enabled) return;
    let drag: { id: number; x: number; y: number; from: BoardCamera } | null = null;
    const down = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || (event.button !== 2 && event.button !== 1)) return;
      event.preventDefault();
      stopTween();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, from: live.current };
      element.setPointerCapture?.(event.pointerId);
      setTurning(true);
    };
    const move = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      setCamera(
        clampBoardCamera({
          yaw: drag.from.yaw + (event.clientX - drag.x) * YAW_PER_PX,
          pitch: drag.from.pitch - (event.clientY - drag.y) * PITCH_PER_PX,
        }),
      );
    };
    const up = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      setTurning(false);
    };
    // The right button turns the board here: no menu over it.
    const menu = (event: MouseEvent) => event.preventDefault();
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    element.addEventListener("contextmenu", menu);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
      element.removeEventListener("contextmenu", menu);
      setTurning(false);
    };
  }, [area, enabled]);

  return { camera, turning, turnBy, reset };
}
