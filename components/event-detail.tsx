"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useOdds } from "@/components/odds";
import { OrderTicket } from "@/components/order-ticket";
import { useEventWatch, WatchMenu } from "@/components/watch-menu";
import { formatChance, formatClock, formatClose, formatVolume } from "@/lib/markets/format";
import { poll } from "@/lib/markets/poll";
import { VENUE_LABELS, type ListedEvent } from "@/lib/markets/types";
import type { TradingContext } from "@/lib/trading/portfolio";
import type { EventWatch } from "@/lib/watchlists/store";

export function EventDetail({
  initial,
  fetchedAt,
  signedIn,
  trading,
  watchInitial,
}: {
  initial: ListedEvent;
  fetchedAt: string;
  signedIn: boolean;
  trading: TradingContext | null;
  // Null for visitors, who have no watchlists.
  watchInitial: EventWatch | null;
}) {
  const [event, setEvent] = useState(initial);
  const [at, setAt] = useState(fetchedAt);
  const [stale, setStale] = useState(false);
  const odds = useOdds();
  const showInterest = event.contracts.some((contract) => contract.openInterest != null);
  const watch = useEventWatch(event, watchInitial);

  useEffect(() => {
    setEvent(initial);
    setAt(fetchedAt);
  }, [initial, fetchedAt]);

  useEffect(() => {
    const url = `/api/markets/${event.platform}/${encodeURIComponent(event.eventId)}`;
    return poll<{ event: ListedEvent; fetchedAt: string }>(
      url,
      10_000,
      (body) => {
        setEvent(body.event);
        setAt(body.fetchedAt);
      },
      setStale,
    );
  }, [event.platform, event.eventId]);

  return (
    <article>
      <p className="text-sm text-muted">
        <Link
          href="/markets"
          className="rounded-sm text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Markets
        </Link>
        <span className="px-2">/</span>
        {event.category}
      </p>
      <p className="mt-4 text-sm text-muted">{VENUE_LABELS[event.platform]}</p>
      <h1 className="mt-1 max-w-3xl text-3xl font-semibold tracking-tight">{event.title}</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted">
        {event.subtitle && <span>{event.subtitle}</span>}
        {event.series && <span className="num ml-3">{event.series}</span>}
        <span className={event.subtitle || event.series ? "ml-3" : ""}>
          {event.open ? "Open" : "Closed"}
          {event.closeTime ? `, closes ${formatClose(event.closeTime)}` : ""}
        </span>
      </p>
      <p className="mt-2 text-sm text-muted">
        Prices as of {formatClock(at)}
        {stale ? ". The last refresh failed." : "."}
      </p>

      <dl className="mt-6 grid max-w-xl grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line">
        <Quote label="Yes bid" value={odds(event.yesBid)} tone="text-bid" />
        <Quote label="Yes ask" value={odds(event.yesAsk)} tone="text-ask" />
        <Quote label="Chance" value={formatChance(event.chance)} tone="text-ink" />
      </dl>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-medium">Outcome</th>
                <th className="py-2 pr-3 text-right font-medium">Yes bid</th>
                <th className="py-2 pr-3 text-right font-medium">Yes ask</th>
                <th className="py-2 pr-3 text-right font-medium">Last</th>
                <th className="py-2 pr-3 text-right font-medium">Volume</th>
                {showInterest && <th className="py-2 pr-3 text-right font-medium">Open interest</th>}
                {watchInitial && (
                  <th className="py-2 text-right font-medium">
                    <span className="sr-only">Watchlists</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {event.contracts.map((contract) => (
                <tr key={contract.id} className="border-b border-line">
                  <td className={`py-2.5 pr-3 ${contract.open ? "text-ink" : "text-muted"}`}>
                    {contract.label}
                    {!contract.open && <span className="ml-2 text-muted">Closed</span>}
                  </td>
                  <td className="num py-2.5 pr-3 text-right text-bid">{odds(contract.yesBid)}</td>
                  <td className="num py-2.5 pr-3 text-right text-ask">{odds(contract.yesAsk)}</td>
                  <td className="num py-2.5 pr-3 text-right">{odds(contract.last)}</td>
                  <td className="num py-2.5 pr-3 text-right">{formatVolume(contract.volume)}</td>
                  {showInterest && (
                    <td className="num py-2.5 pr-3 text-right">{formatVolume(contract.openInterest)}</td>
                  )}
                  {watchInitial && (
                    <td className="py-1.5 text-right">
                      <WatchMenu contract={contract} watch={watch} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <OrderTicket event={event} signedIn={signedIn} trading={trading} />
      </div>
    </article>
  );
}

function Quote({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="bg-paper px-3 py-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`num mt-1 text-2xl ${tone}`}>{value}</dd>
    </div>
  );
}
