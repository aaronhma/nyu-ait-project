import Link from "next/link";
import type { ReactNode } from "react";
import { HeroBackdrop } from "@/components/hero-backdrop";
import { ScoreLine } from "@/components/live-game";
import { Logo } from "@/components/logo";
import { CornerImage } from "@/components/market-image";
import { Strip } from "@/components/strip";
import { VenueBadge } from "@/components/venue-badge";
import { getCurrentUser } from "@/lib/auth";
import { formatChance, formatVolume } from "@/lib/markets/format";
import { hasScore } from "@/lib/markets/live-model";
import { loadMostTraded, loadPolymarketMostTraded } from "@/lib/markets/load";
import type { ListedEvent } from "@/lib/markets/types";

export const dynamic = "force-dynamic";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const primary = `pressable inline-flex h-11 items-center rounded-md bg-accent px-5 text-sm font-medium text-accent-ink ${ring}`;
const secondary = `pressable inline-flex h-11 items-center rounded-md border border-line bg-paper/80 px-5 text-sm font-medium text-ink backdrop-blur hover:border-muted ${ring}`;

export default async function HomePage() {
  const [user, kalshi, polymarket] = await Promise.all([
    getCurrentUser(),
    // The live markets are a bonus. If an exchange is slow, the page still loads.
    loadMostTraded(10).catch(() => []),
    loadPolymarketMostTraded(10).catch(() => []),
  ]);
  const start = user
    ? { href: "/portfolio", label: "View portfolio" }
    : { href: "/login", label: "Start trading" };

  return (
    <>
      <Hero start={start} kalshi={kalshi} polymarket={polymarket} />
      <Features />
      <Closing start={start} signedIn={user != null} />
    </>
  );
}

type Start = { href: string; label: string };

function Hero({ start, kalshi, polymarket }: { start: Start; kalshi: ListedEvent[]; polymarket: ListedEvent[] }) {
  // The hero fills most of the window below the nav: -mt-6 cancels the
  // layout's padding, and the backdrop breaks out to the full window width.
  // The live markets sit right under the buttons, inside it.
  return (
    <section className="relative isolate -mt-6 flex min-h-[min(46rem,calc(100svh-4rem))] flex-col justify-center gap-12 py-14 sm:gap-14 sm:py-16">
      <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2">
        <HeroBackdrop />
      </div>
      {/* The soft glow behind the words reaches past them only where the page
          has the margin for it, so it never makes a phone's page wider. */}
      <div className="relative mx-auto max-w-2xl text-center before:absolute before:-inset-x-4 before:-inset-y-8 before:-z-10 before:rounded-full before:bg-canvas/70 before:blur-2xl md:before:-inset-x-10">
        <p className="text-xs font-medium tracking-widest text-muted uppercase">Milestone 3 - November 15, 2026</p>
        {/* The negative margins close up the clear space under the wordmark. */}
        <h1 className="mt-4 sm:mt-3">
          <Logo height={96} eager className="mx-auto -mb-2 h-16 sm:-mb-4 sm:h-24" />
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-balance text-muted">
          The world's best prediction market trading terminal. Search Kalshi and Polymarket on one platform with live order books, watchlists, price alerts, paper trading, and more.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href={start.href} className={primary}>
            {start.label}
          </Link>
          <Link href="/markets" className={secondary}>
            Browse markets
          </Link>
        </div>
      </div>
      {kalshi.length + polymarket.length > 0 && <Trending kalshi={kalshi} polymarket={polymarket} />}
    </section>
  );
}

// Both exchanges' busiest markets, in a row as wide as the window that
// scrolls sideways. The busiest of each meet where the row starts: Kalshi's
// leads from near the left and runs on to the right, and Polymarket US's
// shows past it at the window's edge and runs out of sight to the left,
// quieter the farther it goes.
function Trending({ kalshi, polymarket }: { kalshi: ListedEvent[]; polymarket: ListedEvent[] }) {
  return (
    <Strip
      heading={
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <span aria-hidden className="size-1.5 rounded-full bg-bid motion-safe:animate-pulse" />
          Most traded right now
        </h2>
      }
      before={polymarket.length > 0 && [...polymarket].reverse().map((event) => <TrendingCard key={event.eventId} event={event} />)}
    >
      {kalshi.map((event) => (
        <TrendingCard key={event.eventId} event={event} />
      ))}
    </Strip>
  );
}

function TrendingCard({ event }: { event: ListedEvent }) {
  return (
    <li className="w-70 shrink-0 snap-start">
      {/* --card is the card's color, hovered or not, so the frosted
          title matches it exactly. */}
      <Link
        href={event.href}
        prefetch={false}
        className={`group relative isolate flex h-full flex-col overflow-hidden rounded-xl border border-line bg-(--card) p-5 [--card:var(--color-paper)] hover:[--card:color-mix(in_srgb,var(--color-canvas)_40%,var(--color-paper))] ${ring} focus-visible:-outline-offset-2`}
      >
        <CornerImage
          pictures={cornerPictures(event)}
          categoryKey={event.categoryKey}
          className="-top-4 -right-4 size-28"
        />
        <div className="flex items-center gap-2 text-xs text-muted">
          <VenueBadge platform={event.platform} short />
          {/* A game underway shows its score in the category's place, as on the board. */}
          {hasScore(event.game?.score) ? (
            // Frosted like the title, since the team art sits behind it.
            <ScoreLine
              score={event.game.score}
              className="min-w-0 rounded-md bg-[color-mix(in_srgb,var(--card)_55%,transparent)] px-1.5 py-0.5 backdrop-blur-md"
            />
          ) : (
            <span className="truncate capitalize">{event.category}</span>
          )}
        </div>
        {/* As wide as its text, so only a title long enough to reach the
            picture frosts the part behind it. */}
        <div className="mt-3 min-h-10">
          <p className="-mx-1.5 line-clamp-2 w-fit max-w-[calc(100%+0.75rem)] rounded-md bg-[color-mix(in_srgb,var(--card)_55%,transparent)] px-1.5 leading-5 font-medium backdrop-blur-md group-hover:underline group-hover:underline-offset-4">
            {event.title}
          </p>
        </div>
        <div className="mt-auto flex items-end justify-between gap-4 pt-5">
          <div className="min-w-0">
            <p className="truncate text-xs text-muted">{event.subtitle}</p>
            <p className="num mt-0.5 text-2xl font-medium">{formatChance(event.chance)}</p>
          </div>
          {/* Polymarket US publishes no volume figures. */}
          {event.volume != null && (
            <p className="num shrink-0 text-xs text-muted">{formatVolume(event.volume)} 24h vol</p>
          )}
        </div>
        <span aria-hidden className="mt-3 block h-1 overflow-hidden rounded-full bg-line">
          <span
            className="block h-full rounded-full bg-accent"
            style={{ width: `${Math.round((event.chance ?? 0) * 100)}%` }}
          />
        </span>
      </Link>
    </li>
  );
}

// What the terminal does, set out like one of its own tables: a name, and
// what it means for the person trading.
const FEATURES = [
  [
    "Polytrading",
    "One platform to make trades on Kalshi and Polymarket securely and instantly with market and limit order support.",
  ],
  [
    "Order books and charts",
    "Each market opens with its live order book, candlesticks and price history. For games, the score updates next to the odds.",
  ],
  [
    "Paper trading",
    "Every account starts with $10,000 in simulated cash. Market and limit orders fill at the exchanges' live prices, with their fees taken out.",
  ],
  [
    "Watchlists",
    "Create watchlists to save events you want to keep an eye on, but don't want to trade just yet.",
  ],
  [
    "Price alerts",
    "Pick an outcome and a price. Get notified when the price of an event contract hits your target.",
  ],
  [
    "Portfolio",
    "Positions are valued at the live price. Your record keeps the rest: profit and loss, win rate, and the reasoning you wrote down with each order.",
  ],
];

function Features() {
  return (
    <Section>
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Stays in view beside the list as it scrolls past. */}
        <div className="lg:sticky lg:top-[calc(var(--nav-height)+2.5rem)] lg:self-start">
          <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.05]">
            Loved by traders.
          </h2>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-muted">
            Kalshi and Polymarket each have their own markets, prices and their own exchanges.
            Polytrading puts them side by side, with all the advanced tools that Wall Street traders reach for.
          </p>
        </div>
        <dl className="border-b border-line">
          {FEATURES.map(([name, what]) => (
            <div key={name} className="grid gap-x-8 gap-y-1.5 border-t border-line py-6 sm:grid-cols-[13rem_minmax(0,1fr)]">
              <dt className="text-lg leading-snug font-semibold">{name}</dt>
              <dd className="leading-relaxed text-muted">{what}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Section>
  );
}

function Closing({ start, signedIn }: { start: Start; signedIn: boolean }) {
  return (
    <Section last>
      <div className="flex flex-wrap items-center justify-between gap-8 rounded-xl border border-line bg-paper px-6 py-10 sm:px-10">
        <div className="max-w-xl">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {signedIn ? "Your $10,000 is waiting." : "Your first $10,000 is on us."}
          </h2>
          <p className="mt-2 leading-relaxed text-muted">
            {signedIn
              ? "Find a market you have a view on and put it to the test."
              : "Sign up and place your first paper trade in under a minute."}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href={start.href} className={primary}>
            {start.label}
          </Link>
          <Link href="/markets" className={secondary}>
            Browse markets
          </Link>
        </div>
      </div>
    </Section>
  );
}

// The leading outcome's picture, then the event's own artwork.
function cornerPictures(event: ListedEvent) {
  const lead = event.contracts.find((contract) => contract.id === event.leadId)?.image;
  const pictures = lead ? [lead, ...event.images] : event.images;
  return pictures.filter((picture, index) => pictures.findIndex((other) => other.src === picture.src) === index);
}

// The last section sits close under the one before it, with no rule between.
// The two variants share no padding classes, so neither depends on stylesheet order.
function Section({ children, last = false }: { children: ReactNode; last?: boolean }) {
  return (
    <section className={last ? "pt-4 pb-20 sm:pb-24" : "border-t border-line py-20 sm:py-24"}>{children}</section>
  );
}
