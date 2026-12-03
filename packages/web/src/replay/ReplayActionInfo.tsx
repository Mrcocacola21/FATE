import type { PlayerView } from "rules";
import { useI18n } from "../i18n";
import { formatDate } from "../matches/presentation";
import { chronicleLines } from "./ReplayChronicle";
import type { ReplayMoment } from "./timeline";
import type { ReplayMetadata } from "./types";

/** One line under the board: who acted, what they did and, when public, what came of it. */
export function ReplayActionInfo({
  metadata,
  revision,
  moment,
  units = {},
}: {
  metadata: ReplayMetadata;
  revision: number;
  moment?: ReplayMoment;
  units?: PlayerView["rosterUnits"];
}) {
  const { t, language } = useI18n();
  const action = metadata.timeline.find((entry) => entry.revision === revision);
  const actor = metadata.participants.find((p) => p.seat === action?.actorSeat);
  const actionKey = `replay.actions.${action?.actionType}`;
  const translated = t(actionKey);
  const label =
    translated !== actionKey
      ? translated
      : action?.actionType.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  const lines = moment ? chronicleLines(moment, 0, metadata, units, t, language) : [];
  const story = lines.map((line) => line.text).join(" · ");
  return (
    <p className="replay-narration" data-testid="replay-action-info" data-seat={action?.actorSeat ?? undefined}>
      <span className="replay-narration__rune" aria-hidden="true" />
      {action ? (
        <>
          <span className="replay-narration__who">
            {actor?.displayName ?? action.actorSeat ?? t("replay.system")}
          </span>
          <span className="replay-narration__what">{story || label}</span>
          <time className="replay-narration__when" dateTime={action.createdAt}>
            {story ? `${label} · ` : ""}
            {formatDate(action.createdAt, language, t)}
          </time>
        </>
      ) : (
        <span className="replay-narration__what">{t("replay.initial")}</span>
      )}
    </p>
  );
}
