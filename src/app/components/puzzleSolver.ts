/**
 * puzzleSolver.ts — exact "red forces a win in N moves" search. Pure.
 * Mirrors the rules in useConnect4: a Drop can only win for the mover; after a
 * Blast red's line is checked before yellow's; a full board is a draw.
 */
import { applyBlast } from "./blast";
import type { EngineAction, Position } from "./engineTypes";
import { COLS, ROWS, hasConnect4, type Board } from "./useConnect4";

export type Outcome = "red" | "yellow" | "draw" | null;

export function legalActions(position: Position): EngineAction[] {
  const { board, toMove } = position;
  const actions: EngineAction[] = [];
  for (let col = 0; col < COLS; col++) {
    if (board[0][col] === null) actions.push({ type: "drop", col });
  }
  if (toMove === "red" ? position.redBlastToken : position.yellowBlastToken) {
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (board[row][col] !== null) actions.push({ type: "blast", row, col });
      }
    }
  }
  return actions;
}

/** Apply a legal action. */
export function applyAction(position: Position, action: EngineAction): { position: Position; outcome: Outcome } {
  const { toMove } = position;
  let { redBlastToken, yellowBlastToken } = position;
  let board: Board;
  let outcome: Outcome = null;

  if (action.type === "drop") {
    board = position.board.map((row) => row.slice());
    let row = ROWS - 1;
    while (board[row][action.col] !== null) row--;
    board[row][action.col] = toMove;
    if (hasConnect4(board, toMove)) outcome = toMove;
  } else {
    board = applyBlast(position.board, action.row, action.col);
    if (toMove === "red") redBlastToken = false;
    else yellowBlastToken = false;
    if (hasConnect4(board, "red")) outcome = "red";
    else if (hasConnect4(board, "yellow")) outcome = "yellow";
  }
  if (!outcome && board[0].every((cell) => cell !== null)) outcome = "draw";

  return {
    position: { board, toMove: toMove === "red" ? "yellow" : "red", redBlastToken, yellowBlastToken },
    outcome,
  };
}

const LINES: number[][][] = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const endRow = r + dr * 3;
      const endCol = c + dc * 3;
      if (endRow >= ROWS || endCol < 0 || endCol >= COLS) continue;
      LINES.push([0, 1, 2, 3].map((i) => [r + dr * i, c + dc * i]));
    }
  }
}

/** The cells of one of `player`'s fours, for highlighting. */
export function winningCellsOf(board: Board, player: "red" | "yellow"): number[][] | null {
  return LINES.find((line) => line.every(([r, c]) => board[r][c] === player)) ?? null;
}

interface Search {
  memo: Map<string, boolean>;
  /** Last refuting yellow reply per depth, tried first. */
  killers: string[];
}

const newSearch = (): Search => ({ memo: new Map(), killers: [] });

const actionKey = (a: EngineAction) => (a.type === "drop" ? `d${a.col}` : `b${a.row}${a.col}`);

function positionKey(position: Position, n: number): string {
  let key = `${n}${position.redBlastToken ? 1 : 0}${position.yellowBlastToken ? 1 : 0}`;
  for (const row of position.board) {
    for (const cell of row) key += cell === null ? "." : cell === "red" ? "r" : "y";
  }
  return key;
}

/** Red to move: is there a move that forces a win within `n` red moves? */
function forces(position: Position, n: number, search: Search): boolean {
  const key = n > 1 ? positionKey(position, n) : null;
  if (key !== null) {
    const known = search.memo.get(key);
    if (known !== undefined) return known;
  }
  const result = legalActions(position).some((action) => moveForces(position, action, n, search));
  if (key !== null) search.memo.set(key, result);
  return result;
}

function moveForces(position: Position, action: EngineAction, n: number, search: Search): boolean {
  const next = applyAction(position, action);
  if (next.outcome) return next.outcome === "red";
  return n > 1 && allRepliesFail(next.position, n - 1, search);
}

function allRepliesFail(position: Position, n: number, search: Search): boolean {
  const replies = legalActions(position);
  const killer = replies.findIndex((a) => actionKey(a) === search.killers[n]);
  if (killer > 0) replies.unshift(...replies.splice(killer, 1));

  for (const reply of replies) {
    const next = applyAction(position, reply);
    const holds = next.outcome ? next.outcome === "red" : forces(next.position, n, search);
    if (!holds) {
      search.killers[n] = actionKey(reply);
      return false;
    }
  }
  return true;
}

/** Every red move that forces a win within `n` red moves. Red must be to move. */
export function winningMoves(position: Position, n: number): EngineAction[] {
  const search = newSearch();
  return legalActions(position).filter((action) => moveForces(position, action, n, search));
}

/** The fewest red moves (at most `max`) that force a win, or null. Red must be to move. */
export function movesToWin(position: Position, max: number): number | null {
  const search = newSearch();
  for (let n = 1; n <= max; n++) {
    if (forces(position, n, search)) return n;
  }
  return null;
}

export interface Defence {
  action: EngineAction;
  /** Red moves still needed after this reply; Infinity when red can no longer force it in time. */
  holds: number;
  position: Position;
  outcome: Outcome;
}

/**
 * Yellow to move, red has `redMovesLeft` moves: the most stubborn reply. Among
 * escapes it prefers winning, then drawing; drops are tried before blasts.
 */
export function bestDefence(position: Position, redMovesLeft: number): Defence | null {
  const search = newSearch();
  let best: Defence | null = null;
  let bestRank = -1;

  for (const action of legalActions(position)) {
    const next = applyAction(position, action);
    let holds: number;
    if (next.outcome === "red") holds = 0;
    else if (next.outcome) holds = Infinity;
    else {
      holds = Infinity;
      for (let n = 1; n <= redMovesLeft; n++) {
        if (forces(next.position, n, search)) {
          holds = n;
          break;
        }
      }
    }
    const rank = next.outcome === "yellow" ? 1002 : next.outcome === "draw" ? 1001 : Math.min(holds, 1000);
    if (rank > bestRank) {
      bestRank = rank;
      best = { action, holds, position: next.position, outcome: next.outcome };
    }
    if (rank === 1002) break;
  }
  return best;
}
