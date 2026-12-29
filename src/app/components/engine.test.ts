import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyBlast } from "./blast";
import type { Difficulty } from "./difficulty";
import { analysePosition, chooseAction, playOnEngine } from "./engine";
import { requestAnalysis, requestBotAction } from "./engineClient";
import { WIN_SCORE, type EngineAction, type Position } from "./engineTypes";
import { hasConnect4, useConnect4, type Board } from "./useConnect4";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Six strings, top row first: R, Y or a dot. */
function position(
  rows: string[],
  opts: { toMove?: "red" | "yellow"; red?: boolean; yellow?: boolean } = {},
): Position {
  const padded = [...Array(6 - rows.length).fill("......."), ...rows];
  return {
    board: padded.map((row) =>
      [...row].map((ch) => (ch === "R" ? "red" : ch === "Y" ? "yellow" : null)),
    ),
    toMove: opts.toMove ?? "red",
    redBlastToken: opts.red ?? false,
    yellowBlastToken: opts.yellow ?? false,
  };
}

function seeded(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 2 ** 32;
  };
}

const full = (board: Board) => board[0].every((cell) => cell !== null);
const over = (board: Board) => full(board) || hasConnect4(board, "red") || hasConnect4(board, "yellow");

function legalActions(p: Position): EngineAction[] {
  if (over(p.board)) return [];
  const actions: EngineAction[] = [];
  for (let col = 0; col < 7; col++) if (p.board[0][col] === null) actions.push({ type: "drop", col });
  if (p.toMove === "red" ? p.redBlastToken : p.yellowBlastToken) {
    p.board.forEach((cells, row) =>
      cells.forEach((cell, col) => cell && actions.push({ type: "blast", row, col })),
    );
  }
  return actions;
}

/** The rules, restated over `applyBlast`: red is checked before yellow. */
function play(p: Position, action: EngineAction) {
  let board: Board;
  if (action.type === "blast") board = applyBlast(p.board, action.row, action.col);
  else {
    board = p.board.map((r) => [...r]);
    for (let r = 5; r >= 0; r--) {
      if (board[r][action.col] === null) {
        board[r][action.col] = p.toMove;
        break;
      }
    }
  }
  const winner = hasConnect4(board, "red")
    ? "red"
    : hasConnect4(board, "yellow")
      ? "yellow"
      : full(board) ? "draw" : null;
  const spent = action.type === "blast";
  const next: Position = {
    board,
    toMove: p.toMove === "red" ? "yellow" : "red",
    redBlastToken: p.redBlastToken && !(spent && p.toMove === "red"),
    yellowBlastToken: p.yellowBlastToken && !(spent && p.toMove === "yellow"),
  };
  return { next, winner };
}

/** A reachable, undecided position after about `plies` random moves. */
function randomPosition(random: () => number, plies: number): Position {
  let p = position([], { red: true, yellow: true });
  for (let i = 0; i < plies; i++) {
    const all = legalActions(p);
    const drops = all.filter((a) => a.type === "drop");
    const pool = random() < 0.06 ? all : drops;
    const { next, winner } = play(p, pool[Math.floor(random() * pool.length)]);
    if (!winner) p = next;
  }
  return p;
}

const winsNow = (p: Position, action: EngineAction) => play(p, action).winner === p.toMove;
/** Whether the player to move at `p` can win at once. */
const canWin = (p: Position) => legalActions(p).some((a) => winsNow(p, a));
/** Moves after which the opponent has no immediate win, and that do not hand them one. */
const safeActions = (p: Position) =>
  legalActions(p).filter((a) => {
    const { next, winner } = play(p, a);
    return winner ? winner === p.toMove || winner === "draw" : !canWin(next);
  });

const key = (a: EngineAction) => JSON.stringify(a);
const bot = (p: Position, difficulty: Difficulty, seed = 1) =>
  chooseAction({ position: p, difficulty, random: seeded(seed), limits: { timeMs: 200 } })!;

describe("engine rules", () => {
  it("moves exactly as applyBlast and useConnect4 do", () => {
    const { result } = renderHook(() => useConnect4({ timerDuration: 0 }));
    const random = seeded(7);
    let blasts = 0;
    for (let game = 0; game < 150; game++) {
      const p = randomPosition(random, Math.floor(random() * 40));
      const actions = legalActions(p);
      const blastActions = actions.filter((a) => a.type === "blast");
      const pool = blastActions.length && random() < 0.6 ? blastActions : actions;
      const action = pool[Math.floor(random() * pool.length)];
      if (action.type === "blast") blasts++;

      act(() =>
        result.current.restore({
          ...p, currentPlayer: p.toMove, winner: null, winningCells: null, timer: 0,
        }),
      );
      act(() => {
        if (action.type === "drop") result.current.dropPiece(action.col);
        else result.current.blastPiece(action.row, action.col);
      });

      const mine = playOnEngine(p, action)!;
      expect(mine.board).toEqual(result.current.board);
      expect(mine.winner).toEqual(result.current.winner);
      expect(play(p, action).winner).toEqual(result.current.winner);
      if (action.type === "blast") expect(mine.tokenSpent).toBe(true);
    }
    expect(blasts).toBeGreaterThan(30);
  });

  it("refuses illegal moves and finished games", () => {
    const p = position(["R......"]);
    expect(playOnEngine(p, { type: "blast", row: 5, col: 0 })).toBeNull(); // no token
    const done = position(["RRRR..."], { toMove: "yellow" });
    expect(analysePosition(done).actions).toEqual([]);
    expect(chooseAction({ position: done, difficulty: "master" })).toBeNull();
  });

  it("returns nothing for a full board, even with a token", () => {
    const rows = ["RRYYRRY", "YYRRYYR", "RRYYRRY", "YYRRYYR", "RRYYRRY", "YYRRYYR"];
    const p = position(rows, { red: true });
    expect(analysePosition(p).actions).toEqual([]);
    expect(chooseAction({ position: p, difficulty: "easy" })).toBeNull();
  });
});

describe("engine tactics", () => {
  const strong: Difficulty[] = ["medium", "hard", "master"];

  it("wins by a drop", () => {
    const p = position(["YYY....", "RRR...."]);
    for (const level of strong) expect(bot(p, level)).toEqual({ type: "drop", col: 3 });
    expect(analysePosition(p).actions[0].score).toBe(WIN_SCORE - 1);
  });

  it("wins by a blast", () => {
    // Removing the yellow under column 3 drops the red above it into the row.
    const p = position(["...R...", "RRRYYY."], { red: true });
    const best = bot(p, "master");
    expect(winsNow(p, best)).toBe(true);
    for (const level of strong) expect(winsNow(p, bot(p, level))).toBe(true);
    const wins = analysePosition(p).actions.filter((s) => s.score === WIN_SCORE - 1);
    expect(wins.map((s) => key(s.action)).sort()).toEqual(
      legalActions(p).filter((a) => winsNow(p, a)).map(key).sort(),
    );
  });

  it("blocks a drop win", () => {
    const p = position(["RR.....", "YYY...."]);
    for (const level of strong) expect(bot(p, level)).toEqual({ type: "drop", col: 3 });
  });

  it("blasts when nothing else stops the win", () => {
    // Yellow threatens both ends of the row.
    const p = position([".R.R...", ".YYY..R"], { red: true });
    const safe = safeActions(p).map(key);
    expect(safe.length).toBeGreaterThan(0);
    expect(safeActions(p).every((a) => a.type === "blast")).toBe(true);
    for (const level of strong) expect(safe).toContain(key(bot(p, level)));
    expect(safe).toContain(key(analysePosition(p).actions[0].action));
  });

  it("does not blast itself into a loss", () => {
    // Blasting the red under column 3 lets the yellow above it complete the row.
    const p = position(["...Y...", "YYYRRR."], { red: true });
    const losing = legalActions(p).filter((a) => play(p, a).winner === "yellow");
    expect(losing.length).toBeGreaterThan(0);
    const scored = analysePosition(p).actions;
    for (const action of losing) {
      expect(scored.find((s) => key(s.action) === key(action))!.score).toBe(-(WIN_SCORE - 1));
      for (const level of strong) expect(key(bot(p, level))).not.toBe(key(action));
    }
  });

  it("sees the opponent's winning blast coming", () => {
    const random = seeded(99);
    let checked = 0;
    for (let i = 0; i < 400 && checked < 8; i++) {
      const p = randomPosition(random, 14 + Math.floor(random() * 12));
      if (canWin(p)) continue;
      const safe = safeActions(p).map(key);
      if (!safe.length || safe.length === legalActions(p).length) continue;
      // Only where a threat is a Blast, not a drop.
      const byBlast = legalActions(p).some((a) => {
        const { next, winner } = play(p, a);
        return !winner && legalActions(next).some((b) => b.type === "blast" && winsNow(next, b));
      });
      if (!byBlast) continue;
      checked++;
      expect(safe).toContain(key(bot(p, "master")));
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("takes the faster win", () => {
    // Two open ends next turn: a win on the third ply.
    const slow = position(["..YY...", "..RR..."]);
    expect(analysePosition(slow).actions[0].score).toBe(WIN_SCORE - 3);
    // Column 6 wins now; column 1 would also win, two plies later.
    const both = position(["......R", "..YY..R", "..RR..R"]);
    const scored = analysePosition(both).actions;
    expect(scored.find((s) => s.action.type === "drop" && s.action.col === 1)!.score).toBe(WIN_SCORE - 3);
    for (const level of strong) expect(bot(both, level)).toEqual({ type: "drop", col: 6 });
  });

  it("delays a loss it cannot avoid", () => {
    const random = seeded(5);
    let checked = 0;
    for (let i = 0; i < 600 && checked < 3; i++) {
      const p = randomPosition(random, 16 + Math.floor(random() * 16));
      const scored = analysePosition(p, { maxDepth: 6 }).actions;
      const best = scored[0].score;
      if (best > -(WIN_SCORE - 100) || scored.every((s) => s.score === best)) continue;
      checked++;
      const action = bot(p, "master");
      expect(scored.find((s) => key(s.action) === key(action))!.score).toBe(best);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("never misses a win or a needed reply in random positions", () => {
    const random = seeded(3);
    for (let i = 0; i < 40; i++) {
      const p = randomPosition(random, 6 + Math.floor(random() * 30));
      for (const level of strong) {
        const action = bot(p, level, i + 1);
        expect(legalActions(p).map(key)).toContain(key(action));
        if (canWin(p)) expect(winsNow(p, action)).toBe(true);
        else if (safeActions(p).length) expect(safeActions(p).map(key)).toContain(key(action));
      }
    }
  });

  it("claims no forced win that a quiet Blast escapes", () => {
    const pos = position(
      [".....Y.", ".....Y.", "R....R.", "YR...R.", "RRYYRY.", "RYYRYRY"],
      { red: true, yellow: true },
    );
    const { actions } = analysePosition(pos, { timeMs: 5000, maxDepth: 5 });
    expect(actions[0].score).toBeLessThan(WIN_SCORE - 100);
  });

  it("scores every legal move", () => {
    const random = seeded(11);
    for (let i = 0; i < 10; i++) {
      const p = randomPosition(random, 5 + Math.floor(random() * 30));
      const scored = analysePosition(p, { maxDepth: 3 }).actions;
      expect(scored.map((s) => key(s.action)).sort()).toEqual(legalActions(p).map(key).sort());
      expect(scored.map((s) => s.score)).toEqual(scored.map((s) => s.score).sort((a, b) => b - a));
    }
  });
});

describe("engine levels", () => {
  function playGame(red: Difficulty, yellow: Difficulty, seed: number) {
    const random = seeded(seed);
    let p = position([], { red: true, yellow: true });
    for (;;) {
      const difficulty = p.toMove === "red" ? red : yellow;
      const action = chooseAction({ position: p, difficulty, random, limits: { maxDepth: 6, timeMs: 100 } })!;
      expect(legalActions(p).map(key)).toContain(key(action));
      if (difficulty === "easy") expect(action.type).toBe("drop");
      const { next, winner } = play(p, action);
      if (winner) return winner;
      p = next;
    }
  }

  it("master beats easy", { timeout: 120_000 }, () => {
    let won = 0;
    for (let i = 0; i < 6; i++) {
      const masterIsRed = i % 2 === 0;
      const winner = masterIsRed ? playGame("master", "easy", i + 5) : playGame("easy", "master", i + 5);
      if (winner === (masterIsRed ? "red" : "yellow")) won++;
    }
    expect(won).toBeGreaterThanOrEqual(5);
  });

  it("answers within its time budget", { timeout: 30_000 }, () => {
    const p = randomPosition(seeded(21), 14);
    for (const [run, limit] of [
      [() => chooseAction({ position: p, difficulty: "master" }), 1200],
      [() => analysePosition(p), 900],
    ] as const) {
      const started = performance.now();
      run();
      expect(performance.now() - started).toBeLessThan(limit);
    }
  });

  it("ends on the node cap when the clock stands still", () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const found = analysePosition(position([], { red: true, yellow: true }), { maxNodes: 5000 });
    expect(found.actions).toHaveLength(7);
    expect(found.nodes).toBeLessThan(6000);
  });
});

describe("engine client", () => {
  const p = position(["YYY....", "RRR...."]);
  const win = { type: "drop", col: 3 };

  async function fresh() {
    vi.resetModules();
    return import("./engineClient");
  }

  it("works without a Worker", async () => {
    expect(await requestBotAction({ position: p, difficulty: "master" })).toEqual(win);
    expect((await requestAnalysis(p))[0].action).toEqual(win);
  });

  it("matches replies to requests by id", async () => {
    const sent: { id: number }[] = [];
    let instance!: { onmessage: (e: unknown) => void };
    let created = 0;
    vi.stubGlobal("Worker", class {
      onmessage!: (e: unknown) => void;
      constructor() { created++; instance = this; }
      postMessage(data: { id: number }) { sent.push(data); }
      terminate() {}
    });
    const client = await fresh();
    const first = client.requestAnalysis(p);
    const second = client.requestAnalysis(p);
    instance.onmessage({ data: { id: sent[1].id, result: ["second"] } });
    instance.onmessage({ data: { id: sent[0].id, result: ["first"] } });
    expect(await first).toEqual(["first"]);
    expect(await second).toEqual(["second"]);
    expect(created).toBe(1);
  });

  it("falls back when the Worker errors, without hanging", async () => {
    let instance!: { onerror: () => void };
    vi.stubGlobal("Worker", class {
      onerror!: () => void;
      constructor() { instance = this; }
      postMessage() {}
      terminate() {}
    });
    const client = await fresh();
    const owed = client.requestBotAction({ position: p, difficulty: "hard" });
    instance.onerror();
    expect(await owed).toEqual(win);
    expect(await client.requestBotAction({ position: p, difficulty: "hard" })).toEqual(win);
  });

  it("falls back when the Worker cannot start", async () => {
    vi.stubGlobal("Worker", class {
      constructor() { throw new Error("blocked"); }
    });
    const client = await fresh();
    expect(await client.requestBotAction({ position: p, difficulty: "hard" })).toEqual(win);
  });
});
