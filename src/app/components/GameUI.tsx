import { useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import {
  Bomb,
  Ellipsis,
  Hand,
  Home,
  Lightbulb,
  Loader2,
  Moon,
  Pencil,
  RotateCcw,
  Sun,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { CellValue } from "./useConnect4";
import { DIFFICULTIES, type Difficulty } from "./difficulty";
import type { TokenConfig } from "./tokens";
import { MiniToken } from "./MiniToken";
import Make4Logo from "../../imports/Make4Logo";
import { TrophyIcon } from "../../imports/trophy-icon";
import { useReturnFocus } from "./gameDialog";
import { g, useTheme } from "./ThemeContext";

type Color = "red" | "yellow";

const ACCENT: Record<Color, { solid: string; text: string }> = {
  red: { solid: "#F24E1E", text: "#F24E1E" },
  yellow: { solid: "#FFBF00", text: g.yellow },
};

// ─── Player panel ───

interface PlayerPanelProps {
  color: Color;
  name: string;
  wins: number;
  /** "card" sits beside the board, "bar" above or below it. */
  variant: "card" | "bar";
  tokenConfig?: TokenConfig;
  active: boolean;
  /** The turn cue or result shown under the name. */
  status: string;
  /** Null when the Match has no Blast Tokens. */
  blast: "ready" | "armed" | "used" | null;
  /** The turn clock, on the active player of a timed Match. */
  timer: { seconds: number; duration: number } | null;
  onEditToken?: () => void;
}

export function PlayerPanel({ color, name, wins, variant, tokenConfig, active, status, blast, timer, onEditToken }: PlayerPanelProps) {
  const accent = ACCENT[color];
  const urgent = !!timer && timer.seconds <= 5;
  const token = <MiniToken config={tokenConfig ?? { type: "default" }} playerColor={color} size={36} />;

  const avatar = onEditToken ? (
    <button
      type="button"
      onClick={onEditToken}
      aria-label={`Customize ${name}'s token`}
      className="relative w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-full cursor-pointer bg-transparent border-none p-0"
    >
      {token}
      <span className="absolute -bottom-0.5 -right-0.5 rounded-full p-0.5 bg-g-bg-elevated border border-g-border">
        <Pencil size={10} color={g.textMuted} aria-hidden />
      </span>
    </button>
  ) : (
    <span className="w-11 h-11 flex-shrink-0 flex items-center justify-center">{token}</span>
  );

  const identity = (
    <div className="flex-1 min-w-0 text-left">
      <div className="truncate text-sm font-semibold text-g-text">{name}</div>
      <div className="truncate text-xs" style={{ color: active ? accent.text : g.textMuted, fontWeight: active ? 600 : 400 }}>
        {status}
      </div>
    </div>
  );

  const blastChip = blast && (
    <span
      className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs whitespace-nowrap border"
      style={{
        color: blast === "used" ? g.textMuted : g.textSecondary,
        background: blast === "armed" ? "rgba(162,89,255,0.18)" : "transparent",
        borderColor: blast === "used" ? g.borderSubtle : "rgba(162,89,255,0.45)",
        textDecoration: blast === "used" ? "line-through" : "none",
      }}
      title={blast === "used" ? "Blast Token used" : "Blast Token ready"}
    >
      <Bomb size={12} color={blast === "used" ? g.textMuted : "#A259FF"} aria-hidden />
      Blast
      <span className="sr-only">{blast === "used" ? " used" : " ready"}</span>
    </span>
  );

  const score = (
    <span className="flex items-baseline gap-1 whitespace-nowrap">
      <span className="text-lg font-bold tabular-nums" style={{ color: accent.text }}>{wins}</span>
      <span className="text-xs text-g-text-muted">{wins === 1 ? "win" : "wins"}</span>
    </span>
  );

  const clock = timer && (
    <span
      role="timer"
      aria-live="off"
      aria-label={`${timer.seconds} seconds left`}
      className="text-base font-semibold tabular-nums"
      style={{ color: urgent ? "#F24E1E" : g.textBright }}
    >
      {timer.seconds}s
    </span>
  );

  return (
    <div
      data-testid={`player-${color}`}
      className={`relative w-full overflow-hidden rounded-2xl border-2 transition-colors duration-200 ${variant === "card" ? "p-2.5" : "px-2 py-1.5"}`}
      style={{
        background: active ? (color === "red" ? g.cardRed : g.cardYellow) : g.cardInactive,
        borderColor: active ? accent.solid : g.borderLight,
      }}
    >
      {variant === "card" ? (
        <>
          <div className="flex items-center gap-2">
            {avatar}
            {identity}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
            {score}
            {clock}
            {blastChip}
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2">
          {avatar}
          {identity}
          {clock}
          {blastChip}
          {score}
        </div>
      )}
      {timer && timer.duration > 0 && (
        <div aria-hidden className="absolute left-0 bottom-0 h-[3px] w-full" style={{ background: g.borderSubtle }}>
          <div
            className="h-full"
            style={{
              width: `${(timer.seconds / timer.duration) * 100}%`,
              background: urgent ? "#F24E1E" : accent.solid,
              transition: "width 0.3s linear",
            }}
          />
        </div>
      )}
    </div>
  );
}

// ─── Top bar ───

const ICON_BUTTON =
  "w-11 h-11 flex-shrink-0 rounded-xl flex items-center justify-center cursor-pointer icon-btn disabled:cursor-not-allowed disabled:opacity-40";
const MENU_ROW =
  "w-full min-h-11 flex items-center gap-3 rounded-xl px-3 cursor-pointer bg-transparent border-none text-sm text-g-text text-left hover:bg-g-surface";

interface TopBarProps {
  onHome: () => void;
  onRestart: () => void;
  /** Restart is refused right now — online, until the Match is decided. */
  restartDisabled?: boolean;
  /** A hint or an undo was used. */
  casual: boolean;
  soundEnabled: boolean;
  onSoundToggle: () => void;
  sfxVolume: number;
  onSfxVolumeChange: (v: number) => void;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onLeaderboard: () => void;
  cameraTracking?: boolean;
  cameraLoading?: boolean;
  cameraError?: string | null;
  /** Absent where hand tracking is not offered. */
  onCameraToggle?: () => void;
}

export function TopBar({ onHome, onRestart, restartDisabled, casual, soundEnabled, onSoundToggle, sfxVolume, onSfxVolumeChange, menuOpen, onMenuOpenChange, onLeaderboard, cameraTracking, cameraLoading, cameraError, onCameraToggle }: TopBarProps) {
  const { isDark, toggleTheme } = useTheme();
  const themeLabel = isDark ? "Switch to light theme" : "Switch to dark theme";
  const ThemeIcon = isDark ? Sun : Moon;

  return (
    <header className="flex items-center gap-1.5 sm:gap-2 w-full px-2 sm:px-4 py-1.5">
      <button type="button" onClick={onHome} aria-label="Main menu" title="Main menu" className={ICON_BUTTON}>
        <Home size={18} color={g.textMuted} aria-hidden />
      </button>
      <div className={`w-[70px] sm:w-[110px] aspect-[208.586/48.7687] flex-shrink-0 ${casual ? "max-[379px]:hidden" : ""}`}>
        <Make4Logo />
      </div>
      <div className="flex-1" />
      {casual && (
        <span
          className="rounded-full px-2.5 py-1 text-xs border border-g-border bg-g-surface text-g-text-secondary"
          title="Hints or undo were used: this Match stays off the Leaderboard"
        >
          Casual
        </span>
      )}
      <button type="button" onClick={onRestart} disabled={restartDisabled} aria-label="Restart match" title="Restart match" className={ICON_BUTTON}>
        <RotateCcw size={18} color={g.textMuted} aria-hidden />
      </button>
      {onCameraToggle && (
        <button
          type="button"
          onClick={onCameraToggle}
          aria-label="Hand tracking"
          aria-pressed={!!cameraTracking}
          title={cameraError || (cameraTracking ? "Hand tracking active" : "Enable hand tracking")}
          className={ICON_BUTTON}
        >
          {cameraLoading ? (
            <Loader2 size={18} color="#0ACF83" className="animate-spin" aria-hidden />
          ) : (
            <Hand size={18} color={cameraTracking ? "#0ACF83" : g.textMuted} aria-hidden />
          )}
        </button>
      )}
      <button type="button" onClick={onLeaderboard} aria-label="Leaderboard" title="Leaderboard" className={ICON_BUTTON}>
        <Trophy size={18} color={g.textMuted} aria-hidden />
      </button>
      <button type="button" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel} className={`${ICON_BUTTON} max-sm:hidden`}>
        <ThemeIcon size={18} color={g.textMuted} aria-hidden />
      </button>
      <Popover.Root open={menuOpen} onOpenChange={onMenuOpenChange}>
        <Popover.Trigger aria-label="Settings" title="Settings" className={ICON_BUTTON}>
          <Ellipsis size={18} color={g.textMuted} aria-hidden />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="end"
            sideOffset={6}
            collisionPadding={8}
            aria-label="Settings"
            className="z-50 w-[240px] rounded-2xl p-2 bg-g-bg-elevated border border-g-border"
            style={{ boxShadow: `0 8px 32px ${g.shadowLg}` }}
          >
            <button type="button" role="switch" aria-checked={soundEnabled} onClick={onSoundToggle} className={MENU_ROW}>
              {soundEnabled ? <Volume2 size={18} color="#0ACF83" aria-hidden /> : <VolumeX size={18} aria-hidden />}
              Sound
              <span aria-hidden className="ml-auto text-g-text-muted">{soundEnabled ? "On" : "Off"}</span>
            </button>
            <label className="flex min-h-11 items-center gap-3 px-3 text-sm text-g-text">
              <input
                type="range"
                min="0"
                max="100"
                value={sfxVolume}
                onChange={(e) => onSfxVolumeChange(parseInt(e.target.value, 10))}
                aria-label="Sound effects volume"
                className="flex-1 min-w-0 cursor-pointer"
                style={{ accentColor: "#0ACF83" }}
              />
              <span aria-hidden className="tabular-nums text-g-text-muted">{sfxVolume}%</span>
            </label>
            <button type="button" onClick={toggleTheme} className={`${MENU_ROW} sm:hidden`}>
              <ThemeIcon size={18} aria-hidden />
              {isDark ? "Light theme" : "Dark theme"}
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </header>
  );
}

// ─── Action buttons ───

const ACTION =
  "flex-1 min-w-0 flex items-center justify-center gap-1.5 rounded-2xl border cursor-pointer text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed";

interface ActionBarProps {
  /** "row" along the bottom, "column" in a side panel. */
  layout: "row" | "column";
  /** Set once the Match is decided: the move buttons give way to these. */
  decided: { onRematch: () => void; onResults: () => void } | null;
  blast: { armed: boolean; disabled: boolean; onToggle: () => void } | null;
  /** Null online, where there are no assists. */
  assists: { canHint: boolean; onHint: () => void; canUndo: boolean; onUndo: () => void } | null;
}

export function ActionBar({ layout, decided, blast, assists }: ActionBarProps) {
  const column = layout === "column";
  const size = column ? "min-h-11" : "min-h-14";
  const neutral = `${ACTION} ${size} bg-g-surface border-g-border text-g-text`;

  if (decided) {
    return (
      <div className={`flex gap-2 w-full ${column ? "flex-col" : ""}`}>
        <button type="button" onClick={decided.onRematch} className={`${ACTION} ${size} border-transparent bg-figma-purple text-white`}>
          <RotateCcw size={16} aria-hidden />
          Rematch
        </button>
        <button type="button" onClick={decided.onResults} className={neutral}>
          Results
        </button>
      </div>
    );
  }

  const blastButton = blast && (
    <button
      type="button"
      onClick={blast.onToggle}
      disabled={blast.disabled}
      aria-pressed={blast.armed}
      className={`${ACTION} ${size} text-g-text`}
      style={{
        background: blast.armed ? "rgba(162,89,255,0.28)" : "rgba(162,89,255,0.1)",
        borderColor: blast.armed ? "#A259FF" : "rgba(162,89,255,0.4)",
      }}
    >
      <Bomb size={18} color="#A259FF" aria-hidden />
      {blast.armed ? "Cancel" : "Blast"}
    </button>
  );

  const assistButtons = assists && (
    <>
      {/* aria-disabled, not disabled: the hint it just gave must not cost it the keyboard focus. */}
      <button
        type="button"
        onClick={() => assists.canHint && assists.onHint()}
        aria-disabled={!assists.canHint}
        className={`${neutral} aria-disabled:opacity-40 aria-disabled:cursor-not-allowed`}
      >
        <Lightbulb size={18} aria-hidden />
        Hint
      </button>
      <button type="button" onClick={assists.onUndo} disabled={!assists.canUndo} className={neutral}>
        <Undo2 size={18} aria-hidden />
        Undo
      </button>
    </>
  );

  return column ? (
    <div className="flex flex-col gap-2 w-full">
      {blastButton && <div className="flex">{blastButton}</div>}
      {assistButtons && <div className="flex gap-2">{assistButtons}</div>}
    </div>
  ) : (
    <div className="flex gap-2 w-full">
      {blastButton}
      {assistButtons}
    </div>
  );
}

// ─── Result card ───

interface WinnerOverlayProps {
  open: boolean;
  winner: CellValue | "draw";
  headline: string;
  detail: string;
  /** Moves played; null when the log is incomplete. */
  moves: number | null;
  /** Null when the Match had no Blast Tokens. */
  blastsUsed: number | null;
  score: { red: number; yellow: number; draws: number };
  p1Label: string;
  p2Label: string;
  difficulty?: Difficulty;
  /** Present for bot Matches only. */
  onDifficultyChange?: (d: Difficulty) => void;
  /** Badges, review and the like, between the headline and the buttons. */
  extra?: ReactNode;
  onPlayAgain: () => void;
  onExit: () => void;
  onClose: () => void;
  onLeaderboard: () => void;
}

export function WinnerOverlay({ open, winner, headline, detail, moves, blastsUsed, score, p1Label, p2Label, difficulty, onDifficultyChange, extra, onPlayAgain, onExit, onClose, onLeaderboard }: WinnerOverlayProps) {
  const rematchRef = useRef<HTMLButtonElement>(null);
  const focus = useReturnFocus();
  const reducedMotion = useReducedMotion();
  const solid = winner === "red" ? ACCENT.red.solid : winner === "yellow" ? ACCENT.yellow.solid : "#A259FF";
  const secondary =
    "flex-1 min-h-11 rounded-xl cursor-pointer flex items-center justify-center gap-2 text-sm bg-g-surface text-g-text border border-g-border";

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-g-overlay backdrop-blur-[8px]">
          <Dialog.Content
            onOpenAutoFocus={(e) => {
              focus.remember();
              e.preventDefault();
              // Without scrolling: a tall card stays at its headline.
              rematchRef.current?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={focus.restore}
            className="relative w-full max-w-[440px] max-h-[calc(100dvh-24px)] overflow-y-auto custom-scrollbar overscroll-contain rounded-3xl text-center"
            style={{ background: g.winnerBgEnd, border: `2px solid ${solid}66`, boxShadow: `0 30px 80px ${g.shadowLg}` }}
          >
            <Dialog.Close
              aria-label="Close results"
              className="absolute top-2 right-2 z-10 w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer icon-btn"
            >
              <X size={16} color={g.textMuted} aria-hidden />
            </Dialog.Close>

            <div className="px-5 pt-5">
              <motion.div
                aria-hidden
                animate={reducedMotion ? undefined : { y: [0, -6, 0] }}
                transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
              >
                <TrophyIcon size={44} className="mx-auto mb-2 w-fit" color={winner === "yellow" ? g.yellow : solid} />
              </motion.div>
              <Dialog.Title className="text-3xl text-g-text tracking-tight break-words">{headline}</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-g-text-secondary">{detail}</Dialog.Description>

              {(moves !== null || blastsUsed !== null) && (
                <p className="mt-3 flex justify-center gap-2 text-xs text-g-text-secondary">
                  {moves !== null && (
                    <span className="rounded-full px-3 py-1 bg-g-surface">{moves === 1 ? "1 move" : `${moves} moves`}</span>
                  )}
                  {blastsUsed !== null && (
                    <span className="rounded-full px-3 py-1 bg-g-surface">
                      {blastsUsed === 1 ? "1 blast used" : `${blastsUsed} blasts used`}
                    </span>
                  )}
                </p>
              )}

              {extra && <div className="mt-4">{extra}</div>}

              <div className="mt-4 flex items-center justify-center gap-4 text-xs text-g-text-muted">
                <span className="min-w-0 truncate">
                  {p1Label} <b className="text-base tabular-nums text-figma-red">{score.red}</b>
                </span>
                <span>
                  Draws <b className="text-base tabular-nums text-g-text">{score.draws}</b>
                </span>
                <span className="min-w-0 truncate">
                  {p2Label} <b className="text-base tabular-nums text-g-yellow">{score.yellow}</b>
                </span>
              </div>

              {difficulty && onDifficultyChange && (
                <fieldset className="mt-4 border-none p-0 m-0">
                  <legend className="mx-auto mb-2 text-xs text-g-text-muted">Difficulty</legend>
                  <div className="grid grid-cols-2 min-[420px]:grid-cols-4 gap-1.5">
                    {DIFFICULTIES.map((d) => {
                      const selected = d.value === difficulty;
                      return (
                        <button
                          key={d.value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => onDifficultyChange(d.value)}
                          className="min-h-11 rounded-xl cursor-pointer flex flex-col items-center justify-center py-1"
                          style={{
                            background: selected ? `${d.color}26` : g.surfaceSubtle,
                            border: `2px solid ${selected ? d.color : g.borderSubtle}`,
                          }}
                        >
                          <span className="text-sm text-g-text" style={{ fontWeight: selected ? 600 : 400 }}>{d.label}</span>
                          <span className="text-xs text-g-text-muted">{d.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              )}
            </div>

            <div className="sticky bottom-0 px-5 pt-3 pb-4" style={{ background: g.winnerBgEnd }}>
              <button
                ref={rematchRef}
                type="button"
                onClick={onPlayAgain}
                className="w-full min-h-12 rounded-xl cursor-pointer flex items-center justify-center gap-2 text-base font-semibold border-none"
                style={{ background: solid, color: winner === "yellow" ? "#1E1E1E" : "white" }}
              >
                <RotateCcw size={16} aria-hidden />
                Rematch
              </button>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={onLeaderboard} className={secondary}>
                  <Trophy size={14} aria-hidden />
                  Leaderboard
                </button>
                <button type="button" onClick={onExit} className={secondary}>
                  <Home size={14} aria-hidden />
                  Main menu
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
