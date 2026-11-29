import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../i18n";

const GAP = 32;

/**
 * Content laid out as the leaves of a book instead of a scroll: it flows into columns as tall as
 * the space it is given, one column shows at a time, and the arrows below turn to the next. A
 * page always ends on a whole row (rows ask `break-inside: avoid`), so nothing is cut in half.
 */
export function FitPages({
  children,
  className = "",
  label,
}: {
  children: ReactNode;
  className?: string;
  /** Names the pager for screen readers. */
  label: string;
}) {
  const { t } = useI18n();
  const viewport = useRef<HTMLDivElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(0);

  const measure = useCallback(() => {
    const box = viewport.current;
    const content = flow.current;
    if (!box || !content) return;
    const next = box.clientWidth;
    setWidth(next);
    // Columns past the first overflow sideways; their count is the number of leaves.
    const count =
      next > 0 ? Math.max(1, Math.round((content.scrollWidth + GAP) / (next + GAP))) : 1;
    setPages(count);
    setPage((current) => Math.min(current, count - 1));
  }, []);
  useLayoutEffect(() => {
    measure();
    // Without a layout engine (tests, old browsers) there is nothing to measure: one leaf.
    if (typeof ResizeObserver === "undefined" || typeof MutationObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    if (viewport.current) observer.observe(viewport.current);
    if (flow.current) observer.observe(flow.current);
    // New rows (a claim, a filter) change the count without resizing the box.
    const mutations = new MutationObserver(measure);
    if (flow.current) mutations.observe(flow.current, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, [measure]);

  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const shift = page * (width + GAP) * (rtl ? 1 : -1);
  // A control reached with the keyboard on another leaf turns to it.
  const follow = (target: EventTarget) => {
    const box = viewport.current;
    const content = flow.current;
    if (!box || !content || !(target instanceof HTMLElement) || width === 0) return;
    const at = target.getBoundingClientRect();
    const all = content.getBoundingClientRect();
    // Where the control lies along the columns, from the first column's edge.
    const offset = rtl ? all.right - at.right : at.left - all.left;
    const leaf = Math.floor(offset / (width + GAP));
    if (leaf !== page && leaf >= 0 && leaf < pages) setPage(leaf);
    box.scrollLeft = 0;
  };

  return (
    <div className={`fit-pages ${className}`}>
      <div className="fit-pages__viewport" ref={viewport} onFocus={(event) => follow(event.target)}>
        <div
          className="fit-pages__flow"
          ref={flow}
          style={{
            width: width || undefined,
            columnWidth: width || undefined,
            columnGap: GAP,
            transform: `translateX(${shift}px)`,
          }}
        >
          {children}
        </div>
      </div>
      {pages > 1 && (
        <nav className="fit-pages__nav" aria-label={label}>
          <button
            type="button"
            className="fit-pages__turn"
            disabled={page === 0}
            aria-label={t("matches.previous")}
            onClick={() => setPage((current) => Math.max(0, current - 1))}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <span className="fit-pages__count" aria-live="polite">
            {t("matches.page", { page: page + 1, total: pages })}
          </span>
          <button
            type="button"
            className="fit-pages__turn"
            disabled={page >= pages - 1}
            aria-label={t("matches.next")}
            onClick={() => setPage((current) => Math.min(pages - 1, current + 1))}
          >
            <span aria-hidden="true">›</span>
          </button>
        </nav>
      )}
    </div>
  );
}
