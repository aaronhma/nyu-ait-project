import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventDetail } from "@/components/event-detail";
import { getCurrentUser } from "@/lib/auth";
import { loadGameWithin } from "@/lib/markets/live";
import { loadEvent } from "@/lib/markets/load";
import { getOddsFormat } from "@/lib/odds";
import { loadEventHistory, loadTradingContext } from "@/lib/trading/portfolio";
import { loadEventWatch } from "@/lib/watchlists/store";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ platform: string; eventId: string }>;
  // ?outcome=ID&side=yes opens the ticket on that outcome and side.
  searchParams: Promise<{ outcome?: string; side?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { platform, eventId } = await params;
  const event = await loadEvent(platform, eventId).catch(() => null);
  return { title: `${event ? event.title : "Market"} - Polytrading` };
}

export default async function MarketEventPage({ params, searchParams }: Props) {
  const wanted = await searchParams;
  const { platform, eventId } = await params;
  const event = await loadEvent(platform, eventId).catch(() => "unavailable" as const);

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

  const user = await getCurrentUser();
  const [trading, watch, history, game] = await Promise.all([
    user ? loadTradingContext(event.platform, event.eventId) : null,
    user ? loadEventWatch(event.platform, event.eventId) : null,
    user ? getOddsFormat().then((odds) => loadEventHistory(event, odds)).catch(() => []) : [],
    // A slow feed does not hold up the page. The scoreboard then fills in.
    loadGameWithin(event, 1_500),
  ]);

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
