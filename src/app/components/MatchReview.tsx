/**
 * MatchReview — "Review my game" inside the result card: accuracy, a win-chance
 * chart and a small board to step through the moves. Nothing is analysed until
 * asked; unmounting cancels.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { blastTargets } from "./blast";
import type { EngineAction, MatchMove } from "./engineTypes";
import {
  actionName,
  describeMove,
  landingRow,
  reviewMatch,
  sameAction,
  type MatchReviewResult,
  type MoveLabel,
  type ReviewedMove,
} from "./reviewMatch";
import { g, useTheme } from "./ThemeContext";
import { defaultTokenFor, getTokenVisuals, type TokenConfig } from "./tokens";
import type { Board } from "./useConnect4";

type Color = "red" | "yellow";

const MIN_MOVES = 4;
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-figma-blue";
const BETTER = "#0ACF83";

const LABELS: Record<MoveLabel, { text: string; color: string }> = {
  best: { text: "Best", color: BETTER },
  good: { text: "Good", color: "#1ABCFE" },
  inaccuracy: { text: "Inaccuracy", color: "#FFBF00" },
  mistake: { text: "Mistake", color: "#FF8A3D" },
  blunder: { text: "Blunder", color: "#F24E1E" },
  "missed-win": { text: "Missed win", color: "#A259FF" },
  timeout: { text: "Timeout", color: "#888888" },
  unrated: { text: "Not rated", color: "#888888" },
};

/** The cells an action marks on the Board it was played from, as "row,col". */
function markedCells(board: Board, action: EngineAction): Set<string> {
  if (action.type === "blast") {
    return new Set(blastTargets(board, action.row, action.col).map(([r, c]) => `${r},${c}`));
  }
  const row = landingRow(board, action.col);
  return new Set(row < 0 ? [] : [`${row},${action.col}`]);
}

function Disc({ color, config, faded }: { color: Color; config: TokenConfig; faded?: boolean }) {
  const visuals = getTokenVisuals(config, color);
  return (
    <span
      className="absolute inset-[10%] flex items-center justify-center overflow-hidden rounded-full"
      style={{ background: visuals.bg, border: `1px solid ${visuals.highlight}`, opacity: faded ? 0.6 : 1 }}
    >
      {visuals.imageUrl && <img src={visuals.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      {visuals.emoji && <span className="relative text-[11px] leading-none">{visuals.emoji}</span>}
    </span>
  );
}

function MiniBoard({ reviewed, tokens }: { reviewed: ReviewedMove; tokens: Record<Color, TokenConfig> }) {
  const { move, best } = reviewed;
  const { board } = move.before;
  const { action } = move;
  const played = action.type === "timeout" ? null : action;
  const better = best && played && !sameAction(best, played) ? best : null;
  const playedCells = played ? markedCells(board, played) : new Set<string>();
  const betterCells = better ? markedCells(board, better) : new Set<string>();
  // The light board is mid-lavender, so the marks need darker shades there.
  const { isDark } = useTheme();
  const betterRing = isDark ? BETTER : "#05603D";
  const blastRing = isDark ? "#A259FF" : "#4B1A99";

  return (
    <div
      role="img"
      aria-label={
        played
          ? `Board with ${actionName(played)} played${better ? `; better was ${actionName(better)}` : ""}`
          : "Board when the clock ran out"
      }
      className="mx-auto grid w-full max-w-[260px] grid-cols-7 gap-0.5 rounded-xl p-1.5"
      style={{ background: g.boardInnerStart, border: `1px solid ${g.boardBorder}` }}
    >
      {board.map((row, r) =>
        row.map((cell, c) => {
          const key = `${r},${c}`;
          const isPlayed = playedCells.has(key);
          const isBetter = betterCells.has(key);
          return (
            <span
              key={key}
              data-played={isPlayed || undefined}
              data-better={isBetter || undefined}
              className="relative aspect-square rounded-full"
              style={{
                background: g.cellEmptyCenter,
                outline: isPlayed
                  ? `2px solid ${played?.type === "blast" ? blastRing : g.text}`
                  : undefined,
                outlineOffset: "-1px",
              }}
            >
              {cell && <Disc color={cell} config={tokens[cell]} />}
              {isPlayed && played?.type === "drop" && <Disc color={move.player} config={tokens[move.player]} faded />}
              {isBetter && (
                <span className="absolute inset-[2px] rounded-full border-2 border-dashed" style={{ borderColor: betterRing }} />
              )}
            </span>
          );
        }),
      )}
    </div>
  );
}

function WinChanceChart({
  chart, current, turningPoint, name, color,
}: {
  chart: MatchReviewResult["chart"];
  current: number;
  turningPoint: number | null;
  name: string;
  color: string;
}) {
  if (chart.length === 0) return null;
  const x = (i: number) => (chart.length === 1 ? 150 : (i / (chart.length - 1)) * 300);
  const y = (chance: number) => 4 + (1 - chance / 100) * 72;
  const values = chart.map((p) => Math.round(p.chance));
  const marker = (index: number) => {
    const at = chart.findIndex((p) => p.index === index);
    return at < 0 ? null : x(at);
  };
  const currentX = marker(current);
  const turningX = turningPoint === null ? null : marker(turningPoint);

  return (
    <figure className="mt-3">
      <figcaption className="text-xs text-g-text-secondary">Win chance for {name}</figcaption>
      <svg
        role="img"
        aria-label={`Win chance for ${name}: starts at ${values[0]}%, lowest ${Math.min(...values)}%, highest ${Math.max(...values)}%, ends at ${values[values.length - 1]}%.`}
        viewBox="0 0 300 80"
        preserveAspectRatio="none"
        className="mt-1 h-16 w-full rounded-lg bg-g-surface-subtle"
      >
        <line x1="0" x2="300" y1={y(50)} y2={y(50)} stroke={g.textMuted} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        {turningX !== null && (
          <line x1={turningX} x2={turningX} y1="0" y2="80" stroke="#A259FF" strokeWidth="4" opacity="0.5" vectorEffect="non-scaling-stroke" />
        )}
        {currentX !== null && (
          <line x1={currentX} x2={currentX} y1="0" y2="80" stroke={g.text} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        )}
        <polyline
          points={chart.map((p, i) => `${x(i)},${y(p.chance)}`).join(" ")}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </figure>
  );
}

type State =
  | { status: "idle" }
  | { status: "running"; done: number; total: number }
  | { status: "done"; result: MatchReviewResult }
  | { status: "error" };

/** Finished reviews by move log: closing the result card unmounts this component. */
const finishedReviews = new WeakMap<MatchMove[], MatchReviewResult>();

const stateFor = (moves: MatchMove[]): State => {
  const result = finishedReviews.get(moves);
  return result ? { status: "done", result } : { status: "idle" };
};

const turningStep = (result: MatchReviewResult) =>
  Math.max(0, result.moves.findIndex((m) => m.index === result.turningPoint));

export function MatchReview({
  moves, p1Label, p2Label, reviewColors, p1Token, p2Token,
}: {
  moves: MatchMove[];
  /** Red's and yellow's names. */
  p1Label: string;
  p2Label: string;
  reviewColors: Color[];
  p1Token?: TokenConfig;
  p2Token?: TokenConfig;
}) {
  const [state, setState] = useState<State>(() => stateFor(moves));
  const [cursor, setCursor] = useState(() => (state.status === "done" ? turningStep(state.result) : 0));
  const controller = useRef<AbortController | null>(null);

  // A different move log is a different Match: drop the old review.
  useEffect(() => {
    setState(stateFor(moves));
    return () => controller.current?.abort();
  }, [moves]);

  if (moves.length < MIN_MOVES || !moves.some((m) => reviewColors.includes(m.player))) return null;

  const names = { red: p1Label, yellow: p2Label };
  const tokens = { red: p1Token ?? defaultTokenFor("red"), yellow: p2Token ?? defaultTokenFor("yellow") };

  const start = async () => {
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    setState({ status: "running", done: 0, total: 0 });
    try {
      const result = await reviewMatch({
        moves,
        players: reviewColors,
        signal: mine.signal,
        onProgress: (done, total) => {
          if (!mine.signal.aborted) setState({ status: "running", done, total });
        },
      });
      if (mine.signal.aborted) return;
      finishedReviews.set(moves, result);
      setCursor(turningStep(result));
      setState({ status: "done", result });
    } catch {
      if (!mine.signal.aborted) setState({ status: "error" });
    }
  };

  const button = `min-h-11 cursor-pointer rounded-xl bg-g-surface border border-g-border px-4 text-sm text-g-text ${FOCUS}`;

  if (state.status === "idle") {
    return (
      <button type="button" onClick={start} className={`mt-4 w-full ${button}`}>
        Review my game
      </button>
    );
  }
  if (state.status === "error") {
    return (
      <div className="mt-4">
        <p role="alert" className="mb-2 text-sm text-g-text-secondary">The review did not finish.</p>
        <button type="button" onClick={start} className={button}>Try again</button>
      </div>
    );
  }
  if (state.status === "running") {
    return (
      <div className="mt-4">
        <p role="status" className="text-sm text-g-text-secondary">
          {state.total ? `Checking move ${Math.min(state.done + 1, state.total)} of ${state.total}` : "Starting the review"}
        </p>
        <progress
          aria-label="Review progress"
          className="mt-2 h-2 w-full accent-figma-blue"
          value={state.done}
          max={state.total || 1}
        />
      </div>
    );
  }

  const { result } = state;
  const at = Math.min(cursor, result.moves.length - 1);
  const reviewed = result.moves[at];
  const label = LABELS[reviewed.label];
  const step = (by: number) => setCursor(Math.min(result.moves.length - 1, Math.max(0, at + by)));
  const turning = result.moves.findIndex((m) => m.index === result.turningPoint);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    // The game board listens for arrows on the window.
    e.preventDefault();
    e.stopPropagation();
    step(e.key === "ArrowLeft" ? -1 : 1);
  };

  return (
    <section aria-label="Game review" className="mt-4 w-full text-center">
      <dl className="flex justify-center gap-3">
        {reviewColors.map((color) => (
          <div key={color} className="flex-1 rounded-xl bg-g-surface-subtle border border-g-border px-3 py-2">
            <dt className="truncate text-xs text-g-text-secondary">{names[color]} accuracy</dt>
            <dd className="text-2xl text-g-text tabular-nums">{result.accuracy[color] ?? "-"}</dd>
          </div>
        ))}
      </dl>

      <WinChanceChart
        chart={result.chart}
        current={reviewed.index}
        turningPoint={result.turningPoint}
        name={names[reviewColors[0]]}
        color={reviewColors[0] === "red" ? "#F24E1E" : g.yellow}
      />

      <div
        tabIndex={0}
        role="group"
        aria-label="Move by move. Use the left and right arrow keys."
        onKeyDown={onKeyDown}
        className={`mt-3 rounded-xl p-1 ${FOCUS}`}
      >
        <MiniBoard reviewed={reviewed} tokens={tokens} />
        <div aria-live="polite" className="mt-2 min-h-[64px]">
          <p className="flex items-center justify-center gap-2 text-sm text-g-text">
            <span className="h-3 w-3 rounded-full" style={{ background: label.color }} aria-hidden />
            <strong>{label.text}</strong>
            <span className="truncate text-g-text-secondary">
              Move {reviewed.index + 1}, {names[reviewed.move.player]}
            </span>
          </p>
          <p className="mt-1 text-sm text-g-text-secondary">{describeMove(reviewed, names)}</p>
          {reviewed.index === result.turningPoint && (
            <p className="mt-1 text-xs text-g-text-secondary">This was the turning point.</p>
          )}
        </div>
        <p className="mb-2 text-xs text-g-text-secondary">Solid ring: played. Green dashes: better.</p>
        <div className="flex items-center justify-center gap-2">
          <button type="button" aria-label="Previous move" onClick={() => step(-1)} disabled={at === 0} className={`${button} disabled:opacity-40`}>
            <ChevronLeft size={18} aria-hidden />
          </button>
          <span className="min-w-14 text-sm text-g-text-secondary tabular-nums">
            {at + 1} / {result.moves.length}
          </span>
          <button type="button" aria-label="Next move" onClick={() => step(1)} disabled={at === result.moves.length - 1} className={`${button} disabled:opacity-40`}>
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
      </div>

      {turning >= 0 && turning !== at && (
        <button type="button" onClick={() => setCursor(turning)} className={`mt-2 ${button}`}>
          Show the turning point
        </button>
      )}
    </section>
  );
}
