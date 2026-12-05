import { Component, createRef, type HTMLAttributes } from "react";
import { dissolvePage, gatherPage, snapshotPage, veiled, type PageSnapshot } from "./pageRunes";
import {
  dissolveBlock,
  gatherBlock,
  glow,
  magicCircle,
  placeOfChild,
  type ChildPlace,
  type RuneTone,
} from "./runeMagic";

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
  /** Where its first shown child stood: the copy is lined up by it, not by the part's own box. */
  child?: ChildPlace;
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
        child: placeOfChild(part),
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
        dissolveBlock(old.ghost, tone, old.rect, old.child);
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

/**
 * What a part's look owes to the page around it: what it inherits, and what rules written for
 * its place on the page give it (`.competitive-identity .competitive-player`, a line hidden on
 * low screens, a tighter margin). A copy floating over the window loses all of that.
 */
const PLACED = [
  "display",
  "visibility",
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
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "rowGap",
  "columnGap",
  "flexDirection",
  "flexWrap",
  "justifyContent",
  "alignItems",
] as const;

/**
 * A copy of a part that keeps its look away from the page: every element of it is given the
 * styles it has where it stands, so where it comes apart it is exactly what was there, at the
 * same place, with nothing the page hid showing and nothing moved.
 */
function detachedCopy(part: HTMLElement): HTMLElement {
  const copy = part.cloneNode(true) as HTMLElement;
  const originals = [part, ...Array.from(part.querySelectorAll<HTMLElement>("*"))];
  const copies = [copy, ...Array.from(copy.querySelectorAll<HTMLElement>("*"))];
  originals.forEach((original, index) => {
    const target = copies[index];
    if (!(original instanceof HTMLElement) || !(target instanceof HTMLElement)) return;
    const style = getComputedStyle(original);
    for (const key of PLACED) target.style[key] = style[key];
  });
  return copy;
}
