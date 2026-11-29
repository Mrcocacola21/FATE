import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { useAuthStore } from "../auth/authStore";
import { authErrorMessage } from "../auth/errorMessage";
import { SessionStatus } from "../auth/SessionStatus";
import { Avatar } from "../profile/Avatar";
import { useI18n } from "../i18n";
import { competitiveApi } from "../play/api";
import { formatCompetitiveRating } from "../ranks/rankProgress";
import { TacticalIcon } from "../ui/TacticalIcon";
import { useOwnCosmetics } from "../cosmetics/catalog";
import { useSyncedCosmetics } from "../cosmetics/CosmeticPicker";
import { useEssenceBalance } from "../cosmetics/ownership";
import { BackdropMotion, useBackdropStill } from "../cosmetics/motion";
import { EssenceGlyph } from "../cosmetics/Essence";

/** The best rating among modes with rated games; null before the first rated game. */
function useBestRating(userId: string | undefined) {
  const [best, setBest] = useState<{ owner: string; rating: number | null } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const load = () =>
      competitiveApi.ratings(userId).then(
        (ratings) => {
          const rated = Object.values(ratings).filter((rating) => rating.ratedGames > 0);
          if (active)
            setBest({
              owner: userId,
              rating: rated.length ? Math.max(...rated.map((rating) => rating.rating)) : null,
            });
        },
        () => {
          /* The rating is a hint on the card; a failed read keeps the last value. */
        },
      );
    void load();
    if (typeof window === "undefined") return () => void (active = false);
    // A rated match ends elsewhere in the app; focus is a cheap moment to catch up.
    const refresh = () => void load();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [userId]);
  return best && best.owner === userId ? best.rating : null;
}

export function AccountMenu({ onNavigate }: { onNavigate: () => void }) {
  // The profile's choices (the picture behind the name) follow the account.
  useSyncedCosmetics();
  const ownCosmetics = useOwnCosmetics();
  const backdropStill = useBackdropStill(ownCosmetics.backdrop);
  const { t, language } = useI18n();
  const { pathname } = useLocation();
  const { status, user, logout, operation, error } = useAuthStore((state) => state);
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  // The menu floats beside the sidebar, so a click anywhere else closes it.
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const close = (event: PointerEvent) => {
      if (!card.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const rating = useBestRating(status === "authenticated" ? user?.id : undefined);
  const essence = useEssenceBalance();
  if (status === "initializing" || status === "unavailable") return <SessionStatus />;
  if (!user || status !== "authenticated")
    return (
      <div className="grid gap-2">
        <Link className="btn btn-primary" to="/login" onClick={onNavigate}>
          {t("auth.login")}
        </Link>
        <Link className="btn btn-ghost" to="/register" onClick={onNavigate}>
          {t("auth.register")}
        </Link>
      </div>
    );
  const name = user.displayName || user.username;
  const backdrop = ownCosmetics.backdrop;
  const ownProfile =
    pathname.replace(/\/$/, "") === "/profile" ||
    (!!user.username && pathname.replace(/\/$/, "") === `/users/${encodeURIComponent(user.username)}`);
  return (
    <div
      ref={card}
      data-testid="sidebar-account"
      className="shell-account__card"
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      {open && (
        <div id="sidebar-account-actions" className="shell-account__actions panel-card-muted grid gap-1 p-2">
          <Link
            className="shell-nav-item"
            to="/profile"
            onClick={() => {
              setOpen(false);
              onNavigate();
            }}
          >
            <TacticalIcon name="profile" />
            {t("profile.title")}
          </Link>
          <button
            type="button"
            className="shell-nav-item"
            disabled={operation !== null}
            data-sign-out=""
            onClick={() => void logout()}
          >
            <TacticalIcon name="logout" />
            {t("auth.logout")}
          </button>
        </div>
      )}
      {/* The player's own picture behind their name in the corner of the book. */}
      <div
        className="shell-account__row player-backdrop"
        data-backdrop={backdrop ?? undefined}
        style={
          backdropStill
            ? ({ "--player-backdrop": backdropStill } as React.CSSProperties)
            : undefined
        }
      >
        <BackdropMotion backdrop={backdrop} />
        <Link
          to="/profile"
          className="shell-account__identity"
          data-testid="sidebar-profile"
          data-tip={t("profile.title")}
          aria-current={ownProfile ? "page" : undefined}
          onClick={onNavigate}
        >
          <span className="shell-account__arch">
            <Avatar
              username={user.username ?? t("auth.account")}
              displayName={user.displayName}
              avatarUrl={user.avatarUrl}
              arch
            />
            <span className="shell-account__presence" aria-hidden="true" />
          </span>
          <span className="shell-account__names">
            <span className="shell-account__name">
              <bdi>{name}</bdi>
            </span>
            <span className="shell-account__meta">
              <span className="shell-account__online">{t("presence.online")}</span>
              {rating !== null && (
                <span className="shell-account__rating" title={t("matchmaking.rating")}>
                  <bdi dir="ltr">{formatCompetitiveRating(rating)}</bdi>
                </span>
              )}
              {essence !== null && (
                <span
                  className="shell-account__essence"
                  data-testid="sidebar-essence"
                  title={t("essence.name")}
                >
                  <EssenceGlyph />
                  <span className="sr-only">{t("essence.name")}: </span>
                  <bdi dir="ltr">{new Intl.NumberFormat(language).format(essence)}</bdi>
                </span>
              )}
            </span>
          </span>
        </Link>
        <button
          type="button"
          className="shell-account-trigger"
          aria-expanded={open}
          aria-controls="sidebar-account-actions"
          aria-label={t("shell.accountMenu")}
          onClick={() => setOpen((current) => !current)}
        >
          <TacticalIcon name="more" />
        </button>
      </div>
      {error?.code === "LOGOUT_FAILED" && (
        <p role="alert" className="mt-2 text-xs">
          {authErrorMessage(error, t)}
        </p>
      )}
    </div>
  );
}
