import { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowDown } from "lucide-react";
import type { Board, CellValue } from "./useConnect4";
import { blastTargets, findBestBlastTarget } from "./blast";
import { BoardCell, BoardPiece, type CellHandlers } from "./boardCell";
import { landingRow, topRow, type LastMove, type PlayerColor } from "./boardDiff";
import { createBoardEffects, type BoardEffects, type Point } from "./boardEffects";
import { BOARD_CSS } from "./boardStyles";
import type { EngineAction } from "./engineTypes";
import { hapticBlast, hapticLand, hapticWin } from "./haptics";
import { useBoardAnimation, usePrefersReducedMotion, isWinningCell } from "./useBoardAnimation";
import { useHandPointer } from "./handInput";
import { type TokenConfig, getTokenVisuals, DEFAULT_TOKEN_RED, DEFAULT_TOKEN_YELLOW } from "./tokens";
import { g } from "./ThemeContext";

// Reusable pointing-arrow SVG for hand-tracking column indicators
function PointingArrow({ color }: { color: string }) {
  return (
    <svg width="24" height="28" viewBox="0 0 24 28" fill="none">
      <path d="M12 26 L12 8" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M5 14 L12 4 L19 14" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="12" cy="4" r="3" fill={color} opacity="0.3" />
    </svg>
  );
}

function HandIndicator({ color }: { color: string }) {
  return (
    <motion.div
      initial={{ y: -12, opacity: 0, scale: 0.7 }}
      animate={{ y: [0, -3, 0], opacity: 1, scale: 1 }}
      exit={{ y: -12, opacity: 0, scale: 0.7 }}
      transition={{
        y: { repeat: Infinity, duration: 1.2, ease: "easeInOut" },
        opacity: { duration: 0.2 },
        scale: { duration: 0.2 },
      }}
      className="flex flex-col items-center"
    >
      <PointingArrow color={color} />
    </motion.div>
  );
}

interface GameBoardProps {
  board: Board;
  currentPlayer: "red" | "yellow";
  winner: CellValue | "draw";
  winningCells: number[][] | null;
  /** Move verbs: true when the Match applied the move. The Match plays its sound
   *  and leaves blast mode; the board only clears its own hover state. */
  onDrop: (col: number) => boolean;
  onBlast: (row: number, col: number) => boolean;
  hasBlastToken: boolean;
  blastMode: boolean;
  disabled?: boolean;
  onToggleBlast: () => void;
  /** Hover signal: the Match decides whether it sounds. The board plays nothing. */
  onHover: () => void;
  p1Token?: TokenConfig;
  p2Token?: TokenConfig;
  /** Fades only: no falls, shake or particles. `prefers-reduced-motion` implies it. */
  reducedMotion?: boolean;
  /** Marks the piece just played and tells a Blast from an undo. Pass null when
   *  there is no move; leave undefined only when moves are not tracked. */
  lastMove?: LastMove | null;
  /** A suggested move to highlight. */
  hint?: EngineAction | null;
  /** CSS length for one cell; overrides the viewport-based default. */
  cellSize?: string;
}

const PLAYER_HEX: Record<PlayerColor, string> = { red: "#F24E1E", yellow: "#FFBF00" };
const DEFAULT_CELL = "min(clamp(32px, calc((100vh - 200px) / 7), 76px), clamp(32px, calc((100vw - 90px) / 7), 76px))";
const GAP = "clamp(2px, 0.4vw, 8px)";
const PADDING = "clamp(6px, 1vw, 16px)";
const GRID_WIDTH = "calc(var(--board-cell) * 7 + var(--board-gap) * 6)";
const GRID_HEIGHT = "calc(var(--board-cell) * 6 + var(--board-gap) * 5)";
const FRONT_HOLE =
  "radial-gradient(circle at center, transparent calc(var(--board-cell) / 2 - 0.5px), #000 calc(var(--board-cell) / 2 + 0.5px))";
const FRONT_TILE = "calc(var(--board-cell) + var(--board-gap))";
const FRONT_OFFSET = "calc(var(--board-pad) - var(--board-gap) / 2)";
const MIDDLE_COL = 3;

/** Controls that Enter and Space already activate by themselves. */
const ACTIVATABLE = "button, a[href], summary, [role=button], [role=link], [role=switch], [role=checkbox], [role=tab], [role=menuitem]";
/** Controls that use the arrow keys themselves. */
const USES_ARROWS = "[role=slider], [role=radio], [role=radiogroup], [role=tab], [role=tablist], [role=menu], [role=menuitem], [role=listbox], [role=option]";
const TYPING = "input, textarea, select, [contenteditable]:not([contenteditable=false])";
const DIALOG = "[role=dialog], [role=alertdialog], [aria-modal=true]";

const STEPS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0], w: [-1, 0], W: [-1, 0],
  ArrowDown: [1, 0], s: [1, 0], S: [1, 0],
  ArrowLeft: [0, -1], a: [0, -1], A: [0, -1],
  ArrowRight: [0, 1], d: [0, 1], D: [0, 1],
};

const clamp = ({ value, max }: { value: number; max: number }) => Math.max(0, Math.min(max, value));

export function GameBoard({
  board,
  currentPlayer,
  winner,
  winningCells,
  onDrop,
  onBlast,
  hasBlastToken,
  blastMode,
  disabled,
  onToggleBlast,
  onHover,
  p1Token,
  p2Token,
  reducedMotion,
  lastMove,
  hint,
  cellSize,
}: GameBoardProps) {
  /** The column under the mouse or chosen with the keyboard. */
  const [cursorCol, setCursorCol] = useState<number | null>(null);
  /** Where the board's single Tab stop sits, and where the keyboard resumes. */
  const [tabCol, setTabCol] = useState(MIDDLE_COL);
  const [hoveredCell, setHoveredCell] = useState<[number, number] | null>(null);
  const [blastCursor, setBlastCursor] = useState<[number, number] | null>(null);
  /** Touch: the cell the first tap aimed at. A second tap on it fires. */
  const [aim, setAim] = useState<string | null>(null);
  const input = useRef<"mouse" | "touch" | "key">("mouse");
  const rootRef = useRef<HTMLDivElement>(null);

  const reduced = usePrefersReducedMotion() || !!reducedMotion;
  const anim = useBoardAnimation(board, lastMove);
  const { change, seq } = anim;

  const visuals = useMemo(
    () => ({
      red: getTokenVisuals(p1Token ?? DEFAULT_TOKEN_RED, "red"),
      yellow: getTokenVisuals(p2Token ?? DEFAULT_TOKEN_YELLOW, "yellow"),
    }),
    [p1Token, p2Token],
  );

  // Hand pointer, read straight from the hand-tracking input (null when the camera is off)
  const hand = useHandPointer();
  const handSelectedCol = hand?.selectedCol ?? null;
  const handBlastCursor = hand?.blastCursor ?? null;
  const handGesture = hand?.gesture;

  // ── Blast cursor initialization ──
  useEffect(() => {
    setAim(null);
    if (!blastMode) {
      setBlastCursor(null);
      setHoveredCell(null);
      return;
    }
    let target = findBestBlastTarget(board, currentPlayer);
    for (let r = 0; !target && r < board.length; r++) {
      const c = board[r].findIndex((cell) => cell !== null);
      if (c >= 0) target = [r, c];
    }
    setBlastCursor(target ?? [0, 0]);
  }, [blastMode, board, currentPlayer]);

  // A focused cell activates natively on Enter, so focus must sit on the aimed cell.
  useEffect(() => {
    if (!blastCursor || !rootRef.current?.contains(document.activeElement)) return;
    focusCell(blastCursor[0], blastCursor[1]);
  }, [blastCursor]);

  const pointAt = (col: number) => {
    setCursorCol(col);
    setTabCol(col);
  };

  const focusCell = (row: number, col: number) => {
    rootRef.current?.querySelector<HTMLElement>(`[data-cell="${row}-${col}"]`)?.focus({ preventScroll: true });
  };

  const fireBlast = (row: number, col: number) => {
    if (onBlast(row, col)) setHoveredCell(null);
  };

  // ── Keyboard ──
  const handleKeyDown = (e: KeyboardEvent) => {
    input.current = "key";
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const focused = document.activeElement ?? document.body;
    if (focused.closest(TYPING)) return;
    const dialog = focused.closest(DIALOG);
    if (dialog && !dialog.contains(rootRef.current)) return;
    if (winner || disabled) return;

    if (e.key === "Escape") {
      if (blastMode) onToggleBlast();
      return;
    }
    if (e.key === "0") {
      if (!e.repeat) onToggleBlast();
      return;
    }

    const step = STEPS[e.key];
    if (step) {
      if (focused.closest(USES_ARROWS)) return;
      const [dr, dc] = step;
      if (blastMode && blastCursor) {
        e.preventDefault();
        const row = clamp({ value: blastCursor[0] + dr, max: board.length - 1 });
        const col = clamp({ value: blastCursor[1] + dc, max: board[0].length - 1 });
        focusCell(row, col);
        if (row === blastCursor[0] && col === blastCursor[1]) return;
        setBlastCursor([row, col]);
        setHoveredCell([row, col]);
        setAim(null);
        onHover();
      } else if (dc !== 0) {
        e.preventDefault();
        const col = clamp({ value: (cursorCol ?? tabCol) + dc, max: board[0].length - 1 });
        const onCell = rootRef.current?.contains(focused) ? focused.getAttribute("data-cell") : null;
        pointAt(col);
        // Focus follows the choice, so Enter on the focused cell plays the same column.
        focusCell(onCell ? Number(onCell.split("-")[0]) : (landingRow(board, col) ?? 0), col);
        if (col !== cursorCol) onHover();
      }
      return;
    }

    if (e.key === "Enter" || e.key === " ") {
      // A focused button or link activates itself; preventing that would break it.
      if (focused.closest(ACTIVATABLE)) return;
      e.preventDefault();
      if (e.repeat) return;
      if (blastMode) {
        if (blastCursor) fireBlast(blastCursor[0], blastCursor[1]);
      } else if (cursorCol === null) {
        pointAt(tabCol);
      } else {
        onDrop(cursorCol);
      }
      return;
    }

    if (!blastMode && !e.repeat && /^[1-7]$/.test(e.key)) onDrop(Number(e.key) - 1);
  };

  const keyHandler = useRef(handleKeyDown);
  keyHandler.current = handleKeyDown;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // ── Cell events: one stable object, so memoised cells ignore clock ticks ──
  const latest = useRef<CellHandlers>(null!);
  latest.current = {
    click: (row, col, e) => {
      const tapped = input.current === "touch" && e.detail !== 0;
      if (tapped) setCursorCol(null);
      if (winner || disabled) return;
      if (!blastMode || !hasBlastToken) {
        onDrop(col);
        return;
      }
      if (tapped && aim !== `${row}-${col}`) {
        setAim(`${row}-${col}`);
        setBlastCursor([row, col]);
        setHoveredCell(null);
        return;
      }
      fireBlast(row, col);
    },
    enter: (row, col) => {
      // Touch browsers fire this after a tap; a hover state would stick.
      if (input.current === "touch") return;
      pointAt(col);
      if (blastMode) setHoveredCell([row, col]);
      if (!board[row][col]) onHover();
    },
    leave: () => {
      setCursorCol(null);
      if (blastMode) setHoveredCell(null);
    },
    focus: (row, col) => {
      if (input.current !== "key") return;
      pointAt(col);
      if (blastMode) {
        setBlastCursor([row, col]);
        setHoveredCell(null);
      }
    },
    touch: () => {
      input.current = "touch";
    },
    mouse: (pointerType) => {
      if (pointerType === "mouse") input.current = "mouse";
    },
  };
  const handlers = useMemo<CellHandlers>(
    () => ({
      click: (row, col, e) => latest.current.click(row, col, e),
      enter: (row, col) => latest.current.enter(row, col),
      leave: () => latest.current.leave(),
      focus: (row, col) => latest.current.focus(row, col),
      touch: () => latest.current.touch(),
      mouse: (type) => latest.current.mouse(type),
    }),
    [],
  );

  // ── Effects: particles, haptics, departed pieces ──
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const effects = useRef<BoardEffects | null>(null);

  /** Cell centres and width in canvas coordinates. */
  const measure = () => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) return null;
    const origin = canvas.getBoundingClientRect();
    const rectOf = (row: number, col: number) =>
      root.querySelector(`[data-cell="${row}-${col}"]`)!.getBoundingClientRect();
    return {
      size: rectOf(0, 0).width,
      at: (row: number, col: number): Point => {
        const rect = rectOf(row, col);
        return { x: rect.left + rect.width / 2 - origin.left, y: rect.top + rect.height / 2 - origin.top };
      },
    };
  };

  useEffect(() => {
    if (!canvasRef.current) return;
    effects.current = createBoardEffects(canvasRef.current);
    return () => effects.current?.clear();
  }, []);

  /** The change whose departed pieces have finished leaving. */
  const [cleared, setCleared] = useState(0);

  useEffect(() => {
    if (seq === 0) return;
    const timers = [setTimeout(() => setCleared(seq), 400)];
    if (change.kind === "blast" && change.center) {
      hapticBlast();
      const cells = reduced ? null : measure();
      if (cells) {
        effects.current?.blast({
          center: cells.at(change.center[0], change.center[1]),
          pieces: change.gone.map((p) => ({ ...cells.at(p.row, p.col), color: visuals[p.player].glow })),
          size: cells.size,
        });
      }
    } else if (change.kind === "drop") {
      timers.push(setTimeout(hapticLand, anim.impact * 1000));
    }
    return () => timers.forEach(clearTimeout);
    // One run per Board change; the rest is read as it was at that moment.
  }, [seq]);

  // ── Win: line (declarative, below), then confetti once the piece has landed ──
  const winLine = winner && winner !== "draw" && winningCells ? winningCells : null;
  const winKey = winLine ? winLine.join(";") : "";
  const winDelay = reduced ? 0 : anim.settle;

  useEffect(() => {
    if (!winLine || !winner || winner === "draw") return;
    const timer = setTimeout(() => {
      hapticWin();
      const cells = reduced ? null : measure();
      if (!cells) return;
      const [first, last] = [winLine[0], winLine[winLine.length - 1]];
      const look = visuals[winner];
      effects.current?.confetti({
        from: cells.at(first[0], first[1]),
        to: cells.at(last[0], last[1]),
        colors: [look.glow, look.highlight, look.border, "#FFFFFF"],
        size: cells.size,
      });
    }, winDelay * 1000);
    return () => {
      clearTimeout(timer);
      effects.current?.clear();
    };
  }, [winKey]);

  // ── What to show ──
  const playing = !winner;
  const choosing = playing && !blastMode;
  const activeBlastCell = blastMode ? (hoveredCell ?? blastCursor) : null;
  const targets = new Set(
    activeBlastCell
      ? blastTargets(board, activeBlastCell[0], activeBlastCell[1]).map(([r, c]) => `${r}-${c}`)
      : [],
  );

  const handCol = choosing && handGesture === "point" ? handSelectedCol : null;
  const ghostCells = new Set<string>();
  if (choosing && !disabled) {
    for (const col of [cursorCol, handCol]) {
      if (col === null) continue;
      const row = landingRow(board, col);
      if (row !== null) ghostCells.add(`${row}-${col}`);
    }
  }

  let hintCell: string | null = null;
  if (playing && hint) {
    const row = hint.type === "drop" ? landingRow(board, hint.col) : hint.row;
    if (row !== null) hintCell = `${row}-${hint.col}`;
  }

  let lastCell = anim.lastDrop;
  if (lastMove === null) lastCell = null;
  else if (lastMove?.action.type === "blast") lastCell = null;
  else if (lastMove?.action.type === "drop") {
    const row = topRow(board, lastMove.action.col);
    lastCell = row !== null && board[row][lastMove.action.col] === lastMove.player ? `${row}-${lastMove.action.col}` : null;
  }

  const departed = new Map(cleared === seq ? [] : change.gone.map((p) => [`${p.row}-${p.col}`, p]));

  const tabStop = activeBlastCell && blastCursor
    ? `${blastCursor[0]}-${blastCursor[1]}`
    : `${landingRow(board, tabCol) ?? 0}-${tabCol}`;

  let announcement = "";
  if (change.kind === "drop") {
    const { row, col } = change.arrivals[0];
    const color = board[row][col] === "red" ? "Red" : "Yellow";
    announcement = `${color} piece in column ${col + 1}, row ${6 - row}.`;
  } else if (change.kind === "blast" && change.center) {
    const [row, col] = change.center;
    const count = change.gone.length;
    announcement = `Blast at column ${col + 1}, row ${6 - row}. ${count} ${count === 1 ? "piece" : "pieces"} destroyed.`;
  } else if (change.kind === "lift") {
    announcement = board.every((row) => row.every((cell) => !cell)) ? "Board cleared." : "Move taken back.";
  } else if (change.kind === "snap") {
    announcement = "Board updated.";
  }
  if (winner === "draw") announcement += " It's a draw.";
  else if (winner) announcement += ` ${winner === "red" ? "Red" : "Yellow"} wins.`;

  const playerHex = PLAYER_HEX[currentPlayer];
  const linePoint = ([row, col]: number[]) => ({ x: `${((col + 0.5) / 7) * 100}%`, y: `${((row + 0.5) / 6) * 100}%` });

  return (
    <div
      ref={rootRef}
      className="flex flex-col items-center"
      style={{ "--board-cell": cellSize ?? DEFAULT_CELL, "--board-gap": GAP, "--board-pad": PADDING } as React.CSSProperties}
    >
      <style>{BOARD_CSS}</style>
      {/* No role="status": the Game Screen's turn line is the page's status. */}
      <span className="sr-only" aria-live="polite" aria-atomic="true" data-board-announcer>{announcement.trim()}</span>

      {/* ── Column indicators ── */}
      <div aria-hidden className="flex items-end justify-center mb-0.5 sm:mb-1" style={{ gap: "var(--board-gap)" }}>
        {board[0].map((_, colIndex) => (
          <div
            key={colIndex}
            className="flex flex-col items-center justify-end"
            style={{ width: "var(--board-cell)", height: "24px" }}
          >
            <span
              className="select-none pointer-events-none hidden sm:block"
              style={{
                fontSize: "var(--text-2xs)",
                color: cursorCol === colIndex && choosing ? g.textMuted : g.textFaint,
                lineHeight: 1,
                transition: "color 0.15s",
              }}
            >
              {colIndex + 1}
            </span>
            {choosing && hint?.type === "drop" && hint.col === colIndex && cursorCol !== colIndex && (
              <span data-hint-column={colIndex}>
                <ArrowDown size={22} strokeWidth={3} color="#1ABCFE" />
              </span>
            )}
            <AnimatePresence>
              {cursorCol === colIndex && choosing && (
                <motion.div
                  initial={{ y: -8, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -8, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <ArrowDown size={22} strokeWidth={3} color={playerHex} />
                </motion.div>
              )}
              {handCol === colIndex && cursorCol !== colIndex && <HandIndicator color={playerHex} />}
              {handGesture === "point" && blastMode && handBlastCursor?.[1] === colIndex && playing && cursorCol !== colIndex && (
                <HandIndicator color={playerHex} />
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>

      {/* ── Board Frame ── */}
      <div
        className="relative rounded-2xl sm:rounded-3xl"
        role="group"
        aria-label={blastMode ? "Game board, choose a piece to blast" : "Game board, 7 columns by 6 rows"}
        style={{
          padding: "clamp(6px, 1.2vw, 20px)",
          background: `linear-gradient(180deg, var(--g-board-frame-start) 0%, var(--g-board-frame-end) 100%)`,
          border: blastMode ? "3px solid #A259FF" : `3px solid var(--g-board-border)`,
          boxShadow: blastMode
            ? `0 0 0 1px rgba(162,89,255,0.3), 0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(162,89,255,0.15), inset 0 1px 0 var(--g-border-subtle)`
            : `0 0 0 1px var(--g-border-subtle), 0 20px 60px rgba(31,30,31,0.5), inset 0 1px 0 var(--g-border-subtle)`,
          transition: "border-color 0.3s, box-shadow 0.3s",
          // Two identical keyframes, alternated so back-to-back Blasts both shake.
          animation: change.kind === "blast" && !reduced
            ? `board-shake-${seq % 2 ? "a" : "b"} 0.32s ease-out`
            : undefined,
        }}
      >
        <div
          className="rounded-xl sm:rounded-2xl relative overflow-hidden"
          style={{
            padding: "var(--board-pad)",
            background: `linear-gradient(180deg, var(--g-board-inner-start) 0%, var(--g-board-inner-end) 100%)`,
            border: `2px solid var(--g-board-inner-border)`,
          }}
        >
          {/* Pieces, then the face with its holes, then the cells on top. */}
          {/* Clipped to the grid: the mask's tiles repeat into the padding. */}
          <div aria-hidden className="absolute flex flex-col overflow-hidden" style={{ top: "var(--board-pad)", left: "var(--board-pad)", gap: "var(--board-gap)" }}>
            {anim.slots.map((row, rowIndex) => (
              <div key={rowIndex} className="flex" style={{ gap: "var(--board-gap)" }}>
                {row.map((slot, colIndex) => {
                  const key = `${rowIndex}-${colIndex}`;
                  const isWin = isWinningCell(rowIndex, colIndex, winLine);
                  return (
                    <BoardPiece
                      key={colIndex}
                      at={key}
                      slot={slot}
                      visuals={slot ? visuals[slot.player] : null}
                      isWin={isWin}
                      isDimmed={!!winLine && !isWin}
                      isTarget={targets.has(key)}
                      isCenter={targets.size > 0 && activeBlastCell?.[0] === rowIndex && activeBlastCell[1] === colIndex}
                      isLastMove={lastCell === key}
                      reduced={reduced}
                      winDelay={winDelay}
                    />
                  );
                })}
              </div>
            ))}
          </div>
          <div
            aria-hidden
            className="absolute inset-0 pointer-events-none"
            style={{
              background: `linear-gradient(180deg, var(--g-board-inner-start) 0%, var(--g-board-inner-end) 100%)`,
              maskImage: FRONT_HOLE,
              WebkitMaskImage: FRONT_HOLE,
              maskSize: `${FRONT_TILE} ${FRONT_TILE}`,
              WebkitMaskSize: `${FRONT_TILE} ${FRONT_TILE}`,
              maskPosition: `${FRONT_OFFSET} ${FRONT_OFFSET}`,
              WebkitMaskPosition: `${FRONT_OFFSET} ${FRONT_OFFSET}`,
            }}
          />

          <div className="relative flex flex-col" style={{ gap: "var(--board-gap)" }}>
            {board.map((row, rowIndex) => (
              <div key={rowIndex} className="flex" style={{ gap: "var(--board-gap)" }}>
                {row.map((cell, colIndex) => {
                  const key = `${rowIndex}-${colIndex}`;
                  const hovered = choosing && cursorCol === colIndex;
                  const gone = departed.get(key);
                  const isCursor = blastMode && !hoveredCell && blastCursor?.[0] === rowIndex && blastCursor[1] === colIndex;
                  return (
                    <BoardCell
                      key={colIndex}
                      row={rowIndex}
                      col={colIndex}
                      player={cell}
                      hover={hovered ? currentPlayer : null}
                      hand={!hovered && choosing && handSelectedCol === colIndex ? currentPlayer : null}
                      ghost={ghostCells.has(key) ? currentPlayer : null}
                      ghostVisuals={ghostCells.has(key) ? visuals[currentPlayer] : null}
                      gone={gone ? { id: seq, blasted: change.kind === "blast", visuals: visuals[gone.player] } : null}
                      isHint={hintCell === key}
                      isWin={isWinningCell(rowIndex, colIndex, winLine)}
                      isTarget={targets.has(key)}
                      isCenter={targets.size > 0 && activeBlastCell?.[0] === rowIndex && activeBlastCell[1] === colIndex}
                      isCursor={isCursor}
                      isLastMove={lastCell === key}
                      tabStop={tabStop === key}
                      lift={!cell && hovered && !reduced}
                      reduced={reduced}
                      handlers={handlers}
                    />
                  );
                })}
              </div>
            ))}
          </div>

          {winLine && (
            <svg
              data-win-line
              aria-hidden
              className="absolute pointer-events-none overflow-visible"
              style={{
                top: "var(--board-pad)",
                left: "var(--board-pad)",
                width: GRID_WIDTH,
                height: GRID_HEIGHT,
                filter: `drop-shadow(0 0 8px ${visuals[winner as PlayerColor].glow})`,
              }}
            >
              {[
                { stroke: visuals[winner as PlayerColor].glow, width: "calc(var(--board-cell) * 0.2)" },
                { stroke: "#FFFFFF", width: "calc(var(--board-cell) * 0.07)" },
              ].map((layer) => {
                const from = linePoint(winLine[0]);
                const to = linePoint(winLine[winLine.length - 1]);
                return (
                  <line
                    key={layer.stroke}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    pathLength={1}
                    stroke={layer.stroke}
                    strokeLinecap="round"
                    strokeDasharray={1}
                    style={{
                      strokeWidth: layer.width,
                      animation: reduced
                        ? "board-fade 0.3s ease-out backwards"
                        : `board-draw 0.35s ease-out ${winDelay}s backwards`,
                    }}
                  />
                );
              })}
            </svg>
          )}
        </div>

        {/* Board feet / stand */}
        <div aria-hidden className="flex justify-between px-4 -mb-2">
          <div className="w-12 h-2 rounded-b-lg" style={{ background: "var(--g-feet-color)" }} />
          <div className="w-12 h-2 rounded-b-lg" style={{ background: "var(--g-feet-color)" }} />
        </div>

        {/* Debris and confetti spill a little past the frame. */}
        <canvas
          ref={canvasRef}
          aria-hidden
          className="absolute pointer-events-none z-10"
          style={{ top: -24, left: -24, width: "calc(100% + 48px)", height: "calc(100% + 48px)" }}
        />
      </div>

      {/* Keyboard shortcut hint */}
      <p
        className="mt-3 select-none text-center hidden sm:block"
        style={{ fontSize: "var(--text-xs)", color: g.textFaint, letterSpacing: "0.04em" }}
      >
        {blastMode ? (
          <>
            <Key color="#A259FF">↑↓←→</Key> to aim
            {" · "}
            <Key color="#A259FF">Enter</Key> to blast
            {" · "}
            <Key color={g.textMuted}>Esc</Key> to cancel
          </>
        ) : (
          <>
            <Key color={g.textMuted}>←→</Key> and <Key color={g.textMuted}>Enter</Key>, or <Key color={g.textMuted}>1–7</Key>
            {" · "}
            <Key color="#A259FF">0</Key> for Blast
          </>
        )}
      </p>
    </div>
  );
}

function Key({ color, children }: { color: string; children: React.ReactNode }) {
  return <span style={{ color, fontWeight: 600 }}>{children}</span>;
}
