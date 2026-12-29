/** Match review: labels and cancel with a fake engine, then the review flow on screen. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestAnalysis } from "./engineClient";
import { WIN_SCORE, type MatchMove, type Position, type ScoredAction } from "./engineTypes";
import { describeMove, reviewMatch, type ReviewedMove } from "./reviewMatch";
import { MatchReview } from "./MatchReview";
import type { Board } from "./useConnect4";

vi.mock("./engineClient", () => ({ requestAnalysis: vi.fn() }));
vi.mock("./api", () => ({}));

const emptyBoard = (): Board => Array.from({ length: 6 }, () => Array(7).fill(null));
const names = { red: "Ada", yellow: "Bot" };
const WIN = WIN_SCORE - 3;

function move(col: number, player: "red" | "yellow" = "red", board = emptyBoard()): MatchMove {
  return {
    player,
    action: { type: "drop", col },
    before: { board, toMove: player, redBlastToken: true, yellowBlastToken: true },
  };
}

/** Column 0 scores `best`, column 1 scores `played`. */
const scores = (best: number, played: number): ScoredAction[] => [
  { action: { type: "drop", col: 1 }, score: played },
  { action: { type: "drop", col: 0 }, score: best },
];

async function labelOf(best: number, played: number) {
  const result = await reviewMatch({ moves: [move(1)], players: ["red"], analyse: async () => scores(best, played) });
  return result.moves[0].label;
}

afterEach(cleanup);

describe("reviewMatch", () => {
  it.each([
    [50, 50, "best"],
    [40, 0, "good"],
    [100, 0, "inaccuracy"],
    [200, 0, "mistake"],
    [800, -200, "blunder"],
    [WIN, 300, "missed-win"],
    [WIN, WIN - 4, "good"],
    [-WIN, -WIN - 1, "good"],
    [0, -WIN, "blunder"],
  ])("best %i, played %i is %s", async (best, played, label) => {
    expect(await labelOf(best as number, played as number)).toBe(label);
  });

  it("never offers a tied move as the better one", async () => {
    const result = await reviewMatch({ moves: [move(0)], players: ["red"], analyse: async () => scores(5, 5) });
    expect(result.moves[0]).toMatchObject({ label: "best", best: { type: "drop", col: 0 } });
  });

  it("skips timeouts and moves the engine did not score", async () => {
    const analyse = vi.fn(async () => scores(0, 0).slice(1));
    const timeout: MatchMove = { ...move(0), action: { type: "timeout" } };
    const result = await reviewMatch({ moves: [timeout, move(5), move(2, "yellow")], players: ["red"], analyse });
    expect(result.moves.map((m) => m.label)).toEqual(["timeout", "unrated"]);
    expect(analyse).toHaveBeenCalledTimes(1);
    expect(result.accuracy.red).toBeNull();
    expect(result.turningPoint).toBeNull();
  });

  it("scores accuracy, finds the turning point and reports progress", async () => {
    const analyse = vi.fn<(p: Position) => Promise<ScoredAction[]>>()
      .mockResolvedValueOnce(scores(0, 0))
      .mockResolvedValueOnce(scores(WIN, -300));
    const onProgress = vi.fn();
    const result = await reviewMatch({ moves: [move(1), move(1)], players: ["red"], analyse, onProgress });
    expect(result.turningPoint).toBe(1);
    expect(result.accuracy.red).toBeLessThan(60);
    expect(result.chart).toHaveLength(4);
    expect(onProgress.mock.calls).toEqual([[0, 2], [1, 2], [2, 2]]);
  });

  it("stops when cancelled", async () => {
    const controller = new AbortController();
    const analyse = vi.fn(async () => {
      controller.abort();
      return scores(0, 0);
    });
    await expect(
      reviewMatch({ moves: [move(1), move(1)], players: ["red"], analyse, signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(analyse).toHaveBeenCalledTimes(1);
  });

  it("explains a move from the Board", () => {
    const threat = emptyBoard();
    threat[5][0] = threat[5][1] = threat[5][2] = "yellow";
    const reviewed = (over: Partial<ReviewedMove>): ReviewedMove => ({
      index: 0,
      move: move(6, "red", threat),
      label: "blunder",
      best: { type: "drop", col: 3 },
      chanceBefore: 50,
      chanceAfter: 0,
      ...over,
    });
    expect(describeMove(reviewed({}), names)).toBe("This let Bot win with column 4.");

    const mine = emptyBoard();
    mine[5][0] = mine[5][1] = mine[5][2] = "red";
    expect(describeMove(reviewed({ move: move(6, "red", mine), label: "missed-win" }), names)).toBe(
      "Column 4 wins on the spot.",
    );
  });

  it("does not call a Blast that lines up both colours a win for yellow", () => {
    // Blasting column 7 changes neither line, so the result stands for both.
    const both = emptyBoard();
    for (const col of [0, 1, 2, 3]) {
      both[5][col] = "red";
      both[4][col] = "yellow";
    }
    both[5][6] = "red";
    const yellowBlast: MatchMove = {
      player: "yellow",
      action: { type: "blast", row: 5, col: 6 },
      before: { board: both, toMove: "yellow", redBlastToken: true, yellowBlastToken: true },
    };
    const reviewed: ReviewedMove = {
      index: 0, move: yellowBlast, label: "missed-win", best: { type: "drop", col: 5 }, chanceBefore: 100, chanceAfter: 0,
    };
    expect(describeMove(reviewed, names)).toBe("That Blast gave Ada four in a row.");
  });
});

describe("MatchReview", () => {
  let moves: MatchMove[];
  const view = (over: Partial<Parameters<typeof MatchReview>[0]> = {}) => (
    <MatchReview moves={moves} p1Label="Ada" p2Label="Bot" reviewColors={["red"]} {...over} />
  );

  beforeEach(() => {
    // A new log each time: finished reviews are kept per log.
    moves = [move(1), move(2, "yellow"), move(1), move(2, "yellow"), move(1)];
    vi.mocked(requestAnalysis).mockReset();
    vi.mocked(requestAnalysis).mockResolvedValue(scores(0, 0));
  });

  it("keeps a finished review when the result card closes and opens again", async () => {
    const first = render(view());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Review my game" }));
    });
    first.unmount();
    render(view());
    expect(screen.getByRole("region", { name: "Game review" })).toBeTruthy();
    expect(requestAnalysis).toHaveBeenCalledTimes(3);
  });

  it("renders nothing for a very short game", () => {
    const { container } = render(view({ moves: moves.slice(0, 3) }));
    expect(container.innerHTML).toBe("");
  });

  it("analyses only when asked, then steps through by button and arrow key", async () => {
    vi.mocked(requestAnalysis)
      .mockResolvedValueOnce(scores(0, 0))
      .mockResolvedValueOnce(scores(800, -300));
    render(view());
    expect(requestAnalysis).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Review my game" }));
    });

    // Opens on the turning point, showing the played and the better move.
    expect(screen.getByText("This was the turning point.")).toBeTruthy();
    expect(screen.getByText("2 / 3")).toBeTruthy();
    expect(screen.getByRole("img", { name: /better was column 1/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: /Win chance for Ada: starts at 50%/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next move" }));
    expect(screen.getByText("3 / 3")).toBeTruthy();

    const onWindow = vi.fn();
    window.addEventListener("keydown", onWindow);
    fireEvent.keyDown(screen.getByRole("group", { name: /Move by move/ }), { key: "ArrowLeft" });
    window.removeEventListener("keydown", onWindow);
    expect(screen.getByText("2 / 3")).toBeTruthy();
    expect(onWindow).not.toHaveBeenCalled();
  });

  it("offers a retry when the engine fails", async () => {
    vi.mocked(requestAnalysis).mockRejectedValueOnce(new Error("no engine"));
    render(view());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Review my game" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(screen.getByRole("region", { name: "Game review" })).toBeTruthy();
  });

  it("cancels on unmount", async () => {
    let release!: (value: ScoredAction[]) => void;
    vi.mocked(requestAnalysis).mockReturnValue(new Promise((resolve) => (release = resolve)));
    const { unmount } = render(view());
    fireEvent.click(screen.getByRole("button", { name: "Review my game" }));
    expect(screen.getByRole("status")).toBeTruthy();
    unmount();
    await act(async () => release(scores(0, 0)));
    expect(requestAnalysis).toHaveBeenCalledTimes(1);
  });
});
