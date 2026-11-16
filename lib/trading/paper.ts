import "server-only";

import { formatOdds, limitUnit, type OddsFormat } from "@/lib/markets/format";
import { loadEvent } from "@/lib/markets/load";
import type { Contract, ListedEvent, Picture, Platform } from "@/lib/markets/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseSecret } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { fillPrice, isOnTick, reaches, tradingFee, type Action, type Side } from "./pricing";

// Paper trades fill against live exchange quotes, which only the server sees.
// The money moves inside database functions that only the secret key may call
// (see supabase/migrations/20261107120000_paper_trading.sql).

export type TradeResult = { ok: true; message: string } | { error: string };

export type MarketRef = { id: string; venue: Venue; ticker: string; event_ticker: string };
type Venue = "kalshi" | "polymarket";
type RestingOrder = { id: string; action: Action; side: Side; price: number; quantity: number; market: MarketRef };

export const PLATFORM_OF: Record<Venue, Platform> = { kalshi: "kalshi", polymarket: "polymarketus" };
export const VENUE_OF: Record<Platform, Venue> = { kalshi: "kalshi", polymarketus: "polymarket" };

export const MAX_CONTRACTS = 100_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SETUP =
  "Paper trading needs SUPABASE_SECRET_KEY in .env.local and the paper trading migration run in Supabase.";
const DATABASE_ERRORS: Record<string, string> = {
  insufficient_cash: "Not enough cash. Resting buy orders hold cash until they fill or are canceled.",
  insufficient_position:
    "You can't sell more contracts than you hold. Resting sell orders hold contracts too.",
  paper_account_unavailable: "Trade from your own paper account.",
};

export type OrderRequest = {
  accountId: string;
  platform: string;
  eventId: string;
  contractId: string;
  action: Action;
  side: Side;
  type: "market" | "limit";
  limitPrice: number | null;
  quantity: number;
  timeInForce: "gtc" | "ioc";
  thesis: string;
  clientOrderId: string;
};

export async function placePaperOrder(userId: string, input: unknown, odds: OddsFormat): Promise<TradeResult> {
  if (!hasSupabaseSecret()) return { error: SETUP };
  const request = parseOrderRequest(input);
  if (typeof request === "string") return { error: request };

  const found = await findContract(request.platform, request.eventId, request.contractId);
  if ("error" in found) return found;
  const { event, contract } = found;
  if (!contract.open) return { error: "This market is closed for trading." };

  const limit = request.type === "limit" ? request.limitPrice : null;
  if (limit != null && !isOnTick(contract.ticks, limit)) {
    return { error: `${formatOdds(limit, limitUnit(odds))} is not a price this market trades at.` };
  }

  const now = fillPrice(contract, request.action, request.side);
  const fillsNow = limit == null ? now != null : reaches(request.action, now, limit);
  if (!fillsNow && (limit == null || request.timeInForce === "ioc")) {
    return { error: noFillMessage(request.action, request.side, now, limit, odds) };
  }

  const price = fillsNow ? now! : limit!;
  const marketId = await saveMarket(event, contract);
  if (!marketId) return { error: "The order could not be placed. Try again." };
  const error = await placeOrder({
    userId,
    accountId: request.accountId,
    marketId,
    clientOrderId: request.clientOrderId,
    action: request.action,
    side: request.side,
    type: request.type,
    limitPrice: limit,
    quantity: request.quantity,
    timeInForce: request.type === "market" ? "ioc" : request.timeInForce,
    thesis: request.thesis,
    fillPrice: fillsNow ? price : null,
    fee: tradingFee(event.platform, request.quantity, price, !fillsNow),
  });
  if (error) return { error };

  const what = `${request.quantity} ${request.side.toUpperCase()}`;
  return {
    ok: true,
    message: fillsNow
      ? `${request.action === "buy" ? "Bought" : "Sold"} ${what} at ${formatOdds(price, odds)}.`
      : `Your order to ${request.action} ${what} at ${formatOdds(price, odds)} is resting. It fills once the market gets there.`,
  };
}

// Sells a whole position at the market, replacing any resting sells on it.
export async function closePaperPosition(userId: string, input: unknown, odds: OddsFormat): Promise<TradeResult> {
  if (!hasSupabaseSecret()) return { error: SETUP };
  const { accountId, marketId, side } = (input ?? {}) as Record<string, unknown>;
  if (typeof accountId !== "string" || typeof marketId !== "string" || !UUID.test(accountId) || !UUID.test(marketId)) {
    return { error: "This position is already closed." };
  }
  if (side !== "yes" && side !== "no") return { error: "This position is already closed." };

  const supabase = await createClient();
  const { data: position } = await supabase
    .from("paper_positions")
    .select("quantity, market:markets(id, venue, ticker, event_ticker)")
    .eq("account_id", accountId)
    .eq("market_id", marketId)
    .eq("side", side)
    .maybeSingle<{ quantity: number; market: MarketRef }>();
  if (!position) return { error: "This position is already closed." };

  const { market, quantity } = position;
  const found = await findContract(PLATFORM_OF[market.venue], market.event_ticker, market.ticker);
  if ("error" in found) return found;
  if (!found.contract.open) {
    return { error: "This market is closed, so the position can't be sold. It pays out when the market settles." };
  }
  const price = fillPrice(found.contract, "sell", side);
  if (price == null) return { error: noFillMessage("sell", side, null, null, odds) };

  const error = await placeOrder({
    userId,
    accountId,
    marketId,
    clientOrderId: crypto.randomUUID(),
    action: "sell",
    side,
    type: "market",
    limitPrice: null,
    quantity,
    timeInForce: "ioc",
    thesis: "",
    fillPrice: price,
    fee: tradingFee(found.event.platform, quantity, price, false),
    cancelRestingSells: true,
  });
  return error ? { error } : { ok: true, message: `Sold ${quantity} ${side.toUpperCase()} at ${formatOdds(price, odds)}.` };
}

export async function cancelPaperOrder(userId: string, orderId: unknown): Promise<TradeResult> {
  if (!hasSupabaseSecret()) return { error: SETUP };
  if (typeof orderId !== "string" || !UUID.test(orderId)) return { error: "This order is no longer open." };
  const { data } = await createAdminClient()
    .from("orders")
    .update({ status: "canceled" })
    .eq("id", orderId)
    .eq("user_id", userId)
    .eq("status", "resting")
    .select("id");
  return data?.length ? { ok: true, message: "Order canceled." } : { error: "This order is no longer open." };
}

// Brings the user's paper book up to date with live prices: fills resting
// orders the market has reached, pays out resolved markets, and cancels resting
// orders in markets that closed. Resting orders are checked only when this
// runs, which is whenever the portfolio loads.
// Back to $10,000 with every order, fill, position, payout and journal note
// deleted. The account itself (and its id) stays.
export async function resetPaperAccount(userId: string, accountId: unknown): Promise<TradeResult> {
  if (!hasSupabaseSecret()) return { error: SETUP };
  if (typeof accountId !== "string" || !UUID.test(accountId)) return { error: "Reset your own paper account." };
  const { error } = await createAdminClient().rpc("paper_reset_account", { p_user: userId, p_account: accountId });
  if (!error) return { ok: true, message: "Your paper account is reset to $10,000." };
  if (error.code === "PGRST202") {
    return { error: "Resetting needs the paper reset migration (20261108120000_paper_reset.sql) run in Supabase." };
  }
  if (error.message === "paper_account_unavailable") return { error: "Reset your own paper account." };
  return { error: "The account could not be reset. Try again." };
}

// Resolves to whether anything changed, so a caller that read the book while
// this ran knows to read it again.
export async function syncPaper(userId: string): Promise<boolean> {
  if (!hasSupabaseSecret()) return false;
  const supabase = await createClient();
  const [{ data: resting }, { data: held }] = await Promise.all([
    supabase
      .from("orders")
      .select("id, action, side, price, quantity, market:markets(id, venue, ticker, event_ticker)")
      .eq("user_id", userId)
      .eq("status", "resting")
      .overrideTypes<RestingOrder[], { merge: false }>(),
    supabase
      .from("paper_positions")
      .select("market:markets(id, venue, ticker, event_ticker)")
      .overrideTypes<{ market: MarketRef }[], { merge: false }>(),
  ]);
  const orders = resting ?? [];
  const markets = [...orders, ...(held ?? [])].map((row) => row.market);
  const contracts = await liveContracts(markets);
  const admin = createAdminClient();
  let changed = false;

  for (const [marketId, { contract, platform }] of contracts) {
    const waiting = orders.filter((order) => order.market.id === marketId);
    if (contract.settlement != null) {
      changed = true;
      await admin.rpc("paper_settle_market", { p_market: marketId, p_yes_price: contract.settlement });
    } else if (!contract.open) {
      if (waiting.length === 0) continue;
      changed = true;
      await admin
        .from("orders")
        .update({ status: "canceled", reject_reason: "The market closed." })
        .in("id", waiting.map((order) => order.id))
        .eq("status", "resting");
    } else {
      for (const order of waiting) {
        if (!reaches(order.action, fillPrice(contract, order.action, order.side), order.price)) continue;
        // A resting order fills at its own limit, as a maker.
        const fee = tradingFee(platform, order.quantity, order.price, true);
        changed = true;
        await admin.rpc("paper_fill_resting", { p_order: order.id, p_price: order.price, p_fee: fee });
      }
    }
  }
  return changed;
}

// Live quotes for stored markets, one exchange request per event.
// Markets whose event could not be loaded are left out.
export async function liveContracts(markets: MarketRef[]) {
  const events = new Map<string, Promise<ListedEvent | null>>();
  for (const market of markets) {
    const key = `${market.venue}:${market.event_ticker}`;
    if (!events.has(key)) {
      events.set(key, loadEvent(PLATFORM_OF[market.venue], market.event_ticker).catch(() => null));
    }
  }
  const found = new Map<
    string,
    { contract: Contract; platform: Platform; images: Picture[]; categoryKey: ListedEvent["categoryKey"] }
  >();
  for (const market of markets) {
    const event = await events.get(`${market.venue}:${market.event_ticker}`);
    const contract = event?.contracts.find((item) => item.id === market.ticker);
    if (!event || !contract) continue;
    found.set(market.id, {
      contract,
      platform: event.platform,
      // The outcome's own picture, else the event's artwork.
      images: contract.image ? [contract.image] : event.images,
      categoryKey: event.categoryKey,
    });
  }
  return found;
}

function parseOrderRequest(input: unknown): OrderRequest | string {
  const r = (input ?? {}) as Partial<Record<keyof OrderRequest, unknown>>;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  if (!UUID.test(text(r.accountId)) || !UUID.test(text(r.clientOrderId))) return "Reload the page and try again.";
  if (r.action !== "buy" && r.action !== "sell") return "Choose buy or sell.";
  if (r.side !== "yes" && r.side !== "no") return "Choose YES or NO.";
  if (r.type !== "market" && r.type !== "limit") return "Choose a market or limit order.";
  if (r.timeInForce !== "gtc" && r.timeInForce !== "ioc") return "Choose how long the order lasts.";
  if (typeof r.quantity !== "number" || !Number.isInteger(r.quantity) || r.quantity < 1 || r.quantity > MAX_CONTRACTS) {
    return `Enter a whole number of contracts, up to ${MAX_CONTRACTS.toLocaleString("en-US")}.`;
  }
  const limitPrice = typeof r.limitPrice === "number" && r.limitPrice > 0 && r.limitPrice < 1 ? r.limitPrice : null;
  if (r.type === "limit" && limitPrice == null) return "Enter a limit price between 0¢ and 100¢.";
  if (typeof r.thesis !== "string" || r.thesis.length > 1000) return "Keep the thesis under 1,000 characters.";
  return {
    accountId: text(r.accountId),
    platform: text(r.platform),
    eventId: text(r.eventId),
    contractId: text(r.contractId),
    action: r.action,
    side: r.side,
    type: r.type,
    limitPrice: r.type === "limit" ? limitPrice : null,
    quantity: r.quantity,
    timeInForce: r.timeInForce,
    thesis: r.thesis,
    clientOrderId: text(r.clientOrderId),
  };
}

async function findContract(
  platform: string,
  eventId: string,
  contractId: string,
): Promise<{ event: ListedEvent; contract: Contract } | { error: string }> {
  let event: ListedEvent | null;
  try {
    event = await loadEvent(platform, eventId);
  } catch {
    return { error: "The exchange did not answer. Try again in a moment." };
  }
  const contract = event?.contracts.find((item) => item.id === contractId);
  return event && contract ? { event, contract } : { error: "This market is no longer listed." };
}

function noFillMessage(action: Action, side: Side, now: number | null, limit: number | null, odds: OddsFormat) {
  const label = side.toUpperCase();
  if (now == null) return action === "buy" ? `Nobody is selling ${label} right now.` : `Nobody is buying ${label} right now.`;
  return `Not filled: the best ${label} price is ${formatOdds(now, odds)}, past your ${formatOdds(limit, odds)} limit.`;
}

// Orders, positions and watchlist items point at a row in the shared markets
// table. Users cannot write it, so this uses the secret key. Null on failure.
export async function saveMarket(event: ListedEvent, contract: Contract) {
  const { data, error } = await createAdminClient()
    .from("markets")
    .upsert(
      {
        venue: VENUE_OF[event.platform],
        ticker: contract.id,
        event_ticker: event.eventId,
        series_ticker: event.series,
        title: event.title,
        outcome: contract.label,
        category: event.category,
        status: contract.open ? "open" : "closed",
        close_time: contract.closeTime,
        yes_bid: contract.yesBid,
        yes_ask: contract.yesAsk,
        last_price: contract.last,
        volume_24h: contract.volume,
        open_interest: contract.openInterest,
        quote_updated_at: new Date().toISOString(),
      },
      { onConflict: "venue,ticker" },
    )
    .select("id")
    .single<{ id: string }>();
  return error ? null : data.id;
}

async function placeOrder(order: {
  userId: string;
  accountId: string;
  marketId: string;
  clientOrderId: string;
  action: Action;
  side: Side;
  type: "market" | "limit";
  limitPrice: number | null;
  quantity: number;
  timeInForce: "gtc" | "ioc";
  thesis: string;
  fillPrice: number | null;
  fee: number;
  cancelRestingSells?: boolean;
}) {
  const { error } = await createAdminClient().rpc("paper_place_order", {
    p_user: order.userId,
    p_account: order.accountId,
    p_market: order.marketId,
    p_client_order_id: order.clientOrderId,
    p_action: order.action,
    p_side: order.side,
    p_order_type: order.type,
    p_limit_price: order.limitPrice,
    p_quantity: order.quantity,
    p_time_in_force: order.timeInForce,
    p_thesis: order.thesis,
    p_fill_price: order.fillPrice,
    p_fee: order.fee,
    p_cancel_resting_sells: order.cancelRestingSells ?? false,
  });
  if (!error) return null;
  if (error.code === "23505") return null; // the same submit arrived twice; the first one counts
  if (error.code === "PGRST202") return SETUP; // the migration has not been run
  return DATABASE_ERRORS[error.message] ?? "The order could not be placed. Try again.";
}
