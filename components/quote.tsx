"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { formatClock } from "@/lib/markets/format";

// The pieces a live price is shown with on the watchlist and alerts pages:
// when it was last checked, a flash as it moves, and where it sits between
// 0 and $1.

// "● Live | 3:02 PM EST", or that the last refresh failed.
export function LiveStamp({ at, stale }: { at: string; stale: boolean }) {
  return (
    <p className="flex shrink-0 items-center gap-2 text-sm text-muted">
      <span aria-hidden className={`size-1.5 rounded-full ${stale ? "bg-ask" : "bg-bid motion-safe:animate-pulse"}`} />
      {stale ? "Refresh failed, retrying" : "Live"}
      <span aria-hidden className="text-line">
        |
      </span>
      <span className="num">{formatClock(at)}</span>
    </p>
  );
}

// A price that flashes green when it rises and red when it falls, then
// settles. `value` is the number behind the text in `children`.
export function Ticking({
  value,
  className = "",
  children,
}: {
  value: number | null;
  className?: string;
  children: ReactNode;
}) {
  const [seen, setSeen] = useState(value);
  const [flash, setFlash] = useState<{ up: boolean; count: number } | null>(null);
  if (value !== seen) {
    setSeen(value);
    if (value != null && seen != null) setFlash({ up: value > seen, count: (flash?.count ?? 0) + 1 });
  }
  return (
    // A new key on each move, so the flash plays again from its start.
    <span
      key={flash?.count ?? 0}
      className={`-mx-1 rounded-sm px-1 ${flash ? (flash.up ? "tick-up" : "tick-down") : ""} ${className}`}
    >
      {children}
    </span>
  );
}

function clamp(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}

// Where a price (0 to 1) sits along a track, as a share of its width.
function along(price: number) {
  return `${clamp(price, 0, 1) * 100}%`;
}

// The tones share no classes, so none depends on stylesheet order.
const TRACK_TONES = {
  bid: { span: "bg-bid", level: "bg-bid" },
  ask: { span: "bg-ask", level: "bg-ask" },
  accent: { span: "bg-accent/35", level: "bg-accent" },
  notice: { span: "bg-notice/45", level: "bg-notice" },
  muted: { span: "bg-muted/30", level: "bg-muted/60" },
} as const;

export type TrackTone = keyof typeof TRACK_TONES;

// A price drawn on the scale every contract trades on, 0 to $1. The dot is the
// price now. A watchlist shades how far it moved today; an alert shades the
// gap still to cross, up to a tick at its level. The numbers sit beside the
// track as text, so screen readers skip it.
export function PriceTrack({
  now,
  from = null,
  to = null,
  level = null,
  tone = "accent",
  className = "",
}: {
  now: number | null;
  // The shaded stretch runs between these two prices, in either order.
  from?: number | null;
  to?: number | null;
  level?: number | null;
  tone?: TrackTone;
  className?: string;
}) {
  const colors = TRACK_TONES[tone];
  const low = from != null && to != null ? clamp(Math.min(from, to), 0, 1) : null;
  const high = from != null && to != null ? clamp(Math.max(from, to), 0, 1) : null;

  return (
    <span aria-hidden className={`relative block h-4 ${className}`}>
      {/* Inset by half a dot, so a price of 0 or $1 still sits on the rail. */}
      <span className="absolute inset-x-1 inset-y-0">
        <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-line" />
        {low != null && high != null && high > low && (
          <span
            className={`absolute top-1/2 h-1 -translate-y-1/2 rounded-full ${colors.span}`}
            style={{ left: along(low), width: `${(high - low) * 100}%` }}
          />
        )}
        {level != null && (
          <span
            className={`absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${colors.level}`}
            style={{ left: along(level) }}
          />
        )}
        {now != null && (
          <span
            className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-paper"
            style={{ left: along(now) }}
          />
        )}
      </span>
    </span>
  );
}

const MIN_CENTS = 1;
const MAX_CENTS = 99;

// The same track, to set a level on: click or drag along it, or use the arrow
// keys. Levels land on whole cents; the field beside it takes finer ones.
// `value` and `now` are prices (0 to 1), and `onChange` is given cents.
export function LevelSlider({
  now,
  value,
  onChange,
  format,
}: {
  now: number | null;
  value: number | null;
  onChange: (cents: number) => void;
  // Writes a price the way the reader sees them: "65¢" or "65%".
  format: (price: number | null) => string;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const cents = value == null ? null : Math.round(value * 1000) / 10;

  function pick(event: PointerEvent<HTMLDivElement>) {
    const rail = railRef.current?.getBoundingClientRect();
    if (!rail || rail.width === 0) return;
    onChange(clamp(Math.round(((event.clientX - rail.left) / rail.width) * 100), MIN_CENTS, MAX_CENTS));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // With no level yet, the keys start from the price now.
    const start = cents ?? Math.round((now ?? 0.5) * 100);
    const big = event.shiftKey ? 10 : 1;
    let next: number;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.floor(start) + big;
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.ceil(start) - big;
    else if (event.key === "PageUp") next = Math.floor(start) + 10;
    else if (event.key === "PageDown") next = Math.ceil(start) - 10;
    else if (event.key === "Home") next = MIN_CENTS;
    else if (event.key === "End") next = MAX_CENTS;
    else return;
    event.preventDefault();
    onChange(clamp(next, MIN_CENTS, MAX_CENTS));
  }

  const low = now != null && value != null ? Math.min(now, value) : null;
  const high = now != null && value != null ? Math.max(now, value) : null;

  return (
    <div className="flex items-center gap-3 select-none">
      <span className="num text-xs text-muted">{format(0)}</span>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Alert level"
        aria-valuemin={MIN_CENTS}
        aria-valuemax={MAX_CENTS}
        aria-valuenow={cents ?? undefined}
        aria-valuetext={value == null ? "No level set" : format(value)}
        className="group relative h-14 min-w-0 flex-1 cursor-pointer touch-pan-y rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse" && event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          dragging.current = true;
          pick(event);
        }}
        onPointerMove={(event) => {
          if (dragging.current) pick(event);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        {/* Inset by half the handle, so every level from 0 to $1 is on the rail. */}
        <div ref={railRef} className="absolute inset-x-2.5 inset-y-0">
          <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-line" />
          {low != null && high != null && high > low && (
            <span
              className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-accent/40"
              style={{ left: along(low), width: `${(clamp(high, 0, 1) - clamp(low, 0, 1)) * 100}%` }}
            />
          )}
          {now != null && (
            <span className="absolute inset-y-0" style={{ left: along(now) }}>
              <span className="absolute top-1/2 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-paper" />
              <span className="absolute top-[calc(50%+0.625rem)] left-1/2 -translate-x-1/2 text-[0.6875rem] leading-4 whitespace-nowrap text-muted">
                now
              </span>
            </span>
          )}
          {value != null && (
            <span className="absolute inset-y-0" style={{ left: along(value) }}>
              <span className="num absolute bottom-[calc(50%+0.75rem)] left-1/2 -translate-x-1/2 text-xs leading-4 font-medium whitespace-nowrap text-accent">
                {format(value)}
              </span>
              <span className="absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper bg-accent shadow-sm transition-transform group-active:scale-110 motion-reduce:transition-none" />
            </span>
          )}
        </div>
      </div>
      <span className="num text-xs text-muted">{format(1)}</span>
    </div>
  );
}
