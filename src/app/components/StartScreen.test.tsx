import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saveTokenConfig = vi.fn();
const fetchLeaderboard = vi.fn();
vi.mock("./api", () => ({
  fetchLeaderboard: () => fetchLeaderboard(),
  saveTokenConfig: (...args: unknown[]) => saveTokenConfig(...args),
  uploadTokenImage: vi.fn(),
  getTokenImageUrl: vi.fn(),
}));

import { StartScreen } from "./StartScreen";
import { PREVIEW_SCRIPTS, previewPieces, winningIds } from "./startPreviewScripts";

const onStart = vi.fn();
const token = { type: "default" };

beforeEach(() => {
  localStorage.clear();
  onStart.mockReset();
  fetchLeaderboard.mockReturnValue(new Promise(() => {}));
});
afterEach(cleanup);

const mount = () => render(<StartScreen onStart={onStart} score={{ red: 0, yellow: 0, draws: 0 }} onResetScore={() => {}} />);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const remember = (setup: unknown) => localStorage.setItem("make4_lastSetup", JSON.stringify(setup));

describe("StartScreen", () => {
  it("starts a bot game with the picked difficulty and its timer", () => {
    mount();
    click("vs Bot");
    type("Your name", "Ada");
    fireEvent.click(screen.getByRole("radio", { name: /Master/ }));
    click("Start game");
    expect(onStart).toHaveBeenCalledWith("bot", "master", "Ada", "Bot (master)", 30, true, token, token);
  });

  it("starts a local game with both names, untimed and muted", () => {
    mount();
    click("2 Players");
    type("Player 1 name", " Ada ");
    type("Player 2 name", "Grace");
    fireEvent.click(screen.getByRole("switch", { name: "Turn timer" }));
    fireEvent.click(screen.getByRole("switch", { name: "Sound" }));
    click("Start game");
    expect(onStart).toHaveBeenCalledWith("local", undefined, "Ada", "Grace", 0, false, token, token);
    expect(localStorage.getItem("make4_p2Name")).toBe("Grace");
  });

  it("goes online with the mode alone and keeps the remembered game", () => {
    remember({ mode: "bot", difficulty: "hard", timed: true, sound: true });
    mount();
    click("Play online with a friend");
    expect(onStart.mock.calls).toEqual([["online"]]);
    expect(JSON.parse(localStorage.getItem("make4_lastSetup")!).mode).toBe("bot");
  });

  it("closes the sheet on Escape without starting", () => {
    mount();
    click("vs Bot");
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onStart).not.toHaveBeenCalled();
  });

  it("offers no quick play to a first-time player", () => {
    mount();
    expect(screen.queryByRole("button", { name: /^Play —/ })).toBeNull();
  });

  it("starts the remembered setup in one click", () => {
    localStorage.setItem("make4_p1Name", "Ada");
    remember({ mode: "bot", difficulty: "hard", timed: true, sound: false });
    mount();
    click("Play — vs Hard bot");
    expect(onStart).toHaveBeenCalledWith("bot", "hard", "Ada", "Bot (hard)", 30, false, token, token);
  });

  it("remembers what was last started", () => {
    mount();
    click("2 Players");
    click("Start game");
    cleanup();
    mount();
    click("Play — 2 players");
    expect(onStart).toHaveBeenLastCalledWith("local", undefined, "Player 1", "Player 2", 40, true, token, token);
  });

  it.each([
    "not json",
    "null",
    JSON.stringify({ mode: "solo", difficulty: "hard", timed: true, sound: true }),
    JSON.stringify({ mode: "bot", difficulty: "brutal", timed: true, sound: true }),
    JSON.stringify({ mode: "bot", difficulty: "hard", timed: "yes", sound: true }),
  ])("ignores a corrupt remembered setup: %s", (stored) => {
    localStorage.setItem("make4_lastSetup", stored);
    mount();
    expect(screen.queryByRole("button", { name: /^Play —/ })).toBeNull();
  });

  it("never saves a bot name as player 2", () => {
    localStorage.setItem("make4_p2Name", "Grace");
    remember({ mode: "bot", difficulty: "easy", timed: true, sound: true });
    mount();
    click("Play — vs Easy bot");
    click("vs Bot");
    click("Start game");
    expect(onStart).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem("make4_p2Name")).toBe("Grace");
    expect(saveTokenConfig).not.toHaveBeenCalled();
  });
});

describe("preview scripts", () => {
  it.each(PREVIEW_SCRIPTS.map((s, i) => [i, s] as const))("script %i first makes four on its last move", (_, script) => {
    for (let n = 0; n < script.length; n++) expect(winningIds(previewPieces(script, n)).size).toBe(0);
    expect(winningIds(previewPieces(script, script.length)).size).toBe(4);
  });
});
