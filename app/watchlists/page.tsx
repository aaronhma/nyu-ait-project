import { Bookmark } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CreateWatchlist } from "@/components/watchlist-forms";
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
      <div className="mt-6 rounded-lg border border-dashed border-line px-6 py-14 text-center">
        <span className="mx-auto grid size-11 place-items-center rounded-full bg-accent/10 text-accent">
          <Bookmark aria-hidden className="size-5" />
        </span>
        <h2 className="mt-4 text-lg font-semibold">Start your first watchlist</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          Follow markets you aren&apos;t ready to trade yet, from Kalshi and Polymarket US side by side, with live
          prices and a note on each.
        </p>
        <div className="mt-6">
          <CreateWatchlist autoFocus centered />
        </div>
        <p className="mt-6 text-sm text-muted">
          Or{" "}
          <Link
            href="/markets"
            className="rounded-sm text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            browse markets
          </Link>{" "}
          first.
        </p>
      </div>
    </WatchlistShell>
  );
}
