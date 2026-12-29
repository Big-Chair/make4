/**
 * engineTypes.ts — the vocabulary shared by the engine, the Match and the
 * Match review. Types only.
 */
import type { Board } from "./useConnect4";
import type { MatchAction } from "./matchSync";

/** Everything the rules need to know to continue a Match from here. */
export interface Position {
  board: Board;
  toMove: "red" | "yellow";
  redBlastToken: boolean;
  yellowBlastToken: boolean;
}

/** A move a player chooses. A Timeout is not one: it happens to them. */
export type EngineAction = Exclude<MatchAction, { type: "timeout" }>;

/** One applied Match move and the Position it was played from. */
export interface MatchMove {
  player: "red" | "yellow";
  action: MatchAction;
  before: Position;
}

export interface ScoredAction {
  action: EngineAction;
  /** Worth to the player to move; higher is better. See WIN_SCORE. */
  score: number;
}

/** Scores beyond ±(WIN_SCORE - 100) are forced wins/losses; a faster win scores
 *  closer to WIN_SCORE: WIN_SCORE minus the number of plies until the win. */
export const WIN_SCORE = 1_000_000;
