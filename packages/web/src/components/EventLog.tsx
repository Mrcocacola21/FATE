import { useState, type FC } from "react";
import type { ProjectedGameEvent, PlayerView } from "rules";
import { useI18n, type Translate } from "../i18n";
import { localizeServerText } from "../i18n/displayMetadata";
import { eventUnitName, formatDice, formatEventMessage } from "../i18n/eventMessages";
import { Die } from "../cosmetics/Die";
import { useGameStore } from "../store";

function eventTone(event: ProjectedGameEvent): string {
  switch (event.type) {
    case "attackResolved":
    case "unitDied":
    case "damageBonusApplied":
    case "lechyStormRollResult":
      return "chronicle-danger";
    case "turnStarted":
    case "roundStarted":
    case "battleStarted":
    case "placementStarted":
      return "chronicle-neutral";
    case "abilityUsed":
    case "chikatiloMarkApplied":
    case "lokiChickenGroupApplied":
    case "unitTransformed":
    case "riverBoatmanGranted":
    case "riverBoatResolved":
    case "riverTraLaLaResolved":
    case "chargesUpdated":
    case "rollRequested":
    case "initiativeRollRequested":
      return "chronicle-important";
    case "unitHealed":
    case "stealthEntered":
    case "stealthRevealed":
      return "chronicle-success";
    default:
      return "border-stone-300/80 bg-stone-100/70 text-stone-600 dark:border-stone-800 dark:bg-black/20 dark:text-stone-300";
  }
}

export function eventGlyph(event: ProjectedGameEvent): string {
  switch (event.type) {
    case "attackResolved":
    case "unitDied":
    case "lechyStormRollResult":
    case "damageBonusApplied":
      return "⚔";
    case "unitHealed":
      return "+";
    case "abilityUsed":
    case "chikatiloMarkApplied":
    case "lokiChickenGroupApplied":
    case "unitTransformed":
    case "riverBoatmanGranted":
    case "riverBoatResolved":
    case "riverTraLaLaResolved":
    case "chargesUpdated":
      if (event.type === "lokiChickenGroupApplied") return "C";
      if (event.type === "unitTransformed") return "T";
      if (
        event.type === "riverBoatmanGranted" ||
        event.type === "riverBoatResolved" ||
        event.type === "riverTraLaLaResolved"
      ) {
        return "R";
      }
      return event.type === "chikatiloMarkApplied" ? "M" : "✦";
    case "rollRequested":
    case "initiativeRollRequested":
      return "◆";
    case "turnStarted":
    case "roundStarted":
      return "›";
    case "stealthEntered":
    case "stealthRevealed":
      return "◈";
    default:
      return "·";
  }
}

/** Why a double decided the attack, whatever the totals say. */
function attackDoubleReason(
  event: Extract<ProjectedGameEvent, { type: "attackResolved" }>,
  t: Translate,
) {
  if (event.doubleAutoHit) return t("log.doubleAutoHit");
  if (event.spearmanEvaded) return t("log.doubleAutoEvade");
  return null;
}

interface EventLogProps {
  events: ProjectedGameEvent[];
  clientLog: string[];
  units?: PlayerView["rosterUnits"];
}

function searchEventRevealedUnit(event: ProjectedGameEvent, unitId: string): boolean {
  return (
    event.type === "searchStealth" &&
    Array.isArray(event.rolls) &&
    event.rolls.some((roll) => roll.targetId === unitId && roll.success === true)
  );
}

export function shouldDisplayEvent(event: ProjectedGameEvent, allEvents: ProjectedGameEvent[]): boolean {
  if (event.type === "combatVisualBatchReady" || event.type === "eventRedacted") {
    return false;
  }
  if (
    event.type === "stealthRevealed" &&
    event.reason === "search" &&
    allEvents.some((candidate) => searchEventRevealedUnit(candidate, event.unitId))
  ) {
    return false;
  }
  if (
    event.type === "unitDied" &&
    allEvents.some(
      (candidate) =>
        candidate.type === "unitTransformed" &&
        candidate.unitId === event.unitId &&
        candidate.reason === "griffithFemtoRebirth",
    )
  ) {
    return false;
  }
  if (
    event.type === "abilityUsed" &&
    allEvents.some(
      (candidate) =>
        candidate.type === "unitTransformed" &&
        candidate.unitId === event.unitId &&
        candidate.abilityId === event.abilityId,
    )
  ) {
    return false;
  }
  return true;
}

export const EventLog: FC<EventLogProps> = ({ events, clientLog, units }) => {
  const { language, t } = useI18n();
  const displayEvents = events.filter((event) => shouldDisplayEvent(event, events));
  const items = displayEvents.slice(-30).reverse();
  const clientItems = clientLog.slice(-8).reverse();

  return (
    <section className="panel-card panel-hud overflow-hidden">
      <div className="flex items-center justify-between border-b border-amber-900/10 px-4 py-3 dark:border-amber-500/15">
        <div>
          <div className="section-kicker">{t("log.kicker")}</div>
          <h3 className="section-title mt-1">{t("log.title")}</h3>
        </div>
        <span className="status-pill border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          {t("log.events", { count: displayEvents.length })}
        </span>
      </div>
      <div className="scroll-panel max-h-[34rem] overflow-auto p-3 text-xs">
        {clientItems.length > 0 ? (
          <div className="mb-3 space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/35 dark:text-amber-200">
            <div className="font-semibold">{t("log.clientNotices")}</div>
            {clientItems.map((message, index) => (
              <div key={`client-${index}`}>{localizeServerText(message, t)}</div>
            ))}
          </div>
        ) : null}
        {items.length === 0 && clientItems.length === 0 ? (
          <div className="panel-card-muted px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t("log.empty")}
          </div>
        ) : null}
        {items.map((event, index) => {
          const sequence = Math.max(1, displayEvents.length - index);
          if (event.type === "attackResolved") {
            const result =
              event.hit === true
                ? t("log.hit")
                : event.hit === false
                  ? t("log.miss")
                  : t("common.unknown");
            return (
              <div
                key={`${event.type}-${index}`}
                className="mb-2 rounded-xl border border-rose-300/80 bg-rose-50/75 p-3 shadow-sm dark:border-rose-900/70 dark:bg-rose-950/25"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {t("log.attackTitle", {
                      attacker: eventUnitName(event.attackerId, language, t, units),
                      defender: eventUnitName(event.defenderId, language, t, units),
                    })}
                  </div>
                  <span className="text-[11px] font-semibold text-slate-400">#{sequence}</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-stone-600 dark:text-stone-300">
                  <div className="rounded-lg border border-rose-200/70 bg-white/50 px-2 py-1.5 dark:border-rose-900/50 dark:bg-black/15">
                    {t("log.attacker", { roll: formatDice(event.attackerRoll) })}
                  </div>
                  <div className="rounded-lg border border-rose-200/70 bg-white/50 px-2 py-1.5 dark:border-rose-900/50 dark:bg-black/15">
                    {t("log.defender", { roll: formatDice(event.defenderRoll) })}
                  </div>
                </div>
                {event.tieBreakDice ? (
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {t("log.reroll", {
                      attacker: event.tieBreakDice.attacker?.join(", ") ?? "",
                      defender: event.tieBreakDice.defender?.join(", ") ?? "",
                    })}
                  </div>
                ) : null}
                <div className="mt-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {event.defenderHpAfter === undefined
                    ? t("log.resultNoHp", { result, damage: event.damage ?? "-" })
                    : t("log.result", {
                        result,
                        damage: event.damage ?? "-",
                        hp: event.defenderHpAfter,
                      })}
                </div>
                {attackDoubleReason(event, t) ? (
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {attackDoubleReason(event, t)}
                  </div>
                ) : null}
              </div>
            );
          }
          return (
            <div
              key={`${event.type}-${index}`}
              className={`chronicle-item mb-2 ${eventTone(event)}`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 leading-5 text-stone-700 dark:text-stone-200">
                  <span className="mr-1.5 font-black text-current" aria-hidden="true">
                    {eventGlyph(event)}
                  </span>
                  {formatEventMessage(event, language, t, units)}
                </span>
                <span className="shrink-0 text-[10px] font-black opacity-45">#{sequence}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

type LogFilter = "all" | "attacks" | "abilities" | "effects" | "mine";

function eventCategory(event: ProjectedGameEvent): Exclude<LogFilter, "all" | "mine"> | null {
  const tone = eventTone(event);
  if (tone === "chronicle-danger") return "attacks";
  if (tone === "chronicle-important") return "abilities";
  if (tone === "chronicle-neutral") return null;
  return "effects";
}

/** The figure that acted, read from whichever field the event type uses. */
function eventActorId(event: ProjectedGameEvent): string | null {
  const fields = event as unknown as Record<string, unknown>;
  for (const key of ["attackerId", "casterId", "sourceUnitId", "unitId"]) {
    if (typeof fields[key] === "string") return fields[key] as string;
  }
  return null;
}

function DiceRow({
  dice,
  attacker,
  material,
}: {
  dice?: number[];
  attacker?: boolean;
  /** The rolling player's dice. */
  material?: string | null;
}) {
  return (
    <span className="inline-flex gap-0.5">
      {(dice ?? []).map((value, index) => (
        <Die
          key={index}
          className="minimal-log-die"
          data-attacker={attacker ? "true" : undefined}
          value={value}
          dice={material}
        />
      ))}
    </span>
  );
}

/** Minimal-layout log: one flat list with category filters and dice shown as tiles. */
export const MinimalEventLog: FC<EventLogProps & { playerId?: string | null }> = ({
  events,
  clientLog,
  units,
  playerId,
}) => {
  const { language, t } = useI18n();
  const [filter, setFilter] = useState<LogFilter>("all");
  const displayEvents = events.filter((event) => shouldDisplayEvent(event, events));
  const matches = (event: ProjectedGameEvent) => {
    if (filter === "all") return true;
    if (filter === "mine") {
      const actor = eventActorId(event);
      return !!actor && !!playerId && units?.[actor]?.owner === playerId;
    }
    return eventCategory(event) === filter;
  };
  const items = displayEvents
    .map((event, index) => ({ event, sequence: index + 1 }))
    .filter(({ event }) => matches(event))
    .slice(-40)
    .reverse();
  const clientItems = clientLog.slice(-8).reverse();
  const unitName = (unitId?: string | null) => eventUnitName(unitId, language, t, units);
  // Each roll in the player's own dice: the owner of the figure that rolled.
  const playerDice = useGameStore((state) => state.roomMeta?.playerDice);
  const diceOf = (unitId?: string | null) => {
    const owner = unitId ? units?.[unitId]?.owner : undefined;
    return owner === "P1" || owner === "P2" ? playerDice?.[owner] : null;
  };
  const filters: Array<{ value: LogFilter; label: string }> = [
    { value: "all", label: t("log.filterAll") },
    { value: "attacks", label: t("log.filterAttacks") },
    { value: "abilities", label: t("log.filterAbilities") },
    { value: "effects", label: t("log.filterEffects") },
    ...(playerId ? [{ value: "mine" as const, label: t("log.filterMine") }] : []),
  ];

  return (
    <section className="minimal-log" aria-label={t("log.title")}>
      <div className="minimal-log__filters" role="group" aria-label={t("log.title")}>
        {filters.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={filter === item.value}
            onClick={() => setFilter(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {clientItems.length > 0 ? (
        <div className="minimal-log__notice">
          {clientItems.map((message, index) => (
            <div key={`client-${index}`}>{localizeServerText(message, t)}</div>
          ))}
        </div>
      ) : null}
      {items.length === 0 && clientItems.length === 0 ? (
        <p className="minimal-log__empty">{t("log.empty")}</p>
      ) : null}
      <ol className="minimal-log__list">
        {items.map(({ event, sequence }) => (
          <li
            key={`${event.type}-${sequence}`}
            className="minimal-log__item"
            data-tone={eventCategory(event) ?? "turn"}
          >
            {event.type === "attackResolved" ? (
              <span className="minimal-log__attack">
                <span>
                  {t("log.attackTitle", {
                    attacker: unitName(event.attackerId),
                    defender: unitName(event.defenderId),
                  })}
                </span>
                <span className="minimal-log__dice">
                  <DiceRow
                    dice={event.attackerRoll?.dice}
                    attacker
                    material={diceOf(event.attackerId)}
                  />
                  <span className="text-muted">{t("game.versus")}</span>
                  <DiceRow dice={event.defenderRoll?.dice} material={diceOf(event.defenderId)} />
                  {event.tieBreakDice ? (
                    <span className="text-muted">
                      {t("log.reroll", {
                        attacker: event.tieBreakDice.attacker?.join(", ") ?? "",
                        defender: event.tieBreakDice.defender?.join(", ") ?? "",
                      })}
                    </span>
                  ) : null}
                  <strong data-hit={String(event.hit === true)}>
                    {event.hit === true
                      ? t("log.hit")
                      : event.hit === false
                        ? t("log.miss")
                        : t("common.unknown")}
                  </strong>
                  {attackDoubleReason(event, t) ? (
                    <span className="minimal-log__reason">{attackDoubleReason(event, t)}</span>
                  ) : null}
                </span>
              </span>
            ) : (
              <span className="min-w-0">
                <span className="mr-1.5 font-black" aria-hidden="true">
                  {eventGlyph(event)}
                </span>
                {formatEventMessage(event, language, t, units)}
              </span>
            )}
            <span className="minimal-log__seq">#{sequence}</span>
          </li>
        ))}
      </ol>
    </section>
  );
};
