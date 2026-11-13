import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventDetail } from "@/components/event-detail";
import { getCurrentUser } from "@/lib/auth";
import { loadGameWithin } from "@/lib/markets/live";
import { loadEvent } from "@/lib/markets/load";
import { isPlatform } from "@/lib/markets/query";
import type { ListedEvent, Platform } from "@/lib/markets/types";
import { getOddsFormat } from "@/lib/odds";
import { loadEventHistory, loadTradingContext } from "@/lib/trading/portfolio";
import { loadEventWatch } from "@/lib/watchlists/store";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ platform: string; eventId: string }>;
  // ?outcome=ID&side=yes opens the ticket on that outcome and side.
  searchParams: Promise<{ outcome?: string; side?: string }>;
};

// The signed-in user's side of an event page: their cash and holdings for the
// order ticket, which watchlists the event is on, and what they have traded
// in it. One round trip to the database, all at once.
async function loadMine(platform: Platform, eventId: string, listed: Promise<ListedEvent | null>) {
  const user = await getCurrentUser();
  if (!user) return { user, trading: null, watch: null, history: [] };
  const [trading, watch, history] = await Promise.all([
    loadTradingContext(platform, eventId),
    loadEventWatch(platform, eventId),
    getOddsFormat()
      .then((odds) => loadEventHistory(platform, eventId, listed, odds))
      .catch(() => []),
  ]);
  return { user, trading, watch, history };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { platform, eventId } = await params;
  const event = await loadEvent(platform, eventId).catch(() => null);
  return { title: `${event ? event.title : "Market"} - Polytrading` };
}

export default async function MarketEventPage({ params, searchParams }: Props) {
  const wanted = await searchParams;
  const { platform, eventId } = await params;
  const loading = loadEvent(platform, eventId);
  // What the page shows of the user's own is asked for while the exchange
  // answers, not after: the URL already says which event it is about.
  const listed = loading.catch(() => null);
  const mine = isPlatform(platform) ? loadMine(platform, eventId, listed) : null;
  // Read below, or not at all when there is no such event.
  mine?.catch(() => {});
  const event = await loading.catch(() => "unavailable" as const);

  if (event === "unavailable") {
    return (
      <section className="py-6">
        <h1 className="text-3xl font-semibold tracking-tight">Market unavailable</h1>
        <p className="mt-3 max-w-md text-muted">The exchange did not answer. Try again in a moment.</p>
        <Link
          href="/markets"
          className="pressable mt-6 inline-flex rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Markets
        </Link>
      </section>
    );
  }

  if (!event) notFound();

  const [first, game] = await Promise.all([
    mine,
    // A slow feed does not hold up the page. The scoreboard then fills in.
    loadGameWithin(event, 400),
  ]);
  // The exchange spells the id its own way. Asked for by any other spelling,
  // the user's rows are looked up again under the one they are saved by.
  const { user, trading, watch, history } =
    first && event.eventId === eventId ? first : await loadMine(event.platform, event.eventId, Promise.resolve(event));

  return (
    <section className="py-6">
      <EventDetail
        initial={event}
        fetchedAt={new Date().toISOString()}
        signedIn={user != null}
        trading={trading}
        watchInitial={watch}
        history={history}
        initialOutcome={event.contracts.some((contract) => contract.id === wanted.outcome) ? wanted.outcome! : null}
        initialSide={wanted.side === "yes" || wanted.side === "no" ? wanted.side : null}
        initialGame={game}
      />
    </section>
  );
}
