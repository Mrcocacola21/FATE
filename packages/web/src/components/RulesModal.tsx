import {
  Children,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useDialogFocus } from "../ui/useDialogFocus";
import ReactMarkdown, { type Components } from "react-markdown";
import { useI18n } from "../i18n";
import { ClassPatternGrid } from "./rules/ClassPatternGrid";
import { FateSigil } from "../ui/FateSigil";
import { HiddenScroll } from "../secrets/secrets";
import { TacticalIcon } from "../ui/TacticalIcon";
import { roman } from "../layout/GrimoireSheet";
import { playUiSfx, scheduleUiSfx } from "../features/sfx/uiSfx";
import { lowMotion } from "../ui/effects";

function plainText(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) =>
      typeof child === "string" || typeof child === "number"
        ? String(child)
        : isValidElement<{ children?: ReactNode }>(child)
          ? plainText(child.props.children)
          : "",
    )
    .join("");
}

/** Stable anchor for a rulebook section; the table of contents uses the same rule. */
export function rulesSectionId(title: string): string {
  const slug = title
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return `rules-${slug || "section"}`;
}

const CLASS_PATTERNS_ID = "rules-class-patterns";
/** How long the book takes to be taken out and opened, and a leaf to turn (see rulebook.css). */
const OPEN_MS = 2100;
const TURN_MS = 640;
/** Turning past several chapters, the leaves follow one another this far apart. */
const LEAF_STAGGER_MS = 115;
/** At most this many leaves are seen to turn, however far the bookmark is. */
const MAX_LEAVES = 6;

/** The chapters a turn passes through, from the open one to the target, as many as are shown. */
function turnChain(from: number, to: number): number[] {
  const steps = Math.abs(to - from);
  const leaves = Math.min(steps, MAX_LEAVES);
  const direction = Math.sign(to - from);
  return [
    from,
    ...Array.from(
      { length: leaves },
      (_, i) => from + direction * Math.round(((i + 1) * steps) / leaves),
    ),
  ];
}
const CLOSE_MS = 1500;

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

const markdownComponents: Components = {
  h1: ({ children }) => <h1>{children}</h1>,
  h2: ({ children }) => <h2 id={rulesSectionId(plainText(children))}>{children}</h2>,
  h3: ({ children }) => <h3>{children}</h3>,
  p: ({ children }) => <p>{children}</p>,
  ul: ({ children }) => <ul>{children}</ul>,
  ol: ({ children }) => <ol>{children}</ol>,
  li: ({ children }) => <li>{children}</li>,
  strong: ({ children }) => <strong>{children}</strong>,
  em: ({ children }) => <em>{children}</em>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  code: ({ className, children }) =>
    !className ? <code>{children}</code> : <code className="block">{children}</code>,
};

interface Chapter {
  id: string;
  title: string;
  /** The chapter's markdown, its own heading included; null for the class patterns. */
  text: string | null;
}

/** The rulebook's markdown cut into chapters at its "## " headings; the preface opens chapter I. */
function chaptersOf(content: string, patternsTitle: string): Chapter[] {
  const lines = content.split("\n");
  const chapters: Chapter[] = [];
  let preface: string[] = [];
  let current: string[] | null = null;
  for (const line of lines) {
    if (line.startsWith("## ")) {
      const title = line.slice(3).trim();
      current = [line];
      chapters.push({ id: rulesSectionId(title), title, text: "" });
      continue;
    }
    if (current) current.push(line);
    else preface.push(line);
    if (current) chapters[chapters.length - 1].text = current.join("\n");
  }
  for (const chapter of chapters) if (!chapter.text) chapter.text = `## ${chapter.title}`;
  // The book's own title is on the cover; the rest of the preface leads into chapter I.
  preface = preface.filter((line) => !line.startsWith("# "));
  if (chapters.length && preface.join("").trim())
    chapters[0].text = `${preface.join("\n")}\n\n${chapters[0].text}`;
  chapters.push({ id: CLASS_PATTERNS_ID, title: patternsTitle, text: null });
  return chapters;
}

/** The notebook opens and turns only with the full visual effects. */
const reducedMotion = () => lowMotion();

/**
 * The rulebook as a small notebook: it is laid on the table closed, its cover swings open onto a
 * spread (the chapter's title page on the inside of the cover, its text on the right) and its
 * chapters are ribbon bookmarks along the fore-edge. Choosing a bookmark turns the pages.
 */
export function RulesModal({ open, onClose }: RulesModalProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  // Where the book is in its life, read by close() whichever render it was made in.
  const phase = useRef({ opened: reducedMotion(), turning: false, closeQueued: false });
  const shut = () => {
    if (reducedMotion()) {
      onClose();
      return;
    }
    setClosing(true);
    setTimeout(onClose, CLOSE_MS);
  };
  const close = () => {
    const now = phase.current;
    if (closing) return;
    // While the book is still being taken out and opened, a second click (a double click on
    // "Rules" lands on the backdrop) must not put it away again.
    if (!now.opened) return;
    // A page being turned finishes first; the book is put away when it has settled.
    if (now.turning) {
      now.closeQueued = true;
      return;
    }
    shut();
  };
  useDialogFocus(open, dialogRef, close);
  const content = t("rulebook.content");
  const patternsTitle = t("rules.classPatterns");
  const chapters = useMemo(() => chaptersOf(content, patternsTitle), [content, patternsTitle]);
  const [page, setPage] = useState(0);
  const [turn, setTurn] = useState<{ from: number; to: number; forward: boolean } | null>(null);
  const [opened, setOpened] = useState(reducedMotion);
  phase.current.opened = opened;
  phase.current.turning = !!turn;
  useEffect(() => {
    if (!open || opened) return;
    const timer = setTimeout(() => setOpened(true), OPEN_MS);
    return () => clearTimeout(timer);
  }, [open, opened]);
  // Once the last leaf is past the spine, the page it lands on is the destination's: the
  // spread under the leaves is switched then, so no earlier chapter shows through as they settle.
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (!turn) return;
    setLanded(false);
    const lastDelay = (turnChain(turn.from, turn.to).length - 2) * LEAF_STAGGER_MS;
    // A rustle for every leaf as it starts to turn; the first was heard on the click itself.
    const sounds = turnChain(turn.from, turn.to)
      .slice(2)
      .map((_, k) => scheduleUiSfx("pageTurn", (k + 1) * LEAF_STAGGER_MS));
    // Switched only once the last leaf lies flat over it: earlier, the page beside a leaf still
    // in the air would show the destination before the leaf brings it.
    const half = setTimeout(() => setLanded(true), lastDelay + TURN_MS - 30);
    const timer = setTimeout(
      () => {
        setPage(turn.to);
        setTurn(null);
        phase.current.turning = false;
        if (phase.current.closeQueued) {
          phase.current.closeQueued = false;
          shut();
        }
      },
      TURN_MS + (turnChain(turn.from, turn.to).length - 2) * LEAF_STAGGER_MS + 40,
    );
    return () => {
      clearTimeout(half);
      clearTimeout(timer);
      sounds.forEach((cancel) => cancel());
    };
    // shut() only reads props and setters that do not change while the book is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);
  const last = chapters.length - 1;
  const current = Math.min(page, last);

  const goTo = (target: number) => {
    if (closing || turn || target === current || target < 0 || target > last) return;
    playUiSfx("pageTurn");
    if (reducedMotion()) {
      setPage(target);
      return;
    }
    // Cleared with the turn itself, so the first frame of a turn never shows a landed page.
    setLanded(false);
    setTurn({ from: current, to: target, forward: target > current });
  };

  if (!open) return null;

  // Under a turning leaf: going forward the old title stays on the left and the new text is
  // already on the right; going back the new title is already on the left and the old text stays.
  const left = turn ? (turn.forward && !landed ? turn.from : turn.to) : current;
  const right = turn ? (!turn.forward && !landed ? turn.from : turn.to) : current;
  const shown = turn ? turn.to : current;

  const titlePage = (index: number) => (
    <div className="rules-book__title-page">
      <FateSigil className="rules-book__title-seal" />
      <span className="rules-book__chapter">
        {t("shell.chapterNumber", { number: roman(index + 1) })}
      </span>
      <strong className="rules-book__chapter-title">{chapters[index].title}</strong>
      <span className="rules-book__chapter-rule" aria-hidden="true" />
      <span className="rules-book__folio">
        {index + 1} / {chapters.length}
      </span>
    </div>
  );
  const textPage = (index: number, live = false) => {
    const chapter = chapters[index];
    return (
      <div className="rules-book__text rules-modal-body" data-live={live || undefined}>
        {chapter.text !== null ? (
          <ReactMarkdown components={markdownComponents}>{chapter.text}</ReactMarkdown>
        ) : (
          <section aria-labelledby={live ? CLASS_PATTERNS_ID : undefined}>
            <h2 id={live ? CLASS_PATTERNS_ID : undefined}>{chapter.title}</h2>
            <p>{t("rules.patternNote")}</p>
            <div className="mt-4">
              <ClassPatternGrid />
            </div>
          </section>
        )}
      </div>
    );
  };

  // The whole right-hand page, its head and foot included, so a leaf being turned looks exactly
  // like the page it becomes (only the live page has working controls).
  const rightPage = (index: number, live: boolean) => (
    <>
      <header className="rules-book__head">
        <span className="rules-book__kicker">{t("rules.rulebook")}</span>
        <span className="rules-book__tools">
          <button
            type="button"
            className="rules-book__close"
            aria-label={t("common.close")}
            onClick={close}
            tabIndex={live ? undefined : -1}
          >
            <TacticalIcon name="close" />
          </button>
        </span>
      </header>
      {textPage(index, live)}
      <footer className="rules-book__foot">
        <button
          type="button"
          className="rules-book__step"
          disabled={!live || current === 0 || !!turn}
          onClick={() => goTo(current - 1)}
          aria-label={t("rules.previous")}
        >
          ‹
        </button>
        <span className="rules-book__page-number">{roman((live ? shown : index) + 1)}</span>
        <button
          type="button"
          className="rules-book__step"
          disabled={!live || current === last || !!turn}
          onClick={() => goTo(current + 1)}
          aria-label={t("rules.next")}
        >
          ›
        </button>
      </footer>
    </>
  );
  return (
    <div
      ref={dialogRef}
      className="modal-backdrop rules-book-backdrop fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
      data-closing={closing || undefined}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight" && !(event.target instanceof HTMLSelectElement))
          goTo(current + 1);
        if (event.key === "ArrowLeft" && !(event.target instanceof HTMLSelectElement))
          goTo(current - 1);
      }}
    >
      <h2 id="rules-modal-title" className="sr-only">
        {t("rules.title")}
      </h2>
      <div
        className="rules-book"
        data-state={closing ? "closing" : opened ? "open" : "opening"}
        data-turning={turn ? (turn.forward ? "forward" : "back") : undefined}
        style={{ "--turn-ms": `${TURN_MS}ms` } as CSSProperties}
        data-testid="rules-book"
      >
        {/* The right-hand leaf: the chapter's text on a page lying on the back board. */}
        <div className="rules-book__leaf-right">{rightPage(right, !turn)}</div>

        {/* The bookmarks: one ribbon per chapter, standing out of the fore-edge. */}
        <nav className="rules-book__ribbons" aria-label={t("rules.contents")}>
          {chapters.map((chapter, index) => (
            <button
              key={chapter.id}
              type="button"
              className="rules-book__ribbon"
              data-active={index === shown || undefined}
              aria-current={index === shown ? "page" : undefined}
              onClick={() => goTo(index)}
              title={chapter.title}
            >
              <b>{roman(index + 1)}</b>
              <span>{chapter.title}</span>
            </button>
          ))}
        </nav>

        {/* The cover: tooled leather outside; inside, the chapter's title page. */}
        <div className="rules-book__cover" aria-hidden={!opened || undefined}>
          <div className="rules-book__cover-front">
            <span className="rules-book__cover-frame" aria-hidden="true" />
            <FateSigil className="rules-book__cover-seal" />
            <span className="rules-book__cover-title">{t("auth.brand")}</span>
            <span className="rules-book__cover-sub">{t("rules.rulebook")}</span>
          </div>
          <div className="rules-book__cover-back">
            {titlePage(left)}
            {!turn && left === chapters.length - 1 && <HiddenScroll />}
          </div>
        </div>

        {/* The turning leaves, one per chapter passed (a few at most), each a moment after the
            last. A leaf lies between two chapters of the way: on its front the text of the one
            on the right, on its back the title page of the one on the left. */}
        {turn
          ? turnChain(turn.from, turn.to)
              .slice(1)
              .map((_, k, rest) => {
                const chain = turnChain(turn.from, turn.to);
                const count = rest.length;
                const text = turn.forward ? chain[k] : chain[k + 1];
                const title = turn.forward ? chain[k + 1] : chain[k];
                return (
                  <div
                    key={k}
                    className="rules-book__turning"
                    data-direction={turn.forward ? "forward" : "back"}
                    aria-hidden="true"
                    style={
                      {
                        animationDelay: `${k * LEAF_STAGGER_MS}ms`,
                        // On the side it leaves the first leaf lies on top; on the side it
                        // lands, each leaf falls on the ones before it.
                        "--z-from": 10 + count - k,
                        "--z-to": 10 + k,
                      } as CSSProperties
                    }
                  >
                    <div className="rules-book__turning-front">{rightPage(text, false)}</div>
                    <div className="rules-book__turning-back">{titlePage(title)}</div>
                  </div>
                );
              })
          : null}
      </div>
    </div>
  );
}
