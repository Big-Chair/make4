/**
 * progress.ts — what this device's player has achieved. Local only, no network.
 *
 * A pure reducer plus a small localStorage store. Corrupt or foreign data starts
 * fresh.
 */
import { useSyncExternalStore } from "react";
import {
  Bomb, CalendarCheck, Crown, Flag, Flame, Gamepad2, Hammer, Medal, Puzzle,
  Rocket, Shield, ShieldCheck, Sparkles, Sprout, Swords, Trophy, type LucideIcon,
} from "lucide-react";
import { applyBlast } from "./blast";
import { DIFFICULTIES, type Difficulty } from "./difficulty";
import type { MatchMove } from "./engineTypes";
import type { GameMode } from "./StartScreen";
import { COLS, ROWS, hasConnect4, type Board } from "./useConnect4";

export const PROGRESS_KEY = "make4_progress_v1";
/** A win in this many of your own moves or fewer is a fast one (the minimum is 4). */
const FAST_WIN_MOVES = 6;

export type AchievementId =
  | "first-win" | "beat-easy" | "beat-medium" | "beat-hard" | "beat-master"
  | "streak-3" | "streak-7" | "blast-finish" | "no-blast" | "fast-win" | "comeback"
  | "blasts-10" | "games-10" | "games-50" | "daily-first" | "daily-week";

export interface Achievement {
  id: AchievementId;
  name: string;
  /** How to earn it. */
  description: string;
  icon: LucideIcon;
  /** A CSS colour; may be a theme variable. */
  color: string;
}

const RED = "#F24E1E";
const YELLOW = "var(--g-yellow)";
const PURPLE = "#A259FF";
const BLUE = "#1ABCFE";
const GREEN = "#0ACF83";

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: "first-win", name: "First four", description: "Win a game against the bot or online.", icon: Flag, color: GREEN },
  { id: "beat-easy", name: "Warm-up", description: "Beat the Easy bot.", icon: Sprout, color: GREEN },
  { id: "beat-medium", name: "Level up", description: "Beat the Medium bot.", icon: Swords, color: BLUE },
  { id: "beat-hard", name: "Giant slayer", description: "Beat the Hard bot.", icon: Shield, color: RED },
  { id: "beat-master", name: "Grandmaster", description: "Beat the Master bot.", icon: Crown, color: PURPLE },
  { id: "streak-3", name: "Hat trick", description: "Win 3 games in a row.", icon: Flame, color: YELLOW },
  { id: "streak-7", name: "Unstoppable", description: "Win 7 games in a row.", icon: Trophy, color: RED },
  { id: "blast-finish", name: "Big finish", description: "Win with your Blast as the final move.", icon: Bomb, color: PURPLE },
  { id: "no-blast", name: "Saved for later", description: "Win without using your Blast.", icon: ShieldCheck, color: BLUE },
  { id: "fast-win", name: "Lightning", description: `Win in ${FAST_WIN_MOVES} moves or fewer.`, icon: Rocket, color: YELLOW },
  { id: "comeback", name: "Great escape", description: "Blast away an immediate threat, then win.", icon: Sparkles, color: PURPLE },
  { id: "blasts-10", name: "Demolition crew", description: "Use 10 Blasts.", icon: Hammer, color: RED },
  { id: "games-10", name: "Regular", description: "Play 10 games.", icon: Gamepad2, color: BLUE },
  { id: "games-50", name: "Devoted", description: "Play 50 games.", icon: Medal, color: YELLOW },
  { id: "daily-first", name: "Puzzler", description: "Solve a daily puzzle.", icon: Puzzle, color: GREEN },
  { id: "daily-week", name: "Seven days straight", description: "Solve the daily puzzle 7 days in a row.", icon: CalendarCheck, color: BLUE },
];

export interface Progress {
  version: 1;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  bestStreak: number;
  /** Unassisted wins against each bot level. */
  winsBy: Record<Difficulty, number>;
  /** Fewest own moves in a win. */
  fastestWin: number | null;
  blasts: number;
  blastWins: number;
  dailyBest: number;
  /** When each achievement was earned (ms since the epoch). */
  unlocked: Partial<Record<AchievementId, number>>;
}

export interface FinishedMatch {
  mode: GameMode;
  difficulty: Difficulty;
  /** "none": two players on one device, so there is no "you". */
  result: "win" | "loss" | "draw" | "none";
  myColor: "red" | "yellow";
  /** Empty when the log was lost; nothing move-based is counted then. */
  moves: MatchMove[];
  assisted: boolean;
}

export interface ProgressUpdate {
  progress: Progress;
  unlocked: Achievement[];
}

export function emptyProgress(): Progress {
  return {
    version: 1,
    games: 0, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0,
    winsBy: { easy: 0, medium: 0, hard: 0, master: 0 },
    fastestWin: null,
    blasts: 0, blastWins: 0, dailyBest: 0,
    unlocked: {},
  };
}

// ─── Reducer ───

function canWinByDrop(board: Board, color: "red" | "yellow"): boolean {
  for (let c = 0; c < COLS; c++) {
    let row = ROWS - 1;
    while (row >= 0 && board[row][c] !== null) row--;
    if (row < 0) continue;
    const next = board.map((r) => [...r]);
    next[row][c] = color;
    if (hasConnect4(next, color)) return true;
  }
  return false;
}

/** A Blast that removed every immediate winning Drop the opponent had. */
function defusedThreat(move: MatchMove): boolean {
  if (move.action.type !== "blast") return false;
  const them = move.player === "red" ? "yellow" : "red";
  if (!canWinByDrop(move.before.board, them)) return false;
  const after = applyBlast(move.before.board, move.action.row, move.action.col);
  return !hasConnect4(after, them) && !canWinByDrop(after, them);
}

function award(progress: Progress, ids: AchievementId[], now: number): ProgressUpdate {
  const fresh = ids.filter((id) => progress.unlocked[id] === undefined);
  if (fresh.length === 0) return { progress, unlocked: [] };
  const unlocked = { ...progress.unlocked };
  for (const id of fresh) unlocked[id] = now;
  return {
    progress: { ...progress, unlocked },
    unlocked: ACHIEVEMENTS.filter((a) => fresh.includes(a.id)),
  };
}

export function applyMatch(prev: Progress, match: FinishedMatch, now: number): ProgressUpdate {
  const { mode, difficulty, result, myColor, moves, assisted } = match;
  const next: Progress = { ...prev, winsBy: { ...prev.winsBy }, games: prev.games + 1 };
  const earned: AchievementId[] = [];

  const mine = moves.filter((m) => m.player === myColor);
  const myBlasts = result === "none" ? 0 : mine.filter((m) => m.action.type === "blast").length;
  next.blasts += myBlasts;

  // An assisted win counts as a game and nothing else: it neither extends nor
  // breaks the streak.
  if (result === "win" && !assisted) {
    next.wins += 1;
    next.streak += 1;
    next.bestStreak = Math.max(next.bestStreak, next.streak);
    earned.push("first-win");
    if (mode === "bot") {
      next.winsBy[difficulty] += 1;
      earned.push(`beat-${difficulty}`);
    }

    if (mine.length > 0) {
      const ownMoves = mine.filter((m) => m.action.type !== "timeout").length;
      next.fastestWin = next.fastestWin === null ? ownMoves : Math.min(next.fastestWin, ownMoves);
      if (ownMoves <= FAST_WIN_MOVES) earned.push("fast-win");

      const last = moves[moves.length - 1];
      if (last.player === myColor && last.action.type === "blast") {
        next.blastWins += 1;
        earned.push("blast-finish");
      }
      const hadToken = myColor === "red" ? mine[0].before.redBlastToken : mine[0].before.yellowBlastToken;
      if (hadToken && myBlasts === 0) earned.push("no-blast");
      if (mine.some(defusedThreat)) earned.push("comeback");
    }
  } else if (result === "loss") {
    next.losses += 1;
    next.streak = 0;
  } else if (result === "draw") {
    next.draws += 1;
    next.streak = 0;
  }

  if (next.streak >= 3) earned.push("streak-3");
  if (next.streak >= 7) earned.push("streak-7");
  if (!assisted && next.blasts >= 10) earned.push("blasts-10");
  if (next.games >= 10) earned.push("games-10");
  if (next.games >= 50) earned.push("games-50");

  return award(next, earned, now);
}

export function applyDaily(prev: Progress, streak: number, now: number): ProgressUpdate {
  const next = { ...prev, dailyBest: Math.max(prev.dailyBest, streak) };
  const earned: AchievementId[] = [];
  if (streak >= 1) earned.push("daily-first");
  if (streak >= 7) earned.push("daily-week");
  return award(next, earned, now);
}

// ─── Store ───

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Stored text to Progress. Anything that does not validate is a fresh start. */
export function parseProgress(raw: string | null): Progress {
  if (raw === null) return emptyProgress();
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.version !== 1) return emptyProgress();
    const { winsBy, unlocked, fastestWin } = data;
    const counts = ["games", "wins", "losses", "draws", "streak", "bestStreak", "blasts", "blastWins", "dailyBest"] as const;
    if (!counts.every((k) => isCount(data[k]))) return emptyProgress();
    if (!isRecord(winsBy) || !DIFFICULTIES.every((d) => isCount(winsBy[d.value]))) return emptyProgress();
    if (fastestWin !== null && !isCount(fastestWin)) return emptyProgress();
    if (!isRecord(unlocked) || !Object.values(unlocked).every((v) => typeof v === "number")) {
      return emptyProgress();
    }
    return data as unknown as Progress;
  } catch {
    return emptyProgress();
  }
}

function readRaw(): string | null {
  try {
    return localStorage.getItem(PROGRESS_KEY);
  } catch {
    return null;
  }
}

/** Cached by stored text, so snapshots keep their identity between changes. */
let cache: { raw: string | null; value: Progress } | null = null;
const listeners = new Set<() => void>();

export function getProgress(): Progress {
  const raw = readRaw();
  if (!cache || cache.raw !== raw) cache = { raw, value: parseProgress(raw) };
  return cache.value;
}

function commit({ progress, unlocked }: ProgressUpdate): Achievement[] {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Full or blocked storage: keep it in memory for this visit.
  }
  cache = { raw: readRaw(), value: progress };
  listeners.forEach((listener) => listener());
  return unlocked;
}

/** Record one finished Match. Returns the achievements it newly unlocked. */
export function recordFinishedMatch(match: FinishedMatch): Achievement[] {
  return commit(applyMatch(getProgress(), match, Date.now()));
}

/** Record a solved daily puzzle and the current run of days. */
export function recordDailySolved(streak: number): Achievement[] {
  return commit(applyDaily(getProgress(), streak, Date.now()));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, getProgress);
}
