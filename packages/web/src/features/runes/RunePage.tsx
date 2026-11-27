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
  /**
   * The page is made of named parts (`data-rune-part`): on a turn only the parts that changed
   * are rewritten in runes, and what stays the same stays put. When nothing on it changed, the
   * page answers the turn instead: a ring of runes passes round its focus (`data-rune-focus`).
   */
  parts?: boolean;
};

/** A named part of a page as it was just before a turn. */
interface PartSnapshot {
  key: string;
  html: string;
  rect: DOMRect;
  ghost: HTMLElement;
}
type Snapshot = { kind: "page"; page: PageSnapshot } | { kind: "parts"; parts: PartSnapshot[] };

const partsOf = (page: HTMLElement) =>
  Array.from(page.querySelectorAll<HTMLElement>("[data-rune-part]"));

/**
 * A page that turns in runes: its letters become runes as it leaves or changes, and the runes
 * fly onto the letters of the page that takes its place. A class, because the page has to be
 * copied just before React changes it.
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
    if (this.props.parts && page)
      return {
        kind: "parts",
        parts: partsOf(page).map((part) => ({
          key: part.dataset.runePart!,
          html: part.innerHTML,
          rect: part.getBoundingClientRect(),
          ghost: part.cloneNode(true) as HTMLElement,
        })),
      };
    const snapshot = snapshotPage(page);
    return snapshot ? { kind: "page", page: snapshot } : null;
  }

  componentDidUpdate(_: RunePageProps, __: unknown, snapshot: Snapshot | null) {
    if (!snapshot) return;
    const { tone } = this.props;
    if (snapshot.kind === "page") {
      // The page is still here, only changed: its old look comes apart in its own place.
      dissolvePage(snapshot.page, tone, { inPlace: true });
      gatherPage(this.page.current, { tone });
      return;
    }
    const page = this.page.current;
    if (!page) return;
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
      gatherBlock(part, { tone, delay: 120 + index * 90 });
    });
    resonate(page.querySelector("[data-rune-focus]"), tone, changed.length ? 260 : 0);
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
function resonate(focus: Element | null, tone: RuneTone | undefined, delay: number) {
  if (!focus) return;
  window.setTimeout(() => {
    if (!focus.isConnected) return;
    const close = magicCircle(focus, { tone: tone ?? "gold", padding: 14 });
    glow(focus, tone ?? "gold");
    window.setTimeout(close, 650);
  }, delay);
}
