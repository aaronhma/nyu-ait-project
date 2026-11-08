import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { HeroBackdrop } from "@/components/hero-backdrop";
import { ScoreLine } from "@/components/live-game";
import { CornerImage } from "@/components/market-image";
import { VenueBadge } from "@/components/venue-badge";
import { getCurrentUser } from "@/lib/auth";
import { formatChance, formatVolume } from "@/lib/markets/format";
import { hasScore } from "@/lib/markets/live-model";
import { loadMostTraded } from "@/lib/markets/load";
import type { ListedEvent } from "@/lib/markets/types";

export const dynamic = "force-dynamic";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const primary = `pressable inline-flex h-11 items-center rounded-md bg-accent px-5 text-sm font-medium text-accent-ink ${ring}`;
const secondary = `pressable inline-flex h-11 items-center rounded-md border border-line bg-paper/80 px-5 text-sm font-medium text-ink backdrop-blur hover:border-muted ${ring}`;

export default async function HomePage() {
  const [user, trending] = await Promise.all([
    getCurrentUser(),
    // The live section is a bonus. If Kalshi is slow, the page still loads.
    loadMostTraded(6).catch(() => []),
  ]);
  const start = user
    ? { href: "/portfolio", label: "View portfolio" }
    : { href: "/login", label: "Start trading" };

  return (
    <>
      <Hero start={start} />
      {trending.length > 0 && <Trending events={trending} />}
      <Closing start={start} signedIn={user != null} />
    </>
  );
}

type Start = { href: string; label: string };

function Hero({ start }: { start: Start }) {
  // The hero fills most of the window below the nav: -mt-6 cancels the
  // layout's padding, and the backdrop breaks out to the full window width.
  return (
    <section className="relative isolate -mt-6 grid min-h-[min(46rem,calc(100svh-4rem))] place-items-center py-20">
      <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2">
        <HeroBackdrop />
      </div>
      <div className="relative max-w-2xl text-center before:absolute before:-inset-x-10 before:-inset-y-8 before:-z-10 before:rounded-full before:bg-canvas/70 before:blur-2xl">
        <p className="text-xs font-medium tracking-widest text-muted uppercase">Milestone 2 - November 8, 2026</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
          Polytrading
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
    </section>
  );
}

function Trending({ events }: { events: ListedEvent[] }) {
  return (
    <Section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Kicker>
            <span aria-hidden className="mr-2 inline-block size-1.5 rounded-full bg-bid motion-safe:animate-pulse" />
            Live
          </Kicker>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Most traded right now</h2>
        </div>
        <Link
          href="/markets"
          className={`group inline-flex items-center gap-1 rounded-sm text-sm font-medium text-accent hover:underline ${ring}`}
        >
          See all markets
          <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
      <ul className="mt-8 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
        {events.map((event) => (
          <li key={`${event.platform}:${event.eventId}`} className="bg-paper">
            {/* --card is the card's color, hovered or not, so the frosted
                title matches it exactly. */}
            <Link
              href={event.href}
              prefetch={false}
              className={`group relative isolate flex h-full flex-col overflow-hidden bg-(--card) p-5 [--card:var(--color-paper)] hover:[--card:color-mix(in_srgb,var(--color-canvas)_40%,var(--color-paper))] ${ring} focus-visible:-outline-offset-2`}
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
                <p className="num shrink-0 text-xs text-muted">{formatVolume(event.volume)} 24h vol</p>
              </div>
              <span aria-hidden className="mt-3 block h-1 overflow-hidden rounded-full bg-line">
                <span
                  className="block h-full rounded-full bg-accent"
                  style={{ width: `${Math.round((event.chance ?? 0) * 100)}%` }}
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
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

function Section({ children, last = false }: { children: ReactNode; last?: boolean }) {
  return <section className={`border-t border-line py-20 sm:py-24 ${last ? "border-t-0 pt-4" : ""}`}>{children}</section>;
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className="flex items-center text-xs font-medium tracking-widest text-muted uppercase">{children}</p>;
}
