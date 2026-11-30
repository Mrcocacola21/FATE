import { useEffectsLevel } from "../../ui/effects";

/**
 * Whether battle effects take their simplified form: below the full visual effects setting (which
 * "auto" lowers for a system that asks for reduced motion, and for weak devices).
 */
export function usePrefersReducedMotion(): boolean {
  return useEffectsLevel() !== "full";
}
