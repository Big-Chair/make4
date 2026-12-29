/**
 * engine.ts — the bot's search. Pure: no React, no DOM, no timers.
 *
 * Negamax with alpha-beta, iterative deepening and a transposition table over a
 * flat board that keeps its four-in-a-row windows up to date move by move.
 * Blasts are moves inside the search for both sides. Moves follow
 * `useConnect4` + `applyBlast`; engine.test.ts holds the two to each other.
 */
import type { Difficulty } from "./difficulty";
import { WIN_SCORE, type EngineAction, type Position, type ScoredAction } from "./engineTypes";

export interface SearchLimits {
  timeMs?: number;
  maxDepth?: number;
  /** Ends a search even where the clock stands still (fake timers). */
  maxNodes?: number;
}

const ROWS = 6;
const COLS = 7;
const CELLS = ROWS * COLS;
const INF = 2 * WIN_SCORE;
/** Scores past this are forced results. */
const FORCED = WIN_SCORE - 100;
/** What keeping a Blast Token is worth, so it is not spent on small gains. */
const TOKEN_VALUE = 180;
const WINDOW_VALUE = [0, 1, 8, 50, 0];
const CENTRE_VALUE = [0, 1, 3, 6, 3, 1, 0];
const COLUMN_ORDER = [3, 2, 4, 1, 5, 0, 6];
/** Depths that always finish, whatever the limits: my move and the reply. */
const MANDATORY_DEPTH = 2;

/* ── Geometry ── cell = col * 6 + height, height 0 at the bottom ────── */

const WINDOWS: number[][] = [];
for (let c = 0; c < COLS; c++) {
  for (let h = 0; h < ROWS; h++) {
    for (const [dc, dh] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const endC = c + 3 * dc;
      const endH = h + 3 * dh;
      if (endC >= COLS || endH < 0 || endH >= ROWS) continue;
      WINDOWS.push([0, 1, 2, 3].map((i) => (c + i * dc) * ROWS + h + i * dh));
    }
  }
}
const CELL_WINDOWS = Array.from({ length: CELLS }, (_, cell) =>
  WINDOWS.flatMap((cells, w) => (cells.includes(cell) ? [w] : [])),
);
/** The cell itself and its orthogonal neighbours: what a Blast removes. */
const BLAST_AREA = Array.from({ length: CELLS }, (_, cell) => {
  const h = cell % ROWS;
  const area = [cell];
  if (h > 0) area.push(cell - 1);
  if (h < ROWS - 1) area.push(cell + 1);
  if (cell >= ROWS) area.push(cell - ROWS);
  if (cell < CELLS - ROWS) area.push(cell + ROWS);
  return area;
});

/* ── Zobrist keys (fixed seed, so searches repeat) ──────────────────── */

let seed = 0x9e3779b9;
const nextKey = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed | 0;
};
const keys = (n: number) => Int32Array.from({ length: n }, nextKey);
const CELL_LO = keys(CELLS * 2);
const CELL_HI = keys(CELLS * 2);
/** Indexed by side to move + tokens. */
const STATE_LO = keys(8);
const STATE_HI = keys(8);
/** How far from the root: inner nodes prune Blasts by it. */
const TIER_LO = keys(5);
const TIER_HI = keys(5);

/* ── Board ──────────────────────────────────────────────────────────── */

/** Moves are ints: 0-6 drop in that column, 7 + cell blast that cell. */
const BLAST = COLS;

/** Sides: 0 red, 1 yellow. Cells hold side + 1. */
class Game {
  cells = new Uint8Array(CELLS);
  heights = new Uint8Array(COLS);
  counts = [new Uint8Array(WINDOWS.length), new Uint8Array(WINDOWS.length)];
  /** Per empty cell: windows that a piece of that side would complete. */
  threats = [new Uint8Array(CELLS), new Uint8Array(CELLS)];
  fours = [0, 0];
  /** Window and centre value, red's point of view. */
  score = 0;
  filled = 0;
  side = 0;
  tokens = [false, false];
  lo = 0;
  hi = 0;
  private log: number[] = [];
  private marks: number[] = [];

  constructor(position: Position) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const value = position.board[r][c];
        if (value) this.set(c * ROWS + ROWS - 1 - r, value === "red" ? 1 : 2);
      }
    }
    this.side = position.toMove === "red" ? 0 : 1;
    this.tokens = [position.redBlastToken, position.yellowBlastToken];
  }

  private tally(w: number, sign: 1 | -1) {
    const red = this.counts[0][w];
    const yellow = this.counts[1][w];
    if (red && yellow) return;
    const side = red ? 0 : 1;
    const n = red || yellow;
    if (!n) return;
    this.score += sign * (side ? -WINDOW_VALUE[n] : WINDOW_VALUE[n]);
    if (n === 4) this.fours[side] += sign;
    else if (n === 3) {
      for (const cell of WINDOWS[w]) {
        if (!this.cells[cell]) this.threats[side][cell] += sign;
      }
    }
  }

  private set(cell: number, value: number) {
    const old = this.cells[cell];
    if (old === value) return;
    const windows = CELL_WINDOWS[cell];
    for (let i = 0; i < windows.length; i++) this.tally(windows[i], -1);
    this.cells[cell] = value;
    const col = (cell / ROWS) | 0;
    for (let i = 0; i < windows.length; i++) {
      if (old) this.counts[old - 1][windows[i]]--;
      if (value) this.counts[value - 1][windows[i]]++;
      this.tally(windows[i], 1);
    }
    if (old) {
      this.score -= old === 1 ? CENTRE_VALUE[col] : -CENTRE_VALUE[col];
      this.lo ^= CELL_LO[cell * 2 + old - 1];
      this.hi ^= CELL_HI[cell * 2 + old - 1];
      this.heights[col]--;
      this.filled--;
    }
    if (value) {
      this.score += value === 1 ? CENTRE_VALUE[col] : -CENTRE_VALUE[col];
      this.lo ^= CELL_LO[cell * 2 + value - 1];
      this.hi ^= CELL_HI[cell * 2 + value - 1];
      this.heights[col]++;
      this.filled++;
    }
  }

  private change(cell: number, value: number) {
    this.log.push(cell * 4 + this.cells[cell]);
    this.set(cell, value);
  }

  /** `move` must be legal. */
  make(move: number) {
    this.marks.push(this.log.length, (this.tokens[0] ? 1 : 0) + (this.tokens[1] ? 2 : 0));
    if (move < BLAST) {
      this.change(move * ROWS + this.heights[move], this.side + 1);
    } else {
      const target = move - BLAST;
      for (const cell of BLAST_AREA[target]) if (this.cells[cell]) this.change(cell, 0);
      // Gravity, in the three columns a blast can reach.
      const col = (target / ROWS) | 0;
      for (let c = Math.max(0, col - 1); c <= Math.min(COLS - 1, col + 1); c++) {
        let write = c * ROWS;
        for (let cell = c * ROWS; cell < (c + 1) * ROWS; cell++) {
          const value = this.cells[cell];
          if (!value) continue;
          if (cell !== write) {
            this.change(write, value);
            this.change(cell, 0);
          }
          write++;
        }
      }
      this.tokens[this.side] = false;
    }
    this.side ^= 1;
  }

  unmake() {
    const tokens = this.marks.pop()!;
    const mark = this.marks.pop()!;
    while (this.log.length > mark) {
      const entry = this.log.pop()!;
      this.set(entry >> 2, entry & 3);
    }
    this.tokens[0] = (tokens & 1) !== 0;
    this.tokens[1] = (tokens & 2) !== 0;
    this.side ^= 1;
  }

  /** The winning side, red checked first as the rules do; 2 for a draw; -1 while open. */
  winner() {
    if (this.fours[0]) return 0;
    if (this.fours[1]) return 1;
    return this.filled === CELLS ? 2 : -1;
  }

  /** A column where `side` wins by dropping now, or -1. */
  winningDrop(side: number) {
    const threats = this.threats[side];
    for (let c = 0; c < COLS; c++) {
      const h = this.heights[c];
      if (h < ROWS && threats[c * ROWS + h]) return c;
    }
    return -1;
  }

  winningDrops(side: number) {
    const threats = this.threats[side];
    let n = 0;
    for (let c = 0; c < COLS; c++) {
      const h = this.heights[c];
      if (h < ROWS && threats[c * ROWS + h]) n++;
    }
    return n;
  }

  /** Static value for the side to move. */
  evaluate() {
    let score = this.score + TOKEN_VALUE * ((this.tokens[0] ? 1 : 0) - (this.tokens[1] ? 1 : 0));
    const [red, yellow] = this.threats;
    for (let c = 0; c < COLS; c++) {
      // Threats not yet playable: red profits from odd rows, yellow from even ones.
      for (let h = this.heights[c] + 1; h < ROWS; h++) {
        const cell = c * ROWS + h;
        if (red[cell]) score += h % 2 === 0 ? 45 : 20;
        if (yellow[cell]) score -= h % 2 === 1 ? 45 : 20;
      }
    }
    return this.side ? -score : score;
  }
}

/* ── Search ─────────────────────────────────────────────────────────── */

const TT_SIZE = 1 << 18;
const ttKey = new Int32Array(TT_SIZE);
const ttValue = new Int32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);
const ttMove = new Int8Array(TT_SIZE);
const EXACT = 1;
const LOWER = 2;
const UPPER = 3;

const ABORT = Symbol("abort");
const now = () => performance.now();

class Search {
  private nodes = 0;
  private deadline: number;
  private maxNodes: number;
  private abortable = false;
  private killers = new Int8Array(CELLS * 2 + 8).fill(-1);
  private game: Game;

  constructor(game: Game, limits: SearchLimits) {
    this.game = game;
    this.deadline = now() + (limits.timeMs ?? Infinity);
    this.maxNodes = limits.maxNodes ?? Infinity;
    ttFlag.fill(0);
  }

  private tick() {
    this.nodes++;
    if (!this.abortable) return;
    if (this.nodes > this.maxNodes || ((this.nodes & 511) === 0 && now() > this.deadline)) throw ABORT;
  }

  /** The value of `move` for the side to move, searched `depth` plies deep. */
  private child(move: number, depth: number, alpha: number, beta: number, ply: number): number {
    const game = this.game;
    const me = game.side;
    this.tick();
    game.make(move);
    const winner = game.winner();
    const value =
      winner === -1 ? -this.negamax(depth - 1, -beta, -alpha, ply + 1)
      : winner === 2 ? 0
      : winner === me ? WIN_SCORE - (ply + 1)
      : -(WIN_SCORE - (ply + 1));
    game.unmake();
    return value;
  }

  private hasWinningBlast() {
    const game = this.game;
    const me = game.side;
    for (let cell = 0; cell < CELLS; cell++) {
      if (!game.cells[cell]) continue;
      this.tick();
      game.make(BLAST + cell);
      const winner = game.winner();
      game.unmake();
      if (winner === me) return true;
    }
    return false;
  }

  /** Blasts that leave the opponent neither a four nor a winning drop. */
  private safeBlasts(limit: number) {
    const game = this.game;
    const me = game.side;
    const them = me ^ 1;
    const found: { move: number; value: number }[] = [];
    for (let cell = 0; cell < CELLS; cell++) {
      if (!game.cells[cell]) continue;
      // Unforced Blasts are only worth searching when they take an opposing piece.
      if (limit < CELLS && !BLAST_AREA[cell].some((t) => game.cells[t] === them + 1)) continue;
      this.tick();
      game.make(BLAST + cell);
      if (!game.fours[them] && game.winningDrop(them) < 0) {
        found.push({ move: BLAST + cell, value: -game.evaluate() });
      }
      game.unmake();
    }
    found.sort((a, b) => b.value - a.value);
    return found.slice(0, limit).map((f) => f.move);
  }

  private negamax(depth: number, alpha: number, beta: number, ply: number): number {
    const game = this.game;
    const me = game.side;
    const them = me ^ 1;
    if (game.winningDrop(me) >= 0) return WIN_SCORE - (ply + 1);
    const threats = game.winningDrops(them);
    const token = game.tokens[me];

    // Hash before anything costly: the winning-Blast scan is covered by the entry.
    const anyToken = game.tokens[0] || game.tokens[1];
    const state = me + (game.tokens[0] ? 2 : 0) + (game.tokens[1] ? 4 : 0);
    const tier = anyToken ? Math.min(ply, 4) : 0;
    const lo = game.lo ^ STATE_LO[state] ^ TIER_LO[tier];
    const hi = game.hi ^ STATE_HI[state] ^ TIER_HI[tier];
    const slot = lo & (TT_SIZE - 1);
    const want = depth > 0 ? depth : 0;
    let first = -1;
    if (ttFlag[slot] && ttKey[slot] === hi) {
      first = ttMove[slot];
      if (ttDepth[slot] >= want) {
        let value = ttValue[slot];
        if (value > FORCED) value -= ply;
        else if (value < -FORCED) value += ply;
        const flag = ttFlag[slot];
        if (flag === EXACT) return value;
        if (flag === LOWER && value >= beta) return value;
        if (flag === UPPER && value <= alpha) return value;
      }
    }

    // Always near the root and under threat; further out only while depth remains.
    if (token && (ply <= 1 || threats > 0 || (ply <= 3 && depth >= 2)) && this.hasWinningBlast()) {
      return WIN_SCORE - (ply + 1);
    }

    let moves: number[];
    if (threats > 0) {
      // Forced: block, or blast the threat away. Anything else loses next ply.
      moves = threats === 1 ? [game.winningDrop(them)] : [];
      if (token) moves = moves.concat(this.safeBlasts(CELLS));
      if (moves.length === 0) return -(WIN_SCORE - (ply + 2));
    } else {
      if (depth <= 0) return game.evaluate();
      moves = [];
      for (const col of COLUMN_ORDER) if (game.heights[col] < ROWS) moves.push(col);
      if (token && ply <= 2 && depth >= 2) moves = moves.concat(this.safeBlasts(ply === 1 ? 5 : 3));
    }

    // Try the table's move, then the last one that caused a cut at this ply.
    for (const hint of [this.killers[ply], first]) {
      const at = hint < 0 ? -1 : moves.indexOf(hint);
      if (at > 0) {
        moves.splice(at, 1);
        moves.unshift(hint);
      }
    }

    // A forced reply costs no depth.
    const next = moves.length === 1 && threats > 0 && depth > 0 ? depth + 1 : depth;
    let best = -INF;
    let bestMove = moves[0];
    let low = alpha;
    const tryAll = (candidates: number[]) => {
      for (const move of candidates) {
        const value = this.child(move, next, low, beta, ply);
        if (value > best) {
          best = value;
          bestMove = move;
          if (value > low) low = value;
          if (low >= beta) {
            this.killers[ply] = move;
            return;
          }
        }
      }
    };
    tryAll(moves);
    // Quiet Blasts were trimmed or skipped above. A forced loss is only a fact once
    // none of them escapes it, and the review states it as one.
    if (best < -FORCED && token && threats === 0) {
      if (this.hasWinningBlast()) return WIN_SCORE - (ply + 1);
      tryAll(this.safeBlasts(CELLS).filter((move) => !moves.includes(move)));
    }

    ttKey[slot] = hi;
    ttDepth[slot] = want;
    ttMove[slot] = bestMove;
    ttValue[slot] = best > FORCED ? best + ply : best < -FORCED ? best - ply : best;
    ttFlag[slot] = best <= alpha ? UPPER : best >= beta ? LOWER : EXACT;
    return best;
  }

  /**
   * Score `moves`, deepening until a limit is hit. With `exact` every move gets a
   * comparable score; without it only the first of the result is meant to be read
   * and the rest are upper bounds, which buys depth.
   */
  run(moves: number[], opts: { exact: boolean; maxDepth: number }) {
    const started = now();
    const budget = this.deadline - started;
    let order = moves.slice();
    let result: { move: number; value: number }[] = [];
    let depthReached = 0;
    for (let depth = 1; depth <= opts.maxDepth; depth++) {
      this.abortable = depth > MANDATORY_DEPTH;
      const scored: { move: number; value: number }[] = [];
      let best = -INF;
      try {
        for (const move of order) {
          const value = this.child(move, depth, opts.exact ? -INF : best, INF, 0);
          scored.push({ move, value });
          best = Math.max(best, value);
        }
      } catch (error) {
        if (error !== ABORT) throw error;
        // The game is left mid-line; this Search is not used again.
        break;
      }
      scored.sort((a, b) => b.value - a.value);
      result = scored;
      depthReached = depth;
      order = scored.map((s) => s.move);
      if (scored.every((s) => Math.abs(s.value) > FORCED)) break;
      if (!opts.exact && best > FORCED) break;
      if (depth >= MANDATORY_DEPTH && (this.nodes > this.maxNodes || now() - started > budget * 0.5)) break;
    }
    return { scored: result, depth: depthReached, nodes: this.nodes };
  }
}

/* ── The public face ────────────────────────────────────────────────── */

const toAction = (move: number): EngineAction => {
  if (move < BLAST) return { type: "drop", col: move };
  const cell = move - BLAST;
  return { type: "blast", row: ROWS - 1 - (cell % ROWS), col: (cell / ROWS) | 0 };
};

const toMoveCode = (action: EngineAction) =>
  action.type === "drop" ? action.col : BLAST + action.col * ROWS + (ROWS - 1 - action.row);

function dropMoves(game: Game) {
  return COLUMN_ORDER.filter((c) => game.heights[c] < ROWS);
}

/** Every Blast, with those that leave an identical board folded together. */
function blastMoves(game: Game) {
  const unique: number[] = [];
  const twins = new Map<number, number[]>();
  const seen = new Map<string, number>();
  if (!game.tokens[game.side]) return { unique, twins };
  for (let cell = 0; cell < CELLS; cell++) {
    if (!game.cells[cell]) continue;
    const move = BLAST + cell;
    game.make(move);
    const key = `${game.lo},${game.hi}`;
    game.unmake();
    const original = seen.get(key);
    if (original === undefined) {
      seen.set(key, move);
      unique.push(move);
    } else {
      twins.set(original, [...(twins.get(original) ?? []), move]);
    }
  }
  return { unique, twins };
}

/** Every legal move scored for the mover, best first, and how deep the search got. */
export function analysePosition(position: Position, limits: SearchLimits = {}) {
  const game = new Game(position);
  if (game.winner() !== -1) return { actions: [] as ScoredAction[], depth: 0, nodes: 0 };
  const { unique, twins } = blastMoves(game);
  const search = new Search(game, { timeMs: 420, ...limits });
  const { scored, depth, nodes } = search.run([...dropMoves(game), ...unique], {
    exact: true,
    maxDepth: limits.maxDepth ?? CELLS,
  });
  const actions = scored.flatMap(({ move, value }) =>
    [move, ...(twins.get(move) ?? [])].map((m) => ({ action: toAction(m), score: value })),
  );
  return { actions, depth, nodes };
}

interface Level {
  timeMs: number;
  maxDepth: number;
}

const LEVELS: Record<Difficulty, Level> = {
  easy: { timeMs: 100, maxDepth: 2 },
  medium: { timeMs: 300, maxDepth: 4 },
  hard: { timeMs: 450, maxDepth: 7 },
  master: { timeMs: 700, maxDepth: CELLS },
};

/** A level's limits, never looser than the caller's. */
function limitsFor(level: Level, limits: SearchLimits): SearchLimits & Level {
  return {
    timeMs: Math.min(level.timeMs, limits.timeMs ?? Infinity),
    maxDepth: Math.min(level.maxDepth, limits.maxDepth ?? Infinity),
    maxNodes: limits.maxNodes,
  };
}

/** The bot's move at `difficulty`, or null when no move is legal. */
export function chooseAction(opts: {
  position: Position;
  difficulty: Difficulty;
  random?: () => number;
  limits?: SearchLimits;
}): EngineAction | null {
  const { position, difficulty, random = Math.random } = opts;
  const game = new Game(position);
  if (game.winner() !== -1) return null;
  const pick = <T,>(items: T[]) => items[Math.min(items.length - 1, Math.floor(random() * items.length))];
  const drops = dropMoves(game);
  const limits = limitsFor(LEVELS[difficulty], opts.limits ?? {});

  if (difficulty === "easy") {
    const win = game.winningDrop(game.side);
    if (win >= 0 && random() < 0.85) return toAction(win);
    const block = game.winningDrop(game.side ^ 1);
    if (block >= 0 && random() < 0.5) return toAction(block);
    if (random() < 0.3) {
      const { scored } = new Search(game, limits).run(drops, { exact: true, maxDepth: limits.maxDepth });
      return toAction(scored[0].move);
    }
    // Loosely central, otherwise aimless.
    return toAction(pick(drops.flatMap((c) => Array<number>(4 - Math.abs(c - 3)).fill(c))));
  }

  const moves = [...drops, ...blastMoves(game).unique];
  const search = new Search(game, limits);
  const exact = difficulty !== "master";
  const { scored } = search.run(moves, { exact, maxDepth: limits.maxDepth });
  const best = scored[0];
  if (difficulty === "master" || Math.abs(best.value) > FORCED) return toAction(best.move);

  if (difficulty === "medium" && random() < 0.18) {
    // A human slip: a plausible drop, never one that loses on the spot.
    const slips = scored.slice(1).filter((s) => s.move < BLAST && s.value > -FORCED).slice(0, 3);
    if (slips.length) return toAction(pick(slips).move);
  }
  if (difficulty === "hard" && random() < 0.08) {
    const second = scored[1];
    if (second && second.move < BLAST && best.value - second.value < 120) return toAction(second.move);
  }
  const margin = difficulty === "medium" ? 6 : 3;
  return toAction(pick(scored.filter((s) => best.value - s.value <= margin)).move);
}

/** `action` played by the engine's own rules; null when illegal. Tests hold it to the real rules. */
export function playOnEngine(position: Position, action: EngineAction) {
  const game = new Game(position);
  const move = toMoveCode(action);
  const legal =
    game.winner() === -1 &&
    (action.type === "drop"
      ? game.heights[action.col] < ROWS
      : game.tokens[game.side] && game.cells[move - BLAST] !== 0);
  if (!legal) return null;
  const me = game.side;
  game.make(move);
  const names = ["red", "yellow", null] as const;
  const winner = game.winner();
  return {
    board: Array.from({ length: ROWS }, (_, r) =>
      Array.from({ length: COLS }, (_, c) => names[(game.cells[c * ROWS + ROWS - 1 - r] + 2) % 3]),
    ),
    winner: winner === 2 ? ("draw" as const) : winner === -1 ? null : names[winner],
    tokenSpent: action.type === "blast" && !game.tokens[me],
  };
}
