/** Daily Blast: every banked puzzle holds up, and the daily record keeps count. */
import { afterEach, describe, expect, it } from "vitest";
import { hasConnect4 } from "./useConnect4";
import { PUZZLE_BANK } from "./puzzleBank";
import { applyAction, legalActions, movesToWin, winningMoves } from "./puzzleSolver";
import {
  DAILY_STORAGE_KEY,
  currentStreak,
  dateKey,
  failedTries,
  formatCountdown,
  loadDaily,
  msUntilNextPuzzle,
  parseEntry,
  puzzleForDate,
  recordFail,
  recordSolve,
  saveDaily,
  shareText,
  type DailyState,
} from "./puzzle";

afterEach(() => localStorage.clear());

/** A local time in 2027: "3/14" is noon on 14 March. */
const day = (monthDay: string, hour = 12) => {
  const [month, date] = monthDay.split("/").map(Number);
  return new Date(2027, month - 1, date, hour);
};
const empty = (): DailyState => loadDaily();

describe("solver rules", () => {
  it("judges a Blast by the four it leaves, whoever played it", () => {
    const blast = { type: "blast", row: 5, col: 3 } as const;
    const redFalls = parseEntry(["......./......./......./...R.../..RY.../RRYY...", 1, "ry", ""]);
    expect(applyAction({ ...redFalls, toMove: "yellow" }, blast).outcome).toBe("red");
    const yellowFalls = parseEntry(["......./......./......./...Y.../..YR.../YYRR...", 1, "ry", ""]);
    const own = applyAction(yellowFalls, blast);
    expect(own.outcome).toBe("yellow");
    expect(own.position.redBlastToken).toBe(false);
  });

  it("offers Blasts only to a player holding a token", () => {
    const position = parseEntry(PUZZLE_BANK[0]);
    expect(legalActions({ ...position, redBlastToken: false }).every((a) => a.type === "drop")).toBe(true);
    expect(legalActions(position).some((a) => a.type === "blast")).toBe(true);
  });
});

describe("puzzle bank", () => {
  it("holds at least 60 distinct puzzles in whole weeks, easiest first", () => {
    expect(PUZZLE_BANK.length).toBeGreaterThanOrEqual(60);
    expect(PUZZLE_BANK.length % 7).toBe(0);
    expect(new Set(PUZZLE_BANK.map(([rows]) => rows)).size).toBe(PUZZLE_BANK.length);
    const lengths = PUZZLE_BANK.map(([, n]) => n);
    expect(lengths).toEqual([...lengths].sort());
    expect(lengths.filter((n) => n === 1).length).toBeLessThan(PUZZLE_BANK.length / 5);
  });

  it("has only legal positions", () => {
    for (const entry of PUZZLE_BANK) {
      expect(entry[0], entry[0]).toMatch(/^[.RY]{7}(\/[.RY]{7}){5}$/);
      const { board, redBlastToken, yellowBlastToken } = parseEntry(entry);
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 7; c++) expect(board[r][c] !== null && board[r + 1][c] === null, entry[0]).toBe(false);
      }
      expect(hasConnect4(board, "red") || hasConnect4(board, "yellow"), entry[0]).toBe(false);
      expect(board[0].some((cell) => cell === null), entry[0]).toBe(true);
      const cells = board.flat();
      const difference = cells.filter((c) => c === "red").length - cells.filter((c) => c === "yellow").length;
      // Red moves first, so with no Blast spent the counts match.
      expect(Math.abs(difference), entry[0]).toBeLessThanOrEqual(redBlastToken && yellowBlastToken ? 0 : 3);
    }
  });

  it("has one winning first move each, none faster than stated, and mostly needs a Blast", () => {
    let needBlast = 0;
    for (const entry of PUZZLE_BANK) {
      const [rows, n] = entry;
      const position = parseEntry(entry);
      expect(movesToWin(position, n), rows).toBe(n);
      const winning = winningMoves(position, n);
      expect(winning.length, rows).toBe(1);
      // The hint has to describe that move.
      const [move] = winning;
      const hint = entry[3];
      const side = move.col < 3 ? "on the left" : move.col > 3 ? "on the right" : "in the middle";
      expect(hint, rows).toContain(side);
      expect(/^(Open with your Blast|One Blast)/.test(hint), rows).toBe(move.type === "blast");
      if (position.redBlastToken && movesToWin({ ...position, redBlastToken: false }, n) === null) needBlast++;
    }
    expect(needBlast).toBeGreaterThanOrEqual(PUZZLE_BANK.length / 2);
  }, 60_000);
});

describe("puzzle for a date", () => {
  const onDay = (offset: number) => puzzleForDate(new Date(2026, 11, 28 + offset, 12));
  const boardOf = (offset: number) => JSON.stringify(onDay(offset).position.board);

  it("is the same all day and numbered by calendar day", () => {
    expect(puzzleForDate(day("3/14", 0))).toEqual(puzzleForDate(day("3/14", 23)));
    expect(onDay(0).number).toBe(1);
    expect(onDay(11).number).toBe(12);
    // A spring-forward or fall-back weekend still advances by exactly one.
    for (const [before, after] of [["3/14", "3/15"], ["3/28", "3/29"], ["10/31", "11/1"], ["11/7", "11/8"]]) {
      expect(puzzleForDate(day(after, 0)).number - puzzleForDate(day(before, 23)).number).toBe(1);
    }
  });

  it("uses the whole bank before repeating, run after run", () => {
    const size = PUZZLE_BANK.length;
    for (const start of [0, size]) {
      expect(new Set(Array.from({ length: size }, (_, i) => boardOf(start + i))).size).toBe(size);
    }
  });

  it("starts the week easy and ends it hard", () => {
    for (let week = 0; week < 10; week++) {
      expect(onDay(week * 7).movesToWin).toBeLessThanOrEqual(2);
      expect(onDay(week * 7 + 6).movesToWin).toBe(3);
    }
  });
});

describe("daily record", () => {
  it("builds a streak over consecutive days, across a month end", () => {
    let state = recordSolve(empty(), day("1/30"));
    state = recordSolve(state, day("1/31"));
    state = recordSolve(state, day("2/1", 0));
    expect(currentStreak(state, day("2/1", 23))).toBe(3);
    // Still alive the next morning, gone the day after.
    expect(currentStreak(state, day("2/2"))).toBe(3);
    expect(currentStreak(state, day("2/3"))).toBe(0);
    expect(state.best).toBe(3);
  });

  it("restarts after a gap and keeps the best", () => {
    let state = recordSolve(recordSolve(empty(), day("5/1")), day("5/2"));
    state = recordSolve(state, day("5/4"));
    expect(currentStreak(state, day("5/4"))).toBe(1);
    expect(state.best).toBe(2);
  });

  it("counts a day once, however often it is solved", () => {
    const today = day("5/1");
    const failed = recordFail(recordFail(empty(), today), today);
    const solved = recordSolve(failed, today);
    const again = recordFail(recordSolve(solved, today), today);
    expect(again).toEqual(solved);
    expect(currentStreak(again, today)).toBe(1);
    expect(failedTries(again, today)).toBe(2);
    expect(failedTries(again, day("5/2"))).toBe(0);
  });

  it("survives a round trip and corrupt storage", () => {
    const state = recordSolve(empty(), day("5/1"));
    saveDaily(state);
    expect(loadDaily()).toEqual(state);
    for (const junk of ["{oops", "null", "7", '"x"', '{"solved":"no","attempts":{"date":5},"best":-2}']) {
      localStorage.setItem(DAILY_STORAGE_KEY, junk);
      expect(loadDaily(), junk).toEqual({ solved: [], attempts: { date: "", failed: 0 }, best: 0 });
    }
    localStorage.setItem(DAILY_STORAGE_KEY, '{"solved":["2027-05-01",4,"2027-05-01","soon"]}');
    expect(loadDaily().solved).toEqual(["2027-05-01"]);
  });

  it("writes a spoiler-free share line and counts down to local midnight", () => {
    expect(shareText({ number: 12, tries: 2, streak: 5, url: "https://make4.example" })).toBe(
      "Make 4 Daily #12 — solved in 2 tries 🔥 5\nhttps://make4.example",
    );
    expect(dateKey(day("2/1", 0))).toBe("2027-02-01");
    const date = day("5/1");
    const late = new Date(2027, 4, 1, 22, 58, 59);
    expect(formatCountdown(msUntilNextPuzzle({ date, now: late }))).toBe("01:01:01");
    expect(msUntilNextPuzzle({ date, now: day("5/2") })).toBe(0);
  });
});
