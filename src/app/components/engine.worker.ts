/** engine.worker.ts — the engine off the main thread. Spoken to by engineClient.ts. */
import { analysePosition, chooseAction } from "./engine";
import type { Difficulty } from "./difficulty";
import type { Position } from "./engineTypes";

export type EngineRequest =
  | { id: number; kind: "action"; position: Position; difficulty: Difficulty }
  | { id: number; kind: "analysis"; position: Position };

export type EngineReply = { id: number; result: unknown } | { id: number; error: string };

self.onmessage = ({ data }: MessageEvent<EngineRequest>) => {
  let reply: EngineReply;
  try {
    const result =
      data.kind === "action"
        ? chooseAction({ position: data.position, difficulty: data.difficulty })
        : analysePosition(data.position).actions;
    reply = { id: data.id, result };
  } catch (error) {
    reply = { id: data.id, error: String(error) };
  }
  self.postMessage(reply);
};
