import type { LivePhase } from "../markets/types";

// How often a feed reads its venue, in milliseconds. One feed serves everyone
// following a topic, so these are the venue's whole cost of a busy market.
export const PACE = { event: 3_000, depth: 2_000, board: 10_000 } as const;

// A game in play moves every few seconds. One not started, or over, changes rarely.
export const GAME_PACE: Record<LivePhase, number> = {
  live: 3_000,
  break: 8_000,
  pre: 30_000,
  final: 60_000,
  off: 60_000,
};

// A feed that has not moved for this long reads half as often.
const QUIET_AFTER = 30_000;
// The longest a failing feed waits before it tries again.
const MAX_WAIT = 30_000;

// How long a feed waits before its next read: its own pace while its market is
// moving, twice that once it has gone quiet, and longer after each failure in
// a row, so a venue that is refusing requests is not asked for more.
export function nextDelay(base: number, failures: number, quietMs: number) {
  if (failures > 0) return Math.min(MAX_WAIT, base * 2 ** Math.min(failures, 5));
  return quietMs >= QUIET_AFTER ? base * 2 : base;
}
