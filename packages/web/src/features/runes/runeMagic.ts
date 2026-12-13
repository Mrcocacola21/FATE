/**
 * Rune magic: the moments of a match (an offered match, the lobby, the draft roll, a pick, the
 * battle) are written on the page by glowing runes that fly in, tumble through glyphs and settle
 * into words, or that leave a thing and stream to where it goes.
 *
 * React owns the page, so nothing here changes it. The runes live in one fixed layer over the
 * window; a word that is "written" is only veiled (by a data attribute) while its runes fly to
 * its letters, then unveiled with a glow where they land. Every effect is decoration: it never
 * delays or blocks the game, and with reduced motion it does nothing.
 */

import { getEffectsLevel, noMotion } from "../../ui/effects";
import { shimmerBlock } from "./runeSound";

const RUNES = "ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ✶✧☽☉♄♃☿";
export type RuneTone = "violet" | "gold" | "blue";

/** No runes at all: no browser, or the visual effects are off (which "auto" picks for a system
    that asks for reduced motion). */
export const reduced = () =>
  typeof window === "undefined" || typeof document === "undefined" || noMotion();
export const glyph = () => RUNES[Math.floor(Math.random() * RUNES.length)];

/** The light visual effects cast about a quarter of the runes in each spell. */
export const budget = (count: number) =>
  Math.max(1, Math.round(getEffectsLevel() === "light" ? count * 0.25 : count));

// One timer flickers every rune in the air, a third of them on each tick, instead of a timer
// for each rune.
const flickering = new Set<HTMLElement>();
let ticker: ReturnType<typeof setInterval> | null = null;
let tick = 0;
export function flicker(rune: HTMLElement): () => void {
  // The light effects keep each rune's first glyph: no timer rewriting letters in the air.
  if (getEffectsLevel() === "light") return () => undefined;
  flickering.add(rune);
  ticker ??= setInterval(() => {
    tick++;
    let index = 0;
    for (const item of flickering) {
      if (!item.isConnected) flickering.delete(item);
      else if ((index++ + tick) % 3 === 0) item.textContent = glyph();
    }
    if (!flickering.size && ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  }, 90);
  return () => flickering.delete(rune);
}

let host: HTMLElement | null = null;
export function layer(): HTMLElement {
  if (host?.isConnected) return host;
  host = document.createElement("div");
  host.className = "rune-layer";
  host.setAttribute("aria-hidden", "true");
  document.body.append(host);
  return host;
}

interface Point {
  x: number;
  y: number;
}
const middle = (rect: DOMRect): Point => ({
  x: rect.left + rect.width / 2,
  y: rect.top + rect.height / 2,
});
const at = (p: Point) => `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;

/**
 * How many runes may be in the air at once. Spells cast faster than they play out (a tab clicked
 * back and forth) would otherwise pile up into thousands and stall the page: past this, the
 * oldest runes vanish to make room for the newest spell.
 */
export const MAX_RUNES_IN_AIR = 420;
const inAir = new Map<HTMLElement, () => void>();
/** Runes hanging idle (left by a page, waiting for the next): the first to make room. */
const idle = new Set<HTMLElement>();
/**
 * A rune takes off: room is made for it first, and `vanish` takes it away at once if it later
 * has to make room for newer ones. Runes hanging idle go before any in flight, so the spell
 * playing now keeps its runes. It counts until `landRune`.
 */
export function launchRune(
  rune: HTMLElement,
  vanish: () => void,
  { hanging = false }: { hanging?: boolean } = {},
): void {
  // A rune taken up again (a page's hanging rune flying onto the next page) is the newest now.
  inAir.delete(rune);
  idle.delete(rune);
  if (inAir.size >= MAX_RUNES_IN_AIR) {
    // Runes already taken off the page (their layer gone with it) make room first, unseen.
    for (const old of inAir.keys()) if (!old.isConnected) drop(old);
    for (const old of idle) {
      if (inAir.size < MAX_RUNES_IN_AIR) break;
      drop(old);
    }
    for (const old of inAir.keys()) {
      if (inAir.size < MAX_RUNES_IN_AIR) break;
      drop(old);
    }
  }
  inAir.set(rune, vanish);
  if (hanging) idle.add(rune);
}
function drop(rune: HTMLElement): void {
  const vanish = inAir.get(rune);
  inAir.delete(rune);
  idle.delete(rune);
  vanish?.();
}
export function landRune(rune: HTMLElement): void {
  inAir.delete(rune);
  idle.delete(rune);
}
export const runesInAir = () => inAir.size;
/** The ghosts of blocks coming apart: only the latest few stay, older ones go at once. */
const MAX_GHOSTS = 3;
const ghosts: HTMLElement[] = [];
function keepGhost(ghost: HTMLElement): void {
  ghosts.push(ghost);
  while (ghosts.length > MAX_GHOSTS) ghosts.shift()?.remove();
}
function dropGhost(ghost: HTMLElement): void {
  const index = ghosts.indexOf(ghost);
  if (index >= 0) ghosts.splice(index, 1);
  ghost.remove();
}

/** One rune flying from `from` to `to` along an arc, flickering through glyphs on the way. */
function fly(
  from: Point,
  to: Point,
  {
    tone = "violet",
    size = 22,
    delay = 0,
    duration = 850,
    land = "shrink" as "shrink" | "fade" | "stay",
    arc = 1,
  } = {},
): Promise<void> {
  const rune = document.createElement("span");
  rune.className = `rune-glyph rune-glyph--${tone}`;
  rune.textContent = glyph();
  rune.style.fontSize = `${size}px`;
  rune.style.transform = at(from);
  rune.style.opacity = "0";
  layer().append(rune);
  const bend: Point = {
    x: (from.x + to.x) / 2 + (Math.random() - 0.5) * 220 * arc,
    y: (from.y + to.y) / 2 - (60 + Math.random() * 120) * arc,
  };
  const stopFlicker = flicker(rune);
  const end =
    land === "shrink"
      ? { transform: `${at(to)} scale(0.3)`, opacity: 0.2 }
      : land === "fade"
        ? {
            transform: `${at(to)} scale(0.9) rotate(${(Math.random() - 0.5) * 300}deg)`,
            opacity: 0,
          }
        : { transform: `${at(to)} scale(1)`, opacity: 1 };
  const animation = rune.animate(
    [
      { transform: `${at(from)} scale(0.5) rotate(-80deg)`, opacity: 0 },
      { transform: `${at(bend)} scale(1.15) rotate(30deg)`, opacity: 1, offset: 0.55 },
      end,
    ],
    { duration, delay, easing: "cubic-bezier(.45,.05,.25,1)", fill: "both" },
  );
  launchRune(rune, () => animation.cancel());
  const finish = () => {
    landRune(rune);
    stopFlicker();
    rune.remove();
  };
  return animation.finished.then(finish, finish);
}

/** Text laid out but not shown (a hidden copy that only holds a line's height) gets no runes. */
export const unseen = (node: Node) =>
  !!node.parentElement && getComputedStyle(node.parentElement).visibility !== "visible";

/** Where each visible letter of an element sits on screen. */
function letterPoints(element: Element): Point[] {
  const points: Point[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (unseen(node)) continue;
    const text = node.nodeValue ?? "";
    for (let i = 0; i < text.length; i++) {
      if (!text[i].trim()) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const rect = range.getBoundingClientRect();
      if (rect.width) points.push(middle(rect));
    }
  }
  return points;
}

/**
 * Writes an element with runes: it is veiled, runes gather from `from` (or from all over the
 * window) to each of its letters, and it is unveiled with a glow as they land.
 */
export function writeWithRunes(
  element: Element | null | undefined,
  {
    from,
    tone = "violet",
    stagger = 26,
    duration = 850,
  }: { from?: Point | Element | null; tone?: RuneTone; stagger?: number; duration?: number } = {},
): Promise<void> {
  if (!element || reduced() || !(element instanceof HTMLElement)) return Promise.resolve();
  const points = letterPoints(element).slice(0, budget(60));
  if (!points.length) return Promise.resolve();
  const origin = from instanceof Element ? middle(from.getBoundingClientRect()) : from;
  const size = Math.min(48, Math.max(14, parseFloat(getComputedStyle(element).fontSize) || 20));
  element.dataset.runeVeil = "";
  const flights = points.map((to, i) =>
    fly(
      origin
        ? { x: origin.x + (Math.random() - 0.5) * 80, y: origin.y + (Math.random() - 0.5) * 80 }
        : { x: Math.random() * window.innerWidth, y: Math.random() * window.innerHeight },
      to,
      { tone, size, delay: i * stagger, duration, land: "shrink" },
    ),
  );
  return Promise.all(flights).then(() => {
    delete element.dataset.runeVeil;
    element.animate(
      [
        { filter: "brightness(1.7) drop-shadow(0 0 10px rgb(167 124 224 / 0.9))" },
        { filter: "none" },
      ],
      { duration: 650 },
    );
  });
}

/** Runes leave an element (it stays as it is) and stream to a target. */
export function streamRunes(
  from: Element | null | undefined,
  to: Element | null | undefined,
  {
    tone = "gold",
    count = 14,
    duration = 900,
  }: { tone?: RuneTone; count?: number; duration?: number } = {},
): Promise<void> {
  if (!from || !to || reduced()) return Promise.resolve();
  const a = from.getBoundingClientRect();
  const b = middle(to.getBoundingClientRect());
  const flights = Array.from({ length: budget(count) }, (_, i) =>
    fly(
      { x: a.left + Math.random() * a.width, y: a.top + Math.random() * a.height },
      { x: b.x + (Math.random() - 0.5) * 14, y: b.y + (Math.random() - 0.5) * 14 },
      { tone, size: 18, delay: i * 40, duration, land: "shrink" },
    ),
  );
  return Promise.all(flights).then(() => glow(to, tone));
}

/** A thing is conjured where it stands: a small whirl of runes gathers into it. */
export function conjure(
  element: Element | null | undefined,
  {
    tone = "violet",
    count = 8,
    delay = 0,
  }: { tone?: RuneTone; count?: number; delay?: number } = {},
): Promise<void> {
  if (!element || reduced()) return Promise.resolve();
  const centre = middle(element.getBoundingClientRect());
  const reach = Math.max(50, element.getBoundingClientRect().width);
  const flights = Array.from({ length: budget(count) }, (_, i) => {
    const angle = Math.random() * Math.PI * 2;
    const d = reach * (0.8 + Math.random() * 0.5);
    return fly({ x: centre.x + Math.cos(angle) * d, y: centre.y + Math.sin(angle) * d }, centre, {
      tone,
      size: 18,
      delay: delay + i * 25,
      duration: 520,
      arc: 0.3,
    });
  });
  return Promise.all(flights).then(() => glow(element, tone));
}

/** A thing burns away into runes that drift up (it stays as it is; the page decides its look). */
export function burnAway(
  element: Element | null | undefined,
  tone: RuneTone = "violet",
): Promise<void> {
  if (!element || reduced()) return Promise.resolve();
  const r = element.getBoundingClientRect();
  return Promise.all(
    Array.from({ length: 10 }, (_, i) => {
      const from = { x: r.left + Math.random() * r.width, y: r.top + Math.random() * r.height };
      return fly(
        from,
        { x: from.x + (Math.random() - 0.5) * 120, y: from.y - 90 - Math.random() * 90 },
        {
          tone,
          size: 18,
          delay: i * 30,
          duration: 800,
          land: "fade",
          arc: 0.2,
        },
      );
    }),
  ).then(() => undefined);
}

/** A ring of runes turning around an element for as long as it is needed. */
export function magicCircle(
  element: Element | null | undefined,
  { tone = "violet" as RuneTone, padding = 26 } = {},
): () => void {
  if (!element || reduced()) return () => undefined;
  const rect = element.getBoundingClientRect();
  const radius = Math.max(rect.width, rect.height) / 2 + padding;
  const ring = document.createElement("div");
  ring.className = `rune-circle rune-circle--${tone}`;
  Object.assign(ring.style, {
    left: `${rect.left + rect.width / 2 - radius}px`,
    top: `${rect.top + rect.height / 2 - radius}px`,
    width: `${radius * 2}px`,
    height: `${radius * 2}px`,
  });
  const count = Math.max(12, Math.round(radius / 7));
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const rune = document.createElement("span");
    rune.className = `rune-glyph rune-glyph--${tone}`;
    rune.textContent = glyph();
    rune.style.transform = `translate(${radius + Math.cos(a) * radius}px, ${radius + Math.sin(a) * radius}px) translate(-50%, -50%)`;
    rune.style.animationDelay = `${i * 30}ms`;
    ring.append(rune);
  }
  layer().append(ring);
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    ring
      .animate([{ opacity: 1 }, { opacity: 0, transform: "scale(1.25)" }], {
        duration: 450,
        fill: "forwards",
      })
      .finished.then(
        () => ring.remove(),
        () => ring.remove(),
      );
  };
}

/** A short flare on something that has just received magic. */
export function glow(element: Element | null | undefined, tone: RuneTone = "violet"): void {
  if (!element || reduced() || typeof (element as HTMLElement).animate !== "function") return;
  const colour =
    tone === "gold"
      ? "rgb(222 190 132 / 0.95)"
      : tone === "blue"
        ? "rgb(120 180 240 / 0.95)"
        : "rgb(167 124 224 / 0.95)";
  (element as HTMLElement).animate(
    [{ filter: `brightness(1.6) drop-shadow(0 0 14px ${colour})` }, { filter: "none" }],
    { duration: 700 },
  );
}

/** A word written in the middle of the window, then gathered up into a target (the page head). */
export async function proclaim(
  text: string,
  { into, tone = "gold" }: { into?: Element | null; tone?: RuneTone } = {},
) {
  if (reduced() || typeof document === "undefined") return;
  const banner = document.createElement("div");
  banner.className = "rune-proclaim";
  banner.textContent = text;
  layer().append(banner);
  await writeWithRunes(banner, {
    from: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
    tone,
    stagger: 40,
  });
  await new Promise((resolve) => window.setTimeout(resolve, 650));
  const from = middle(banner.getBoundingClientRect());
  const to = into ? middle(into.getBoundingClientRect()) : { x: from.x, y: from.y - 120 };
  await banner
    .animate(
      [
        { transform: "translate(-50%, -50%)", opacity: 1 },
        {
          transform: `translate(calc(-50% + ${to.x - from.x}px), calc(-50% + ${to.y - from.y}px)) scale(0.25)`,
          opacity: 0,
        },
      ],
      { duration: 700, easing: "cubic-bezier(.45,.05,.25,1)", fill: "forwards" },
    )
    .finished.catch(() => undefined);
  banner.remove();
  if (into) glow(into, tone);
}

/** Points along the edge of a box, for runes to gather on or leave from. */
function edgePoints(rect: DOMRect, count: number): Point[] {
  const points: Point[] = [];
  const perimeter = 2 * (rect.width + rect.height);
  for (let i = 0; i < count; i++) {
    let d = (i / count) * perimeter + Math.random() * 12;
    if (d < rect.width) points.push({ x: rect.left + d, y: rect.top });
    else if ((d -= rect.width) < rect.height) points.push({ x: rect.right, y: rect.top + d });
    else if ((d -= rect.height) < rect.width) points.push({ x: rect.right - d, y: rect.bottom });
    else points.push({ x: rect.left, y: rect.bottom - (d - rect.width) });
  }
  return points;
}
const onScreen = (rect: DOMRect) =>
  rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;

/** Where a child of a block stands: the first child that shows, by its place among them. */
export interface ChildPlace {
  index: number;
  rect: DOMRect;
}
export function placeOfChild(element: Element): ChildPlace | undefined {
  const children = Array.from(element.children);
  for (let index = 0; index < children.length; index++) {
    const rect = children[index].getBoundingClientRect();
    if (rect.width || rect.height) return { index, rect };
  }
  return undefined;
}

/**
 * A block of the page is leaving: a copy of it stays where it was and comes apart into runes,
 * its words and its edges rising as glyphs while the copy fades. The block itself is untouched,
 * so this can run as it is taken off the page.
 */
export function dissolveBlock(
  element: Element | null | undefined,
  tone: RuneTone = "violet",
  /** Where it stood, if it has already been taken off the page. */
  at?: DOMRect,
  /** Where one of its children stood (the first that shows), if it has been taken off the page. */
  childAt?: ChildPlace,
): void {
  if (!element || reduced() || !(element instanceof HTMLElement)) return;
  const rect = at ?? element.getBoundingClientRect();
  if (!onScreen(rect)) return;
  shimmerBlock();
  const anchor = childAt ?? placeOfChild(element);
  const ghost = element.cloneNode(true) as HTMLElement;
  ghost.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  ghost.removeAttribute("id");
  ghost.classList.add("rune-ghost");
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: "0",
  });
  layer().append(ghost);
  keepGhost(ghost);
  // Floating alone the copy lays out a little differently: a first child's top margin that
  // collapsed through the block on the page stays inside the copy and pushes it all down. The
  // copy is moved so its first child is exactly where the real one stood, or its words would
  // slip down as it comes apart while the new ones appear in their place.
  const copied = anchor && ghost.children[anchor.index]?.getBoundingClientRect();
  if (anchor && copied && (copied.width || copied.height)) {
    ghost.style.left = `${rect.left + anchor.rect.left - copied.left}px`;
    ghost.style.top = `${rect.top + anchor.rect.top - copied.top}px`;
  }
  const sources = [
    ...letterPoints(ghost)
      .filter((_, i) => i % 2 === 0)
      .slice(0, budget(50)),
    ...edgePoints(rect, budget(18)),
  ];
  sources.forEach((from, i) => {
    void fly(
      from,
      { x: from.x + (Math.random() - 0.5) * 140, y: from.y - 70 - Math.random() * 150 },
      {
        tone: i % 5 === 0 ? "gold" : tone,
        size: 16 + Math.random() * 8,
        delay: Math.random() * 260,
        duration: 900,
        land: "fade",
        arc: 0.25,
      },
    );
  });
  ghost
    .animate([{ opacity: 1 }, { opacity: 0.6, offset: 0.3 }, { opacity: 0 }], {
      duration: 650,
      easing: "ease-in",
      fill: "forwards",
    })
    .finished.then(
      () => dropGhost(ghost),
      () => dropGhost(ghost),
    );
}

const gathered = new WeakMap<Element, number>();
/**
 * A block arrives on the page: runes gather from around it onto its edges and its headings, and
 * the block comes up out of them.
 */
export function gatherBlock(
  element: Element | null | undefined,
  {
    delay = 0,
    tone = "violet" as RuneTone,
    /** It only fades in where it stands: a part rewritten inside a page that stays must not
        move, or the page seems to slip and snap back. */
    still = false,
  } = {},
): void {
  if (!element || reduced() || !(element instanceof HTMLElement)) return;
  const rect = element.getBoundingClientRect();
  if (!onScreen(rect)) return;
  // Every change of the block is heard, even one too quick after the last to be gathered anew.
  shimmerBlock();
  // React's development check mounts twice; the block is gathered once.
  const last = gathered.get(element);
  if (last && performance.now() - last < 600) return;
  gathered.set(element, performance.now());
  const headings = Array.from(element.querySelectorAll("h1, h2, h3, .section-kicker")).slice(0, 3);
  const targets = [
    ...edgePoints(rect, budget(22)),
    ...headings.flatMap((h) => letterPoints(h)).slice(0, budget(36)),
  ];
  const reach = Math.max(120, Math.min(rect.width, rect.height) * 0.6);
  targets.forEach((to, i) => {
    const angle = Math.random() * Math.PI * 2;
    void fly({ x: to.x + Math.cos(angle) * reach, y: to.y + Math.sin(angle) * reach }, to, {
      tone: i % 6 === 0 ? "gold" : tone,
      size: 15 + Math.random() * 7,
      delay: delay + Math.random() * 280,
      duration: 700,
      arc: 0.35,
    });
  });
  element.animate(
    still
      ? [{ opacity: 0 }, { opacity: 0.4, offset: 0.5 }, { opacity: 1 }]
      : [
          { opacity: 0, transform: "translateY(4px)" },
          { opacity: 0.4, offset: 0.5 },
          { opacity: 1, transform: "none" },
        ],
    { duration: 800, delay: delay + 280, easing: "ease-out", fill: "backwards" },
  );
}

/**
 * A figure carried to its place, as a token of the grimoire: its portrait in a gilded arch lifts
 * off the card, flies along an arc into `to`, its arch reshaping into the slot's as it shrinks,
 * trailing runes, and the place is unveiled with a glow as it lands. `to` is veiled meanwhile,
 * so the figure arrives rather than being there already.
 */
export function carryFigure(
  from: Element | null | undefined,
  to: Element | null | undefined,
  { tone = "gold" as RuneTone, duration = 950 } = {},
): Promise<void> {
  if (!from || !to || reduced() || !(from instanceof HTMLElement) || !(to instanceof HTMLElement))
    return Promise.resolve();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (!a.width || !b.width) return Promise.resolve();
  const art = from.querySelector("img")?.currentSrc || from.querySelector("img")?.src || "";
  const letter = from.textContent?.trim().charAt(0) ?? "";
  // An arch like the cards': round shoulders, square feet. The slot's own shape is the target.
  const archOf = (width: number) =>
    `${width / 2}px ${width / 2}px 6px 6px / ${width * 0.45}px ${width * 0.45}px 6px 6px`;
  const slotRadius = getComputedStyle(to).borderRadius;
  const endRadius = slotRadius && slotRadius !== "0px" ? slotRadius : archOf(b.width);
  const ghost = document.createElement("div");
  ghost.className = "rune-carried";
  ghost.setAttribute("aria-hidden", "true");
  if (art) ghost.style.backgroundImage = `url("${art.replace(/"/g, "%22")}")`;
  else ghost.textContent = letter;
  Object.assign(ghost.style, {
    left: `${a.left}px`,
    top: `${a.top}px`,
    width: `${a.width}px`,
    height: `${a.height}px`,
    borderRadius: archOf(a.width),
  });
  layer().append(ghost);
  to.dataset.runeVeil = "";
  // Up and over: the arc rises above both ends.
  const lift = Math.min(170, Math.abs(b.top - a.top) * 0.35 + 70);
  const mid = {
    left: a.left + (b.left - a.left) * 0.55,
    top: Math.min(a.top, b.top) - lift,
    width: (a.width + b.width) / 2,
    height: (a.height + b.height) / 2,
  };
  const frame = (left: number, top: number, width: number, height: number) => ({
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
  });
  const flight = ghost.animate(
    [
      {
        ...frame(a.left, a.top, a.width, a.height),
        borderRadius: archOf(a.width),
        transform: "rotate(0)",
        opacity: 1,
      },
      {
        ...frame(a.left, a.top - 26, a.width * 1.05, a.height * 1.05),
        borderRadius: archOf(a.width * 1.05),
        transform: "rotate(-4deg)",
        opacity: 1,
        offset: 0.2,
      },
      {
        ...frame(mid.left, mid.top, mid.width, mid.height),
        borderRadius: archOf(mid.width),
        transform: "rotate(3deg)",
        opacity: 1,
        offset: 0.6,
      },
      {
        ...frame(b.left, b.top, b.width, b.height),
        borderRadius: endRadius,
        transform: "rotate(0)",
        opacity: 1,
        offset: 0.93,
      },
      {
        ...frame(b.left, b.top, b.width, b.height),
        borderRadius: endRadius,
        transform: "rotate(0)",
        opacity: 0,
      },
    ],
    { duration, easing: "cubic-bezier(.45,.05,.25,1)", fill: "forwards" },
  );
  void streamRunes(from, to, { tone, count: 14, duration: duration * 0.9 });
  const land = () => {
    ghost.remove();
    delete to.dataset.runeVeil;
    to.animate(
      [
        { transform: "scale(1.18)", filter: "brightness(1.6)" },
        { transform: "scale(0.96)", offset: 0.6 },
        { transform: "none", filter: "none" },
      ],
      { duration: 420, easing: "ease-out" },
    );
    void conjure(to, { tone, count: 8 });
  };
  return flight.finished.then(land, land);
}
