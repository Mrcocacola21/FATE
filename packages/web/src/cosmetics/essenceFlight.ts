import { useEffect, useRef, useState } from "react";
import { budget, layer, reduced } from "../features/runes/runeMagic";
import { noMotion } from "../ui/effects";

/**
 * Claimed essence flies home: drops burst out of what paid them and arc into the balance on the
 * account card, and the balance there counts up once they land. Decoration only: the server's
 * balance is already right, and with reduced motion nothing flies and the number just changes.
 */

const DROP_ART = new URL("../assets/ui/essence@2x.webp", import.meta.url).href;
const BALANCE = '[data-testid="sidebar-essence"]';

let arrival: Promise<void> = Promise.resolve();

/** Settles when the drops now in the air have landed; the balance waits for it to count. */
export function essenceArrival(): Promise<void> {
  return arrival;
}

type Point = { x: number; y: number };

const centre = (rect: DOMRect): Point => ({
  x: rect.left + rect.width / 2,
  y: rect.top + rect.height / 2,
});

/** Sends drops of essence from `from` to the balance on the account card. */
export function flyEssence(from: Element | null | undefined, amount: number): Promise<void> {
  if (!from || amount <= 0 || reduced()) return Promise.resolve();
  const start = from.getBoundingClientRect();
  if (!start.width) return Promise.resolve();
  const balance = document.querySelector<HTMLElement>(BALANCE);
  const glyph = balance?.querySelector(".essence-glyph")?.getBoundingClientRect();
  // The card sits in the bottom-left corner; when the sidebar is folded away the drops still
  // head there and fade at the edge.
  const to = glyph?.width ? centre(glyph) : { x: 28, y: window.innerHeight - 36 };
  const count = budget(Math.min(14, Math.max(5, Math.round(Math.sqrt(amount) * 1.4))));
  const flights = Array.from({ length: count }, (_, index) =>
    flyDrop(centre(start), to, index, balance ?? null),
  );
  arrival = Promise.all(flights).then(() => undefined);
  return arrival;
}

const random = (min: number, max: number) => min + Math.random() * (max - min);

function flyDrop(from: Point, to: Point, index: number, balance: HTMLElement | null) {
  const drop = document.createElement("img");
  drop.className = "essence-flight";
  drop.src = DROP_ART;
  drop.alt = "";
  drop.draggable = false;
  layer().append(drop);

  // First a burst around the button, then a swooping arc that rises before it falls home.
  const angle = random(0, Math.PI * 2);
  const reach = random(36, 84);
  const burst = { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach * 0.7 };
  const control = {
    x: (burst.x + to.x) / 2 + random(-90, 90),
    y: Math.min(burst.y, to.y) - random(90, 200),
  };
  const at = (point: Point, scale: number, opacity: number, offset: number, spin = 0) => ({
    transform: `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) rotate(${spin}deg) scale(${scale})`,
    opacity,
    offset,
  });
  const spin = random(-40, 40);
  const frames = [at(from, 0.3, 0, 0), at(burst, 1.15, 1, 0.2, spin / 2)];
  const steps = 10;
  for (let step = 1; step <= steps; step++) {
    // Slow out of the burst, quick into the balance.
    const t = (step / steps) ** 1.7;
    const point = {
      x: (1 - t) ** 2 * burst.x + 2 * (1 - t) * t * control.x + t ** 2 * to.x,
      y: (1 - t) ** 2 * burst.y + 2 * (1 - t) * t * control.y + t ** 2 * to.y,
    };
    frames.push(
      at(point, 1.15 - 0.6 * t, step === steps ? 0.2 : 1, 0.2 + (0.8 * step) / steps, spin * t),
    );
  }
  const flight = drop.animate(frames, {
    duration: random(900, 1150),
    delay: 60 * index + random(0, 50),
    easing: "linear",
    fill: "both",
  });
  return flight.finished.then(
    () => {
      drop.remove();
      // Each drop that lands makes the balance swell for a beat.
      balance?.animate(
        [
          { transform: "scale(1)", filter: "none" },
          {
            transform: "scale(1.18)",
            filter: "brightness(1.5) drop-shadow(0 0 8px rgb(222 190 132 / 0.9))",
          },
          { transform: "scale(1)", filter: "none" },
        ],
        { duration: 260, easing: "ease-out" },
      );
    },
    () => drop.remove(),
  );
}

/**
 * The balance as it is shown: when it grows, it waits for the drops in the air to land and then
 * counts up one by one (in bigger steps for a large sum); a fall or the first value just shows.
 */
export function useRisingBalance(value: number | null): { shown: number | null; rising: boolean } {
  const [shown, setShown] = useState(value);
  const [rising, setRising] = useState(false);
  const current = useRef(value);
  useEffect(() => {
    const show = (next: number | null) => {
      current.current = next;
      setShown(next);
    };
    const from = current.current;
    if (value === null || from === null || value <= from || noMotion()) {
      show(value);
      setRising(false);
      return;
    }
    let frame = 0;
    let cancelled = false;
    void essenceArrival().then(() => {
      if (cancelled) return;
      const gain = value - from;
      const duration = Math.min(2400, 600 + gain * 14);
      const started = performance.now();
      setRising(true);
      const step = (now: number) => {
        if (cancelled) return;
        const progress = Math.min(1, (now - started) / duration);
        show(Math.round(from + gain * (1 - (1 - progress) ** 2)));
        if (progress < 1) frame = requestAnimationFrame(step);
        else setRising(false);
      };
      frame = requestAnimationFrame(step);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [value]);
  return { shown, rising };
}
