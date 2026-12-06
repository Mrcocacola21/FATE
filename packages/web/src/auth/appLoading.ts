import { useSyncExternalStore } from "react";
import { ARCH_TOKENS, FIGURE_ARTS } from "../catalog/tokens";
import { RANK_ASSETS } from "../ranks/rankAssets";
import { preloadRoutes } from "../routeChunks";

/**
 * What the book gathers between sign-in and its opening, shown as the seal's ring filling on the
 * cover: the pages' code, the figures and emblems seen first, the fonts. Every part counts as
 * done when it arrives or fails, and the whole never waits longer than `LIMIT_MS`: a slow
 * network opens the book anyway, and what is missing loads as before.
 */
export type LoadingStage = "scroll" | "figures" | "candles";
export interface AppLoading {
  active: boolean;
  stage: LoadingStage;
  /** 0..1 */
  progress: number;
}

const LIMIT_MS = 8000;
let state: AppLoading = { active: false, stage: "scroll", progress: 0 };
const listeners = new Set<() => void>();
function set(next: Partial<AppLoading>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

/** Loads one picture into the browser's cache. */
function image(src: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") return resolve();
    const img = new Image();
    img.decoding = "async";
    img.onload = img.onerror = () => resolve();
    img.src = src;
  });
}

/** Many tasks, counted as they settle. */
function counted(tasks: Array<() => Promise<unknown>>, onEach: () => void) {
  return Promise.all(
    tasks.map((task) =>
      task().then(
        () => onEach(),
        () => onEach(),
      ),
    ),
  );
}

const unique = (values: Iterable<string>) => [...new Set(values)];

/** The figure art the Figure Set and the battle show; fetched quietly after the book opens. */
function preloadFigureArt() {
  const run = () =>
    void counted(
      unique(Object.values(FIGURE_ARTS)).map((src) => () => image(src)),
      () => undefined,
    );
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void) => void })
    .requestIdleCallback;
  if (idle) idle(run);
  else setTimeout(run, 1500);
}

/** Gathers what the first pages need, the ring following it; resolves when the book may open. */
export function gatherApp(): Promise<void> {
  // Without a browser there is no cache to fill. Under the test runner the route imports also
  // compile to synchronous requires of every page, which would stall sign-in for seconds.
  if (typeof document === "undefined") return Promise.resolve();
  const pictures = unique([
    ...Object.values(RANK_ASSETS).map((entry) => entry.asset),
    ...Object.values(ARCH_TOKENS),
  ]);
  const fonts = () =>
    typeof document !== "undefined" && document.fonts?.ready
      ? document.fonts.ready
      : Promise.resolve();
  // Weights: the code is the most, then the pictures, then the fonts.
  let code = 0;
  let pics = 0;
  let candles = 0;
  const update = (stage: LoadingStage) =>
    set({
      stage,
      progress: Math.min(
        1,
        code * 0.55 + (pics / Math.max(1, pictures.length)) * 0.35 + candles * 0.1,
      ),
    });
  set({ active: true, stage: "scroll", progress: 0 });
  const work = (async () => {
    await preloadRoutes((done, total) => {
      code = done / total;
      update("scroll");
    });
    await counted(
      pictures.map((src) => () => image(src)),
      () => {
        pics += 1;
        update("figures");
      },
    );
    update("candles");
    await fonts();
    candles = 1;
    update("candles");
  })();
  const limit = new Promise<void>((resolve) => setTimeout(resolve, LIMIT_MS));
  return Promise.race([work, limit]).then(() => {
    set({ progress: 1 });
    preloadFigureArt();
  });
}

/** The loading is over (the book opened, or sign-in failed). */
export function endAppLoading() {
  set({ active: false, progress: 0, stage: "scroll" });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export function useAppLoading(): AppLoading {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}
