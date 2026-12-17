import type { Coord, PlayerId, PlayerView } from "rules";
import { useRef } from "react";
import { useDialogFocus } from "../../../ui/useDialogFocus";
import { getPendingRollLabel } from "../helpers";
import { useI18n } from "../../../i18n";
import { getMinimalPlayerName } from "../../components/MinimalBattleStatus";
import type { GameShellViewModel } from "../hooks/useGameShellViewModel";
import { getCellLabel, getPlacementUnitLabel } from "../../../i18n/displayMetadata";
import {
  isRuleDeclarationId,
  RULE_DECLARATION_IDS,
  RuleDeclarationChoicePanel,
} from "./RuleDeclarationChoicePanel";
import {
  canResolvePendingRollDirectly,
  FALLBACK_PENDING_ROLL_CONTEXT,
} from "../../pendingRollPresentation";
import { ChainRollHistory } from "./ChainRollHistory";
import { PendingRollDetails } from "./PendingRollDetails";
import { ReactionChoicePanel } from "./ReactionChoicePanel";

type PendingRoll = NonNullable<PlayerView["pendingRoll"]>;

function isCoord(value: unknown): value is Coord {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as Coord).col === "number" &&
    typeof (value as Coord).row === "number"
  );
}

interface PendingRollModalProps {
  pendingRoll: PendingRoll;
  playerId: PlayerId;
  view: PlayerView;
  lastActionResult: { ok: boolean; error?: string } | null;
  showAttackerRoll: boolean;
  attackerDice: number[];
  tieBreakAttacker: number[];
  isForestMoveCheck: boolean;
  isForestChoice: boolean;
  isDuelistChoice: boolean;
  isAsgoreBraveryDefenseChoice: boolean;
  isLokiLaughtChoice: boolean;
  isGutsBerserkAttackChoice: boolean;
  isFriskPacifismChoice: boolean;
  isFriskGenocideChoice: boolean;
  isFriskKeenEyeChoice: boolean;
  isFriskSubstitutionChoice: boolean;
  isFriskChildsCryChoice: boolean;
  isOdinMuninnDefenseChoice: boolean;
  isChikatiloRevealChoice: boolean;
  isChikatiloDecoyChoice: boolean;
  isBerserkerDefenseChoice: boolean;
  lokiLaughtCurrent: number;
  lokiCanAgainSomeNonsense: boolean;
  lokiCanChicken: boolean;
  lokiCanMindControl: boolean;
  lokiCanSpinTheDrum: boolean;
  lokiCanGreatLokiJoke: boolean;
  lokiLaughtChickenOptions: string[];
  lokiLaughtMindControlEnemyOptions: string[];
  lokiLaughtSpinCandidateIds: string[];
  friskPacifismPoints: number;
  friskPacifismDisabled: boolean;
  friskPacifismHugsOptions: string[];
  friskPacifismWarmWordsOptions: string[];
  friskPacifismPowerOfFriendshipEnabled: boolean;
  friskGenocidePoints: number;
  friskKeenEyeTargetIds: string[];
  defenderFriskGenocidePoints: number;
  defenderFriskPacifismPoints: number;
  defenderBerserkCharges: number;
  defenderMuninnCharges: number;
  defenderAsgoreBraveryReady: boolean;
  decoyCharges: number;
  duelistAttackerHp: number;
  onResolvePendingRoll: (choice?: unknown) => void;
  onCollapse: () => void;
  /** Seats are named by player name, falling back to the seat label. */
  roomMeta?: GameShellViewModel["roomMeta"];
}

export function PendingRollModal({
  pendingRoll,
  playerId,
  view,
  lastActionResult,
  showAttackerRoll,
  attackerDice,
  tieBreakAttacker,
  isForestMoveCheck,
  isForestChoice,
  isDuelistChoice,
  isAsgoreBraveryDefenseChoice,
  isLokiLaughtChoice,
  isGutsBerserkAttackChoice,
  isFriskPacifismChoice,
  isFriskGenocideChoice,
  isFriskKeenEyeChoice,
  isFriskSubstitutionChoice,
  isFriskChildsCryChoice,
  isOdinMuninnDefenseChoice,
  isChikatiloRevealChoice,
  isChikatiloDecoyChoice,
  isBerserkerDefenseChoice,
  lokiLaughtCurrent,
  lokiCanAgainSomeNonsense,
  lokiCanChicken,
  lokiCanMindControl,
  lokiCanSpinTheDrum,
  lokiCanGreatLokiJoke,
  lokiLaughtChickenOptions,
  lokiLaughtMindControlEnemyOptions,
  lokiLaughtSpinCandidateIds,
  friskPacifismPoints,
  friskPacifismDisabled,
  friskPacifismHugsOptions,
  friskPacifismWarmWordsOptions,
  friskPacifismPowerOfFriendshipEnabled,
  friskGenocidePoints,
  friskKeenEyeTargetIds,
  defenderFriskGenocidePoints,
  defenderFriskPacifismPoints,
  defenderBerserkCharges,
  defenderMuninnCharges,
  defenderAsgoreBraveryReady,
  decoyCharges,
  duelistAttackerHp,
  onResolvePendingRoll,
  onCollapse,
  roomMeta,
}: PendingRollModalProps) {
  const { language, t } = useI18n();
  const seat = (player: unknown) =>
    player === "P1" || player === "P2"
      ? getMinimalPlayerName({ roomMeta: roomMeta ?? null }, player, t)
      : String(player);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, dialogRef, onCollapse);
  const pendingContext = (pendingRoll.context ?? {}) as Record<string, unknown>;
  const isRuleDeclarationChoice = pendingRoll.kind === "ruleDeclarationChoice";
  const isRuleDeclarationThreshold = pendingRoll.kind === "ruleDeclarationAdvantageThreshold";
  const isRuleDeclarationUnitChoice =
    pendingRoll.kind === "ruleDeclarationChessKingChoice" ||
    pendingRoll.kind === "courtEffectUnitChoice" ||
    pendingRoll.kind === "moonCheeseHolesChoice" ||
    pendingRoll.kind === "pureBloodRedirectChoice";
  const isRuleDeclarationChargeChoice = pendingRoll.kind === "courtEffectChargeChoice";
  const isRuleDeclarationCellChoice = pendingRoll.kind === "courtForcedAppearanceDestination";
  const isLokiSpinAbilityChoice = pendingRoll.kind === "lokiSpinAbilityChoice";
  const isPapyrusBoneChoice = pendingRoll.kind === "papyrusBoneChoice";
  const availableRuleIds = Array.isArray(pendingContext.availableRuleIds)
    ? pendingContext.availableRuleIds.filter(isRuleDeclarationId)
    : RULE_DECLARATION_IDS;
  const ruleUnitOptions = Array.isArray(pendingContext.options)
    ? pendingContext.options.filter((value): value is string => typeof value === "string")
    : [];
  const ruleChargeOptions = ruleUnitOptions;
  const ruleCellOptions = Array.isArray(pendingContext.options)
    ? pendingContext.options.filter(isCoord)
    : [];
  const thresholdMin = typeof pendingContext.min === "number" ? pendingContext.min : 3;
  const thresholdMax = typeof pendingContext.max === "number" ? pendingContext.max : 7;
  const thresholdOptions = Array.from(
    { length: Math.max(0, thresholdMax - thresholdMin + 1) },
    (_, index) => thresholdMin + index,
  );
  // Rule choices may list both armies' copies of one figure, so owner and cell disambiguate.
  const unitLabel = (unitId: string) => {
    const unit = view.units[unitId];
    if (!unit) return t("common.unknown");
    const place = unit.position ? `, ${getCellLabel(unit.position)}` : "";
    return `${getPlacementUnitLabel(unit, { language, t })} · ${unit.owner}${place}`;
  };
  const coordLabel = (coord: Coord) => getCellLabel(coord);
  const lokiSpinSelectedUnitId =
    typeof pendingContext.selectedUnitId === "string" ? pendingContext.selectedUnitId : "";
  const lokiSpinAbilityIds = Array.isArray(pendingContext.options)
    ? pendingContext.options.filter((value): value is string => typeof value === "string")
    : [];
  const lokiSpinAbilityLabel = (abilityId: string) =>
    view.abilitiesByUnitId?.[lokiSpinSelectedUnitId]?.find((ability) => ability.id === abilityId)
      ?.name ?? abilityId;
  const gutsBerserkContext = pendingContext as {
    targetId?: unknown;
    singleTargetOptions?: unknown;
    aoeTargetIds?: unknown;
  };
  const gutsBerserkTargetId =
    typeof gutsBerserkContext.targetId === "string" ? gutsBerserkContext.targetId : "";
  const gutsBerserkSingleTargetIds = Array.isArray(gutsBerserkContext.singleTargetOptions)
    ? gutsBerserkContext.singleTargetOptions.filter(
        (value): value is string => typeof value === "string",
      )
    : [];
  const gutsBerserkAoeTargetIds = Array.isArray(gutsBerserkContext.aoeTargetIds)
    ? gutsBerserkContext.aoeTargetIds.filter((value): value is string => typeof value === "string")
    : [];
  const gutsCanSingle =
    !!gutsBerserkTargetId && gutsBerserkSingleTargetIds.includes(gutsBerserkTargetId);
  const gutsCanAoe = !!gutsBerserkTargetId && gutsBerserkAoeTargetIds.includes(gutsBerserkTargetId);
  const papyrusBoneTargetId =
    typeof pendingContext.targetUnitId === "string" ? pendingContext.targetUnitId : "";
  const papyrusBoneTarget = view.units[papyrusBoneTargetId];
  const papyrusBoneTargetLabel =
    (papyrusBoneTarget?.figureId ?? papyrusBoneTarget?.heroId ?? papyrusBoneTargetId) ||
    t("pending.hiddenTarget");
  const papyrusBoneTargetIndex =
    typeof pendingContext.targetIndex === "number" ? pendingContext.targetIndex : 1;
  const papyrusBoneTargetCount =
    typeof pendingContext.targetCount === "number" ? pendingContext.targetCount : 1;
  const structuredContext =
    (pendingRoll.presentation?.diceLabel !== "Choice" ? pendingRoll.presentation : null) ??
    (canResolvePendingRollDirectly(pendingRoll.kind)
      ? {
          ...FALLBACK_PENDING_ROLL_CONTEXT,
          requestedPlayerId: pendingRoll.player,
        }
      : null);
  return (
    <div
      ref={dialogRef}
      className="modal-backdrop game-pending-modal-layer fixed inset-0 flex items-center justify-center overflow-y-auto px-3 sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pending-roll-title"
      aria-describedby="pending-roll-description"
      data-layer="pending-task"
      data-testid="pending-roll-overlay"
    >
      <div className="game-pending-modal-card modal-card arcane-prompt panel-card relative flex w-full max-w-lg flex-col overflow-hidden p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 [@media(max-height:820px)]:p-4">
        <button
          type="button"
          className="pending-roll-collapse-icon"
          onClick={onCollapse}
          aria-label={t("pending.context.collapse")}
          title={t("pending.context.viewBattlefield")}
        >
          <span aria-hidden="true">−</span>
        </button>
        {/* What the roll is about scrolls; the buttons that answer it stay in view. */}
        <div className="pending-roll-body scroll-panel" data-testid="pending-roll-body">
          {structuredContext ? (
            <>
              <PendingRollDetails context={structuredContext} mode="active" />
              <ChainRollHistory chainId={pendingRoll.chainId} units={view?.rosterUnits} />
            </>
          ) : (
            <>
              <div className="relative z-10 flex items-start gap-3">
                <div className="brand-sigil mt-0.5 h-11 w-11" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="section-kicker text-violet-700 dark:text-violet-300">
                    {t("pending.actionRequired")}
                  </div>
                  <div id="pending-roll-title" className="fate-brand mt-1 text-xl">
                    {pendingRoll.kind === "reactionChoice"
                      ? t("pending.reactionTitle")
                      : pendingRoll.kind === "reactionDropChoice"
                        ? t("pending.reactionDropPrompt")
                        : pendingRoll.kind === "initiativeRoll"
                          ? t("pending.rollInitiative")
                          : isRuleDeclarationChoice
                            ? t("ruleDeclarations.chooseTitle")
                            : isRuleDeclarationThreshold
                              ? t("ruleDeclarations.chooseThreshold")
                              : isRuleDeclarationUnitChoice
                                ? t("ruleDeclarations.chooseFigure")
                                : isRuleDeclarationChargeChoice
                                  ? t("ruleDeclarations.chooseCounter")
                                  : isRuleDeclarationCellChoice
                                    ? t("ruleDeclarations.chooseCell")
                                    : isPapyrusBoneChoice
                                      ? t("pending.papyrusBoneTitle")
                                      : isForestMoveCheck
                                        ? t("pending.forestCheck")
                                        : isForestChoice
                                          ? t("pending.forestDead")
                                          : isDuelistChoice
                                            ? t("pending.demonDuelist")
                                            : pendingRoll.kind === "asgoreSoulParadeRoll"
                                              ? t("pending.soulParade")
                                              : pendingRoll.kind === "lechyStormStartTurnRoll"
                                                ? t("pending.stormStartTurn")
                                                : isAsgoreBraveryDefenseChoice
                                                  ? t("pending.braveryDefense")
                                                  : isLokiSpinAbilityChoice
                                                    ? t(
                                                        "presentation.PendingRollModal.Spin_the_Wheel_choose_fallback_ability",
                                                      )
                                                    : isLokiLaughtChoice
                                                      ? t("pending.lokiLaughter")
                                                      : isGutsBerserkAttackChoice
                                                        ? t(
                                                            "presentation.PendingRollModal.Berserk_attack",
                                                          )
                                                        : isFriskPacifismChoice
                                                          ? t("pending.friskPacifism")
                                                          : isFriskGenocideChoice
                                                            ? t("pending.friskGenocide")
                                                            : isFriskKeenEyeChoice
                                                              ? t("pending.friskKeenEye")
                                                              : isFriskSubstitutionChoice
                                                                ? t("pending.friskSubstitution")
                                                                : isFriskChildsCryChoice
                                                                  ? t("pending.friskChildsCry")
                                                                  : isOdinMuninnDefenseChoice
                                                                    ? t("pending.muninnDefense")
                                                                    : isChikatiloRevealChoice
                                                                      ? t("pending.falseTrail")
                                                                      : isChikatiloDecoyChoice
                                                                        ? t("pending.decoy")
                                                                        : t("pending.rollRequired")}
                  </div>
                </div>
              </div>
              <div
                id="pending-roll-description"
                className="relative z-10 mt-3 text-sm leading-6 text-stone-600 dark:text-stone-300"
              >
                {isBerserkerDefenseChoice
                  ? t("pending.chooseBerserkerDefense")
                  : isRuleDeclarationChoice
                    ? t("ruleDeclarations.chooseDescription")
                    : isRuleDeclarationThreshold
                      ? t("ruleDeclarations.thresholdRange", {
                          min: thresholdMin,
                          max: thresholdMax,
                        })
                      : isRuleDeclarationUnitChoice ||
                          isRuleDeclarationChargeChoice ||
                          isRuleDeclarationCellChoice
                        ? t("pending.resolveRoll", {
                            roll: getPendingRollLabel(pendingRoll.kind, language),
                          })
                        : isPapyrusBoneChoice
                          ? t("pending.papyrusBonePrompt", {
                              target: papyrusBoneTargetLabel,
                              current: papyrusBoneTargetIndex,
                              total: papyrusBoneTargetCount,
                            })
                          : isLokiLaughtChoice
                            ? t("presentation.PendingRollModal.Pick_one_Loki_s_Laugh_option_Again")
                            : isGutsBerserkAttackChoice
                              ? t(
                                  "presentation.PendingRollModal.Choose_a_single_Spearman_range_attack_or",
                                )
                              : isFriskPacifismChoice
                                ? t(
                                    "presentation.PendingRollModal.Pick_a_Pacifism_option_Pacifism_abilities_do",
                                  )
                                : isFriskGenocideChoice
                                  ? t("presentation.PendingRollModal.Pick_a_Genocide_option")
                                  : isFriskKeenEyeChoice
                                    ? t(
                                        "presentation.PendingRollModal.Pick_an_enemy_to_reveal_with_Keen",
                                      )
                                    : isFriskSubstitutionChoice
                                      ? t(
                                          "presentation.PendingRollModal.Use_Substitution_before_defense_roll_to_take",
                                        )
                                      : isFriskChildsCryChoice
                                        ? t(
                                            "presentation.PendingRollModal.Use_Child_s_Cry_after_the_roll",
                                          )
                                        : isOdinMuninnDefenseChoice
                                          ? t(
                                              "presentation.PendingRollModal.Defense_roll_is_ready_Keep_the_roll",
                                            )
                                          : isAsgoreBraveryDefenseChoice
                                            ? t(
                                                "presentation.PendingRollModal.Defense_roll_is_ready_Keep_the_roll_1",
                                              )
                                            : isChikatiloDecoyChoice
                                              ? t(
                                                  "presentation.PendingRollModal.Roll_defense_or_spend_charges_to_take",
                                                )
                                              : isChikatiloRevealChoice
                                                ? t(
                                                    "presentation.PendingRollModal.Explode_the_token_or_remove_it",
                                                  )
                                                : pendingRoll.kind === "asgoreSoulParadeRoll"
                                                  ? t(
                                                      "presentation.PendingRollModal.Roll_d_to_determine_Soul_Parade_effect",
                                                    )
                                                  : pendingRoll.kind === "lechyStormStartTurnRoll"
                                                    ? t("pending.stormStartTurnPrompt")
                                                    : isForestMoveCheck
                                                      ? t(
                                                          "presentation.PendingRollModal.Forest_check_roll_to_leave",
                                                        )
                                                      : isForestChoice
                                                        ? t(
                                                            "presentation.PendingRollModal.Activate_Forest_of_the_Dead_or_skip",
                                                          )
                                                        : isDuelistChoice
                                                          ? t(
                                                              "presentation.PendingRollModal.Pay_HP_to_continue_the_duel_or",
                                                            )
                                                          : t("pending.resolveRoll", {
                                                              roll: getPendingRollLabel(
                                                                pendingRoll.kind,
                                                                language,
                                                              ),
                                                            })}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="status-pill badge-warning">
                  {t("pending.pendingFor", { player: seat(pendingRoll.player) })}
                </span>
                <span className="status-pill badge-special">
                  {getPendingRollLabel(pendingRoll.kind, language)}
                </span>
              </div>
            </>
          )}
          {pendingRoll.kind === "initiativeRoll" && (
            <div className="panel-card-muted mt-3 p-3 text-xs text-stone-600 dark:text-stone-200">
              {pendingRoll.player === "P2" && view.initiative.P1 !== null && (
                <div>{t("pending.rolled", { player: "P1", value: view.initiative.P1 })}</div>
              )}
              {pendingRoll.player === "P1" && view.initiative.P2 !== null && (
                <div>{t("pending.rolled", { player: "P2", value: view.initiative.P2 })}</div>
              )}
              {pendingRoll.player === "P1" &&
                view.initiative.P2 === null &&
                view.initiative.P1 === null && <div>{t("pending.awaitingRoll")}</div>}
            </div>
          )}
          {showAttackerRoll && attackerDice.length > 0 && (
            <div className="panel-card-muted mt-3 p-3 text-xs text-stone-600 dark:text-stone-200">
              <div>{t("pending.attackerRoll", { dice: attackerDice.join(", ") })}</div>
              {tieBreakAttacker.length > 0 && (
                <div className="mt-1">
                  {t("pending.tieBreak", { dice: tieBreakAttacker.join(", ") })}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="pending-roll-footer" data-testid="pending-roll-actions">
          <div className="pending-choice flex flex-col gap-2 border-t border-violet-300/40 dark:border-violet-800/50 sm:flex-row">
            {isPapyrusBoneChoice ? (
              <div
                className="grid w-full grid-cols-2 gap-3"
                data-testid="papyrus-bone-choice"
                data-target-unit-id={papyrusBoneTargetId}
              >
                <button
                  type="button"
                  className="min-h-12 rounded-xl border border-sky-300 bg-sky-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-sky-950/20 transition hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "papyrusBoneChoice",
                      boneType: "blue",
                    })
                  }
                >
                  {t("pending.chooseBlueBone")}
                </button>
                <button
                  type="button"
                  className="min-h-12 rounded-xl border border-orange-300 bg-orange-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-orange-950/20 transition hover:bg-orange-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "papyrusBoneChoice",
                      boneType: "orange",
                    })
                  }
                >
                  {t("pending.chooseOrangeBone")}
                </button>
              </div>
            ) : pendingRoll.kind === "reactionChoice" ? (
              <ReactionChoicePanel
                context={pendingContext}
                units={view.rosterUnits}
                onResolve={onResolvePendingRoll}
              />
            ) : pendingRoll.kind === "reactionDropChoice" ? (
              <div className="w-full space-y-2">
                <p>{t("pending.reactionDropPrompt")}</p>
                {ruleCellOptions.map((position) => (
                  <button
                    key={coordLabel(position)}
                    type="button"
                    className="pending-roll-choice rounded-lg bg-amber-500 px-3 py-2 text-stone-950"
                    onClick={() =>
                      onResolvePendingRoll({ type: "reactionDropDestination", position })
                    }
                  >
                    {coordLabel(position)}
                  </button>
                ))}
              </div>
            ) : isRuleDeclarationChoice ? (
              <RuleDeclarationChoicePanel
                key={pendingRoll.id}
                availableRuleIds={availableRuleIds}
                playerId={playerId}
                chooserPlayer={
                  pendingContext.chooserPlayer === "P1" || pendingContext.chooserPlayer === "P2"
                    ? pendingContext.chooserPlayer
                    : pendingRoll.player
                }
                chooserLabel={seat(
                  pendingContext.chooserPlayer === "P1" || pendingContext.chooserPlayer === "P2"
                    ? pendingContext.chooserPlayer
                    : pendingRoll.player,
                )}
                initiativeWinner={seat(pendingContext.initiativeWinner ?? "-")}
                lastActionResult={lastActionResult}
                t={t}
                onConfirm={onResolvePendingRoll}
              />
            ) : isRuleDeclarationThreshold ? (
              <div className="grid w-full grid-cols-1 gap-2">
                <div className="text-xs text-slate-500 dark:text-slate-300">
                  {t("ruleDeclarations.thresholdRange", {
                    min: thresholdMin,
                    max: thresholdMax,
                  })}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {thresholdOptions.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                      onClick={() =>
                        onResolvePendingRoll({
                          type: "ruleThreshold",
                          threshold: value,
                        })
                      }
                    >
                      {t("ruleDeclarations.threshold", { value })}
                    </button>
                  ))}
                </div>
              </div>
            ) : isRuleDeclarationUnitChoice ? (
              <div className="grid w-full grid-cols-1 gap-2">
                {ruleUnitOptions.length === 0 ? (
                  <div className="text-xs text-slate-500 dark:text-slate-300">
                    {t("pending.noValidTargets")}
                  </div>
                ) : null}
                {ruleUnitOptions.map((unitId) => (
                  <button
                    key={unitId}
                    type="button"
                    className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                    onClick={() =>
                      onResolvePendingRoll({
                        type: "ruleUnit",
                        unitId,
                      })
                    }
                  >
                    {unitLabel(unitId)}
                  </button>
                ))}
              </div>
            ) : isRuleDeclarationChargeChoice ? (
              <div className="grid w-full grid-cols-1 gap-2">
                {ruleChargeOptions.length === 0 ? (
                  <div className="text-xs text-slate-500 dark:text-slate-300">
                    {t("pending.noValidTargets")}
                  </div>
                ) : null}
                {ruleChargeOptions.map((abilityId) => (
                  <button
                    key={abilityId}
                    type="button"
                    className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                    onClick={() =>
                      onResolvePendingRoll({
                        type: "ruleCharge",
                        abilityId,
                      })
                    }
                  >
                    {abilityId}
                  </button>
                ))}
              </div>
            ) : isRuleDeclarationCellChoice ? (
              <div className="grid max-h-64 w-full grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-5">
                {ruleCellOptions.map((position) => (
                  <button
                    key={coordLabel(position)}
                    type="button"
                    className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                    onClick={() =>
                      onResolvePendingRoll({
                        type: "ruleCell",
                        position,
                      })
                    }
                  >
                    {coordLabel(position)}
                  </button>
                ))}
              </div>
            ) : isLokiSpinAbilityChoice ? (
              <div className="grid w-full grid-cols-1 gap-2">
                <div className="text-xs text-slate-500 dark:text-slate-300">
                  {t("presentation.PendingRollModal.Selected_ally")}:{" "}
                  {unitLabel(lokiSpinSelectedUnitId)}
                </div>
                {lokiSpinAbilityIds.map((abilityId) => (
                  <button
                    key={abilityId}
                    type="button"
                    className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                    onClick={() => onResolvePendingRoll({ type: "lokiSpinAbility", abilityId })}
                  >
                    {lokiSpinAbilityLabel(abilityId)}
                  </button>
                ))}
                <button
                  className="w-full rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow dark:bg-slate-800 dark:text-slate-200"
                  onClick={() => onResolvePendingRoll("skip")}
                >
                  {t("common.cancel")}
                </button>
              </div>
            ) : isLokiLaughtChoice ? (
              <div className="grid w-full grid-cols-1 gap-2">
                <div className="text-xs text-slate-500 dark:text-slate-300">
                  {t("presentation.PendingRollModal.Laugh")}: {lokiLaughtCurrent}
                </div>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "lokiLaughtOption",
                      option: "againSomeNonsense",
                    })
                  }
                  disabled={!lokiCanAgainSomeNonsense}
                  title={
                    lokiCanAgainSomeNonsense
                      ? ""
                      : t("presentation.PendingRollModal.Not_enough_Laugh")
                  }
                >
                  {t("presentation.PendingRollModal.Again_Some_Bullshit_Laugh")}
                  {!lokiCanAgainSomeNonsense
                    ? ` — ${t("presentation.PendingRollModal.Not_enough_Laugh")}`
                    : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({ type: "lokiLaughtOption", option: "chicken" })
                  }
                  disabled={!lokiCanChicken}
                  title={
                    lokiLaughtCurrent < 5
                      ? t("presentation.PendingRollModal.Not_enough_Laugh")
                      : lokiLaughtChickenOptions.length === 0
                        ? t("pending.noValidTargets")
                        : ""
                  }
                >
                  {t("presentation.PendingRollModal.Chicken_Laugh")}
                  {lokiLaughtCurrent < 5
                    ? ` — ${t("presentation.PendingRollModal.Not_enough_Laugh")}`
                    : lokiLaughtChickenOptions.length === 0
                      ? ` — ${t("pending.noValidTargets")}`
                      : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "lokiLaughtOption",
                      option: "mindControl",
                    })
                  }
                  disabled={!lokiCanMindControl}
                  title={
                    lokiLaughtCurrent < 10
                      ? t("presentation.PendingRollModal.Not_enough_Laugh")
                      : lokiLaughtMindControlEnemyOptions.length === 0
                        ? t("pending.noValidTargets")
                        : ""
                  }
                >
                  {t("presentation.PendingRollModal.Mind_Capture_Laugh")}
                  {lokiLaughtCurrent < 10
                    ? ` — ${t("presentation.PendingRollModal.Not_enough_Laugh")}`
                    : lokiLaughtMindControlEnemyOptions.length === 0
                      ? ` — ${t("pending.noValidTargets")}`
                      : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "lokiLaughtOption",
                      option: "spinTheDrum",
                    })
                  }
                  disabled={!lokiCanSpinTheDrum}
                  title={
                    lokiCanSpinTheDrum ? "" : t("presentation.PendingRollModal.Not_enough_Laugh")
                  }
                >
                  {t("presentation.PendingRollModal.Spin_the_Wheel_Laugh")}
                  {!lokiCanSpinTheDrum
                    ? ` — ${t("presentation.PendingRollModal.Not_enough_Laugh")}`
                    : ""}
                  {lokiCanSpinTheDrum && lokiLaughtSpinCandidateIds.length === 0
                    ? ` — ${t("presentation.PendingRollModal.No_allied_heroes_to_spin")}`
                    : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "lokiLaughtOption",
                      option: "greatLokiJoke",
                    })
                  }
                  disabled={!lokiCanGreatLokiJoke}
                  title={
                    lokiCanGreatLokiJoke ? "" : t("presentation.PendingRollModal.Not_enough_Laugh")
                  }
                >
                  {t("presentation.PendingRollModal.Amazing_Loki_Joke_Laugh")}
                  {!lokiCanGreatLokiJoke
                    ? ` — ${t("presentation.PendingRollModal.Not_enough_Laugh")}`
                    : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow dark:bg-slate-800 dark:text-slate-200"
                  onClick={() => onResolvePendingRoll("skip")}
                >
                  {t("common.cancel")}
                </button>
              </div>
            ) : isGutsBerserkAttackChoice ? (
              <div className="grid w-full grid-cols-1 gap-2">
                <div className="text-xs text-slate-500 dark:text-slate-300">
                  {t("presentation.PendingRollModal.Target")}: {gutsBerserkTargetId || "-"}
                </div>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "gutsBerserkAttackMode",
                      mode: "single",
                      targetId: gutsBerserkTargetId,
                    })
                  }
                  disabled={!gutsCanSingle}
                >
                  {t("presentation.PendingRollModal.Single_attack_Spearman_range")}
                  {!gutsCanSingle ? ` - ${t("pending.noValidTargets")}` : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "gutsBerserkAttackMode",
                      mode: "aoe",
                      targetId: gutsBerserkTargetId,
                    })
                  }
                  disabled={!gutsCanAoe}
                >
                  {t("presentation.PendingRollModal.Radius_AoE")}
                  {!gutsCanAoe
                    ? ` - ${t("presentation.PendingRollModal.target_is_not_adjacent")}`
                    : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow dark:bg-slate-800 dark:text-slate-200"
                  onClick={() => onResolvePendingRoll("skip")}
                >
                  {t("common.cancel")}
                </button>
              </div>
            ) : isFriskPacifismChoice ? (
              <div className="grid w-full grid-cols-1 gap-2">
                <div className="text-xs text-slate-500 dark:text-slate-300">
                  {t("presentation.PendingRollModal.Pacifism")}: {friskPacifismPoints}
                </div>
                {friskPacifismDisabled && (
                  <div className="text-xs text-amber-700 dark:text-amber-300">
                    {t("presentation.PendingRollModal.Pacifism_lost_One_Path")}
                  </div>
                )}
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({ type: "friskPacifismOption", option: "hugs" })
                  }
                  disabled={
                    friskPacifismDisabled ||
                    friskPacifismPoints < 3 ||
                    friskPacifismHugsOptions.length === 0
                  }
                >
                  {t("presentation.PendingRollModal.Hugs")}
                  {friskPacifismPoints < 3
                    ? ` — ${t("game.notEnoughCharges")}`
                    : friskPacifismHugsOptions.length === 0
                      ? ` — ${t("pending.noValidTargets")}`
                      : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({ type: "friskPacifismOption", option: "childsCry" })
                  }
                  disabled={friskPacifismDisabled || friskPacifismPoints < 5}
                >
                  {t("presentation.PendingRollModal.Child_s_Cry")}
                  {friskPacifismPoints < 5 ? ` — ${t("game.notEnoughCharges")}` : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({ type: "friskPacifismOption", option: "warmWords" })
                  }
                  disabled={
                    friskPacifismDisabled ||
                    friskPacifismPoints < 10 ||
                    friskPacifismWarmWordsOptions.length === 0
                  }
                >
                  {t("presentation.PendingRollModal.Warm_Words")}
                  {friskPacifismPoints < 10
                    ? ` — ${t("game.notEnoughCharges")}`
                    : friskPacifismWarmWordsOptions.length === 0
                      ? ` — ${t("pending.noValidTargets")}`
                      : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "friskPacifismOption",
                      option: "powerOfFriendship",
                    })
                  }
                  disabled={friskPacifismDisabled || !friskPacifismPowerOfFriendshipEnabled}
                >
                  {t("presentation.PendingRollModal.Power_of_Friendship")}
                  {!friskPacifismPowerOfFriendshipEnabled
                    ? ` — ${t("pending.conditionNotMet")}`
                    : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow dark:bg-slate-800 dark:text-slate-200"
                  onClick={() => onResolvePendingRoll("skip")}
                >
                  {t("common.cancel")}
                </button>
              </div>
            ) : isFriskGenocideChoice ? (
              <div className="grid w-full grid-cols-1 gap-2">
                <div className="text-xs text-slate-500 dark:text-slate-300">
                  {t("presentation.PendingRollModal.Genocide")}: {friskGenocidePoints}
                </div>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({ type: "friskGenocideOption", option: "substitution" })
                  }
                  disabled={friskGenocidePoints < 3}
                >
                  {t("presentation.PendingRollModal.Substitution")}
                  {friskGenocidePoints < 3 ? ` — ${t("game.notEnoughCharges")}` : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({ type: "friskGenocideOption", option: "keenEye" })
                  }
                  disabled={friskGenocidePoints < 5}
                >
                  {t("presentation.PendingRollModal.Keen_Eye")}
                  {friskGenocidePoints < 5 ? ` — ${t("game.notEnoughCharges")}` : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:bg-slate-100 dark:text-slate-900 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                  onClick={() =>
                    onResolvePendingRoll({
                      type: "friskGenocideOption",
                      option: "precisionStrike",
                    })
                  }
                  disabled={friskGenocidePoints < 10}
                >
                  {t("presentation.PendingRollModal.Precision_Strike")}
                  {friskGenocidePoints < 10 ? ` — ${t("game.notEnoughCharges")}` : ""}
                </button>
                <button
                  className="w-full rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow dark:bg-slate-800 dark:text-slate-200"
                  onClick={() => onResolvePendingRoll("skip")}
                >
                  {t("common.cancel")}
                </button>
              </div>
            ) : isFriskKeenEyeChoice ? (
              <div className="grid w-full grid-cols-1 gap-2">
                {friskKeenEyeTargetIds.length === 0 && (
                  <div className="text-xs text-slate-500 dark:text-slate-300">
                    {t("presentation.PendingRollModal.No_valid_Keen_Eye_targets")}
                  </div>
                )}
                {friskKeenEyeTargetIds.map((unitId) => (
                  <button
                    key={unitId}
                    className="w-full rounded-lg bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                    onClick={() =>
                      onResolvePendingRoll({ type: "friskKeenEyeTarget", targetId: unitId })
                    }
                  >
                    {t("presentation.PendingRollModal.Reveal")} {unitId}
                  </button>
                ))}
                <button
                  className="w-full rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow dark:bg-slate-800 dark:text-slate-200"
                  onClick={() => onResolvePendingRoll("skip")}
                >
                  {t("presentation.PendingRollModal.Attempt_Stealth_Instead")}
                </button>
              </div>
            ) : isFriskSubstitutionChoice ? (
              <>
                <button
                  className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                  onClick={() => onResolvePendingRoll("roll")}
                >
                  {t("pending.rollDefense")}
                </button>
                <button
                  className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-emerald-800/50 dark:text-slate-100 dark:hover:bg-emerald-700/60"
                  onClick={() => onResolvePendingRoll("activate")}
                  disabled={defenderFriskGenocidePoints < 3}
                >
                  {t("presentation.PendingRollModal.Use_Substitution")}
                </button>
              </>
            ) : isFriskChildsCryChoice ? (
              <>
                <button
                  className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                  onClick={() => onResolvePendingRoll("skip")}
                >
                  {t("pending.takeDamage")}
                </button>
                <button
                  className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-emerald-800/50 dark:text-slate-100 dark:hover:bg-emerald-700/60"
                  onClick={() => onResolvePendingRoll("activate")}
                  disabled={defenderFriskPacifismPoints < 5}
                >
                  {t("presentation.PendingRollModal.Use_Child_s_Cry")}
                </button>
              </>
            ) : isBerserkerDefenseChoice ? (
              <>
                <button
                  className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                  onClick={() => onResolvePendingRoll("roll")}
                >
                  {t("pending.rollDefense")}
                </button>
                <button
                  className="pending-roll-choice flex-1 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-amber-400"
                  onClick={() => onResolvePendingRoll("auto")}
                  disabled={defenderBerserkCharges !== 6}
                >
                  {t("pending.autoDodge")}
                </button>
              </>
            ) : isOdinMuninnDefenseChoice ? (
              <>
                <button
                  className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                  onClick={() => onResolvePendingRoll("roll")}
                >
                  {t("pending.keepRoll")}
                </button>
                <button
                  className="pending-roll-choice flex-1 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-amber-400"
                  onClick={() => onResolvePendingRoll("auto")}
                  disabled={defenderMuninnCharges !== 6}
                >
                  {t("presentation.PendingRollModal.Use_Muninn")}
                </button>
              </>
            ) : isAsgoreBraveryDefenseChoice ? (
              <>
                <button
                  className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                  onClick={() => onResolvePendingRoll("roll")}
                >
                  {t("pending.keepRoll")}
                </button>
                <button
                  className="pending-roll-choice flex-1 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-amber-400"
                  onClick={() => onResolvePendingRoll("auto")}
                  disabled={!defenderAsgoreBraveryReady}
                >
                  {t("presentation.PendingRollModal.Use_Bravery")}
                </button>
              </>
            ) : isChikatiloDecoyChoice ? (
              <>
                <button
                  className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                  onClick={() => onResolvePendingRoll("roll")}
                >
                  {t("pending.rollDefense")}
                </button>
                <button
                  className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-emerald-800/50 dark:text-slate-100 dark:hover:bg-emerald-700/60"
                  onClick={() => onResolvePendingRoll("decoy")}
                  disabled={decoyCharges < 3}
                >
                  {t("presentation.PendingRollModal.Use_Decoy")}
                </button>
              </>
            ) : isDuelistChoice ? (
              <>
                <button
                  className="pending-roll-choice flex-1 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-amber-400"
                  onClick={() => onResolvePendingRoll("elCidDuelistContinue")}
                  disabled={duelistAttackerHp <= 1}
                >
                  {t("pending.payHp")}
                </button>
                <button
                  className="flex-1 rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow dark:bg-slate-800 dark:text-slate-200"
                  onClick={() => onResolvePendingRoll("elCidDuelistStop")}
                >
                  {t("common.stop")}
                </button>
              </>
            ) : isForestChoice ? (
              <>
                <button
                  className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-slate-100 dark:text-slate-900"
                  onClick={() => onResolvePendingRoll("activate")}
                >
                  {t("common.activate")}
                </button>
                <button
                  className="flex-1 rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow dark:bg-slate-800 dark:text-slate-200"
                  onClick={() => onResolvePendingRoll("skip")}
                >
                  {t("common.skip")}
                </button>
              </>
            ) : isChikatiloRevealChoice ? (
              <>
                <button
                  className="pending-roll-choice flex-1 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:shadow dark:bg-amber-400"
                  onClick={() => onResolvePendingRoll("falseTrailExplode")}
                >
                  {t("common.explode")}
                </button>
                <button
                  className="flex-1 rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:shadow dark:bg-slate-800 dark:text-slate-200"
                  onClick={() => onResolvePendingRoll("falseTrailRemove")}
                >
                  {t("common.remove")}
                </button>
              </>
            ) : (
              <button
                className="pending-roll-primary w-full rounded-lg bg-amber-500 px-3 py-3 text-sm font-black text-stone-950 shadow-lg shadow-amber-950/25 transition hover:bg-amber-400"
                onClick={() => onResolvePendingRoll()}
              >
                {t("pending.context.rollDice", {
                  dice: structuredContext?.diceLabel ?? "1d6",
                })}
              </button>
            )}
          </div>
          <button type="button" className="pending-roll-collapse-button" onClick={onCollapse}>
            <span aria-hidden="true">⌄</span>
            {t("pending.context.collapse")}
            <span className="font-normal opacity-70">· {t("pending.context.viewBattlefield")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
