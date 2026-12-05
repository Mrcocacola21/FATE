import { Component, createRef, type HTMLAttributes } from "react";
import { dissolvePage, gatherPage, snapshotPage, veiled, type PageSnapshot } from "./pageRunes";
import { dissolveBlock, gatherBlock, glow, magicCircle, type RuneTone } from "./runeMagic";

type RunePageProps = HTMLAttributes<HTMLDivElement> & {
  /** When this changes the page turns: what it showed comes apart and the new page gathers. */
  turn?: unknown;
  /** Written out of runes when it first appears. */
  gather?: boolean;
  /** Comes apart into runes when it is taken away, if this holds then. */
  leave?: () => boolean;
  /** What comes apart when the page is taken away: the page itself, or the whole window. */
  leaveScope?: "page" | "app";
  tone?: RuneTone;
};

/** A named part of a page as it was just before a turn. */
interface PartSnapshot {
  key: string;
  html: string;
  rect: DOMRect;
  ghost: HTMLElement;
}
/** The page as it was just before a turn: whole, by its named parts, and its markup. */
interface Snapshot {
  html: string;
  page: PageSnapshot | null;
  parts: PartSnapshot[];
}

const partsOf = (page: HTMLElement) =>
  Array.from(page.querySelectorAll<HTMLElement>("[data-rune-part]"));

/**
 * A page that turns in runes: its letters become runes as it leaves or changes, and the runes
 * fly onto the letters of the page that takes its place. A class, because the page has to be
 * copied just before React changes it.
 *
 * Runes rewrite only what a turn changes. A page that reads exactly as before (the same empty
 * list under another filter, the same rating in another format) is not rewritten into itself:
 * it answers the turn, with a ring of runes round its focus (`data-rune-focus`) or a flare.
 * A page made of named parts (`data-rune-part`) keeps the parts that stayed the same and
 * rewrites only the others.
 */
export class RunePage extends Component<RunePageProps> {
  private page = createRef<HTMLDivElement>();
  private mountedAt = 0;

  componentDidMount() {
    this.mountedAt = typeof performance === "undefined" ? 0 : performance.now();
    if (this.props.gather !== false) gatherPage(this.page.current, { tone: this.props.tone });
  }

  getSnapshotBeforeUpdate(previous: RunePageProps): Snapshot | null {
    if (Object.is(previous.turn, this.props.turn)) return null;
    // A page that has only just arrived is brought by whatever brought it (a page turn, runes
    // of the chapter): its first content settling in is not a turn of its own, and runes over
    // a turning leaf would only tangle with it.
    if (previous.turn === undefined || previous.turn === null) return null;
    if (typeof performance !== "undefined" && performance.now() - this.mountedAt < 1200)
      return null;
    if (typeof document !== "undefined" && document.querySelector?.(".page-turn__sheet"))
      return null;
    const page = this.page.current;
    if (!page) return null;
    return {
      html: page.innerHTML,
      page: snapshotPage(page),
      parts: partsOf(page).map((part) => ({
        key: part.dataset.runePart!,
        html: part.innerHTML,
        rect: part.getBoundingClientRect(),
        ghost: detachedCopy(part),
      })),
    };
  }

  componentDidUpdate(_: RunePageProps, __: unknown, snapshot: Snapshot | null) {
    if (!snapshot) return;
    const { tone } = this.props;
    const page = this.page.current;
    if (!page) return;
    const focus = page.querySelector("[data-rune-focus]");
    // Nothing on the page changed: it answers the turn rather than rewriting itself.
    if (page.innerHTML === snapshot.html) {
      resonate(focus ?? page, tone, 0, !focus);
      return;
    }
    const now = partsOf(page).map((part) => part.dataset.runePart!);
    const was = snapshot.parts.map((part) => part.key);
    const sameParts =
      now.length > 0 && now.length === was.length && now.every((key, i) => key === was[i]);
    if (!sameParts) {
      // The page is still here, only changed: its old look comes apart in its own place.
      dissolvePage(snapshot.page, tone, { inPlace: true });
      gatherPage(page, { tone });
      return;
    }
    const before = new Map(snapshot.parts.map((part) => [part.key, part]));
    const changed = partsOf(page).filter(
      (part) => before.get(part.dataset.runePart!)?.html !== part.innerHTML,
    );
    // What changed comes apart where it stood and is written anew; the rest is left in peace.
    changed.forEach((part, index) => {
      const old = before.get(part.dataset.runePart!);
      if (old) {
        // The old part is copied where it stood, then comes apart there.
        dissolveBlock(old.ghost, tone, old.rect);
      }
      // The page stays where it is: the new part fades in in its own place, it does not rise.
      gatherBlock(part, { tone, delay: 120 + index * 90, still: true });
    });
    resonate(focus, tone, changed.length ? 260 : 0);
  }

  componentWillUnmount() {
    const { leave, leaveScope = "page", tone } = this.props;
    const page = this.page.current;
    // Under the veil the window has already come apart.
    if (!page || veiled() || (leave && !leave())) return;
    // Copied now, while it is all still on screen; React's development check unmounts without
    // taking anything away, and then nothing comes apart.
    const snapshot = snapshotPage(
      leaveScope === "app" ? (document.getElementById("root") ?? page) : page,
    );
    queueMicrotask(() => {
      if (!page.isConnected) dissolvePage(snapshot, tone);
    });
  }

  render() {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { turn, gather, leave, leaveScope, tone, children, ...props } = this.props;
    return (
      <div ref={this.page} {...props}>
        {children}
      </div>
    );
  }
}

/**
 * The page answers a turn: a ring of runes passes round its focus and the focus flares, so a
 * change that leaves the words alone (the same rating in another format, a shrine that reads
 * the same) is still seen to be taken in.
 */
function resonate(
  focus: Element | null,
  tone: RuneTone | undefined,
  delay: number,
  /** No focus to ring: the page itself only flares. */
  flareOnly = false,
) {
  if (!focus) return;
  window.setTimeout(() => {
    if (!focus.isConnected) return;
    glow(focus, tone ?? "gold");
    if (flareOnly) return;
    const close = magicCircle(focus, { tone: tone ?? "gold", padding: 14 });
    window.setTimeout(close, 650);
  }, delay);
}

/** What a part inherits from the page around it, which a copy floating over the window loses. */
const INHERITED = [
  "textAlign",
  "color",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "lineHeight",
  "letterSpacing",
  "textTransform",
  "direction",
] as const;

/**
 * A copy of a part that keeps its look away from the page: the inherited text styles (above all
 * its centring) are written onto it, so where it comes apart it is exactly where it stood.
 */
function detachedCopy(part: HTMLElement): HTMLElement {
  const copy = part.cloneNode(true) as HTMLElement;
  const style = getComputedStyle(part);
  for (const key of INHERITED) copy.style[key] = style[key];
  // A line height is read back in pixels, and pixels would be inherited as they are by smaller
  // lines inside the copy (a 12px caption under a 16px part grows 6px taller, and the copy's
  // words drop below where they stood). As a ratio of the font size each line keeps its own.
  const lineHeight = parseFloat(style.lineHeight);
  const fontSize = parseFloat(style.fontSize);
  if (style.lineHeight.endsWith("px") && lineHeight > 0 && fontSize > 0)
    copy.style.lineHeight = String(+(lineHeight / fontSize).toFixed(4));
  return copy;
}
