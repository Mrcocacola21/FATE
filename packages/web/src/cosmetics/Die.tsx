import type { CSSProperties, ReactNode } from "react";
import { DEFAULT_DICE, DICE_ART, DICE_INK, dieShape, isDiceId, type DiceId } from "./catalog";
import { DieMotion } from "./motion";

/**
 * One die as the player who rolled it owns it: their material, cut to the shape its sides call
 * for (a coin for d2, a cube to d6, an octahedron to d8, a decahedron beyond), the number on top.
 */
export function Die({
  value,
  sides = 6,
  dice,
  className = "",
  children,
  ...rest
}: {
  value?: number | null;
  sides?: number;
  /** The roller's dice; anything unknown rolls the default. */
  dice?: string | null;
  className?: string;
  children?: ReactNode;
} & Omit<React.HTMLAttributes<HTMLSpanElement>, "children">) {
  const material: DiceId = isDiceId(dice) ? dice : DEFAULT_DICE;
  const { ink, glow } = DICE_INK[material];
  return (
    <span
      {...rest}
      className={`fate-die ${className}`}
      data-shape={dieShape(sides)}
      data-material={material}
      style={
        {
          "--die-art": `url("${DICE_ART[material]}")`,
          "--die-ink": ink,
          "--die-glow": glow,
          ...rest.style,
        } as CSSProperties
      }
    >
      <span className="fate-die__face" aria-hidden="true">
        <DieMotion dice={material} />
      </span>
      <span className="fate-die__value">{children ?? value ?? ""}</span>
    </span>
  );
}
