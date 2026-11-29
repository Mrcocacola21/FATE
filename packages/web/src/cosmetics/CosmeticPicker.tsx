import { useEffect, useState, type ReactNode } from "react";
import { profileApi } from "../api/profileApi";
import { useAuthStore } from "../auth/authStore";
import { useI18n } from "../i18n";
import {
  BACKDROP_ART,
  BACKDROP_IDS,
  DEFAULT_DICE,
  DICE_IDS,
  TITLE_IDS,
  backdropLabelKey,
  diceLabelKey,
  saveOwnCosmetics,
  titleLabelKey,
  useOwnCosmetics,
  type OwnCosmetics,
} from "./catalog";
import { Die } from "./Die";
import { BackdropMotion } from "./motion";
import { useCosmeticAccess } from "./ownership";
import { CosmeticCardState, lockedCardProps, useLockHint } from "./CosmeticCardState";

type Kind = keyof OwnCosmetics;

/** The profile holds the choice; this browser's copy follows it once signed in. */
export function useSyncedCosmetics() {
  const signedIn = useAuthStore((state) => state.status === "authenticated");
  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    profileApi.getOwn().then(
      (profile) => {
        if (current)
          saveOwnCosmetics({
            dice: profile.dice ?? null,
            backdrop: profile.backdrop ?? null,
            title: profile.title ?? null,
          });
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [signedIn]);
  return signedIn;
}

/**
 * One cosmetic's tab in the Figure Set: every option as a card; a signed-in player's choice is
 * saved to their profile, which is what others see.
 */
export function CosmeticPicker({ kind }: { kind: Kind }) {
  const { t } = useI18n();
  const signedIn = useSyncedCosmetics();
  const chosen = useOwnCosmetics()[kind];
  const [saveFailed, setSaveFailed] = useState(false);
  const access = useCosmeticAccess();
  const lockHint = useLockHint();

  const choose = (value: string | null) => {
    const previous = chosen;
    setSaveFailed(false);
    saveOwnCosmetics({ [kind]: value } as Partial<OwnCosmetics>);
    if (!signedIn) return;
    profileApi.updateOwn({ [kind]: value }).then(
      (profile) => saveOwnCosmetics({ [kind]: profile[kind] ?? null } as Partial<OwnCosmetics>),
      () => {
        saveOwnCosmetics({ [kind]: previous } as Partial<OwnCosmetics>);
        setSaveFailed(true);
      },
    );
  };

  const options: Array<{ id: string | null; label: string; preview: ReactNode }> =
    kind === "dice"
      ? DICE_IDS.map((id) => ({
          // The basic dice are the default; choosing them clears the choice.
          id: id === DEFAULT_DICE ? null : id,
          label: t(diceLabelKey(id)),
          preview: (
            <span className="cosmetic-preview cosmetic-preview--dice" aria-hidden="true">
              <Die value={2} sides={2} dice={id} />
              <Die value={6} sides={6} dice={id} />
              <Die value={8} sides={8} dice={id} />
              <Die value={9} sides={9} dice={id} />
            </span>
          ),
        }))
      : kind === "backdrop"
        ? [
            {
              id: null,
              label: t("cosmetics.none"),
              preview: (
                <span className="cosmetic-preview cosmetic-preview--backdrop" aria-hidden="true" />
              ),
            },
            ...BACKDROP_IDS.map((id) => ({
              id,
              label: t(backdropLabelKey(id)),
              preview: (
                <span
                  className="cosmetic-preview cosmetic-preview--backdrop"
                  style={{ backgroundImage: `url("${BACKDROP_ART[id]}")` }}
                  aria-hidden="true"
                >
                  <BackdropMotion backdrop={id} />
                </span>
              ),
            })),
          ]
        : [
            {
              id: null,
              label: t("cosmetics.none"),
              preview: (
                <span className="cosmetic-preview cosmetic-preview--title" aria-hidden="true">
                  —
                </span>
              ),
            },
            ...TITLE_IDS.map((id) => ({
              id,
              label: t(titleLabelKey(id)),
              preview: (
                <span className="cosmetic-preview cosmetic-preview--title" aria-hidden="true">
                  <span className="player-title">{t(titleLabelKey(id))}</span>
                </span>
              ),
            })),
          ];

  return (
    <section className="figure-frames panel-card" aria-labelledby={`cosmetic-${kind}-title`}>
      <header className="figure-pane-heading">
        <div>
          <div className="section-kicker">{t(`cosmetics.tab.${kind}`)}</div>
          <h2 id={`cosmetic-${kind}-title`} className="font-display text-lg font-semibold">
            {t(`cosmetics.subtitle.${kind}`)}
          </h2>
          {!signedIn && <p className="mt-1 text-sm text-muted">{t("cosmetics.signInHint")}</p>}
        </div>
      </header>
      {saveFailed && (
        <div className="figure-import-error" role="alert">
          {t("cosmetics.saveFailed")}
        </div>
      )}
      <div className={`figure-hero-grid figure-frame-grid cosmetic-grid cosmetic-grid--${kind}`}>
        {options.map((option) => {
          const selected = chosen === option.id;
          const itemAccess = access(kind, option.id);
          return (
            <button
              type="button"
              key={option.id ?? "none"}
              className="figure-hero-card figure-frame-card cosmetic-card"
              data-testid={`cosmetic-${kind}-${option.id ?? "none"}`}
              aria-pressed={selected}
              {...lockedCardProps(itemAccess, lockHint(itemAccess))}
              onClick={() => {
                if (itemAccess.owned) choose(option.id);
              }}
            >
              {option.preview}
              <span className="figure-hero-caption">
                <span className="figure-hero-name">{option.label}</span>
                <CosmeticCardState selected={selected} access={itemAccess} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
