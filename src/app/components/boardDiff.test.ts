import { describe, expect, it, vi } from "vitest";
import { applyBlast } from "./blast";
import { diffBoard, landingRow, type LastMove } from "./boardDiff";
import { createBoardEffects } from "./boardEffects";
import type { Board } from "./useConnect4";

const empty = (): Board => Array.from({ length: 6 }, () => Array(7).fill(null));
const count = (board: Board) => board.flat().filter(Boolean).length;

/** A deterministic stand-in for Math.random. */
function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

describe("diffBoard", () => {
  it("accounts for every piece across random drops and Blasts", () => {
    const next01 = random(7);
    const seen = new Set<string>();
    for (let game = 0; game < 200; game++) {
      let board = empty();
      let player: "red" | "yellow" = "red";
      for (let ply = 0; ply < 40; ply++) {
        const occupied = board.flatMap((row, r) => row.flatMap((cell, c) => (cell ? [[r, c]] : [])));
        let after: Board;
        let lastMove: LastMove;
        if (occupied.length > 4 && next01() < 0.25) {
          const [row, col] = occupied[Math.floor(next01() * occupied.length)];
          after = applyBlast(board, row, col);
          lastMove = { player, action: { type: "blast", row, col } };
        } else {
          const open = [0, 1, 2, 3, 4, 5, 6].filter((c) => landingRow(board, c) !== null);
          if (open.length === 0) break;
          const col = open[Math.floor(next01() * open.length)];
          after = board.map((r) => [...r]);
          after[landingRow(board, col)!][col] = player;
          lastMove = { player, action: { type: "drop", col } };
        }

        for (const tracked of [lastMove, undefined]) {
          const change = diffBoard({ prev: board, next: after, lastMove: tracked });
          seen.add(change.kind);
          expect(change.kind).not.toBe("snap");
          expect(count(board) - change.gone.length + change.arrivals.filter((a) => a.from === null).length).toBe(count(after));
          for (const { row, col, from } of change.arrivals) {
            expect(after[row][col]).not.toBeNull();
            if (from !== null) {
              expect(from).toBeLessThan(row);
              expect(board[from][col]).toBe(after[row][col]);
            }
          }
        }
        board = after;
        player = player === "red" ? "yellow" : "red";
      }
    }
    expect([...seen].sort()).toEqual(["blast", "drop"]);
  });

  it("reads vanished pieces as an undo unless the last move is that Blast", () => {
    const prev = empty();
    prev[5][3] = "red";
    prev[4][3] = "yellow";
    // Undoing both opening drops looks exactly like blasting them.
    expect(diffBoard({ prev, next: empty(), lastMove: null }).kind).toBe("lift");
    const lastMove: LastMove = { player: "red", action: { type: "blast", row: 5, col: 3 } };
    expect(diffBoard({ prev, next: empty(), lastMove }).kind).toBe("blast");
  });
});

describe("board effects", () => {
  it("stops asking for frames once everything has burnt out", () => {
    const context = new Proxy({} as Record<string | symbol, unknown>, {
      get: (target, key) => (key in target ? target[key] : () => {}),
    });
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue(context as unknown as never);
    let pending: ((time: number) => void) | null = null;
    const effects = createBoardEffects(canvas, {
      request: (callback) => {
        pending = callback;
        return 1;
      },
      cancel: () => {
        pending = null;
      },
    });

    effects.blast({ center: { x: 0, y: 0 }, pieces: [{ x: 0, y: 0, color: "red" }], size: 50 });
    effects.confetti({ from: { x: 0, y: 0 }, to: { x: 9, y: 9 }, colors: ["red"], size: 50 });
    let time = 0;
    let frames = 0;
    while (pending && frames < 500) {
      const callback: (time: number) => void = pending;
      pending = null;
      callback((time += 16));
      frames++;
    }
    expect(frames).toBeGreaterThan(10);
    expect(effects.running).toBe(false);
    expect(pending).toBeNull();
  });
});
