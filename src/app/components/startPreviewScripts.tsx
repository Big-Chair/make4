// The games the start screen's preview plays. Red moves first and turns alternate.
import { blastTargets } from "./blast";
import type { Board } from "./useConnect4";

export type PreviewMove = { col: number } | { blast: [row: number, col: number] };

export interface PreviewPiece {
  id: number;
  color: "red" | "yellow";
  row: number;
  col: number;
}

export const PREVIEW_SCRIPTS: readonly (readonly PreviewMove[])[] = [
  // Red builds a diagonal.
  [
    { col: 0 }, { col: 1 }, { col: 1 }, { col: 2 }, { col: 3 }, { col: 2 },
    { col: 2 }, { col: 3 }, { col: 4 }, { col: 3 }, { col: 3 },
  ],
  // Yellow blasts red's three, then wins along the bottom.
  [
    { col: 2 }, { col: 2 }, { col: 3 }, { col: 3 }, { col: 4 }, { blast: [5, 3] },
    { col: 0 }, { col: 5 }, { col: 0 }, { col: 3 }, { col: 1 }, { col: 4 },
  ],
  // Red stacks a column while yellow looks elsewhere.
  [{ col: 3 }, { col: 2 }, { col: 3 }, { col: 4 }, { col: 3 }, { col: 2 }, { col: 3 }],
];

/** The pieces on the board after the first `count` moves. Ids survive gravity, so pieces can slide. */
export function previewPieces(script: readonly PreviewMove[], count: number): PreviewPiece[] {
  let pieces: PreviewPiece[] = [];
  script.slice(0, count).forEach((move, turn) => {
    if ("col" in move) {
      const height = pieces.filter((p) => p.col === move.col).length;
      pieces.push({ id: turn, color: turn % 2 === 0 ? "red" : "yellow", row: 5 - height, col: move.col });
      return;
    }
    const board = toBoard(pieces);
    const hit = blastTargets(board, move.blast[0], move.blast[1]);
    pieces = pieces.filter((p) => !hit.some(([r, c]) => r === p.row && c === p.col));
    const settled = new Map<number, number>();
    pieces = [...pieces]
      .sort((a, b) => b.row - a.row)
      .map((p) => {
        const below = settled.get(p.col) ?? 0;
        settled.set(p.col, below + 1);
        return { ...p, row: 5 - below };
      });
  });
  return pieces;
}

export function toBoard(pieces: PreviewPiece[]): Board {
  const board: Board = Array.from({ length: 6 }, () => Array(7).fill(null));
  for (const p of pieces) board[p.row][p.col] = p.color;
  return board;
}

/** Ids of every piece that is part of a line of four or more. */
export function winningIds(pieces: PreviewPiece[]): Set<number> {
  const at = new Map(pieces.map((p) => [`${p.row},${p.col}`, p]));
  const ids = new Set<number>();
  for (const start of pieces) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const line = [0, 1, 2, 3].map((i) => at.get(`${start.row + dr * i},${start.col + dc * i}`));
      if (line.every((p) => p?.color === start.color)) line.forEach((p) => ids.add(p!.id));
    }
  }
  return ids;
}
