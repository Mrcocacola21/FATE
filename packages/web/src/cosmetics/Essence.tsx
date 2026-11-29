import { useI18n } from "../i18n";

const ESSENCE_ART = new URL("../assets/ui/essence.webp", import.meta.url).href;
const ESSENCE_ART_2X = new URL("../assets/ui/essence@2x.webp", import.meta.url).href;

/** The drop of essence, sized by the text around it. Decorative: the amount names it. */
export function EssenceGlyph({ className }: { className?: string }) {
  return (
    <img
      className={className ? `essence-glyph ${className}` : "essence-glyph"}
      src={ESSENCE_ART}
      srcSet={`${ESSENCE_ART} 1x, ${ESSENCE_ART_2X} 2x`}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

/** An amount of essence: the drop and the number, read out as "Essence: 1,200". `sign` writes credits as +435. */
export function Essence({
  value,
  sign = false,
  className,
}: {
  value: number;
  sign?: boolean;
  className?: string;
}) {
  const { t, language } = useI18n();
  const number = new Intl.NumberFormat(language, sign ? { signDisplay: "always" } : {}).format(
    value,
  );
  return (
    <span className={className ? `essence-amount ${className}` : "essence-amount"}>
      <EssenceGlyph />
      <span className="sr-only">{t("essence.name")}: </span>
      <bdi dir="ltr">{number}</bdi>
    </span>
  );
}
