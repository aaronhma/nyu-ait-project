"use client";

import { ChartCandlestick, ChartLine as LinesIcon, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CandleChart } from "@/components/candle-chart";
import { PriceChart, type ChartLine } from "@/components/price-chart";
import {
  CANDLE_RANGES,
  HISTORY_RANGES,
  type CandleRange,
  type HistoryRange,
  type Platform,
} from "@/lib/markets/types";

// Candles chart the selected outcome. Lines compare up to four of them.
export type ChartType = "candles" | "lines";

const TYPES: [ChartType, string, LucideIcon][] = [
  ["candles", "Candles", ChartCandlestick],
  ["lines", "Lines", LinesIcon],
];

const RANGE_LABELS: Record<HistoryRange, string> = {
  LIVE: "Live",
  "1H": "1H",
  "6H": "6H",
  "1D": "1D",
  "1W": "1W",
  ALL: "All",
};

const tab =
  "flex items-center gap-1.5 rounded-md py-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
// The two states share no color classes, so neither depends on stylesheet order.
const tabOn = "bg-ink/8 font-semibold text-ink";
const tabOff = "text-muted hover:text-ink";

// The event page's price chart: candles or lines, and under it the tabs that
// choose between them and set how far back it looks. The range is kept here,
// so switching the chart's type keeps it.
export function MarketChart({
  type,
  onTypeChange,
  platform,
  eventId,
  lines,
  current,
  marks,
  results,
  candle,
  closed,
  footer,
}: {
  type: ChartType;
  onTypeChange: (type: ChartType) => void;
  platform: Platform;
  eventId: string;
  // What the lines draw: see PriceChart.
  lines: ChartLine[];
  current: Map<string, number | null>;
  marks: Map<string, number | null>;
  results: Map<string, "yes" | "no">;
  // The outcome the candles draw: see CandleChart.
  candle: { contractId: string; label: string | null; live: number | null; settled: boolean };
  // Trading is over, so the chart opens on the market's whole history.
  closed: boolean;
  // Shown left of the tabs.
  footer?: ReactNode;
}) {
  const [range, setRange] = useState<HistoryRange>(closed ? "ALL" : "1D");
  // Candles have no live view, as their finest bar is a minute. Coming from
  // the lines' live view, they show the last hour.
  const candleRange: CandleRange = range === "LIVE" ? "1H" : range;
  const shown = type === "candles" ? candleRange : range;

  return (
    <div>
      {type === "candles" ? (
        <CandleChart platform={platform} eventId={eventId} range={candleRange} {...candle} />
      ) : (
        <PriceChart
          platform={platform}
          eventId={eventId}
          lines={lines}
          current={current}
          marks={marks}
          results={results}
          range={range}
        />
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="text-sm text-muted">{footer}</div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div role="group" aria-label="Chart type" className="flex gap-1">
            {TYPES.map(([option, name, Icon]) => (
              <button
                key={option}
                type="button"
                aria-pressed={type === option}
                title={name}
                onClick={() => onTypeChange(option)}
                className={`px-2 ${tab} ${type === option ? tabOn : tabOff}`}
              >
                <Icon aria-hidden className="size-4" />
                <span className="sr-only">{name}</span>
              </button>
            ))}
          </div>
          <span aria-hidden className="h-4 w-px bg-line" />
          <div role="group" aria-label="Chart range" className="flex gap-1">
            {(type === "candles" ? CANDLE_RANGES : HISTORY_RANGES).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={shown === option}
                onClick={() => setRange(option)}
                className={`num px-2.5 ${tab} ${shown === option ? tabOn : tabOff}`}
              >
                {option === "LIVE" && (
                  <span
                    aria-hidden
                    className={`size-1.5 rounded-full bg-ask ${shown === "LIVE" ? "motion-safe:animate-pulse" : ""}`}
                  />
                )}
                {RANGE_LABELS[option]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
