/**
 * Drag a figure from the deployment list onto the board. Clicking a row and then a cell still
 * works; dragging is the same choice made with one gesture. While the pointer is held, a blue
 * sketch of the token follows it and a stream of runes runs from the row to the sketch. When it
 * is let go over a cell the board offers for placement, the runes fly from the row into that
 * cell and, as they land, the cell is clicked: the ordinary placement goes to the server and the
 * figure's own arrival effect takes over.
 *
 * Nothing here changes the game state directly, so the drag can never place a figure that a
 * click could not.
 */

import {
  budget,
  flicker,
  glyph,
  layer,
  reduced,
  streamRunes,
} from "../../features/runes/runeMagic";

const START_DISTANCE = 6;
const TRAIL_RUNES = 70;
/** How far the stream spreads to each side at its widest, in px. */
const STREAM_WIDTH = 26;
/** Time for one rune to travel from the row into the sketch, in ms. */
const STREAM_TRIP_MS = 1100;
const DROP_FLIGHT_MS = 560;

type Point = { x: number; y: number };

export interface PlacementDragOptions {
  /** The row the figure comes from: the trail starts here and the drop's runes leave from it. */
  source: HTMLElement;
  /** Arch token art for the sketch. */
  art: string;
  /** Picks the figure for placement, as a click on its row does. */
  onStart: () => void;
}

/** A cell the board currently offers for placement, under a point of the window. */
function placementCellAt(point: Point): HTMLButtonElement | null {
  const hit = document.elementFromPoint(point.x, point.y);
  const cell = hit?.closest<HTMLButtonElement>(".board-cell");
  return cell && cell.dataset.highlight === "place" && !cell.disabled ? cell : null;
}

function centre(element: Element): Point {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** The current board's cell size, so the sketch is as big as the token it becomes. */
function cellSize(): number {
  const cell = document.querySelector(".board-cell");
  return cell ? Math.max(36, Math.min(96, cell.getBoundingClientRect().width)) : 56;
}

/** Point on the trail's curve, which sags a little like a thrown rope. */
function along(from: Point, to: Point, t: number): Point {
  const bend = {
    x: (from.x + to.x) / 2,
    y: (from.y + to.y) / 2 - Math.min(140, Math.hypot(to.x - from.x, to.y - from.y) * 0.22),
  };
  const u = 1 - t;
  return {
    x: u * u * from.x + 2 * u * t * bend.x + t * t * to.x,
    y: u * u * from.y + 2 * u * t * bend.y + t * t * to.y,
  };
}

/**
 * Call from the row's pointerdown. The drag only begins once the pointer has moved a few pixels,
 * so a plain click on the row behaves exactly as before.
 */
export function beginPlacementDrag(down: PointerEvent, options: PlacementDragOptions): void {
  if (down.button !== 0) return;
  const origin: Point = { x: down.clientX, y: down.clientY };
  let pointer = origin;
  let started = false;
  let sketch: HTMLElement | null = null;
  // Each rune keeps to its own lane of the stream, at its own pace.
  let trail: {
    rune: HTMLElement;
    stop: () => void;
    lane: number;
    pace: number;
    seed: number;
  }[] = [];
  let frame = 0;
  let hovered: HTMLButtonElement | null = null;
  // The sketch hangs from the pointer on a spring: it trails a little behind, swings as it is
  // carried and settles with a small bounce, which is what makes it feel held rather than glued.
  let body = { ...origin };
  let speed = { x: 0, y: 0 };
  let lean = 0;
  let pitch = 0;
  let lastFrame = 0;
  const plain = reduced();

  const setHovered = (cell: HTMLButtonElement | null) => {
    if (hovered === cell) return;
    hovered?.removeAttribute("data-drop-target");
    hovered = cell;
    hovered?.setAttribute("data-drop-target", "true");
  };

  const render = () => {
    frame = 0;
    if (!sketch) return;
    const cell = placementCellAt(pointer);
    setHovered(cell);
    // Over an offered cell the sketch settles into it, so the player sees where it will stand.
    const goal = cell ? centre(cell) : pointer;
    const now = performance.now();
    const dt = Math.min(0.05, lastFrame ? (now - lastFrame) / 1000 : 1 / 60);
    lastFrame = now;
    if (plain) {
      body = { ...goal };
      speed = { x: 0, y: 0 };
    } else {
      const stiffness = cell ? 320 : 220;
      const damping = 2 * Math.sqrt(stiffness) * (cell ? 0.55 : 0.75);
      speed.x += ((goal.x - body.x) * stiffness - speed.x * damping) * dt;
      speed.y += ((goal.y - body.y) * stiffness - speed.y * damping) * dt;
      body.x += speed.x * dt;
      body.y += speed.y * dt;
    }
    // It swings like a card held by its top edge and tips toward where it is going.
    const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
    // A chip in the hand tips its face toward where it is carried: sideways motion turns it
    // about its upright axis and shows its edge, up and down motion tips it forward or back.
    lean += (clamp(speed.x * 0.07, 48) - lean) * Math.min(1, dt * 10);
    pitch += (clamp(-speed.y * 0.07, 44) - pitch) * Math.min(1, dt * 10);
    const lift = Math.min(0.14, Math.hypot(speed.x, speed.y) / 9000);
    const idle = plain ? 0 : 1;
    const bob = Math.sin(now / 420) * 2.5 * idle;
    const sway = Math.sin(now / 760) * 3 * idle;
    const turn = Math.sin(now / 1100) * 14 * idle;
    const nod = Math.sin(now / 900 + 1) * 9 * idle;
    const target = { x: body.x, y: body.y + bob };
    sketch.style.transform =
      `translate(${target.x}px, ${target.y}px) translate(-50%, -55%) perspective(420px) ` +
      `rotateZ(${(lean * 0.18 + sway).toFixed(2)}deg) rotateX(${(pitch + nod).toFixed(2)}deg) ` +
      `rotateY(${(lean + turn).toFixed(2)}deg) scale(${((cell ? 1.06 : 1) + lift).toFixed(3)})`;
    sketch.dataset.snapped = cell ? "true" : "false";
    const from = centre(options.source);
    trail.forEach(({ rune, lane, pace, seed }) => {
      const t = (seed + (now / STREAM_TRIP_MS) * pace) % 1;
      const p = along(from, target, t);
      // Sideways from the curve: the stream leaves the row narrow, swells, and narrows again
      // as it pours into the sketch.
      const ahead = along(from, target, Math.min(1, t + 0.01));
      const dx = ahead.x - p.x;
      const dy = ahead.y - p.y;
      const length = Math.hypot(dx, dy) || 1;
      const swell = Math.sin(t * Math.PI) ** 0.8;
      const drift = lane * STREAM_WIDTH * swell + Math.sin(now / 260 + seed * 40) * 3 * swell;
      const x = p.x + (-dy / length) * drift;
      const y = p.y + (dx / length) * drift;
      // Fading in at the row, shrinking into the sketch at the end.
      const enter = Math.min(1, t / 0.08);
      const sink = t > 0.82 ? 1 - (t - 0.82) / 0.18 : 1;
      rune.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${0.45 + 0.55 * sink})`;
      rune.style.opacity = String(enter * sink * 0.95);
    });
    frame = requestAnimationFrame(render);
  };

  const start = () => {
    started = true;
    body = { ...pointer };
    options.onStart();
    document.body.classList.add("placement-dragging");
    const size = cellSize() * 0.84;
    sketch = document.createElement("div");
    sketch.className = "placement-sketch";
    sketch.style.width = `${Math.round(size * (5 / 6))}px`;
    sketch.style.height = `${Math.round(size)}px`;
    // A real chip has a body: stacked rims under the face give it a visible edge when it tips.
    for (let depth = 6; depth >= 1; depth -= 1) {
      const rim = document.createElement("span");
      rim.className = "placement-sketch__rim";
      rim.style.transform = `translateZ(${-depth * 1.6}px)`;
      sketch.append(rim);
    }
    const face = document.createElement("span");
    face.className = "placement-sketch__face";
    sketch.append(face);
    const img = document.createElement("img");
    img.src = options.art;
    img.alt = "";
    face.append(img);
    layer().append(sketch);
    if (!plain) {
      trail = Array.from({ length: budget(TRAIL_RUNES) }, () => {
        const rune = document.createElement("span");
        rune.className = "rune-glyph rune-glyph--blue placement-trail-rune";
        rune.textContent = glyph();
        rune.style.opacity = "0";
        layer().append(rune);
        return {
          rune,
          stop: flicker(rune),
          lane: (Math.random() * 2 - 1) * Math.random() ** 0.4,
          pace: 0.75 + Math.random() * 0.5,
          seed: Math.random(),
        };
      });
    }
    render();
  };

  const clear = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key);
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    setHovered(null);
    document.body.classList.remove("placement-dragging");
    trail.forEach(({ rune, stop }) => {
      stop();
      rune.remove();
    });
    trail = [];
  };

  const dropSketch = (landed: boolean) => {
    const element = sketch;
    sketch = null;
    if (!element) return;
    if (plain || typeof element.animate !== "function") {
      element.remove();
      return;
    }
    element
      .animate(
        landed
          ? [{ opacity: 0.9 }, { opacity: 0, filter: "brightness(2) blur(2px)" }]
          : [{ opacity: 0.9 }, { opacity: 0, transform: `${element.style.transform} scale(0.6)` }],
        { duration: landed ? DROP_FLIGHT_MS : 220, easing: "ease-in", fill: "forwards" },
      )
      .finished.then(
        () => element.remove(),
        () => element.remove(),
      );
  };

  function move(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!started && Math.hypot(pointer.x - origin.x, pointer.y - origin.y) >= START_DISTANCE) {
      start();
    }
    if (started) event.preventDefault();
  }

  function up(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return;
    pointer = { x: event.clientX, y: event.clientY };
    const cell = started ? placementCellAt(pointer) : null;
    clear();
    if (!started) return;
    dropSketch(!!cell);
    if (!cell) return;
    // The runes leave the list for the cell; as they arrive the cell is clicked, so the arrival
    // effect of the placed figure follows straight on from them.
    void streamRunes(options.source, cell, { tone: "blue", count: 16, duration: DROP_FLIGHT_MS });
    window.setTimeout(
      () => {
        if (cell.isConnected && cell.dataset.highlight === "place" && !cell.disabled) cell.click();
      },
      plain ? 0 : DROP_FLIGHT_MS,
    );
  }

  function cancel(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return;
    clear();
    dropSketch(false);
  }

  function key(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    clear();
    dropSketch(false);
  }

  window.addEventListener("pointermove", move, { passive: false });
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key);
}
