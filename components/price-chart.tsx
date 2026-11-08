"use client";

import {
  AreaSeries,
  ColorType,
  createChart,
  CrosshairMode,
  LineSeries,
  LineStyle,
  LineType,
  TickMarkType,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { Check, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatChance } from "@/lib/markets/format";
import {
  HISTORY_RANGES,
  LIVE_SECONDS,
  type ContractHistory,
  type HistoryRange,
  type Platform,
  type PricePoint,
} from "@/lib/markets/types";

export type ChartLine = { id: string; label: string; slot: number };

// The CSS variable behind each line's color, by its fixed slot.
export const SERIES_VARS = ["--color-series-1", "--color-series-2", "--color-series-3", "--color-series-4"];

const RANGE_LABELS: Record<HistoryRange, string> = {
  LIVE: "Live",
  "1H": "1H",
  "6H": "6H",
  "1D": "1D",
  "1W": "1W",
  ALL: "All",
};
// Room past the last point for the end labels, as a share of the plotted span.
const END_ROOM = 0.18;
// End labels closer than this (px) are pushed apart.
const LABEL_GAP = 40;
// The most points a line is drawn with.
const MAX_BARS = 600;

type Hover = { time: number; values: Map<string, number> } | null;
// `y` is the label's place, pushed apart from the others; `lineY` is where the line really ends.
type End = { id: string; x: number; y: number; lineY: number };
type Grid = { times: number[]; step: number };
type Item = ISeriesApi<"Line"> | ISeriesApi<"Area">;

// YES price over time for up to four outcomes. Each line ends in a label with
// its name and live chance; the legend above shows values at the crosshair. A
// resolved outcome's line ends at what it paid, marked with a check or a cross.
//
// The chart library spaces points evenly by count, not by time. So every line
// is resampled onto one even time grid, from its first price to now: the
// x-axis then reads as time, and a young market still fills the full width.
export function PriceChart({
  platform,
  eventId,
  lines,
  current,
  footer,
  results = NO_RESULTS,
  closed = false,
}: {
  platform: Platform;
  eventId: string;
  lines: ChartLine[];
  // Live chances, so the lines end where the rest of the page says. A resolved
  // outcome's is what it paid.
  current: Map<string, number | null>;
  // Which side each resolved outcome paid.
  results?: Map<string, "yes" | "no">;
  // Trading is over, so the chart opens on the market's whole history.
  closed?: boolean;
  // Shown left of the range tabs, under the chart.
  footer?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef(new Map<string, Item>());
  const seriesKey = useRef("");
  const grid = useRef<Grid | null>(null);
  const lastValue = useRef(new Map<string, number>());
  const currentRef = useRef(current);
  currentRef.current = current;
  // Every charted line has resolved: the chart ends where trading did.
  const settled = lines.length > 0 && lines.every((line) => results.has(line.id));
  const settledRef = useRef(settled);
  settledRef.current = settled;
  const [range, setRange] = useState<HistoryRange>(closed ? "ALL" : "1D");
  const [history, setHistory] = useState<ContractHistory[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<Hover>(null);
  const [ends, setEnds] = useState<End[]>([]);
  const ids = lines.map((line) => line.id).join(",");

  // Shows the whole grid edge to edge, with room on the right for the labels.
  function fit() {
    const instance = chart.current;
    const count = grid.current?.times.length ?? 0;
    if (!instance || count === 0) return;
    const last = count - 1;
    instance.timeScale().setVisibleLogicalRange({ from: 0, to: last + Math.max(1, last * END_ROOM) });
  }

  // Where each line ends on screen, spread out so labels never overlap.
  function placeEnds() {
    const instance = chart.current;
    const count = grid.current?.times.length ?? 0;
    if (!instance || count === 0) return setEnds([]);
    const x = instance.timeScale().logicalToCoordinate((count - 1) as never);
    const placed: End[] = [];
    for (const [id, value] of lastValue.current) {
      const y = series.current.get(id)?.priceToCoordinate(value);
      if (x != null && y != null) placed.push({ id, x, y, lineY: y });
    }
    placed.sort((left, right) => left.y - right.y);
    for (let index = 1; index < placed.length; index += 1) {
      if (placed[index].y - placed[index - 1].y < LABEL_GAP) placed[index].y = placed[index - 1].y + LABEL_GAP;
    }
    setEnds(placed);
  }
  const layout = useRef({ fit, placeEnds });
  layout.current = { fit, placeEnds };

  // Build the chart once. Colors come from the theme's CSS variables and
  // follow the light/dark switch.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const instance = createChart(element, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        fontFamily: getComputedStyle(element).fontFamily,
        fontSize: 11,
        attributionLogo: false,
      },
      grid: { vertLines: { visible: false } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: Time, type: TickMarkType) => formatTick(time as number, type),
      },
      crosshair: {
        mode: CrosshairMode.Magnet,
        horzLine: { visible: false, labelVisible: false },
        vertLine: { labelVisible: false, style: LineStyle.Dotted, width: 1 },
      },
      localization: { priceFormatter: (price: number) => formatChance(price) },
      handleScroll: false,
      handleScale: false,
    });
    chart.current = instance;

    instance.subscribeCrosshairMove((param) => {
      if (param.time == null || !param.point) return setHover(null);
      const values = new Map<string, number>();
      for (const [id, item] of series.current) {
        const point = param.seriesData.get(item);
        if (point && "value" in point) values.set(id, point.value);
      }
      setHover({ time: param.time as number, values });
    });
    // A resize keeps the old point spacing, so refit to fill the new width.
    instance.timeScale().subscribeSizeChange(() => {
      layout.current.fit();
      layout.current.placeEnds();
    });
    instance.timeScale().subscribeVisibleLogicalRangeChange(() => layout.current.placeEnds());

    const paint = () => instance.applyOptions(themeOptions());
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    return () => {
      observer.disconnect();
      instance.remove();
      chart.current = null;
      series.current.clear();
      seriesKey.current = "";
    };
  }, []);

  // Fetch history when the range or the charted outcomes change. Live
  // refetches every two seconds, other ranges every half minute.
  useEffect(() => {
    if (!ids) return;
    let stopped = false;
    const url = `/api/markets/${platform}/${encodeURIComponent(eventId)}/history?range=${range}&contracts=${encodeURIComponent(ids)}`;
    async function load() {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error("history");
        const body = (await response.json()) as { series: ContractHistory[] };
        if (stopped) return;
        setHistory(body.series);
        setFailed(false);
      } catch {
        if (!stopped) setFailed(true);
      }
    }
    setHistory(null);
    void load();
    const timer = window.setInterval(
      () => {
        if (!document.hidden) void load();
      },
      range === "LIVE" ? 2_000 : 30_000,
    );
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [platform, eventId, range, ids]);

  // One series per line, rebuilt only when the set of lines changes, so
  // refreshes redraw in place instead of flickering.
  useEffect(() => {
    const instance = chart.current;
    if (!instance) return;
    const solo = lines.length === 1;
    const key = `${solo}:${ids}`;
    if (seriesKey.current !== key) {
      for (const item of series.current.values()) instance.removeSeries(item);
      series.current.clear();
      for (const line of lines) {
        const common = {
          lineWidth: 2 as const,
          lineType: LineType.WithSteps,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerRadius: 4,
          crosshairMarkerBorderWidth: 2,
          autoscaleInfoProvider: padRange,
        };
        series.current.set(
          line.id,
          solo ? instance.addSeries(AreaSeries, common) : instance.addSeries(LineSeries, common),
        );
      }
      seriesKey.current = key;
    }

    // Lines take their colors from the theme, and follow it.
    const color = () => {
      for (const line of lines) {
        const value = cssVar(SERIES_VARS[line.slot]);
        const ring = cssVar("--color-canvas");
        series.current
          .get(line.id)
          ?.applyOptions(
            solo
              ? { lineColor: value, topColor: withAlpha(value, 0.2), bottomColor: withAlpha(value, 0), crosshairMarkerBorderColor: ring }
              : { color: value, crosshairMarkerBorderColor: ring },
          );
      }
    };
    color();
    const observer = new MutationObserver(color);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [lines, ids]);

  // Live mode reads in seconds.
  useEffect(() => {
    chart.current?.applyOptions({ timeScale: { secondsVisible: range === "LIVE" } });
  }, [range]);

  // Resample and draw.
  useEffect(() => {
    if (!chart.current || !history) return;
    const now = Math.floor(Date.now() / 1000);
    const sources = lines.map((line) => ({
      id: line.id,
      points: dedupe(history.find((item) => item.contractId === line.id)?.points ?? []),
    }));
    // A resolved chart ends at its last trade rather than running flat to now.
    const lastTrade = Math.max(...sources.flatMap((source) => source.points.slice(-1).map((point) => point.t)));
    const end = settledRef.current && Number.isFinite(lastTrade) ? lastTrade : now;
    const tracks = sources.map(({ id, points }) => {
      // History stops at the last trade. Carry the line to the end at the live
      // price, or at what a resolved outcome paid.
      const live = currentRef.current.get(id);
      const tail = points.at(-1);
      if (tail && end > tail.t) points.push({ t: end, p: live ?? tail.p });
      else if (tail && live != null && results.has(id)) points[points.length - 1] = { t: tail.t, p: live };
      if (!tail && range === "LIVE" && live != null) points.push({ t: now - LIVE_SECONDS, p: live }, { t: now, p: live });
      return { id, points };
    });

    const firsts = tracks.flatMap((track) => (track.points[0] ? [track.points[0].t] : []));
    lastValue.current.clear();
    if (firsts.length === 0) {
      grid.current = null;
      for (const item of series.current.values()) item.setData([]);
      return setEnds([]);
    }

    const start = range === "LIVE" ? now - LIVE_SECONDS : Math.min(...firsts);
    const next = makeGrid(Math.min(start, end), end);
    grid.current = next;
    for (const track of tracks) {
      const values = sample(track.points, next.times, range === "LIVE");
      series.current
        .get(track.id)
        ?.setData(
          next.times.map((time, index) =>
            values[index] == null ? { time: time as UTCTimestamp } : { time: time as UTCTimestamp, value: values[index]! },
          ),
        );
      const last = values.at(-1);
      if (last != null) lastValue.current.set(track.id, last);
    }
    layout.current.fit();
    layout.current.placeEnds();
  }, [history, lines, range, results]);

  // Between refetches, live prices keep the right edge at now. Live mode
  // refetches every two seconds, so it skips this.
  useEffect(() => {
    const now = Math.floor(Date.now() / 1000);
    const liveGrid = grid.current;
    // Nothing moves once every line has resolved.
    if (range === "LIVE" || !liveGrid || series.current.size === 0 || settledRef.current) return;
    const lastTime = liveGrid.times.at(-1)!;
    const added: number[] = [];
    for (let time = lastTime + liveGrid.step; time <= now && added.length < 50; time += liveGrid.step) {
      added.push(time);
    }
    for (const [id, item] of series.current) {
      const value = current.get(id) ?? lastValue.current.get(id);
      if (value == null) continue;
      for (const time of added.length > 0 ? added : [lastTime]) item.update({ time: time as UTCTimestamp, value });
      lastValue.current.set(id, value);
    }
    liveGrid.times.push(...added);
    layout.current.fit();
    layout.current.placeEnds();
  }, [current, range]);

  const empty = history != null && history.every((item) => item.points.length === 0) && range !== "LIVE";
  const labelOf = new Map(lines.map((line) => [line.id, line]));

  return (
    <div>
      <div className="flex min-h-5 flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        {lines.map((line) => {
          const value = hover?.values.get(line.id) ?? current.get(line.id) ?? null;
          return (
            <span key={line.id} className="flex min-w-0 items-center gap-1.5">
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{ background: `var(${SERIES_VARS[line.slot]})` }}
              />
              <span className="max-w-40 truncate text-muted">{line.label}</span>
              <span className="num text-ink">{formatChance(value)}</span>
            </span>
          );
        })}
        <span className="num ml-auto text-muted">{hover ? formatHoverTime(hover.time, range) : ""}</span>
      </div>

      <div className="relative mt-3 h-72 sm:h-96">
        {/* The library stacks its canvases at z-index 1 and 2. Isolated, they
            stay under the end labels and result marks drawn over them. */}
        <div ref={box} className="absolute inset-0 isolate" />
        {!empty &&
          ends.map((end) => {
            const line = labelOf.get(end.id);
            const result = results.get(end.id);
            if (!line || !result) return null;
            // A solid dot in the line's color with a white mark, as Kalshi and
            // Polymarket mark a result. White reads on every series color in
            // both themes.
            const Mark = result === "yes" ? Check : X;
            return (
              <span
                key={`${end.id}-mark`}
                aria-hidden
                className="pointer-events-none absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full ring-2 ring-canvas"
                style={{ left: end.x, top: end.lineY, background: `var(${SERIES_VARS[line.slot]})` }}
              >
                <Mark className="size-3 text-white" strokeWidth={3.5} />
              </span>
            );
          })}
        {!empty &&
          ends.map((end) => {
            const line = labelOf.get(end.id);
            if (!line) return null;
            return (
              <div
                key={end.id}
                aria-hidden
                className="pointer-events-none absolute -translate-y-1/2 leading-none"
                // Clear of the result mark, where there is one.
                style={{ left: end.x + (results.has(end.id) ? 16 : 10), top: end.y }}
              >
                <p className="max-w-28 truncate text-[0.6875rem] text-muted">{line.label}</p>
                <p className="num mt-0.5 text-xl font-medium text-ink">
                  {formatChance(current.get(end.id) ?? lastValue.current.get(end.id) ?? null)}
                </p>
              </div>
            );
          })}
        {(history == null || empty || failed) && (
          <div className="absolute inset-0 grid place-items-center text-sm text-muted">
            {failed ? "Price history did not load." : history == null ? "Loading prices…" : "No trades in this range yet."}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted">{footer}</div>
        <div role="group" aria-label="Chart range" className="flex gap-1">
          {HISTORY_RANGES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={range === option}
              onClick={() => setRange(option)}
              className={`num flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                range === option ? "bg-ink/8 font-semibold text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {option === "LIVE" && (
                <span
                  aria-hidden
                  className={`size-1.5 rounded-full bg-ask ${range === "LIVE" ? "motion-safe:animate-pulse" : ""}`}
                />
              )}
              {RANGE_LABELS[option]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

const NO_RESULTS = new Map<string, "yes" | "no">();

// Evenly spaced times ending exactly at `end`, at most MAX_BARS of them.
function makeGrid(start: number, end: number): Grid {
  const step = Math.max(1, Math.ceil((end - start) / MAX_BARS));
  const count = Math.max(1, Math.floor((end - start) / step));
  const times: number[] = [];
  for (let index = count; index >= 0; index -= 1) times.push(end - index * step);
  return { times, step };
}

// Each grid time takes the latest price at or before it. Before a line's
// first price there is nothing to draw, except in live mode, where the first
// price (the last fill before the window) stands in.
function sample(points: PricePoint[], times: number[], seed: boolean): (number | null)[] {
  let cursor = 0;
  let value: number | null = seed && points[0] ? points[0].p : null;
  return times.map((time) => {
    while (cursor < points.length && points[cursor].t <= time) {
      value = points[cursor].p;
      cursor += 1;
    }
    return value;
  });
}

type Autoscale = { priceRange: { minValue: number; maxValue: number } | null } | null;

// Fit the lines with some headroom, never past 0% or 100%. A line with no
// prices in view has no range, and is left out of the fit.
function padRange(original: () => Autoscale): Autoscale {
  const result = original();
  if (!result?.priceRange) return result;
  const { minValue, maxValue } = result.priceRange;
  const pad = Math.max(0.04, (maxValue - minValue) * 0.15);
  return { ...result, priceRange: { minValue: Math.max(0, minValue - pad), maxValue: Math.min(1, maxValue + pad) } };
}

function themeOptions() {
  return {
    layout: { textColor: cssVar("--color-muted") },
    grid: { horzLines: { color: withAlpha(cssVar("--color-line"), 0.7), style: LineStyle.Dotted } },
    crosshair: { vertLine: { color: cssVar("--color-muted") } },
  };
}

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888888";
}

// "#2a78d6" at 20% opacity.
function withAlpha(hex: string, alpha: number) {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const value = Number.parseInt(match[1], 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

// Strictly increasing times. A repeat keeps the later price.
function dedupe(points: PricePoint[]) {
  const out: PricePoint[] = [];
  for (const point of points) {
    if (out.length > 0 && point.t <= out[out.length - 1].t) out[out.length - 1] = { t: out[out.length - 1].t, p: point.p };
    else out.push(point);
  }
  return out;
}

// Axis labels in the reader's own time zone.
function formatTick(seconds: number, type: TickMarkType) {
  const date = new Date(seconds * 1000);
  if (type === TickMarkType.Year) return String(date.getFullYear());
  if (type === TickMarkType.Month || type === TickMarkType.DayOfMonth) {
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  if (type === TickMarkType.TimeWithSeconds) {
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  }
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function formatHoverTime(seconds: number, range: HistoryRange) {
  const date = new Date(seconds * 1000);
  if (range === "LIVE") return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  return range === "ALL"
    ? date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
