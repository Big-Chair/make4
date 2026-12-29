import { useCallback, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Bot, CircleHelp, Moon, Play, RotateCcw, Sun, Users, Wifi } from "lucide-react";
import Make4Logo from "../../imports/Make4Logo";
import { TrophyIcon } from "../../imports/trophy-icon";
import type { Scoreboard } from "../App";
import type { SiteStats } from "./api";
import { botName, type Difficulty } from "./difficulty";
import { FigmaLogo } from "./FigmaDecorations";
import { Leaderboard } from "./Leaderboard";
import { useLeaderboard } from "./leaderboardQuery";
import { StartHowToPlay } from "./startHowToPlay";
import { StartPreview } from "./startPreview";
import {
  DEFAULT_SETUP,
  loadSetup,
  quickPlayLabel,
  readStored,
  storeSetup,
  timerSeconds,
  writeStored,
  type Setup,
} from "./startSetup";
import { StartSetupSheet } from "./startSetupSheet";
import { StartStats } from "./startStats";
import { g, useTheme } from "./ThemeContext";
import { TokenCustomizer } from "./TokenCustomizer";
import { type TokenConfig, DEFAULT_TOKEN_RED, DEFAULT_TOKEN_YELLOW, getSlotToken, save as saveToken } from "./tokens";

export type GameMode = "local" | "bot" | "online";

interface StartScreenProps {
  onStart: (mode: GameMode, difficulty?: Difficulty, player1?: string, player2?: string, timerDuration?: number, soundEnabled?: boolean, p1Token?: TokenConfig, p2Token?: TokenConfig) => void;
  score: Scoreboard;
  onResetScore: () => void;
  /** The last player who played on this device; their Leaderboard row is highlighted. */
  leaderboardPlayerName?: string;
  siteStats?: SiteStats | null;
  dailySlot?: ReactNode;
  progressSlot?: ReactNode;
}

const CHOICE =
  "w-full min-h-14 rounded-2xl px-4 cursor-pointer flex items-center justify-center gap-2.5 text-center leading-tight transition-transform motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-figma-blue";
const PRIMARY = {
  background: "linear-gradient(135deg, #0ACF83, #07B873)",
  color: "#04251A",
  boxShadow: "0 6px 24px rgba(10,207,131,0.3)",
};
const CORNER =
  "absolute z-20 top-[max(0.75rem,env(safe-area-inset-top))] size-11 rounded-full flex items-center justify-center cursor-pointer bg-g-surface border border-g-border text-g-text-secondary";

export function StartScreen({ onStart, score, onResetScore, leaderboardPlayerName, siteStats, dailySlot, progressSlot }: StartScreenProps) {
  const [p1Name, setP1Name] = useState(() => readStored("make4_p1Name"));
  const [p2Name, setP2Name] = useState(() => readStored("make4_p2Name"));
  const [p1Token, setP1Token] = useState<TokenConfig>(() => getSlotToken("p1") ?? DEFAULT_TOKEN_RED);
  const [p2Token, setP2Token] = useState<TokenConfig>(() => getSlotToken("p2") ?? DEFAULT_TOKEN_YELLOW);
  const [customizingToken, setCustomizingToken] = useState<"p1" | "p2" | null>(null);
  const [lastSetup] = useState(loadSetup);
  const [draft, setDraft] = useState<Setup>(lastSetup ?? DEFAULT_SETUP);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { isDark, toggleTheme } = useTheme();
  const still = useReducedMotion() === true;
  const leaderboard = useLeaderboard({ viewingPlayerName: leaderboardPlayerName });
  const hasScore = score.red > 0 || score.yellow > 0 || score.draws > 0;
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  const start = (setup: Setup) => {
    storeSetup(setup);
    const vsBot = setup.mode === "bot";
    const name1 = p1Name.trim() || "Player 1";
    const name2 = vsBot ? botName(setup.difficulty) : p2Name.trim() || "Player 2";
    onStart(
      setup.mode,
      vsBot ? setup.difficulty : undefined,
      name1,
      name2,
      timerSeconds(setup),
      setup.sound,
      p1Token,
      p2Token,
    );
    setSheetOpen(false);
    writeStored("make4_p1Name", name1);
    // Only persist the human-typed name — never a bot label.
    if (!vsBot) writeStored("make4_p2Name", p2Name.trim());
    // Persist per-slot + per-name locally (server sync happens on customizer save)
    saveToken(name1, p1Token, { slot: "p1", toServer: false });
    saveToken(name2, p2Token, { slot: "p2", toServer: false });
  };

  const openSheet = (mode: "local" | "bot") => {
    setDraft((d) => ({ ...d, mode }));
    setSheetOpen(true);
  };

  const scrollToHowTo = () => {
    document.getElementById("how-to-play")?.scrollIntoView?.({ behavior: still ? "auto" : "smooth" });
    document.getElementById("start-how-title")?.focus({ preventScroll: true });
  };

  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-g-bg">
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          opacity: "var(--g-grid-opacity)",
          backgroundImage: `linear-gradient(var(--g-grid-dot) 1px, transparent 1px),
                            linear-gradient(90deg, var(--g-grid-dot) 1px, transparent 1px)`,
          backgroundSize: "40px 40px",
        }}
      />

      <button type="button" onClick={scrollToHowTo} aria-label="How to play" className={`${CORNER} left-3`}>
        <CircleHelp size={20} />
      </button>
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
        className={`${CORNER} right-3`}
      >
        {isDark ? <Sun size={20} /> : <Moon size={20} />}
      </button>

      <main className="relative z-10 mx-auto w-full max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-8 flex flex-col items-center">
        <motion.div
          initial={still ? false : { y: -16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="flex flex-col items-center"
        >
          <h1 className="w-[clamp(190px,50vw,260px)] aspect-[208.586/48.7687]">
            <span className="sr-only">Make 4</span>
            <span aria-hidden="true" className="block size-full">
              <Make4Logo />
            </span>
          </h1>
          <p className="mt-1.5 text-sm text-g-text-muted">Connect four — with one Blast each.</p>
        </motion.div>

        <div className="mt-3 mb-4 w-full">
          <StartPreview p1Token={p1Token} p2Token={p2Token} paused={sheetOpen} />
        </div>

        <div className="w-full max-w-sm flex flex-col gap-2">
          {lastSetup && (
            <button type="button" onClick={() => start(lastSetup)} className={`${CHOICE} min-h-16 flex-col !gap-0.5`} style={PRIMARY}>
              <span className="flex items-center gap-2 text-lg font-semibold">
                <Play size={18} fill="currentColor" aria-hidden="true" />
                {quickPlayLabel(lastSetup)}
              </span>
              <span className="text-xs font-medium" aria-hidden="true">
                {p1Name || "Player 1"} · {lastSetup.timed ? `${timerSeconds(lastSetup)}s turns` : "no timer"}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openSheet("bot")}
            aria-haspopup="dialog"
            className={`${CHOICE} ${lastSetup ? "bg-g-surface border border-g-border text-g-text" : "text-lg font-semibold"}`}
            style={lastSetup ? undefined : PRIMARY}
          >
            <Bot size={20} />
            vs Bot
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => openSheet("local")} aria-haspopup="dialog" className={`${CHOICE} bg-g-surface border border-g-border text-g-text`}>
              <Users size={18} className="shrink-0" />
              2 Players
            </button>
            <button
              type="button"
              onClick={() => onStart("online")}
              className={`${CHOICE} bg-g-surface border border-g-border text-g-text text-sm`}
            >
              <Wifi size={18} className="shrink-0 text-figma-blue" />
              Play online with a friend
            </button>
          </div>
        </div>

        {(dailySlot || progressSlot) && (
          <div className={`mt-5 w-full grid gap-3 ${dailySlot && progressSlot ? "md:grid-cols-2" : "max-w-sm"}`}>
            {dailySlot && <div className="min-w-0">{dailySlot}</div>}
            {progressSlot && <div className="min-w-0">{progressSlot}</div>}
          </div>
        )}

        <div className="mt-10 w-full flex flex-col gap-6">
          {hasScore && (
            <section aria-label="Session score" className="self-center rounded-2xl pl-5 pr-2 py-2 flex items-center gap-4 bg-g-surface-subtle border border-g-border-light tabular-nums">
              <h2 className="text-sm text-g-text-muted">This session</h2>
              <span className="flex items-center gap-1.5 text-figma-red">
                <span className="size-3 rounded-full bg-figma-red" />
                <span className="sr-only">Red wins</span>
                {score.red}
              </span>
              <span className="text-sm text-g-text-muted">
                {score.draws} {score.draws === 1 ? "draw" : "draws"}
              </span>
              <span className="flex items-center gap-1.5 text-g-yellow">
                <span className="size-3 rounded-full bg-figma-yellow" />
                <span className="sr-only">Yellow wins</span>
                {score.yellow}
              </span>
              <button
                type="button"
                onClick={onResetScore}
                aria-label="Reset session score"
                className="size-11 rounded-xl flex items-center justify-center cursor-pointer bg-g-surface-subtle border border-g-border text-g-text-muted"
              >
                <RotateCcw size={15} />
              </button>
            </section>
          )}

          <StartHowToPlay />

          <section aria-label="Leaderboard" className="rounded-2xl p-4 bg-g-surface-faint border border-g-border-subtle">
            <h2 className="flex items-center gap-2 mb-2 px-1 text-g-text">
              <TrophyIcon size={16} color={g.yellow} />
              Leaderboard
            </h2>
            <Leaderboard query={leaderboard} />
          </section>

          {siteStats && <StartStats stats={siteStats} />}

          <footer className="flex items-center justify-center gap-2 text-sm text-g-text-muted">
            Powered by
            <FigmaLogo size={16} />
            <span className="font-semibold">Figma Make</span>
          </footer>
        </div>
      </main>

      {sheetOpen && (
        <StartSetupSheet
          setup={draft}
          onChange={setDraft}
          player1={{ name: p1Name, onName: setP1Name, token: p1Token, onCustomize: () => setCustomizingToken("p1") }}
          player2={{ name: p2Name, onName: setP2Name, token: p2Token, onCustomize: () => setCustomizingToken("p2") }}
          covered={customizingToken !== null}
          onStart={() => start(draft)}
          onClose={closeSheet}
        />
      )}

      <TokenCustomizer
        isOpen={customizingToken !== null}
        onClose={() => setCustomizingToken(null)}
        playerColor={customizingToken === "p2" ? "yellow" : "red"}
        playerName={customizingToken === "p2" ? p2Name.trim() || "Player 2" : p1Name.trim() || "Player 1"}
        currentConfig={customizingToken === "p2" ? p2Token : p1Token}
        onSave={(config) => {
          if (customizingToken === "p1") {
            setP1Token(config);
            saveToken(p1Name, config, { slot: "p1" });
          } else {
            setP2Token(config);
            saveToken(p2Name, config, { slot: "p2" });
          }
        }}
      />
    </div>
  );
}
