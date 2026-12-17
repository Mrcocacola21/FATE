import type { CSSProperties } from "react";
import { useRef } from "react";
import type { PendingRollContext, PlayerId } from "rules";
import { Die } from "../../../cosmetics/Die";
import { useI18n } from "../../../i18n";
import { useGameStore } from "../../../store";
import { useDialogFocus } from "../../../ui/useDialogFocus";
import { useRollDockAnchor } from "../../effects/rollDock";
import {
  canResolvePendingRollDirectly,
  localizedOutcome,
  localizedSuccessRule,
  pendingRollReason,
  pendingRollTitle,
} from "../../pendingRollPresentation";
import type { GameShellViewModel } from "../hooks/useGameShellViewModel";
import { ChainRollHistory } from "./ChainRollHistory";

/** Choices that turn a combat roll into a decision: those keep the full roll window. */
const COMBAT_CHOICE_FLAGS = [
  "isBerserkerDefenseChoice",
  "isOdinMuninnDefenseChoice",
  "isAsgoreBraveryDefenseChoice",
  "isChikatiloDecoyChoice",
  "isFriskSubstitutionChoice",
  "isFriskChildsCryChoice",
  "isFriskPacifismChoice",
  "isFriskGenocideChoice",
  "isFriskKeenEyeChoice",
  "isGutsBerserkAttackChoice",
  "isDuelistChoice",
  "isLokiLaughtChoice",
  "isForestChoice",
  "isChikatiloRevealChoice",
] as const satisfies readonly (keyof GameShellViewModel)[];

/**
 * A plain attack or defence roll is asked for inside the attack/defence plate itself, in the
 * half that would otherwise say "waiting for roll", instead of in a second window under it.
 */
export function usesCombatRollPrompt(vm: GameShellViewModel): boolean {
  const pending = vm.pendingRoll;
  if (!pending?.presentation || !canResolvePendingRollDirectly(pending.kind)) return false;
  if (pending.presentation.rollKind !== "attack" && pending.presentation.rollKind !== "defense") {
    return false;
  }
  return !COMBAT_CHOICE_FLAGS.some((flag) => vm[flag] === true);
}

export function CombatRollPrompt({
  vm,
  onCollapse,
}: {
  vm: GameShellViewModel;
  onCollapse: () => void;
}) {
  const { language, t } = useI18n();
  const roomMeta = useGameStore((state) => state.roomMeta);
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(true, ref, onCollapse);
  const dock = useRollDockAnchor(true);
  const pending = vm.pendingRoll!;
  const context = pending.presentation as PendingRollContext;
  const playerId = vm.playerId as PlayerId;
  const side = context.rollKind === "defense" ? "defense" : "attack";
  const rule = localizedSuccessRule(context.successRule, language, t);
  const success = localizedOutcome(context, "success", language, t);
  const failure = localizedOutcome(context, "failure", language, t);
  const reason = pendingRollReason(context, language, t);
  const roll = () =>
    vm.sendAction({ type: "resolvePendingRoll", pendingRollId: pending.id } as never);
  const style = dock
    ? ({
        "--roll-dock-top": `${dock.top}px`,
        "--roll-dock-left": `${dock.left}px`,
        "--roll-dock-width": `${dock.width}px`,
      } as CSSProperties)
    : undefined;

  // On a tie-break the defender answers the attacker's single tie-break die, not the first pair.
  const opponentDice =
    side !== "defense" || !vm.showAttackerRoll
      ? []
      : vm.tieBreakAttacker.length > 0
        ? vm.tieBreakAttacker
        : vm.attackerDice;
  const opponentColumn =
    side === "defense" ? (
      <div className="combat-roll-column" data-roll-side="attack">
        <h2 className="combat-roll-feedback__title">{t("pending.context.attackRoll")}</h2>
        {opponentDice.length > 0 ? (
          <>
            <div className="combat-roll-feedback__dice">
              {opponentDice.map((value, index) => (
                <Die
                  key={index}
                  className="combat-roll-feedback__die"
                  role="img"
                  aria-label={t("diceResult.die", { index: index + 1, sides: 6, value })}
                  value={value}
                  sides={6}
                  dice={roomMeta?.playerDice?.[playerId === "P1" ? "P2" : "P1"]}
                />
              ))}
            </div>
            <div className="combat-roll-feedback__result">
              <div className="combat-roll-feedback__total-label">{t("diceResult.total")}</div>
              <strong className="combat-roll-feedback__total">
                {opponentDice.reduce((sum, value) => sum + value, 0)}
              </strong>
            </div>
          </>
        ) : context.opponentRollTotal !== undefined ? (
          <div className="combat-roll-feedback__result">
            <div className="combat-roll-feedback__total-label">{t("diceResult.total")}</div>
            <strong className="combat-roll-feedback__total">{context.opponentRollTotal}</strong>
          </div>
        ) : (
          <div className="combat-roll-feedback__waiting">
            <span aria-hidden="true">···</span>
          </div>
        )}
      </div>
    ) : (
      <div className="combat-roll-column" data-roll-side="defense">
        <h2 className="combat-roll-feedback__title">{t("pending.context.defenseRoll")}</h2>
        <div className="combat-roll-feedback__waiting">
          <span aria-hidden="true">···</span>
          <span>{t("diceResult.waiting")}</span>
        </div>
      </div>
    );

  const actionColumn = (
    <div className="combat-roll-column combat-roll-prompt__action" data-roll-side={side}>
      <h2 id="combat-roll-prompt-title" className="combat-roll-feedback__title">
        {pendingRollTitle(context, t)}
      </h2>
      <div className="combat-roll-feedback__meta">
        <span className="truncate">{t("diceResult.yourRoll")}</span>
        <span className="combat-roll-feedback__notation">{context.diceLabel}</span>
      </div>
      {rule ? <p className="combat-roll-prompt__rule">{rule}</p> : null}
      {success || failure ? (
        <dl className="combat-roll-prompt__outcomes">
          {success ? (
            <div data-outcome="success">
              <dt>{t("pending.context.success")}</dt>
              <dd>{success}</dd>
            </div>
          ) : null}
          {failure ? (
            <div data-outcome="failure">
              <dt>{t("pending.context.failure")}</dt>
              <dd>{failure}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <button
        type="button"
        className="pending-roll-primary combat-roll-prompt__roll"
        data-testid="combat-roll-prompt-roll"
        onClick={roll}
      >
        {t("pending.context.rollDice", { dice: context.diceLabel })}
      </button>
    </div>
  );

  const actor = context.actorName;
  return (
    <div
      className="combat-roll-prompt-layer"
      data-docked={dock ? "true" : undefined}
      data-layer="pending-task"
      data-testid="combat-roll-prompt"
      style={style}
    >
      <section
        ref={ref}
        className="combat-roll-feedback combat-roll-feedback--exchange combat-roll-prompt"
        role="dialog"
        aria-labelledby="combat-roll-prompt-title"
        aria-describedby="combat-roll-prompt-reason"
      >
        <header className="combat-roll-prompt__head">
          <span className="min-w-0 truncate">
            {actor
              ? t(
                  context.isControlledRoll
                    ? "pending.context.youRollControlled"
                    : "pending.context.youRollFor",
                  { unit: actor },
                )
              : t("pending.context.yourRoll")}
          </span>
          <details className="combat-roll-prompt__why">
            <summary aria-label={t("pending.context.reason")} title={t("pending.context.reason")}>
              i
            </summary>
            <p id="combat-roll-prompt-reason">{reason}</p>
          </details>
          <button
            type="button"
            className="combat-roll-prompt__collapse"
            onClick={onCollapse}
            aria-label={t("pending.context.collapse")}
            title={t("pending.context.viewBattlefield")}
          >
            <span aria-hidden="true">−</span>
          </button>
        </header>
        <div className="combat-roll-columns">
          {side === "attack" ? actionColumn : opponentColumn}
          <span className="combat-roll-feedback__versus" aria-hidden="true">
            ×
          </span>
          {side === "attack" ? opponentColumn : actionColumn}
        </div>
        <ChainRollHistory chainId={pending.chainId} units={vm.view?.rosterUnits} />
      </section>
    </div>
  );
}
