/**
 * puzzle.ts — which puzzle is today's, and the player's daily record. All dates
 * are the player's local calendar days.
 */
import type { Position } from "./engineTypes";
import { PUZZLE_BANK, type BankEntry } from "./puzzleBank";

export const DAILY_STORAGE_KEY = "make4_daily_v1";
/** Puzzle #1. A Monday, so bank order lines up with the week. */
const FIRST_DAY = { year: 2026, month: 11, day: 28 };

export interface DailyPuzzle {
  number: number;
  position: Position;
  movesToWin: number;
  hint: string;
}

export interface DailyState {
  /** Solved days as YYYY-MM-DD, oldest first. */
  solved: string[];
  /** Failed tries on one day. */
  attempts: { date: string; failed: number };
  best: number;
}

/** Calendar-day count, so DST and time zones cannot make a day 23 or 25 hours "short". */
const dayIndex = (d: { year: number; month: number; day: number }) => Date.UTC(d.year, d.month, d.day) / 86_400_000;
const indexOf = (date: Date) => dayIndex({ year: date.getFullYear(), month: date.getMonth(), day: date.getDate() });
const EPOCH = dayIndex(FIRST_DAY);

const keyOfIndex = (index: number) => new Date(index * 86_400_000).toISOString().slice(0, 10);
export const dateKey = (date: Date) => keyOfIndex(indexOf(date));
const indexOfKey = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000;

const mod = ({ value, size }: { value: number; size: number }) => ((value % size) + size) % size;

/**
 * Bank slot for a day. Each run of `size` days uses every puzzle once; within a
 * run, Mondays take the easiest ones, then Tuesdays, up to Sundays.
 */
function bankSlot({ offset, size }: { offset: number; size: number }): number {
  const position = mod({ value: offset, size });
  const cycleStart = offset - position;
  const weekday = (day: number) => mod({ value: cycleStart + day, size: 7 });
  let rank = 0;
  for (let day = 0; day < size; day++) {
    if (weekday(day) < weekday(position) || (weekday(day) === weekday(position) && day < position)) rank++;
  }
  return rank;
}

export function parseEntry([rows, , tokens]: BankEntry): Position {
  return {
    board: rows.split("/").map((row) => [...row].map((c) => (c === "R" ? "red" : c === "Y" ? "yellow" : null))),
    toMove: "red",
    redBlastToken: tokens.includes("r"),
    yellowBlastToken: tokens.includes("y"),
  };
}

export function puzzleForDate(date: Date): DailyPuzzle {
  const offset = indexOf(date) - EPOCH;
  const entry = PUZZLE_BANK[bankSlot({ offset, size: PUZZLE_BANK.length })];
  return { number: Math.max(1, offset + 1), position: parseEntry(entry), movesToWin: entry[1], hint: entry[3] };
}

const emptyState = (): DailyState => ({ solved: [], attempts: { date: "", failed: 0 }, best: 0 });

const isDayKey = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const count = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0);

export function loadDaily(): DailyState {
  try {
    const raw = JSON.parse(localStorage.getItem(DAILY_STORAGE_KEY) ?? "null");
    if (!raw || typeof raw !== "object") return emptyState();
    return {
      solved: Array.isArray(raw.solved) ? [...new Set<string>(raw.solved.filter(isDayKey))].sort() : [],
      attempts: isDayKey(raw.attempts?.date)
        ? { date: raw.attempts.date, failed: count(raw.attempts.failed) }
        : emptyState().attempts,
      best: count(raw.best),
    };
  } catch {
    return emptyState();
  }
}

export function saveDaily(state: DailyState): void {
  try {
    localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage blocked or full: the record lasts for this visit only */
  }
}

export const isSolved = (state: DailyState, date: Date) => state.solved.includes(dateKey(date));

export const failedTries = (state: DailyState, date: Date) =>
  state.attempts.date === dateKey(date) ? state.attempts.failed : 0;

/** Consecutive solved days ending today, or yesterday while today is still open. */
export function currentStreak(state: DailyState, date: Date): number {
  const solved = new Set(state.solved.map(indexOfKey));
  let day = indexOf(date);
  if (!solved.has(day)) day--;
  let streak = 0;
  while (solved.has(day - streak)) streak++;
  return streak;
}

export function recordFail(state: DailyState, date: Date): DailyState {
  if (isSolved(state, date)) return state;
  return { ...state, attempts: { date: dateKey(date), failed: failedTries(state, date) + 1 } };
}

export function recordSolve(state: DailyState, date: Date): DailyState {
  if (isSolved(state, date)) return state;
  const next = {
    ...state,
    solved: [...state.solved, dateKey(date)].sort().slice(-1000),
    attempts: { date: dateKey(date), failed: failedTries(state, date) },
  };
  return { ...next, best: Math.max(state.best, currentStreak(next, date)) };
}

/** Spoiler-free result for sharing. */
export function shareText(result: { number: number; tries: number; streak: number; url: string }): string {
  const { number, tries, streak, url } = result;
  const flame = streak > 0 ? ` 🔥 ${streak}` : "";
  return `Make 4 Daily #${number} — solved in ${tries} ${tries === 1 ? "try" : "tries"}${flame}\n${url}`;
}

/** Time from `now` to the local midnight that ends `date`. */
export function msUntilNextPuzzle({ date, now }: { date: Date; now: Date }): number {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return Math.max(0, midnight.getTime() - now.getTime());
}

export function formatCountdown(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}
