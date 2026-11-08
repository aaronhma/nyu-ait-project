import "server-only";

import { cached } from "./cache";
import {
  LIVE_SECONDS,
  type BookLevel,
  type ContractHistory,
  type Depth,
  type HistoryRange,
  type ListedEvent,
  type PricePoint,
  type Trade,
} from "./types";

// Price history, order books and the trade tape for one event's contracts.
// Callers pass contracts from a loaded event, so every id here is one the
// venue already listed.

const KALSHI_TRADE = "https://external-api.kalshi.com/trade-api/v2";
const POLY_GATEWAY = "https://gateway.polymarket.us";
// Polymarket US serves history over Connect RPC. JSON requests work without a key.
const POLY_HISTORY = `${POLY_GATEWAY}/gateway.price_history.v1.PriceHistoryService/GetPriceHistory`;
// Price samples every two seconds, for the live chart.
const POLY_LIVE = `${POLY_GATEWAY}/gateway.price_history.v2.LiveTradeService/GetLiveTradeHistory`;

const BOOK_LEVELS = 8;
const HOUR = 3600;
const DAY = 24 * HOUR;

// Kalshi candles come in 1 minute, 1 hour and 1 day periods.
const KALSHI_RANGE: Record<Exclude<HistoryRange, "LIVE">, { span: number; period: 1 | 60 | 1440 }> = {
  "1H": { span: HOUR, period: 1 },
  "6H": { span: 6 * HOUR, period: 1 },
  "1D": { span: DAY, period: 1 },
  "1W": { span: 7 * DAY, period: 60 },
  ALL: { span: 0, period: 1440 },
};

// What polymarket.us itself asks for. Fidelity is minutes per point.
const POLY_RANGE: Record<Exclude<HistoryRange, "LIVE">, { interval: string; fidelity: number }> = {
  "1H": { interval: "INTERVAL_1H", fidelity: 1 },
  "6H": { interval: "INTERVAL_6H", fidelity: 1 },
  "1D": { interval: "INTERVAL_1D", fidelity: 5 },
  "1W": { interval: "INTERVAL_1W", fidelity: 60 },
  ALL: { interval: "INTERVAL_ALL", fidelity: 180 },
};

export function loadHistory(event: ListedEvent, contractIds: string[], range: HistoryRange) {
  const key = `history:${event.platform}:${event.eventId}:${range}:${contractIds.join(",")}`;
  // Short ranges move faster, so they expire sooner.
  const ttl = range === "LIVE" ? 1_500 : range === "1H" || range === "6H" ? 20_000 : 60_000;
  return cached(key, ttl, () =>
    Promise.all(
      // One contract failing leaves its line empty, not the whole chart.
      contractIds.map(async (contractId): Promise<ContractHistory> => {
        const load =
          range === "LIVE"
            ? event.platform === "kalshi"
              ? kalshiLive(contractId)
              : polymarketLive(contractId)
            : event.platform === "kalshi"
              ? kalshiHistory(event, contractId, range)
              : polymarketHistory(contractId, range);
        return { contractId, points: await load.catch(() => []) };
      }),
    ),
  );
}

export function loadDepth(event: ListedEvent, contractId: string): Promise<Depth> {
  return cached(`depth:${event.platform}:${contractId}`, 3_000, async () => {
    if (event.platform === "kalshi") {
      const [book, trades] = await Promise.all([kalshiBook(contractId), kalshiTrades(contractId).catch(() => [])]);
      return { book, trades, fetchedAt: new Date().toISOString() };
    }
    return { book: await polymarketBook(contractId), trades: null, fetchedAt: new Date().toISOString() };
  });
}

// Kalshi's finest candle is a minute, so the live line is drawn from the
// trade tape: every fill in the last minute, starting from the last fill before it.
async function kalshiLive(ticker: string): Promise<PricePoint[]> {
  const trades = await kalshiTrades(ticker, 200);
  const start = Math.floor(Date.now() / 1000) - LIVE_SECONDS;
  const points = trades
    .map((trade) => ({ t: Math.floor(Date.parse(trade.time) / 1000), p: trade.price }))
    .filter((point) => Number.isFinite(point.t))
    .sort((left, right) => left.t - right.t);
  const before = points.filter((point) => point.t < start).at(-1);
  const inside = points.filter((point) => point.t >= start);
  return before ? [{ t: start, p: before.p }, ...inside] : inside;
}

async function polymarketLive(slug: string): Promise<PricePoint[]> {
  const response = await fetch(POLY_LIVE, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "polytrading" },
    body: JSON.stringify({ symbols: [slug], start_timestamp: Math.floor(Date.now() / 1000) - LIVE_SECONDS }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return [];
  const payload = (await response.json()) as unknown;
  const result = asArray(asRecord(payload)?.results).map(asRecord).find((item) => item?.symbol === slug);
  return samples(result?.history);
}

async function kalshiHistory(
  event: ListedEvent,
  ticker: string,
  range: Exclude<HistoryRange, "LIVE">,
): Promise<PricePoint[]> {
  if (!event.series) return [];
  const { span, period } = KALSHI_RANGE[range];
  const now = Math.floor(Date.now() / 1000);
  const opened = Math.floor(Date.parse(event.openTime ?? "") / 1000);
  // ALL starts when the market opened, or a year back if that is unknown.
  const start = span > 0 ? now - span : Number.isFinite(opened) ? opened : now - 365 * DAY;
  const payload = await getJson(
    `${KALSHI_TRADE}/series/${encodeURIComponent(event.series)}/markets/${encodeURIComponent(ticker)}/candlesticks`,
    { start_ts: String(start), end_ts: String(now), period_interval: String(period) },
  );

  const points: PricePoint[] = [];
  for (const candle of asArray(asRecord(payload)?.candlesticks)) {
    const record = asRecord(candle);
    const t = num(record?.end_period_ts);
    // A period with no trade has no close. Use the quote midpoint, then carry the last price.
    const close = dollars(asRecord(record?.price)?.close_dollars);
    const bid = dollars(asRecord(record?.yes_bid)?.close_dollars);
    const ask = dollars(asRecord(record?.yes_ask)?.close_dollars);
    const mid = bid != null && ask != null && ask >= bid ? (bid + ask) / 2 : null;
    const p = close ?? mid ?? points.at(-1)?.p;
    if (t != null && p != null) points.push({ t, p });
  }
  return points;
}

async function polymarketHistory(slug: string, range: Exclude<HistoryRange, "LIVE">): Promise<PricePoint[]> {
  const { interval, fidelity } = POLY_RANGE[range];
  const response = await fetch(POLY_HISTORY, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "polytrading" },
    body: JSON.stringify({ symbol: slug, fixed_interval: interval, fidelity }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) return [];
  const payload = (await response.json()) as unknown;
  return samples(asRecord(payload)?.history);
}

// Polymarket's { timestamp, longPrice } samples, oldest first.
function samples(value: unknown): PricePoint[] {
  return asArray(value)
    .flatMap((item) => {
      const record = asRecord(item);
      const t = num(record?.timestamp);
      const p = num(record?.longPrice);
      return t != null && p != null && p >= 0 && p <= 1 ? [{ t, p }] : [];
    })
    .sort((left, right) => left.t - right.t);
}

// Kalshi lists resting YES bids and NO bids, each lowest first. A NO bid at
// 22¢ is an offer to sell YES at 78¢, so YES asks are 1 minus the NO bids.
async function kalshiBook(ticker: string) {
  const payload = await getJson(`${KALSHI_TRADE}/markets/${encodeURIComponent(ticker)}/orderbook`, {
    depth: String(BOOK_LEVELS),
  });
  const book = asRecord(asRecord(payload)?.orderbook_fp);
  const levels = (value: unknown, flip: boolean) =>
    asArray(value).flatMap((pair): BookLevel[] => {
      const [rawPrice, rawSize] = asArray(pair);
      const price = dollars(rawPrice);
      const size = num(rawSize);
      if (price == null || size == null || size <= 0) return [];
      return [{ price: flip ? round4(1 - price) : price, size }];
    });
  return {
    bids: levels(book?.yes_dollars, false).sort((left, right) => right.price - left.price),
    asks: levels(book?.no_dollars, true).sort((left, right) => left.price - right.price),
  };
}

async function kalshiTrades(ticker: string, limit = 30): Promise<Trade[]> {
  const payload = await getJson(`${KALSHI_TRADE}/markets/trades`, { ticker, limit: String(limit) });
  return asArray(asRecord(payload)?.trades).flatMap((item): Trade[] => {
    const trade = asRecord(item);
    const id = str(trade?.trade_id);
    const time = str(trade?.created_time);
    const price = dollars(trade?.yes_price_dollars);
    const size = num(trade?.count_fp) ?? num(trade?.count);
    const side = str(trade?.taker_side) === "no" ? "no" : "yes";
    return id && time && price != null && size != null ? [{ id, time, side, price, size }] : [];
  });
}

// Polymarket US quotes the long (YES) side as bids and offers.
async function polymarketBook(slug: string) {
  const payload = await getJson(`${POLY_GATEWAY}/v1/markets/${encodeURIComponent(slug)}/book`);
  const data = asRecord(asRecord(payload)?.marketData);
  const levels = (value: unknown) =>
    asArray(value).flatMap((item): BookLevel[] => {
      const level = asRecord(item);
      const price = dollars(asRecord(level?.px)?.value ?? level?.px);
      const size = num(level?.qty);
      return price != null && size != null && size > 0 ? [{ price, size }] : [];
    });
  return {
    bids: levels(data?.bids).sort((left, right) => right.price - left.price).slice(0, BOOK_LEVELS),
    asks: levels(data?.offers).sort((left, right) => left.price - right.price).slice(0, BOOK_LEVELS),
  };
}

async function getJson(base: string, params: Record<string, string> = {}) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "polytrading" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
}

function dollars(value: unknown) {
  const parsed = num(value);
  return parsed != null && parsed >= 0 && parsed <= 1 ? parsed : null;
}

function round4(value: number) {
  return Math.round(value * 10_000) / 10_000;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function num(value: unknown) {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}
