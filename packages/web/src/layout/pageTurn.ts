/**
 * Page turn between sidebar sections: the leaf's dog-eared top-left corner lifts and the sheet
 * peels away diagonally towards the bottom right, showing the next page underneath. Going back
 * up the menu plays the same peel in reverse, with the earlier page laid back over the current.
 *
 * The geometry is a flat fold: the lifted corner C sits somewhere on a curve, the fold line is
 * the perpendicular bisector between the page corner and C, the page keeps the side away from
 * the corner, and the folded flap is the corner side mirrored across the fold line.
 */

import { scheduleUiSfx } from "../features/sfx/uiSfx";

export type Point = readonly [number, number];
export interface Fold {
  /** A point on the fold line. */
  mid: Point;
  /** Unit normal of the fold line, pointing from the page corner towards the lifted corner. */
  normal: Point;
}
export type TurnDirection = "forward" | "backward";
/**
 * Where the leaf's corner is in the turning frame and how deep its dog-ear is: the turn starts
 * from the ear as the leaf shows it, so the fold the page rests with is the fold it turns with.
 */
export interface LeafCorner {
  origin: Point;
  ear: number;
}
const FLAT: LeafCorner = { origin: [0, 0], ear: 0 };

/**
 * A whole turn's sweep, most of it out of view: the leaf leaves the page at about 0.69 of it, at
 * 335 ms, on the rustle's last flick (pageTurn01.wav: grabbed at 40 ms, last flick at 340 ms,
 * quiet by 380 ms). The turn ends there; the rest of the sweep, off the page, is not waited for.
 */
export const PAGE_TURN_MS = 485;
/**
 * Stacking of the turn's layers: above the sidebar (30) and below the floating mini-chat,
 * notifications and rules (60), so those stay on top of the book while a page turns.
 */
const Z = { under: 1, live: 45, top: 50 } as const;
/** At most this many in-between sections are named for a jump (the book's sections test). */
export const MAX_RIFFLE = 3;
/** The thickest bundle a jump takes: this many pages under the main leaf. */
export const MAX_BUNDLE = 6;

/**
 * How many pages a jump from `from` to `to` takes under the main leaf: one for every section
 * skipped, up to MAX_BUNDLE. They turn inside the main leaf as one, and only its edge shows them.
 */
export function bundleBetween(from: number, to: number): number {
  if (from < 0 || to < 0) return 0;
  return Math.min(MAX_BUNDLE, Math.max(0, Math.abs(to - from) - 1));
}

/** Sections between `from` and `to` in the order they turn, nearest the destination last. */
export function riffleBetween(from: number, to: number): number[] {
  if (from < 0 || to < 0 || Math.abs(to - from) < 2) return [];
  const step = to > from ? 1 : -1;
  const between: number[] = [];
  for (let index = from + step; index !== to; index += step) between.push(index);
  return between.slice(-MAX_RIFFLE);
}

/**
 * How long a turn runs. A jump takes a bundle of pages by the corner inside one main leaf, so
 * it turns as one leaf, a little slower the thicker the bundle, as a heavier handful would.
 */
export function turnDuration(bundle: number): number {
  return Math.round(PAGE_TURN_MS * (1 + 0.08 * Math.min(MAX_BUNDLE, Math.max(0, bundle))));
}

/**
 * The flap's edges for a leaf with `bundle` pages inside it: the leaf's own gilt edge and, for
 * each page in the bundle, a thin line of page edge, so the turning leaf shows its thickness.
 */
/** How wide each page of a bundle shows in the turning leaf's edge, in pixels. */
export const BUNDLE_PAGE = 4;

export function bundleEdge(bundle: number): string {
  const lines: string[] = [];
  // Each page is a gilt line with a dark gap after it, wide enough to tell the pages apart.
  for (let index = 0; index < bundle; index += 1) {
    lines.push(
      `inset 0 0 0 ${index * BUNDLE_PAGE + 1.5}px rgb(var(--fate-warm) / ${0.6 - index * 0.05})`,
    );
    lines.push(`inset 0 0 0 ${(index + 1) * BUNDLE_PAGE}px rgb(0 0 0 / 0.6)`);
  }
  const depth = bundle * BUNDLE_PAGE;
  lines.push(
    `inset 0 0 0 ${depth + 1}px rgb(var(--fate-warm) / 0.45)`,
    `inset 0 0 0 ${depth + 13}px transparent`,
    `inset 0 0 0 ${depth + 14}px rgb(var(--fate-warm) / 0.35)`,
    "inset 0 0 80px rgb(var(--fate-arcane) / 0.3)",
  );
  return lines.join(", ");
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * Where the lifted top-left corner is at `progress` (0 resting in its dog-ear, 1 gone past the
 * bottom right). A 45° ear of depth `ear` lays the corner `ear` right of and below where it was.
 */
export function liftedCorner(
  width: number,
  height: number,
  progress: number,
  corner: LeafCorner = FLAT,
): Point {
  // A flat corner needs a hair of lift for its fold to exist; an ear already has one.
  const least = corner.ear > 0 ? 0 : 0.002;
  const t = Math.min(1, Math.max(least, easeInOut(Math.min(1, Math.max(0, progress)))));
  // A quadratic curve: down first, then sweeping right well past the page.
  const start: Point = [corner.origin[0] + corner.ear, corner.origin[1] + corner.ear];
  const control: Point = [width * 0.7, height * 0.95];
  const end: Point = [width * 2.7, height * 2.6];
  const a = (1 - t) * (1 - t);
  const b = 2 * (1 - t) * t;
  const c = t * t;
  return [a * start[0] + b * control[0] + c * end[0], a * start[1] + b * control[1] + c * end[1]];
}

export function foldAt(
  width: number,
  height: number,
  progress: number,
  corner: LeafCorner = FLAT,
): Fold {
  const [cx, cy] = corner.origin;
  const lifted = liftedCorner(width, height, progress, corner);
  const dx = lifted[0] - cx;
  const dy = lifted[1] - cy;
  const length = Math.hypot(dx, dy) || 1;
  return {
    mid: [(cx + lifted[0]) / 2, (cy + lifted[1]) / 2],
    normal: [dx / length, dy / length],
  };
}

/**
 * The part of the leaf (from `origin` to `width` × `height`) on one side of the fold: "page" is
 * what stays flat, "flap" is the lifted corner before it is mirrored.
 */
export function foldPolygon(
  width: number,
  height: number,
  fold: Fold,
  part: "page" | "flap",
  origin: Point = [0, 0],
): Point[] {
  const [left, top] = origin;
  const corners: Point[] = [
    [left, top],
    [width, top],
    [width, height],
    [left, height],
  ];
  const sign = part === "page" ? 1 : -1;
  const side = (p: Point) =>
    sign * ((p[0] - fold.mid[0]) * fold.normal[0] + (p[1] - fold.mid[1]) * fold.normal[1]);
  const result: Point[] = [];
  corners.forEach((a, index) => {
    const b = corners[(index + 1) % corners.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) result.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return result;
}

/**
 * How far a turn goes before the leaf is gone from the page: past this progress no part of it
 * (page or flap) is in view, only the rest of its sweep off to the bottom right.
 */
export function leafGoneAt(width: number, height: number, corner?: LeafCorner): number {
  const origin = corner?.origin ?? [0, 0];
  const gone = (progress: number) =>
    foldPolygon(width, height, foldAt(width, height, progress, corner), "page", origin).length ===
    0;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (gone(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/** How far the fold line is from the leaf's corner at `progress`: it only grows as a turn goes. */
export function foldReach(width: number, height: number, progress: number, corner?: LeafCorner) {
  const fold = foldAt(width, height, progress, corner);
  const [cx, cy] = corner?.origin ?? [0, 0];
  return Math.hypot(fold.mid[0] - cx, fold.mid[1] - cy);
}

/** The progress at which the fold line is `reach` from the leaf's corner. */
export function progressAtReach(
  width: number,
  height: number,
  reach: number,
  corner?: LeafCorner,
): number {
  let low = 0;
  let high = 1;
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (foldReach(width, height, middle, corner) < reach) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** CSS `matrix()` arguments that mirror the plane across the fold line. */
export function mirrorMatrix(fold: Fold): [number, number, number, number, number, number] {
  const [nx, ny] = fold.normal;
  const d = 2 * (fold.mid[0] * nx + fold.mid[1] * ny);
  return [1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, d * nx, d * ny];
}

/** Down the menu turns forward; up the menu brings the earlier page back. */
export function turnDirection(from: number, to: number): TurnDirection {
  return from >= 0 && to >= 0 && to < from ? "backward" : "forward";
}

const polygonCss = (points: Point[], dx = 0, dy = 0) =>
  points.length
    ? `polygon(${points.map(([x, y]) => `${(x + dx).toFixed(1)}px ${(y + dy).toFixed(1)}px`).join(",")})`
    : "polygon(0 0, 0 0, 0 0)";

/** A menu section, for the sheets a jump riffles past: its title and, once visited, its page. */
export interface TurnSection {
  title: string;
  /** The chapter's name in the running head, such as "Chapter V". */
  chapter?: string;
  page?: HTMLElement | null;
}

export interface PageSnapshot {
  clone: HTMLElement;
  rect: DOMRect;
  from: number;
  to: number;
  /** Every menu section, in menu order. */
  sections: TurnSection[];
  at: number;
}

/** Copies a page (canvases included) so it can still be shown after the router replaces it. */
export function clonePage(main: HTMLElement): HTMLElement {
  const clone = main.cloneNode(true) as HTMLElement;
  // A copy taken mid-turn must not keep the turn's clipping on it.
  clone.removeAttribute("style");
  clone.removeAttribute("id");
  clone.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  const sources = main.querySelectorAll("canvas");
  clone.querySelectorAll("canvas").forEach((canvas, index) => {
    try {
      canvas.getContext("2d")?.drawImage(sources[index], 0, 0);
    } catch {
      /* A tainted or empty canvas stays blank on the copy. */
    }
  });
  clone.setAttribute("aria-hidden", "true");
  clone.setAttribute("inert", "");
  return clone;
}

/** Copies the page being left, before the router replaces it. */
export function capturePage(
  main: HTMLElement,
  from: number,
  to: number,
  sections: TurnSection[] = [],
): PageSnapshot {
  return {
    clone: clonePage(main),
    rect: main.getBoundingClientRect(),
    from,
    to,
    sections,
    at: performance.now(),
  };
}

function layer(className: string, css: Partial<CSSStyleDeclaration> = {}) {
  const element = document.createElement("div");
  element.className = className;
  Object.assign(element.style, css);
  return element;
}

interface Leaf {
  pose(progress: number): void;
}

/**
 * The leaf's corner in the turning frame (which starts at the window's top and the page's left)
 * and its dog-ear, read from the sheet's own measures. A page that is not a grimoire leaf, or
 * is scrolled so its top is gone, turns from the frame's corner with no ear.
 */
function leafCorner(main: HTMLElement, rect: DOMRect): LeafCorner {
  if (!main.classList.contains("grimoire-sheet") || rect.top < 0) return FLAT;
  const style = getComputedStyle(main);
  const measure = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  return { origin: [measure("--leaf-block-x"), rect.top], ear: measure("--leaf-ear") };
}

/**
 * Plays the turn over the freshly rendered page and returns a function that ends it at once.
 * Forward peels the old page off the new one, backward lays the new page back over the old one;
 * on a jump the sections in between turn inside that one leaf, which shows them in its edge.
 */
export function playPageTurn(main: HTMLElement, snapshot: PageSnapshot): () => void {
  const direction = turnDirection(snapshot.from, snapshot.to);
  const rect = main.getBoundingClientRect();
  const width = rect.width;
  const height = window.innerHeight;
  const reach = Math.hypot(width, height) * 2;
  const corner = leafCorner(main, rect);
  const frames: HTMLElement[] = [];
  const frame = (z: number) => {
    const holder = layer("page-turn__frame", {
      left: `${rect.left}px`,
      width: `${width}px`,
      height: `${height}px`,
      zIndex: String(z),
    });
    frames.push(holder);
    return holder;
  };

  /** One turning sheet: the sheet (or the live page), its flap and the shadow it throws. */
  const leaf = (
    z: number,
    turning: HTMLElement,
    offsetY: number,
    bundle: number,
    own = true,
  ): Leaf => {
    const holder = frame(z);
    const shadow = layer("page-turn__shadow", { width: "120px", height: `${reach}px` });
    const flap = layer("page-turn__flap", { width: `${width}px`, height: `${height}px` });
    if (bundle > 0) flap.style.boxShadow = bundleEdge(bundle);
    const gloss = layer("page-turn__gloss", { width: "160px", height: `${reach}px` });
    // The leaf's dog-ear as the page draws it, laid over the flap's own corner: it shows as the
    // fold closes on the ear, so the glowing back and its gilt edges settle into the plain ear
    // instead of lighting up the corner and then snapping to it when the turn ends.
    const ear = layer("page-turn__ear");
    flap.append(gloss, ear);
    const restingReach = foldReach(width, height, 0, corner);
    if (own) holder.append(turning);
    holder.append(shadow, flap);
    return {
      pose(progress) {
        const fold = foldAt(width, height, progress, corner);
        turning.style.clipPath = polygonCss(
          foldPolygon(width, height, fold, "page", corner.origin),
          0,
          offsetY,
        );
        flap.style.clipPath = polygonCss(foldPolygon(width, height, fold, "flap", corner.origin));
        flap.style.transform = `matrix(${mirrorMatrix(fold)
          .map((value) => value.toFixed(5))
          .join(",")})`;
        const angle = (Math.atan2(fold.normal[1], fold.normal[0]) * 180) / Math.PI;
        for (const [band, size] of [
          [shadow, 120],
          [gloss, 160],
        ] as const) {
          band.style.left = `${fold.mid[0] - size / 2}px`;
          band.style.top = `${fold.mid[1] - reach / 2}px`;
          band.style.transform = `rotate(${angle}deg)`;
        }
        const moving = progress > 0 && progress < 1;
        // 1 with the fold on the ear, 0 once it is five ears away: the back grows plain as it closes.
        const away =
          corner.ear > 0
            ? (foldReach(width, height, progress, corner) - restingReach) / (corner.ear * 5)
            : 1;
        const settled = 1 - Math.min(1, Math.max(0, away));
        const settle = settled * settled * (3 - 2 * settled);
        const flapShape = foldPolygon(width, height, fold, "flap", corner.origin);
        const xs = flapShape.map(([x]) => x);
        const ys = flapShape.map(([, y]) => y);
        Object.assign(ear.style, {
          left: `${Math.min(...xs)}px`,
          top: `${Math.min(...ys)}px`,
          width: `${Math.max(...xs) - Math.min(...xs)}px`,
          height: `${Math.max(...ys) - Math.min(...ys)}px`,
          opacity: settle.toFixed(3),
          display: settle > 0 && flapShape.length ? "block" : "none",
        });
        gloss.style.opacity = (1 - settle).toFixed(3);
        shadow.style.opacity = moving
          ? (Math.min(1, (1 - progress) * 3) * (1 - settle)).toFixed(3)
          : "0";
        flap.style.visibility = moving ? "visible" : "hidden";
      },
    };
  };

  const old = snapshot.clone;
  Object.assign(old.style, {
    position: "absolute",
    top: `${snapshot.rect.top}px`,
    left: "0px",
    width: `${snapshot.rect.width}px`,
    margin: "0",
  });
  old.classList.add("page-turn__sheet");
  const saved = {
    position: main.style.position,
    zIndex: main.style.zIndex,
    clipPath: main.style.clipPath,
    background: main.style.background,
    minHeight: main.style.minHeight,
  };
  const bundle = bundleBetween(snapshot.from, snapshot.to);
  let turning: Leaf;
  if (direction === "forward") {
    // The old page turns away, with the sections between inside it; the new page waits in place.
    turning = leaf(Z.top, old, -snapshot.rect.top, bundle);
  } else {
    // The old page waits underneath and the live page, with the sections between inside it,
    // lands on it, on a solid sheet of paper so nothing shows through it.
    frame(Z.under).append(old);
    // A grimoire leaf is already solid paper with its own glow: painting it plain while it turns
    // would darken it, and it would light up again the moment the turn ends.
    const ownPaper = getComputedStyle(main).backgroundColor;
    const solid = !/^(transparent|rgba\(.*,\s*0\))$/.test(ownPaper);
    Object.assign(main.style, {
      position: "relative",
      zIndex: String(Z.live),
      background: solid ? main.style.background : "rgb(var(--fate-bg))",
      minHeight: "100dvh",
    });
    turning = leaf(Z.top, main, -rect.top, bundle, false);
  }
  document.body.append(...frames);
  document.documentElement.dataset.pageTurning = "";

  // Forward the turn ends as the leaf leaves the page, with the rustle; the rest of its sweep is
  // out of view. Laying a leaf back down is a gentler move: it spans the same stretch of the
  // sweep a little slower, landing as the rustle dies away.
  const sweep = turnDuration(bundle);
  const inView = sweep * leafGoneAt(width, height, corner);
  const total = Math.round(direction === "backward" ? inView * 1.15 : inView);
  // Forward, the leaf lifts slowly from the ear and flies off, the rest of its sweep out of view.
  // Backward it must not spend that sweep out of view and then rush in, its whole glowing back
  // flashing over the page in a frame or two. It comes in from the edge it would leave by, and
  // its fold line travels evenly from there to the ear (easing in and out), however unevenly
  // the curve's progress would carry it across the page.
  const reachFrom =
    direction === "backward"
      ? foldReach(width, height, leafGoneAt(width, height, corner) * 0.99, corner)
      : 0;
  const reachTo = direction === "backward" ? foldReach(width, height, 0, corner) : 0;
  const easeSine = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
  const poseAt = (elapsed: number) => {
    if (direction === "forward") return turning.pose(Math.min(1, Math.max(0, elapsed / sweep)));
    const t = Math.min(1, Math.max(0, elapsed / total));
    if (t >= 1) return turning.pose(0);
    const reach = reachFrom + (reachTo - reachFrom) * easeSine(t);
    turning.pose(progressAtReach(width, height, reach, corner));
  };

  // The leaf rustles as it lifts; a bundle rustles a few times over, like a handful of pages.
  const rustles = Array.from({ length: Math.min(1 + bundle, 4) }, (_, index) =>
    scheduleUiSfx("pageTurn", index * 45),
  );

  let raf = 0;
  let done = false;
  // Hidden tabs pause animation frames; the timer still clears the layers off the new page.
  const fallback = window.setTimeout(() => finish(), total + 600);
  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    window.clearTimeout(fallback);
    rustles.forEach((cancel) => cancel());
    frames.forEach((holder) => holder.remove());
    Object.assign(main.style, saved);
    delete document.documentElement.dataset.pageTurning;
  };
  // The clock starts at the first frame the browser paints, not when the turn is set up: the new
  // page is still being laid out then, and a turn timed from before that would leap ahead on
  // its first painted frame.
  let started = -1;
  poseAt(0);
  const step = (now: number) => {
    if (started < 0) started = now;
    const elapsed = now - started;
    poseAt(elapsed);
    if (elapsed < total) raf = requestAnimationFrame(step);
    else finish();
  };
  raf = requestAnimationFrame(step);
  return finish;
}
