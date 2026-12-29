/** Daily Blast through the screen: one solve, one failed try. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EngineAction, Position } from "./engineTypes";
import { PuzzleScreen } from "./PuzzleScreen";
import { recordDailySolved } from "./progress";
import { loadDaily, puzzleForDate } from "./puzzle";
import { applyAction, bestDefence, legalActions, winningMoves } from "./puzzleSolver";

vi.mock("./useSoundEffects", () => ({
  playDrop: vi.fn(),
  playHover: vi.fn(),
  playBlast: vi.fn(),
  playWin: vi.fn(),
  playDraw: vi.fn(),
  playReset: vi.fn(),
  playClick: vi.fn(),
}));

vi.mock("./progress", async (original) => {
  const actual = await original<typeof import("./progress")>();
  return { ...actual, recordDailySolved: vi.fn(actual.recordDailySolved) };
});

// The board has its own tests; here it is just a way to send moves.
vi.mock("./GameBoard", () => ({
  GameBoard: (props: { onDrop: (col: number) => boolean; onBlast: (row: number, col: number) => boolean }) => (
    <div>
      {Array.from({ length: 7 }, (_, col) => (
        <button key={col} onClick={() => props.onDrop(col)}>{`d${col}`}</button>
      ))}
      {Array.from({ length: 6 }, (_, row) =>
        Array.from({ length: 7 }, (_, col) => (
          <button key={`${row}${col}`} onClick={() => props.onBlast(row, col)}>{`b${row}${col}`}</button>
        )),
      )}
    </div>
  ),
}));

// A Wednesday: a two-move puzzle.
const TODAY = new Date(2026, 11, 30, 12);

const click = (action: EngineAction) =>
  fireEvent.click(screen.getByText(action.type === "drop" ? `d${action.col}` : `b${action.row}${action.col}`));

const yellowReplies = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
};

/** Play today's puzzle through to the win. */
async function solveToday() {
  const puzzle = puzzleForDate(TODAY);
  let position: Position = puzzle.position;
  for (let left = puzzle.movesToWin; ; left--) {
    const action = winningMoves(position, left)[0];
    click(action);
    const after = applyAction(position, action);
    if (after.outcome === "red") return;
    await yellowReplies();
    position = bestDefence(after.position, left - 1)!.position;
  }
}

/** The screen's own status line; earned badges are announced separately. */
const status = () => screen.getAllByRole("status")[0].textContent;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(TODAY);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe("PuzzleScreen", () => {
  it("solves today's puzzle, records the streak and shares without spoilers", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<PuzzleScreen onExit={() => {}} soundEnabled />);

    const puzzle = puzzleForDate(TODAY);
    expect(screen.getByRole("heading").textContent).toBe(`Red to win in ${puzzle.movesToWin}`);

    await solveToday();

    expect(status()).toContain("Solved");
    expect(recordDailySolved).toHaveBeenCalledExactlyOnceWith(1);
    expect(screen.getByText(/new badge/i)).toBeTruthy();
    expect(screen.getByText("1 day streak")).toBeTruthy();
    expect(screen.getByText(/Next puzzle in/).textContent).toMatch(/1[12]:\d\d:\d\d/);
    expect(loadDaily().solved).toEqual(["2026-12-30"]);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /share result/i }));
    });
    expect(writeText.mock.calls[0][0]).toBe(
      `Make 4 Daily #3 — solved in 1 try 🔥 1\n${window.location.origin}`,
    );
    expect(screen.getByText("Copied to clipboard")).toBeTruthy();
  });

  it("awards the daily badges once, not on a replay or a return visit", async () => {
    render(<PuzzleScreen onExit={() => {}} soundEnabled={false} />);
    await solveToday();
    fireEvent.click(screen.getByRole("button", { name: /play again/i }));
    await solveToday();
    expect(recordDailySolved).toHaveBeenCalledTimes(1);

    cleanup();
    render(<PuzzleScreen onExit={() => {}} soundEnabled={false} />);
    fireEvent.click(screen.getByRole("button", { name: /play again/i }));
    await solveToday();
    expect(recordDailySolved).toHaveBeenCalledTimes(1);
  });

  it("ends a wrong try with a reason, offers a retry and hints after the second", async () => {
    render(<PuzzleScreen onExit={() => {}} soundEnabled={false} />);
    const puzzle = puzzleForDate(TODAY);
    const right = JSON.stringify(winningMoves(puzzle.position, puzzle.movesToWin)[0]);
    const wrong = legalActions(puzzle.position).find((a) => a.type === "drop" && JSON.stringify(a) !== right)!;

    for (const attempt of [1, 2]) {
      click(wrong);
      // Nothing else can be played while Yellow replies.
      click({ type: "drop", col: 6 });
      await yellowReplies();
      expect(status()).toMatch(/Yellow/);
      expect(loadDaily().attempts.failed).toBe(attempt);
      expect(screen.queryByText(`Hint: ${puzzle.hint}`) !== null).toBe(attempt === 2);
      fireEvent.click(screen.getByRole("button", { name: /try again/i }));
      expect(status()).toBe("Your turn.");
    }
    expect(loadDaily().solved).toEqual([]);
  });

  it("counts a wrong try even when the player leaves before Yellow answers", () => {
    const { unmount } = render(<PuzzleScreen onExit={() => {}} soundEnabled={false} />);
    const { position, movesToWin } = puzzleForDate(TODAY);
    const right = winningMoves(position, movesToWin).map((a) => JSON.stringify(a));
    click(legalActions(position).find((a) => a.type === "drop" && !right.includes(JSON.stringify(a)))!);
    unmount();
    expect(loadDaily().attempts.failed).toBe(1);
  });
});
