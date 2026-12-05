import type { MouseEvent } from "react";
import { Link } from "react-router";
import { useI18n } from "../i18n";

const DOCUMENTS = [
  { to: "/pricing", label: "legal.pricing" },
  { to: "/terms", label: "legal.terms" },
  { to: "/refunds", label: "legal.refunds" },
  { to: "/privacy", label: "legal.privacy" },
] as const;

/**
 * Terms, Refunds and Privacy as a colophon: one quiet line at the foot of the cover and of the
 * sidebar, where a book prints its imprint, so they are always to be found without being seen.
 */
export function LegalLinks({
  className = "",
  withImprint = false,
  onFollow,
}: {
  className?: string;
  /** Adds the © line after the links (the cover). */
  withImprint?: boolean;
  /** Called on a plain click, with the path, before the app navigates (the cover opens the book). */
  onFollow?: (to: string, event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const { t } = useI18n();
  return (
    <nav className={`legal-links ${className}`} aria-label={t("legal.kicker")}>
      {DOCUMENTS.map(({ to, label }) => (
        <Link key={to} to={to} onClick={onFollow && ((event) => onFollow(to, event))}>
          {t(label)}
        </Link>
      ))}
      {withImprint && (
        <span className="legal-links__imprint">{`© ${new Date().getFullYear()} ${t("auth.brand")}`}</span>
      )}
    </nav>
  );
}
