import "server-only";

import { cache } from "react";
import { loadEvent } from "@/lib/markets/load";
import { categoryKey } from "@/lib/markets/model";
import { marketPath } from "@/lib/markets/query";
import type { Contract, ListedEvent, Picture, Platform } from "@/lib/markets/types";
import { hasSupabaseSecret } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { liveContracts, PLATFORM_OF, saveMarket, VENUE_OF, type MarketRef } from "@/lib/trading/paper";
import { round4 } from "@/lib/trading/pricing";
import { checkName, MAX_NOTE, slugify, uniqueSlug } from "./slug";

// Everything here reads and writes with the signed-in user's session, so row
// level security keeps each user to their own watchlists. The one exception is
// the shared markets table, which saveMarket writes with the secret key.

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type WatchlistSummary = { id: string; name: string; slug: string; count: number };

// One contract on a watchlist, with its latest YES quote.
export type WatchlistRow = {
  marketId: string;
  // The exchange's id for the contract: a Kalshi ticker or a Polymarket US slug.
  contractId: string;
  platform: Platform;
  title: string;
  outcome: string | null;
  href: string;
  // The outcome's picture, else the event's artwork. Empty shows the category's icon.
  images: Picture[];
  categoryKey: ListedEvent["categoryKey"];
  yesBid: number | null;
  yesAsk: number | null;
  last: number | null;
  // How far the last price has moved in a day, where the venue says.
  change: number | null;
  open: boolean;
  closeTime: string | null;
  note: string | null;
};

export type Quote = Pick<WatchlistRow, "marketId" | "yesBid" | "yesAsk" | "last" | "change" | "open" | "closeTime">;

type Result<T> = T | { error: string };

type StoredMarket = MarketRef & {
  title: string;
  outcome: string | null;
  category: string | null;
  status: string;
  close_time: string | null;
  yes_bid: number | null;
  yes_ask: number | null;
  last_price: number | null;
};
const MARKET = "market:markets(id, venue, ticker, event_ticker, title, outcome, category, status, close_time, yes_bid, yes_ask, last_price)";

const SETUP = "Adding markets needs SUPABASE_SECRET_KEY in .env.local.";
const MISSING = "This watchlist no longer exists.";

// Oldest first, so /watchlists opens the first one made. Asked once per
// request: a page and its title both want the list.
export const listWatchlists = cache(async (): Promise<WatchlistSummary[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("watchlists")
    .select("id, name, slug, items:watchlist_items(count)")
    .order("created_at")
    .overrideTypes<{ id: string; name: string; slug: string; items: { count: number }[] }[], { merge: false }>();
  return (data ?? []).map(({ items, ...list }) => ({ ...list, count: items[0]?.count ?? 0 }));
});

export async function watchlistExists(id: string) {
  if (!UUID.test(id)) return false;
  const supabase = await createClient();
  const { data } = await supabase.from("watchlists").select("id").eq("id", id).maybeSingle();
  return data != null;
}

type StoredItem = { note: string | null; market: StoredMarket };

// The watchlist's contracts in the order they were added, priced live where
// the exchange answers and from the last saved quote where it does not.
export async function loadRows(watchlistId: string): Promise<WatchlistRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("watchlist_items")
    .select(`note, ${MARKET}`)
    .eq("watchlist_id", watchlistId)
    .order("added_at")
    .overrideTypes<StoredItem[], { merge: false }>();
  return priced(data ?? []);
}

// The same rows, found by the watchlist's slug. A page knows the slug from its
// URL, so it can ask for the rows while it looks the watchlist up, not after.
export async function loadRowsBySlug(slug: string): Promise<WatchlistRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("watchlist_items")
    .select(`note, ${MARKET}, watchlist:watchlists!inner(slug)`)
    .eq("watchlist.slug", slug)
    .order("added_at")
    .overrideTypes<StoredItem[], { merge: false }>();
  return priced(data ?? []);
}

// Every watchlist, and the rows of the one `choose` picks, for the dashboard.
// The lists arrive with their items, so this is one round trip to the
// database where listing them and then loading one's rows would be two.
export async function loadChosenWatchlist(
  choose: (lists: WatchlistSummary[]) => Promise<WatchlistSummary | null>,
): Promise<{ lists: WatchlistSummary[]; active: WatchlistSummary | null; rows: WatchlistRow[] }> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("watchlists")
    .select(`id, name, slug, items:watchlist_items(note, added_at, ${MARKET})`)
    .order("created_at")
    .overrideTypes<
      { id: string; name: string; slug: string; items: (StoredItem & { added_at: string })[] }[],
      { merge: false }
    >();
  const found = data ?? [];
  const lists = found.map(({ items, ...list }) => ({ ...list, count: items.length }));
  const active = await choose(lists);
  const items = found.find((list) => list.id === active?.id)?.items ?? [];
  // In the order they were added, as on the watchlist's own page.
  const ordered = [...items].sort((left, right) => Date.parse(left.added_at) - Date.parse(right.added_at));
  return { lists, active, rows: await priced(ordered) };
}

async function priced(items: StoredItem[]): Promise<WatchlistRow[]> {
  const live = await liveContracts(items.map((item) => item.market));

  return items.map(({ note, market }) => {
    const found = live.get(market.id);
    const platform = PLATFORM_OF[market.venue];
    return {
      marketId: market.id,
      contractId: market.ticker,
      platform,
      title: market.title,
      outcome: outcomeOf(market.title, market.outcome),
      href: marketPath(platform, market.event_ticker),
      images: found?.images ?? [],
      categoryKey: found?.categoryKey ?? categoryKey(market.category),
      note,
      ...(found
        ? quoteOf(found.contract)
        : {
            yesBid: market.yes_bid,
            yesAsk: market.yes_ask,
            last: market.last_price,
            change: null,
            open: market.status === "open",
            closeTime: market.close_time,
          }),
    };
  });
}

// Which of the user's watchlists hold which contracts of one event, for the
// watch buttons on the event page.
export type EventWatch = {
  lists: { id: string; name: string }[];
  items: { watchlistId: string; contractId: string; marketId: string }[];
};

export async function loadEventWatch(platform: Platform, eventId: string): Promise<EventWatch> {
  const supabase = await createClient();
  const [lists, items] = await Promise.all([
    listWatchlists(),
    supabase
      .from("watchlist_items")
      .select("watchlist_id, market_id, market:markets!inner(ticker)")
      .eq("market.venue", VENUE_OF[platform])
      .eq("market.event_ticker", eventId)
      .overrideTypes<{ watchlist_id: string; market_id: string; market: { ticker: string } }[], { merge: false }>(),
  ]);
  return {
    lists: lists.map(({ id, name }) => ({ id, name })),
    items: (items.data ?? []).map((item) => ({
      watchlistId: item.watchlist_id,
      contractId: item.market.ticker,
      marketId: item.market_id,
    })),
  };
}

// Every contract on any of the user's watchlists, tagged with its event, so
// the markets board can mark watched events without asking per row.
export type BoardWatch = {
  lists: EventWatch["lists"];
  items: (EventWatch["items"][number] & { platform: Platform; eventId: string })[];
};

export async function loadBoardWatch(): Promise<BoardWatch> {
  const supabase = await createClient();
  const [lists, items] = await Promise.all([
    listWatchlists(),
    supabase
      .from("watchlist_items")
      .select("watchlist_id, market_id, market:markets!inner(venue, ticker, event_ticker)")
      .overrideTypes<
        {
          watchlist_id: string;
          market_id: string;
          market: { venue: MarketRef["venue"]; ticker: string; event_ticker: string };
        }[],
        { merge: false }
      >(),
  ]);
  return {
    lists: lists.map(({ id, name }) => ({ id, name })),
    items: (items.data ?? []).map((item) => ({
      watchlistId: item.watchlist_id,
      contractId: item.market.ticker,
      marketId: item.market_id,
      platform: PLATFORM_OF[item.market.venue],
      eventId: item.market.event_ticker,
    })),
  };
}

export async function createWatchlist(userId: string, rawName: unknown): Promise<Result<{ slug: string }>> {
  const checked = checkName(rawName);
  if ("error" in checked) return checked;
  const supabase = await createClient();
  const slug = uniqueSlug(slugify(checked.name), await takenSlugs());
  const { error } = await supabase.from("watchlists").insert({ user_id: userId, name: checked.name, slug });
  if (error) return { error: error.code === "23505" ? "That name was just taken. Try again." : "Could not create the watchlist." };
  return { slug };
}

// Renaming changes the slug too, so the URL keeps matching the name.
export async function renameWatchlist(id: unknown, rawName: unknown): Promise<Result<{ slug: string }>> {
  if (typeof id !== "string" || !UUID.test(id)) return { error: MISSING };
  const checked = checkName(rawName);
  if ("error" in checked) return checked;
  const supabase = await createClient();
  const { data: current } = await supabase.from("watchlists").select("slug").eq("id", id).maybeSingle<{ slug: string }>();
  if (!current) return { error: MISSING };

  const base = slugify(checked.name);
  const taken = (await takenSlugs()).filter((slug) => slug !== current.slug);
  const slug = uniqueSlug(base, taken);
  const { error } = await supabase.from("watchlists").update({ name: checked.name, slug }).eq("id", id);
  if (error) return { error: error.code === "23505" ? "That name was just taken. Try again." : "Could not rename the watchlist." };
  return { slug };
}

export async function deleteWatchlist(id: unknown): Promise<Result<{ ok: true }>> {
  if (typeof id !== "string" || !UUID.test(id)) return { error: MISSING };
  const supabase = await createClient();
  const { data } = await supabase.from("watchlists").delete().eq("id", id).select("id");
  return data?.length ? { ok: true } : { error: MISSING };
}

// Adds one contract of an event, checked against the exchange first.
export async function addItem(watchlistId: string, input: unknown): Promise<Result<{ row: WatchlistRow }>> {
  if (!hasSupabaseSecret()) return { error: SETUP };
  if (!(await watchlistExists(watchlistId))) return { error: MISSING };
  const { platform, eventId, contractId } = (input ?? {}) as Record<string, unknown>;
  if (typeof platform !== "string" || typeof eventId !== "string" || typeof contractId !== "string") {
    return { error: "Choose a market to add." };
  }

  let event: ListedEvent | null;
  try {
    event = await loadEvent(platform, eventId);
  } catch {
    return { error: "The exchange did not answer. Try again in a moment." };
  }
  const contract = event?.contracts.find((item) => item.id === contractId);
  if (!event || !contract) return { error: "This market is no longer listed." };

  const marketId = await saveMarket(event, contract);
  if (!marketId) return { error: "Could not add the market. Try again." };

  const supabase = await createClient();
  const { error } = await supabase.from("watchlist_items").insert({ watchlist_id: watchlistId, market_id: marketId });
  if (error) return { error: error.code === "23505" ? "Already on this watchlist." : "Could not add the market. Try again." };

  return {
    row: {
      marketId,
      contractId: contract.id,
      platform: event.platform,
      title: event.title,
      outcome: outcomeOf(event.title, contract.label),
      href: event.href,
      images: contract.image ? [contract.image] : event.images,
      categoryKey: event.categoryKey,
      note: null,
      ...quoteOf(contract),
    },
  };
}

export async function saveNote(watchlistId: string, marketId: string, input: unknown): Promise<Result<{ note: string | null }>> {
  const note = (input as { note?: unknown } | null)?.note;
  if (typeof note !== "string" || note.length > MAX_NOTE) {
    return { error: `Keep the note under ${MAX_NOTE} characters.` };
  }
  if (!UUID.test(watchlistId) || !UUID.test(marketId)) return { error: "This market is no longer on the watchlist." };
  const supabase = await createClient();
  const { data } = await supabase
    .from("watchlist_items")
    .update({ note: note.trim() || null })
    .eq("watchlist_id", watchlistId)
    .eq("market_id", marketId)
    .select("note")
    .maybeSingle<{ note: string | null }>();
  return data ? { note: data.note } : { error: "This market is no longer on the watchlist." };
}

export async function removeItem(watchlistId: string, marketId: string): Promise<Result<{ ok: true }>> {
  if (!UUID.test(watchlistId) || !UUID.test(marketId)) return { error: "This market is no longer on the watchlist." };
  const supabase = await createClient();
  const { data } = await supabase
    .from("watchlist_items")
    .delete()
    .eq("watchlist_id", watchlistId)
    .eq("market_id", marketId)
    .select("market_id");
  return data?.length ? { ok: true } : { error: "This market is no longer on the watchlist." };
}

export function quotesOf(rows: WatchlistRow[]): Quote[] {
  return rows.map(({ marketId, yesBid, yesAsk, last, change, open, closeTime }) => ({
    marketId,
    yesBid,
    yesAsk,
    last,
    change,
    open,
    closeTime,
  }));
}

async function takenSlugs() {
  const supabase = await createClient();
  const { data } = await supabase.from("watchlists").select("slug").overrideTypes<{ slug: string }[], { merge: false }>();
  return (data ?? []).map((row) => row.slug);
}

function quoteOf(contract: Contract) {
  return {
    yesBid: contract.yesBid,
    yesAsk: contract.yesAsk,
    last: contract.last,
    change: contract.last != null && contract.previous != null ? round4(contract.last - contract.previous) : null,
    open: contract.open,
    closeTime: contract.closeTime,
  };
}

// The outcome, unless it only repeats the title.
function outcomeOf(title: string, outcome: string | null) {
  return outcome && outcome.toLowerCase() !== title.toLowerCase() ? outcome : null;
}
