/**
 * ProgressCard — the start screen's "your record" card, with every stat and
 * badge behind one button.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { Check, Flame, Lock, Trophy, X } from "lucide-react";
import { DIFFICULTIES } from "./difficulty";
import { ACHIEVEMENTS, useProgress, type Progress } from "./progress";
import { g } from "./ThemeContext";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-figma-blue";

function LevelMarks({ progress }: { progress: Progress }) {
  return (
    <ul className="grid grid-cols-4 gap-2" aria-label="Bot levels">
      {DIFFICULTIES.map(({ value, label, color }) => {
        const beaten = progress.winsBy[value] > 0;
        return (
          <li key={value} className="flex flex-col items-center gap-1">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-full"
              style={{ background: beaten ? color : "transparent", border: `2px solid ${color}` }}
            >
              {beaten && <Check size={16} strokeWidth={3} color="#1E1E1E" aria-hidden />}
            </span>
            <span className="text-xs text-g-text-secondary">{label}</span>
            <span className="sr-only">{beaten ? "beaten" : "not beaten yet"}</span>
          </li>
        );
      })}
    </ul>
  );
}

function AllStats({ progress }: { progress: Progress }) {
  const stats: [string, string | number][] = [
    ["Games", progress.games],
    ["Wins", progress.wins],
    ["Losses", progress.losses],
    ["Draws", progress.draws],
    ["Win streak", progress.streak],
    ["Best streak", progress.bestStreak],
    ["Fastest win", progress.fastestWin === null ? "-" : `${progress.fastestWin} moves`],
    ["Blasts used", progress.blasts],
    ["Blast finishes", progress.blastWins],
    ["Daily streak best", progress.dailyBest],
    ...DIFFICULTIES.map((d): [string, number] => [`${d.label} wins`, progress.winsBy[d.value]]),
  ];

  return (
    <>
      <dl className="mt-4 grid grid-cols-2 gap-2">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-g-surface-subtle border border-g-border px-3 py-2">
            <dt className="text-xs text-g-text-secondary">{label}</dt>
            <dd className="text-lg text-g-text tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-5 text-base text-g-text">Badges</h3>
      <ul className="mt-2 flex flex-col gap-2">
        {ACHIEVEMENTS.map(({ id, name, description, icon: Icon, color }) => {
          const earned = progress.unlocked[id] !== undefined;
          return (
            <li key={id} className="flex items-center gap-3 rounded-xl border border-g-border px-3 py-2">
              <span
                className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full"
                style={{
                  background: earned ? `color-mix(in srgb, ${color} 18%, transparent)` : g.surface,
                }}
              >
                {earned ? <Icon size={20} color={color} aria-hidden /> : <Lock size={18} color={g.textMuted} aria-hidden />}
              </span>
              <span className="flex-1">
                <span className="block text-sm text-g-text">{name}</span>
                <span className="block text-xs text-g-text-secondary">{description}</span>
              </span>
              <span className="text-xs text-g-text-secondary">{earned ? "Earned" : "Locked"}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function ProgressCard() {
  const progress = useProgress();
  const earned = ACHIEVEMENTS.filter((a) => progress.unlocked[a.id] !== undefined).length;
  const isNew = progress.games === 0 && earned === 0;

  return (
    <section
      aria-label="Your progress"
      className="w-full min-w-[270px] max-w-[340px] rounded-2xl bg-g-surface-subtle border border-g-border p-4"
    >
      {isNew ? (
        <div className="flex items-center gap-3">
          <Trophy size={28} color={g.yellow} aria-hidden className="flex-shrink-0" />
          <div>
            <h2 className="text-base text-g-text">Your record starts here</h2>
            <p className="text-sm text-g-text-secondary">Finish a game to start a streak and earn badges.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-g-text">
              <Flame size={22} color={progress.streak > 0 ? "#F24E1E" : g.textMuted} aria-hidden />
              <span className="text-2xl tabular-nums">{progress.streak}</span>
              <span className="text-sm text-g-text-secondary">win streak</span>
            </p>
            <p className="text-sm text-g-text-secondary">
              {earned}/{ACHIEVEMENTS.length} badges
            </p>
          </div>
          <LevelMarks progress={progress} />
        </>
      )}

      <Dialog.Root>
        <Dialog.Trigger
          className={`mt-3 min-h-11 w-full cursor-pointer rounded-xl bg-g-surface border border-g-border text-sm text-g-text ${FOCUS}`}
        >
          {isNew ? "See badges to earn" : "Stats and badges"}
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-g-overlay backdrop-blur-sm" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 z-[60] max-h-[85vh] w-[calc(100vw-32px)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto custom-scrollbar rounded-3xl border border-g-border p-5"
            style={{ background: g.bgElevated }}
          >
            <div className="flex items-center justify-between gap-3">
              <Dialog.Title className="text-xl text-g-text">Your record</Dialog.Title>
              <Dialog.Close
                aria-label="Close"
                className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-g-surface ${FOCUS}`}
              >
                <X size={18} color={g.text} aria-hidden />
              </Dialog.Close>
            </div>
            <Dialog.Description className="text-sm text-g-text-secondary">
              Saved on this device. {earned} of {ACHIEVEMENTS.length} badges earned.
            </Dialog.Description>
            <AllStats progress={progress} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
