"use client";

import { Check, LoaderCircle, Plus, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { anyPictured, EventImage, OutcomeImage } from "@/components/market-image";
import { VenueBadge } from "@/components/venue-badge";
import type { Board, Contract, ListedEvent } from "@/lib/markets/types";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const SHOWN_CONTRACTS = 5;
const SHOWN_EVENTS = 8;

// A search box over both exchanges, for choosing one outcome of one market:
// to put on a watchlist, or to set an alert on. It searches as you type and
// lists each event's open outcomes under the box. ArrowDown and ArrowUp walk
// from the box through the outcomes, and Escape closes the list.
export function MarketSearch({
  id,
  placeholder,
  prompt,
  price,
  onChoose,
  mark,
  problem = null,
  keepOpen = false,
  slash = false,
  autoFocus = false,
}: {
  id: string;
  placeholder: string;
  // What the open list asks for: "Choose an outcome to add".
  prompt: string;
  // The price shown beside each outcome.
  price: (contract: Contract) => string;
  onChoose: (event: ListedEvent, contract: Contract) => void;
  // An outcome already chosen, or being saved. Either can't be chosen again.
  mark?: (event: ListedEvent, contract: Contract) => "done" | "busy" | null;
  // What went wrong with the last choice.
  problem?: string | null;
  // The list stays open after a choice, for choosing several.
  keepOpen?: boolean;
  // "/" jumps to the box from anywhere on the page.
  slash?: boolean;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<ListedEvent[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Set while Escape hands the focus back to the box, which would reopen the list.
  const quietFocus = useRef(false);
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
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/markets?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("search");
        const board = (await response.json()) as Board;
        setResults(board.events.filter((event) => event.open).slice(0, SHOWN_EVENTS));
        setError(board.events.length === 0 && board.errors.length > 0 ? board.errors.join(" ") : null);
      } catch {
        if (!controller.signal.aborted) setError("Search failed. Try again.");
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  // The results float over the page, so a click anywhere else closes them.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!slash) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      // Not while typing: in a field, or in an options picker, where keys find an option.
      if (event.key !== "/" || target.closest("input, textarea, [contenteditable], [role='combobox'], [role='listbox']")) {
        return;
      }
      event.preventDefault();
      inputRef.current?.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [slash]);

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      // First the list closes, then the box lets go of the focus.
      if (!open || query.length < 2) {
        inputRef.current?.blur();
        return;
      }
      if (document.activeElement !== inputRef.current) {
        quietFocus.current = true;
        inputRef.current?.focus();
      }
      setOpen(false);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!open) setOpen(true);
    const outcomes = rootRef.current?.querySelectorAll<HTMLElement>("[data-outcome]") ?? [];
    const stops = [inputRef.current, ...outcomes].filter((stop) => stop != null);
    const index = stops.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    stops[Math.min(Math.max(index + (event.key === "ArrowDown" ? 1 : -1), 0), stops.length - 1)].focus();
  }

  const shown = open && query.length >= 2;
  const message = error ?? problem;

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
      {searching ? (
        <LoaderCircle
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted motion-safe:animate-spin"
        />
      ) : (
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
      )}
      <input
        ref={inputRef}
        id={id}
        type="search"
        value={q}
        autoComplete="off"
        autoFocus={autoFocus}
        onChange={(change) => {
          setQ(change.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          if (quietFocus.current) quietFocus.current = false;
          else setOpen(true);
        }}
        placeholder={placeholder}
        className={`h-10 w-full min-w-0 rounded-md border border-line bg-paper pr-10 pl-9 text-sm text-ink outline-none placeholder:text-muted/80 focus-visible:border-accent [&::-webkit-search-cancel-button]:hidden ${ring}`}
      />
      {q ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setQ("");
            inputRef.current?.focus();
          }}
          className={`absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted hover:text-ink ${ring}`}
        >
          <X aria-hidden className="size-4" />
        </button>
      ) : (
        slash && (
          <kbd className="num pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line px-1.5 text-xs text-muted sm:block">
            /
          </kbd>
        )
      )}

      {shown && (
        <div
          aria-live="polite"
          aria-busy={searching}
          className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-lg border border-line bg-paper shadow-lg"
        >
          {message ? (
            <p role="alert" className="px-4 py-2.5 text-sm text-ask">
              {message}
            </p>
          ) : (
            <p className="px-4 py-2.5 text-xs text-muted">
              {results == null ? "Searching both venues" : results.length > 0 ? prompt : `No open markets match “${query}”.`}
            </p>
          )}
          {results && results.length > 0 && (
            <ul className="max-h-[min(26rem,60dvh)] divide-y divide-line overflow-y-auto overscroll-contain border-t border-line">
              {results.map((event) => {
                const key = `${event.platform}:${event.eventId}`;
                const contracts = event.contracts.filter((contract) => contract.open);
                const listed = expanded.has(key) ? contracts : contracts.slice(0, SHOWN_CONTRACTS);
                const pictured = anyPictured(listed);
                return (
                  <li key={key} className="px-2 py-2.5">
                    <div className="flex items-center gap-2.5 px-2">
                      <EventImage event={event} className="size-7 rounded-md" />
                      <p className="min-w-0 flex-1 truncate text-sm font-medium" title={event.title}>
                        {event.title}
                      </p>
                      <VenueBadge platform={event.platform} short />
                    </div>
                    <ul className="mt-1.5 grid gap-0.5">
                      {listed.map((contract) => {
                        const state = mark?.(event, contract) ?? null;
                        return (
                          <li key={contract.id}>
                            {/* Marked rather than disabled once chosen, so it keeps the
                                focus and the arrow keys carry on from it. */}
                            <button
                              type="button"
                              data-outcome
                              aria-disabled={state != null}
                              onClick={() => {
                                if (state != null) return;
                                onChoose(event, contract);
                                if (!keepOpen) setOpen(false);
                              }}
                              className={`flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm text-ink ${ring} ${
                                state == null ? "hover:bg-canvas" : "cursor-default"
                              }`}
                            >
                              {pictured && (
                                <OutcomeImage picture={contract.image} label={contract.label} className="size-5 rounded" />
                              )}
                              <span className={`min-w-0 flex-1 truncate ${state === "done" ? "text-muted" : ""}`}>
                                {contract.label}
                              </span>
                              <span className="num shrink-0 text-muted">{price(contract)}</span>
                              {mark &&
                                (state === "done" ? (
                                  <>
                                    <Check aria-hidden className="size-4 shrink-0 text-bid" />
                                    <span className="sr-only">Added</span>
                                  </>
                                ) : state === "busy" ? (
                                  <LoaderCircle aria-hidden className="size-4 shrink-0 text-muted motion-safe:animate-spin" />
                                ) : (
                                  <Plus aria-hidden className="size-4 shrink-0 text-muted" />
                                ))}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {contracts.length > listed.length && (
                      <button
                        type="button"
                        className={`mt-1 ml-2 rounded-sm text-xs font-medium text-muted hover:text-ink ${ring}`}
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
