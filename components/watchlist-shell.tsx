import Link from "next/link";
import type { ReactNode } from "react";
import { CreateWatchlist } from "@/components/watchlist-forms";
import type { WatchlistSummary } from "@/lib/watchlists/store";

// The list of watchlists and the create form, beside the open watchlist.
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
    <section className="grid gap-6 py-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start">
      <aside className="rounded-md border border-line bg-paper">
        <h2 className="border-b border-line px-4 py-3 font-semibold">My watchlists</h2>
        {lists.length > 0 ? (
          <nav aria-label="Watchlists" className="grid gap-0.5 p-2">
            {lists.map((list) => {
              const active = list.id === activeId;
              // The two states share no color classes, so neither depends on stylesheet order.
              return (
                <Link
                  key={list.id}
                  href={`/watchlists/${list.slug}`}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    active ? "bg-canvas font-semibold text-ink" : "text-muted hover:bg-canvas/60 hover:text-ink"
                  }`}
                >
                  <span className="min-w-0 truncate">{list.name}</span>
                  <span className="num text-xs text-muted">{list.count}</span>
                </Link>
              );
            })}
          </nav>
        ) : (
          <p className="px-4 py-3 text-sm text-muted">None yet.</p>
        )}
        <div className="border-t border-line px-4 py-4">
          <CreateWatchlist />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
