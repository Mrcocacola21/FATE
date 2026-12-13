import { playUiSfx } from "../features/sfx/uiSfx";

/**
 * A button pressed on a page answers with a muted glassy tick. Only buttons and the controls
 * that act as one (tabs, segments, mode cards, toggles) count; links, fields and the page itself
 * do not. The sidebar and the mobile bottom bar are the book's binding and keep their own sound;
 * the battlefield has its own cues. A disabled control stays silent, and so does anything marked
 * `data-no-click-sfx`.
 */

/** What counts as a button on a page. */
export const PAGE_BUTTON_SELECTOR = [
  "button",
  "summary",
  "[role='button']",
  "[role='tab']",
  "[role='radio']",
  "[role='switch']",
  "[role='checkbox']",
  "[role='menuitem']",
  "[role='menuitemradio']",
  "[role='menuitemcheckbox']",
  "[role='option']",
  "input[type='checkbox']",
  "input[type='radio']",
  "input[type='button']",
  "input[type='submit']",
].join(",");

/** Where a press stays silent: the binding of the book, the battlefield, an opt-out. */
export const SILENT_AREA_SELECTOR = [
  ".shell-sidebar",
  ".mobile-bottom-nav",
  ".battlefield-frame",
  "[data-no-click-sfx]",
].join(",");

type Closest = { closest(selector: string): unknown };
type Control = {
  disabled?: boolean;
  getAttribute?(name: string): string | null;
};

/** The control a press on `target` lands on, when it is a page button that should sound. */
export function pageButtonFor(target: unknown): unknown {
  if (!target || typeof (target as Closest).closest !== "function") return null;
  const element = target as Closest;
  const control = element.closest(PAGE_BUTTON_SELECTOR) as Control | null;
  if (!control) return null;
  if (element.closest(SILENT_AREA_SELECTOR)) return null;
  if (control.disabled) return null;
  if (control.getAttribute?.("aria-disabled") === "true") return null;
  return control;
}

/** Listens for presses on page buttons. Returns the function that stops it. */
export function installPageButtonClick(): () => void {
  if (typeof document === "undefined") return () => undefined;
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    if (pageButtonFor(event.target)) playUiSfx("pageButton");
  };
  // Keyboard presses (Enter, Space) reach a button as a click with no pointer behind it.
  const onClick = (event: MouseEvent) => {
    if (event.detail !== 0) return;
    if (pageButtonFor(event.target)) playUiSfx("pageButton");
  };
  document.addEventListener("pointerdown", onPointerDown, { passive: true });
  document.addEventListener("click", onClick, { passive: true });
  return () => {
    document.removeEventListener("pointerdown", onPointerDown);
    document.removeEventListener("click", onClick);
  };
}
