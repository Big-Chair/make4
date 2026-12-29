/**
 * Move feedback through the real board: GameBoard wired to a real local Match,
 * as GameScreen wires it. Only the sound module is faked.
 */
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyBlast } from "./blast";
import { GameBoard } from "./GameBoard";
import type { Board } from "./useConnect4";
import { publishHandInput, registerHandControls } from "./handInput";
import { playDrop, playHover } from "./useSoundEffects";
import { useMatch, type UseMatchReturn } from "./useMatch";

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

let match: UseMatchReturn;

function LocalBoard() {
  match = useMatch({
    gameMode: "local",
    difficulty: "easy",
    timerDuration: 0,
    soundEnabled: true,
    onGameEnd: () => {},
  });
  return (
    <GameBoard
      board={match.board}
      currentPlayer={match.currentPlayer}
      winner={match.winner}
      winningCells={match.winningCells}
      onDrop={match.drop}
      onBlast={match.blast}
      hasBlastToken={match.hasBlastToken}
      blastMode={match.blastMode}
      disabled={match.inputDisabled}
      onToggleBlast={match.toggleBlast}
      onHover={match.hover}
      reducedMotion
    />
  );
}

const press = (key: string) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key }));
  });

/** Run the pre-game countdown out, one second per act. */
async function finishCountdown() {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
  }
}

describe("GameBoard move feedback", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup(); // no Vitest globals, so Testing Library does not unmount for us
    vi.useRealTimers();
  });

  it("a rejected drop into a full column plays no sound", async () => {
    render(<LocalBoard />);
    await finishCountdown();
    expect(match.countdown).toBe(0);

    // Fill column 1: six drops, alternating players, no four-in-a-row.
    for (let i = 0; i < 6; i++) press("1");
    expect(match.board.every((row) => row[0] !== null)).toBe(true);
    expect(match.winner).toBeNull();
    vi.mocked(playDrop).mockClear();

    const before = match.board;
    press("1");
    expect(match.board).toBe(before); // the Match rejected it
    expect(playDrop).not.toHaveBeenCalled();
  });

  it("moving the keyboard blast cursor sounds the Match's hover cue", async () => {
    render(<LocalBoard />);
    await finishCountdown();
    press("1"); // a piece to aim at
    press("0"); // yellow enters blast mode
    expect(match.blastMode).toBe(true);
    vi.mocked(playHover).mockClear();

    press("ArrowUp");
    expect(playHover).toHaveBeenCalledTimes(1);
  });
});

describe("GameBoard as a dumb input", () => {
  afterEach(() => cleanup());

  const renderBoard = (onHover = vi.fn()) => {
    const view = render(
      <GameBoard
        board={Array.from({ length: 6 }, () => Array(7).fill(null))}
        currentPlayer="red"
        winner={null}
        winningCells={null}
        onDrop={() => true}
        onBlast={() => true}
        hasBlastToken
        blastMode={false}
        onToggleBlast={() => {}}
        onHover={onHover}
      />,
    );
    return { ...view, onHover };
  };

  it("signals hover on an empty cell and plays no sound itself", () => {
    vi.mocked(playHover).mockClear();
    const { container, onHover } = renderBoard();
    const cell = container.querySelector("button.rounded-full");
    if (!cell) throw new Error("no cell");
    fireEvent.mouseEnter(cell);
    expect(onHover).toHaveBeenCalledTimes(1);
    expect(playHover).not.toHaveBeenCalled();
  });

  it("points at the hand-tracking column straight from the hand input", () => {
    const { container } = renderBoard();
    const arrows = () => container.querySelectorAll('svg[width="24"][height="28"]').length;
    // The pointed column's cells get a faint tint (no exit animation, unlike the arrow).
    const tinted = () =>
      Array.from(container.querySelectorAll<HTMLElement>("button.rounded-full"))
        .filter((cell) => cell.style.background.includes("0.08")).length;
    expect(arrows()).toBe(0);
    expect(tinted()).toBe(0);

    let unregister = () => {};
    act(() => {
      unregister = registerHandControls({ start: () => {}, stop: () => {} });
      publishHandInput({
        isTracking: true,
        isLoading: false,
        error: null,
        gesture: "point",
        selectedCol: 2,
        blastCursor: null,
      });
    });
    expect(arrows()).toBe(1);
    expect(tinted()).toBe(6); // every cell of column 3

    act(() => unregister()); // the camera input unmounts
    expect(tinted()).toBe(0);
  });
});

// Rows are listed top to bottom; "r" red, "y" yellow. Missing top rows are empty.
function boardOf(...rows: string[]): Board {
  const all = [...Array<string>(6 - rows.length).fill("......."), ...rows];
  return all.map((row) => [...row].map((ch) => (ch === "r" ? "red" : ch === "y" ? "yellow" : null)));
}

type Props = ComponentProps<typeof GameBoard>;

function setup(overrides: Partial<Props> = {}) {
  let props: Props = {
    board: boardOf(),
    currentPlayer: "red",
    winner: null,
    winningCells: null,
    onDrop: vi.fn(() => true),
    onBlast: vi.fn(() => true),
    hasBlastToken: true,
    blastMode: false,
    onToggleBlast: vi.fn(),
    onHover: vi.fn(),
    ...overrides,
  };
  const view = render(<GameBoard {...props} />);
  const cell = (row: number, col: number) =>
    view.container.querySelector<HTMLButtonElement>(`[data-cell="${row}-${col}"]`)!;
  return {
    ...view,
    props,
    cell,
    update: (next: Partial<Props>) => view.rerender(<GameBoard {...(props = { ...props, ...next })} />),
  };
}

/** What the piece layer shows, in the same notation as `boardOf`. */
const shown = (container: HTMLElement) => {
  const slots = [...container.querySelectorAll("[data-slot]")];
  expect(slots).toHaveLength(42);
  return Array.from({ length: 6 }, (_, r) =>
    slots.slice(r * 7, r * 7 + 7).map((slot) => {
      const pieces = slot.querySelectorAll("[data-piece]");
      expect(pieces.length).toBeLessThanOrEqual(1);
      return pieces[0]?.getAttribute("data-piece")?.[0] ?? ".";
    }).join(""),
  );
};
const expected = (board: Board) => board.map((row) => row.map((cell) => cell?.[0] ?? ".").join(""));
const motionAt = (container: HTMLElement, at: string) =>
  container.querySelector(`[data-slot="${at}"] [data-piece]`)?.getAttribute("data-motion");

const BEFORE = boardOf("r......", "yry....", "ryry...");
const BLASTED = applyBlast(BEFORE, 5, 1);
const blastMove = { player: "yellow" as const, action: { type: "blast" as const, row: 5, col: 1 } };

describe("GameBoard pieces", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("matches `board` at once through a Blast, drop, undo, restart and restore mid-animation", () => {
    vi.useFakeTimers();
    const view = setup({ board: BEFORE, lastMove: null });
    const check = (board: Board, lastMove: Props["lastMove"]) => {
      view.update({ board, lastMove });
      expect(shown(view.container)).toEqual(expected(board));
    };

    check(BLASTED, blastMove);
    expect(view.container.querySelectorAll("[data-gone]")).toHaveLength(4);
    expect(motionAt(view.container, "5-0")).toBe("settle");

    const dropped = BLASTED.map((row) => [...row]);
    dropped[4][6] = null;
    dropped[5][6] = "red";
    check(dropped, { player: "red", action: { type: "drop", col: 6 } });
    expect(motionAt(view.container, "5-6")).toBe("drop");
    expect(motionAt(view.container, "5-0")).toBe("settle"); // still falling, untouched
    expect(view.container.querySelectorAll("[data-gone]")).toHaveLength(0);

    check(BLASTED, blastMove); // undo of the drop
    expect(view.container.querySelectorAll("[data-gone]")).toHaveLength(1);
    check(BEFORE, null); // undo of the Blast
    check(boardOf(), null); // restart
    check(BEFORE, null); // snapshot restore
    check(boardOf(), null);

    act(() => void vi.advanceTimersByTime(1000));
    expect(view.container.querySelectorAll("[data-gone]")).toHaveLength(0);
    expect(shown(view.container)).toEqual(expected(boardOf()));
  });

  it("does not replay a Blast when an undo makes it the last move again", () => {
    const before = boardOf("...r...");
    const view = setup({ board: before, lastMove: null });
    const blast = { player: "yellow" as const, action: { type: "blast" as const, row: 5, col: 3 } };
    view.update({ board: boardOf(), lastMove: blast });
    // The next drop lands alone in the blasted cell, so blasting it again would explain the undo.
    view.update({ board: boardOf("...r..."), lastMove: { player: "red", action: { type: "drop", col: 3 } } });
    view.update({ board: boardOf(), lastMove: blast });
    expect(view.container.querySelector<HTMLElement>("[data-gone]")!.style.animation).toContain("board-lift");
  });

  it("drops a new piece from above and leaves a restored Board still", () => {
    const view = setup({ board: BEFORE });
    expect(motionAt(view.container, "5-0")).toBe("none");
    const next = BEFORE.map((row) => [...row]);
    next[5][6] = "red";
    view.update({ board: next });
    const piece = view.container.querySelector<HTMLElement>('[data-slot="5-6"] [data-piece]')!;
    expect(piece.style.animation).toContain("board-fall");
    view.update({ board: boardOf(), reducedMotion: true });
    view.update({ board: next });
    expect(view.container.querySelector<HTMLElement>("[data-piece]")!.style.animation).toContain("board-fade");
  });

  it("previews the landing cell, except while input is off", () => {
    const view = setup({ board: BEFORE });
    fireEvent.mouseEnter(view.cell(0, 0));
    expect(view.cell(2, 0).querySelector("[data-ghost='red']")).not.toBeNull();
    expect(view.container.querySelectorAll("[data-ghost]")).toHaveLength(1);
    view.update({ disabled: true });
    expect(view.container.querySelectorAll("[data-ghost]")).toHaveLength(0);
  });

  it("marks the last piece played and the hinted cell, and names the cells", () => {
    const view = setup({
      board: BEFORE,
      lastMove: { player: "red", action: { type: "drop", col: 0 } },
      hint: { type: "drop", col: 4 },
    });
    expect(view.container.querySelector('[data-slot="3-0"] [data-last-move]')).not.toBeNull();
    expect(view.container.querySelectorAll("[data-last-move]")).toHaveLength(1);
    expect(view.cell(5, 4).querySelector("[data-hint]")).not.toBeNull();
    expect(view.cell(5, 4).getAttribute("aria-label")).toBe("Column 5, row 1, empty, suggested");
    expect(view.cell(3, 0).getAttribute("aria-label")).toBe("Column 1, row 3, red piece, last move");
    view.update({ hint: { type: "blast", row: 4, col: 1 } });
    expect(view.cell(4, 1).querySelector("[data-hint]")).not.toBeNull();
  });

  it("announces moves and the result, and draws the winning line", () => {
    const view = setup({ cellSize: "40px" });
    expect((view.container.firstChild as HTMLElement).style.getPropertyValue("--board-cell")).toBe("40px");
    view.update({ board: boardOf("rrrr..."), winner: "red", winningCells: [[5, 0], [5, 1], [5, 2], [5, 3]] });
    const announcer = view.container.querySelector("[data-board-announcer]")!;
    expect(announcer.textContent).toContain("Red wins.");
    expect(view.container.querySelector("[data-win-line]")).not.toBeNull();
    view.update({ board: boardOf(), winner: null, winningCells: null });
    expect(view.container.querySelector("[data-win-line]")).toBeNull();
    expect(announcer.textContent).toBe("Board cleared.");
  });
});

/** True when the board claimed the key (called preventDefault). */
const keyOn = (target: Element | Window, key: string, init: KeyboardEventInit = {}) =>
  !fireEvent.keyDown(target, { key, ...init });

describe("GameBoard keyboard", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  it("chooses a column with arrows or A/D and drops with Enter or Space", () => {
    const view = setup();
    keyOn(window, "ArrowRight");
    expect(document.activeElement).toBe(view.cell(5, 4));
    // The focused cell activates itself; the window handler must stay out.
    expect(keyOn(view.cell(5, 4), "Enter")).toBe(false);
    expect(view.props.onDrop).not.toHaveBeenCalled();
    fireEvent.click(view.cell(5, 4));
    expect(view.props.onDrop).toHaveBeenLastCalledWith(4);

    view.cell(5, 4).blur();
    keyOn(window, "a");
    view.cell(5, 3).blur();
    keyOn(window, " ");
    expect(view.props.onDrop).toHaveBeenLastCalledWith(3);
    keyOn(window, "Enter", { repeat: true });
    expect(view.props.onDrop).toHaveBeenCalledTimes(2);
  });

  it("leaves Enter and Space to buttons and links outside the board", () => {
    const view = setup({ blastMode: true, board: BEFORE });
    for (const tag of ["button", "a"]) {
      const control = document.body.appendChild(document.createElement(tag));
      control.setAttribute("href", "#");
      control.focus();
      expect(keyOn(control, "Enter")).toBe(false);
      expect(keyOn(control, " ")).toBe(false);
    }
    expect(view.props.onBlast).not.toHaveBeenCalled();
  });

  it("ignores keys typed into fields, in dialogs or with modifiers", () => {
    const view = setup();
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    keyOn(field, "1");
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    dialog.tabIndex = -1;
    dialog.focus();
    keyOn(dialog, "1");
    dialog.blur();
    keyOn(window, "1", { ctrlKey: true });
    expect(view.props.onDrop).not.toHaveBeenCalled();
    keyOn(window, "1");
    expect(view.props.onDrop).toHaveBeenCalledWith(0);
  });

  it("moves a focused cell to the aimed one when Blast mode starts, so Enter fires there", () => {
    const view = setup({ board: BEFORE });
    view.cell(0, 6).focus(); // left focused by an earlier click
    view.update({ blastMode: true });
    const aimed = document.activeElement as HTMLElement;
    const [row, col] = aimed.getAttribute("data-cell")!.split("-").map(Number);
    expect(BEFORE[row][col]).not.toBeNull();
    fireEvent.click(aimed);
    expect(view.props.onBlast).toHaveBeenCalledWith(row, col);
  });

  it("Escape leaves Blast mode only", () => {
    const view = setup({ blastMode: true });
    keyOn(window, "Escape");
    expect(view.props.onToggleBlast).toHaveBeenCalledTimes(1);
    view.update({ blastMode: false });
    keyOn(window, "Escape");
    expect(view.props.onToggleBlast).toHaveBeenCalledTimes(1);
  });
});

describe("GameBoard touch", () => {
  afterEach(() => cleanup());

  const tap = (cell: Element) => {
    fireEvent.touchStart(cell);
    fireEvent.mouseEnter(cell);
    fireEvent.click(cell, { detail: 1 });
  };

  it("drops at once and leaves no hover behind", () => {
    const view = setup();
    tap(view.cell(5, 2));
    expect(view.props.onDrop).toHaveBeenCalledWith(2);
    expect(view.props.onHover).not.toHaveBeenCalled();
    expect(view.container.querySelectorAll("[data-ghost]")).toHaveLength(0);
  });

  it("aims a Blast on the first tap and fires on the second", () => {
    const view = setup({ blastMode: true, board: BEFORE });
    tap(view.cell(4, 0));
    expect(view.props.onBlast).not.toHaveBeenCalled();
    expect(view.cell(3, 0).getAttribute("aria-label")).toContain("in blast area");
    tap(view.cell(5, 2)); // aim elsewhere
    expect(view.props.onBlast).not.toHaveBeenCalled();
    tap(view.cell(5, 2));
    expect(view.props.onBlast).toHaveBeenCalledWith(5, 2);
  });

  it("fires a mouse click at once", () => {
    const view = setup({ blastMode: true, board: BEFORE });
    fireEvent.click(view.cell(4, 0), { detail: 1 });
    expect(view.props.onBlast).toHaveBeenCalledWith(4, 0);
  });
});
