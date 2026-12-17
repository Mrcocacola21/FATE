import type { FC } from "react";
import { useI18n } from "../../../i18n";

interface BoardControlsProps {
  zoomPercent: number;
  showCoordinates: boolean;
  tilted: boolean;
  onFit: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onToggleCoordinates: () => void;
  onToggleTilt: () => void;
  onTurnLeft?: () => void;
  onTurnRight?: () => void;
  onResetCamera?: () => void;
}

export const BoardControls: FC<BoardControlsProps> = ({
  zoomPercent,
  showCoordinates,
  tilted,
  onFit,
  onZoomIn,
  onZoomOut,
  onReset,
  onToggleCoordinates,
  onToggleTilt,
  onTurnLeft,
  onTurnRight,
  onResetCamera,
}) => {
  const { t, language } = useI18n();

  return (
    <div
      className="board-controls flex min-w-0 flex-wrap items-center justify-end gap-1.5"
      aria-label={t("board.controlsLabel")}
    >
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={onFit}
        title={t("board.fitTitle")}
        aria-label={t("board.fitTitle")}
      >
        {t("board.fit")}
      </button>
      <button
        type="button"
        className="icon-button h-8 w-8 rounded-lg text-sm"
        onClick={onZoomOut}
        title={t("board.zoomOut")}
        aria-label={t("board.zoomOut")}
      >
        -
      </button>
      <span className="status-pill badge-neutral min-w-[3.5rem] justify-center">
        {new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 0 }).format(
          zoomPercent / 100,
        )}
      </span>
      <button
        type="button"
        className="icon-button h-8 w-8 rounded-lg text-sm"
        onClick={onZoomIn}
        title={t("board.zoomIn")}
        aria-label={t("board.zoomIn")}
      >
        +
      </button>
      <button
        type="button"
        className="icon-button h-8 w-8 rounded-lg text-xs"
        onClick={onReset}
        title={t("board.resetView")}
        aria-label={t("board.resetView")}
      >
        0
      </button>
      <button
        type="button"
        className={`btn btn-sm ${
          showCoordinates ? "btn-secondary" : "btn-ghost border-stone-300/60 dark:border-stone-700"
        }`}
        onClick={onToggleCoordinates}
        title={t("board.toggleCoordinates")}
        aria-label={t("board.toggleCoordinates")}
        aria-pressed={showCoordinates}
      >
        {t("board.coordinatesShort")}
      </button>
      <button
        type="button"
        className={`btn btn-sm ${
          tilted ? "btn-secondary" : "btn-ghost border-stone-300/60 dark:border-stone-700"
        }`}
        onClick={onToggleTilt}
        title={t("board.toggleTilt")}
        aria-label={t("board.toggleTilt")}
        aria-pressed={tilted}
        data-testid="board-tilt-toggle"
      >
        2.5D
      </button>
      {tilted && onTurnLeft && onTurnRight && onResetCamera ? (
        <>
          <button
            type="button"
            className="btn btn-ghost btn-sm border-stone-300/60 dark:border-stone-700"
            onClick={onTurnLeft}
            title={t("board.turnLeft")}
            aria-label={t("board.turnLeft")}
            data-testid="board-turn-left"
          >
            ⟲
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm border-stone-300/60 dark:border-stone-700"
            onClick={onTurnRight}
            title={t("board.turnRight")}
            aria-label={t("board.turnRight")}
            data-testid="board-turn-right"
          >
            ⟳
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm border-stone-300/60 dark:border-stone-700"
            onClick={onResetCamera}
            title={t("board.resetCamera")}
            aria-label={t("board.resetCamera")}
            data-testid="board-camera-reset"
          >
            ⌂
          </button>
        </>
      ) : null}
    </div>
  );
};
