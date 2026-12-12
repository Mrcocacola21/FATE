import { playUiSfx } from "../features/sfx/uiSfx";
import { getEffectsLevel, type EffectsLevel } from "./effects";

/**
 * A mouse click on an empty part of a page lets out a little ember dust, the warm orange of the
 * cursor's glow, with a soft parchment whisper. Anything that does something on a click (a
 * control, a link, a field, the battlefield) is left alone, and so is the sidebar.
 *
 * The dust follows the effects setting: a lighter puff on "light", none at all on "off". The
 * whisper follows the sound settings, like every interface cue. Touch screens get neither.
 */

/** What already answers a click, so the dust never lands on it. */
export const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "textarea",
  "select",
  "option",
  "label",
  "summary",
  "[role='button']",
  "[role='link']",
  "[role='tab']",
  "[role='menuitem']",
  "[role='menuitemradio']",
  "[role='menuitemcheckbox']",
  "[role='option']",
  "[role='checkbox']",
  "[role='radio']",
  "[role='switch']",
  "[role='slider']",
  "[role='textbox']",
  "[contenteditable='']",
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])",
  "[draggable='true']",
  ".battlefield-frame",
  // The sidebar is the book's binding, not a page: no dust anywhere on it.
  ".shell-sidebar",
  "[data-no-empty-click]",
].join(",");

type ClosestTarget = { closest(selector: string): unknown; tagName?: string };

/** True when a click on `target` would land on nothing interactive. */
export function isEmptyClickTarget(target: unknown): boolean {
  if (!target || typeof (target as ClosestTarget).closest !== "function") return false;
  const element = target as ClosestTarget;
  // The root itself is hit by the scrollbar and the gaps outside the app: not a page.
  if (element.tagName === "HTML") return false;
  return element.closest(INTERACTIVE_SELECTOR) === null;
}

/** How much dust a level spends: motes, glints (tiny four-point stars) and the soft puff. */
export function dustAmount(level: EffectsLevel): { motes: number; glints: number } {
  if (level === "off") return { motes: 0, glints: 0 };
  if (level === "light") return { motes: 8, glints: 0 };
  return { motes: 18, glints: 3 };
}

const MAX_LIVE = 70;
const EMBER = {
  dark: { colors: ["#ffe0a0", "#ffa040", "#ff7a1a"], glow: "255 130 40" },
  // Deeper on parchment, or the dust melts into the page.
  light: { colors: ["#c4500c", "#d9661a", "#a33f08"], glow: "200 80 10" },
};

let layer: HTMLDivElement | null = null;
const live: HTMLElement[] = [];

function getLayer(): HTMLDivElement {
  if (layer?.isConnected) return layer;
  layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText =
    "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:2147483000;contain:strict";
  document.body.appendChild(layer);
  return layer;
}

function spawn(element: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  element.style.position = "absolute";
  element.style.left = "0";
  element.style.top = "0";
  element.style.pointerEvents = "none";
  element.style.willChange = "transform, opacity";
  getLayer().appendChild(element);
  live.push(element);
  while (live.length > MAX_LIVE) live.shift()?.remove();
  const animation = element.animate(keyframes, options);
  animation.onfinish = () => {
    element.remove();
    const index = live.indexOf(element);
    if (index >= 0) live.splice(index, 1);
  };
}

/** Whether the surface under the click is light (a parchment page), from its background. */
function surfaceIsLight(target: Element): boolean {
  for (let node: Element | null = target; node; node = node.parentElement) {
    const match = getComputedStyle(node).backgroundColor.match(/[\d.]+/g);
    if (!match) continue;
    const [r, g, b, a = "1"] = match.map(String);
    if (Number(a) < 0.5) continue;
    const luminance = (0.2126 * Number(r) + 0.7152 * Number(g) + 0.0722 * Number(b)) / 255;
    return luminance > 0.55;
  }
  return !document.documentElement.classList.contains("dark");
}

function burst(x: number, y: number, level: EffectsLevel, light: boolean) {
  const { motes, glints } = dustAmount(level);
  if (motes === 0) return;
  const tone = light ? EMBER.light : EMBER.dark;
  const glow = (alpha: number) => `rgb(${tone.glow} / ${alpha})`;
  const pick = () => tone.colors[Math.floor(Math.random() * tone.colors.length)];

  const puff = document.createElement("div");
  puff.style.cssText = `width:44px;height:44px;border-radius:50%;background:radial-gradient(circle, ${glow(light ? 0.35 : 0.45)} 0, ${glow(0)} 70%)`;
  spawn(
    puff,
    [
      { transform: `translate(${x - 22}px, ${y - 22}px) scale(0.4)`, opacity: 1 },
      { transform: `translate(${x - 22}px, ${y - 22}px) scale(1.5)`, opacity: 0 },
    ],
    { duration: 450, easing: "ease-out" },
  );

  for (let i = 0; i < motes; i++) {
    const size = 1.2 + Math.pow(Math.random(), 2) * 3;
    const mote = document.createElement("div");
    mote.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${pick()};box-shadow:0 0 ${3 + size}px ${glow(0.9)}`;
    // A fan rising from the click, each mote swaying and twinkling out on its own time.
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const speed = 14 + Math.random() * 34;
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed - 12 - Math.random() * 22;
    const sway = (Math.random() - 0.5) * 16;
    const x0 = x - size / 2;
    const y0 = y - size / 2;
    spawn(
      mote,
      [
        { transform: `translate(${x0}px, ${y0}px) scale(0.3)`, opacity: 0 },
        {
          transform: `translate(${x0 + dx * 0.35}px, ${y0 + dy * 0.3}px) scale(1.2)`,
          opacity: 1,
          offset: 0.12,
        },
        {
          transform: `translate(${x0 + dx * 0.6 + sway}px, ${y0 + dy * 0.6}px) scale(0.7)`,
          opacity: 0.5,
          offset: 0.45,
        },
        {
          transform: `translate(${x0 + dx * 0.8 - sway * 0.5}px, ${y0 + dy * 0.82}px) scale(1)`,
          opacity: 0.85,
          offset: 0.65,
        },
        { transform: `translate(${x0 + dx + sway * 0.3}px, ${y0 + dy}px) scale(0.3)`, opacity: 0 },
      ],
      {
        duration: 900 + Math.random() * 700,
        delay: Math.random() * 60,
        easing: "cubic-bezier(0.2, 0.7, 0.3, 1)",
        fill: "backwards",
      },
    );
  }

  for (let i = 0; i < glints; i++) {
    const size = 7 + Math.random() * 5;
    const glint = document.createElement("div");
    glint.style.cssText = `width:${size}px;height:${size}px;background:${tone.colors[0]};clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%);filter:drop-shadow(0 0 3px ${glow(0.95)})`;
    const gx = x - size / 2 + (Math.random() - 0.5) * 40;
    const gy = y - size / 2 - 10 - Math.random() * 30;
    spawn(
      glint,
      [
        { transform: `translate(${gx}px, ${gy}px) scale(0) rotate(0deg)`, opacity: 0 },
        {
          transform: `translate(${gx}px, ${gy - 4}px) scale(1) rotate(45deg)`,
          opacity: 1,
          offset: 0.35,
        },
        { transform: `translate(${gx}px, ${gy - 8}px) scale(0) rotate(90deg)`, opacity: 0 },
      ],
      {
        duration: 520,
        delay: 80 + i * 110 + Math.random() * 60,
        easing: "ease-in-out",
        fill: "backwards",
      },
    );
  }
}

/** Listens for mouse clicks on empty page space. Returns the function that stops it. */
export function installEmptyClickDust(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => undefined;
  const finePointer = window.matchMedia?.("(pointer: fine)");
  if (!finePointer?.matches) return () => undefined;
  const animates = typeof Element.prototype.animate === "function";

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    if (!isEmptyClickTarget(event.target)) return;
    playUiSfx("pageWhisper");
    const level = getEffectsLevel();
    if (level === "off" || !animates) return;
    burst(event.clientX, event.clientY, level, surfaceIsLight(event.target as Element));
  };
  document.addEventListener("pointerdown", onPointerDown, { passive: true });
  return () => document.removeEventListener("pointerdown", onPointerDown);
}
