/** Progress: the reducer's rules, the localStorage store and the start-screen card. */
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Difficulty } from "./difficulty";
import type { MatchMove } from "./engineTypes";
import {
  PROGRESS_KEY,
  applyDaily,
  applyMatch,
  emptyProgress,
  getProgress,
  recordDailySolved,
  recordFinishedMatch,
  useProgress,
  type FinishedMatch,
  type Progress,
} from "./progress";
import { ProgressCard } from "./ProgressCard";
import { ResultBadges } from "./ResultBadges";
import type { Board } from "./useConnect4";

const emptyBoard = (): Board => Array.from({ length: 6 }, () => Array(7).fill(null));

function drop(col: number, player: "red" | "yellow" = "red", board = emptyBoard()): MatchMove {
  return {
    player,
    action: { type: "drop", col },
    before: { board, toMove: player, redBlastToken: true, yellowBlastToken: true },
  };
}

function blast(board = emptyBoard(), col = 0): MatchMove {
  return { ...drop(0, "red", board), action: { type: "blast", row: 5, col } };
}

const match = (over: Partial<FinishedMatch> = {}): FinishedMatch => ({
  mode: "bot",
  difficulty: "easy",
  result: "win",
  myColor: "red",
  moves: [0, 1, 2, 3].map((c) => drop(c)),
  assisted: false,
  ...over,
});

function play(matches: Partial<FinishedMatch>[], from: Progress = emptyProgress()) {
  const ids: string[] = [];
  let progress = from;
  for (const over of matches) {
    const update = applyMatch(progress, match(over), 1);
    progress = update.progress;
    ids.push(...update.unlocked.map((a) => a.id));
  }
  return { progress, ids };
}

const times = (n: number, over: Partial<FinishedMatch> = {}) => Array.from({ length: n }, () => over);

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("applyMatch", () => {
  it("counts a bot win and unlocks each level once", () => {
    const levels: Difficulty[] = ["easy", "medium", "hard", "master"];
    const { progress, ids } = play(levels.map((difficulty) => ({ difficulty })));
    expect(progress).toMatchObject({ games: 4, wins: 4, streak: 4, fastestWin: 4 });
    expect(progress.winsBy).toEqual({ easy: 1, medium: 1, hard: 1, master: 1 });
    for (const id of ["first-win", "beat-easy", "beat-medium", "beat-hard", "beat-master", "streak-3", "fast-win", "no-blast"]) {
      expect(ids.filter((x) => x === id)).toHaveLength(1);
    }
  });

  it("keeps the best streak when a loss or draw ends the current one", () => {
    const { progress, ids } = play([...times(7), { result: "loss" }, {}, { result: "draw" }]);
    expect(progress).toMatchObject({ streak: 0, bestStreak: 7, losses: 1, draws: 1 });
    expect(ids).toContain("streak-7");
  });

  it("does not let an assisted win earn, extend or set anything", () => {
    const { progress, ids } = play([{}, { assisted: true, difficulty: "master", moves: [blast()] }]);
    expect(progress).toMatchObject({ games: 2, wins: 1, streak: 1, fastestWin: 4, blastWins: 0 });
    expect(progress.winsBy.master).toBe(0);
    expect(ids).not.toContain("beat-master");
    expect(ids).not.toContain("blast-finish");
  });

  it("counts a two-players-one-device game as played only", () => {
    const { progress, ids } = play([{}, { mode: "local", result: "none" }]);
    expect(progress).toMatchObject({ games: 2, wins: 1, losses: 0, streak: 1 });
    expect(ids.filter((id) => id === "first-win")).toHaveLength(1);
  });

  it("earns nothing move-based from an empty log", () => {
    const { progress, ids } = play([{ moves: [] }]);
    expect(ids).toEqual(["first-win", "beat-easy"]);
    expect(progress.fastestWin).toBeNull();
  });

  it("spots a win finished by a Blast", () => {
    const { progress, ids } = play([{ moves: [drop(0), blast()] }]);
    expect(ids).toContain("blast-finish");
    expect(ids).not.toContain("no-blast");
    expect(progress).toMatchObject({ blasts: 1, blastWins: 1 });
  });

  it("does not award 'without the Blast' when Blasts were off", () => {
    const move = drop(0);
    move.before.redBlastToken = false;
    expect(play([{ moves: [move] }]).ids).not.toContain("no-blast");
  });

  it("spots a comeback: an immediate threat blasted away, then a win", () => {
    const board = emptyBoard();
    board[5][0] = board[5][1] = board[5][2] = "yellow";
    expect(play([{ moves: [blast(board, 1), drop(4)] }]).ids).toContain("comeback");
    expect(play([{ moves: [blast(emptyBoard(), 1), drop(4)] }]).ids).not.toContain("comeback");
  });

  it("counts games played and Blasts used", () => {
    const loss = { result: "loss", moves: [blast()] } as const;
    const ten = play(times(10, { ...loss, moves: [blast()] }));
    expect(ten.ids).toEqual(["blasts-10", "games-10"]);
    expect(play(times(40, { result: "loss" }), ten.progress).ids).toContain("games-50");
  });
});

describe("applyDaily", () => {
  it("unlocks the two daily badges", () => {
    const first = applyDaily(emptyProgress(), 1, 1);
    expect(first.unlocked.map((a) => a.id)).toEqual(["daily-first"]);
    const week = applyDaily(first.progress, 7, 2);
    expect(week.unlocked.map((a) => a.id)).toEqual(["daily-week"]);
    expect(week.progress.dailyBest).toBe(7);
  });
});

describe("store", () => {
  it.each([
    "not json",
    "null",
    "{}",
    JSON.stringify({ ...emptyProgress(), version: 2 }),
    JSON.stringify({ ...emptyProgress(), wins: "lots" }),
    JSON.stringify({ ...emptyProgress(), winsBy: null }),
  ])("starts fresh from %s", (raw) => {
    localStorage.setItem(PROGRESS_KEY, raw);
    expect(getProgress()).toEqual(emptyProgress());
    recordFinishedMatch(match());
    expect(getProgress().wins).toBe(1);
  });

  it("persists and updates the hook", () => {
    const { result } = renderHook(() => useProgress());
    act(() => {
      expect(recordFinishedMatch(match()).map((a) => a.id)).toContain("first-win");
    });
    expect(result.current.wins).toBe(1);
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)!).wins).toBe(1);
  });
});

describe("ProgressCard and ResultBadges", () => {
  it("greets a new player, then shows the record and every badge", () => {
    render(<ProgressCard />);
    expect(screen.getByText("Your record starts here")).toBeTruthy();
    act(() => {
      recordFinishedMatch(match());
      recordDailySolved(1);
    });
    expect(screen.queryByText("Your record starts here")).toBeNull();
    expect(screen.getByText("win streak")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stats and badges" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Beat the Master bot.")).toBeTruthy();
  });

  it("renders badges only when there are some", () => {
    const { container, rerender } = render(<ResultBadges unlocked={[]} />);
    expect(container.innerHTML).toBe("");
    rerender(<ResultBadges unlocked={applyDaily(emptyProgress(), 1, 1).unlocked} />);
    expect(screen.getByText("Puzzler")).toBeTruthy();
  });
});
