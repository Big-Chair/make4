import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PREVIEW_SCRIPTS, previewPieces, winningIds } from "./startPreviewScripts";
import { StartToken } from "./startToken";
import type { TokenConfig } from "./tokens";

const MOVE_MS = 700;
const BLAST_MS = 1200;
const WIN_MS = 2600;

/** True while the element is on screen in a visible tab. */
function useWatched(ref: React.RefObject<HTMLElement | null>): boolean {
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(() => !document.hidden);

  useEffect(() => {
    const onVisibility = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== "undefined" && ref.current) {
      observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
      observer.observe(ref.current);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, [ref]);

  return onScreen && tabVisible;
}

/** A small board that plays itself. Decorative: hidden from assistive tech. */
export function StartPreview({
  p1Token,
  p2Token,
  paused = false,
}: {
  p1Token: TokenConfig;
  p2Token: TokenConfig;
  paused?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const watched = useWatched(ref);
  const still = useReducedMotion() === true;
  const [{ game, step }, setFrame] = useState({ game: 0, step: 0 });

  const script = PREVIEW_SCRIPTS[game];
  const shown = still ? script.length : step;
  const pieces = previewPieces(script, shown);
  const winners = winningIds(pieces);
  const last = shown > 0 ? script[shown - 1] : null;
  const blast = last && "blast" in last ? last.blast : null;

  useEffect(() => {
    if (still || paused || !watched) return;
    const wait = step === script.length ? WIN_MS : blast ? BLAST_MS : MOVE_MS;
    const id = setTimeout(() => {
      setFrame((f) =>
        f.step === PREVIEW_SCRIPTS[f.game].length
          ? { game: (f.game + 1) % PREVIEW_SCRIPTS.length, step: 0 }
          : { ...f, step: f.step + 1 },
      );
    }, wait);
    return () => clearTimeout(id);
  }, [still, paused, watched, step, script, blast]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="start-preview"
      className="rounded-2xl p-2 mx-auto w-[min(240px,68vw,34svh)]"
      style={{
        background: "linear-gradient(180deg, var(--g-board-frame-start), var(--g-board-frame-end))",
        border: "2px solid var(--g-board-border)",
      }}
    >
      <div
        className="relative aspect-[7/6] rounded-lg overflow-hidden"
        style={{ background: "linear-gradient(180deg, var(--g-board-inner-start), var(--g-board-inner-end))" }}
      >
        {Array.from({ length: 42 }, (_, i) => (
          <Slot key={i} row={Math.floor(i / 7)} col={i % 7}>
            <span className="absolute inset-0 rounded-full" style={{ border: "1px solid var(--g-cell-border)" }} />
          </Slot>
        ))}
        {/* Keyed by game so a finished board clears at once instead of exploding. */}
        <div key={game} className="absolute inset-0">
          <AnimatePresence>
            {pieces.map((p) => (
              <motion.div
                key={p.id}
                className="absolute left-0 top-0 w-[14.2857%] h-[16.6667%] p-[1.2%]"
                style={{ x: `${p.col * 100}%` }}
                initial={still ? false : { y: "-100%" }}
                animate={{ y: `${p.row * 100}%` }}
                exit={{ scale: 0, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 24 }}
              >
                <motion.div
                  className="relative size-full rounded-full"
                  animate={{ opacity: winners.size > 0 && !winners.has(p.id) ? 0.35 : 1 }}
                  style={{ boxShadow: winners.has(p.id) ? "0 0 0 2px #fff, 0 0 10px #fff" : "none" }}
                >
                  <StartToken config={p.color === "red" ? p1Token : p2Token} color={p.color} />
                </motion.div>
              </motion.div>
            ))}
          </AnimatePresence>
          {blast && !still && (
            <Slot key={shown} row={blast[0]} col={blast[1]}>
              <motion.span
                className="absolute inset-0 rounded-full bg-figma-purple"
                initial={{ scale: 0.4, opacity: 0.9 }}
                animate={{ scale: 3, opacity: 0 }}
                transition={{ duration: 0.6, ease: "easeOut" }}
              />
            </Slot>
          )}
        </div>
      </div>
    </div>
  );
}

function Slot({ row, col, children }: { row: number; col: number; children: React.ReactNode }) {
  return (
    <div
      className="absolute w-[14.2857%] h-[16.6667%] p-[1.2%]"
      style={{ left: `${(col * 100) / 7}%`, top: `${(row * 100) / 6}%` }}
    >
      <div className="relative size-full">{children}</div>
    </div>
  );
}
