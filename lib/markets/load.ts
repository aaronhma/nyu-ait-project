import "server-only";

import { cached } from "./cache";
import { withKalshiScores } from "./live";
import {
  chanceOf,
  interleave,
  matchesQuery,
  parseKalshiEvent,
  parseKalshiSearch,
  parsePolymarketEvent,
  parsePolymarketList,
  picturesOf,
  withPictures,
  type EventPictures,
} from "./model";
import { isEventId, isPlatform } from "./query";
import type { Board, BoardQuery, CategoryFilter, GameRef, ListedEvent, Platform, SortKey } from "./types";

const KALSHI_TRADE = "https://external-api.kalshi.com/trade-api/v2";
// The documented trade API cannot sort or search by text. This is the public
// catalog Kalshi's own site searches, and it already includes yes prices.
const KALSHI_SEARCH = "https://api.elections.kalshi.com/v1/search/series";
const POLY_GATEWAY = "https://gateway.polymarket.us";
// Events asked of each venue per page of the board.
const PAGE = 12;

const KALSHI_CATEGORIES: Record<CategoryFilter, string[]> = {
  all: [],
  politics: ["Politics", "Elections"],
  economics: ["Economics"],
  sports: ["Sports"],
  crypto: ["Crypto"],
  culture: ["Entertainment"],
  climate: ["Climate and Weather"],
};

const POLY_CATEGORIES: Record<CategoryFilter, string[]> = {
  all: [],
  politics: ["politics"],
  economics: ["macro", "finance"],
  sports: ["sports"],
  crypto: ["crypto"],
  culture: ["culture"],
  climate: ["climate", "weather"],
};

export function loadBoard(query: BoardQuery) {
  const key = `board:${query.venue}:${query.category}:${query.sort}:${query.page}:${query.q.toLowerCase()}`;
  return cached(key, 12_000, () => fetchBoard(query));
}

// Kalshi's busiest open events by 24-hour volume, busiest first. Its search
// lists events by trending, not volume, so this sorts a large page itself.
// Games carry their live scores, which are fetched apart from the list's
// longer cache so they stay current.
export async function loadMostTraded(count: number) {
  const events = await cached(`most-traded:${count}`, 30_000, async () => {
    const events = await kalshiSearch("", 100);
    return events
      .filter((event) => event.volume != null && event.volume > 0)
      .sort((left, right) => (right.volume ?? 0) - (left.volume ?? 0))
      .slice(0, count)
      .map(withLikeliest);
  });
  return withKalshiScores(events);
}

// Polymarket US's busiest open events, busiest first. It publishes the order
// but no volume figures, and ranks by all-time volume, not the last day's:
// the nearest it has to what trades now. A few extra are asked for, in case
// some are closed. Its events carry their games' scores already.
export function loadPolymarketMostTraded(count: number) {
  return cached(`polymarket-most-traded:${count}`, 30_000, async () => {
    const payload = await getJson(`${POLY_GATEWAY}/v1/events`, {
      limit: String(count + 4),
      active: "true",
      closed: "false",
      orderBy: "volume",
      orderDirection: "desc",
    });
    return parsePolymarketList(payload)
      .filter((event) => event.open)
      .slice(0, count)
      .map(withLikeliest);
  });
}

// Shows the likeliest open outcome, even a near-certain one, which the board
// skips on ladders. Contracts arrive likeliest first.
function withLikeliest(event: ListedEvent): ListedEvent {
  const top = event.contracts.find((contract) => contract.open && chanceOf(contract) != null);
  if (!top) return event;
  return { ...event, subtitle: top.label, leadId: top.id, yesBid: top.yesBid, yesAsk: top.yesAsk, chance: chanceOf(top) };
}

// An event's pictures, kept for half an hour. The portfolio shows them for
// every market traded, settled ones included, on every refresh.
export function loadEventPictures(platform: Platform, eventId: string): Promise<EventPictures | null> {
  return cached(`pictures:${platform}:${eventId}`, 30 * 60_000, async () => {
    const event = await loadEvent(platform, eventId);
    return event ? picturesOf(event) : null;
  });
}

// Null for an unknown platform, a malformed id, or an event the exchange does not list.
export function loadEvent(platform: string, eventId: string): Promise<ListedEvent | null> {
  if (!isPlatform(platform) || !isEventId(platform, eventId)) return Promise.resolve(null);
  return cached(`event:${platform}:${eventId}`, 8_000, () => fetchEvent(platform, eventId));
}

async function fetchBoard(query: BoardQuery): Promise<Board> {
  const [kalshi, poly] = await Promise.all([
    settle("Kalshi", query.venue === "polymarketus" ? null : loadKalshi(query)),
    settle("Polymarket US", query.venue === "kalshi" ? null : loadPolymarket(query)),
  ]);
  const inCategory = (event: ListedEvent) =>
    query.category === "all" || event.categoryKey === query.category;
  // Kalshi searched by text already. Polymarket's search is looser, so check the words here.
  const events = interleave(
    kalshi.events.filter(inCategory),
    poly.events.filter((event) => inCategory(event) && matchesQuery(event, query.q)),
  );
  const size = PAGE * query.page;

  return {
    // Polymarket's events carry their games' scores. Kalshi's are asked for here.
    events: await withKalshiScores(sortEvents(events, query.sort).slice(0, size * 2)),
    fetchedAt: new Date().toISOString(),
    errors: [kalshi.error, poly.error].filter((error): error is string => Boolean(error)),
    hasMore: kalshi.events.length >= size || poly.events.length >= size,
  };
}

// Sorts what the venues sent, which is their busiest events. Ties keep the
// interleaved order, so neither venue crowds out the other.
function sortEvents(events: ListedEvent[], sort: SortKey) {
  const key: Record<SortKey, (event: ListedEvent) => number> = {
    volume: (event) => -(event.volume ?? 0),
    closing: (event) => Date.parse(event.closeTime ?? "") || Number.POSITIVE_INFINITY,
    tossup: (event) => (event.chance == null ? 1 : Math.abs(event.chance - 0.5)),
  };
  return [...events].sort((left, right) => key[sort](left) - key[sort](right));
}

// A venue that fails or is filtered out adds no events, and a failure adds an error.
async function settle(
  label: string,
  task: Promise<ListedEvent[]> | null,
): Promise<{ events: ListedEvent[]; error: string | null }> {
  try {
    return { events: (await task) ?? [], error: null };
  } catch {
    return { events: [], error: `${label} did not answer.` };
  }
}

async function loadKalshi(query: BoardQuery) {
  const categories = KALSHI_CATEGORIES[query.category];
  const size = PAGE * query.page;
  if (categories.length < 2) return kalshiSearch(query.q, size, categories[0]);

  const pages = await Promise.all(categories.map((category) => kalshiSearch(query.q, size, category)));
  const events = pages.flat();
  // An event can be listed under more than one category. Keep the first copy.
  return events
    .filter((event, index) => events.findIndex((other) => other.eventId === event.eventId) === index)
    .sort((left, right) => (right.volume ?? 0) - (left.volume ?? 0));
}

async function kalshiSearch(q: string, size: number, category?: string) {
  const payload = await getJson(KALSHI_SEARCH, {
    status: "open",
    page_size: String(size),
    query: q,
    category,
  });
  return parseKalshiSearch(payload).filter((event) => event.open);
}

async function loadPolymarket({ q, category, page }: BoardQuery) {
  const limit = String(PAGE * page);
  const payload = q
    ? await getJson(`${POLY_GATEWAY}/v1/search`, { query: q, limit })
    : await getJson(`${POLY_GATEWAY}/v1/events`, {
        limit,
        active: "true",
        closed: "false",
        orderBy: "volume",
        orderDirection: "desc",
        categories: POLY_CATEGORIES[category],
      });
  return parsePolymarketList(payload).filter((event) => event.open);
}

async function fetchEvent(platform: Platform, eventId: string) {
  const id = encodeURIComponent(eventId);
  if (platform === "kalshi") {
    const [payload, listing] = await Promise.all([
      getJson(`${KALSHI_TRADE}/events/${id}`, { with_nested_markets: "true" }),
      // The page still loads without pictures or a game.
      kalshiListing(eventId).catch(() => null),
    ]);
    const event = parseKalshiEvent(payload);
    if (!event) return null;
    const game = listing?.game ?? (event.categoryKey === "sports" ? await kalshiGameFor(eventId).catch(() => null) : null);
    return { ...withPictures(event, listing && picturesOf(listing)), game };
  }
  return parsePolymarketEvent(await getJson(`${POLY_GATEWAY}/v1/events/${id}`));
}

// The trade API sends no pictures, nor the game an event is about. Kalshi's
// search sends both, and finds an event by its ticker, open or settled. Neither
// changes often, so the listing is kept longer. Its prices are not used.
function kalshiListing(eventId: string) {
  return cached(`kalshi-listing:${eventId}`, 10 * 60_000, async () => {
    const payload = await getJson(KALSHI_SEARCH, { query: eventId, page_size: "5" }, 5_000);
    return parseKalshiSearch(payload).find((event) => event.eventId === eventId) ?? null;
  });
}

// For a sports event search did not find: the game it is related to, if any.
function kalshiGameFor(eventId: string): Promise<GameRef | null> {
  return cached(`kalshi-game-for:${eventId}`, 30 * 60_000, async () => {
    const payload = await getJson(`${KALSHI_TRADE}/milestones`, { related_event_ticker: eventId, limit: "1" }, 5_000);
    const milestones = (payload as { milestones?: { id?: unknown }[] } | null)?.milestones;
    const id = milestones?.[0]?.id;
    return typeof id === "string" && id ? { id, timeline: true, stats: true, score: null } : null;
  });
}

// Empty and missing params are left out. A list repeats its key. A 404 is null.
async function getJson(
  base: string,
  params: Record<string, string | string[] | undefined> = {},
  timeoutMs = 12_000,
) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item) url.searchParams.append(key, item);
    }
  }
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "polytrading" },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
}
