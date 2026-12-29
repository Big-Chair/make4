/**
 * gameLayout — how the play screen arranges itself and how big the board's
 * cells may be.
 */
import { useEffect, useState } from "react";

const MAX_CELL = 88;

/** The board's spacing around its 7 x 6 cells; mirrors the clamps in GameBoard. */
const GAP = "clamp(2px, 0.4vw, 8px)";
const PADDING = "clamp(6px, 1.2vw, 20px) * 2 + clamp(6px, 1vw, 16px) * 2";

export function useViewport() {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const update = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", update);
    update();
    return () => window.removeEventListener("resize", update);
  }, []);
  return size;
}

export interface GameLayout {
  /** "side": player cards beside the board. "stack": player bars above and below it. */
  mode: "side" | "stack";
  /** Width of each side column, in px. */
  panel: number;
}

/** Side cards only in landscape, and only when the board still has room between them. */
export function gameLayout({ width, height }: { width: number; height: number }): GameLayout {
  const panel = width >= 1100 ? 240 : width >= 720 ? 180 : 144;
  const landscape = width > height && width >= 560 && (width >= 720 || height < 560);
  const fits = (width - panel * 2 - 120) / 7 >= 28;
  return { mode: landscape && fits ? "side" : "stack", panel };
}

/** Room taken above and below the cells: column numbers, frame, and the key hint from 640px up. */
function chromeHeight(width: number) {
  return `${GAP} * 5 + ${PADDING} + ${width >= 640 ? 74 : 44}px`;
}

const CHROME_WIDTH = `${GAP} * 6 + ${PADDING} + 14px`;

/** A cell size that fits the board inside its size container (`containerType: "size"`). */
export function boardCellSize(viewportWidth: number) {
  return `max(24px, min(calc((100cqw - (${CHROME_WIDTH})) / 7), calc((100cqh - (${chromeHeight(viewportWidth)})) / 6), ${MAX_CELL}px))`;
}

/** The most height a full-width board can use, so stacked player bars stay next to it. */
export function stackedBoardHeight(viewportWidth: number) {
  const cell = `min(calc((100vw - 8px - (${CHROME_WIDTH})) / 7), ${MAX_CELL}px)`;
  return `calc(${cell} * 6 + ${chromeHeight(viewportWidth)} + 8px)`;
}
