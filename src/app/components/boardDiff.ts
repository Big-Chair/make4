/**
 * What changed between two Boards, so the board can animate it. Pure: the board
 * itself is always rendered from `board`; this only says where pieces came from
 * and which ones left.
 */
import { applyBlast, blastTargets } from "./blast";
import type { MatchAction } from "./matchSync";
import type { Board } from "./useConnect4";

export type PlayerColor = "red" | "yellow";

export interface LastMove {
  player: PlayerColor;
  action: MatchAction;
}

export interface CellPiece {
  row: number;
  col: number;
  player: PlayerColor;
}

export interface Arrival {
  row: number;
  col: number;
  /** The row the piece slid down from; null when it is new to the Board. */
  from: number | null;
}

export interface BoardChange {
  /** drop: one new piece. blast: pieces destroyed, survivors settle. lift: pieces
   *  only vanished (undo, restart). snap: anything else (restore, undone Blast). */
  kind: "none" | "drop" | "blast" | "lift" | "snap";
  arrivals: Arrival[];
  gone: CellPiece[];
  center: [number, number] | null;
}

export const NO_CHANGE: BoardChange = { kind: "none", arrivals: [], gone: [], center: null };

export function sameBoard(a: Board, b: Board): boolean {
  return a.every((row, r) => row.every((cell, c) => cell === b[r][c]));
}

/** The lowest empty row of a column, or null when it is full. */
export function landingRow(board: Board, col: number): number | null {
  for (let r = board.length - 1; r >= 0; r--) {
    if (board[r][col] === null) return r;
  }
  return null;
}

/** The row of the top piece of a column, or null when it is empty. */
export function topRow(board: Board, col: number): number | null {
  const row = board.findIndex((cells) => cells[col] !== null);
  return row < 0 ? null : row;
}

/** `lastMove` undefined means the caller does not track moves, so any cell may
 *  have been blasted. Otherwise only the Blast it names counts. */
function findBlast(prev: Board, next: Board, lastMove: LastMove | null | undefined): [number, number] | null {
  const explains = (row: number, col: number) =>
    prev[row][col] !== null && sameBoard(applyBlast(prev, row, col), next);

  if (lastMove !== undefined) {
    const action = lastMove?.action;
    return action?.type === "blast" && explains(action.row, action.col) ? [action.row, action.col] : null;
  }
  for (let r = 0; r < prev.length; r++) {
    for (let c = 0; c < prev[r].length; c++) {
      if (explains(r, c)) return [r, c];
    }
  }
  return null;
}

/** Survivors keep their order within a column, so match them up from the bottom. */
function blastChange(prev: Board, center: [number, number]): BoardChange {
  const destroyed = new Set(blastTargets(prev, center[0], center[1]).map(([r, c]) => `${r}-${c}`));
  const arrivals: Arrival[] = [];
  const gone: CellPiece[] = [];
  for (let col = 0; col < prev[0].length; col++) {
    let row = prev.length - 1;
    for (let from = prev.length - 1; from >= 0; from--) {
      const player = prev[from][col];
      if (!player) continue;
      if (destroyed.has(`${from}-${col}`)) {
        gone.push({ row: from, col, player });
        continue;
      }
      if (row !== from) arrivals.push({ row, col, from });
      row--;
    }
  }
  return { kind: "blast", arrivals, gone, center };
}

export function diffBoard(opts: { prev: Board; next: Board; lastMove?: LastMove | null }): BoardChange {
  const { prev, next, lastMove } = opts;
  const changed: Arrival[] = [];
  const gone: CellPiece[] = [];
  let replaced = false;
  next.forEach((cells, row) =>
    cells.forEach((cell, col) => {
      const before = prev[row][col];
      if (before === cell) return;
      if (cell) {
        changed.push({ row, col, from: null });
        if (before) replaced = true;
      } else if (before) {
        gone.push({ row, col, player: before });
      }
    }),
  );
  if (changed.length === 0 && gone.length === 0) return NO_CHANGE;

  if (changed.length === 1 && gone.length === 0 && !replaced) {
    return { kind: "drop", arrivals: changed, gone, center: null };
  }

  const center = findBlast(prev, next, lastMove);
  if (center) return blastChange(prev, center);

  if (changed.length === 0) return { kind: "lift", arrivals: [], gone, center: null };
  return { kind: "snap", arrivals: changed, gone, center: null };
}
