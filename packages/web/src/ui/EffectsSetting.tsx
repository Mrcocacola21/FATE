import type { KeyboardEvent } from "react";
import { useI18n } from "../i18n";
import {
  EFFECTS_CHOICES,
  setEffectsChoice,
  useEffectsChoice,
  useEffectsLevel,
  type EffectsChoice,
} from "./effects";

const LABELS = {
  auto: "shell.effectsAuto",
  full: "shell.effectsFull",
  light: "shell.effectsLight",
  off: "shell.effectsOff",
} as const;

/** How much motion the app spends on this device, as a radio group in the segment-tab look. */
export function EffectsSetting() {
  const { t } = useI18n();
  const value = useEffectsChoice();
  const level = useEffectsLevel();
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const rtl =
      typeof getComputedStyle === "function" &&
      getComputedStyle(event.currentTarget).direction === "rtl";
    const forward = event.key === (rtl ? "ArrowLeft" : "ArrowRight") || event.key === "ArrowDown";
    const back = event.key === (rtl ? "ArrowRight" : "ArrowLeft") || event.key === "ArrowUp";
    if (!forward && !back) return;
    event.preventDefault();
    const next =
      EFFECTS_CHOICES[
        (index + (forward ? 1 : -1) + EFFECTS_CHOICES.length) % EFFECTS_CHOICES.length
      ];
    setEffectsChoice(next);
    event.currentTarget.parentElement
      ?.querySelector<HTMLButtonElement>(`[data-value="${next}"]`)
      ?.focus();
  };
  return (
    <div className="space-y-2">
      <div
        className="segment-tabs"
        role="radiogroup"
        aria-labelledby="effects-label"
        aria-describedby="effects-help"
        data-testid="effects-setting"
      >
        {EFFECTS_CHOICES.map((option: EffectsChoice, index) => (
          <button
            key={option}
            type="button"
            role="radio"
            data-value={option}
            aria-checked={value === option}
            tabIndex={value === option ? 0 : -1}
            onClick={() => setEffectsChoice(option)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {t(LABELS[option])}
          </button>
        ))}
      </div>
      <p id="effects-help" className="text-xs text-muted">
        {value === "auto" && <>{t("shell.effectsAutoNow", { level: t(LABELS[level]) })} </>}
        {t(`shell.effectsHelp.${level}`)}
      </p>
    </div>
  );
}
