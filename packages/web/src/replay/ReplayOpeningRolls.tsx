import type { PlayerId } from "rules";
import { useI18n } from "../i18n";
import { Die } from "../cosmetics/Die";
import type { OpeningRolls } from "./openingRolls";

const total = (dice: number[]) => dice.reduce((sum, die) => sum + die, 0);

/**
 * Both players' opening dice side by side: the draft privilege roll, or the battle initiative
 * roll of Standard and Classic. `verdict` adds who won (or the tie) between the two sides.
 */
export function ReplayOpeningDice({
  rolls,
  names,
  dice,
  revision,
  verdict,
  testId,
}: {
  rolls: OpeningRolls;
  names: Record<PlayerId, string>;
  dice: Record<PlayerId, string | null | undefined>;
  revision: number;
  verdict?: "winner" | "tie";
  testId: string;
}) {
  const { t } = useI18n();
  const winnerTotals = (winner: PlayerId) => {
    const loser: PlayerId = winner === "P1" ? "P2" : "P1";
    return { high: total(rolls.dice[winner] ?? []), low: total(rolls.dice[loser] ?? []) };
  };
  let verdictText: string | null = null;
  if (verdict === "winner" && rolls.winner)
    verdictText = t("replay.rolls.winner", { player: names[rolls.winner], ...winnerTotals(rolls.winner) });
  if (rolls.tie && (verdict === "winner" || verdict === "tie"))
    verdictText = t("draftPrep.tie", { value: total(rolls.dice.P1 ?? []) });
  return (
    <div className="replay-draft-dice" data-testid={testId} data-winner={rolls.winner ?? undefined}>
      {(["P1", "P2"] as const).map((player) => {
        const rolled = rolls.dice[player];
        return (
          <div
            key={player}
            className="replay-draft-dice__side"
            data-seat={player}
            data-won={rolls.winner === player ? "true" : undefined}
          >
            <strong>{names[player]}</strong>
            <span className="replay-draft-dice__dice">
              {rolled ? (
                rolled.map((value, index) => (
                  <Die
                    key={`${revision}:${index}`}
                    value={value}
                    dice={dice[player]}
                    className="replay-draft-dice__die"
                    role="img"
                    aria-label={t("diceResult.die", { index: index + 1, sides: 6, value })}
                  />
                ))
              ) : (
                <span className="replay-draft-muted">···</span>
              )}
            </span>
            {rolled && <span className="replay-draft-dice__sum">{total(rolled)}</span>}
          </div>
        );
      })}
      {verdictText && (
        <p className="replay-draft-dice__verdict" data-testid={`${testId}-verdict`}>
          {verdictText}
        </p>
      )}
    </div>
  );
}
