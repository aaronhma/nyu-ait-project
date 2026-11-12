"use client";

import {
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  TickMarkType,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { useOddsFormat } from "@/components/odds";
import { cssVar, formatTick, padRange, withAlpha } from "@/components/price-chart";
import { periodLabel } from "@/lib/markets/candles";
import { formatMove, formatOdds, formatVolume, limitUnit } from "@/lib/markets/format";
import type { Candle, CandleBody, CandleRange, Platform } from "@/lib/markets/types";

const DAY = 86_400;
// The fewest and most bars a zoom can leave on screen, past the ones loaded.
const MIN_BARS = 8;
const SPARE_BARS = 12;

// The volume pane's height against the price pane's.
const VOLUME_SHARE = 0.25;

type Colors = { up: string; down: string; flat: string };
type View = { chart: IChartApi; candles: ISeriesApi<"Candlestick">; volume: ISeriesApi<"Histogram"> | null };

// One outcome's YES price as a TradingView candlestick chart: a bar per
// period with its open, high, low and close, a line at the last price, and
// the contracts traded in a pane underneath, where the venue reports them. Drag to pan, pinch (or scroll with Ctrl or ⌘)
// to zoom, drag the time axis to stretch it, and double-click it to reset.
//
// Bars arrive with no gaps (see lib/markets/candles.ts), so although the
// library spaces bars evenly by count, the axis reads as time.
export function CandleChart({
  platform,
  eventId,
  contractId,
  label,
  live,
  settled,
  range,
}: {
  platform: Platform;
  eventId: string;
  contractId: string;
  // The outcome's name, where the event has several.
  label: string | null;
  // The latest price of the kind the bars are built from, which moves the last
  // bar between refreshes. Null leaves the bars as loaded.
  live: number | null;
  // The outcome has resolved: its bars are final.
  settled: boolean;
  range: CandleRange;
}) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<View | null>(null);
  // The bars on screen. The live price edits the last one in place.
  const bars = useRef<Candle[]>([]);
  const period = useRef(60);
  // What the view was last fitted to. A refresh of the same bars leaves a
  // panned or zoomed view where the reader put it.
  const fitted = useRef("");
  const key = `${contractId}:${range}`;
  const [loaded, setLoaded] = useState<{ key: string; body: CandleBody } | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<Candle | null>(null);
  const [latest, setLatest] = useState<Candle | null>(null);
  const { format } = useOddsFormat();
  // Prices on the scale read in cents or percent, never decimal odds, which fall as the price rises.
  const unit = limitUnit(format);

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
      // A few gridlines, far apart, and none down the chart.
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.08 }, tickMarkDensity: 5 },
      grid: { vertLines: { visible: false } },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 3,
        minBarSpacing: 1,
        maxBarSpacing: 28,
        fixLeftEdge: true,
        lockVisibleTimeRangeOnResize: true,
        tickMarkFormatter: (time: Time, type: TickMarkType) => formatTick(time as number, type),
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { style: LineStyle.Dotted, width: 1 },
        horzLine: { style: LineStyle.Dotted, width: 1 },
      },
      localization: { timeFormatter: (time: Time) => formatBarTime(time as number, period.current) },
      // The wheel is handled below, so a plain scroll still scrolls the page.
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: {
        mouseWheel: false,
        pinch: true,
        axisPressedMouseMove: { time: true, price: false },
        axisDoubleClickReset: true,
      },
    });
    const candles = instance.addSeries(CandlestickSeries, {
      borderVisible: false,
      priceLineStyle: LineStyle.Dotted,
      autoscaleInfoProvider: padRange,
    });
    // The volume pane is added with the first bars that have a volume.
    const current: View = { chart: instance, candles, volume: null };
    view.current = current;

    instance.subscribeCrosshairMove((param) => {
      if (param.time == null || !param.point) return setHover(null);
      setHover(bars.current.find((bar) => bar.t === param.time) ?? null);
    });

    // The library's own wheel handling zooms on any scroll, which would stop
    // the page scrolling under the pointer. Here a pinch (which arrives as a
    // wheel with Ctrl held) or a Ctrl or ⌘ scroll zooms about the pointer, a
    // sideways swipe pans, and anything else is left to the page.
    function onWheel(event: WheelEvent) {
      const scale = instance.timeScale();
      const visible = scale.getVisibleLogicalRange();
      if (!visible) return;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const x = event.clientX - element!.getBoundingClientRect().left;
        const at = scale.coordinateToLogical(x) ?? visible.to;
        // A mouse wheel sends 100 a notch, a pinch a few units at a time.
        const factor = Math.exp(Math.max(-50, Math.min(50, event.deltaY)) * 0.01);
        const most = bars.current.length + SPARE_BARS;
        const width = Math.max(MIN_BARS, Math.min(most, (visible.to - visible.from) * factor));
        const share = (at - visible.from) / (visible.to - visible.from);
        scale.setVisibleLogicalRange({ from: at - width * share, to: at + width * (1 - share) });
      } else if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        event.preventDefault();
        const moved = event.deltaX / scale.options().barSpacing;
        scale.setVisibleLogicalRange({ from: visible.from + moved, to: visible.to + moved });
      }
    }
    element.addEventListener("wheel", onWheel, { passive: false });

    const paint = () => {
      const colors = palette();
      const ink = cssVar("--color-ink");
      instance.applyOptions({
        layout: {
          textColor: cssVar("--color-muted"),
          panes: { enableResize: false, separatorColor: "transparent", separatorHoverColor: "transparent" },
        },
        grid: { horzLines: { color: cssVar("--color-line"), style: LineStyle.SparseDotted } },
        crosshair: {
          vertLine: { color: colors.flat, labelBackgroundColor: ink },
          horzLine: { color: colors.flat, labelBackgroundColor: ink },
        },
      });
      candles.applyOptions({ upColor: colors.up, downColor: colors.down, wickUpColor: colors.up, wickDownColor: colors.down });
      // Each bar carries its own colors, so they are drawn again.
      draw(current, bars.current, colors);
    };
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    return () => {
      observer.disconnect();
      element.removeEventListener("wheel", onWheel);
      instance.remove();
      view.current = null;
    };
  }, []);

  // The price scale follows the reader's odds format. Prices move in tenths
  // of a cent at the finest.
  useEffect(() => {
    view.current?.candles.applyOptions({
      priceFormat: { type: "custom", minMove: 0.001, formatter: (price: number) => formatOdds(price, unit) },
    });
  }, [unit]);

  // Fetch the bars when the outcome or the range changes, then keep them
  // fresh: the short ranges every 15 seconds, the long ones every minute.
  useEffect(() => {
    let stopped = false;
    let have = false;
    let retry: number | undefined;
    const url = `/api/markets/${platform}/${encodeURIComponent(eventId)}/candles?range=${range}&contract=${encodeURIComponent(contractId)}`;
    async function load() {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error("candles");
        const body = (await response.json()) as CandleBody;
        if (stopped) return;
        have = true;
        setLoaded({ key, body });
        setFailed(false);
      } catch {
        if (stopped) return;
        setFailed(true);
        // A first load that fails is tried once more, not left for the next refresh.
        if (!have && retry === undefined) retry = window.setTimeout(() => void load(), 3_000);
      }
    }
    setLoaded(null);
    setFailed(false);
    setHover(null);
    void load();
    // A resolved outcome's bars no longer change.
    const timer = settled
      ? undefined
      : window.setInterval(
          () => {
            if (!document.hidden) void load();
          },
          range === "1H" || range === "6H" ? 15_000 : 60_000,
        );
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.clearTimeout(retry);
    };
  }, [platform, eventId, contractId, range, key, settled]);

  // Draw what was loaded, and fit it to the width the first time.
  useEffect(() => {
    const current = view.current;
    if (!current) return;
    bars.current = loaded ? loaded.body.candles.map((bar) => ({ ...bar })) : [];
    if (loaded) period.current = loaded.body.period;
    draw(current, bars.current, palette());
    setLatest(bars.current.at(-1) ?? null);
    if (loaded && fitted.current !== loaded.key) {
      current.chart.timeScale().fitContent();
      fitted.current = loaded.key;
    }
  }, [loaded]);

  // Between refreshes a new price moves the last bar, or opens the next one
  // once its period is over. It only runs when the price changes, so freshly
  // loaded bars are never bent toward an older price.
  useEffect(() => {
    const current = view.current;
    if (!current || live == null || settled || bars.current.length === 0) return;
    const colors = palette();
    const now = Math.floor(Date.now() / 1000);
    for (let t = bars.current.at(-1)!.t + period.current; t <= now; t += period.current) {
      const { c, v } = bars.current.at(-1)!;
      const next = { t, o: c, h: c, l: c, c, v: v == null ? null : 0 };
      bars.current.push(next);
      update(current, next, colors);
    }
    const bar = bars.current.at(-1)!;
    if (bar.c !== live) {
      bar.c = live;
      bar.h = Math.max(bar.h, live);
      bar.l = Math.min(bar.l, live);
      update(current, bar, colors);
    }
    setLatest({ ...bar });
  }, [live, settled]);

  // The bar under the crosshair, else the latest.
  const shown = hover ?? latest;
  const empty = loaded != null && loaded.body.candles.length === 0;
  const tone = !shown || shown.c === shown.o ? "text-ink" : shown.c > shown.o ? "text-bid" : "text-ask";

  return (
    <div>
      <div className="flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="flex min-w-0 items-center gap-1.5">
          {label && <span className="max-w-48 truncate text-ink">{label}</span>}
          <span className="text-muted">
            YES{loaded && ` · ${periodLabel(loaded.body.period)}`}
          </span>
        </span>
        {shown && (
          <>
            {(
              [
                ["O", shown.o],
                ["H", shown.h],
                ["L", shown.l],
                ["C", shown.c],
              ] as const
            ).map(([name, price]) => (
              <span key={name} className="flex items-baseline gap-1 whitespace-nowrap">
                <span className="text-muted">{name}</span>
                <span className={`num ${tone}`}>{formatOdds(price, unit)}</span>
              </span>
            ))}
            <span className={`num ${tone}`}>{formatMove(shown.c - shown.o, format)}</span>
            {shown.v != null && (
              <span className="flex items-baseline gap-1 whitespace-nowrap">
                <span className="text-muted">Vol</span>
                <span className="num text-ink">{formatVolume(shown.v)}</span>
              </span>
            )}
          </>
        )}
        {/* Always there, for the latest bar too, so pointing at the chart never rewraps the row. */}
        <span className="num ml-auto text-muted">{shown && loaded ? formatBarTime(shown.t, loaded.body.period) : ""}</span>
      </div>

      <div className="relative mt-3 h-72 sm:h-96">
        <div ref={box} className="absolute inset-0" />
        {(loaded == null || empty) && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted">
            {empty ? "No trades in this range yet." : failed ? "Price history did not load." : "Loading prices…"}
          </div>
        )}
      </div>
    </div>
  );
}

function palette(): Colors {
  return { up: cssVar("--color-bid"), down: cssVar("--color-ask"), flat: cssVar("--color-muted") };
}

function draw(view: View, bars: Candle[], colors: Colors) {
  view.candles.setData(bars.map((bar) => candleOf(bar, colors)));

  // Volume sits in a pane of its own under the prices, a fifth of the chart
  // tall. Polymarket US reports none, so there the pane is left out.
  const traded = bars.some((bar) => bar.v != null);
  if (traded && !view.volume) {
    view.volume = view.chart.addSeries(
      HistogramSeries,
      { priceFormat: { type: "custom", formatter: formatVolume }, priceLineVisible: false, lastValueVisible: false },
      1,
    );
    view.volume.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0 } });
    view.chart.panes()[1]?.setStretchFactor(VOLUME_SHARE);
  } else if (!traded && view.volume) {
    // Removing its only series removes the pane.
    view.chart.removeSeries(view.volume);
    view.volume = null;
  }
  view.volume?.setData(bars.flatMap((bar) => volumeOf(bar, colors)));
}

function update(view: View, bar: Candle, colors: Colors) {
  view.candles.update(candleOf(bar, colors));
  for (const item of volumeOf(bar, colors)) view.volume?.update(item);
}

// A period nothing traded in is a dash at the last price. It is drawn muted,
// not in the green of a bar that closed where it opened.
function candleOf(bar: Candle, colors: Colors) {
  const still = bar.h === bar.l;
  return {
    time: bar.t as UTCTimestamp,
    open: bar.o,
    high: bar.h,
    low: bar.l,
    close: bar.c,
    ...(still ? { color: colors.flat, wickColor: colors.flat } : {}),
  };
}

// The contracts traded in the bar, tinted the way the bar closed.
function volumeOf(bar: Candle, colors: Colors) {
  if (bar.v == null) return [];
  return [{ time: bar.t as UTCTimestamp, value: bar.v, color: withAlpha(bar.c >= bar.o ? colors.up : colors.down, 0.35) }];
}

// When a bar began, in the reader's own time zone: a date for daily and
// weekly bars, a date and time for shorter ones.
function formatBarTime(seconds: number, period: number) {
  const date = new Date(seconds * 1000);
  if (period >= DAY) return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
