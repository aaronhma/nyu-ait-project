"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useOdds } from "@/components/odds";
import { VenueBadge } from "@/components/venue-badge";
import { plainButton } from "@/components/watchlist-forms";
import { formatClock, formatClose } from "@/lib/markets/format";
import { poll } from "@/lib/markets/poll";
import type { Board, ListedEvent } from "@/lib/markets/types";
import { MAX_NOTE } from "@/lib/watchlists/slug";
import type { Quote, WatchlistRow } from "@/lib/watchlists/store";

const field =
  "w-full min-w-0 rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none placeholder:text-muted focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const linkClass =
  "rounded-sm text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

type Body = { error?: string; row?: WatchlistRow; note?: string | null };

// Sends a JSON request and returns the parsed body, or an error to show.
async function send(url: string, method: string, payload?: unknown): Promise<Body> {
  const response = await fetch(url, {
    method,
    headers: payload === undefined ? undefined : { "content-type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  }).catch(() => null);
  const body = (await response?.json().catch(() => null)) as Body | null;
  if (!response?.ok || !body) return { error: body?.error ?? "Could not reach the server. Try again." };
  return body;
}

export function WatchlistTable({
  watchlistId,
  initialRows,
  fetchedAt,
}: {
  watchlistId: string;
  initialRows: WatchlistRow[];
  fetchedAt: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  const [at, setAt] = useState(fetchedAt);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const odds = useOdds();
  const api = `/api/watchlists/${watchlistId}`;

  useEffect(() => {
    setRows(initialRows);
    setAt(fetchedAt);
  }, [initialRows, fetchedAt]);

  // Polling only refreshes prices. Rows and notes change through the edits below.
  useEffect(
    () =>
      poll<{ quotes: Quote[]; fetchedAt: string }>(
        api,
        10_000,
        (body) => {
          const fresh = new Map(body.quotes.map((quote) => [quote.marketId, quote]));
          setRows((current) => current.map((row) => ({ ...row, ...fresh.get(row.marketId) })));
          setAt(body.fetchedAt);
        },
        setStale,
      ),
    [api],
  );

  function added(row: WatchlistRow) {
    setRows((current) => [...current, row]);
    router.refresh(); // the sidebar count
  }

  async function remove(row: WatchlistRow) {
    setError(null);
    setRows((current) => current.filter((item) => item.marketId !== row.marketId));
    const body = await send(`${api}/items/${row.marketId}`, "DELETE");
    if (body.error) setError(body.error);
    router.refresh(); // the sidebar count, or the row back if removing failed
  }

  function noted(marketId: string, note: string | null) {
    setRows((current) => current.map((row) => (row.marketId === marketId ? { ...row, note } : row)));
  }

  return (
    <div>
      <p className="mt-1 text-sm text-muted">
        {rows.length === 1 ? "1 market" : `${rows.length} markets`}
        <span className="px-2" aria-hidden>
          ·
        </span>
        Prices as of {formatClock(at)}
        {stale ? ". The last refresh failed." : ", updating live."}
      </p>

      <AddMarket api={api} rows={rows} onAdded={added} />

      {error && (
        <p role="alert" className="mt-3 text-sm text-ask">
          {error}
        </p>
      )}

      {rows.length === 0 ? (
        <p className="mt-6 rounded-md border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          Nothing on this watchlist yet. Search above to add a market from Kalshi or Polymarket US.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-md border border-line bg-paper px-4">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-medium">Venue</th>
                <th className="py-2 pr-3 font-medium">Market</th>
                <th className="py-2 pr-3 text-right font-medium">Bid</th>
                <th className="py-2 pr-3 text-right font-medium">Ask</th>
                <th className="py-2 pr-3 text-right font-medium">Last</th>
                <th className="py-2 pr-3 font-medium">Note</th>
                <th className="py-2">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.marketId} className="border-b border-line last:border-b-0">
                  <td className="py-3 pr-3 align-top">
                    <VenueBadge platform={row.platform} />
                  </td>
                  <td className="relative py-3 pr-3 align-top">
                    {/* The link covers the whole cell, so a click anywhere on the market opens it. */}
                    <Link
                      href={row.href}
                      prefetch={false}
                      className="font-medium text-ink after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {row.title}
                    </Link>
                    <p className="mt-0.5 text-muted">
                      {[row.outcome, row.open ? null : "Closed", row.closeTime && `closes ${formatClose(row.closeTime)}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </td>
                  <td className="num py-3 pr-3 text-right align-top text-bid">{odds(row.yesBid)}</td>
                  <td className="num py-3 pr-3 text-right align-top text-ask">{odds(row.yesAsk)}</td>
                  <td className="num py-3 pr-3 text-right align-top">{odds(row.last)}</td>
                  <td className="py-3 pr-3 align-top">
                    <NoteCell api={api} row={row} onSaved={noted} />
                  </td>
                  <td className="py-3 text-right align-top">
                    <button
                      type="button"
                      onClick={() => void remove(row)}
                      aria-label={`Remove ${row.title}${row.outcome ? `, ${row.outcome}` : ""}`}
                      title="Remove from watchlist"
                      className="inline-grid size-7 place-items-center rounded-md border border-ask text-ask focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <X aria-hidden className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const SHOWN_CONTRACTS = 5;

// Searches both exchanges as you type and lists each event's open contracts to add.
function AddMarket({
  api,
  rows,
  onAdded,
}: {
  api: string;
  rows: WatchlistRow[];
  onAdded: (row: WatchlistRow) => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ListedEvent[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const odds = useOdds();
  const query = q.trim();

  useEffect(() => {
    if (query.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const id = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/markets?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("search");
        const board = (await response.json()) as Board;
        setResults(board.events.filter((event) => event.open).slice(0, 8));
        setError(board.events.length === 0 && board.errors.length > 0 ? board.errors.join(" ") : null);
      } catch {
        if (!controller.signal.aborted) setError("Search failed. Try again.");
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(id);
    };
  }, [query]);

  const onList = new Set(rows.map((row) => `${row.platform}:${row.contractId}`));

  async function add(event: ListedEvent, contractId: string) {
    setAdding(`${event.platform}:${contractId}`);
    setError(null);
    const body = await send(`${api}/items`, "POST", {
      platform: event.platform,
      eventId: event.eventId,
      contractId,
    });
    setAdding(null);
    if (body.row) onAdded(body.row);
    else setError(body.error ?? "Could not add the market. Try again.");
  }

  return (
    <div className="mt-5">
      <label htmlFor="add-market" className="sr-only">
        Add a market
      </label>
      <input
        id="add-market"
        type="search"
        value={q}
        autoComplete="off"
        onChange={(event) => setQ(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && setQ("")}
        placeholder="Search for a market..."
        className={field}
      />
      {error && (
        <p role="alert" className="mt-2 text-sm text-ask">
          {error}
        </p>
      )}

      {query.length >= 2 && (
        <div className="mt-2 rounded-md border border-line bg-paper" aria-live="polite" aria-busy={searching}>
          <div className="flex items-center justify-between border-b border-line px-4 py-2 text-sm text-muted">
            <span>{searching ? "Searching" : results?.length ? "Choose an outcome to add" : "No open markets match."}</span>
            <button type="button" className="rounded-sm text-ink underline-offset-4 hover:underline" onClick={() => setQ("")}>
              Done
            </button>
          </div>
          {results && results.length > 0 && (
            <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto">
              {results.map((event) => {
                const key = `${event.platform}:${event.eventId}`;
                const contracts = event.contracts.filter((contract) => contract.open);
                const shown = expanded.has(key) ? contracts : contracts.slice(0, SHOWN_CONTRACTS);
                return (
                  <li key={key} className="px-4 py-3">
                    <div className="flex items-start gap-3">
                      <VenueBadge platform={event.platform} />
                      <Link href={event.href} prefetch={false} className={`${linkClass} font-medium`}>
                        {event.title}
                      </Link>
                    </div>
                    <ul className="mt-2 grid gap-1">
                      {shown.map((contract) => {
                        const listed = onList.has(`${event.platform}:${contract.id}`);
                        const busy = adding === `${event.platform}:${contract.id}`;
                        return (
                          <li key={contract.id} className="flex items-center justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate text-muted">{contract.label}</span>
                            <span className="flex shrink-0 items-center gap-3">
                              <span className="num text-ask" title="Yes ask">
                                {odds(contract.yesAsk)}
                              </span>
                              <button
                                type="button"
                                disabled={listed || adding != null}
                                onClick={() => void add(event, contract.id)}
                                className={`${plainButton} w-20 py-1`}
                              >
                                {listed ? "Added" : busy ? "Adding" : "+ Add"}
                                <span className="sr-only"> {contract.label}</span>
                              </button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    {contracts.length > shown.length && (
                      <button
                        type="button"
                        className="mt-2 rounded-sm text-sm text-ink underline-offset-4 hover:underline"
                        onClick={() => setExpanded((current) => new Set(current).add(key))}
                      >
                        Show all {contracts.length} outcomes
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// Click the note to edit it. Enter saves and Escape cancels.
function NoteCell({
  api,
  row,
  onSaved,
}: {
  api: string;
  row: WatchlistRow;
  onSaved: (marketId: string, note: string | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const body = await send(`${api}/items/${row.marketId}`, "PATCH", { note: draft });
    setBusy(false);
    if (body.error) {
      setError(body.error);
      return;
    }
    onSaved(row.marketId, body.note ?? null);
    setDraft(null);
  }

  if (draft == null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(row.note ?? "")}
        className={`max-w-56 rounded-sm text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${row.note ? "text-ink" : "text-muted"}`}
      >
        {row.note ?? "Add note"}
        <span className="sr-only"> for {row.title}</span>
      </button>
    );
  }

  return (
    <form
      className="grid w-56 gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="sr-only" htmlFor={`note-${row.marketId}`}>
        Note for {row.title}
      </label>
      <input
        id={`note-${row.marketId}`}
        value={draft}
        maxLength={MAX_NOTE}
        autoFocus
        disabled={busy}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && setDraft(null)}
        aria-describedby={`note-help-${row.marketId}`}
        className={`${field} px-2 py-1`}
      />
      <p id={`note-help-${row.marketId}`} className="text-xs text-muted">
        {busy ? "Saving" : "Enter to save, Esc to cancel"}
      </p>
      {error && (
        <p role="alert" className="text-xs text-ask">
          {error}
        </p>
      )}
    </form>
  );
}
