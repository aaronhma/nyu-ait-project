"use client";

import { ChevronDown, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useAlerts, useLevel, type NewAlert as AlertInput } from "@/components/alerts-provider";
import { useOddsFormat } from "@/components/odds";
import { VenueBadge } from "@/components/venue-badge";
import {
  alertName,
  alertPrice,
  CONDITION_TEXT,
  MAX_ALERT_NOTE,
  type AlertBook,
  type AlertCondition,
  type AlertRow,
  type AlertStatus,
} from "@/lib/alerts/model";
import { formatClock, formatClose, formatStamp, limitUnit } from "@/lib/markets/format";
import type { Board, ListedEvent, Platform } from "@/lib/markets/types";
import { round4 } from "@/lib/trading/pricing";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const field = `h-10 w-full min-w-0 rounded-md border border-line bg-paper px-3 text-sm text-ink outline-none placeholder:text-muted focus-visible:border-accent ${ring}`;
const label = "text-xs font-medium tracking-wide text-muted uppercase";
// The variants share no color classes, so neither depends on stylesheet order.
const button = `rounded-md border px-3 py-1 text-sm disabled:opacity-50 ${ring}`;
const plainButton = `${button} border-line text-ink hover:border-accent`;
const redButton = `${button} border-ask text-ask`;

type Remove = (id: string) => Promise<string | null>;
type Create = (alert: AlertInput) => Promise<string | null>;

// The form for a new alert, over the list of the ones already set.
export function AlertsBoard({ initial }: { initial: AlertBook }) {
  const { rows, at, stale, create, remove } = useAlerts(initial);
  return (
    <>
      <NewAlert create={create} />
      <AlertList rows={rows} at={at} stale={stale} remove={remove} />
    </>
  );
}

// The outcome an alert is being set on, with its price when it was picked.
type Picked = { platform: Platform; eventId: string; contractId: string; name: string; now: number | null };

function NewAlert({ create }: { create: Create }) {
  const [market, setMarket] = useState<Picked | null>(null);
  // Once a market has been cleared, the search box takes the focus back.
  const [searchAgain, setSearchAgain] = useState(false);
  const [condition, setCondition] = useState<AlertCondition>("above");
  const [priceText, setPriceText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const level = useLevel();
  const { format } = useOddsFormat();
  // Levels are typed in cents, or in percent when odds show as a percent.
  const percent = limitUnit(format) === "percent";
  const unit = percent ? "%" : "¢";

  async function submit() {
    setDone(null);
    if (!market) return setError("Search for a market and choose an outcome first.");
    const typed = Number(priceText);
    if (priceText.trim() === "" || !Number.isFinite(typed) || typed <= 0 || typed >= 100) {
      return setError(`Enter a price between 0${unit} and 100${unit}, like 65.`);
    }
    const price = round4(typed / 100);
    setBusy(true);
    setError(null);
    const problem = await create({
      platform: market.platform,
      eventId: market.eventId,
      contractId: market.contractId,
      condition,
      price,
      note,
    });
    setBusy(false);
    if (problem) return setError(problem);
    // The market stays, ready for a second level on it.
    setPriceText("");
    setNote("");
    setDone(`Alert set: ${market.name} ${CONDITION_TEXT[condition].will} ${level(price)}.`);
  }

  return (
    <section aria-labelledby="new-alert-title" className="mt-6 rounded-md border border-line bg-paper">
      <h2 id="new-alert-title" className="border-b border-line px-4 py-3 font-semibold">
        New alert
      </h2>
      <form
        noValidate
        className="grid gap-x-3 gap-y-4 p-4 sm:grid-cols-2 lg:grid-cols-[13.5rem_7rem_minmax(0,1fr)_auto] lg:items-end xl:grid-cols-[minmax(0,1fr)_13.5rem_7rem_minmax(0,16rem)_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="grid gap-1.5 sm:col-span-2 lg:col-span-4 xl:col-span-1">
          <label id="alert-market-label" htmlFor={market ? undefined : "alert-market"} className={label}>
            Market
          </label>
          {market ? (
            <div
              role="group"
              aria-labelledby="alert-market-label"
              className="flex h-10 items-center gap-2 rounded-md border border-line bg-paper pr-1 pl-3 text-sm"
            >
              <VenueBadge platform={market.platform} short />
              <span className="min-w-0 flex-1 truncate" title={market.name}>
                {market.name}
              </span>
              <span className="num shrink-0 text-xs text-muted">now {level(market.now)}</span>
              <button
                type="button"
                onClick={() => {
                  setMarket(null);
                  setSearchAgain(true);
                  setDone(null);
                }}
                className={`grid size-8 shrink-0 place-items-center rounded-md text-muted hover:text-ink ${ring}`}
              >
                <X aria-hidden className="size-4" />
                <span className="sr-only">Choose another market</span>
              </button>
            </div>
          ) : (
            <MarketPicker
              autoFocus={searchAgain}
              onPick={(picked) => {
                setMarket(picked);
                setError(null);
                // The outcome just clicked is gone from the page, so carry on to the level.
                priceRef.current?.focus();
              }}
            />
          )}
        </div>

        <div className="grid gap-1.5">
          <label htmlFor="alert-condition" className={label}>
            Condition
          </label>
          <div className="relative">
            <select
              id="alert-condition"
              value={condition}
              onChange={(change) => setCondition(change.target.value as AlertCondition)}
              className={`${field} cursor-pointer appearance-none pr-8 hover:border-muted`}
            >
              <option value="above">YES price {CONDITION_TEXT.above.will}</option>
              <option value="below">YES price {CONDITION_TEXT.below.will}</option>
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted" />
          </div>
        </div>

        <div className="grid gap-1.5">
          <label htmlFor="alert-price" className={label}>
            Price <span className="sr-only">in {percent ? "percent" : "cents"}</span>
          </label>
          <div className="relative">
            <input
              id="alert-price"
              ref={priceRef}
              inputMode="decimal"
              autoComplete="off"
              value={priceText}
              onChange={(change) => setPriceText(change.target.value.replace(/[^\d.]/g, ""))}
              placeholder="65"
              className={`num ${field} pr-8`}
            />
            <span aria-hidden className="num pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted">
              {unit}
            </span>
          </div>
        </div>

        <div className="grid gap-1.5">
          <label htmlFor="alert-note" className={label}>
            Note (optional)
          </label>
          <input
            id="alert-note"
            value={note}
            maxLength={MAX_ALERT_NOTE}
            autoComplete="off"
            onChange={(change) => setNote(change.target.value)}
            placeholder="take profit?"
            className={field}
          />
        </div>

        <button
          type="submit"
          disabled={busy}
          className="h-10 rounded-md bg-accent px-4 text-sm font-medium whitespace-nowrap text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
        >
          {busy ? "Creating" : "Create alert"}
        </button>

        {error && (
          <p role="alert" className="col-span-full -mt-1 text-sm text-ask">
            {error}
          </p>
        )}
        {done && !error && (
          <p role="status" className="col-span-full -mt-1 text-sm text-bid">
            {done}
          </p>
        )}
      </form>
    </section>
  );
}

const SHOWN_CONTRACTS = 5;

// Searches both exchanges as you type and lists each event's open outcomes,
// with the price an alert on it would watch. Picking one fills the field.
function MarketPicker({ autoFocus, onPick }: { autoFocus: boolean; onPick: (market: Picked) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<ListedEvent[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const level = useLevel();
  const query = q.trim();

  useEffect(() => {
    if (query.length < 2) {
      setResults(null);
      setSearching(false);
      setError(null);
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

  // The results float over the form, so a click anywhere else closes them.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // ArrowDown and ArrowUp walk from the search box through the outcomes.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && open) {
      setOpen(false);
      inputRef.current?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const outcomes = rootRef.current?.querySelectorAll<HTMLElement>("[data-outcome]") ?? [];
    const stops = [inputRef.current, ...outcomes].filter((stop) => stop != null);
    const index = stops.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    stops[Math.min(Math.max(index + (event.key === "ArrowDown" ? 1 : -1), 0), stops.length - 1)].focus();
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        // Tabbing out closes the results. A click is handled above, since
        // Safari does not move focus to a clicked button.
        const next = event.relatedTarget as Node | null;
        if (next && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <Search aria-hidden className="pointer-events-none absolute top-5 left-3 size-4 -translate-y-1/2 text-muted" />
      <input
        ref={inputRef}
        id="alert-market"
        type="search"
        value={q}
        autoComplete="off"
        autoFocus={autoFocus}
        onChange={(change) => {
          setQ(change.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search Kalshi and Polymarket US..."
        className={`${field} pl-9 [&::-webkit-search-cancel-button]:hidden`}
      />

      {open && query.length >= 2 && (
        <div
          aria-live="polite"
          aria-busy={searching}
          className="absolute inset-x-0 top-full z-20 mt-1 rounded-md border border-line bg-paper shadow-lg"
        >
          {error ? (
            <p role="alert" className="px-3 py-2 text-sm text-ask">
              {error}
            </p>
          ) : (
            <p className="px-3 py-2 text-xs text-muted">
              {searching ? "Searching" : results?.length ? "Choose an outcome to watch" : "No open markets match."}
            </p>
          )}
          {results && results.length > 0 && (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto overscroll-contain border-t border-line">
              {results.map((event) => {
                const key = `${event.platform}:${event.eventId}`;
                const contracts = event.contracts.filter((contract) => contract.open);
                const shown = expanded.has(key) ? contracts : contracts.slice(0, SHOWN_CONTRACTS);
                return (
                  <li key={key} className="px-3 py-2.5">
                    <p className="flex items-start gap-2 text-sm font-medium">
                      <VenueBadge platform={event.platform} short />
                      <span className="min-w-0">{event.title}</span>
                    </p>
                    <ul className="mt-1.5 grid gap-0.5">
                      {shown.map((contract) => {
                        const now = alertPrice(contract);
                        const repeats = contract.label.toLowerCase() === event.title.toLowerCase();
                        return (
                          <li key={contract.id}>
                            <button
                              type="button"
                              data-outcome
                              onClick={() =>
                                onPick({
                                  platform: event.platform,
                                  eventId: event.eventId,
                                  contractId: contract.id,
                                  name: alertName({ title: event.title, outcome: repeats ? null : contract.label }),
                                  now,
                                })
                              }
                              className={`flex w-full items-center justify-between gap-3 rounded-sm px-2 py-1.5 text-left text-sm text-ink hover:bg-canvas ${ring}`}
                            >
                              <span className="min-w-0 truncate">{contract.label}</span>
                              <span className="num shrink-0 text-muted">{level(now)}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {contracts.length > shown.length && (
                      <button
                        type="button"
                        className={`mt-1 ml-2 rounded-sm text-sm text-ink underline-offset-4 hover:underline ${ring}`}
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

const STATUS_LABELS: [AlertStatus, string][] = [
  ["active", "active"],
  ["triggered", "triggered"],
  ["canceled", "expired"],
];

function AlertList({ rows, at, stale, remove }: { rows: AlertRow[]; at: string; stale: boolean; remove: Remove }) {
  const level = useLevel();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // "2 active · 1 triggered". Active always shows; the others once there are some.
  const counts = STATUS_LABELS.map(([status, name]) => [rows.filter((row) => row.status === status).length, name] as const)
    .filter(([count, name]) => count > 0 || name === "active")
    .map(([count, name]) => `${count} ${name}`)
    .join(" · ");

  async function clear(row: AlertRow) {
    setBusy(row.id);
    setError(null);
    const problem = await remove(row.id);
    setBusy(null);
    if (problem) setError(problem);
  }

  return (
    <section aria-labelledby="alerts-title" className="mt-6 rounded-md border border-line bg-paper">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 id="alerts-title" className="font-semibold">
            Your alerts
          </h2>
          <p className="text-xs text-muted">
            Prices as of {formatClock(at)}
            {stale ? ". The last refresh failed." : ", updating live."}
          </p>
        </div>
        {rows.length > 0 && <p className="text-sm text-muted">{counts}</p>}
      </header>

      {error && (
        <p role="alert" className="px-4 pt-3 text-sm text-ask">
          {error}
        </p>
      )}

      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">
          No alerts yet. Search for a market above and set the price you want to hear about.
        </p>
      ) : (
        <div className="overflow-x-auto px-4">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-medium">Venue</th>
                <th className="py-2 pr-3 font-medium">Market</th>
                <th className="py-2 pr-3 font-medium">Condition</th>
                <th className="py-2 pr-3 text-right font-medium">Target</th>
                <th className="py-2 pr-3 text-right font-medium">Now</th>
                <th className="py-2 pr-3 pl-4 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Created</th>
                <th className="py-2">
                  <span className="sr-only">Cancel or clear</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const waiting = row.status === "active";
                return (
                  <tr key={row.id} className="border-b border-line last:border-b-0">
                    <td className="py-3 pr-3 align-top">
                      <VenueBadge platform={row.platform} short />
                    </td>
                    <td className="relative py-3 pr-3 align-top">
                      {/* The link covers the whole cell, so a click anywhere on the market opens it. */}
                      <Link
                        href={row.href}
                        prefetch={false}
                        className={`font-medium text-ink after:absolute after:inset-0 hover:underline ${ring}`}
                      >
                        {row.title}
                      </Link>
                      {row.outcome && <p className="mt-0.5 text-muted">{row.outcome}</p>}
                      {row.note && <p className="mt-0.5 text-ink/85 italic">“{row.note}”</p>}
                    </td>
                    <td className="py-3 pr-3 align-top whitespace-nowrap">{CONDITION_TEXT[row.condition].will}</td>
                    <td className="num py-3 pr-3 text-right align-top">{level(row.price)}</td>
                    <td className="num py-3 pr-3 text-right align-top">{level(row.now)}</td>
                    <td className="py-3 pr-3 pl-4 align-top whitespace-nowrap">
                      <Status row={row} />
                    </td>
                    <td className="num py-3 pr-3 align-top whitespace-nowrap text-muted">{formatClose(row.createdAt)}</td>
                    <td className="py-3 text-right align-top">
                      <button
                        type="button"
                        disabled={busy === row.id}
                        onClick={() => void clear(row)}
                        className={waiting ? redButton : plainButton}
                      >
                        {waiting ? (busy === row.id ? "Canceling" : "Cancel") : busy === row.id ? "Clearing" : "Clear"}
                        <span className="sr-only"> alert on {alertName(row)}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Status({ row }: { row: AlertRow }) {
  const level = useLevel();
  if (row.status === "triggered") {
    return (
      <>
        <span className="font-semibold text-ink">Triggered</span>
        <span className="block text-xs text-muted">
          {row.triggeredAt && <time dateTime={row.triggeredAt}>{formatStamp(row.triggeredAt)}</time>}
          {row.triggeredPrice != null && ` at ${level(row.triggeredPrice)}`}
        </span>
      </>
    );
  }
  if (row.status === "canceled") {
    return (
      <>
        <span className="text-muted">Expired</span>
        <span className="block text-xs text-muted">The market resolved first</span>
      </>
    );
  }
  return (
    <>
      <span className="inline-flex items-center gap-1.5 text-bid">
        <span aria-hidden className="size-1.5 rounded-full bg-bid" />
        Active
      </span>
      {!row.open && <span className="block text-xs text-muted">Market closed, awaiting its result</span>}
    </>
  );
}
