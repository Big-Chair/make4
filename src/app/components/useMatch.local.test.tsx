/**
 * Local and bot Match verbs: each reports whether the move applied, enforces
 * legality itself, and plays move feedback only when the move applied.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as engineClient from "./engineClient";
import type { ScoredAction } from "./engineTypes";
import type { GameMode } from "./StartScreen";
import { playBlast, playDrop, playHover } from "./useSoundEffects";
import { useMatch } from "./useMatch";

vi.mock("./useSoundEffects", () => ({
  playDrop: vi.fn(),
  playHover: vi.fn(),
  playBlast: vi.fn(),
  playWin: vi.fn(),
  playLose: vi.fn(),
  playDraw: vi.fn(),
  playTimerTick: vi.fn(),
  playTimerUrgent: vi.fn(),
  playReset: vi.fn(),
  playClick: vi.fn(),
}));

function renderMatch(gameMode: GameMode, { timerDuration = 0 }: { timerDuration?: number } = {}) {
  return renderHook(() =>
    useMatch({
      gameMode,
      difficulty: "easy",
      timerDuration,
      soundEnabled: true,
      onGameEnd: () => {},
    }),
  );
}

/** Run the pre-game countdown out, one second per act. */
async function finishCountdown() {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
  }
}

describe("useMatch verbs (local and bot)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("passes the turn when the local turn clock runs out", async () => {
    const { result } = renderMatch("local", { timerDuration: 3 });
    await finishCountdown();

    for (let i = 0; i < 3; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
    expect(result.current.currentPlayer).toBe("yellow");
    expect(result.current.timer).toBe(3);
    expect(result.current.board.flat().every((cell) => cell === null)).toBe(true);
  });

  it("an applied drop reports it and plays the drop sound", async () => {
    const { result } = renderMatch("local");
    await finishCountdown();

    let applied = false;
    act(() => {
      applied = result.current.drop(3);
    });
    expect(applied).toBe(true);
    expect(result.current.board[5][3]).toBe("red");
    expect(playDrop).toHaveBeenCalledTimes(1);
  });

  it("rejects a drop into a full column, silently", async () => {
    const { result } = renderMatch("local");
    await finishCountdown();
    for (let i = 0; i < 6; i++) act(() => void result.current.drop(0));
    vi.mocked(playDrop).mockClear();

    let applied = true;
    act(() => {
      applied = result.current.drop(0);
    });
    expect(applied).toBe(false);
    expect(playDrop).not.toHaveBeenCalled();
  });

  it("rejects every move during the countdown", () => {
    const { result } = renderMatch("local");
    expect(result.current.countdown).toBeGreaterThan(0);

    let applied = true;
    act(() => {
      applied = result.current.drop(3);
    });
    expect(applied).toBe(false);
    expect(result.current.board[5][3]).toBeNull();
    expect(playDrop).not.toHaveBeenCalled();
  });

  it("rejects the human's move on the bot's turn", async () => {
    const { result } = renderMatch("bot");
    await finishCountdown();
    act(() => void result.current.drop(3));
    expect(result.current.currentPlayer).toBe("yellow");

    let applied = true;
    act(() => {
      applied = result.current.drop(0);
    });
    expect(applied).toBe(false);
    expect(result.current.board[5][0]).toBeNull();
  });

  it("an applied blast plays the blast sound and leaves blast mode", async () => {
    const { result } = renderMatch("local");
    await finishCountdown();
    act(() => void result.current.drop(3));
    act(() => void result.current.drop(3));
    act(() => result.current.toggleBlast());
    expect(result.current.blastMode).toBe(true);

    let applied = false;
    act(() => {
      applied = result.current.blast(5, 3);
    });
    expect(applied).toBe(true);
    expect(playBlast).toHaveBeenCalledTimes(1);
    expect(result.current.blastMode).toBe(false);
  });

  it("a rejected blast stays in blast mode, silently", async () => {
    const { result } = renderMatch("local");
    await finishCountdown();
    act(() => void result.current.drop(3));
    act(() => result.current.toggleBlast());

    let applied = true;
    act(() => {
      applied = result.current.blast(0, 0); // empty cell
    });
    expect(applied).toBe(false);
    expect(playBlast).not.toHaveBeenCalled();
    expect(result.current.blastMode).toBe(true);
  });

  it("a Match configured without Blast Tokens refuses every blast, including after a rematch", async () => {
    const { result } = renderHook(() =>
      useMatch({
        gameMode: "local",
        difficulty: "easy",
        timerDuration: 0,
        blastTokens: false,
        soundEnabled: true,
        onGameEnd: () => {},
      }),
    );
    await finishCountdown();
    expect(result.current.redBlastToken).toBe(false);
    expect(result.current.yellowBlastToken).toBe(false);

    act(() => void result.current.drop(3));
    let applied = true;
    act(() => {
      applied = result.current.blast(5, 3);
    });
    expect(applied).toBe(false);

    act(() => result.current.reset());
    await finishCountdown();
    expect(result.current.redBlastToken).toBe(false);
    expect(result.current.yellowBlastToken).toBe(false);
  });
});

describe("useMatch bot reply", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const count = (board: (string | null)[][], color: string) =>
    board.flat().filter((cell) => cell === color).length;

  /** Longer than the bot ever thinks. */
  const waitForBot = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

  it("still replies after a restart interrupted its thinking", async () => {
    const { result } = renderMatch("bot");
    await finishCountdown();
    act(() => void result.current.drop(3));
    act(() => result.current.reset()); // the bot was thinking
    await finishCountdown();

    act(() => void result.current.drop(3));
    await waitForBot();
    expect(count(result.current.board, "yellow")).toBe(1);
  });

  it("still replies when sound is toggled while it thinks", async () => {
    const { result, rerender } = renderHook(
      ({ soundEnabled }) =>
        useMatch({ gameMode: "bot", difficulty: "easy", timerDuration: 0, soundEnabled, onGameEnd: () => {} }),
      { initialProps: { soundEnabled: true } },
    );
    await finishCountdown();
    act(() => void result.current.drop(3));
    rerender({ soundEnabled: false });
    await waitForBot();
    expect(count(result.current.board, "yellow")).toBe(1);
  });
});

describe("useMatch assists and move log", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("logs every applied move with the position it was played from", async () => {
    const { result } = renderMatch("local");
    await finishCountdown();
    act(() => void result.current.drop(3));
    act(() => void result.current.blast(5, 3));

    expect(result.current.moves.map((m) => [m.player, m.action.type])).toEqual([
      ["red", "drop"],
      ["yellow", "blast"],
    ]);
    expect(result.current.moves[1].before.board[5][3]).toBe("red");
    expect(result.current.moves[1].before.yellowBlastToken).toBe(true);
    expect(result.current.assisted).toBe(false);
  });

  it("undo restores the board, the turn and a spent Blast Token, and marks the Match assisted", async () => {
    const { result } = renderMatch("local");
    await finishCountdown();
    act(() => void result.current.drop(3));
    act(() => void result.current.blast(5, 3));
    expect(result.current.yellowBlastToken).toBe(false);

    act(() => void result.current.undo());
    expect(result.current.board[5][3]).toBe("red");
    expect(result.current.currentPlayer).toBe("yellow");
    expect(result.current.yellowBlastToken).toBe(true);
    expect(result.current.moves).toHaveLength(1);
    expect(result.current.assisted).toBe(true);
  });

  it("undo against the bot takes back the human's move and the bot's reply", async () => {
    const { result } = renderMatch("bot");
    await finishCountdown();
    expect(result.current.canUndo).toBe(false);
    act(() => void result.current.drop(3));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(result.current.moves).toHaveLength(2);

    act(() => void result.current.undo());
    expect(result.current.board.flat().every((cell) => cell === null)).toBe(true);
    expect(result.current.currentPlayer).toBe("red");
  });

  it("a hint names a move, clears once a move is played, and marks the Match assisted", async () => {
    const { result } = renderMatch("bot");
    await finishCountdown();
    await act(async () => {
      await result.current.requestHint();
    });
    expect(result.current.hint).not.toBeNull();
    expect(result.current.assisted).toBe(true);

    act(() => void result.current.drop(3));
    expect(result.current.hint).toBeNull();
  });

  it("drops a hint that arrives after a Timeout passed the turn", async () => {
    const { result } = renderMatch("local", { timerDuration: 3 });
    await finishCountdown();
    let answer!: (scored: ScoredAction[]) => void;
    const slow = vi
      .spyOn(engineClient, "requestAnalysis")
      .mockReturnValue(new Promise((resolve) => (answer = resolve)));
    let asked!: Promise<void>;
    act(() => {
      asked = result.current.requestHint();
    });
    await finishCountdown();
    expect(result.current.currentPlayer).toBe("yellow");
    await act(async () => {
      answer([{ action: { type: "drop", col: 3 }, score: 1 }]);
      await asked;
    });
    expect(slow).toHaveBeenCalledTimes(1);
    slow.mockRestore();
    expect(result.current.hint).toBeNull();
  });

  it("a rematch clears the log and the assisted mark", async () => {
    const { result } = renderMatch("local");
    await finishCountdown();
    act(() => void result.current.drop(3));
    act(() => void result.current.undo());
    act(() => result.current.reset());
    expect(result.current.moves).toEqual([]);
    expect(result.current.assisted).toBe(false);
  });
});

describe("useMatch hover cue", () => {
  const renderWithSound = (soundEnabled: boolean) =>
    renderHook(() =>
      useMatch({ gameMode: "local", difficulty: "easy", timerDuration: 0, soundEnabled, onGameEnd: () => {} }),
    );

  it("plays the hover sound when sound is on", () => {
    vi.mocked(playHover).mockClear();
    const { result } = renderWithSound(true);
    act(() => result.current.hover());
    expect(playHover).toHaveBeenCalledTimes(1);
  });

  it("stays silent when sound is off", () => {
    vi.mocked(playHover).mockClear();
    const { result } = renderWithSound(false);
    act(() => result.current.hover());
    expect(playHover).not.toHaveBeenCalled();
  });
});
