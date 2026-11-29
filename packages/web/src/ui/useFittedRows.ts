import { useEffect, useState, type RefObject } from "react";

const DESKTOP = "(min-width: 1024px) and (min-height: 600px)";

/**
 * How many rows of `rowHeight` fit between the top of `anchor` and the bottom of the screen,
 * less `reserve` (a pager, the leaf's bottom margin), so a list asks for one screenful per page.
 * Null on phones and small screens, where the page scrolls as usual; undefined until measured.
 */
export function useFittedRows(
  anchor: RefObject<HTMLElement | null>,
  rowHeight: number,
  reserve: number,
  min = 3,
): number | null | undefined {
  const [rows, setRows] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) {
      setRows(null);
      return;
    }
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const element = anchor.current;
        if (!element || !window.matchMedia(DESKTOP).matches) {
          setRows(null);
          return;
        }
        const top = element.getBoundingClientRect().top + window.scrollY;
        setRows(Math.max(min, Math.floor((window.innerHeight - top - reserve) / rowHeight)));
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [anchor, rowHeight, reserve, min]);
  return rows;
}
