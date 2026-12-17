import type { PlayerView, ProjectedGameEvent } from "rules";
import { Die } from "../../../cosmetics/Die";
import { useI18n } from "../../../i18n";
import { eventUnitName } from "../../../i18n/eventMessages";
import { useGameStore } from "../../../store";

type AttackEvent = Extract<ProjectedGameEvent, { type: "attackResolved" }>;

/**
 * The attacks already rolled in the chain the pending roll belongs to (an area attack, a queue
 * of attacks, a rider's pass). Their effects wait for the whole chain to finish, so without this
 * a player rolling for several figures in a row would not see how the earlier rolls went.
 */
export function chainRollHistory(
  events: readonly ProjectedGameEvent[],
  chainId: string | undefined,
): AttackEvent[] {
  if (!chainId) return [];
  return events.filter((event): event is AttackEvent => {
    if (event.type !== "attackResolved") return false;
    const meta = event as { chainId?: string; visualBatchId?: string };
    return (meta.chainId ?? meta.visualBatchId) === chainId;
  });
}

export function ChainRollHistory({
  chainId,
  units,
}: {
  chainId: string | undefined;
  units?: PlayerView["rosterUnits"];
}) {
  const { language, t } = useI18n();
  const events = useGameStore((state) => state.events);
  const playerDice = useGameStore((state) => state.roomMeta?.playerDice);
  const history = chainRollHistory(events, chainId);
  if (history.length === 0) return null;
  const name = (id?: string | null) => eventUnitName(id, language, t, units);
  const diceOf = (id?: string | null) => {
    const owner = id ? units?.[id]?.owner : undefined;
    return owner === "P1" || owner === "P2" ? playerDice?.[owner] : null;
  };
  const dice = (values: number[] | undefined, unitId: string | undefined, attacker?: boolean) => (
    <span className="chain-roll-history__dice">
      {(values ?? []).map((value, index) => (
        <Die
          key={index}
          className="minimal-log-die"
          data-attacker={attacker ? "true" : undefined}
          value={value}
          dice={diceOf(unitId)}
        />
      ))}
    </span>
  );

  return (
    <section
      className="chain-roll-history"
      aria-label={t("pending.context.earlierRolls")}
      data-testid="chain-roll-history"
    >
      <h3 className="chain-roll-history__title">{t("pending.context.earlierRolls")}</h3>
      <ol>
        {history.map((event, index) => (
          <li key={index} className="chain-roll-history__row">
            <span className="chain-roll-history__who">
              {t("log.attackTitle", {
                attacker: name(event.attackerId),
                defender: name(event.defenderId),
              })}
            </span>
            <span className="chain-roll-history__roll">
              {dice(event.attackerRoll?.dice, event.attackerId, true)}
              <span className="text-muted">{t("game.versus")}</span>
              {dice(event.defenderRoll?.dice, event.defenderId)}
              <strong data-hit={String(event.hit === true)}>
                {event.hit === true
                  ? event.damage > 0
                    ? `${t("log.hit")} −${event.damage}`
                    : t("log.hit")
                  : event.hit === false
                    ? t("log.miss")
                    : t("common.unknown")}
              </strong>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
