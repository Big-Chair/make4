import { Check, ChevronRight, Flame } from "lucide-react";
import { g } from "./ThemeContext";
import { currentStreak, isSolved, loadDaily, puzzleForDate } from "./puzzle";

export function DailyPuzzleCard({ onPlay }: { onPlay: () => void }) {
  const today = new Date();
  const puzzle = puzzleForDate(today);
  const daily = loadDaily();
  const solved = isSolved(daily, today);
  const streak = currentStreak(daily, today);

  return (
    <button
      type="button"
      onClick={onPlay}
      className="flex w-full items-center gap-3 rounded-2xl p-3 text-left cursor-pointer transition-transform hover:scale-[1.02] motion-reduce:transition-none motion-reduce:hover:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1ABCFE]"
      style={{ background: g.surface, border: `2px solid ${solved ? "#0ACF83" : "#A259FF"}`, color: g.text }}
    >
      <span aria-hidden="true" className="grid shrink-0 grid-cols-7 gap-0.5 rounded-lg p-1.5" style={{ background: g.boardInnerStart }}>
        {puzzle.position.board.flatMap((row, r) =>
          row.map((cell, c) => (
            <span
              key={`${r}-${c}`}
              className="h-[7px] w-[7px] rounded-full"
              style={{ background: cell === "red" ? "#F24E1E" : cell === "yellow" ? "#FFBF00" : g.cellBorder }}
            />
          )),
        )}
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base font-bold leading-tight">Daily Blast #{puzzle.number}</span>
        <span className="text-sm" style={{ color: g.textSecondary }}>
          Win in {puzzle.movesToWin}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 text-sm font-semibold">
          <span className="flex items-center gap-1">
            {solved && <Check size={16} color="#0ACF83" strokeWidth={3} />}
            {solved ? "Solved" : "Not solved yet"}
          </span>
          {streak > 0 && (
            <span className="flex items-center gap-1">
              <Flame size={15} color="#F24E1E" />
              {streak} day streak
            </span>
          )}
        </span>
      </span>

      <ChevronRight size={20} className="shrink-0" aria-hidden="true" />
    </button>
  );
}
