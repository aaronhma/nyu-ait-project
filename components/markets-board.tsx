"use client";

import { LayoutGrid, List, LoaderCircle, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react";
import { HeldBadge, heldLabel, HeldPicture } from "@/components/held";
import { ScoreLine } from "@/components/live-game";
import { anyPictured, EventImage, OutcomeImage } from "@/components/market-image";
import { useOdds } from "@/components/odds";
import { Select } from "@/components/select";
import { VenueBadge } from "@/components/venue-badge";
import { useEventWatch, WatchMenu } from "@/components/watch-menu";
import { formatChance, formatClock, formatClose, formatVolume } from "@/lib/markets/format";
import { hasScore } from "@/lib/markets/live-model";
import { chanceOf } from "@/lib/markets/model";
import { poll } from "@/lib/markets/poll";
import { boardApiHref, boardHref, boardQueryOf, tradeHref } from "@/lib/markets/query";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  MAX_PAGES,
  MAX_SEARCH,
  SORT_LABELS,
  SORTS,
  VENUE_LABELS,
  VENUES,
  type Board,
  type BoardQuery,
  type ListedEvent,
} from "@/lib/markets/types";
import { follow } from "@/lib/realtime/client";
import { applyBoardChange } from "@/lib/realtime/quotes";
import type { BoardHolding } from "@/lib/trading/portfolio";
import type { Side } from "@/lib/trading/pricing";
import type { BoardWatch, EventWatch } from "@/lib/watchlists/store";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

// Filter changes run in a transition, so the current board stays on screen
// (dimmed) until the next one is ready, instead of the page going blank.
// "replace" puts the new address in place of the current one, so Back does
// not return to it.
type Navigate = (href: string, how?: "push" | "replace") => void;
const NavContext = createContext<Navigate>(() => {});

// How long the typing must pause before the board searches for it.
const SEARCH_PAUSE = 250;

function NavLink({
  href,
  className,
  children,
  ...rest
}: { href: string; className: string; children: ReactNode } & Omit<ComponentProps<typeof Link>, "href">) {
  const navigate = useContext(NavContext);
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    // Let new-tab clicks through.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    navigate(href);
  }
  return (
    <Link href={href} onClick={onClick} scroll={false} prefetch={false} className={className} {...rest}>
      {children}
    </Link>
  );
}

export function MarketsBoard({
  initial,
  query,
  watch,
  holdings,
}: {
  initial: Board;
  query: BoardQuery;
  watch: BoardWatch | null;
  // What the user holds, for the tickets on held events and outcomes.
  holdings: BoardHolding[];
}) {
  const router = useRouter();
  const [board, setBoard] = useState(initial);
  const [stale, setStale] = useState(false);
  const [pending, startTransition] = useTransition();
  // The filters on their way, while their board loads: the controls show a
  // choice the moment it is made, and the next choice builds on it. `query`
  // stays what the board on screen was asked for.
  const [chosen, choose] = useOptimistic(query);

  // A board from the server takes the place of the one on screen in the same
  // render, so one search's results are never drawn under the next one's name.
  const [loaded, setLoaded] = useState(initial);
  if (loaded !== initial) {
    setLoaded(initial);
    setBoard(initial);
    setStale(false);
  }

  // The board's prices and scores arrive over the socket as they move. Without
  // one, the page asks for the board every fifteen seconds, as it always has.
  // A fresh render from the server (`initial`) follows again, so the socket
  // sends the whole board and the changes after it apply to what is on screen.
  const apiHref = boardApiHref(query);
  const { q, venue, category, sort, page } = query;
  useEffect(
    () =>
      follow(
        { kind: "board", query: { q, venue, category, sort, page } },
        {
          update: (change, at) => setBoard((current) => applyBoardChange(current, change, at)),
          beat: (at) => setBoard((current) => ({ ...current, fetchedAt: at })),
          stale: setStale,
        },
        () => poll<Board>(apiHref, 15_000, setBoard, setStale),
      ),
    [apiHref, q, venue, category, sort, page, initial],
  );

  const held = useMemo(() => {
    const byEvent = new Map<string, BoardHolding[]>();
    for (const holding of holdings) {
      const key = `${holding.platform}:${holding.eventId}`;
      byEvent.set(key, [...(byEvent.get(key) ?? []), holding]);
    }
    return byEvent;
  }, [holdings]);

  const navigate: Navigate = (href, how = "push") =>
    startTransition(() => {
      choose(boardQueryOf(href));
      router[how](href, { scroll: false });
    });
  const filtered = query.q !== "" || query.venue !== "all" || query.category !== "all";
  // A search is on its way, and the board on screen is still the last one's.
  const searching = pending && chosen.q !== query.q;

  return (
    <NavContext value={navigate}>
      <Toolbar query={chosen} searching={searching} />

      <nav aria-label="Categories" className="mt-5 border-b border-line">
        <ul className="-mb-px flex gap-6 overflow-x-auto [scrollbar-width:none]">
          {CATEGORIES.map((category) => {
            const active = chosen.category === category;
            return (
              <li key={category} className="shrink-0">
                <NavLink
                  href={boardHref(chosen, { category })}
                  aria-current={active ? "page" : undefined}
                  className={`block border-b-2 pt-1 pb-2.5 text-sm whitespace-nowrap ${focusRing} ${
                    active ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  {CATEGORY_LABELS[category]}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-muted">
        <p aria-live="polite">
          {searching && chosen.q ? (
            <>
              Searching for <span className="text-ink">&ldquo;{chosen.q}&rdquo;</span>&hellip;
            </>
          ) : (
            <>
              <span className="num text-ink">{board.events.length}</span>{" "}
              {board.events.length === 1 ? "market" : "markets"}
              {query.q && (
                <>
                  {" "}
                  matching <span className="text-ink">&ldquo;{query.q}&rdquo;</span>
                </>
              )}
            </>
          )}
        </p>
        <p className="flex items-center gap-2">
          <span
            aria-hidden
            className={`size-1.5 rounded-full ${stale ? "bg-ask" : "bg-bid motion-safe:animate-pulse"}`}
          />
          {stale ? "Refresh failed, retrying" : "Live Data"}
          <span className="text-line">|</span>
          <span className="num">{formatClock(board.fetchedAt)}</span>
        </p>
      </div>

      {board.errors.map((error) => (
        <p key={error} role="alert" className="mt-3 rounded-md border border-ask/40 px-3 py-2 text-sm text-ask">
          {error} Showing the other venue only.
        </p>
      ))}

      <div aria-busy={pending} className={`mt-3 transition-opacity ${pending ? "opacity-50" : ""}`}>
        {board.events.length === 0 ? (
          <Empty
            searched={query.q !== ""}
            clearHref={filtered ? boardHref(query, { q: "", venue: "all", category: "all" }) : null}
          />
        ) : chosen.view === "grid" ? (
          // The layout is the page's own to draw, so it changes at once.
          <Grid events={board.events} watch={watch} held={held} />
        ) : (
          <Table events={board.events} watch={watch} held={held} />
        )}
      </div>

      {board.events.length > 0 && board.hasMore && query.page < MAX_PAGES && (
        <div className="mt-6 flex justify-center">
          <NavLink
            href={boardHref(query, { page: query.page + 1 })}
            className={`pressable rounded-md border border-line bg-paper px-5 py-2 text-sm font-medium text-ink hover:border-muted ${focusRing}`}
          >
            {pending ? "Loading…" : "Load more"}
          </NavLink>
        </div>
      )}
    </NavContext>
  );
}

function Toolbar({ query, searching }: { query: BoardQuery; searching: boolean }) {
  const navigate = useContext(NavContext);
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(query.q);
  const wanted = text.trim();

  // The box follows the address when the search changes there: Back, or
  // "Clear filters". An address that is only catching up with the box leaves
  // the typing alone, whatever has been typed since.
  const [followed, setFollowed] = useState(query.q);
  if (followed !== query.q) {
    setFollowed(query.q);
    if (wanted !== query.q) setText(query.q);
  }

  // Refining a search takes its place in the history, so Back leaves the
  // search instead of stepping through each pause in the typing. Starting one
  // and clearing one are steps of their own.
  function search(q: string) {
    if (q === query.q) return;
    navigate(boardHref(query, { q }), q && query.q ? "replace" : "push");
  }

  // Searches as you type, once the typing pauses. One letter is in half of
  // everything, so it waits for another, or for Enter.
  const paused = useEffectEvent(() => search(wanted));
  useEffect(() => {
    if (wanted === query.q || wanted.length === 1) return;
    const timer = window.setTimeout(paused, SEARCH_PAUSE);
    return () => window.clearTimeout(timer);
  }, [wanted, query.q]);

  // "/" jumps to search, as on most market sites.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      // Not while typing: in a field, or in an options picker, where keys find an option.
      if (event.key !== "/" || target.closest("input, textarea, [contenteditable], [role='combobox'], [role='listbox']")) {
        return;
      }
      event.preventDefault();
      input.current?.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="mt-6 flex flex-wrap items-center gap-2">
      <form
        role="search"
        action="/markets"
        className="relative min-w-0 grow basis-full sm:basis-72"
        onSubmit={(event) => {
          event.preventDefault();
          search(wanted);
        }}
      >
        <label className="sr-only" htmlFor="market-search">
          Search markets
        </label>
        {searching ? (
          <LoaderCircle
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted motion-safe:animate-spin"
          />
        ) : (
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        )}
        <input
          ref={input}
          id="market-search"
          name="q"
          type="search"
          enterKeyHint="search"
          maxLength={MAX_SEARCH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") event.currentTarget.blur();
          }}
          placeholder="Search both venues: fed, nyc weather, lakers"
          autoComplete="off"
          className="h-9 w-full rounded-md border border-line bg-paper pr-16 pl-9 text-sm text-ink outline-none placeholder:text-muted/80 focus-visible:border-accent [&::-webkit-search-cancel-button]:hidden"
        />
        {text ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setText("");
              search("");
              input.current?.focus();
            }}
            className={`absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted hover:text-ink ${focusRing}`}
          >
            <X aria-hidden className="size-4" />
          </button>
        ) : (
          <kbd className="num pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-line px-1.5 text-xs text-muted sm:block">
            /
          </kbd>
        )}
      </form>

      <Segmented label="Venue">
        {VENUES.map((venue) => (
          <SegmentLink key={venue} href={boardHref(query, { venue })} active={query.venue === venue}>
            {venue === "all" ? "All" : VENUE_LABELS[venue]}
          </SegmentLink>
        ))}
      </Segmented>

      {/* Wide enough for the longest sort, so choosing one doesn't shift the controls beside it. */}
      <Select
        label="Sort by"
        value={query.sort}
        // "Best match" is an order for a search's results.
        options={SORTS.filter((sort) => sort !== "relevance" || query.q !== "").map((sort) => ({
          value: sort,
          label: SORT_LABELS[sort],
        }))}
        onChange={(sort) => navigate(boardHref(query, { sort }))}
        className={`h-9 min-w-34 rounded-md border border-line bg-paper pr-2.5 pl-3 text-sm text-ink hover:border-muted ${focusRing}`}
      />

      <Segmented label="Layout">
        <SegmentLink href={boardHref(query, { view: "grid", page: query.page })} active={query.view === "grid"} title="Cards">
          <LayoutGrid aria-hidden className="size-4" />
          <span className="sr-only">Cards</span>
        </SegmentLink>
        <SegmentLink href={boardHref(query, { view: "list", page: query.page })} active={query.view === "list"} title="List">
          <List aria-hidden className="size-4" />
          <span className="sr-only">List</span>
        </SegmentLink>
      </Segmented>
    </div>
  );
}

function Segmented({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex h-9 items-center gap-0.5 rounded-md border border-line bg-paper p-0.5">
      {children}
    </div>
  );
}

function SegmentLink({
  href,
  active,
  title,
  children,
}: {
  href: string;
  active: boolean;
  title?: string;
  children: ReactNode;
}) {
  return (
    <NavLink
      href={href}
      title={title}
      aria-current={active ? "true" : undefined}
      className={`flex h-full items-center rounded px-2.5 text-sm whitespace-nowrap ${focusRing} ${
        active ? "bg-ink font-medium text-canvas" : "text-muted hover:text-ink"
      }`}
    >
      {children}
    </NavLink>
  );
}

// One event's slice of the board-wide watch data. Memoized, since the watch
// hook resets whenever this object changes.
function useRowWatch(watch: BoardWatch | null, event: ListedEvent): EventWatch | null {
  return useMemo(
    () =>
      watch && {
        lists: watch.lists,
        items: watch.items.filter((item) => item.platform === event.platform && item.eventId === event.eventId),
      },
    [watch, event.platform, event.eventId],
  );
}

function RowWatch({ event, watch }: { event: ListedEvent; watch: BoardWatch }) {
  const state = useEventWatch(event, useRowWatch(watch, event));
  return <WatchMenu contract={{ id: event.leadId, label: event.subtitle ?? event.title }} watch={state} />;
}

// The user's holdings by event, keyed "platform:eventId".
type HeldByEvent = Map<string, BoardHolding[]>;
const NONE: BoardHolding[] = [];

function heldIn(held: HeldByEvent, event: ListedEvent) {
  return held.get(`${event.platform}:${event.eventId}`) ?? NONE;
}

// The ticket on an event's picture, for holdings with no trade button of
// their own in view: "You hold 10 YES on Gavin Newsom", or "You hold positions
// in 3 outcomes".
function eventHeldLabel(event: ListedEvent, held: BoardHolding[]) {
  const outcomes = new Set(held.map((holding) => holding.contractId));
  if (outcomes.size > 1) return `You hold positions in ${outcomes.size} outcomes`;
  const label = heldLabel(held);
  const contract = event.contracts.length > 1 ? event.contracts.find((item) => outcomes.has(item.id)) : undefined;
  return label && contract ? `${label} on ${contract.label}` : label;
}

function Table({ events, watch, held }: { events: ListedEvent[]; watch: BoardWatch | null; held: HeldByEvent }) {
  const th = "px-3 py-2.5 text-xs font-medium tracking-wide text-muted uppercase";
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-paper">
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <thead className="border-b border-line">
          <tr>
            {watch && (
              <th className={`${th} w-11`}>
                <span className="sr-only">Watch</span>
              </th>
            )}
            <th className={th}>Market</th>
            <th className={`${th} hidden w-20 text-right md:table-cell`}>Yes bid</th>
            <th className={`${th} hidden w-20 text-right md:table-cell`}>Yes ask</th>
            <th className={`${th} w-20 sm:w-36`}>Chance</th>
            <th className={`${th} hidden w-24 text-right sm:table-cell`}>Volume</th>
            <th className={`${th} hidden w-20 text-right lg:table-cell`}>Closes</th>
            <th className={`${th} hidden w-24 sm:table-cell`}>
              <span className="sr-only">Trade</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {events.map((event) => (
            <Row key={`${event.platform}:${event.eventId}`} event={event} watch={watch} held={heldIn(held, event)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ event, watch, held }: { event: ListedEvent; watch: BoardWatch | null; held: BoardHolding[] }) {
  const odds = useOdds();
  const more = event.contracts.length - 1;
  // On a one-outcome event the event's own picture already stands for it.
  const lead = more > 0 ? event.contracts.find((contract) => contract.id === event.leadId) : undefined;
  const score = event.game?.score ?? null;
  const live = hasScore(score);
  return (
    <tr className="group hover:bg-canvas/60">
      {watch && (
        <td className="py-3 pl-3 align-middle">
          <RowWatch event={event} watch={watch} />
        </td>
      )}
      <td className="relative px-3 py-3 align-middle">
        <div className="flex items-center gap-3">
          <HeldPicture label={eventHeldLabel(event, held)}>
            <EventImage event={event} className="size-10 rounded-lg" />
          </HeldPicture>
          <div className="min-w-0">
            <Link
              href={event.href}
              prefetch={false}
              className={`block truncate font-medium text-ink after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4 ${focusRing}`}
            >
              {event.title}
            </Link>
            <p className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted">
              <VenueBadge platform={event.platform} short />
              {/* A game underway leads with its score. On a phone that fills the line. */}
              {live && <ScoreLine score={score} />}
              {lead?.image && (
                <OutcomeImage
                  picture={lead.image}
                  label={lead.label}
                  className={`size-4 rounded-sm ${live ? "hidden sm:block" : ""}`}
                />
              )}
              <span className={`truncate ${live ? "hidden sm:inline" : ""}`}>
                {event.subtitle}
                {more > 0 && <span className="text-muted/80"> · +{more} more</span>}
              </span>
            </p>
          </div>
        </div>
      </td>
      <td className="num hidden px-3 py-3 text-right align-middle text-bid md:table-cell">{odds(event.yesBid)}</td>
      <td className="num hidden px-3 py-3 text-right align-middle text-ask md:table-cell">{odds(event.yesAsk)}</td>
      <td className="px-3 py-3 align-middle">
        <span className="flex items-center gap-2.5">
          <span className="num w-9 shrink-0 text-ink">{formatChance(event.chance)}</span>
          <Bar value={event.chance} className="hidden w-16 sm:block" />
        </span>
      </td>
      <td className="num hidden px-3 py-3 text-right align-middle sm:table-cell">{formatVolume(event.volume)}</td>
      <td className="num hidden px-3 py-3 text-right align-middle text-muted lg:table-cell">
        {formatClose(event.closeTime)}
      </td>
      <td className="relative hidden py-3 pr-3 pl-1 text-right align-middle sm:table-cell">
        {/* Above the title link's overlay, which covers only its own cell. */}
        <Link
          href={event.href}
          prefetch={false}
          tabIndex={-1}
          className="pressable inline-flex h-7 items-center rounded-md border border-line px-3 text-xs font-medium text-ink group-hover:border-ink group-hover:bg-ink group-hover:text-canvas"
        >
          Trade
        </Link>
      </td>
    </tr>
  );
}

function Bar({ value, className = "" }: { value: number | null; className?: string }) {
  const width = Math.max(0, Math.min(100, Math.round((value ?? 0) * 100)));
  return (
    <span aria-hidden className={`h-1 overflow-hidden rounded-full bg-line ${className}`}>
      <span className="block h-full rounded-full bg-accent" style={{ width: `${width}%` }} />
    </span>
  );
}

function Grid({ events, watch, held }: { events: ListedEvent[]; watch: BoardWatch | null; held: HeldByEvent }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {events.map((event) => (
        <Card key={`${event.platform}:${event.eventId}`} event={event} watch={watch} held={heldIn(held, event)} />
      ))}
    </ul>
  );
}

function Card({ event, watch, held }: { event: ListedEvent; watch: BoardWatch | null; held: BoardHolding[] }) {
  const odds = useOdds();
  const binary = event.contracts.length === 1;
  const shown = event.contracts.filter((contract) => contract.open).slice(0, 3);
  const hidden = event.contracts.length - shown.length;
  const pictured = anyPictured(shown);
  const noAsk = event.yesBid != null ? 1 - event.yesBid : null;
  // Held outcomes wear a ticket on their trade buttons. Those the card does
  // not list wear it on the event's picture instead.
  const heldOn = (contractId: string, side?: Side) =>
    heldLabel(held.filter((holding) => holding.contractId === contractId && (side == null || holding.side === side)));
  const listed = new Set(binary ? [event.leadId] : shown.map((contract) => contract.id));
  const unlisted = held.filter((holding) => !listed.has(holding.contractId));
  const yesHeld = binary ? heldOn(event.leadId, "yes") : null;
  const noHeld = binary ? heldOn(event.leadId, "no") : null;

  return (
    <li className="group relative flex flex-col rounded-lg border border-line bg-paper p-4 transition-colors hover:border-muted">
      <div className="flex items-center gap-2 text-xs text-muted">
        <VenueBadge platform={event.platform} short />
        {hasScore(event.game?.score) ? (
          <ScoreLine score={event.game.score} className="min-w-0" />
        ) : (
          <span className="truncate">{event.category}</span>
        )}
        {watch && (
          // Above the card's link overlay.
          <span className="relative z-10 ml-auto -my-1">
            <RowWatch event={event} watch={watch} />
          </span>
        )}
      </div>

      <div className="mt-3 flex items-start gap-3">
        <HeldPicture label={eventHeldLabel(event, unlisted)}>
          <EventImage event={event} className="size-10 rounded-lg" />
        </HeldPicture>
        <h2 className="line-clamp-2 min-h-10 min-w-0 flex-1 leading-5 font-medium text-ink">
          <Link
            href={event.href}
            prefetch={false}
            className={`after:absolute after:inset-0 after:rounded-lg group-hover:underline group-hover:underline-offset-4 ${focusRing}`}
          >
            {event.title}
          </Link>
        </h2>
      </div>


      {binary ? (
        <div className="mt-4">
          <div className="flex items-baseline justify-between">
            <span className="num text-2xl text-ink">{formatChance(event.chance)}</span>
            <span className="text-xs text-muted">chance</span>
          </div>
          <Bar value={event.chance} className="mt-2 block w-full" />
          <div className="relative z-10 mt-4 grid grid-cols-2 gap-2 text-sm font-medium">
            <Link
              href={tradeHref(event.href, event.leadId, "yes")}
              prefetch={false}
              aria-label={`Buy Yes at ${odds(event.yesAsk)}${yesHeld ? `. ${yesHeld}` : ""}`}
              title={yesHeld ?? undefined}
              className={`pressable relative flex h-9 items-center justify-between rounded-md bg-bid/10 px-3 text-bid hover:bg-bid-fill hover:text-white ${focusRing}`}
            >
              {yesHeld && <HeldBadge />}
              Yes <span className="num">{odds(event.yesAsk)}</span>
            </Link>
            <Link
              href={tradeHref(event.href, event.leadId, "no")}
              prefetch={false}
              aria-label={`Buy No at ${odds(noAsk)}${noHeld ? `. ${noHeld}` : ""}`}
              title={noHeld ?? undefined}
              className={`pressable relative flex h-9 items-center justify-between rounded-md bg-ask/10 px-3 text-ask hover:bg-ask-fill hover:text-white ${focusRing}`}
            >
              {noHeld && <HeldBadge />}
              No <span className="num">{odds(noAsk)}</span>
            </Link>
          </div>
        </div>
      ) : (
        <ul className="mt-3 space-y-1.5 text-sm">
          {shown.map((contract) => {
            const chance = chanceOf(contract);
            const mine = heldOn(contract.id);
            return (
              // Both halves open the market on this outcome, ready to buy Yes.
              // The row sits above the card's own link overlay.
              <li key={contract.id} className="group/outcome relative z-10 flex items-center gap-2">
                {/* The price button is the row's one tab stop. */}
                <Link
                  href={tradeHref(event.href, contract.id, "yes")}
                  prefetch={false}
                  tabIndex={-1}
                  className="relative flex min-w-0 flex-1 items-center overflow-hidden rounded px-2 py-1.5"
                >
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 bg-accent/10"
                    style={{ width: `${Math.round((chance ?? 0) * 100)}%` }}
                  />
                  {pictured && (
                    <OutcomeImage picture={contract.image} label={contract.label} className="mr-2 size-5 rounded" />
                  )}
                  <span className="relative truncate text-ink group-hover/outcome:underline group-hover/outcome:underline-offset-4">
                    {contract.label}
                  </span>
                </Link>
                <Link
                  href={tradeHref(event.href, contract.id, "yes")}
                  prefetch={false}
                  aria-label={`Trade ${contract.label}, ${odds(chance)}${mine ? `. ${mine}` : ""}`}
                  title={mine ?? undefined}
                  className={`pressable num relative flex h-8 w-16 shrink-0 items-center justify-center rounded-md border border-bid/40 text-sm font-medium text-bid group-hover/outcome:border-transparent group-hover/outcome:bg-bid-fill group-hover/outcome:text-white ${focusRing}`}
                >
                  {mine && <HeldBadge />}
                  {odds(chance)}
                </Link>
              </li>
            );
          })}
          {hidden > 0 && <li className="px-2 text-xs text-muted">+{hidden} more</li>}
        </ul>
      )}

      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
          <span>
            <span className="num text-ink">{formatVolume(event.volume)}</span> vol
          </span>
          <span>
            Closes <span className="num">{formatClose(event.closeTime)}</span>
          </span>
        </div>
      </div>
    </li>
  );
}

function Empty({ searched, clearHref }: { searched: boolean; clearHref: string | null }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-6 py-14 text-center">
      <p className="font-medium text-ink">{searched ? "No open markets match that search" : "No open markets here"}</p>
      <p className="mt-1 text-sm text-muted">
        {searched ? "Try fewer or different words, or search another venue." : "Try another category or venue."}
      </p>
      {clearHref && (
        <NavLink
          href={clearHref}
          className={`pressable mt-5 inline-flex rounded-md border border-line bg-paper px-4 py-2 text-sm font-medium text-ink hover:border-muted ${focusRing}`}
        >
          Clear filters
        </NavLink>
      )}
    </div>
  );
}
