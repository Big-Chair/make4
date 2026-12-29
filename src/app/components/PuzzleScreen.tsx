import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { ArrowLeft, Bomb, Flame, RotateCcw, Share2 } from "lucide-react";
import { GameBoard } from "./GameBoard";
import { g } from "./ThemeContext";
import type { TokenConfig } from "./tokens";
import type { EngineAction, Position } from "./engineTypes";
import { applyAction, bestDefence, winningCellsOf, winningMoves, type Defence, type Outcome } from "./puzzleSolver";
import {
  currentStreak,
  failedTries,
  formatCountdown,
  isSolved,
  loadDaily,
  msUntilNextPuzzle,
  puzzleForDate,
  recordFail,
  recordSolve,
  saveDaily,
  shareText,
  type DailyState,
} from "./puzzle";
import { recordDailySolved, type Achievement } from "./progress";
import { ResultBadges } from "./ResultBadges";
import { playBlast, playClick, playDraw, playDrop, playHover, playReset, playWin } from "./useSoundEffects";

const REPLY_DELAY_MS = 700;
const HINT_AFTER = 2;
const SHOW_MOVE_AFTER = 3;

interface PuzzleScreenProps {
  onExit: () => void;
  soundEnabled: boolean;
  /** Red's token. */
  token?: TokenConfig;
}

export function PuzzleScreen(props: PuzzleScreenProps) {
  // Fixed for the visit, so midnight cannot swap the puzzle mid-try.
  const [day, setDay] = useState(() => new Date());
  return <PuzzleDay key={day.getTime()} day={day} onNewDay={() => setDay(new Date())} {...props} />;
}

export default PuzzleScreen;

interface Play {
  position: Position;
  outcome: Outcome;
  movesUsed: number;
  lastMove: { player: "red" | "yellow"; action: EngineAction } | null;
  phase: "play" | "reply" | "solved" | "failed";
  reason: string;
}

function describe(action: EngineAction): string {
  return action.type === "drop"
    ? `drop in column ${action.col + 1}`
    : `Blast the piece in column ${action.col + 1}, row ${6 - action.row} from the bottom`;
}

function PuzzleDay({ day, onNewDay, onExit, soundEnabled, token }: PuzzleScreenProps & { day: Date; onNewDay: () => void }) {
  const [puzzle] = useState(() => puzzleForDate(day));
  const [daily, setDaily] = useState(loadDaily);
  const dailyRef = useRef(daily);
  const startPlay = (phase: Play["phase"]): Play => ({
    position: puzzle.position,
    outcome: null,
    movesUsed: 0,
    lastMove: null,
    phase,
    reason: "",
  });
  const [play, setPlay] = useState<Play>(() => startPlay(isSolved(daily, day) ? "solved" : "play"));
  const [tryId, setTryId] = useState(0);
  const [blastMode, setBlastMode] = useState(false);
  const [shownMove, setShownMove] = useState<EngineAction | null>(null);
  const [unlocked, setUnlocked] = useState<Achievement[]>([]);
  const reducedMotion = useReducedMotion() ?? false;
  const replyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(replyTimer.current), []);

  const sound = (effect: () => void) => {
    if (soundEnabled) effect();
  };

  const remember = (next: DailyState) => {
    dailyRef.current = next;
    saveDaily(next);
    setDaily(next);
  };

  const solve = (next: Play) => {
    // Badges are for the day's first solve only; a replay or another tab's solve does not count.
    const first = !isSolved(dailyRef.current, day) && !isSolved(loadDaily(), day);
    const record = recordSolve(dailyRef.current, day);
    remember(record);
    if (first) setUnlocked(recordDailySolved(currentStreak(record, day)));
    setPlay({ ...next, phase: "solved" });
    sound(playWin);
  };

  const countFail = () => remember(recordFail(dailyRef.current, day));

  const showFail = (next: Play, reason: string) => {
    setPlay({ ...next, phase: "failed", reason });
    sound(playDraw);
  };

  const fail = (next: Play, reason: string) => {
    countFail();
    showFail(next, reason);
  };

  /** Show Yellow's answer. A failed try is already counted by then. */
  const reply = (afterRed: Play, defence: Defence | null) => {
    if (!defence) return showFail(afterRed, "Yellow can escape that.");
    sound(defence.action.type === "blast" ? playBlast : playDrop);
    const next: Play = {
      ...afterRed,
      position: defence.position,
      outcome: defence.outcome,
      lastMove: { player: "yellow", action: defence.action },
      phase: "play",
    };
    if (defence.outcome === "red") solve(next);
    else if (defence.outcome === "yellow") showFail(next, "Yellow gets four first.");
    else if (defence.holds === Infinity) showFail(next, "Yellow can escape that.");
    else setPlay(next);
  };

  const move = (action: EngineAction) => {
    const { position, outcome } = applyAction(play.position, action);
    const next: Play = {
      position,
      outcome,
      movesUsed: play.movesUsed + 1,
      lastMove: { player: "red", action },
      phase: "reply",
      reason: "",
    };
    setBlastMode(false);
    setShownMove(null);
    sound(action.type === "blast" ? playBlast : playDrop);
    if (outcome === "red") solve(next);
    else if (outcome === "yellow") fail(next, "That Blast gave Yellow four.");
    else if (outcome === "draw") fail(next, "The board is full, so it is a draw.");
    else if (next.movesUsed === puzzle.movesToWin) fail(next, "Out of moves, and no four yet.");
    else {
      const defence = bestDefence(position, puzzle.movesToWin - next.movesUsed);
      // Counted now, so leaving before Yellow answers does not take the try back.
      if (!defence || defence.holds === Infinity) countFail();
      setPlay(next);
      replyTimer.current = setTimeout(() => reply(next, defence), REPLY_DELAY_MS);
    }
    return true;
  };

  const canMove = play.phase === "play";
  const { board } = play.position;
  const redHasBlast = play.position.redBlastToken;

  const onDrop = (col: number) => canMove && board[0][col] === null && move({ type: "drop", col });
  const onBlast = (row: number, col: number) =>
    canMove && redHasBlast && board[row][col] !== null && move({ type: "blast", row, col });
  const toggleBlast = () => {
    if (!canMove || !redHasBlast) return;
    sound(playClick);
    setBlastMode((on) => !on);
  };

  const retry = () => {
    clearTimeout(replyTimer.current);
    sound(playReset);
    setBlastMode(false);
    setShownMove(null);
    setPlay(startPlay("play"));
    setTryId((id) => id + 1);
  };

  const failed = failedTries(daily, day);
  const solvedToday = isSolved(daily, day);
  const movesLeft = puzzle.movesToWin - play.movesUsed;

  const winner = play.outcome;
  const winningCells = winner === "red" || winner === "yellow" ? winningCellsOf(board, winner) : null;

  const status =
    play.phase === "failed" ? play.reason
    : play.phase === "solved" ? (play.outcome ? "Solved! Nicely done." : "You solved today's puzzle.")
    : play.phase === "reply" ? "Yellow is thinking…"
    : blastMode ? "Pick any piece to Blast."
    : play.movesUsed ? "Good move. Keep going."
    : "Your turn.";

  return (
    <div className="dp-root" style={{ background: g.bg, color: g.text }}>
      <style>{LAYOUT_CSS}</style>
      <div className="dp-wrap">
        <header className="dp-head">
          <button type="button" className={`${BUTTON} dp-back`} style={{ background: g.surface }} onClick={onExit} aria-label="Back">
            <ArrowLeft size={20} />
          </button>
          <div>
            <p className="text-sm font-semibold" style={{ color: g.textSecondary }}>
              Daily Blast #{puzzle.number}
            </p>
            <h1 className="text-2xl font-bold leading-tight">
              <span style={{ color: "#F24E1E" }}>Red</span> to win in {puzzle.movesToWin}
            </h1>
          </div>
        </header>

        <div className="dp-board">
          <GameBoard
            key={tryId}
            board={board}
            currentPlayer={play.position.toMove}
            winner={winner}
            winningCells={winningCells}
            onDrop={onDrop}
            onBlast={onBlast}
            hasBlastToken={redHasBlast}
            blastMode={blastMode}
            disabled={!canMove}
            onToggleBlast={toggleBlast}
            onHover={() => sound(playHover)}
            p1Token={token}
            reducedMotion={reducedMotion}
            lastMove={play.lastMove}
            hint={canMove ? shownMove : null}
            cellSize="var(--dp-cell)"
          />
        </div>

        <section className="dp-panel">
          <p role="status" className="text-base font-semibold" style={{ minHeight: "1.5em" }}>
            {status}
          </p>

          {play.phase !== "solved" && (
            <>
              <p className="text-sm" style={{ color: g.textSecondary }}>
                Moves left: <strong>{movesLeft}</strong>
                {" · "}
                {play.position.yellowBlastToken ? "Yellow still has a Blast" : "Yellow has no Blast"}
              </p>
              <button
                type="button"
                className={BUTTON}
                style={{
                  background: blastMode ? "#A259FF" : g.surface,
                  color: blastMode ? "#fff" : g.text,
                  border: "2px solid #A259FF",
                  opacity: redHasBlast ? 1 : 0.6,
                }}
                onClick={toggleBlast}
                disabled={!canMove || !redHasBlast}
                aria-pressed={blastMode}
              >
                <Bomb size={18} />
                {redHasBlast ? (blastMode ? "Cancel Blast" : "Use Blast Token") : "No Blast Token"}
              </button>
            </>
          )}

          {play.phase === "failed" && (
            <button type="button" autoFocus className={BUTTON} style={{ background: "#0ACF83", color: "#1E1E1E" }} onClick={retry}>
              <RotateCcw size={18} />
              Try again
            </button>
          )}

          {!solvedToday && failed >= HINT_AFTER && play.phase !== "reply" && (
            <p className="text-sm rounded-xl px-3 py-2" style={{ background: g.surface }}>
              Hint: {puzzle.hint}
            </p>
          )}
          {!solvedToday && failed >= SHOW_MOVE_AFTER && canMove &&
            (shownMove ? (
              <p className="text-sm font-semibold">Try this: {describe(shownMove)}.</p>
            ) : (
              <button
                type="button"
                className={BUTTON}
                style={{ background: g.surface }}
                onClick={() => setShownMove(winningMoves(play.position, movesLeft)[0] ?? null)}
              >
                Show the move
              </button>
            ))}

          {play.phase === "solved" && (
            <Solved
              day={day}
              number={puzzle.number}
              tries={failed + 1}
              streak={currentStreak(daily, day)}
              best={daily.best}
              unlocked={unlocked}
              onNewDay={onNewDay}
              onReplay={retry}
              onShareClick={() => sound(playClick)}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function Solved({
  day,
  number,
  tries,
  streak,
  best,
  unlocked,
  onNewDay,
  onReplay,
  onShareClick,
}: {
  day: Date;
  number: number;
  tries: number;
  streak: number;
  best: number;
  unlocked: Achievement[];
  onNewDay: () => void;
  onReplay: () => void;
  onShareClick: () => void;
}) {
  const [now, setNow] = useState(() => new Date());
  const [feedback, setFeedback] = useState("");
  const [manualText, setManualText] = useState("");
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const wait = msUntilNextPuzzle({ date: day, now });

  const share = async () => {
    onShareClick();
    const text = shareText({ number, tries, streak, url: window.location.origin });
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Copied to clipboard");
    } catch {
      setFeedback("Couldn't copy. Select the text below.");
      setManualText(text);
    }
  };

  return (
    <>
      <p className="flex items-center justify-center gap-2 text-lg font-bold">
        <Flame size={22} color="#F24E1E" />
        {streak} day streak
      </p>
      <p className="text-sm" style={{ color: g.textSecondary }}>
        Solved in {tries} {tries === 1 ? "try" : "tries"} · Best streak {best}
      </p>
      <ResultBadges unlocked={unlocked} />
      <button type="button" className={BUTTON} style={{ background: "#1ABCFE", color: "#1E1E1E" }} onClick={share}>
        <Share2 size={18} />
        Share result
      </button>
      <p aria-live="polite" className="text-sm font-semibold">{feedback}</p>
      {manualText && (
        <textarea
          readOnly
          rows={3}
          value={manualText}
          aria-label="Your result"
          className="w-full rounded-lg p-2 text-sm"
          style={{ background: g.inputBg, color: g.inputText }}
          onFocus={(e) => e.target.select()}
        />
      )}
      {wait > 0 ? (
        <p className="text-sm" style={{ color: g.textSecondary }}>
          Next puzzle in <strong className="tabular-nums">{formatCountdown(wait)}</strong>
        </p>
      ) : (
        <button type="button" className={BUTTON} style={{ background: "#0ACF83", color: "#1E1E1E" }} onClick={onNewDay}>
          Play the new puzzle
        </button>
      )}
      <button type="button" className={BUTTON} style={{ background: g.surface }} onClick={onReplay}>
        <RotateCcw size={18} />
        Play again
      </button>
    </>
  );
}

const BUTTON =
  "flex items-center justify-center gap-2 min-h-11 min-w-11 px-4 rounded-xl font-semibold cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1ABCFE]";

// The cell size leaves room for the header and panel around the board: stacked in
// portrait, side by side in landscape.
const LAYOUT_CSS = `
.dp-root { height: 100vh; height: 100dvh; overflow: hidden auto; display: flex; }
.dp-wrap {
  --dp-cell: min(72px, calc((100vw - 68px) / 7), max(30px, calc((100dvh - 340px) / 6)));
  margin: auto; width: 100%; padding: 8px; display: grid; justify-items: center; gap: 10px;
  grid-template-areas: "head" "board" "panel";
}
.dp-head { grid-area: head; display: flex; align-items: center; gap: 12px; width: 100%; max-width: 340px; }
.dp-board { grid-area: board; }
.dp-panel { grid-area: panel; display: flex; flex-direction: column; align-items: stretch; gap: 8px; width: 100%; max-width: 340px; text-align: center; }
@media (orientation: landscape) and (min-width: 600px) {
  .dp-wrap {
    --dp-cell: min(76px, max(28px, calc((100dvh - 150px) / 6)), calc((100vw - 380px) / 7));
    width: auto; column-gap: 24px; row-gap: 8px; align-content: center;
    grid-template-columns: auto minmax(240px, 320px);
    grid-template-areas: "board head" "board panel";
    grid-template-rows: auto 1fr;
  }
  .dp-board { align-self: center; }
  .dp-panel { align-self: start; }
}
`;
