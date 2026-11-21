import { Component, createRef, type HTMLAttributes } from "react";
import { dissolvePage, gatherPage, snapshotPage, veiled, type PageSnapshot } from "./pageRunes";
import type { RuneTone } from "./runeMagic";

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

  getSnapshotBeforeUpdate(previous: RunePageProps): PageSnapshot | null {
    if (Object.is(previous.turn, this.props.turn)) return null;
    // A page that has only just arrived is brought by whatever brought it (a page turn, runes
    // of the chapter): its first content settling in is not a turn of its own, and runes over
    // a turning leaf would only tangle with it.
    if (previous.turn === undefined || previous.turn === null) return null;
    if (typeof performance !== "undefined" && performance.now() - this.mountedAt < 1200)
      return null;
    if (typeof document !== "undefined" && document.querySelector?.(".page-turn__sheet"))
      return null;
    return snapshotPage(this.page.current);
  }

  componentDidUpdate(_: RunePageProps, __: unknown, snapshot: PageSnapshot | null) {
    if (!snapshot) return;
    // The page is still here, only changed: its old look comes apart in its own place.
    dissolvePage(snapshot, this.props.tone, { inPlace: true });
    gatherPage(this.page.current, { tone: this.props.tone });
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
