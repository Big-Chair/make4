// The last game started on this device, for the one-tap "Play" button. Online is
// not kept: opening the lobby isn't a game.
import { DIFFICULTIES, difficultyInfo, type Difficulty } from "./difficulty";
import type { GameMode } from "./StartScreen";

export interface Setup {
  mode: Exclude<GameMode, "online">;
  difficulty: Difficulty;
  timed: boolean;
  sound: boolean;
}

export const DEFAULT_SETUP: Setup = { mode: "bot", difficulty: "easy", timed: true, sound: true };

const KEY = "make4_lastSetup";

export function loadSetup(): Setup | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof value !== "object" || value === null) return null;
    const { mode, difficulty, timed, sound } = value as Record<string, unknown>;
    if (mode !== "local" && mode !== "bot") return null;
    if (!DIFFICULTIES.some((d) => d.value === difficulty)) return null;
    if (typeof timed !== "boolean" || typeof sound !== "boolean") return null;
    return { mode, difficulty: difficulty as Difficulty, timed, sound };
  } catch {
    return null;
  }
}

export function storeSetup(setup: Setup): void {
  writeStored(KEY, JSON.stringify(setup));
}

export function readStored(key: string): string {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

export function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked or full */
  }
}

/** Seconds per turn; 0 = no timer. */
export function timerSeconds({ mode, difficulty, timed }: Setup): number {
  if (!timed) return 0;
  return mode === "bot" ? difficultyInfo(difficulty).timer : 40;
}

export function quickPlayLabel({ mode, difficulty }: Setup): string {
  return mode === "bot" ? `Play — vs ${difficultyInfo(difficulty).label} bot` : "Play — 2 players";
}
