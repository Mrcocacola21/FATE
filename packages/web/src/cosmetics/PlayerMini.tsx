import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import type { GameModeId } from "rules";
import { profileApi } from "../api/profileApi";
import { useI18n } from "../i18n";
import { competitiveApi, type CompetitiveRating } from "../play/api";
import type { PublicProfile } from "../profile/types";
import { Avatar } from "../profile/Avatar";
import { publicProfilePath } from "../profile/ProfileOverview";
import { formatCompetitiveRating } from "../ranks/rankProgress";
import { BACKDROP_ART, titleLabelKey } from "./catalog";
import { BackdropMotion } from "./motion";

interface Card {
  profile: PublicProfile;
  rating: CompetitiveRating | null;
  mode: GameModeId;
}
/** Cards already read in this session, so hovering a name again is instant. */
const cards = new Map<string, Promise<Card | null>>();
function loadCard(username: string): Promise<Card | null> {
  let card = cards.get(username);
  if (!card) {
    card = profileApi
      .getPublic(username)
      .then(async (profile) => {
        let rating: CompetitiveRating | null = null;
        let mode: GameModeId = "standard";
        try {
          const ratings = await competitiveApi.ratings(profile.id);
          // The format they have played most.
          mode = (Object.keys(ratings) as GameModeId[]).reduce((best, next) =>
            ratings[next].ratedGames > ratings[best].ratedGames ? next : best,
          );
          rating = ratings[mode];
        } catch {
          /* The card still shows who they are. */
        }
        return { profile, rating, mode };
      })
      .catch(() => {
        cards.delete(username);
        return null;
      });
    cards.set(username, card);
  }
  return card;
}

/**
 * A player's name that opens their small card: their picture across the top, their arch, name,
 * title and rating, and the way to their profile. Hovering shows it after a moment; a click or
 * the keyboard opens it too.
 */
export function PlayerMini({
  username,
  children,
  className = "",
}: {
  username: string | null | undefined;
  children: ReactNode;
  className?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardId = useId();
  // Where the card goes: under the name, kept on screen.
  useEffect(() => {
    if (!open) return;
    const name = root.current?.getBoundingClientRect();
    if (!name) return;
    const width = 280;
    const height = 220;
    const left = Math.max(8, Math.min(name.left, window.innerWidth - width - 8));
    const below = name.bottom + 6;
    const top = below + height > window.innerHeight ? Math.max(8, name.top - height - 6) : below;
    setPlace({ left, top });
  }, [open]);
  useEffect(() => {
    if (!open || !username) return;
    let current = true;
    void loadCard(username).then((value) => {
      if (current) setCard(value);
    });
    return () => {
      current = false;
    };
  }, [open, username]);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !root.current?.contains(event.target as Node) &&
            !cardRef.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  if (!username) return <>{children}</>;
  const later = (value: boolean, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(value), ms);
  };
  const profile = card?.profile;
  return (
    <span
      ref={root}
      className={`player-mini ${className}`}
      onPointerEnter={(event) => event.pointerType === "mouse" && later(true, 380)}
      onPointerLeave={(event) => event.pointerType === "mouse" && later(false, 220)}
    >
      <button
        type="button"
        className="player-mini__name"
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {children}
      </button>
      {/* The card goes to the page itself, above every panel, whatever the name sits inside. */}
      {open
        ? createPortal(
            <span
              ref={cardRef}
              onPointerEnter={(event) => event.pointerType === "mouse" && later(true, 0)}
              onPointerLeave={(event) => event.pointerType === "mouse" && later(false, 220)}
              className="player-mini__card"
              id={cardId}
              role="dialog"
              aria-label={username}
              style={place ? { left: place.left, top: place.top } : { visibility: "hidden" }}
            >
              <span
                className="player-mini__banner"
                data-empty={!profile?.backdrop || undefined}
                style={
                  profile?.backdrop
                    ? { backgroundImage: `url("${BACKDROP_ART[profile.backdrop]}")` }
                    : undefined
                }
              >
                <BackdropMotion backdrop={profile?.backdrop ?? null} />
              </span>
              {card === undefined ? (
                <span className="player-mini__status">{t("competitive.loading")}</span>
              ) : !profile ? (
                <span className="player-mini__status">{t("cosmetics.cardUnavailable")}</span>
              ) : (
                <>
                  <span className="player-mini__head">
                    <span className="player-mini__arch">
                      <Avatar {...profile} arch />
                    </span>
                    <span className="player-mini__who">
                      <strong dir="auto">{profile.displayName || profile.username}</strong>
                      {profile.title ? (
                        <span className="player-title">{t(titleLabelKey(profile.title))}</span>
                      ) : (
                        <span className="player-mini__handle" dir="auto">
                          @{profile.username}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="player-mini__stats">
                    {card?.rating ? (
                      <span>
                        <b>{formatCompetitiveRating(card.rating.rating)}</b>
                        {t("matchmaking.rating")}
                      </span>
                    ) : null}
                    {card?.rating ? (
                      <span>
                        <b>{card.rating.ratedGames}</b>
                        {t("cosmetics.ratedGames")}
                      </span>
                    ) : null}
                    <Link
                      className="player-mini__link"
                      to={publicProfilePath(profile.username)}
                      onClick={() => setOpen(false)}
                    >
                      {t("profile.title")}
                    </Link>
                  </span>
                </>
              )}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
