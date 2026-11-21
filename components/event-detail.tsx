"use client";

import { ArrowDown, ArrowRight, ArrowUp, Check, CircleCheck, CircleX, ReceiptText, Share } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { EventHistory } from "@/components/event-history";
import { HeldBadge, heldLabel } from "@/components/held";
import { GameCenter, Scoreboard, useLiveGame } from "@/components/live-game";
import { anyPictured, EventImage, OutcomeImage } from "@/components/market-image";
import { useOdds } from "@/components/odds";
import { OrderBook, type BookPick } from "@/components/order-book";
import { OrderTicket, sideFill, type TicketPreset } from "@/components/order-ticket";
import { Receipt } from "@/components/receipt";
import { Select } from "@/components/select";
import { MarketChart, type ChartType } from "@/components/market-chart";
import { SERIES_VARS, type ChartLine } from "@/components/price-chart";
import { SidePill } from "@/components/side-pill";
import { VenueBadge } from "@/components/venue-badge";
import { useEventWatch, WatchMenu } from "@/components/watch-menu";
import {
  formatCents,
  formatChance,
  formatClock,
  formatCount,
  formatMoney,
  formatPnl,
  formatReturn,
  formatWhen,
  formatVolume,
} from "@/lib/markets/format";
import { chanceOf, chartMark, resolutionOf } from "@/lib/markets/model";
import { poll } from "@/lib/markets/poll";
import { VENUE_LABELS, type Contract, type ListedEvent, type LiveGame } from "@/lib/markets/types";
import { follow } from "@/lib/realtime/client";
import { applyEventChange } from "@/lib/realtime/quotes";
import { fillPrice, round4, type Action, type Side } from "@/lib/trading/pricing";
import type { HistoryRow, TradingContext } from "@/lib/trading/portfolio";
import type { EventWatch } from "@/lib/watchlists/store";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const MAX_LINES = 4;
const FIRST_ROWS = 8;

export function EventDetail({
  initial,
  fetchedAt,
  signedIn,
  trading,
  watchInitial,
  history = [],
  initialOutcome = null,
  initialSide = null,
  initialGame = null,
}: {
  initial: ListedEvent;
  fetchedAt: string;
  signedIn: boolean;
  trading: TradingContext | null;
  // Null for visitors, who have no watchlists.
  watchInitial: EventWatch | null;
  // The signed-in user's orders and payouts in this event, newest first.
  history?: HistoryRow[];
  // From a market card: the outcome and side to load into the ticket.
  initialOutcome?: string | null;
  initialSide?: Side | null;
  // The live game this event is about, as the server first saw it.
  initialGame?: LiveGame | null;
}) {
  const [event, setEvent] = useState(initial);
  const [at, setAt] = useState(fetchedAt);
  const [stale, setStale] = useState(false);
  const [selectedId, setSelectedId] = useState(initialOutcome ?? initial.leadId);
  const [preset, setPreset] = useState<TicketPreset | null>(() =>
    initialSide ? { side: initialSide, action: "buy", limit: null, nonce: 0 } : null,
  );
  // Lines comparing the outcomes, as the venues draw them, or candles for the selected one.
  const [chartType, setChartType] = useState<ChartType>("lines");
  const ticket = useRef<HTMLDivElement>(null);
  const watch = useEventWatch(event, watchInitial);
  const live = useLiveGame(event.platform, event.eventId, initialGame, event.game != null);

  useEffect(() => {
    setEvent(initial);
    setAt(fetchedAt);
  }, [initial, fetchedAt]);

  // Prices arrive over the socket as they move. Without one, the page asks
  // for the event every ten seconds, as it always has. A fresh render from the
  // server (`initial`) follows again, so the socket sends the whole event and
  // the changes after it apply to what is on screen.
  useEffect(() => {
    const url = `/api/markets/${event.platform}/${encodeURIComponent(event.eventId)}`;
    return follow(
      { kind: "event", platform: event.platform, eventId: event.eventId },
      {
        update(change, when) {
          setEvent((current) => applyEventChange(current, change));
          setAt(when);
        },
        beat: setAt,
        stale: setStale,
      },
      () =>
        poll<{ event: ListedEvent; fetchedAt: string }>(
          url,
          10_000,
          (body) => {
            setEvent(body.event);
            setAt(body.fetchedAt);
          },
          setStale,
        ),
    );
  }, [event.platform, event.eventId, initial]);

  const selected = event.contracts.find((contract) => contract.id === selectedId) ?? event.contracts[0];
  const multi = event.contracts.length > 1;
  const pictured = anyPictured(event.contracts);

  // The likeliest open outcomes when the page loaded keep their lines (and
  // colors) as prices move. A selected outcome off the chart takes the last slot.
  // Settled-looking prices (above 97% or below 3%) make flat lines, so those
  // are charted only when nothing else is.
  const [charted] = useState(() => {
    const open = initial.contracts.filter((contract) => contract.open);
    const live = open.filter((contract) => {
      const chance = chanceOf(contract);
      return chance != null && chance > 0.03 && chance < 0.97;
    });
    const pool = live.length > 0 ? live : open.length > 0 ? open : initial.contracts;
    return pool.slice(0, MAX_LINES).map((contract) => contract.id);
  });
  const labels = useMemo(
    () => new Map(initial.contracts.map((contract) => [contract.id, contract.label])),
    [initial.contracts],
  );
  const lines = useMemo<ChartLine[]>(() => {
    const ids = charted.includes(selected.id)
      ? charted
      : [...charted.slice(0, MAX_LINES - 1), selected.id];
    return ids.map((id, slot) => ({ id, slot, label: labels.get(id) ?? selected.label }));
  }, [charted, selected.id, selected.label, labels]);
  // The outcomes list marks each charted line with its color. Candles draw no lines.
  const slotOf = new Map(chartType === "lines" ? lines.map((line) => [line.id, line.slot]) : []);
  // A resolved outcome's line ends at what it paid, not its last trade.
  const current = useMemo(
    () => new Map(event.contracts.map((contract) => [contract.id, contract.settlement ?? chanceOf(contract)])),
    [event.contracts],
  );
  // Where each line and bar ends: the live price of the kind its history is drawn in.
  const marks = useMemo(
    () => new Map(event.contracts.map((contract) => [contract.id, chartMark(event.platform, contract)])),
    [event.platform, event.contracts],
  );
  const results = useMemo(
    () =>
      new Map(
        event.contracts.flatMap((contract) => {
          const side = resolutionOf(contract)?.side;
          return side ? [[contract.id, side] as const] : [];
        }),
      ),
    [event.contracts],
  );

  function load(contractId: string, side: Side, limit: number | null, action: Action = "buy", quantity?: number) {
    setSelectedId(contractId);
    setPreset({ side, action, limit, quantity, nonce: Date.now() });
    // On one-column layouts the ticket sits below the chart. Bring it up.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      ticket.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    // On wide screens the ticket has a rail of its own on the right, the height
    // of the page, and the header pins over the left column only. Phones keep
    // the ticket between the price and the order book, in reading order too.
    <article className="relative">
      <div className="min-w-0 lg:mr-[calc(22rem+2.5rem)] xl:mr-[calc(22rem+4rem)]">
        <Header event={event} at={at} stale={stale} watch={watchInitial ? watch : null} selected={selected} />

        <div className="mt-8 space-y-12">
          {live.game && <Scoreboard game={live.game} stale={live.stale} />}

          <section aria-label="Price">
            <Hero contract={selected} label={multi ? selected.label : null} pictured={pictured} />
            <div className="mt-6">
              <MarketChart
                type={chartType}
                onTypeChange={setChartType}
                platform={event.platform}
                eventId={event.eventId}
                lines={lines}
                current={current}
                marks={marks}
                results={results}
                candle={{
                  contractId: selected.id,
                  label: multi ? selected.label : null,
                  live: marks.get(selected.id) ?? null,
                  settled: selected.settlement != null,
                }}
                closed={!event.open}
                footer={
                  <>
                    <span className="num text-ink">{formatVolume(event.volume)}</span> total volume
                  </>
                }
              />
            </div>
            <Stats contract={selected} />
          </section>

          {trading && trading.holdings.length > 0 && (
            <MyPosition
              event={event}
              holdings={trading.holdings}
              pictured={pictured}
              onTrade={(contractId, side, action, quantity) => load(contractId, side, null, action, quantity)}
            />
          )}

          {multi && (
            <Outcomes
              contracts={openFirst(event.contracts)}
              selectedId={selected.id}
              slotOf={slotOf}
              pictured={pictured}
              holdings={trading?.holdings ?? []}
              onSelect={setSelectedId}
              onTrade={(contractId, side) => load(contractId, side, null)}
            />
          )}
        </div>

        {/* Positioned against the article, not this column, so it spans the page.
            On phones it scrolls in below the pinned header. */}
        <div
          ref={ticket}
          className="mt-12 scroll-mt-[calc(var(--event-bar-height)+1rem)] lg:absolute lg:inset-y-0 lg:right-0 lg:mt-0 lg:w-[22rem]"
        >
          <div className="lg:sticky lg:top-[calc(var(--nav-height)+0.75rem)]">
            <OrderTicket
              event={event}
              signedIn={signedIn}
              trading={trading}
              contractId={selected.id}
              onContractChange={setSelectedId}
              preset={preset}
            />
          </div>
        </div>

        <div className="mt-12 space-y-12">
          {live.game && <GameCenter game={live.game} platform={event.platform} at={live.at} />}
          <OrderBook
            platform={event.platform}
            eventId={event.eventId}
            contractId={selected.id}
            label={selected.label}
            last={selected.last}
            onPick={(pick: BookPick) => load(selected.id, pick.side, pick.limit)}
          />
          {history.length > 0 && <EventHistory event={event} rows={history} />}
          <About event={event} contract={selected} multi={multi} />
        </div>
      </div>
    </article>
  );
}

// Open outcomes first, each group still likeliest first.
function openFirst(contracts: Contract[]) {
  return [...contracts.filter((contract) => contract.open), ...contracts.filter((contract) => !contract.open)];
}

// What the header's pieces shrink to as it collapses: a size-10 picture beside
// an 18px title on one 40px line, as the bar has always been.
const BAR = { image: "2.5rem", title: "1.125rem", leading: "2.5rem", gap: "0.75rem" };
const between = (from: string, to: string) => `calc(${from} - var(--collapse) * (${from} - ${to}))`;

function Header({
  event,
  at,
  stale,
  watch,
  selected,
}: {
  event: ListedEvent;
  at: string;
  stale: boolean;
  watch: ReturnType<typeof useEventWatch> | null;
  selected: Contract;
}) {
  const { header, panel, title, actions, crumbs, details } = useCollapse();
  // Rows that fold away as the header collapses. --fold runs from 1fr to 0fr,
  // which takes a row from its own height to none, and it fades as it goes.
  const fold = { gridTemplateRows: "var(--fold)", opacity: "calc(1 - var(--collapse) * 3)" };

  return (
    // One header, the same picture and title throughout. As the page scrolls it
    // under the nav bar it pins there, and --collapse goes from 0 to 1 with the
    // scroll: every size below is worked out from it, so the header is as far
    // collapsed as the page is scrolled, and stops halfway if the scroll does.
    //
    // It keeps its full height in the layout while its panel shrinks, so the
    // page below never moves. Only the panel takes the pointer, and the page
    // shows through under it.
    <header
      ref={header}
      style={{ "--collapse": 0, "--fold": "1fr" } as CSSProperties}
      className="group pointer-events-none sticky top-[var(--nav-height)] z-20"
    >
      <div
        ref={panel}
        style={
          {
            paddingBlock: "calc(var(--collapse) * 0.75rem)",
            "--now-image": between("var(--image)", BAR.image),
            "--now-radius": between("0.75rem", "0.5rem"),
            "--now-title": between("var(--title)", BAR.title),
            "--now-leading": between("var(--leading)", BAR.leading),
            "--now-gap": between("var(--gap)", BAR.gap),
          } as CSSProperties
        }
        className="pointer-events-auto relative [--gap:1rem] [--image:4rem] [--leading:2.25rem] [--title:1.875rem] sm:[--gap:1.25rem] sm:[--image:5rem] sm:[--leading:2.5rem] sm:[--title:2.25rem]"
      >
        {/* The backdrop runs to the window's edges on phones, and spans the
            left column beside the ticket's rail. Its bottom edge shows once
            the header is nearly a bar. */}
        <span
          aria-hidden
          style={{
            borderColor: "color-mix(in srgb, var(--color-line) calc(max(0, var(--collapse) - 0.7) * 333%), transparent)",
          }}
          className="absolute -inset-x-4 inset-y-0 -z-10 border-b bg-canvas sm:-inset-x-6 lg:inset-x-0"
        />

        {/* The negative margin and padding leave room for the breadcrumb
            link's focus ring inside the clipped row. */}
        <div ref={crumbs} style={{ ...fold, marginTop: "calc((var(--collapse) - 1) * 0.25rem)" }} className="grid">
          <div className="-mx-1 min-h-0 overflow-hidden px-1">
            <nav
              aria-label="Breadcrumb"
              // As tall as the buttons beside it, which sit in this row's right end.
              className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 pt-1 pb-3 text-xs font-medium tracking-wider text-muted uppercase"
            >
              <Link href="/markets" className={`rounded-sm hover:text-ink ${ring}`}>
                Markets
              </Link>
              <span aria-hidden className="text-line">
                /
              </span>
              <span>{event.category}</span>
              {event.series && (
                <>
                  <span aria-hidden className="text-line">
                    /
                  </span>
                  <span className="num normal-case tracking-normal">{event.series}</span>
                </>
              )}
            </nav>
          </div>
        </div>

        <div style={{ gap: "var(--now-gap)" }} className="flex items-start">
          <EventImage event={event} className="size-(--now-image) rounded-(--now-radius)" />
          {/* As the title rises beside the buttons, its lines stop short of
              them: the room they need opens up with the collapse, and until a
              line has moved out of the way its end fades under them. */}
          <div
            style={{
              paddingRight: "calc(var(--collapse) * (var(--actions, 0px) + 1rem))",
              maskImage:
                "linear-gradient(to right, #000 calc(100% - var(--actions, 0px) - 2.5rem), rgb(0 0 0 / calc(1 - clamp(0, (var(--collapse) - 0.15) * 4, 1))) calc(100% - var(--actions, 0px) - 1rem))",
            }}
            className="min-w-0 flex-1"
          >
            {/* It shrinks to one line. A title too long for the bar loses its
                lower lines over the last of the collapse, and ends in an ellipsis. */}
            <h1
              ref={title}
              style={{
                fontSize: "var(--now-title)",
                lineHeight: "var(--now-leading)",
                maxHeight:
                  "calc(var(--now-leading) * (1 + (var(--title-lines, 8) - 1) * clamp(0, (1 - var(--collapse)) * 2.5, 1)))",
                maskImage:
                  "linear-gradient(to bottom, #000 calc(100% - clamp(0, (var(--collapse) - 0.5) * 2, 1) * 0.75rem), transparent)",
              }}
              className="overflow-hidden font-semibold tracking-tight text-balance group-data-[collapsed]:truncate"
            >
              {event.title}
            </h1>
            <div ref={details} style={fold} className="grid">
              <div className="min-h-0 overflow-hidden">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 text-sm text-muted">
                  <VenueBadge platform={event.platform} />
                  <span className={`flex items-center gap-1.5 ${event.open ? "text-bid" : ""}`}>
                    <span aria-hidden className={`size-1.5 rounded-full ${event.open ? "bg-bid" : "bg-muted"}`} />
                    {event.open
                      ? "Open"
                      : event.contracts.some((contract) => contract.settlement != null)
                        ? "Resolved"
                        : "Closed"}
                  </span>
                  {event.closeTime && (
                    <span>
                      Closes <span className="text-ink">{formatWhen(event.closeTime)} ET</span>
                    </span>
                  )}
                  <span className="flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className={`size-1.5 rounded-full ${stale ? "bg-ask" : "bg-bid motion-safe:animate-pulse"}`}
                    />
                    {stale ? "Refresh failed, retrying" : "Live"} <span className="num">{formatClock(at)}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* The buttons hold the top right corner throughout: beside the
            breadcrumb while the header is open, beside the title once it is a
            bar. They only settle a few pixels lower, to the bar's middle. */}
        <div
          ref={actions}
          style={{ top: "calc(var(--collapse) * 0.875rem)" }}
          className="absolute right-0 z-10 flex items-center gap-2"
        >
          {watch && <WatchMenu contract={selected} watch={watch} labeled compact />}
          <ShareButton compact />
        </div>
      </div>
    </header>
  );
}

// How far the page has scrolled the header under the nav bar: 0 with all of
// it showing, 1 once it is down to its bar.
//
// The number is written straight to the header's --collapse on every frame,
// and its styles are computed from it, so nothing renders in React while the
// page scrolls. The rest is measured with the header held open: its full
// height, which it keeps in the layout, how many lines the title takes, and
// how wide the buttons are.
function useCollapse() {
  const header = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const crumbs = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    // How far the page scrolls while the header collapses: its height less the bar's.
    let travel = 1;

    function apply(collapse: number) {
      const node = header.current;
      if (!node) return;
      node.style.setProperty("--collapse", collapse.toFixed(3));
      node.style.setProperty("--fold", `${(1 - collapse).toFixed(3)}fr`);
      // One line and an ellipsis, once it is a bar.
      node.toggleAttribute("data-collapsed", collapse > 0.98);
      // Rows that have faded out are out of the keyboard's way too.
      for (const row of [crumbs.current, details.current]) if (row) row.inert = collapse > 0.34;
    }

    function update() {
      frame = 0;
      const node = header.current;
      if (!node?.parentElement) return;
      // Pinned, it sits lower than its own place at the top of the page, by as
      // much as the page has scrolled past it.
      const gone = node.getBoundingClientRect().top - node.parentElement.getBoundingClientRect().top;
      apply(Math.min(1, Math.max(0, gone / travel)));
    }

    function measure() {
      const node = header.current;
      const body = panel.current;
      const heading = title.current;
      if (!node || !body || !heading) return;
      apply(0);
      // Without the last count, which would clip a title that now takes more lines.
      node.style.removeProperty("--title-lines");
      const full = body.offsetHeight;
      const lines = Math.max(1, Math.round(heading.offsetHeight / parseFloat(getComputedStyle(heading).lineHeight)));
      apply(1);
      travel = Math.max(1, full - body.offsetHeight);
      node.style.minHeight = `${full}px`;
      node.style.setProperty("--title-lines", String(lines));
      node.style.setProperty("--actions", `${actions.current?.offsetWidth ?? 0}px`);
      update();
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    measure();
    // The title wraps differently once the web font is in, and at another width.
    void document.fonts?.ready.then(measure);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", measure);
      cancelAnimationFrame(frame);
    };
  }, []);

  return { header, panel, title, actions, crumbs, details };
}

function ShareButton({ compact = false }: { compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard
          ?.writeText(window.location.href)
          .then(() => setCopied(true))
          .catch(() => {});
      }}
      className={`flex h-9 items-center justify-center gap-2 rounded-md border border-line px-3 text-sm font-medium text-muted hover:border-accent ${ring} ${
        compact ? "max-sm:w-9 max-sm:px-0" : ""
      }`}
    >
      {copied ? <Check aria-hidden className="size-4 text-bid" /> : <Share aria-hidden className="size-4" />}
      <span aria-live="polite" className={compact ? "max-sm:sr-only" : ""}>
        {copied ? "Copied" : "Share"}
      </span>
    </button>
  );
}

// The selected outcome's chance, big, with its move over the last day.
function Hero({ contract, label, pictured }: { contract: Contract; label: string | null; pictured: boolean }) {
  const chance = chanceOf(contract);
  return (
    <div>
      {label && (
        <p className="flex min-w-0 items-center gap-2 text-sm font-medium text-muted">
          {pictured && <OutcomeImage picture={contract.image} label={contract.label} className="size-6 rounded-md" />}
          <span className="truncate">{label}</span>
        </p>
      )}
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <span className="num text-5xl font-medium tracking-tight text-ink">{formatChance(chance)}</span>
        <span className="text-sm text-muted">chance</span>
        <Change contract={contract} suffix="today" />
      </p>
    </div>
  );
}

// An up or down arrow and "3 today", from the last price and the venue's
// price a day ago.
function Change({ contract, suffix }: { contract: Contract; suffix?: string }) {
  if (contract.last == null || contract.previous == null) return null;
  const points = Math.round((contract.last - contract.previous) * 100);
  if (points === 0) return suffix ? <span className="text-sm text-muted">No change {suffix}</span> : null;
  const up = points > 0;
  const Arrow = up ? ArrowUp : ArrowDown;
  // Inline, not flex, so it sits on the text's baseline beside the big chance.
  return (
    <span className={`num text-sm ${up ? "text-bid" : "text-ask"}`}>
      <Arrow aria-hidden className="inline size-3.5 align-[-0.15em]" strokeWidth={2.5} />
      <span className="sr-only">{up ? "Up" : "Down"}</span> {Math.abs(points)}
      {suffix ? ` ${suffix}` : ""}
    </span>
  );
}

function Stats({ contract }: { contract: Contract }) {
  const odds = useOdds();
  const spread =
    contract.yesAsk != null && contract.yesBid != null && contract.yesAsk >= contract.yesBid
      ? contract.yesAsk - contract.yesBid
      : null;
  const items: [string, string][] = [
    ["Last trade", odds(contract.last)],
    ["Bid / Ask", `${odds(contract.yesBid)} / ${odds(contract.yesAsk)}`],
    ["Spread", spread == null ? "—" : odds(spread)],
    ["Volume", formatVolume(contract.volume)],
    ["Open interest", formatVolume(contract.openInterest)],
  ];
  return (
    <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-5">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="num mt-1 truncate text-base text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Outcomes({
  contracts,
  selectedId,
  slotOf,
  pictured,
  holdings,
  onSelect,
  onTrade,
}: {
  contracts: Contract[];
  selectedId: string;
  slotOf: Map<string, number>;
  pictured: boolean;
  // The side buttons of held outcomes wear a ticket.
  holdings: TradingContext["holdings"];
  onSelect: (contractId: string) => void;
  onTrade: (contractId: string, side: Side) => void;
}) {
  const odds = useOdds();
  const [all, setAll] = useState(false);
  const shown = all ? contracts : contracts.slice(0, FIRST_ROWS);

  return (
    <section aria-labelledby="outcomes-heading">
      <header className="flex items-baseline justify-between gap-4">
        <h2 id="outcomes-heading" className="text-lg font-semibold">
          Outcomes <span className="num text-sm font-normal text-muted">{contracts.length}</span>
        </h2>
        <span className="text-xs text-muted">Prices to buy</span>
      </header>
      <div className="mt-3 hidden grid-cols-[minmax(0,1fr)_7rem_16rem] gap-x-6 border-b border-line pb-2 text-xs text-muted sm:grid">
        <span>Outcome</span>
        <span className="text-right">Chance</span>
        <span />
      </div>
      <ul className="divide-y divide-line border-y border-line sm:border-t-0">
        {shown.map((contract) => {
          const active = contract.id === selectedId;
          const slot = slotOf.get(contract.id);
          const noPrice = contract.yesBid != null ? 1 - contract.yesBid : null;
          const mine = holdings.filter((holding) => holding.contractId === contract.id);
          const held = (side: Side) => heldLabel(mine.filter((holding) => holding.side === side));
          // The row's own background, around the badge.
          const badgeRing = active ? "ring-paper" : "ring-canvas";
          return (
            <li
              key={contract.id}
              onClick={() => onSelect(contract.id)}
              className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 px-3 py-4 sm:grid-cols-[minmax(0,1fr)_7rem_16rem] ${
                active ? "bg-paper shadow-[inset_3px_0_0_var(--color-ink)]" : "hover:bg-paper/60"
              } ${contract.open ? "" : "opacity-60"}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                {pictured && (
                  <OutcomeImage picture={contract.image} label={contract.label} className="size-10 rounded-lg" />
                )}
                <div className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={(click) => {
                      click.stopPropagation();
                      onSelect(contract.id);
                    }}
                    className={`flex max-w-full items-center gap-2 rounded-sm text-left font-medium text-ink ${ring}`}
                  >
                    {slot != null && (
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: `var(${SERIES_VARS[slot]})` }}
                      />
                    )}
                    <span className="truncate">{contract.label}</span>
                  </button>
                  <p className="mt-0.5 text-xs text-muted">
                    <span className="num">{formatVolume(contract.volume)}</span> vol
                    {!contract.open && (contract.settlement != null ? " · Resolved" : " · Closed")}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="num text-2xl leading-7 font-medium text-ink">{formatChance(chanceOf(contract))}</p>
                <Change contract={contract} />
              </div>
              {!contract.open && contract.settlement != null ? (
                <div className="col-span-2 sm:col-span-1">
                  <ResultPill contract={contract} held={heldLabel(mine)} badgeRing={badgeRing} />
                </div>
              ) : (
                <div className="col-span-2 grid grid-cols-2 gap-2 sm:col-span-1">
                  <TradeButton
                    side="yes"
                    price={odds(contract.yesAsk)}
                    disabled={!contract.open || contract.yesAsk == null}
                    held={held("yes")}
                    badgeRing={badgeRing}
                    onClick={() => onTrade(contract.id, "yes")}
                  />
                  <TradeButton
                    side="no"
                    price={odds(noPrice)}
                    disabled={!contract.open || noPrice == null}
                    held={held("no")}
                    badgeRing={badgeRing}
                    onClick={() => onTrade(contract.id, "no")}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {contracts.length > FIRST_ROWS && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className={`w-full py-3 text-sm font-medium text-muted hover:text-ink ${ring}`}
        >
          {all ? "Show fewer" : `Show all ${contracts.length} outcomes`}
        </button>
      )}
    </section>
  );
}

// What the signed-in account holds in this event, at live prices, with a
// shortcut to add to each holding or sell it. Sell loads the whole holding.
function MyPosition({
  event,
  holdings,
  pictured,
  onTrade,
}: {
  event: ListedEvent;
  holdings: TradingContext["holdings"];
  pictured: boolean;
  onTrade: (contractId: string, side: Side, action: Action, quantity?: number) => void;
}) {
  // In the event's own order, likeliest outcome first.
  const rows = event.contracts.flatMap((contract) =>
    holdings.filter((holding) => holding.contractId === contract.id).map((holding) => ({ contract, holding })),
  );
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="position-heading">
      <header className="flex items-baseline justify-between gap-4">
        <h2 id="position-heading" className="text-lg font-semibold">
          My position{" "}
          {rows.length > 1 && <span className="num text-sm font-normal text-muted">{rows.length}</span>}
        </h2>
        <Link
          href="/portfolio"
          className={`group inline-flex items-center gap-1 rounded-sm text-xs text-muted hover:text-ink ${ring}`}
        >
          Portfolio
          <ArrowRight aria-hidden className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </header>
      <ul className="mt-3 grid gap-3">
        {rows.map(({ contract, holding }) => (
          <PositionCard
            key={`${contract.id}:${holding.side}`}
            event={event}
            contract={contract}
            holding={holding}
            pictured={pictured}
            onTrade={onTrade}
          />
        ))}
      </ul>
    </section>
  );
}

function PositionCard({
  event,
  contract,
  holding,
  pictured,
  onTrade,
}: {
  event: ListedEvent;
  contract: Contract;
  holding: TradingContext["holdings"][number];
  pictured: boolean;
  onTrade: (contractId: string, side: Side, action: Action, quantity?: number) => void;
}) {
  const odds = useOdds();
  // When the receipt was opened, which it shows as "As of". Null while closed.
  const [receiptAt, setReceiptAt] = useState<string | null>(null);
  const { side, quantity, average } = holding;
  const yes = chanceOf(contract);
  // Marked at the chance, as the portfolio marks it.
  const mark = yes == null ? null : side === "yes" ? yes : round4(1 - yes);
  const cost = quantity * average;
  const value = mark == null ? null : quantity * mark;
  const pnl = value == null ? null : value - cost;
  // Each contract pays $1 if this side wins.
  const maxProfit = quantity - cost;
  const buyAt = contract.open ? fillPrice(contract, "buy", side) : null;
  const sellAt = contract.open ? fillPrice(contract, "sell", side) : null;
  const winner = side === "yes" ? "YES" : "NO";

  return (
    <li className="rounded-lg border border-line bg-paper p-4">
      <div className="flex items-center gap-3">
        {pictured && <OutcomeImage picture={contract.image} label={contract.label} className="size-10 rounded-lg" />}
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-2 font-medium text-ink">
            <span className="truncate">{contract.label}</span>
            <SidePill side={side} />
          </p>
          <p className="num mt-0.5 text-xs text-muted">
            {formatCount(quantity)} {quantity === 1 ? "contract" : "contracts"} · {odds(average)} avg{" "}
            <ArrowRight aria-hidden className="inline size-3 align-[-0.125em]" />
            <span className="sr-only">to</span> <span className="text-ink">{odds(mark)}</span> now
          </p>
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setReceiptAt(new Date().toISOString())}
          className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs font-medium text-muted hover:border-muted hover:text-ink ${ring}`}
        >
          <ReceiptText aria-hidden className="size-3.5" />
          Receipt
          <span className="sr-only"> for {contract.label}</span>
        </button>
      </div>

      {receiptAt && (
        // Built from the live quote, so it updates as prices refresh.
        <Receipt
          row={{
            id: `${contract.id}-${side}`,
            kind: "position",
            verb: "Holding",
            side,
            title: event.title,
            outcome: contract.label !== event.title ? contract.label : null,
            // Shared links open the event on this outcome.
            href: `${event.href}?${new URLSearchParams({ outcome: contract.id })}`,
            images: contract.image ? [contract.image] : event.images,
            categoryKey: event.categoryKey,
            at: receiptAt,
            account: "",
            detail: "",
            note: null,
            action: null,
            quantity,
            price: average,
            cost,
            fees: 0,
            amount: value,
            profit: pnl,
            mark,
          }}
          showAccount={false}
          eventLink={false}
          onClose={() => setReceiptAt(null)}
        />
      )}

      <dl className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3 border-t border-line pt-4">
        <PositionStat label="Value" value={formatMoney(value)} note={`Cost ${formatMoney(cost)}`} />
        <PositionStat
          label="P/L"
          value={formatPnl(pnl)}
          tone={pnlTone(pnl)}
          note={pnl == null || cost <= 0 ? null : formatReturn(pnl / cost)}
          noteTone={pnlTone(pnl)}
        />
        <PositionStat
          label="Max profit"
          value={formatPnl(maxProfit)}
          tone={pnlTone(maxProfit)}
          note={`Pays ${formatMoney(quantity)} if ${winner}`}
        />
      </dl>

      {mark != null && pnl != null && (
        <PnlBar mark={mark} average={average} pnl={pnl} maxLoss={cost} maxProfit={maxProfit} odds={odds} />
      )}

      {contract.open ? (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={buyAt == null}
            onClick={() => onTrade(contract.id, side, "buy")}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold disabled:opacity-40 ${ring} ${sideFill[side]}`}
          >
            Buy more <span className="num">{odds(buyAt)}</span>
          </button>
          <button
            type="button"
            disabled={sellAt == null}
            onClick={() => onTrade(contract.id, side, "sell", quantity)}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border border-line text-sm font-semibold text-ink hover:border-muted disabled:opacity-40 ${ring}`}
          >
            Sell <span className="num">{odds(sellAt)}</span>
          </button>
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted">{settledNote(contract, side, quantity)}</p>
      )}
    </li>
  );
}

// Where the P/L sits between losing everything (left end, the price at 0) and
// the max profit (right end, the price at $1). The scale is the side's price,
// so break-even is the average paid, and the fill runs from there to now:
// green toward the max profit, red toward the max loss.
function PnlBar({
  mark,
  average,
  pnl,
  maxLoss,
  maxProfit,
  odds,
}: {
  mark: number;
  average: number;
  pnl: number;
  maxLoss: number;
  maxProfit: number;
  odds: (price: number | null) => string;
}) {
  const now = clamp01(mark);
  const even = clamp01(average);
  const up = pnl >= 0;
  const share = up ? (maxProfit > 0 ? pnl / maxProfit : 0) : maxLoss > 0 ? -pnl / maxLoss : 0;
  const caption = `${Math.round(clamp01(share) * 100)}% of max ${up ? "profit" : "loss"}`;
  const fill = up ? "bg-bid" : "bg-ask";

  return (
    <div className="mt-4">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className={`num font-medium ${Math.abs(pnl) < 0.005 ? "text-muted" : up ? "text-bid" : "text-ask"}`}>
          {caption}
        </span>
        <span className="num text-muted">Break-even {odds(average)}</span>
      </div>
      <div
        role="img"
        aria-label={`P/L ${formatPnl(pnl)}: ${caption}. Max loss ${formatMoney(maxLoss)}, max profit ${formatMoney(maxProfit)}.`}
        className="relative mt-2 h-1.5 rounded-full bg-line"
      >
        <span
          aria-hidden
          className={`absolute inset-y-0 rounded-full transition-[left,width] duration-500 motion-reduce:transition-none ${fill}`}
          style={{ left: `${Math.min(now, even) * 100}%`, width: `${Math.abs(now - even) * 100}%` }}
        />
        {/* Break-even */}
        <span
          aria-hidden
          className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-muted"
          style={{ left: `${even * 100}%` }}
        />
        {/* Now */}
        <span
          aria-hidden
          className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-paper transition-[left] duration-500 motion-reduce:transition-none ${fill}`}
          style={{ left: `${now * 100}%` }}
        />
      </div>
      <div aria-hidden className="num mt-1.5 flex justify-between text-xs text-muted">
        <span>{formatPnl(-maxLoss)}</span>
        <span>{formatPnl(maxProfit)}</span>
      </div>
    </div>
  );
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function PositionStat({
  label,
  value,
  tone = "text-ink",
  note,
  noteTone = "text-muted",
}: {
  label: string;
  value: string;
  tone?: string;
  note: string | null;
  noteTone?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`num mt-1 truncate text-base font-medium ${tone}`}>{value}</dd>
      {note && <dd className={`num mt-0.5 truncate text-xs ${noteTone}`}>{note}</dd>}
    </div>
  );
}

// Green for gains, red for losses, plain under half a cent.
function pnlTone(value: number | null) {
  if (value == null || Math.abs(value) < 0.005) return "text-ink";
  return value > 0 ? "text-bid" : "text-ask";
}

// What a held position comes to once its market closes.
function settledNote(contract: Contract, side: Side, quantity: number) {
  const resolution = resolutionOf(contract);
  if (!resolution) return "Trading has closed. This position pays out when the market settles.";
  const each = side === "yes" ? resolution.payout : 1 - resolution.payout;
  const outcome = resolution.name ?? `at ${formatCents(resolution.payout)}`;
  return `Resolved ${outcome}. This position pays ${formatMoney(quantity * each)}.`;
}

// A settled outcome in the list: Won in green, Lost in red, or a scalar
// market's price. A market with named sides shows the side that won. A ticket
// badge sits on it while the user still holds the outcome, until it pays out.
function ResultPill({ contract, held, badgeRing }: { contract: Contract; held: string | null; badgeRing: string }) {
  const resolution = resolutionOf(contract)!;
  const named = contract.sideNames != null && resolution.side != null;
  const won = resolution.side === "yes" || named;
  const lost = resolution.side === "no" && !named;
  const text = named
    ? resolution.name
    : resolution.side === "yes"
      ? "Won"
      : resolution.side === "no"
        ? "Lost"
        : `Paid ${formatCents(resolution.payout)}`;
  return (
    <span
      title={held ?? undefined}
      className={`relative flex h-10 w-full items-center justify-center gap-1.5 rounded-lg text-sm font-semibold ${
        won ? "bg-bid/10 text-bid" : lost ? "bg-ask/10 text-ask" : "bg-canvas text-muted"
      }`}
    >
      {held && <HeldBadge ring={badgeRing} />}
      {won && <CircleCheck aria-hidden className="size-4 shrink-0" />}
      {lost && <CircleX aria-hidden className="size-4 shrink-0" />}
      <span className="truncate">{text}</span>
      {named && <span className="sr-only"> won</span>}
      {held && <span className="sr-only">. {held}</span>}
    </span>
  );
}

function TradeButton({
  side,
  price,
  disabled,
  held,
  badgeRing,
  onClick,
}: {
  side: Side;
  price: string;
  disabled: boolean;
  // "You hold 10 YES" when this side is held, which puts a ticket on it.
  held: string | null;
  badgeRing: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(click) => {
        click.stopPropagation();
        onClick();
      }}
      title={held ?? undefined}
      className={`relative flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold disabled:opacity-40 ${ring} ${sideFill[side]}`}
    >
      {held && <HeldBadge ring={badgeRing} />}
      {side === "yes" ? "Yes" : "No"}
      <span className="num">{price}</span>
      {held && <span className="sr-only">. {held}</span>}
    </button>
  );
}

function About({ event, contract, multi }: { event: ListedEvent; contract: Contract; multi: boolean }) {
  const closes = contract.closeTime ?? event.closeTime;
  const step = Math.min(...contract.ticks.map((tick) => tick.step));
  const details: [string, string, boolean?][] = [
    ["Venue", VENUE_LABELS[event.platform]],
    ["Category", event.category.replace(/^./, (letter) => letter.toUpperCase())],
    ["Event", event.eventId, true],
    ["Outcome", contract.id, true],
    ...(event.series ? ([["Series", event.series, true]] as [string, string, boolean][]) : []),
    ["Price step", `${Math.round(step * 1000) / 10}¢`],
  ];

  return (
    <section aria-label="About this market" className="grid gap-10">
      <RulesSection contracts={event.contracts} selectedId={contract.id} multi={multi} />

      <div className="grid gap-10 border-t border-line pt-8 sm:grid-cols-2">
        <div>
          <h2 className="text-lg font-semibold">Timeline and payout</h2>
          <Timeline
            steps={[
              { label: "Market opened", time: event.openTime },
              { label: "Trading closes by", time: closes },
              {
                label: "Expected payout",
                time: event.settleTime,
                fallback: "Shortly after the result is confirmed",
              },
            ]}
          />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Details</h2>
          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            {details.map(([label, value, mono]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className={`truncate text-right text-ink ${mono ? "num text-xs leading-5" : ""}`} title={value}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

// Opens on the outcome selected elsewhere on the page, and can switch to any other.
function RulesSection({ contracts, selectedId, multi }: { contracts: Contract[]; selectedId: string; multi: boolean }) {
  const [shownId, setShownId] = useState(selectedId);
  useEffect(() => setShownId(selectedId), [selectedId]);
  const shown = contracts.find((contract) => contract.id === shownId) ?? contracts[0];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-lg font-semibold">Rules</h2>
        {multi && (
          <Select
            label="Show rules for"
            value={shown.id}
            options={contracts.map((contract) => ({
              value: contract.id,
              label: `${contract.label}${contract.open ? "" : " (closed)"}`,
            }))}
            onChange={setShownId}
            className={`h-8 max-w-full min-w-0 rounded-md border border-line bg-paper pr-2.5 pl-3 text-sm text-ink hover:border-muted sm:max-w-80 ${ring}`}
            align="end"
          />
        )}
      </div>
      <Rules key={shown.id} text={shown.rules} />
    </div>
  );
}

function Rules({ text }: { text: string | null }) {
  const [open, setOpen] = useState(false);
  if (!text) return <p className="mt-2 text-sm text-muted">The venue has not published rules for this outcome.</p>;
  const long = text.length > 320;
  return (
    <div className="mt-2">
      <p className={`text-sm leading-relaxed whitespace-pre-line text-ink/90 ${long && !open ? "line-clamp-4" : ""}`}>
        {text}
      </p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className={`mt-1 rounded-sm text-sm font-medium text-accent hover:underline ${ring}`}
        >
          {open ? "Show less" : "Read full rules"}
        </button>
      )}
    </div>
  );
}

function Timeline({ steps }: { steps: { label: string; time: string | null; fallback?: string }[] }) {
  const now = Date.now();
  return (
    <ol className="mt-3">
      {steps.map((step, index) => {
        const when = Date.parse(step.time ?? "");
        const done = Number.isFinite(when) && when <= now;
        const last = index === steps.length - 1;
        return (
          <li key={step.label} className="relative flex gap-3 pb-4 last:pb-0">
            {!last && <span aria-hidden className="absolute top-3 bottom-0 left-[5px] w-px bg-line" />}
            <span
              aria-hidden
              className={`relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 ${
                done ? "border-ink bg-ink" : "border-line bg-paper"
              }`}
            />
            <div className="min-w-0 text-sm">
              <p className={done ? "text-muted" : "font-medium text-ink"}>
                {step.label}
                <span className="sr-only">{done ? ", done" : ", upcoming"}</span>
              </p>
              <p className="text-muted">
                {Number.isFinite(when) ? `${formatWhen(step.time!)} ET` : (step.fallback ?? "Not announced")}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
