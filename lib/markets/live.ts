import "server-only";

import { cached } from "./cache";
import {
  kalshiGame,
  kalshiLivePhase,
  kalshiScore,
  milestoneTargetIds,
  parseKalshiLive,
  parseKalshiMilestone,
  polymarketGame,
  withKalshiTeams,
  type KalshiGameInfo,
  type KalshiLive,
  type KalshiMilestone,
} from "./live-model";
import type { ListedEvent, LiveGame, LiveScore, Sport } from "./types";

// Live scores, plays and box scores. Kalshi's live data endpoints are public.
// Polymarket US sends each game's score inside its event; its timeline and
// stats are what polymarket.us itself reads, and answer without a key.

const KALSHI_TRADE = "https://external-api.kalshi.com/trade-api/v2";
const POLY_GATEWAY = "https://gateway.polymarket.us";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

// Kalshi publishes play-by-play for these.
const KALSHI_PBP = new Set<Sport>(["football", "basketball", "soccer", "hockey", "baseball"]);

// The scoreboard, plays and box score of the game an event is about. Null for
// an event that is not a game, or one the venue does not follow.
// `maxAgeMs` is for the live feed: how old a kept answer may be.
export function loadGame(event: ListedEvent, maxAgeMs?: number): Promise<LiveGame | null> {
  const game = event.game;
  if (!game) return Promise.resolve(null);
  if (event.platform === "kalshi") {
    return cached(`game:kalshi:${game.id}`, 3 * SECOND, () => kalshiLiveGame(game.id), maxAgeMs);
  }

  // The score came with the event. Before the start there are no plays to ask for.
  const score = game.score;
  if (!score) return Promise.resolve(null);
  const started = score.phase !== "pre";
  return Promise.all([
    game.timeline && started ? polymarketFeed(game.id, "timeline", maxAgeMs) : null,
    game.stats && started ? polymarketFeed(game.id, "stats", maxAgeMs) : null,
  ]).then(([timeline, stats]) => polymarketGame(score, timeline, stats));
}

// For a page's first render, which should not wait on a slow feed. The client
// polls for the rest.
export function loadGameWithin(event: ListedEvent, waitMs: number): Promise<LiveGame | null> {
  return within(waitMs, loadGame(event)).catch(() => null);
}

// Each Kalshi game's score on its events, waiting at most `waitMs`. Polymarket
// events carry theirs already. A slow feed leaves the board without Kalshi
// scores for one refresh, and its lookups still finish and warm the caches.
// The wait is short: scores are a bonus, and a page held up for them feels
// broken long before they arrive.
export async function withKalshiScores(events: ListedEvent[], waitMs = 500): Promise<ListedEvent[]> {
  const ids = [...new Set(events.flatMap((event) => (event.platform === "kalshi" && event.game ? [event.game.id] : [])))];
  if (ids.length === 0) return events;
  const scores = await within(waitMs, kalshiScores(ids)).catch(() => null);
  if (!scores) return events;
  return events.map((event) =>
    event.platform === "kalshi" && event.game
      ? { ...event, game: { ...event.game, score: scores.get(event.game.id) ?? null } }
      : event,
  );
}

async function kalshiScores(ids: string[]): Promise<Map<string, LiveScore>> {
  const lives = await kalshiLiveBatch(ids);
  // Only games underway or over show a score, so only theirs need teams.
  const started = ids.filter((id) => {
    const live = lives.get(id);
    return live != null && kalshiLivePhase(live) !== "pre";
  });
  const infos = await kalshiGameInfos(started);
  const scores = new Map<string, LiveScore>();
  for (const id of started) {
    const info = infos.get(id);
    const live = lives.get(id);
    const score = info && live ? kalshiScore(info, live) : null;
    if (score) scores.set(id, score);
  }
  return scores;
}

async function kalshiLiveGame(milestoneId: string): Promise<LiveGame | null> {
  const id = encodeURIComponent(milestoneId);
  const [payload, infos] = await Promise.all([
    getJson(withParams(`${KALSHI_TRADE}/live_data/milestone/${id}`, [["include_player_stats", "true"]])),
    kalshiGameInfos([milestoneId]),
  ]);
  const live = parseKalshiLive(payload);
  const info = infos.get(milestoneId);
  if (!live || !info) return null;

  const started = kalshiLivePhase(live) !== "pre";
  const players = Object.keys(asRecord(live.details.player_stats) ?? {});
  const [pbp, targets] = await Promise.all([
    started && KALSHI_PBP.has(info.sport)
      ? getJson(`${KALSHI_TRADE}/live_data/milestone/${id}/game_stats`).catch(() => null)
      : null,
    // A box score without names is still a game page, so names fail softly.
    players.length > 0 ? kalshiTargets(players).catch(() => new Map<string, Rec>()) : new Map<string, Rec>(),
  ]);
  return kalshiGame(info, live, pbp, targets);
}

// Live data for many games in one request each hundred.
function kalshiLiveBatch(ids: string[]): Promise<Map<string, KalshiLive>> {
  const sorted = [...new Set(ids)].sort();
  return cached(`kalshi-live:${sorted.join(",")}`, 5 * SECOND, async () => {
    const lives = new Map<string, KalshiLive>();
    for (const chunk of chunks(sorted, 100)) {
      const payload = await getJson(
        withParams(
          `${KALSHI_TRADE}/live_data/batch`,
          chunk.map((id) => ["milestone_ids", id]),
        ),
      );
      for (const item of asArray(asRecord(payload)?.live_datas)) {
        const id = str(asRecord(item)?.milestone_id);
        const live = parseKalshiLive(item);
        if (id && live) lives.set(id, live);
      }
    }
    return lives;
  });
}

// A game's sport, start and sides, with their teams' names and logos. Each
// milestone is asked for once; all their teams in one request.
async function kalshiGameInfos(ids: string[]): Promise<Map<string, KalshiGameInfo>> {
  const milestones = await mapLimit(ids, 6, (id) => kalshiMilestone(id).catch(() => null));
  const targets = await kalshiTargets(milestones.flatMap((milestone) => (milestone ? milestoneTargetIds(milestone) : []))).catch(
    () => new Map<string, Rec>(),
  );
  const infos = new Map<string, KalshiGameInfo>();
  ids.forEach((id, index) => {
    const milestone = milestones[index];
    if (milestone) infos.set(id, withKalshiTeams(milestone, targets));
  });
  return infos;
}

// A game's milestone does not change once it is listed.
function kalshiMilestone(milestoneId: string): Promise<KalshiMilestone | null> {
  return cached(`kalshi-milestone:${milestoneId}`, 6 * HOUR, async () =>
    parseKalshiMilestone(await getJson(`${KALSHI_TRADE}/milestones/${encodeURIComponent(milestoneId)}`)),
  );
}

type Rec = Record<string, unknown>;

// Teams and players, by structured target id. They rarely change, so each is
// kept for hours, and only the ones not already kept are asked for.
const targetMemo = new Map<string, { expires: number; value: Rec | null }>();

async function kalshiTargets(ids: string[]): Promise<Map<string, Rec>> {
  const now = Date.now();
  const wanted = [...new Set(ids)];
  const missing = wanted.filter((id) => (targetMemo.get(id)?.expires ?? 0) <= now);

  for (const chunk of chunks(missing, 200)) {
    const payload = await getJson(
      withParams(`${KALSHI_TRADE}/structured_targets`, [
        ...chunk.map((id): [string, string] => ["ids", id]),
        ["page_size", String(chunk.length)],
      ]),
    );
    const found = new Map<string, Rec>();
    for (const item of asArray(asRecord(payload)?.structured_targets)) {
      const target = asRecord(item);
      const id = str(target?.id);
      if (target && id) found.set(id, target);
    }
    // One Kalshi does not know is not asked about again for a while.
    for (const id of chunk) {
      const target = found.get(id) ?? null;
      targetMemo.set(id, { expires: now + (target ? 12 * HOUR : 30 * MINUTE), value: target });
    }
  }
  if (targetMemo.size > 5_000) {
    for (const [id, entry] of targetMemo) if (entry.expires <= now) targetMemo.delete(id);
  }

  const targets = new Map<string, Rec>();
  for (const id of wanted) {
    const target = targetMemo.get(id)?.value;
    if (target) targets.set(id, target);
  }
  return targets;
}

// Polymarket answers 404 for a game it keeps no timeline or stats for.
function polymarketFeed(eventId: string, feed: "timeline" | "stats", maxAgeMs?: number) {
  return cached(
    `poly-${feed}:${eventId}`,
    4 * SECOND,
    () => getJson(`${POLY_GATEWAY}/v1/events/${encodeURIComponent(eventId)}/${feed}`).catch(() => null),
    maxAgeMs,
  );
}

// Resolves to null if `task` takes longer than `ms`. The task keeps running.
function within<T>(ms: number, task: Promise<T>): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), ms);
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// Runs `load` over `items`, at most `limit` at a time, in order.
async function mapLimit<T, R>(items: T[], limit: number, load: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await load(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}

// A repeated key is sent once per value.
function withParams(base: string, params: [string, string][]) {
  const url = new URL(base);
  for (const [key, value] of params) url.searchParams.append(key, value);
  return url.href;
}

// A 404 is null.
async function getJson(url: string) {
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "polytrading" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
}

function asRecord(value: unknown): Rec | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Rec;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
