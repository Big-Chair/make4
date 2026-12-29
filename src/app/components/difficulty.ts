/**
 * difficulty.ts — the one list of bot difficulties: names, colours, turn timers.
 *
 * Every picker, label and timer reads this list. The timer is also what the
 * Leaderboard files a win under (Easy 40 s, Medium 35 s, Hard 30 s); Master
 * shares Hard's 30 s, so its wins land on the Hard tab.
 */
export type Difficulty = "easy" | "medium" | "hard" | "master";

export interface DifficultyInfo {
  value: Difficulty;
  label: string;
  /** One word on how it plays. */
  desc: string;
  color: string;
  /** Seconds per turn in a timed Match. */
  timer: number;
}

export const DIFFICULTIES: readonly DifficultyInfo[] = [
  { value: "easy", label: "Easy", desc: "Casual", color: "#0ACF83", timer: 40 },
  { value: "medium", label: "Medium", desc: "Balanced", color: "#1ABCFE", timer: 35 },
  { value: "hard", label: "Hard", desc: "Ruthless", color: "#F24E1E", timer: 30 },
  { value: "master", label: "Master", desc: "Good luck", color: "#A259FF", timer: 30 },
];

export function difficultyInfo(difficulty: Difficulty): DifficultyInfo {
  return DIFFICULTIES.find((d) => d.value === difficulty) ?? DIFFICULTIES[0];
}

/** The name a bot plays under, on the board and the Leaderboard. */
export function botName(difficulty: Difficulty): string {
  return `Bot (${difficulty})`;
}
