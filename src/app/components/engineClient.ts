/**
 * engineClient.ts — how the app asks the engine for moves.
 *
 * Async so the search can leave the main thread; callers never know where it runs.
 */
import type { Difficulty } from "./difficulty";
import { analysePosition, chooseAction, type SearchLimits } from "./engine";
import type { EngineReply, EngineRequest } from "./engine.worker";
import type { EngineAction, Position, ScoredAction } from "./engineTypes";

/** On the main thread the search freezes the page, so it gets far less room. */
const MAIN_THREAD_LIMITS: SearchLimits = { timeMs: 120, maxNodes: 40_000 };
/** A worker silent this long is taken for dead. */
const WATCHDOG_MS = 8000;

interface Pending {
  resolve: (result: unknown) => void;
  onMainThread: () => void;
  watchdog: ReturnType<typeof setTimeout>;
}

const pending = new Map<number, Pending>();
let worker: Worker | null = null;
let workerBroken = false;
let lastId = 0;

/** Give up on the worker for good and answer what it still owes. */
function abandonWorker() {
  workerBroken = true;
  worker?.terminate();
  worker = null;
  const owed = [...pending.values()];
  pending.clear();
  for (const request of owed) {
    clearTimeout(request.watchdog);
    request.onMainThread();
  }
}

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
  } catch {
    workerBroken = true;
    return null;
  }
  worker.onmessage = ({ data }: MessageEvent<EngineReply>) => {
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    clearTimeout(request.watchdog);
    if ("error" in data) request.onMainThread();
    else request.resolve(data.result);
  };
  worker.onerror = abandonWorker;
  worker.onmessageerror = abandonWorker;
  return worker;
}

type Ask = EngineRequest extends infer R ? (R extends EngineRequest ? Omit<R, "id"> : never) : never;

function ask<T>(request: Ask, compute: () => T | Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    // A microtask, never a timer: it has to resolve under fake timers too.
    const onMainThread = () => void Promise.resolve().then(compute).then(resolve, reject);
    const target = getWorker();
    if (!target) return onMainThread();
    const id = ++lastId;
    pending.set(id, {
      resolve: resolve as (result: unknown) => void,
      onMainThread,
      watchdog: setTimeout(abandonWorker, WATCHDOG_MS),
    });
    try {
      target.postMessage({ ...request, id });
    } catch {
      abandonWorker();
    }
  });
}

/** The bot's move for the player to move, played at `difficulty`. Null when no move is legal. */
export async function requestBotAction(opts: {
  position: Position;
  difficulty: Difficulty;
}): Promise<EngineAction | null> {
  const { position, difficulty } = opts;
  return ask({ kind: "action", position, difficulty }, () =>
    chooseAction({ position, difficulty, limits: MAIN_THREAD_LIMITS }),
  );
}

/** Let the page draw and take input. A message, not a timer, for the same reason as above. */
const breathe = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/** Every legal move for the player to move, best first. Empty when the game is over. */
export async function requestAnalysis(position: Position): Promise<ScoredAction[]> {
  return ask({ kind: "analysis", position }, async () => {
    // A review asks for many in a row, which would otherwise freeze the page throughout.
    await breathe();
    return analysePosition(position, MAIN_THREAD_LIMITS).actions;
  });
}
