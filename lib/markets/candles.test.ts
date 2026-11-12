import { describe, expect, it } from "vitest";
import {
  buildCandles,
  joinSlices,
  parseKalshiCandles,
  periodLabel,
  planCandles,
  slicesFromSamples,
  type CandlePlan,
  type Slice,
  type Slices,
} from "./candles";

const HOUR = 3600;
const DAY = 24 * HOUR;
// 2026-11-12 19:00:00 UTC, on the hour.
const NOW = 1_794_510_000;

const slice = (end: number, open: number, high: number, low: number, close: number, volume: number | null = 10): Slice => ({
  end,
  open,
  high,
  low,
  close,
  volume,
});
const source = (slices: Slice[], seed: number | null = null): Slices => ({
  slices,
  seed,
  through: slices.at(-1)?.end ?? null,
});

describe("planning the bars", () => {
  it("gives each range its own bar length, starting on a bar's edge", () => {
    expect(planCandles("1H", NOW + 25, null)).toEqual({ period: 60, start: NOW - HOUR, end: NOW + 25 });
    expect(planCandles("6H", NOW, null).period).toBe(5 * 60);
    expect(planCandles("1D", NOW, null)).toEqual({ period: 15 * 60, start: NOW - DAY, end: NOW });
    expect(planCandles("1W", NOW, null).period).toBe(HOUR);
  });

  it("fits a market's whole life into a few hundred bars", () => {
    expect(planCandles("ALL", NOW, NOW - 2 * DAY).period).toBe(HOUR);
    expect(planCandles("ALL", NOW, NOW - 30 * DAY).period).toBe(4 * HOUR);
    expect(planCandles("ALL", NOW, NOW - 120 * DAY).period).toBe(DAY);
    expect(planCandles("ALL", NOW, NOW - 3 * 365 * DAY).period).toBe(7 * DAY);
    // Unknown, or nonsense: a year of weekly bars.
    expect(planCandles("ALL", NOW, null)).toMatchObject({ period: 7 * DAY });
    expect(planCandles("ALL", NOW, NOW + 60).period).toBe(7 * DAY);
  });

  it("names a bar length", () => {
    expect([60, 300, 900, HOUR, 4 * HOUR, DAY, 7 * DAY].map(periodLabel)).toEqual(["1m", "5m", "15m", "1h", "4h", "1D", "1W"]);
  });
});

describe("kalshi candlesticks", () => {
  const side = (open: string, high: string, low: string, close: string) => ({
    open_dollars: open,
    high_dollars: high,
    low_dollars: low,
    close_dollars: close,
  });
  // A minute in which trades hit the 55¢ bid and the 56¢ ask in turn, and the book never moved.
  const bouncing = (end: number) => ({
    end_period_ts: end,
    volume_fp: "1200.00",
    price: { ...side("0.5600", "0.5600", "0.5500", "0.5600"), previous_dollars: "0.5500" },
    yes_bid: side("0.5500", "0.5500", "0.5500", "0.5500"),
    yes_ask: side("0.5600", "0.5600", "0.5600", "0.5600"),
  });

  it("draws the midpoint of the bid and ask, which trades bouncing between them do not move", () => {
    const parsed = parseKalshiCandles({ ticker: "KXNFLGAME", candlesticks: [bouncing(NOW + 60), bouncing(NOW + 120)] });
    expect(parsed.slices).toEqual([
      { end: NOW + 60, open: 0.555, high: 0.555, low: 0.555, close: 0.555, volume: 1200 },
      { end: NOW + 120, open: 0.555, high: 0.555, low: 0.555, close: 0.555, volume: 1200 },
    ]);
    // Kalshi leaves out periods nothing changed in, so the price before is the first open.
    expect(parsed).toMatchObject({ seed: 0.555, through: NOW + 120 });
  });

  it("follows the book when it moves, without anyone trading", () => {
    const moved = {
      end_period_ts: NOW + 60,
      volume_fp: "0.00",
      price: { previous_dollars: "0.5500" },
      yes_bid: side("0.5500", "0.5700", "0.5500", "0.5700"),
      yes_ask: side("0.5600", "0.5800", "0.5600", "0.5800"),
    };
    expect(parseKalshiCandles({ candlesticks: [moved] }).slices).toEqual([
      { end: NOW + 60, open: 0.555, high: 0.575, low: 0.555, close: 0.575, volume: 0 },
    ]);
  });

  it("falls back to trades with a side of the book empty", () => {
    // Nobody is offering: Kalshi sends an ask of $1.
    const oneSided = {
      end_period_ts: NOW + 60,
      volume_fp: "40.00",
      price: side("0.9800", "0.9900", "0.9800", "0.9900"),
      yes_bid: side("0.9800", "0.9900", "0.9800", "0.9900"),
      yes_ask: side("1.0000", "1.0000", "1.0000", "1.0000"),
    };
    expect(parseKalshiCandles({ candlesticks: [oneSided] }).slices).toEqual([
      { end: NOW + 60, open: 0.98, high: 0.99, low: 0.98, close: 0.99, volume: 40 },
    ]);
    // No book and no trades: nothing to draw, but the answer still reaches this far.
    const silent = { end_period_ts: NOW + 120, price: { previous_dollars: "0.9900" }, yes_bid: {}, yes_ask: {} };
    expect(parseKalshiCandles({ candlesticks: [silent, { end_period_ts: "soon" }] })).toEqual({
      slices: [],
      seed: null,
      through: NOW + 120,
    });
  });

  it("is empty for anything else", () => {
    const nothing = { slices: [], seed: null, through: null };
    expect(parseKalshiCandles(null)).toEqual(nothing);
    expect(parseKalshiCandles({ candlesticks: "none" })).toEqual(nothing);
  });
});

describe("building bars", () => {
  const plan: CandlePlan = { period: 300, start: NOW, end: NOW + 1200 };

  it("rolls minutes up into one bar per period", () => {
    const candles = buildCandles(
      source([
        slice(NOW + 60, 0.5, 0.52, 0.5, 0.51, 10),
        slice(NOW + 180, 0.51, 0.55, 0.49, 0.54, 5),
        // Ends on the edge, so it closes the first bar.
        slice(NOW + 300, 0.54, 0.54, 0.53, 0.53, 1),
        slice(NOW + 360, 0.53, 0.6, 0.53, 0.6, 2),
      ]),
      { ...plan, end: NOW + 400 },
      true,
    );
    expect(candles).toEqual([
      { t: NOW, o: 0.5, h: 0.55, l: 0.49, c: 0.53, v: 16 },
      { t: NOW + 300, o: 0.53, h: 0.6, l: 0.53, c: 0.6, v: 2 },
    ]);
  });

  it("fills quiet periods with a flat bar at the last close, up to now", () => {
    const candles = buildCandles(source([slice(NOW + 360, 0.4, 0.42, 0.4, 0.42, 3)]), plan, true);
    // Nothing before the first trade. After it, flat bars to the plan's end.
    expect(candles.map((candle) => candle.t)).toEqual([NOW + 300, NOW + 600, NOW + 900, NOW + 1200]);
    expect(candles[1]).toEqual({ t: NOW + 600, o: 0.42, h: 0.42, l: 0.42, c: 0.42, v: 0 });
  });

  it("starts from the price before the range, where it is known", () => {
    const seeded = buildCandles(source([slice(NOW + 660, 0.3, 0.3, 0.3, 0.3)], 0.26), plan, true);
    expect(seeded.map((candle) => candle.c)).toEqual([0.26, 0.26, 0.3, 0.3, 0.3]);
    // A market with a price but no trades in range is a flat line, not an empty chart.
    expect(buildCandles(source([], 0.26), plan, true)).toHaveLength(5);
    expect(buildCandles(source([]), plan, true)).toEqual([]);
  });

  it("stops at the last trade once the market has closed", () => {
    const candles = buildCandles(source([slice(NOW + 360, 0.9, 0.99, 0.9, 0.99)], 0.26), plan, false);
    expect(candles.map((candle) => candle.t)).toEqual([NOW, NOW + 300]);
    expect(buildCandles(source([], 0.26), plan, false)).toEqual([]);
  });

  it("can start its days where the venue's do", () => {
    // Kalshi's days end at midnight Eastern, 05:00 UTC in winter.
    const midnight = NOW - (NOW % DAY) + 5 * HOUR;
    const days = source([
      slice(midnight, 0.4, 0.45, 0.38, 0.44),
      slice(midnight + DAY, 0.44, 0.5, 0.43, 0.49),
    ]);
    const candles = buildCandles(days, { period: DAY, start: midnight - DAY, end: midnight + DAY }, false, 5 * HOUR);
    // One bar per day, each starting at that midnight, not two squeezed into a UTC day.
    expect(candles.map((candle) => candle.t)).toEqual([midnight - DAY, midnight]);
    expect(candles.map((candle) => candle.c)).toEqual([0.44, 0.49]);
  });
});

describe("the period still running", () => {
  it("is rolled up from finer slices, from where the whole ones end", () => {
    const whole = source([slice(NOW - HOUR, 0.5, 0.5, 0.5, 0.5), slice(NOW, 0.5, 0.52, 0.49, 0.51)], 0.48);
    const running = source(
      [
        // Already inside the last whole hour.
        slice(NOW - 60, 0.51, 0.51, 0.51, 0.51, 99),
        slice(NOW, 0.51, 0.51, 0.51, 0.51, 99),
        slice(NOW + 60, 0.51, 0.6, 0.51, 0.58, 4),
        slice(NOW + 120, 0.58, 0.65, 0.57, 0.57, 6),
      ],
      0.11,
    );
    const joined = joinSlices(whole, running);
    expect(joined.slices.map((item) => item.end)).toEqual([NOW - HOUR, NOW, NOW + 60, NOW + 120]);
    expect(joined.seed).toBe(0.48);

    const candles = buildCandles(joined, { period: HOUR, start: NOW - 2 * HOUR, end: NOW + 150 }, true);
    expect(candles.at(-1)).toEqual({ t: NOW, o: 0.51, h: 0.65, l: 0.51, c: 0.57, v: 10 });
  });

  it("is all there is for a market younger than one whole period", () => {
    const running = source([slice(NOW + 60, 0.3, 0.3, 0.3, 0.3)], 0.25);
    expect(joinSlices(source([]), running)).toEqual(running);
  });
});

describe("price samples", () => {
  it("turns each sample into the move from the one before", () => {
    const { slices, seed, through } = slicesFromSamples([
      { t: NOW, p: 0.16 },
      { t: NOW + 60, p: 0.18 },
      { t: NOW + 120, p: 0.15 },
    ]);
    expect(seed).toBeNull();
    expect(through).toBe(NOW + 120);
    expect(slices[0]).toEqual({ end: NOW, open: 0.16, high: 0.16, low: 0.16, close: 0.16, volume: null });
    expect(slices[2]).toEqual({ end: NOW + 120, open: 0.18, high: 0.18, low: 0.15, close: 0.15, volume: null });
  });

  it("makes bars with a high and low, and no volume", () => {
    const samples = [0.16, 0.18, 0.15, 0.17, 0.2, 0.19, 0.19].map((p, index) => ({ t: NOW + index * 60, p }));
    const candles = buildCandles(slicesFromSamples(samples), { period: 300, start: NOW, end: NOW + 420 }, true);
    // The sample on the range's start only says where the first bar opens.
    expect(candles).toEqual([
      { t: NOW, o: 0.16, h: 0.2, l: 0.15, c: 0.19, v: null },
      { t: NOW + 300, o: 0.19, h: 0.19, l: 0.19, c: 0.19, v: null },
    ]);
  });
});
