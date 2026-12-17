import { useEffect, useState, type FC } from "react";
import type { PlayerId } from "rules";
import type { UnitVisualState } from "../../game/effects/combatPlayback";
import { measureArtGlow, readArtGlow } from "./artGlow";
import { projectBoardPoint, towardViewer, type BoardTilt } from "./boardTilt";

export type BoardHologram = {
  unitId: string;
  /** Changes when the figure's art changes, so a new form materialises afresh. */
  artKey: string;
  art: string;
  owner: PlayerId;
  /** Point on the flat board, px from its top-left corner, labels included. */
  x: number;
  y: number;
  opacity: number;
  selected: boolean;
  active: boolean;
  stealthed: boolean;
  visualState: UnitVisualState;
};

interface BoardHologramsProps {
  holograms: readonly BoardHologram[];
  tilt: BoardTilt;
  cellSize: number;
  reducedMotion: boolean;
}

export const BoardHolograms: FC<BoardHologramsProps> = ({
  holograms,
  tilt,
  cellSize,
  reducedMotion,
}) => {
  // Each beam glows in its own figure's colour, measured from the art once it has loaded.
  const [, setMeasured] = useState(0);
  const arts = holograms.map((holo) => holo.art).join("|");
  useEffect(() => {
    let live = true;
    const missing = arts.split("|").filter((src) => src && readArtGlow(src) === undefined);
    if (missing.length === 0) return;
    void Promise.all(missing.map(measureArtGlow)).then(() => {
      if (live) setMeasured((count) => count + 1);
    });
    return () => {
      live = false;
    };
  }, [arts]);
  const width = Math.round(cellSize * 0.8);
  const height = Math.round(cellSize * 1.35);
  // A figure stands on the near side of its chip, whichever way the board is turned.
  const near = towardViewer(tilt);
  const projected = holograms.map((holo) => ({
    holo,
    point: projectBoardPoint(
      tilt,
      holo.x + near.x * cellSize * 0.1,
      holo.y + near.y * cellSize * 0.1,
    ),
  }));
  // A figure with another standing right behind it would raise its head over that one's chip and
  // body: it stands a little shorter, so the two read as two.
  const placed = projected.map(({ holo, point }) => ({
    holo,
    point,
    crowded: projected.some(
      (other) =>
        other.holo !== holo &&
        other.point.y < point.y &&
        point.y - other.point.y < height * point.scale * 0.95 &&
        Math.abs(other.point.x - point.x) < width * point.scale * 0.75,
    ),
  }));
  return (
    <div
      className="board-holograms"
      data-reduced-motion={reducedMotion ? "true" : undefined}
      aria-hidden="true"
    >
      {placed.map(({ holo, point, crowded }, index) => {
        const glow = readArtGlow(holo.art);
        return (
          // A hologram rises over the cells behind its own, so it never takes the pointer:
          // clicks and hover previews always reach the cell under the cursor.
          <span
            key={holo.unitId}
            className="board-holo"
            data-owner={holo.owner}
            data-state={holo.visualState}
            data-selected={holo.selected ? "true" : undefined}
            data-active={holo.active ? "true" : undefined}
            data-stealthed={holo.stealthed ? "true" : undefined}
            data-crowded={crowded ? "true" : undefined}
            style={{
              left: point.x,
              top: point.y,
              width,
              height,
              opacity: holo.opacity,
              zIndex: Math.round(point.y),
              transform: `translate(-50%, -100%) scale(${(point.scale * (crowded ? 0.78 : 1)).toFixed(4)})`,
              // Desynchronise the idle sway so the army does not breathe in step.
              ["--holo-delay" as string]: `${-(index % 7) * 0.9}s`,
              ...(glow ? { ["--beam" as string]: glow } : null),
            }}
          >
            <span className="board-holo__beam" />
            <span key={holo.artKey} className="board-holo__model">
              <img src={holo.art} alt="" draggable={false} />
              <span className="board-holo__tint" />
              <span className="board-holo__scan" />
            </span>
          </span>
        );
      })}
    </div>
  );
};
