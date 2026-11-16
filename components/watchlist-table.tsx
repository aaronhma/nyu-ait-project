"use client";

import { Ellipsis, PencilLine, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { EventImage } from "@/components/market-image";
import { MarketSearch } from "@/components/market-search";
import { Menu, MenuItem } from "@/components/menu";
import { useOdds, useOddsFormat } from "@/components/odds";
import { LiveStamp, PriceTrack, Ticking } from "@/components/quote";
import { VenueBadge } from "@/components/venue-badge";
import { DeleteWatchlist, RenameWatchlist } from "@/components/watchlist-forms";
import { formatClose, formatMove } from "@/lib/markets/format";
import { chanceOf } from "@/lib/markets/model";
import { poll } from "@/lib/markets/poll";
import { tradeHref } from "@/lib/markets/query";
import type { Contract, ListedEvent } from "@/lib/markets/types";
import { MAX_NOTE } from "@/lib/watchlists/slug";
import type { Quote, WatchlistRow } from "@/lib/watchlists/store";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const th = "px-3 py-2.5 text-xs font-medium tracking-wide text-muted uppercase";
const smallButton = `h-8 shrink-0 rounded-md border border-line bg-paper px-2.5 text-xs font-medium text-ink hover:border-muted disabled:opacity-50 ${ring}`;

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

// One watchlist: the search that adds to it, and its markets at live prices.
export function WatchlistTable({
  list,
  initialRows,
  fetchedAt,
}: {
  list: { id: string; name: string };
  initialRows: WatchlistRow[];
  fetchedAt: string;
}) {
  const router = useRouter();
  const odds = useOdds();
  const [rows, setRows] = useState(initialRows);
  const [at, setAt] = useState(fetchedAt);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The toolbar gives way to the form for renaming or deleting the watchlist.
  const [mode, setMode] = useState<"browse" | "rename" | "delete">("browse");
  const [adding, setAdding] = useState<Set<string>>(new Set());
  const [addError, setAddError] = useState<string | null>(null);
  const api = `/api/watchlists/${list.id}`;

  useEffect(() => {
    setRows(initialRows);
    setAt(fetchedAt);
  }, [initialRows, fetchedAt]);

  // A rename lands back here under the new name, which is the form's job done.
  useEffect(() => setMode("browse"), [list.name]);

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

  const onList = new Set(rows.map((row) => `${row.platform}:${row.contractId}`));

  async function add(event: ListedEvent, contract: Contract) {
    const key = `${event.platform}:${contract.id}`;
    setAdding((current) => new Set(current).add(key));
    setAddError(null);
    const body = await send(`${api}/items`, "POST", {
      platform: event.platform,
      eventId: event.eventId,
      contractId: contract.id,
    });
    setAdding((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    const added = body.row;
    if (!added) {
      setAddError(body.error ?? "Could not add the market. Try again.");
      return;
    }
    setRows((current) => (current.some((row) => row.marketId === added.marketId) ? current : [...current, added]));
    router.refresh(); // the tab's count
  }

  async function remove(row: WatchlistRow) {
    setError(null);
    setRows((current) => current.filter((item) => item.marketId !== row.marketId));
    const body = await send(`${api}/items/${row.marketId}`, "DELETE");
    if (body.error) setError(body.error);
    router.refresh(); // the tab's count, or the row back if removing failed
  }

  function noted(marketId: string, note: string | null) {
    setRows((current) => current.map((row) => (row.marketId === marketId ? { ...row, note } : row)));
  }

  return (
    <div className="mt-5">
      {mode === "rename" ? (
        <RenameWatchlist id={list.id} name={list.name} onCancel={() => setMode("browse")} />
      ) : mode === "delete" ? (
        <DeleteWatchlist id={list.id} name={list.name} count={rows.length} onCancel={() => setMode("browse")} />
      ) : (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor="add-market" className="sr-only">
              Add a market to {list.name}
            </label>
            <MarketSearch
              id="add-market"
              slash
              keepOpen
              placeholder="Add a market: search Kalshi and Polymarket US"
              prompt="Choose an outcome to add"
              price={(contract) => odds(chanceOf(contract))}
              mark={(event, contract) => {
                const key = `${event.platform}:${contract.id}`;
                return onList.has(key) ? "done" : adding.has(key) ? "busy" : null;
              }}
              problem={addError}
              onChoose={(event, contract) => void add(event, contract)}
            />
          </div>
          <Menu
            label={`Options for ${list.name}`}
            trigger={<Ellipsis aria-hidden className="size-4" />}
            triggerClassName={`grid size-10 place-items-center rounded-md border border-line bg-paper text-muted hover:border-muted hover:text-ink aria-expanded:border-muted aria-expanded:text-ink ${ring}`}
          >
            <MenuItem icon={PencilLine} onSelect={() => setMode("rename")}>
              Rename
            </MenuItem>
            <MenuItem icon={Trash2} onSelect={() => setMode("delete")}>
              Delete watchlist
            </MenuItem>
          </Menu>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-muted">
        <p aria-live="polite">
          <span className="num text-ink">{rows.length}</span> {rows.length === 1 ? "market" : "markets"}
        </p>
        <LiveStamp at={at} stale={stale} />
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-md border border-ask/40 px-3 py-2 text-sm text-ask">
          {error}
        </p>
      )}

      {rows.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-line px-6 py-14 text-center">
          <p className="font-medium text-ink">Nothing on this watchlist yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            Search above to add a market from Kalshi or Polymarket US, or bookmark one as you browse.
          </p>
          <Link
            href="/markets"
            className={`pressable mt-5 inline-flex rounded-md border border-line bg-paper px-4 py-2 text-sm font-medium text-ink hover:border-muted ${ring}`}
          >
            Browse markets
          </Link>
        </div>
      ) : (
        <div className="mt-3 overflow-hidden rounded-lg border border-line bg-paper">
          <table className="w-full table-fixed border-collapse text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className={`${th} pl-4`}>Market</th>
                <th className={`${th} hidden w-44 lg:table-cell`}>24h move</th>
                <th className={`${th} w-20 text-right`}>Last</th>
                <th className={`${th} hidden w-18 text-right md:table-cell`}>Bid</th>
                <th className={`${th} hidden w-18 text-right md:table-cell`}>Ask</th>
                <th className={`${th} w-11 sm:w-28`}>
                  <span className="sr-only">Trade or remove</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <Row key={row.marketId} api={api} row={row} onNoted={noted} onRemove={() => void remove(row)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Row({
  api,
  row,
  onNoted,
  onRemove,
}: {
  api: string;
  row: WatchlistRow;
  onNoted: (marketId: string, note: string | null) => void;
  onRemove: () => void;
}) {
  const odds = useOdds();
  const { format } = useOddsFormat();
  const [editing, setEditing] = useState(false);
  // Under a twentieth of a cent either way counts as not having moved.
  const moved = row.change != null && Math.abs(row.change) >= 0.0005;
  const up = (row.change ?? 0) > 0;
  const name = `${row.title}${row.outcome ? `, ${row.outcome}` : ""}`;
  const detail = [row.outcome, row.open ? row.closeTime && `closes ${formatClose(row.closeTime)}` : "Closed"]
    .filter(Boolean)
    .join(" · ");

  return (
    <tr className="group hover:bg-canvas/60">
      <td className="relative py-3 pr-3 pl-4 align-middle">
        <div className="flex items-center gap-3">
          <EventImage event={row} className="size-10 rounded-lg" />
          <div className="min-w-0 flex-1">
            {/* The link covers the whole cell, so a click anywhere on the market opens it. */}
            <Link
              href={`${row.href}?${new URLSearchParams({ outcome: row.contractId })}`}
              prefetch={false}
              title={row.title}
              className={`block truncate font-medium text-ink after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4 ${ring}`}
            >
              {row.title}
            </Link>
            <p className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted">
              <VenueBadge platform={row.platform} short />
              <span className="truncate">{detail}</span>
              {!row.note && !editing && (
                // Out of the way until the row is hovered, on screens that can hover.
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className={`relative z-10 inline-flex shrink-0 items-center gap-1 rounded-sm font-medium text-muted transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:text-ink [@media(hover:hover)]:opacity-0 ${ring}`}
                >
                  <PencilLine aria-hidden className="size-3.5" />
                  Add note
                  <span className="sr-only"> for {name}</span>
                </button>
              )}
            </p>
            {(row.note || editing) && (
              // Above the title's link, and only as wide as its content, so the
              // rest of the cell still opens the market.
              <div className="relative z-10 w-fit max-w-full">
                <Note
                  api={api}
                  row={row}
                  name={name}
                  editing={editing}
                  onEdit={setEditing}
                  onSaved={(note) => onNoted(row.marketId, note)}
                />
              </div>
            )}
          </div>
        </div>
      </td>
      <td className="hidden px-3 py-3 align-middle lg:table-cell">
        <PriceTrack
          now={row.last}
          from={moved && row.last != null && row.change != null ? row.last - row.change : null}
          to={row.last}
          tone={up ? "bid" : "ask"}
        />
      </td>
      <td className="px-3 py-3 text-right align-middle">
        <Ticking value={row.last} className="num font-medium text-ink">
          {odds(row.last)}
        </Ticking>
        {row.change != null && (
          <span className={`num mt-0.5 block text-xs ${moved ? (up ? "text-bid" : "text-ask") : "text-muted"}`}>
            {formatMove(row.change, format)}
          </span>
        )}
      </td>
      <td className="hidden px-3 py-3 text-right align-middle md:table-cell">
        <Ticking value={row.yesBid} className="num text-bid">
          {odds(row.yesBid)}
        </Ticking>
      </td>
      <td className="hidden px-3 py-3 text-right align-middle md:table-cell">
        <Ticking value={row.yesAsk} className="num text-ask">
          {odds(row.yesAsk)}
        </Ticking>
      </td>
      <td className="py-3 pr-3 pl-1 align-middle">
        <div className="flex items-center justify-end gap-1.5">
          <Link
            href={tradeHref(row.href, row.contractId, "yes")}
            prefetch={false}
            tabIndex={-1}
            className="pressable hidden h-7 items-center rounded-md border border-line px-3 text-xs font-medium text-ink group-hover:border-ink group-hover:bg-ink group-hover:text-canvas sm:inline-flex"
          >
            Trade
          </Link>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${name}`}
            title="Remove from watchlist"
            className={`grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-ask/10 hover:text-ask ${ring}`}
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      </td>
    </tr>
  );
}

// Why the market is being watched, edited in place. Enter saves and Escape cancels.
function Note({
  api,
  row,
  name,
  editing,
  onEdit,
  onSaved,
}: {
  api: string;
  row: WatchlistRow;
  name: string;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onSaved: (note: string | null) => void;
}) {
  const [draft, setDraft] = useState(row.note ?? "");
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
    onSaved(body.note ?? null);
    onEdit(false);
  }

  if (!editing) {
    return (
      <p className="mt-1 text-sm text-ink/85">
        <span className="italic">“{row.note}”</span>{" "}
        <button
          type="button"
          onClick={() => {
            setDraft(row.note ?? "");
            setError(null);
            onEdit(true);
          }}
          className={`inline-flex items-center gap-1 rounded-sm text-xs font-medium text-muted hover:text-ink ${ring}`}
        >
          <PencilLine aria-hidden className="size-3.5" />
          Edit
          <span className="sr-only"> note for {name}</span>
        </button>
      </p>
    );
  }

  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="sr-only" htmlFor={`note-${row.marketId}`}>
        Note for {name}
      </label>
      <input
        id={`note-${row.marketId}`}
        value={draft}
        maxLength={MAX_NOTE}
        autoFocus
        autoComplete="off"
        disabled={busy}
        placeholder="Why are you watching this?"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onEdit(false)}
        className={`h-8 w-72 max-w-full min-w-0 rounded-md border border-line bg-paper px-2.5 text-sm text-ink outline-none placeholder:text-muted/80 focus-visible:border-accent ${ring}`}
      />
      <button type="submit" disabled={busy} className={smallButton}>
        {busy ? "Saving" : "Save"}
      </button>
      <button type="button" className={smallButton} onClick={() => onEdit(false)}>
        Cancel
      </button>
      {error && (
        <p role="alert" className="w-full text-xs text-ask">
          {error}
        </p>
      )}
    </form>
  );
}
