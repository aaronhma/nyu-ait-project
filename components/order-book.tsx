"use client";

import { useEffect, useState } from "react";
import { useOdds } from "@/components/odds";
import { formatCount, formatMoney } from "@/lib/markets/format";
import { poll } from "@/lib/markets/poll";
import type { BookLevel, Depth, Platform } from "@/lib/markets/types";
import { follow } from "@/lib/realtime/client";
import type { Side } from "@/lib/trading/pricing";

const LEVELS = 6;

// A click on a level hands the ticket a side and a limit price: an ask buys
// YES at that price, and a bid buys NO at 1 minus the bid.
export type BookPick = { side: Side; limit: number };

export function OrderBook({
  platform,
  eventId,
  contractId,
  label,
  last,
  onPick,
}: {
  platform: Platform;
  eventId: string;
  contractId: string;
  label: string;
  last: number | null;
  onPick: (pick: BookPick) => void;
}) {
  const odds = useOdds();
  const [depth, setDepth] = useState<Depth | null>(null);
  const [stale, setStale] = useState(false);
  const [tab, setTab] = useState<"book" | "trades">("book");
  const url = `/api/markets/${platform}/${encodeURIComponent(eventId)}/depth?contract=${encodeURIComponent(contractId)}`;

  // The book and tape arrive over the socket as they change. Without one, they
  // are asked for at once and then every four seconds, as they always were.
  useEffect(() => {
    setDepth(null);
    setStale(false);
    // An answer that was asked for can land after a newer one that was sent.
    const take = (next: Depth) => setDepth((current) => (current && current.fetchedAt > next.fetchedAt ? current : next));
    return follow({ kind: "depth", platform, eventId, contractId }, { update: take, stale: setStale }, () => {
      let stopped = false;
      fetch(url, { cache: "no-store" })
        .then((response) => (response.ok ? (response.json() as Promise<Depth>) : Promise.reject(new Error("depth"))))
        .then((body) => !stopped && take(body))
        .catch(() => !stopped && setStale(true));
      const stop = poll<Depth>(url, 4_000, take, setStale);
      return () => {
        stopped = true;
        stop();
      };
    });
  }, [platform, eventId, contractId, url]);

  const asks = depth?.book.asks.slice(0, LEVELS) ?? [];
  const bids = depth?.book.bids.slice(0, LEVELS) ?? [];
  const largest = Math.max(1, ...asks.map((level) => level.size), ...bids.map((level) => level.size));
  const spread = asks[0] && bids[0] ? asks[0].price - bids[0].price : null;
  const hasTrades = depth?.trades != null;

  return (
    <section aria-labelledby="book-heading">
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-line">
        <div role="tablist" aria-label="Market depth" className="flex gap-6">
          <Tab id="book-heading" selected={tab === "book"} onClick={() => setTab("book")}>
            Order book
          </Tab>
          {hasTrades && (
            <Tab selected={tab === "trades"} onClick={() => setTab("trades")}>
              Recent trades
            </Tab>
          )}
        </div>
        <p className="min-w-0 truncate pb-3 text-xs text-muted">
          Trading {label} <span className="uppercase">Yes</span>
        </p>
      </header>

      {tab === "trades" && depth?.trades ? (
        <Trades trades={depth.trades} />
      ) : depth == null ? (
        <p className="py-12 text-center text-sm text-muted">{stale ? "The order book did not load." : "Loading order book…"}</p>
      ) : asks.length === 0 && bids.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">Nobody is quoting this outcome right now.</p>
      ) : (
        <div className="pt-3">
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 pb-3 text-xs text-muted">
            <span>
              Last <span className="num text-ink">{odds(last)}</span>
            </span>
            <span>
              Spread <span className="num text-ink">{spread == null ? "—" : odds(spread)}</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 sm:gap-x-6">
            <Side
              title="Bids"
              note="Click to buy No"
              tone="bid"
              levels={cumulative(bids)}
              largest={largest}
              format={odds}
              onPick={(level) => onPick({ side: "no", limit: 1 - level.price })}
              pickTitle={(level) => `Buy NO at ${odds(1 - level.price)}`}
            />
            <Side
              title="Asks"
              note="Click to buy Yes"
              tone="ask"
              levels={cumulative(asks)}
              largest={largest}
              format={odds}
              onPick={(level) => onPick({ side: "yes", limit: level.price })}
              pickTitle={(level) => `Buy YES at ${odds(level.price)}`}
            />
          </div>
          {stale && <p className="mt-3 text-xs text-muted">Live updates paused, retrying.</p>}
        </div>
      )}
    </section>
  );
}

type Row = BookLevel & { total: number };

// One side of the book, best price first. Bars grow from the middle.
function Side({
  title,
  note,
  tone,
  levels,
  largest,
  format,
  onPick,
  pickTitle,
}: {
  title: string;
  note: string;
  tone: "bid" | "ask";
  levels: Row[];
  largest: number;
  format: (price: number | null) => string;
  onPick: (level: Row) => void;
  pickTitle: (level: Row) => string;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between pb-1.5 text-xs">
        <span className={`font-medium ${tone === "bid" ? "text-bid" : "text-ask"}`}>{title}</span>
        <span className="hidden text-muted sm:inline">{note}</span>
      </div>
      <div className="grid grid-cols-2 border-b border-line py-1 text-xs text-muted sm:grid-cols-3">
        <span>Price</span>
        <span className="text-right">Contracts</span>
        <span className="hidden text-right sm:block">Total</span>
      </div>
      <ol>
        {levels.map((level) => (
          <li key={level.price}>
            <button
              type="button"
              title={pickTitle(level)}
              onClick={() => onPick(level)}
              className="relative grid w-full grid-cols-2 items-center py-1.5 text-sm hover:bg-canvas focus-visible:outline-2 focus-visible:outline-accent sm:grid-cols-3"
            >
              <span
                aria-hidden
                className={`absolute inset-y-0.5 ${tone === "bid" ? "right-0 bg-bid/12" : "left-0 bg-ask/12"}`}
                style={{ width: `${Math.max(2, (level.size / largest) * 100)}%` }}
              />
              <span className={`num relative pl-1 text-left ${tone === "bid" ? "text-bid" : "text-ask"}`}>
                {format(level.price)}
              </span>
              <span className="num relative text-right text-ink">{formatCount(Math.round(level.size))}</span>
              <span className="num relative hidden pr-1 text-right text-muted sm:block">{formatMoney(level.total)}</span>
            </button>
          </li>
        ))}
        {levels.length === 0 && <li className="py-3 text-sm text-muted">No {title.toLowerCase()}.</li>}
      </ol>
    </div>
  );
}

function Tab({
  id,
  selected,
  onClick,
  children,
}: {
  id?: string;
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      id={id}
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={`-mb-px border-b-2 pb-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        selected ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

// Each level with the dollars resting from the best price out to it.
function cumulative(levels: BookLevel[]) {
  let total = 0;
  return levels.map((level) => {
    total += level.size * level.price;
    return { ...level, total };
  });
}

function Trades({ trades }: { trades: NonNullable<Depth["trades"]> }) {
  const odds = useOdds();
  if (trades.length === 0) return <p className="py-12 text-center text-sm text-muted">No trades yet.</p>;
  return (
    <div className="max-h-96 overflow-y-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-canvas text-xs text-muted">
          <tr>
            <th className="py-2 text-left font-normal">Time</th>
            <th className="py-2 text-left font-normal">Taker</th>
            <th className="py-2 text-right font-normal">Price</th>
            <th className="py-2 text-right font-normal">Contracts</th>
          </tr>
        </thead>
        <tbody>
          {trades.map((trade) => (
            <tr key={trade.id} className="border-t border-line/60">
              <td className="num py-1.5 text-muted">
                {new Date(trade.time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}
              </td>
              <td className={`py-1.5 ${trade.side === "yes" ? "text-bid" : "text-ask"}`}>
                Bought {trade.side === "yes" ? "Yes" : "No"}
              </td>
              <td className="num py-1.5 text-right">{odds(trade.side === "yes" ? trade.price : 1 - trade.price)}</td>
              <td className="num py-1.5 text-right">{formatCount(Math.round(trade.size))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
