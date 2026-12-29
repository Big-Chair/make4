import { memo, type CSSProperties, type MouseEvent } from "react";
import type { PlayerColor } from "./boardDiff";
import type { getTokenVisuals } from "./tokens";
import { g } from "./ThemeContext";
import type { Slot } from "./useBoardAnimation";

export type TokenVisuals = ReturnType<typeof getTokenVisuals>;

const CELL_BOX: CSSProperties = { width: "var(--board-cell)", height: "var(--board-cell)" };

const HOVER_TINT: Record<PlayerColor, { hover: string; hand: string; ring: string }> = {
  red: {
    hover: "radial-gradient(circle, rgba(242,78,30,0.12) 0%, rgba(242,78,30,0.03) 100%)",
    hand: "radial-gradient(circle, rgba(242,78,30,0.08) 0%, rgba(242,78,30,0.02) 100%)",
    ring: "rgba(242,78,30,0.35)",
  },
  yellow: {
    hover: "radial-gradient(circle, rgba(255,191,0,0.12) 0%, rgba(255,191,0,0.03) 100%)",
    hand: "radial-gradient(circle, rgba(255,191,0,0.08) 0%, rgba(255,191,0,0.02) 100%)",
    ring: "rgba(255,191,0,0.35)",
  },
};

function TokenArt({ visuals }: { visuals: TokenVisuals }) {
  return (
    <>
      {visuals.imageUrl && (
        <img src={visuals.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover rounded-full pointer-events-none" />
      )}
      {visuals.emoji && (
        <span
          aria-hidden
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          style={{ fontSize: "calc(var(--board-cell) * 0.4)", lineHeight: 1, textShadow: visuals.imageUrl ? "0 1px 4px rgba(0,0,0,0.7)" : "none" }}
        >
          {visuals.emoji}
        </span>
      )}
    </>
  );
}

interface PieceProps {
  /** "row-col" */
  at: string;
  slot: Slot | null;
  visuals: TokenVisuals | null;
  isWin: boolean;
  isDimmed: boolean;
  isTarget: boolean;
  isCenter: boolean;
  isLastMove: boolean;
  reduced: boolean;
  /** Seconds before the win pulse and the dimming start: the landing comes first. */
  winDelay: number;
}

function motionStyle(slot: Slot, reduced: boolean): CSSProperties {
  const { kind, rows, delay, duration } = slot.motion;
  if (kind === "none") return {};
  if (reduced || kind === "fade") return { animation: "board-fade 0.2s ease-out backwards" };
  return {
    animation: `board-fall ${duration.toFixed(3)}s linear ${delay.toFixed(3)}s backwards`,
    "--board-fall": `calc((var(--board-cell) + var(--board-gap)) * -${rows})`,
  } as CSSProperties;
}

/** A settled piece, drawn under the board's face so it falls behind it. */
export const BoardPiece = memo(function BoardPiece(props: PieceProps) {
  const { slot, visuals, isWin, isDimmed, isTarget, isCenter, isLastMove, reduced, winDelay } = props;
  return (
    <div className="relative flex-shrink-0" style={CELL_BOX} data-slot={props.at}>
      {slot && visuals && (
        <div
          key={slot.id}
          className="board-piece absolute inset-1"
          data-piece={slot.player}
          data-motion={slot.motion.kind}
          style={motionStyle(slot, reduced)}
        >
          <div
            className="absolute inset-0 rounded-full overflow-hidden"
            style={{
              background: visuals.bg,
              boxShadow: isCenter
                ? `0 0 24px #A259FF, inset 0 2px 5px rgba(255,255,255,0.4), inset 0 -3px 6px ${visuals.dark}`
                : isDimmed
                ? `0 2px 8px rgba(0,0,0,0.3), inset 0 1px 3px rgba(255,255,255,0.1)`
                : `0 4px 16px rgba(0,0,0,0.4), inset 0 2px 5px rgba(255,255,255,0.4), inset 0 -3px 6px ${visuals.dark}`,
              border: `3px solid ${isWin ? visuals.glow : visuals.highlight}`,
              outline: isDimmed ? "none" : `3px solid ${isWin ? visuals.glow : visuals.border}`,
              outlineOffset: "-1px",
              opacity: isDimmed ? 0.3 : 1,
              filter: isDimmed ? "saturate(0.3)" : "none",
              animation: isWin && !reduced ? `board-pulse 0.8s ease-in-out ${winDelay}s infinite` : undefined,
              transition: `opacity 0.4s ${isDimmed ? winDelay : 0}s, filter 0.4s ${isDimmed ? winDelay : 0}s, box-shadow 0.2s`,
            }}
          >
            {!isCenter && !isTarget && <TokenArt visuals={visuals} />}
            {isCenter && (
              <div className="absolute inset-0 rounded-full flex items-center justify-center" style={{ background: "rgba(162,89,255,0.3)" }}>
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round">
                  <circle cx="10" cy="10" r="3" />
                  <path d="M10 2v4M10 14v4M2 10h4M14 10h4" />
                </svg>
              </div>
            )}
            {isTarget && !isCenter && (
              <div className="absolute inset-0 rounded-full flex items-center justify-center" style={{ background: "rgba(162,89,255,0.25)" }}>
                <svg width="14" height="14" viewBox="0 0 14 14" stroke="white" strokeWidth="2" strokeLinecap="round">
                  <path d="M3 3l8 8M11 3l-8 8" />
                </svg>
              </div>
            )}
          </div>
          {isLastMove && !isTarget && (
            <span
              data-last-move
              className="absolute rounded-full pointer-events-none"
              style={{ inset: "22%", border: "2px solid rgba(255,255,255,0.85)", boxShadow: "0 0 0 1px rgba(0,0,0,0.35)" }}
            />
          )}
        </div>
      )}
    </div>
  );
});

export interface CellHandlers {
  click: (row: number, col: number, e: MouseEvent) => void;
  enter: (row: number, col: number) => void;
  leave: () => void;
  focus: (row: number, col: number) => void;
  touch: () => void;
  mouse: (pointerType: string) => void;
}

interface CellProps {
  row: number;
  col: number;
  player: PlayerColor | null;
  /** The current player when this cell's column is hovered, or pointed at by hand. */
  hover: PlayerColor | null;
  hand: PlayerColor | null;
  /** Set on the cell where the current player's piece would land. */
  ghost: PlayerColor | null;
  ghostVisuals: TokenVisuals | null;
  /** A piece that has just left this cell. Decoration only. */
  gone: { id: number; blasted: boolean; visuals: TokenVisuals } | null;
  isHint: boolean;
  isWin: boolean;
  isTarget: boolean;
  isCenter: boolean;
  isCursor: boolean;
  isLastMove: boolean;
  tabStop: boolean;
  lift: boolean;
  reduced: boolean;
  handlers: CellHandlers;
}

export const BoardCell = memo(function BoardCell(props: CellProps) {
  const { row, col, player, hover, hand, ghost, ghostVisuals, gone, isHint, isWin, isTarget, isCenter, isCursor, handlers } = props;
  const name = [
    `Column ${col + 1}, row ${6 - row}, ${player ? `${player} piece` : "empty"}`,
    props.isLastMove && "last move",
    isWin && "winning",
    isTarget && "in blast area",
    isHint && "suggested",
  ].filter(Boolean).join(", ");

  return (
    <button
      type="button"
      className="board-cell rounded-full relative cursor-pointer flex-shrink-0"
      data-cell={`${row}-${col}`}
      aria-label={name}
      tabIndex={props.tabStop ? 0 : -1}
      style={{
        ...CELL_BOX,
        background: player
          ? "transparent"
          : hover
          ? HOVER_TINT[hover].hover
          : hand
          ? HOVER_TINT[hand].hand
          : isCursor
          ? "radial-gradient(circle, rgba(162,89,255,0.1) 0%, rgba(162,89,255,0.02) 100%)"
          : "radial-gradient(circle at 40% 40%, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)",
        border: isTarget
          ? "2px solid rgba(162,89,255,0.7)"
          : isCursor && !player
          ? "2px dashed rgba(162,89,255,0.4)"
          : hover && !player
          ? `2px solid ${HOVER_TINT[hover].ring}`
          : `2px solid ${g.cellBorder}`,
        boxShadow: isCenter ? "0 0 18px rgba(162,89,255,0.7)" : "none",
        transition: "background 0.15s, border-color 0.15s, transform 0.15s",
        transform: props.lift ? "scale(1.06)" : "scale(1)",
      }}
      onClick={(e) => handlers.click(row, col, e)}
      onMouseEnter={() => handlers.enter(row, col)}
      onMouseLeave={handlers.leave}
      onFocus={() => handlers.focus(row, col)}
      onTouchStart={handlers.touch}
      onPointerEnter={(e) => handlers.mouse(e.pointerType)}
      onPointerDown={(e) => handlers.mouse(e.pointerType)}
    >
      {ghost && ghostVisuals && (
        <span
          data-ghost={ghost}
          className="absolute inset-1 rounded-full overflow-hidden pointer-events-none"
          style={{ background: ghostVisuals.bg, border: `2px dashed ${ghostVisuals.highlight}`, opacity: 0.4 }}
        >
          <TokenArt visuals={ghostVisuals} />
        </span>
      )}
      {gone && (
        <span
          key={gone.id}
          aria-hidden
          data-gone
          className="absolute inset-1 rounded-full overflow-hidden pointer-events-none"
          style={{
            background: gone.visuals.bg,
            animation: `${props.reduced ? "board-fade-out" : gone.blasted ? "board-pop" : "board-lift"} ${gone.blasted && !props.reduced ? 0.2 : 0.3}s ease-out both`,
          }}
        >
          <TokenArt visuals={gone.visuals} />
        </span>
      )}
      {isHint && (
        <span
          data-hint
          className="absolute rounded-full pointer-events-none"
          style={{ inset: "2px", border: "3px solid #1ABCFE", boxShadow: "0 0 12px #1ABCFE, inset 0 0 12px rgba(26,188,254,0.5)" }}
        />
      )}
    </button>
  );
});
