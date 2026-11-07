"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatCents, formatChance, formatClock, formatClose, formatVolume } from "@/lib/markets/format";
import { poll } from "@/lib/markets/poll";
import { boardHref } from "@/lib/markets/query";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  VENUE_LABELS,
  VENUES,
  type Board,
  type BoardQuery,
} from "@/lib/markets/types";

const chip =
  "rounded-full border border-line px-3 py-1 text-sm text-ink hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const chipOn = "border-ink bg-ink text-canvas hover:border-ink";

export function MarketsBoard({ initial, query }: { initial: Board; query: BoardQuery }) {
  const [board, setBoard] = useState(initial);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    setBoard(initial);
    setStale(false);
  }, [initial]);

  // The API takes the same filters as this page.
  useEffect(() => poll<Board>(`/api${boardHref(query)}`, 15_000, setBoard, setStale), [query]);

  return (
    <div>
      <form action="/markets" className="mt-6 flex flex-wrap items-center gap-3" key={boardHref(query)}>
        <label className="sr-only" htmlFor="market-search">
          Search markets
        </label>
        <input
          id="market-search"
          name="q"
          defaultValue={query.q}
          placeholder='Search, for example "fed" or "lakers"'
          className="min-w-0 flex-1 rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:max-w-md"
        />
        {query.venue !== "all" && <input type="hidden" name="venue" value={query.venue} />}
        {query.category !== "all" && <input type="hidden" name="category" value={query.category} />}
        <button
          type="submit"
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Search
        </button>
      </form>

      <div className="mt-4 flex flex-wrap gap-2">
        {VENUES.map((venue) => (
          <Link
            key={venue}
            href={boardHref(query, { venue })}
            className={`${chip} ${query.venue === venue ? chipOn : ""}`}
            aria-current={query.venue === venue ? "true" : undefined}
          >
            {VENUE_LABELS[venue]}
          </Link>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {CATEGORIES.map((category) => (
          <Link
            key={category}
            href={boardHref(query, { category })}
            className={`${chip} ${query.category === category ? chipOn : ""}`}
            aria-current={query.category === category ? "true" : undefined}
          >
            {CATEGORY_LABELS[category]}
          </Link>
        ))}
      </div>

      <p className="mt-4 text-sm text-muted">
        {board.events.length === 0
          ? "No open events"
          : `${board.events.length} open events`}
        . Prices as of {formatClock(board.fetchedAt)}.
        {stale ? " The last refresh failed." : ""}
      </p>
      {board.errors.map((error) => (
        <p key={error} role="alert" className="mt-2 text-sm text-ask">
          {error}
        </p>
      ))}

      {board.events.length > 0 ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-medium">Venue</th>
                <th className="py-2 pr-3 font-medium">Market</th>
                <th className="py-2 pr-3 text-right font-medium">Yes bid</th>
                <th className="py-2 pr-3 text-right font-medium">Yes ask</th>
                <th className="py-2 pr-3 font-medium">Chance</th>
                <th className="py-2 pr-3 text-right font-medium">Volume</th>
                <th className="py-2 text-right font-medium">Closes</th>
              </tr>
            </thead>
            <tbody>
              {board.events.map((event) => (
                <tr key={`${event.platform}:${event.eventId}`} className="border-b border-line">
                  <td className="py-3 pr-3 align-top text-muted">{VENUE_LABELS[event.platform]}</td>
                  <td className="relative py-3 pr-3 align-top">
                    <Link
                      href={event.href}
                      prefetch={false}
                      className="font-medium text-ink after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {event.title}
                    </Link>
                    {event.subtitle && <p className="mt-0.5 text-muted">{event.subtitle}</p>}
                  </td>
                  <td className="num py-3 pr-3 text-right align-top text-bid">
                    {formatCents(event.yesBid)}
                  </td>
                  <td className="num py-3 pr-3 text-right align-top text-ask">
                    {formatCents(event.yesAsk)}
                  </td>
                  <td className="py-3 pr-3 align-top">
                    <span className="flex items-center gap-2">
                      <span className="num w-12">{formatChance(event.chance)}</span>
                      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-line">
                        <span
                          className="block h-full bg-accent"
                          style={{ width: `${Math.max(0, Math.min(100, Math.round((event.chance ?? 0) * 100)))}%` }}
                        />
                      </span>
                    </span>
                  </td>
                  <td className="num py-3 pr-3 text-right align-top">{formatVolume(event.volume)}</td>
                  <td className="num py-3 text-right align-top text-muted">
                    {formatClose(event.closeTime)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-8 max-w-md text-muted">
          {query.q
            ? "Nothing open matches that search."
            : "No open events are available for this filter."}
        </p>
      )}
    </div>
  );
}
