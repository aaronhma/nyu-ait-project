import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WatchlistShell } from "@/components/watchlist-shell";
import { getCurrentUser } from "@/lib/auth";
import { listWatchlists } from "@/lib/watchlists/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Watchlists - Polytrading" };

// Opens the first watchlist, or invites the user to make one.
export default async function WatchlistsPage() {
  if (!(await getCurrentUser())) redirect("/login?next=/watchlists");
  const lists = await listWatchlists();
  if (lists[0]) redirect(`/watchlists/${lists[0].slug}`);

  return (
    <WatchlistShell lists={lists} activeId={null}>
      <h1 className="text-3xl font-semibold tracking-tight">Watchlists</h1>
      <p className="mt-2 max-w-xl text-muted">
        Follow markets you aren&apos;t ready to trade yet, from Kalshi and Polymarket US side by side, with live
        prices and a note on each. Name your first watchlist to get started.
      </p>
      <p className="mt-4 text-sm text-muted">
        Or{" "}
        <Link
          href="/markets"
          className="rounded-sm text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          browse markets
        </Link>{" "}
        first.
      </p>
    </WatchlistShell>
  );
}
