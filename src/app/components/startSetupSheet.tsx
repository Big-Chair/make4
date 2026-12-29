import { useEffect, useRef, type FormEvent, type KeyboardEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Bot, Pencil, Timer, TimerOff, Volume2, VolumeX, X } from "lucide-react";
import { TrophyIcon } from "../../imports/trophy-icon";
import { DIFFICULTIES } from "./difficulty";
import { SettingSwitch } from "./SettingSwitch";
import { timerSeconds, type Setup } from "./startSetup";
import { StartToken } from "./startToken";
import { g } from "./ThemeContext";
import type { TokenConfig } from "./tokens";

interface PlayerField {
  name: string;
  onName: (name: string) => void;
  token: TokenConfig;
  onCustomize: () => void;
}

/** Names, tokens and settings for a vs Bot or 2 Players game. A bottom sheet on phones. */
export function StartSetupSheet({
  setup,
  onChange,
  player1,
  player2,
  covered,
  onStart,
  onClose,
}: {
  setup: Setup;
  onChange: (setup: Setup) => void;
  player1: PlayerField;
  player2: PlayerField;
  /** Another modal sits on top, so this one leaves the keyboard alone. */
  covered: boolean;
  onStart: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLFormElement>(null);
  const still = useReducedMotion() === true;
  // Only vs Bot and 2 Players open the sheet.
  const vsBot = setup.mode === "bot";
  const seconds = timerSeconds(setup);

  // The dialog itself takes focus: focusing an input would raise the phone keyboard over it.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  useEffect(() => {
    if (covered) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [covered, onClose]);

  const trapTab = (e: KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const all = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>("button, input:not([type=radio]), input[type=radio]:checked") ?? [],
    );
    if (all.length === 0) return;
    const edge = e.shiftKey ? all[0] : all[all.length - 1];
    if (document.activeElement === edge || document.activeElement === dialogRef.current) {
      e.preventDefault();
      (e.shiftKey ? all[all.length - 1] : all[0]).focus();
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onStart();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      style={{ background: g.overlayLight }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="start-setup-title"
        tabIndex={-1}
        onKeyDown={trapTab}
        onSubmit={submit}
        initial={still ? false : { y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="w-full sm:max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-g-bg-elevated border border-g-border-strong text-left outline-none"
        style={{ boxShadow: `0 -8px 40px ${g.shadowLg}` }}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 id="start-setup-title" className="text-g-text">
            {vsBot ? "Play vs Bot" : "2 Players"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="size-11 rounded-xl flex items-center justify-center cursor-pointer bg-g-surface text-g-text-secondary"
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto px-5 py-2 flex flex-col gap-4 custom-scrollbar">
          <NameRow
            {...player1}
            color="red"
            label={vsBot ? "Your name" : "Player 1 name"}
            tokenLabel={vsBot ? "Customize your token" : "Customize Player 1 token"}
          />
          {!vsBot && (
            <NameRow {...player2} color="yellow" label="Player 2 name" tokenLabel="Customize Player 2 token" />
          )}

          {vsBot && (
            <fieldset>
              <legend className="flex items-center gap-2 mb-2 text-sm text-g-text-secondary">
                <Bot size={15} /> Bot difficulty
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {DIFFICULTIES.map((d) => {
                  const picked = setup.difficulty === d.value;
                  return (
                    <label
                      key={d.value}
                      className="relative min-h-11 flex items-center gap-2.5 rounded-xl px-3 py-2 cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-figma-blue"
                      style={{
                        background: picked ? `${d.color}26` : g.surfaceSubtle,
                        border: `2px solid ${picked ? d.color : g.borderLight}`,
                      }}
                    >
                      <input
                        type="radio"
                        name="difficulty"
                        value={d.value}
                        checked={picked}
                        onChange={() => onChange({ ...setup, difficulty: d.value })}
                        className="sr-only"
                      />
                      <span className="size-2.5 rounded-full shrink-0" style={{ background: d.color }} />
                      <span className="flex flex-col leading-tight">
                        <span className="text-g-text font-semibold">{d.label}</span>
                        <span className="text-xs font-normal text-g-text-secondary">{d.desc}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="flex flex-col gap-3 rounded-xl px-4 py-3 bg-g-surface-subtle border border-g-border-light">
            <div className="flex min-h-8">
              <SettingSwitch
                on={setup.timed}
                onToggle={() => onChange({ ...setup, timed: !setup.timed })}
                label="Turn timer"
                onText={`${seconds}s turn timer`}
                offText="No timer"
                icon={Timer}
                offIcon={TimerOff}
                accent="#1ABCFE"
              />
            </div>
            <div className="flex min-h-8">
              <SettingSwitch
                on={setup.sound}
                onToggle={() => onChange({ ...setup, sound: !setup.sound })}
                label="Sound"
                onText="Sound on"
                offText="Sound off"
                icon={Volume2}
                offIcon={VolumeX}
                accent="#0ACF83"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 text-sm text-g-text-muted">
            <TrophyIcon size={13} color={g.yellow} />
            {setup.timed ? "Wins count toward the leaderboard" : "Casual game — not on the leaderboard"}
          </div>
        </div>

        <div className="px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-g-border-subtle">
          <button
            type="submit"
            className="w-full min-h-13 rounded-2xl cursor-pointer text-lg font-semibold"
            style={{ background: "linear-gradient(135deg, #0ACF83, #07B873)", color: "#04251A" }}
          >
            Start game
          </button>
        </div>
      </motion.form>
    </div>
  );
}

function NameRow({
  name,
  onName,
  token,
  onCustomize,
  color,
  label,
  tokenLabel,
}: PlayerField & { color: "red" | "yellow"; label: string; tokenLabel: string }) {
  const id = `start-name-${color}`;
  return (
    <div className="flex items-end gap-3">
      <button type="button" onClick={onCustomize} aria-label={tokenLabel} className="relative size-11 shrink-0 rounded-full cursor-pointer">
        <StartToken config={token} color={color} />
        <span className="absolute -bottom-1 -right-1 size-5 rounded-full flex items-center justify-center bg-g-bg border border-g-border-strong text-g-text">
          <Pencil size={11} />
        </span>
      </button>
      <div className="flex-1 min-w-0">
        <label htmlFor={id} className="block mb-1 text-sm text-g-text-secondary">
          {label}
        </label>
        <input
          id={id}
          type="text"
          value={name}
          maxLength={20}
          autoComplete="off"
          onChange={(e) => onName(e.target.value)}
          className="w-full min-h-11 rounded-xl px-4 bg-g-input-bg text-g-input-text border border-g-border-strong focus-visible:outline-2 focus-visible:outline-figma-blue"
        />
      </div>
    </div>
  );
}
