import { useState, useSyncExternalStore } from "react";
import { diffBoard, sameBoard, NO_CHANGE, type BoardChange, type LastMove, type PlayerColor } from "./boardDiff";
import type { Board } from "./useConnect4";

export function isWinningCell(row: number, col: number, winningCells: number[][] | null): boolean {
  if (!winningCells) return false;
  return winningCells.some(([r, c]) => r === row && c === col);
}

export interface PieceMotion {
  kind: "none" | "drop" | "settle" | "fade";
  /** How many cells above its place the piece starts. */
  rows: number;
  /** Seconds. */
  delay: number;
  duration: number;
}

export interface Slot {
  /** Changes whenever a different piece takes the cell, which restarts its animation. */
  id: number;
  player: PlayerColor;
  motion: PieceMotion;
}

export interface BoardAnimation {
  board: Board;
  /** Mirrors `board` cell for cell. */
  slots: (Slot | null)[][];
  change: BoardChange;
  /** Advances on every change of the Board's content. */
  seq: number;
  /** "row-col" of the piece the latest change dropped. */
  lastDrop: string | null;
  /** Seconds until the first impact, and until everything is at rest. */
  impact: number;
  settle: number;
  /** Blast moves already played: after an undo, `lastMove` names an old one again. */
  blasted: LastMove[];
}

/** Fraction of a fall's duration spent in the air; the rest is the bounce (see boardStyles). */
const AIR = 0.7;
const STILL: PieceMotion = { kind: "none", rows: 0, delay: 0, duration: 0 };
const FADE: PieceMotion = { kind: "fade", rows: 0, delay: 0, duration: 0.2 };

/** Constant acceleration: time grows with the square root of the distance. */
function fall({ kind, rows, delay }: { kind: "drop" | "settle"; rows: number; delay: number }): PieceMotion {
  return { kind, rows, delay, duration: (0.13 * Math.sqrt(rows) + 0.02) / AIR };
}

function initial(board: Board): BoardAnimation {
  return {
    board,
    slots: board.map((row) => row.map((player) => (player ? { id: 0, player, motion: STILL } : null))),
    change: NO_CHANGE,
    seq: 0,
    lastDrop: null,
    impact: 0,
    settle: 0,
    blasted: [],
  };
}

function step(state: BoardAnimation, board: Board, lastMove: LastMove | null | undefined): BoardAnimation {
  if (sameBoard(state.board, board)) return { ...state, board };

  const replayed = !!lastMove && state.blasted.includes(lastMove);
  const change = diffBoard({ prev: state.board, next: board, lastMove: replayed ? null : lastMove });
  const seq = state.seq + 1;
  const motions = new Map<string, PieceMotion>();
  for (const { row, col, from } of change.arrivals) {
    const motion =
      change.kind === "drop" ? fall({ kind: "drop", rows: row + 1.5, delay: 0 })
      : change.kind === "blast" && from !== null && change.center
        ? fall({ kind: "settle", rows: row - from, delay: 0.12 + 0.03 * Math.abs(col - change.center[1]) })
      : FADE;
    motions.set(`${row}-${col}`, motion);
  }

  const slots = board.map((cells, r) =>
    cells.map((player, c) => {
      if (!player) return null;
      const motion = motions.get(`${r}-${c}`);
      // An untouched piece keeps its element, so a fall in progress carries on.
      return motion ? { id: seq, player, motion } : state.slots[r][c];
    }),
  );

  const all = [...motions.values()].filter((m) => m.kind !== "fade");
  const impacts = all.map((m) => m.delay + m.duration * AIR);
  const dropped = change.kind === "drop" ? change.arrivals[0] : null;
  return {
    board,
    slots,
    change,
    seq,
    lastDrop: dropped ? `${dropped.row}-${dropped.col}` : null,
    impact: impacts.length ? Math.min(...impacts) : 0,
    settle: Math.max(0, ...all.map((m) => m.delay + m.duration)),
    blasted: change.kind === "blast" && lastMove ? [...state.blasted, lastMove] : state.blasted,
  };
}

/**
 * Where each piece came from, derived during render from the `board` prop so a
 * new piece is never painted at rest before it falls. There is no lagging copy of
 * the Board and no completion callback: the DOM cannot drift from `board`.
 */
export function useBoardAnimation(board: Board, lastMove?: LastMove | null): BoardAnimation {
  const [state, setState] = useState(() => initial(board));
  if (state.board === board) return state;
  const next = step(state, board, lastMove);
  setState(next);
  return next;
}

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(listener: () => void) {
  const media = window.matchMedia?.(QUERY);
  media?.addEventListener?.("change", listener);
  return () => media?.removeEventListener?.("change", listener);
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia?.(QUERY)?.matches ?? false,
    () => false,
  );
}
