import type { ReactNode } from "react";
import { WatchlistTabs } from "@/components/watchlist-forms";
import type { WatchlistSummary } from "@/lib/watchlists/store";

// The page's title over a tab for each watchlist, and the open one under them.
export function WatchlistShell({
  lists,
  activeId,
  children,
}: {
  lists: WatchlistSummary[];
  activeId: string | null;
  children: ReactNode;
}) {
  return (
    <section className="py-2">
      <h1 className="text-3xl font-semibold tracking-tight">Watchlists</h1>
      <p className="mt-1 text-sm text-muted">Markets you&apos;re following on Kalshi and Polymarket US, at live prices.</p>
      {lists.length > 0 && <WatchlistTabs lists={lists} activeId={activeId} />}
      {children}
    </section>
  );
}
