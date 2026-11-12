import { midOf } from "./model";
import type { Candle, CandleRange, PricePoint } from "./types";

// Candlestick bars for one outcome's YES price, built from what each venue
// publishes: Kalshi's own candlesticks, rolled up to the bar length a range
// calls for, and Polymarket US's price samples, which have no candles at all.
//
// The price is the midpoint of the bid and ask, as on the venues' own charts.
// Trades land on the bid, then the ask, then the bid again, so bars drawn
// from them grow a one cent wick every period while the market stands still.

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

// How far back each range looks, and how long its bars are.
const RANGES: Record<Exclude<CandleRange, "ALL">, { span: number; period: number }> = {
  "1H": { span: HOUR, period: MINUTE },
  "6H": { span: 6 * HOUR, period: 5 * MINUTE },
  "1D": { span: DAY, period: 15 * MINUTE },
  "1W": { span: WEEK, period: HOUR },
};
// ALL uses the finest of these that shows the market's whole life in MAX_BARS bars.
const ALL_PERIODS = [HOUR, 4 * HOUR, DAY, WEEK];
const MAX_BARS = 300;

// The bars a range asks for: each `period` seconds long, from `start` to `end`.
export type CandlePlan = { period: number; start: number; end: number };

// `opened` is when the market opened, for ALL. Unknown, ALL goes back a year.
// The start lands on a bar's edge, so the first bar is a whole one.
export function planCandles(range: CandleRange, now: number, opened: number | null): CandlePlan {
  if (range !== "ALL") {
    const { span, period } = RANGES[range];
    return { period, start: Math.floor((now - span) / period) * period, end: now };
  }
  const from = opened != null && opened < now ? opened : now - 365 * DAY;
  const period = ALL_PERIODS.find((option) => (now - from) / option <= MAX_BARS) ?? WEEK;
  return { period, start: Math.floor(from / period) * period, end: now };
}

// A stretch of trading as the venue reports it, ending at `end`. Shorter than
// a bar, or as long as one.
export type Slice = { end: number; open: number; high: number; low: number; close: number; volume: number | null };

// `seed` is the price before the first slice, where the venue gives one.
// `through` is how far the venue's answer reaches: the end of its last period.
export type Slices = { slices: Slice[]; seed: number | null; through: number | null };

const OHLC = ["open_dollars", "high_dollars", "low_dollars", "close_dollars"] as const;

// Kalshi's candlesticks: for each period, the bid's and the ask's open, high,
// low and close, and the same for trades. A slice is the midpoint of the bid
// and ask, or the trades where a side of the book was empty. Kalshi leaves out
// periods in which nothing changed, so the price before the first one it
// sends is that period's open.
export function parseKalshiCandles(payload: unknown): Slices {
  const slices: Slice[] = [];
  let through: number | null = null;
  for (const item of asArray(asRecord(payload)?.candlesticks)) {
    const candle = asRecord(item);
    const end = num(candle?.end_period_ts);
    if (end == null) continue;
    through = Math.max(through ?? end, end);
    const [bid, ask, trades] = [candle?.yes_bid, candle?.yes_ask, candle?.price].map((side) => {
      const record = asRecord(side);
      return OHLC.map((key) => dollars(record?.[key]));
    });
    const mids = OHLC.map((_, index) => midOf({ yesBid: bid[index], yesAsk: ask[index] }));
    const [open, high, low, close] = mids.every((mid) => mid != null) ? mids : trades;
    if (open == null || high == null || low == null || close == null) continue;
    // The halved highs and lows are not always the midpoint's own, so keep them around the body.
    slices.push({
      end,
      open,
      high: Math.max(open, high, close),
      low: Math.min(open, low, close),
      close,
      volume: num(candle?.volume_fp) ?? num(candle?.volume),
    });
  }
  slices.sort((left, right) => left.end - right.end);
  return { slices, seed: slices[0]?.open ?? null, through };
}

// Polymarket US publishes a price at regular times, with no open, high or low.
// Each sample becomes the move from the one before it, so a bar made of
// several has a real high and low.
export function slicesFromSamples(points: PricePoint[]): Slices {
  const slices = points.map((point, index): Slice => {
    const open = index > 0 ? points[index - 1].p : point.p;
    return { end: point.t, open, high: Math.max(open, point.p), low: Math.min(open, point.p), close: point.p, volume: null };
  });
  return { slices, seed: null, through: points.at(-1)?.t ?? null };
}

// A venue's hourly and daily history stops at the last whole hour or day.
// `running` is a finer look at the time since, and takes over where `whole` ends.
export function joinSlices(whole: Slices, running: Slices): Slices {
  const from = whole.through ?? Number.NEGATIVE_INFINITY;
  return {
    slices: [...whole.slices, ...running.slices.filter((slice) => slice.end > from)],
    seed: whole.through == null ? running.seed : whole.seed,
    through: running.through ?? whole.through,
  };
}

// Rolls slices up into one bar per period, with no gaps: a period nothing
// happened in gets a flat bar at the last close, so the chart's axis reads as
// time. Bars start at the plan's start where the price before it is known,
// else at the first trade. They run to the plan's end while the market is
// open, and stop at its last trade once it has closed.
//
// `phase` moves the bars' edges off the round hour, for a venue whose days
// start somewhere else: Kalshi's daily candles end at midnight Eastern.
export function buildCandles(source: Slices, plan: CandlePlan, open: boolean, phase = 0): Candle[] {
  const { slices } = source;
  const { period } = plan;
  const floor = (time: number) => Math.floor((time - phase) / period) * period + phase;
  const start = floor(plan.start);
  let seed = source.seed;
  const bars = new Map<number, Candle>();
  for (const slice of slices) {
    // A slice ending on a bar's edge belongs to the bar that just ended.
    const t = floor(slice.end - 1);
    if (t < start) {
      // Too early to draw, but it says where the first bar starts from.
      seed = slice.close;
      continue;
    }
    const bar = bars.get(t);
    if (!bar) {
      bars.set(t, { t, o: slice.open, h: slice.high, l: slice.low, c: slice.close, v: slice.volume });
      continue;
    }
    bar.h = Math.max(bar.h, slice.high);
    bar.l = Math.min(bar.l, slice.low);
    bar.c = slice.close;
    if (slice.volume != null) bar.v = (bar.v ?? 0) + slice.volume;
  }
  if (bars.size === 0 && (seed == null || !open)) return [];

  const traded = [...bars.keys()];
  const first = seed != null ? start : Math.min(...traded);
  const last = open ? floor(plan.end) : Math.max(...traded);
  // Volume is known for the whole chart or not at all.
  const quiet = slices.some((slice) => slice.volume != null) ? 0 : null;
  const candles: Candle[] = [];
  let price = seed;
  for (let t = first; t <= last; t += period) {
    const bar = bars.get(t);
    if (bar) candles.push(bar);
    else if (price != null) candles.push({ t, o: price, h: price, l: price, c: price, v: quiet });
    price = bar?.c ?? price;
  }
  return candles;
}

// "1m", "15m", "4h", "1D", "1W"
export function periodLabel(period: number) {
  if (period >= WEEK) return `${Math.round(period / WEEK)}W`;
  if (period >= DAY) return `${Math.round(period / DAY)}D`;
  if (period >= HOUR) return `${Math.round(period / HOUR)}h`;
  return `${Math.round(period / MINUTE)}m`;
}

function dollars(value: unknown) {
  const parsed = num(value);
  return parsed != null && parsed >= 0 && parsed <= 1 ? parsed : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

// Numbers, and strings that hold one.
function num(value: unknown) {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}
