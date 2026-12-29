/**
 * The play screen around a real Match: the confirms before an assist or leaving,
 * and how the result names the winner. Network, sound, music and camera are faked.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameScreen } from "./GameScreen";
import type { GameMode } from "./StartScreen";

vi.mock("./api", () => ({
  fetchStats: vi.fn(),
  fetchLeaderboard: vi.fn(),
  recordGame: vi.fn(),
  recordVisit: vi.fn(),
  saveTokenConfig: vi.fn(),
}));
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
  setSfxVolume: vi.fn(),
}));
vi.mock("./SpotifyPlayer", () => ({ SpotifyPlayer: () => null }));
vi.mock("./DesktopHandTracking", () => ({ default: () => null }));
vi.mock("./LeaderboardDrawer", () => ({ LeaderboardDrawer: () => null }));
/** The bot stacks column 7, so it never gets in red's way. */
vi.mock("./engineClient", () => ({
  requestBotAction: vi.fn(async () => ({ type: "drop", col: 6 })),
  requestAnalysis: vi.fn(async () => [{ action: { type: "drop", col: 3 }, score: 0 }]),
}));

const onExit = vi.fn();

function renderScreen(gameMode: GameMode, { timerDuration = 0 }: { timerDuration?: number } = {}) {
  return render(
    <GameScreen
      onExit={onExit}
      gameMode={gameMode}
      difficulty="easy"
      score={{ red: 0, yellow: 0, draws: 0 }}
      onGameEnd={() => {}}
      player1Name="Maya"
      player2Name={gameMode === "bot" ? "Bot (easy)" : "Sam"}
      timerDuration={timerDuration}
      soundEnabled={false}
      onSoundToggle={() => {}}
      onDifficultyChange={() => {}}
      resultExtra={<span>extra content</span>}
    />,
  );
}

async function advance(seconds: number) {
  for (let i = 0; i < seconds; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
  }
}

const press = (key: string) => act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key })));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(button(name));
  });
};

/** Red stacks column 1; the opponent answers elsewhere. */
async function redWins(gameMode: "bot" | "local") {
  for (let turn = 0; turn < 4; turn++) {
    press("1");
    if (turn === 3) break;
    if (gameMode === "local") press("2");
    else await advance(1);
  }
  await advance(3);
}

describe("GameScreen", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom has no matchMedia.
    vi.stubGlobal("matchMedia", (media: string) => ({
      media,
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    onExit.mockClear();
  });

  it("asks once per timed Match before an assist, then marks it casual", async () => {
    renderScreen("bot", { timerDuration: 40 });
    await advance(4);
    expect(screen.queryByText("Casual")).toBeNull();

    await click("Hint");
    expect(screen.getByRole("alertdialog").textContent).toContain("Using a hint makes this game casual");
    await click("No thanks");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByText("Casual")).toBeNull();

    await click("Hint");
    await click("Use hint");
    expect(screen.getByText("Casual")).toBeTruthy();

    press("1");
    await advance(1);
    await click("Undo");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("withdraws the hint question when the clock passes the turn", async () => {
    renderScreen("local", { timerDuration: 3 });
    await advance(4);
    await click("Hint");
    expect(screen.queryByRole("alertdialog")).not.toBeNull();
    await advance(4);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByText("Casual")).toBeNull();
  });

  it("never asks in an untimed Match, and says the hint aloud", async () => {
    renderScreen("local");
    await advance(4);
    await click("Hint");
    expect(screen.getByText("Hint: column 4")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("Casual")).toBeTruthy();
  });

  it("confirms before leaving a Match in progress, but not an untouched one", async () => {
    renderScreen("local");
    await advance(4);
    await click("Main menu");
    expect(onExit).toHaveBeenCalledTimes(1);

    press("4");
    await click("Main menu");
    expect(onExit).toHaveBeenCalledTimes(1);
    await click("Keep playing");
    expect(onExit).toHaveBeenCalledTimes(1);

    await click("Main menu");
    await click("Leave");
    expect(onExit).toHaveBeenCalledTimes(2);
  });

  it("confirms a restart only from the fourth move on", async () => {
    renderScreen("local");
    await advance(4);
    for (const key of ["1", "2", "3", "4"]) press(key);
    await click("Restart match");
    expect(screen.getByRole("alertdialog").textContent).toContain("Restart this match?");
  });

  it("shows the turn cue for the player to move", async () => {
    renderScreen("local");
    await advance(4);
    expect(screen.getByRole("status").textContent).toBe("Maya's turn");
    press("1");
    expect(screen.getByRole("status").textContent).toBe("Sam's turn");
  });

  it("names the winner of a two-player Match and leaves freely afterwards", async () => {
    renderScreen("local");
    await advance(4);
    await redWins("local");

    const dialog = screen.getByRole("dialog", { name: "Maya wins!" });
    expect(dialog.textContent).toContain("7 moves");
    expect(dialog.textContent).toContain("0 blasts used");
    expect(dialog.textContent).toContain("extra content");

    await act(async () => {
      fireEvent.keyDown(dialog, { key: "Escape" });
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    await click("Main menu");
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("says You win against the bot and offers all four difficulties", async () => {
    renderScreen("bot");
    await advance(4);
    await redWins("bot");

    expect(screen.getByRole("dialog", { name: "You win!" })).toBeTruthy();
    for (const label of [/Easy/, /Medium/, /Hard/, /Master/]) expect(button(label)).toBeTruthy();
  });
});
