import "server-only";

import { cached } from "./cache";
import { buildCandles, joinSlices, parseKalshiCandles, planCandles, slicesFromSamples, type CandlePlan } from "./candles";
import { midOf } from "./model";
import {
  LIVE_SECONDS,
  type BookLevel,
  type CandleBody,
  type CandleRange,
  type Contract,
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

// Polymarket US has no candles, so a bar is built from several price samples:
// a minute apart for the short ranges, five for a week. ALL takes hourly ones,
// or daily ones for a market old enough to be drawn in daily bars.
const POLY_CANDLE_SAMPLES: Record<Exclude<CandleRange, "ALL">, { interval: string; fidelity: number }> = {
  "1H": { interval: "INTERVAL_1H", fidelity: 1 },
  "6H": { interval: "INTERVAL_6H", fidelity: 1 },
  "1D": { interval: "INTERVAL_1D", fidelity: 1 },
  "1W": { interval: "INTERVAL_1W", fidelity: 5 },
};

// One outcome's candlestick bars. Unlike the lines, a venue that fails here
// throws, so the chart can say so instead of drawing nothing.
export function loadCandles(event: ListedEvent, contract: Contract, range: CandleRange): Promise<CandleBody> {
  const ttl = range === "1H" || range === "6H" ? 10_000 : 60_000;
  return cached(`candles:${event.platform}:${contract.id}:${range}`, ttl, async () => {
    const now = Math.floor(Date.now() / 1000);
    const opened = Math.floor(Date.parse(event.openTime ?? "") / 1000);
    const plan = planCandles(range, now, Number.isFinite(opened) ? opened : null);
    const candles =
      event.platform === "kalshi"
        ? await kalshiCandles(event, contract, plan)
        : buildCandles(await polymarketSlices(contract.id, range, plan), plan, contract.open);
    return { period: plan.period, candles };
  });
}

// Kalshi's candles are a minute, an hour or a day long. Bars are rolled up
// from the longest of those that fits inside one.
async function kalshiCandles(event: ListedEvent, contract: Contract, plan: CandlePlan) {
  if (!event.series) return [];
  const url = `${KALSHI_TRADE}/series/${encodeURIComponent(event.series)}/markets/${encodeURIComponent(contract.id)}/candlesticks`;
  const ask = async (start: number, minutes: number) =>
    parseKalshiCandles(
      await getJson(url, { start_ts: String(start), end_ts: String(plan.end), period_interval: String(minutes) }),
    );
  const minutes = plan.period < HOUR ? 1 : plan.period < DAY ? 60 : 1440;
  if (minutes === 1) return buildCandles(await ask(plan.start, 1), plan, contract.open);

  // Kalshi sends an hour or a day once it is over. The one still running is
  // rolled up from its minutes.
  const [whole, running] = await Promise.all([ask(plan.start, minutes), ask(plan.end - minutes * 60, 1)]);
  // Its days end at midnight Eastern, so the daily and weekly bars do too.
  const phase = minutes === 1440 && whole.through != null ? whole.through % DAY : 0;
  return buildCandles(joinSlices(whole, running), plan, contract.open, phase);
}

// Polymarket's hourly and daily samples stop at the last whole hour or day
// too, so ALL adds a finer look at the time since.
async function polymarketSlices(slug: string, range: CandleRange, plan: CandlePlan) {
  if (range !== "ALL") return slicesFromSamples(await polymarketSamples(slug, POLY_CANDLE_SAMPLES[range]));
  // At 180 minutes and up, Polymarket sends one sample a day.
  const daily = plan.period >= DAY;
  const [whole, running] = await Promise.all([
    polymarketSamples(slug, { interval: "INTERVAL_ALL", fidelity: daily ? 180 : 60 }),
    polymarketSamples(slug, daily ? { interval: "INTERVAL_1D", fidelity: 5 } : { interval: "INTERVAL_1H", fidelity: 1 }),
  ]);
  return joinSlices(slicesFromSamples(whole), slicesFromSamples(running));
}

// `maxAgeMs` is for the live feed: how old a kept answer may be.
export function loadDepth(event: ListedEvent, contractId: string, maxAgeMs?: number): Promise<Depth> {
  return cached(
    `depth:${event.platform}:${contractId}`,
    3_000,
    async () => {
      if (event.platform === "kalshi") {
        const [book, trades] = await Promise.all([kalshiBook(contractId), kalshiTrades(contractId).catch(() => [])]);
        return { book, trades, fetchedAt: new Date().toISOString() };
      }
      return { book: await polymarketBook(contractId), trades: null, fetchedAt: new Date().toISOString() };
    },
    maxAgeMs,
  );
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
  const { span, period: fixed } = KALSHI_RANGE[range];
  const now = Math.floor(Date.now() / 1000);
  const opened = Math.floor(Date.parse(event.openTime ?? "") / 1000);
  // ALL starts when the market opened, or a year back if that is unknown.
  const start = span > 0 ? now - span : Number.isFinite(opened) ? opened : now - 365 * DAY;
  // A market's first weeks are drawn from hours: a point a day makes a staircase of a young market.
  const period = range === "ALL" && now - start <= 60 * DAY ? 60 : fixed;
  const url = `${KALSHI_TRADE}/series/${encodeURIComponent(event.series)}/markets/${encodeURIComponent(ticker)}/candlesticks`;
  const ask = async (from: number, minutes: number) =>
    kalshiPoints(await getJson(url, { start_ts: String(from), end_ts: String(now), period_interval: String(minutes) }));
  if (period === 1) return ask(start, 1);
  // Kalshi sends an hour or a day once it is over. The time since comes from
  // its minutes, so a market an hour old still has a line.
  const [whole, running] = await Promise.all([ask(start, period), ask(now - period * 60, 1)]);
  return joinPoints(whole, running);
}

// One price per candle: the midpoint of the bid and ask, as Kalshi's own chart
// draws. Trades bounce between the two, which made the line jitter by a cent.
// With a side of the book empty, the last trade, then the last price carried on.
function kalshiPoints(payload: unknown): PricePoint[] {
  const points: PricePoint[] = [];
  for (const candle of asArray(asRecord(payload)?.candlesticks)) {
    const record = asRecord(candle);
    const t = num(record?.end_period_ts);
    const close = dollars(asRecord(record?.price)?.close_dollars);
    const bid = dollars(asRecord(record?.yes_bid)?.close_dollars);
    const ask = dollars(asRecord(record?.yes_ask)?.close_dollars);
    const p = midOf({ yesBid: bid, yesAsk: ask }) ?? close ?? points.at(-1)?.p;
    if (t != null && p != null) points.push({ t, p });
  }
  return points;
}

// A finer look at the time since the coarse history ends, added to it.
function joinPoints(whole: PricePoint[], running: PricePoint[]) {
  const reached = whole.at(-1)?.t ?? Number.NEGATIVE_INFINITY;
  return [...whole, ...running.filter((point) => point.t > reached)];
}

// Polymarket's hourly and daily samples stop at the last whole hour or day
// too, so the week and the whole history add the time since.
const POLY_RUNNING: Partial<Record<HistoryRange, { interval: string; fidelity: number }>> = {
  "1W": { interval: "INTERVAL_1H", fidelity: 1 },
  ALL: { interval: "INTERVAL_1D", fidelity: 5 },
};

async function polymarketHistory(slug: string, range: Exclude<HistoryRange, "LIVE">): Promise<PricePoint[]> {
  const running = POLY_RUNNING[range];
  if (!running) return polymarketSamples(slug, POLY_RANGE[range]);
  const [whole, since] = await Promise.all([
    polymarketSamples(slug, POLY_RANGE[range]),
    // The line is still worth drawing without it.
    polymarketSamples(slug, running).catch(() => []),
  ]);
  return joinPoints(whole, since);
}

// The price every `fidelity` minutes over an interval. Throws when the venue
// refuses, which the lines treat as no history.
async function polymarketSamples(
  slug: string,
  { interval, fidelity }: { interval: string; fidelity: number },
): Promise<PricePoint[]> {
  const response = await fetch(POLY_HISTORY, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": "polytrading" },
    body: JSON.stringify({ symbol: slug, fixed_interval: interval, fidelity }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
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
