"use client";

import { Bookmark, ListPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, MenuCheckboxItem, MenuItem, MenuSeparator } from "@/components/menu";
import type { ListedEvent } from "@/lib/markets/types";
import type { EventWatch, WatchlistRow } from "@/lib/watchlists/store";

type Item = EventWatch["items"][number];

// Which watchlists hold which contracts of this event, and adding or removing
// one with the same fetch() routes the watchlist page uses.
export function useEventWatch(event: ListedEvent, initial: EventWatch | null) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(initial?.items ?? []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setItems(initial?.items ?? []);
  }, [initial]);

  async function toggle(watchlistId: string, contractId: string) {
    const key = `${watchlistId}:${contractId}`;
    const held = items.find((item) => item.watchlistId === watchlistId && item.contractId === contractId);
    setBusy(key);
    setError(null);
    const api = `/api/watchlists/${watchlistId}/items`;
    const response = await fetch(
      held ? `${api}/${held.marketId}` : api,
      held
        ? { method: "DELETE" }
        : {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ platform: event.platform, eventId: event.eventId, contractId }),
          },
    ).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { error?: string; row?: WatchlistRow } | null;
    setBusy(null);

    if (!response?.ok || !body || body.error) {
      setError(body?.error ?? "Could not reach the server. Try again.");
      router.refresh(); // show what is really saved
      return;
    }
    setItems((current) =>
      held
        ? current.filter((item) => item !== held)
        : [...current, { watchlistId, contractId, marketId: body.row!.marketId }],
    );
  }

  return { lists: initial?.lists ?? [], items, busy, error, toggle };
}

// A bookmark button for one contract, with a checkbox per watchlist.
export function WatchMenu({
  contract,
  watch,
  labeled = false,
  compact = false,
}: {
  contract: { id: string; label: string };
  watch: ReturnType<typeof useEventWatch>;
  // A wider button that says "Watch" or "Watching" beside the icon.
  labeled?: boolean;
  // With `labeled`: square on phones, the words kept for screen readers.
  compact?: boolean;
}) {
  const router = useRouter();
  const on = watch.lists.filter((list) =>
    watch.items.some((item) => item.watchlistId === list.id && item.contractId === contract.id),
  );
  const watched = on.length > 0;

  return (
    <Menu
      floating
      label={
        watched
          ? `${contract.label}: on ${on.map((list) => list.name).join(", ")}. Change watchlists`
          : `Add ${contract.label} to a watchlist`
      }
      trigger={
        <>
          <Bookmark aria-hidden className={`size-4 ${watched ? "fill-current" : ""}`} />
          {labeled && (
            <span className={`text-sm font-medium ${compact ? "max-sm:sr-only" : ""}`}>
              {watched ? "Watching" : "Watch"}
            </span>
          )}
        </>
      }
      triggerClassName={`${
        labeled
          ? `flex h-9 items-center justify-center gap-2 px-3 ${compact ? "max-sm:w-9 max-sm:px-0" : ""}`
          : "grid size-7 place-items-center"
      } rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        watched ? "border-accent text-accent" : "border-line text-muted hover:border-accent"
      }`}
    >
      <p className="px-3 pt-2 pb-1 text-xs font-medium tracking-wide text-muted uppercase">Watchlists</p>
      {watch.lists.length === 0 && <p className="px-3 py-2 text-sm text-muted">You have none yet.</p>}
      <div className="max-h-64 overflow-y-auto">
        {watch.lists.map((list) => (
          <MenuCheckboxItem
            key={list.id}
            checked={on.includes(list)}
            disabled={watch.busy != null}
            onSelect={() => void watch.toggle(list.id, contract.id)}
          >
            {list.name}
          </MenuCheckboxItem>
        ))}
      </div>
      {watch.error && (
        <p role="alert" className="px-3 py-2 text-xs text-ask">
          {watch.error}
        </p>
      )}
      <MenuSeparator />
      <MenuItem icon={ListPlus} onSelect={() => router.push("/watchlists")}>
        {watch.lists.length === 0 ? "Create a watchlist" : "Manage watchlists"}
      </MenuItem>
    </Menu>
  );
}
