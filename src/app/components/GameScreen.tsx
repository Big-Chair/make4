import { useState, useEffect, lazy, Suspense, type ReactNode } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { GameBoard } from "./GameBoard";
import { ActionBar, PlayerPanel, TopBar, WinnerOverlay } from "./GameUI";
import { ConfirmDialog, type ConfirmCopy } from "./gameDialog";
import { boardCellSize, gameLayout, stackedBoardHeight, useViewport } from "./gameLayout";
import { GridDots, DiamondShape } from "./FigmaDecorations";
import { SpotifyPlayer } from "./SpotifyPlayer";
import type { Difficulty } from "./difficulty";
import { GameMode } from "./StartScreen";
import type { Scoreboard } from "../App";
import { toggleHandTracking, useHandCamera } from "./handInput";
import { LeaderboardDrawer } from "./LeaderboardDrawer";
import { viewingPlayerName } from "./leaderboardQuery";
import { TokenCustomizer } from "./TokenCustomizer";
import type { TokenConfig } from "./tokens";
import type { OnlineMatchTransport, Role } from "./room";
import { RoomStatusOverlay, type RoomNotice } from "./RoomStatusOverlay";
import { actionName } from "./reviewMatch";
import { useMatch, type MatchSummary, type UseMatchReturn } from "./useMatch";
import { setSfxVolume } from "./useSoundEffects";
import { useIsMobile } from "./useIsMobile";

// ─── Lazy-load desktop-only hand-tracking + camera control ───
// HMR cache-bust
const LazyDesktopHandTracking = lazy(() => import("./DesktopHandTracking"));

interface GameScreenProps {
  onExit: () => void;
  gameMode: GameMode;
  difficulty: Difficulty;
  score: Scoreboard;
  onGameEnd: (winner: "red" | "yellow" | "draw", summary: MatchSummary) => void;
  player1Name: string;
  player2Name: string;
  timerDuration: number;
  /** Whether each player gets a Blast Token. Default true. */
  blastTokens?: boolean;
  soundEnabled: boolean;
  onSoundToggle: () => void;
  onDifficultyChange?: (d: Difficulty) => void;
  p1Token?: TokenConfig;
  p2Token?: TokenConfig;
  /** The Room's Match seam when this Match is online. */
  transport?: OnlineMatchTransport;
  /** The Role this player holds when this Match is online — kept after the Room fails. */
  role?: Role;
  /** Why an online Match is paused or has ended as no contest; null while ready. */
  roomNotice?: RoomNotice | null;
  onP1TokenChange?: (config: TokenConfig) => void;
  onP2TokenChange?: (config: TokenConfig) => void;
  /** Shown in the result card, between the headline and the buttons. */
  resultExtra?: ReactNode;
}

type Color = "red" | "yellow";
type Pending = "leave" | "restart" | "hint" | "undo";

const CASUAL_DETAIL = "It won't count on the Leaderboard.";

const CONFIRM: Record<Pending, ConfirmCopy> = {
  leave: { title: "Leave this match?", detail: "The match in progress will be lost.", confirm: "Leave", cancel: "Keep playing" },
  restart: { title: "Restart this match?", detail: "The board will be cleared.", confirm: "Restart", cancel: "Keep playing" },
  hint: { title: "Using a hint makes this game casual", detail: CASUAL_DETAIL, confirm: "Use hint", cancel: "No thanks" },
  undo: { title: "Using undo makes this game casual", detail: CASUAL_DETAIL, confirm: "Undo move", cancel: "No thanks" },
};

function resultCopy({ winner, gameMode, myColor, winnerName }: {
  winner: UseMatchReturn["winner"];
  gameMode: GameMode;
  myColor: Color;
  winnerName: string;
}) {
  if (winner !== "red" && winner !== "yellow") {
    return { headline: "It's a draw", detail: "No one connected four." };
  }
  if (gameMode === "local") {
    return { headline: `${winnerName} wins!`, detail: "Connected four in a row." };
  }
  // Against the bot the human is red.
  const won = winner === (gameMode === "bot" ? "red" : myColor);
  const opponent = gameMode === "bot" ? "The bot" : winnerName;
  return won
    ? { headline: "You win!", detail: "You connected four." }
    : { headline: "You lost", detail: `${opponent} connected four.` };
}

export function GameScreen({ onExit, gameMode, difficulty, score, onGameEnd, player1Name, player2Name, timerDuration, blastTokens = true, soundEnabled, onSoundToggle, onDifficultyChange, p1Token, p2Token, transport, role, roomNotice = null, onP1TokenChange, onP2TokenChange, resultExtra }: GameScreenProps) {
  const isMobile = useIsMobile();
  const reducedMotion = useReducedMotion();
  const viewport = useViewport();
  const layout = gameLayout(viewport);
  const side = layout.mode === "side";

  // The deep move pipeline: board state, turn legality, AI, online sync, countdown,
  // winner recording — all behind four verbs (drop / blast / autoBlast / reset).
  const match = useMatch({ gameMode, difficulty, timerDuration, blastTokens, soundEnabled, transport, role, onGameEnd });

  // Camera status for the toolbar toggle, read from the hand-tracking input.
  const handCamera = useHandCamera();

  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tokenEditPlayer, setTokenEditPlayer] = useState<Color | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  // SFX volume state (persisted to localStorage)
  const [sfxVolume, setSfxVolumeState] = useState(() => {
    const saved = localStorage.getItem("make4-sfx-volume");
    return saved ? parseInt(saved) : 80;
  });
  const handleSfxVolumeChange = (v: number) => {
    setSfxVolumeState(v);
    setSfxVolume(v); // update the global Web Audio master volume
    localStorage.setItem("make4-sfx-volume", String(v));
  };

  // Initialize SFX volume on mount
  useEffect(() => {
    setSfxVolume(sfxVolume);
  }, []);

  // A decided Match or a Room problem makes the question moot.
  useEffect(() => {
    if (match.winner || roomNotice) setPending(null);
  }, [match.winner, roomNotice]);

  // The clock keeps running behind the question. Once it passes the turn, a hint
  // would be for the other player.
  useEffect(() => {
    setPending((asked) => (asked === "hint" ? null : asked));
  }, [match.currentPlayer]);

  const names: Record<Color, string> = { red: player1Name, yellow: player2Name };
  const tokens: Record<Color, TokenConfig | undefined> = { red: p1Token, yellow: p2Token };
  const blastsHeld: Record<Color, boolean> = { red: match.redBlastToken, yellow: match.yellowBlastToken };

  const started = match.moves.length > 0 || match.board.some((row) => row.some(Boolean));

  const requestExit = () => {
    if (started && !match.winner) setPending("leave");
    else onExit();
  };
  const requestRestart = () => {
    if (!match.winner && match.moves.length >= 4) setPending("restart");
    else match.reset();
  };
  const assist = (kind: "hint" | "undo") => {
    if (kind === "hint") void match.requestHint();
    else match.undo();
  };
  // Only a timed Match can reach the Leaderboard, so only it needs the warning.
  const requestAssist = (kind: "hint" | "undo") => {
    if (match.timerEnabled && !match.assisted) setPending(kind);
    else assist(kind);
  };
  const confirmPending = () => {
    if (pending === "leave") onExit();
    else if (pending === "restart") match.reset();
    else if (pending) assist(pending);
    setPending(null);
  };

  /** Board, keyboard and camera input stop while something else has the player's attention. */
  const boardDisabled = match.inputDisabled || !!pending || leaderboardOpen || menuOpen || !!tokenEditPlayer;

  const statusFor = (color: Color) => {
    if (match.winner) {
      if (match.winner === "draw") return "Draw";
      return match.winner === color ? "Winner" : "Good game";
    }
    if (match.countdown > 0) return "Get ready";
    if (match.currentPlayer !== color) return "Waiting";
    if (gameMode === "bot" && color === "yellow") return "Bot is thinking…";
    if (match.blastMode) return "Tap a piece to blast";
    const mine = gameMode === "bot" || (gameMode === "online" && color === match.myColor);
    return mine ? "Your turn" : `${names[color]}'s turn`;
  };

  const renderPlayer = (color: Color) => {
    const active = match.currentPlayer === color && !match.winner;
    return (
      <PlayerPanel
        color={color}
        name={names[color]}
        wins={score[color]}
        variant={side ? "card" : "bar"}
        tokenConfig={tokens[color]}
        active={active}
        status={statusFor(color)}
        blast={!blastTokens ? null : !blastsHeld[color] ? "used" : active && match.blastMode ? "armed" : "ready"}
        timer={active && match.timerEnabled && match.countdown <= 0 ? { seconds: match.timer, duration: match.timerDuration } : null}
        onEditToken={gameMode !== "online" || match.myColor === color ? () => setTokenEditPlayer(color) : undefined}
      />
    );
  };

  const actions = (
    <ActionBar
      layout={side ? "column" : "row"}
      decided={match.winner ? { onRematch: match.reset, onResults: () => match.setShowWinnerOverlay(true) } : null}
      blast={blastTokens ? {
        armed: match.blastMode,
        disabled: match.inputDisabled || !match.hasBlastToken,
        onToggle: match.toggleBlast,
      } : null}
      assists={gameMode === "online" ? null : {
        canHint: match.canHint,
        onHint: () => requestAssist("hint"),
        canUndo: match.canUndo,
        onUndo: () => requestAssist("undo"),
      }}
    />
  );

  const board = (
    <div className="relative">
      <GameBoard
        board={match.board}
        currentPlayer={match.currentPlayer}
        winner={match.winner}
        winningCells={match.winningCells}
        onDrop={match.drop}
        onBlast={match.blast}
        hasBlastToken={match.hasBlastToken}
        blastMode={match.blastMode}
        disabled={boardDisabled}
        onToggleBlast={match.toggleBlast}
        onHover={match.hover}
        p1Token={p1Token}
        p2Token={p2Token}
        cellSize={boardCellSize(viewport.width)}
        lastMove={match.moves[match.moves.length - 1] ?? null}
        hint={match.hint}
      />
      <CountdownOverlay countdown={match.countdown} label={match.countdownLabel} />
    </div>
  );

  /** The board is sized against this box, so it must take its size from the layout, not its content. */
  const boardArea = (
    <div
      className="min-w-0 min-h-0 w-full flex items-center justify-center"
      style={side
        ? { containerType: "size", height: "100%" }
        : { containerType: "size", flex: "1 1 0", maxHeight: stackedBoardHeight(viewport.width) }}
    >
      {board}
    </div>
  );

  const bottomColor: Color = gameMode === "online" ? match.myColor : "red";
  const topColor: Color = bottomColor === "red" ? "yellow" : "red";
  const result = resultCopy({
    winner: match.winner,
    gameMode,
    myColor: match.myColor,
    winnerName: match.winner === "yellow" ? player2Name : player1Name,
  });
  // A log that starts mid-board lost its opening to a snapshot repair; don't report a short count.
  const wholeLog = !!match.moves[0] && match.moves[0].before.board.every((row) => row.every((cell) => !cell));
  const announcement = match.winner ? "" : match.hint ? `Hint: ${actionName(match.hint)}` : statusFor(match.currentPlayer);

  return (
    <div className="h-dvh w-full relative overflow-hidden flex flex-col" style={{ background: "var(--g-bg)" }}>
      {/* Background grid — desktop only */}
      {!isMobile && (
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            opacity: "var(--g-grid-opacity)",
            backgroundImage: `linear-gradient(var(--g-grid-dot) 1px, transparent 1px),
                              linear-gradient(90deg, var(--g-grid-dot) 1px, transparent 1px)`,
            backgroundSize: "40px 40px",
          }}
        />
      )}

      {!reducedMotion && <Decorations />}

      <div className="relative z-20 flex-shrink-0">
        <TopBar
          onHome={requestExit}
          onRestart={requestRestart}
          restartDisabled={!match.canReset}
          casual={match.assisted}
          soundEnabled={soundEnabled}
          onSoundToggle={onSoundToggle}
          sfxVolume={sfxVolume}
          onSfxVolumeChange={handleSfxVolumeChange}
          menuOpen={menuOpen}
          onMenuOpenChange={setMenuOpen}
          onLeaderboard={() => setLeaderboardOpen((o) => !o)}
          cameraTracking={handCamera.isTracking}
          cameraLoading={handCamera.isLoading}
          cameraError={handCamera.error}
          onCameraToggle={isMobile ? undefined : toggleHandTracking}
        />
      </div>

      <p className="sr-only" role="status">{announcement}</p>

      {side ? (
        <main
          className="relative z-10 flex-1 min-h-0 w-full mx-auto grid gap-4 px-3 pb-2"
          style={{
            gridTemplateColumns: `${layout.panel}px minmax(0, 1fr) ${layout.panel}px`,
            gridTemplateRows: "minmax(0, 1fr)",
            maxWidth: layout.panel * 2 + 760,
          }}
        >
          <div className="min-h-0 overflow-y-auto flex flex-col justify-center p-0.5">{renderPlayer("red")}</div>
          {boardArea}
          {/* The bottom padding keeps the buttons clear of the music button. */}
          <div className={`min-h-0 overflow-y-auto flex flex-col gap-2 p-0.5 ${isMobile ? "" : "pb-16"}`}>
            <div className="my-auto flex flex-col gap-2">
              {renderPlayer("yellow")}
              {actions}
            </div>
          </div>
        </main>
      ) : (
        <main className="relative z-10 flex-1 min-h-0 flex flex-col items-center gap-2 px-1 pb-2">
          <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-2">
            <div className="w-full max-w-[640px] px-1">{renderPlayer(topColor)}</div>
            {boardArea}
            <div className="w-full max-w-[640px] px-1">{renderPlayer(bottomColor)}</div>
          </div>
          <div className="w-full max-w-md px-1">{actions}</div>
        </main>
      )}

      <WinnerOverlay
        open={!!match.winner && match.showWinnerOverlay && match.countdown <= 0 && !roomNotice}
        winner={match.winner}
        headline={result.headline}
        detail={result.detail}
        moves={wholeLog ? match.moves.filter((move) => move.action.type !== "timeout").length : null}
        blastsUsed={blastTokens ? Number(!match.redBlastToken) + Number(!match.yellowBlastToken) : null}
        score={score}
        p1Label={player1Name}
        p2Label={player2Name}
        difficulty={difficulty}
        onDifficultyChange={gameMode === "bot" ? onDifficultyChange : undefined}
        extra={resultExtra}
        onPlayAgain={match.reset}
        onExit={onExit}
        onClose={() => match.setShowWinnerOverlay(false)}
        onLeaderboard={() => { match.setShowWinnerOverlay(false); setLeaderboardOpen(true); }}
      />

      <ConfirmDialog
        copy={pending ? CONFIRM[pending] : null}
        onConfirm={confirmPending}
        onCancel={() => setPending(null)}
      />

      {/* Online Room interruption / no contest — above everything, input is paused */}
      <RoomStatusOverlay notice={roomNotice} onExit={onExit} />

      {/* Spotify Player — hidden on mobile for performance */}
      {!isMobile && <SpotifyPlayer />}

      {/* Desktop hand-tracking + camera control — lazy-loaded so mobile never
          downloads useHandTracking.ts, CameraControl.tsx, or MediaPipe. */}
      {!isMobile && (
        <Suspense fallback={null}>
          <LazyDesktopHandTracking
            blastMode={match.blastMode}
            currentPlayer={match.currentPlayer}
            onDrop={match.drop}
            onAutoBlast={match.autoBlast}
            onRematch={match.reset}
            onHover={match.hover}
            disabled={boardDisabled}
            winner={match.winner}
            board={match.board}
            hasBlastToken={match.hasBlastToken}
          />
        </Suspense>
      )}

      <LeaderboardDrawer
        isOpen={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        viewingPlayerName={viewingPlayerName({ role, player1Name, player2Name })}
      />

      {tokenEditPlayer && (
        <TokenCustomizer
          isOpen={true}
          onClose={() => setTokenEditPlayer(null)}
          playerColor={tokenEditPlayer}
          playerName={names[tokenEditPlayer]}
          currentConfig={tokens[tokenEditPlayer] || { type: "default" }}
          onSave={(config) => {
            if (tokenEditPlayer === "red") onP1TokenChange?.(config);
            else onP2TokenChange?.(config);
            setTokenEditPlayer(null);
          }}
        />
      )}
    </div>
  );
}

function CountdownOverlay({ countdown, label }: { countdown: number; label: string | null }) {
  const circumference = 2 * Math.PI * 110;
  return (
    <AnimatePresence>
      {countdown > 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="absolute inset-0 z-30 flex items-center justify-center rounded-3xl"
          style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)" }}
        >
          <div className="relative flex items-center justify-center w-[min(240px,70%)] aspect-square">
            <svg aria-hidden className="absolute inset-0 w-full h-full" viewBox="0 0 240 240" style={{ opacity: 0.35 }}>
              <circle cx="120" cy="120" r="110" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
              <motion.circle
                cx="120"
                cy="120"
                r="110"
                fill="none"
                stroke="#A259FF"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={circumference}
                animate={{ strokeDashoffset: [0, circumference] }}
                transition={{ duration: 4, ease: "linear" }}
                transform="rotate(-90 120 120)"
              />
            </svg>

            <AnimatePresence mode="wait">
              <motion.div
                key={countdown}
                initial={{ scale: 0.3, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 2, opacity: 0 }}
                transition={{ type: "spring", damping: 12, stiffness: 200 }}
                className="flex flex-col items-center justify-center"
              >
                <span
                  className="text-[40px] sm:text-[80px]"
                  style={{
                    fontWeight: 700,
                    lineHeight: 1,
                    letterSpacing: "-2px",
                    background: countdown === 1
                      ? "linear-gradient(135deg, #0ACF83, #1ABCFE)"
                      : "linear-gradient(135deg, #A259FF, #F24E1E)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                    filter: "drop-shadow(0 0 40px rgba(162,89,255,0.4))",
                  }}
                >
                  {label}
                </span>
                {countdown > 1 && (
                  <span className="mt-1 text-2xs sm:text-sm uppercase tracking-[3px] text-white/80">Get ready</span>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Floating shapes, wide screens only. */
function Decorations() {
  return (
    <div aria-hidden className="pointer-events-none">
      <motion.div animate={{ y: [0, -10, 0] }} transition={{ repeat: Infinity, duration: 6 }} className="absolute top-[15%] left-[2%] hidden xl:block">
        <GridDots />
      </motion.div>
      <motion.div animate={{ y: [0, 8, 0] }} transition={{ repeat: Infinity, duration: 5 }} className="absolute bottom-[20%] right-[3%] hidden xl:block">
        <GridDots />
      </motion.div>
      <motion.div animate={{ y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 4, delay: 1 }} className="absolute top-[40%] left-[4%] hidden xl:block">
        <DiamondShape color="#0ACF83" />
      </motion.div>
    </div>
  );
}
