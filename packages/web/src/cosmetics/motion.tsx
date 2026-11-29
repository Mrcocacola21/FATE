import { useSyncExternalStore, type CSSProperties } from "react";
import type { CosmeticKind } from "../../../rules/src/cosmetics/unlocks";
import { FRAME_ART, isFrameId, type FrameId } from "../figures/frames";
import {
  BACKDROP_ART,
  DICE_ART,
  isBackdropId,
  isDiceId,
  type BackdropId,
  type DiceId,
} from "./catalog";

/**
 * Animated (premium) cosmetics: a short seamless loop over a still first frame. The still is the
 * poster while the video loads, the thumbnail where motion is not wanted, and the whole picture
 * for a player who asked the system for reduced motion.
 */
interface Loop {
  webm: string;
  mp4: string;
  /**
   * For a frame: "screen" lays a glow filmed on black over the still frame; "replace" shows the
   * filmed frame itself, cut to the still's shape (when the still and the film differ in light).
   */
  blend?: "screen" | "replace";
}

// Each URL is written out in full: Vite only bundles an asset whose path it can read statically.
export const FRAME_MOTION: Partial<Record<FrameId, Loop>> = {
  "living-gold": {
    webm: new URL("../assets/frames/living-gold.webm", import.meta.url).href,
    mp4: new URL("../assets/frames/living-gold.mp4", import.meta.url).href,
  },
  "moonlit-arch": {
    webm: new URL("../assets/frames/moonlit-arch.webm", import.meta.url).href,
    mp4: new URL("../assets/frames/moonlit-arch.mp4", import.meta.url).href,
    blend: "replace",
  },
};
export const BACKDROP_MOTION: Partial<Record<BackdropId, Loop>> = {
  "candlelit-archive": {
    webm: new URL("../assets/backdrops/candlelit-archive.webm", import.meta.url).href,
    mp4: new URL("../assets/backdrops/candlelit-archive.mp4", import.meta.url).href,
  },
  "moon-beyond-the-clouds": {
    webm: new URL("../assets/backdrops/moon-beyond-the-clouds.webm", import.meta.url).href,
    mp4: new URL("../assets/backdrops/moon-beyond-the-clouds.mp4", import.meta.url).href,
  },
  "awakened-runes": {
    webm: new URL("../assets/backdrops/awakened-runes.webm", import.meta.url).href,
    mp4: new URL("../assets/backdrops/awakened-runes.mp4", import.meta.url).href,
  },
};
export const DICE_MOTION: Partial<Record<DiceId, Loop>> = {
  "crimson-veins": {
    webm: new URL("../assets/dice/crimson-veins.webm", import.meta.url).href,
    mp4: new URL("../assets/dice/crimson-veins.mp4", import.meta.url).href,
  },
};

/** Whether an item moves: the shop marks these as animated. */
export function isAnimatedCosmetic(kind: CosmeticKind, id: string): boolean {
  if (kind === "frame") return isFrameId(id) && !!FRAME_MOTION[id];
  if (kind === "backdrop") return isBackdropId(id) && !!BACKDROP_MOTION[id];
  if (kind === "dice") return isDiceId(id) && !!DICE_MOTION[id];
  return false;
}

const REDUCE = "(prefers-reduced-motion: reduce)";
function subscribe(onChange: () => void) {
  const media = globalThis.matchMedia?.(REDUCE);
  media?.addEventListener?.("change", onChange);
  return () => media?.removeEventListener?.("change", onChange);
}
/** True when the system asks for less motion, or where there is no browser to ask. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => globalThis.matchMedia?.(REDUCE).matches ?? true,
    () => true,
  );
}

/** One looping, silent video; nothing at all when motion is reduced (the still stays). */
export function LoopVideo({
  loop: source,
  poster,
  className,
  style,
  blend,
}: {
  loop: Loop | undefined;
  poster: string;
  className: string;
  style?: CSSProperties;
  blend?: "screen" | "replace";
}) {
  const reduced = useReducedMotion();
  if (!source || reduced) return null;
  return (
    <video
      className={className}
      style={style}
      data-blend={blend}
      poster={poster}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      aria-hidden="true"
      tabIndex={-1}
      disablePictureInPicture
    >
      <source src={source.webm} type="video/webm" />
      <source src={source.mp4} type="video/mp4" />
    </video>
  );
}

/**
 * A figure frame: the still RGBA frame, and for an animated one its glow laid over it. The glow
 * is filmed on black, so `mix-blend-mode: screen` drops the black and keeps the light, and the
 * still frame's alpha masks it to the frame's shape.
 */
export function FrameArt({ frame, className }: { frame: FrameId; className: string }) {
  return (
    <>
      <img className={className} src={FRAME_ART[frame]} alt="" draggable={false} />
      <LoopVideo
        loop={FRAME_MOTION[frame]}
        poster={FRAME_ART[frame]}
        className={`${className} frame-motion`}
        blend={FRAME_MOTION[frame]?.blend ?? "screen"}
        // The still frame's alpha cuts the glow to the frame's silhouette, so its black never shows
        // even where blending is unavailable (a dimmed or filtered card).
        style={{ "--frame-mask": `url("${FRAME_ART[frame]}")` } as CSSProperties}
      />
    </>
  );
}

/**
 * The moving picture of an animated backdrop, for a container that draws the still as a CSS
 * background: it fills the container under its content. Callers drop their still image while it
 * plays (see `backdropStill`), so the shading over the picture stays on top.
 */
export function BackdropMotion({
  backdrop,
  className = "",
}: {
  backdrop: string | null | undefined;
  className?: string;
}) {
  if (!isBackdropId(backdrop)) return null;
  return (
    <LoopVideo
      loop={BACKDROP_MOTION[backdrop]}
      poster={BACKDROP_ART[backdrop]}
      className={className ? `backdrop-motion ${className}` : "backdrop-motion"}
    />
  );
}

/** The still for a CSS background: none while the video plays in its place. */
export function useBackdropStill(backdrop: string | null | undefined): string | null {
  const reduced = useReducedMotion();
  if (!isBackdropId(backdrop)) return null;
  return BACKDROP_MOTION[backdrop] && !reduced ? "none" : `url("${BACKDROP_ART[backdrop]}")`;
}

/** The moving face of an animated die, cut to the face's shape by the face it sits in. */
export function DieMotion({ dice }: { dice: DiceId }) {
  return (
    <LoopVideo loop={DICE_MOTION[dice]} poster={DICE_ART[dice]} className="fate-die__motion" />
  );
}
