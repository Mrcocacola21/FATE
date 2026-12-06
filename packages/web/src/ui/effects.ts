import { useSyncExternalStore } from "react";

/**
 * How much motion the app spends: everything, a light version for weak devices, or none. A
 * device preference (like sound), kept in this browser only. "Auto" picks for the device.
 *
 * - full: page turns, runes, animated cosmetics, battle effects as designed.
 * - light: chapters fade instead of turning, few runes and no flicker, cosmetics stand still,
 *   endless decoration and glass blur stop, battle effects are the simplified ones.
 * - off: no runes and no page motion at all; battle effects keep only what the game needs.
 */
export type EffectsLevel = "full" | "light" | "off";
export type EffectsChoice = "auto" | EffectsLevel;

export const EFFECTS_CHOICES: readonly EffectsChoice[] = ["auto", "full", "light", "off"];
const STORAGE_KEY = "fate-effects";
/** The older page-transition switch: "simple" meant its owner wanted less motion. */
const LEGACY_KEY = "fate-page-transition";

export function parseEffectsChoice(value: unknown): EffectsChoice {
  return EFFECTS_CHOICES.includes(value as EffectsChoice) ? (value as EffectsChoice) : "auto";
}

const media = (query: string) =>
  typeof window !== "undefined" && window.matchMedia?.(query).matches === true;

/** What "auto" means on this device. */
export function autoEffectsLevel(): EffectsLevel {
  if (media("(prefers-reduced-motion: reduce)")) return "off";
  // Outside a browser there is no device to judge: Node 21+ has a `navigator` of its own whose
  // hardwareConcurrency is the host's CPU count (4 on a CI runner), not a player's machine.
  if (typeof navigator === "undefined" || typeof document === "undefined") return "full";
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  const weak =
    (nav.hardwareConcurrency ?? 8) <= 4 ||
    (nav.deviceMemory ?? 8) <= 4 ||
    nav.connection?.saveData === true ||
    // A phone: a touch screen with no fine pointer and a small viewport.
    (media("(pointer: coarse)") && !media("(any-pointer: fine)") && media("(max-width: 900px)"));
  return weak ? "light" : "full";
}

function read(): EffectsChoice {
  try {
    if (typeof localStorage === "undefined") return "auto";
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored !== null) return parseEffectsChoice(stored);
    return localStorage.getItem(LEGACY_KEY) === "simple" ? "light" : "auto";
  } catch {
    return "auto";
  }
}

let choice: EffectsChoice | null = null;
let level: EffectsLevel | null = null;
const listeners = new Set<() => void>();

const resolve = (value: EffectsChoice): EffectsLevel =>
  value === "auto" ? autoEffectsLevel() : value;

/** Marks the page so the styles can follow the level too. */
function mark(next: EffectsLevel) {
  if (typeof document !== "undefined") document.documentElement.dataset.effects = next;
}

export function getEffectsChoice(): EffectsChoice {
  choice ??= read();
  return choice;
}

export function getEffectsLevel(): EffectsLevel {
  if (level === null) {
    level = resolve(getEffectsChoice());
    mark(level);
  }
  return level;
}

/** Less than the full effects: page turns, videos and heavy battle effects are skipped. */
export const lowMotion = () => getEffectsLevel() !== "full";
/** No decorative motion at all. */
export const noMotion = () => getEffectsLevel() === "off";

function update() {
  level = resolve(getEffectsChoice());
  mark(level);
  listeners.forEach((listener) => listener());
}

export function setEffectsChoice(next: EffectsChoice) {
  choice = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* Private mode: the choice lasts until reload. */
  }
  update();
}

// "Auto" follows the system's reduced-motion switch as it changes.
if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
  window
    .matchMedia("(prefers-reduced-motion: reduce)")
    .addEventListener?.("change", () => getEffectsChoice() === "auto" && update());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useEffectsChoice(): EffectsChoice {
  return useSyncExternalStore(subscribe, getEffectsChoice, () => "auto" as const);
}

export function useEffectsLevel(): EffectsLevel {
  return useSyncExternalStore(subscribe, getEffectsLevel, () => "full" as const);
}
