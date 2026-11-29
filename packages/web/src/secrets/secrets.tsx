import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { rewardsApi, type ReportedSecret } from "../api/rewardsApi";
import { authStore, useAuthStore } from "../auth/authStore";
import { useI18n } from "../i18n";
import { Dialog } from "../ui/Dialog";

const FOUND_EVENT = "fate-secret-found";
const asked = new Set<ReportedSecret>();

/**
 * Tells the server about a secret only the interface sees. Once per session per secret; a guest
 * finds nothing. A new find raises the toast that points to the book.
 */
export function discoverSecret(id: ReportedSecret): void {
  if (asked.has(id) || authStore.getState().status !== "authenticated") return;
  asked.add(id);
  rewardsApi.discover(id).then(
    (found) => {
      if (found.isNew) globalThis.dispatchEvent?.(new CustomEvent(FOUND_EVENT, { detail: id }));
    },
    () => asked.delete(id),
  );
}

/** Counts quick taps; `onKnock` fires on the `times`-th tap within `windowMs`. */
export function useKnocks(times: number, windowMs: number, onKnock: () => void) {
  const taps = useRef<number[]>([]);
  return () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((at) => now - at < windowMs), now];
    if (taps.current.length >= times) {
      taps.current = [];
      onKnock();
    }
  };
}

/** The hour of the wolf: playing between three and four at night, the player's own clock. */
export function InsomniaWatch() {
  const signedIn = useAuthStore((state) => state.status === "authenticated");
  useEffect(() => {
    if (signedIn && new Date().getHours() === 3) discoverSecret("insomnia");
  }, [signedIn]);
  return null;
}

/** A short notice when a secret is found: it waits in the book, unnamed until opened there. */
export function SecretToast() {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const found = () => {
      setShown(true);
      clearTimeout(timer);
      timer = setTimeout(() => setShown(false), 6000);
    };
    globalThis.addEventListener?.(FOUND_EVENT, found);
    return () => {
      clearTimeout(timer);
      globalThis.removeEventListener?.(FOUND_EVENT, found);
    };
  }, []);
  if (!shown) return null;
  return (
    <div className="secret-toast" role="status" data-testid="secret-toast">
      <span className="secret-toast__seal" aria-hidden="true">
        ✶
      </span>
      <span className="min-w-0">
        <strong>{t("secrets.foundTitle")}</strong>
        <span>{t("secrets.foundBody")}</span>
      </span>
      <Link to="/achievements" className="btn btn-ghost btn-sm" onClick={() => setShown(false)}>
        {t("secrets.openBook")}
      </Link>
    </div>
  );
}

/**
 * A faint rune in the margin of the rulebook's last title page. Touching it opens a page that is
 * not in the book: a short legend, and the secret.
 */
export function HiddenScroll() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="rules-book__margin-rune"
        aria-label={t("secrets.scrollRune")}
        data-testid="hidden-scroll-rune"
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
          discoverSecret("hidden-scroll");
        }}
      >
        ᛟ
      </button>
      {open && (
        <Dialog
          title={t("secrets.scrollTitle")}
          id="hidden-scroll-title"
          className="hidden-scroll"
          onClose={() => setOpen(false)}
        >
          <div className="hidden-scroll__text">
            <p>{t("secrets.scrollP1")}</p>
            <p>{t("secrets.scrollP2")}</p>
            <p className="hidden-scroll__sign">{t("secrets.scrollSign")}</p>
          </div>
        </Dialog>
      )}
    </>
  );
}
