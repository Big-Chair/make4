/**
 * reviewMatch.ts — judges the moves of a finished Match against the engine. (Not
 * "matchReview": that collides with MatchReview.tsx on case-insensitive disks.)
 *
 * Scores are turned into a win chance (0–100) for the player moving, and a move
 * is judged by how much of that chance it gave up. Forced wins and losses pin the
 * chance to 100 and 0, so a slower win costs nothing and a lost position cannot
 * be blundered.
 */
import { applyBlast } from "./blast";
import { requestAnalysis } from "./engineClient";
import { WIN_SCORE, type EngineAction, type MatchMove, type Position, type ScoredAction } from "./engineTypes";
import { COLS, ROWS, hasConnect4, type Board } from "./useConnect4";

type Color = "red" | "yellow";

/** Every tunable in one place: heuristic scores are not final. */
export const TUNING = {
  /** Heuristic score that is worth roughly a 73% win chance. */
  scoreScale: 200,
  /** Largest loss of win chance that still earns the label; above `mistake` is a blunder. */
  maxLoss: { best: 1, good: 7, inaccuracy: 15, mistake: 30 },
  /** Loss of win chance that leaves a move worth about 37% accuracy. */
  accuracyDecay: 30,
} as const;

export type MoveLabel =
  | "best" | "good" | "inaccuracy" | "mistake" | "blunder" | "missed-win"
  | "timeout" | "unrated";

export interface ReviewedMove {
  /** Index in the Match's move log. */
  index: number;
  move: MatchMove;
  label: MoveLabel;
  /** The engine's choice; null when the move was not analysed. */
  best: EngineAction | null;
  /** Win chance of the player moving, with best play and after this move. Null when not judged. */
  chanceBefore: number | null;
  chanceAfter: number | null;
}

export interface MatchReviewResult {
  /** The moves of the reviewed colours, in order. */
  moves: ReviewedMove[];
  /** Win chance of `players[0]` around each judged move. */
  chart: { index: number; chance: number }[];
  /** 0–100 per reviewed colour; null when none of its moves was judged. */
  accuracy: Partial<Record<Color, number | null>>;
  /** Move-log index of the move that gave away the most, if any was worse than good. */
  turningPoint: number | null;
}

const isForcedWin = (score: number) => score >= WIN_SCORE - 100;
const isForcedLoss = (score: number) => score <= -(WIN_SCORE - 100);

export function winChance(score: number): number {
  if (isForcedWin(score)) return 100;
  if (isForcedLoss(score)) return 0;
  return 100 / (1 + Math.exp(-score / TUNING.scoreScale));
}

export function sameAction(a: EngineAction, b: EngineAction): boolean {
  if (a.type === "drop") return b.type === "drop" && a.col === b.col;
  return b.type === "blast" && a.row === b.row && a.col === b.col;
}

function judge(best: ScoredAction, played: ScoredAction): MoveLabel {
  if (played.score >= best.score) return "best";
  if (isForcedWin(best.score)) return isForcedWin(played.score) ? "good" : "missed-win";
  const loss = winChance(best.score) - winChance(played.score);
  const { maxLoss } = TUNING;
  // A forced loss walked into is a blunder however small the heuristic gap was.
  if (isForcedLoss(played.score) && !isForcedLoss(best.score)) return "blunder";
  if (loss <= maxLoss.best) return isForcedLoss(best.score) ? "good" : "best";
  if (loss <= maxLoss.good) return "good";
  if (loss <= maxLoss.inaccuracy) return "inaccuracy";
  if (loss <= maxLoss.mistake) return "mistake";
  return "blunder";
}

const lossOf = (m: ReviewedMove) =>
  m.chanceBefore === null || m.chanceAfter === null ? null : Math.max(0, m.chanceBefore - m.chanceAfter);

export async function reviewMatch(opts: {
  moves: MatchMove[];
  /** The colours to judge; the first one is the chart's point of view. */
  players: Color[];
  analyse?: (position: Position) => Promise<ScoredAction[]>;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}): Promise<MatchReviewResult> {
  const { moves, players, analyse = requestAnalysis, signal, onProgress } = opts;
  const checkAborted = () => {
    if (signal?.aborted) throw new DOMException("Review cancelled", "AbortError");
  };

  const mine = moves.map((move, index) => ({ move, index })).filter(({ move }) => players.includes(move.player));
  const total = mine.filter(({ move }) => move.action.type !== "timeout").length;
  let done = 0;
  onProgress?.(done, total);

  const reviewed: ReviewedMove[] = [];
  for (const { move, index } of mine) {
    const skipped = { index, move, best: null, chanceBefore: null, chanceAfter: null };
    const { action } = move;
    if (action.type === "timeout") {
      reviewed.push({ ...skipped, label: "timeout" });
      continue;
    }
    checkAborted();
    const scored = await analyse(move.before);
    checkAborted();
    onProgress?.(++done, total);

    const best = scored.reduce<ScoredAction | null>((top, s) => (!top || s.score > top.score ? s : top), null);
    const played = scored.find((s) => sameAction(s.action, action));
    if (!best || !played) {
      reviewed.push({ ...skipped, label: "unrated" });
      continue;
    }
    const label = judge(best, played);
    reviewed.push({
      index,
      move,
      label,
      // A tie with the engine's first choice must not show up as something better.
      best: label === "best" ? played.action : best.action,
      chanceBefore: winChance(best.score),
      chanceAfter: winChance(played.score),
    });
  }

  const chart: MatchReviewResult["chart"] = [];
  for (const m of reviewed) {
    if (m.chanceBefore === null || m.chanceAfter === null) continue;
    const flip = m.move.player !== players[0];
    for (const chance of [m.chanceBefore, m.chanceAfter]) {
      chart.push({ index: m.index, chance: flip ? 100 - chance : chance });
    }
  }

  const accuracy: MatchReviewResult["accuracy"] = {};
  for (const color of players) {
    const losses = reviewed
      .filter((m) => m.move.player === color)
      .map(lossOf)
      .filter((l): l is number => l !== null);
    accuracy[color] = losses.length
      ? Math.round(losses.reduce((sum, l) => sum + 100 * Math.exp(-l / TUNING.accuracyDecay), 0) / losses.length)
      : null;
  }

  let turningPoint: number | null = null;
  let biggest = TUNING.maxLoss.good as number;
  for (const m of reviewed) {
    const loss = lossOf(m);
    if (loss !== null && loss > biggest) {
      biggest = loss;
      turningPoint = m.index;
    }
  }

  return { moves: reviewed, chart, accuracy, turningPoint };
}

// ─── What a move did, read from the Board ───

/** The row a Drop into `col` lands on, or -1 when the column is full. */
export function landingRow(board: Board, col: number): number {
  let row = ROWS - 1;
  while (row >= 0 && board[row][col] !== null) row--;
  return row;
}

function boardAfter(board: Board, action: EngineAction, color: Color): Board {
  if (action.type === "blast") return applyBlast(board, action.row, action.col);
  const row = landingRow(board, action.col);
  if (row < 0) return board;
  const next = board.map((r) => [...r]);
  next[row][action.col] = color;
  return next;
}

/** Who has four. A Blast can line up both colours; the rules then give it to red. */
function winnerOf(board: Board): Color | null {
  if (hasConnect4(board, "red")) return "red";
  return hasConnect4(board, "yellow") ? "yellow" : null;
}

function winningColumn(board: Board, color: Color): number | null {
  for (let col = 0; col < COLS; col++) {
    if (landingRow(board, col) < 0) continue;
    if (hasConnect4(boardAfter(board, { type: "drop", col }, color), color)) return col;
  }
  return null;
}

/** "column 3", or "a Blast at column 3, row 2" (rows count up from the bottom). */
export function actionName(action: EngineAction): string {
  return action.type === "drop"
    ? `column ${action.col + 1}`
    : `a Blast at column ${action.col + 1}, row ${ROWS - action.row}`;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One plain sentence about a reviewed move. */
export function describeMove(reviewed: ReviewedMove, names: Record<Color, string>): string {
  const { move, label, best, chanceBefore, chanceAfter } = reviewed;
  const { action, player, before } = move;
  if (action.type === "timeout") return `${names[player]} ran out of time.`;

  const them: Color = player === "red" ? "yellow" : "red";
  const after = boardAfter(before.board, action, player);
  const winner = winnerOf(after);
  if (winner === player) return "That move won the game.";
  if (winner === them) return `That Blast gave ${names[them]} four in a row.`;
  if (best && label !== "best" && winnerOf(boardAfter(before.board, best, player)) === player) {
    return `${capitalize(actionName(best))} wins on the spot.`;
  }
  if (label === "missed-win" && best) return `${capitalize(actionName(best))} would have forced a win.`;
  if (label === "unrated") return "No verdict for this move.";
  if (label === "best") return "That was the best move.";

  const threat = winningColumn(after, them);
  // Only this move's fault if the better move would not have allowed it too.
  if (threat !== null && (!best || winningColumn(boardAfter(before.board, best, player), them) === null)) {
    return `This let ${names[them]} win with column ${threat + 1}.`;
  }
  if (chanceBefore === 0) return "The game was already lost here.";
  if (!best) return "There was a stronger move.";
  if (chanceAfter === 0) return `This let ${names[them]} force a win. ${capitalize(actionName(best))} held on.`;
  return label === "good"
    ? `A fine move. ${capitalize(actionName(best))} was a touch better.`
    : `${capitalize(actionName(best))} was stronger.`;
}
