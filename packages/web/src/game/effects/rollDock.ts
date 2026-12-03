import { useEffect, useLayoutEffect, useState } from "react";

/**
 * Minimal desktop layout: the board column header is the home of roll indicators, so they never
 * cover the top bar or the zoom controls. The header carries `data-roll-dock`; the slot between the
 * title and the zoom controls carries `data-roll-dock-slot`. Classic and phone layouts have neither.
 */
export const ROLL_DOCK_SELECTOR = "[data-roll-dock]";
export const ROLL_DOCK_SLOT_SELECTOR = "[data-roll-dock-slot]";

export function findRollDockSlot(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return document.querySelector<HTMLElement>(ROLL_DOCK_SLOT_SELECTOR);
}

export interface RollDockAnchor {
  /** Bottom edge of the board header: the result plate hangs from here over the board. */
  top: number;
  left: number;
  width: number;
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function useRollDockAnchor(enabled: boolean): RollDockAnchor | null {
  const [anchor, setAnchor] = useState<RollDockAnchor | null>(null);
  useIsomorphicLayoutEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    // Look the header up on every measure: a resize can swap the desktop layout for the phone
    // one, and a removed header measures as an empty box at the corner.
    const measure = () => {
      const dock = document.querySelector<HTMLElement>(ROLL_DOCK_SELECTOR);
      const rect = dock?.getBoundingClientRect();
      setAnchor(
        rect && rect.width > 0 ? { top: rect.bottom, left: rect.left, width: rect.width } : null,
      );
    };
    measure();
    // React swaps the layout after the resize event, so measure again once it has rendered.
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      measure();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
      clearTimeout(timer);
      timer = setTimeout(measure, 150);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [enabled]);
  return enabled ? anchor : null;
}
