import { useI18n } from "../i18n";
import { TacticalIcon } from "../ui/TacticalIcon";
import type { CosmeticAccess } from "./ownership";

/** Props that make a picker card locked: still focusable and readable, but not choosable. */
export function lockedCardProps(access: CosmeticAccess, hint: string) {
  return access.owned
    ? {}
    : { "aria-disabled": true as const, "data-locked": access.unlock ?? "unknown", title: hint };
}

/** The hint naming how a locked item is unlocked. */
export function useLockHint() {
  const { t } = useI18n();
  return (access: CosmeticAccess) =>
    t(access.unlock === "shop" ? "cosmetics.lock.shopHint" : "cosmetics.lock.achievementHint");
}

/**
 * The line under a picker card: selected, locked with how to unlock it (an achievement or the
 * shop), or empty.
 */
export function CosmeticCardState({
  selected,
  access,
}: {
  selected: boolean;
  access: CosmeticAccess;
}) {
  const { t } = useI18n();
  return (
    <span className="figure-card-state">
      {selected ? (
        <span className="figure-selected">
          <span aria-hidden="true">✓ </span>
          {t("common.selected")}
        </span>
      ) : !access.owned ? (
        <span className="cosmetic-lock">
          <TacticalIcon name="lock" />
          {t(access.unlock === "shop" ? "cosmetics.lock.shop" : "cosmetics.lock.achievement")}
        </span>
      ) : (
        " "
      )}
    </span>
  );
}
