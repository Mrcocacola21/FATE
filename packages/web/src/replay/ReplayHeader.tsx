import { MatchTypeBadge } from "../matches/MatchTypeBadge";
import { useI18n } from "../i18n";
import { Avatar } from "../profile/Avatar";
import {
  finishReasonLabel,
  formatDate,
  formatDuration,
  modeLabel,
  outcomeLabel,
} from "../matches/presentation";
import type { ReplayMetadata } from "./types";

/** The running head of the replay: who played whom, who won, and the match in brief. */
export function ReplayHeader({ metadata }: { metadata: ReplayMetadata }) {
  const { t, language } = useI18n();
  const winner = metadata.participants.find((p) => p.seat === metadata.winnerSeat);
  const draw = metadata.participants.every((p) => p.outcome === "DRAW");
  const [first, second] = metadata.participants;
  const player = (p: (typeof metadata.participants)[number]) => (
    <article
      key={p.seat}
      className="replay-head__player match-participant"
      data-seat={p.seat}
      data-outcome={p.outcome}
    >
      <Avatar
        username={p.username ?? p.displayName}
        displayName={p.displayName}
        avatarUrl={p.avatarUrl}
        small
      />
      <div className="min-w-0">
        <h2 className="replay-head__name">{p.displayName}</h2>
        <p className="replay-head__outcome">
          {p.seat} · {outcomeLabel(p.outcome, t)}
        </p>
      </div>
    </article>
  );
  return (
    <header className="replay-head">
      <div className="replay-head__title">
        <h1 id="replay-title">{t("replay.title")}</h1>
        <p className="replay-head__result">
          {winner
            ? t("replay.winner", { name: winner.displayName })
            : draw
              ? t("matches.DRAW")
              : t("matches.unknown")}
        </p>
      </div>
      <div className="replay-head__versus">
        {first && player(first)}
        <span className="replay-head__vs" aria-hidden="true">
          ⚔
        </span>
        {second && player(second)}
      </div>
      <div className="replay-head__facts">
        <MatchTypeBadge matchType={metadata.matchType} />
        <p>
          {modeLabel(metadata.gameMode, t)} · {formatDuration(metadata.durationMs, t)}
          {" · "}
          {formatDate(metadata.finishedAt, language, t)} ·{" "}
          {finishReasonLabel(metadata.finishReason, t)}
        </p>
        <p className="replay-head__private">{t("replay.readOnly")}</p>
      </div>
    </header>
  );
}
