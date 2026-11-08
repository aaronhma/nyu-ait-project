import "server-only";

import { formatCents, formatCount, formatOdds, type OddsFormat } from "@/lib/markets/format";
import { chanceOf } from "@/lib/markets/model";
import { marketPath } from "@/lib/markets/query";
import type { Platform } from "@/lib/markets/types";
import { createClient } from "@/lib/supabase/server";
import { liveContracts, PLATFORM_OF, VENUE_OF, type MarketRef } from "./paper";
import { round4, type Action, type Side } from "./pricing";

// Everything here reads with the signed-in user's session, so row level
// security limits each query to the user's own accounts.

type Market = MarketRef & { title: string; outcome: string | null };
const MARKET = "market:markets(id, venue, ticker, event_ticker, title, outcome)";

type OrderStatus = "pending" | "resting" | "partially_filled" | "filled" | "canceled" | "rejected" | "expired";
type StoredOrder = {
  id: string;
  account_id: string;
  action: Action;
  side: Side;
  price: number | null;
  quantity: number;
  filled_quantity: number;
  average_fill_price: number | null;
  time_in_force: string;
  status: OrderStatus;
  thesis: string | null;
  reject_reason: string | null;
  created_at: string;
  market: Market;
};
const ORDER = `id, account_id, action, side, price, quantity, filled_quantity, average_fill_price,
  time_in_force, status, thesis, reject_reason, created_at, ${MARKET}`;
const OPEN: OrderStatus[] = ["pending", "resting", "partially_filled"];

export type PortfolioAccount = { id: string; label: string };

type Listing = { platform: Platform; market: string; href: string };

export type PositionRow = Listing & {
  key: string;
  account: string;
  accountId: string;
  marketId: string;
  side: Side;
  quantity: number;
  average: number;
  mark: number | null;
  value: number;
  pnl: number | null;
};

export type OpenOrderRow = Listing & {
  id: string;
  account: string;
  order: string;
  filled: string;
  timeInForce: string;
  placedAt: string;
};

export type JournalRow = Listing & {
  id: string;
  at: string;
  order: string;
  status: string;
  group: "filled" | "open" | "canceled" | "settled";
  note: string | null;
  // Settlements have no thesis to edit.
  thesis: string | null;
  editable: boolean;
};

export type Portfolio = {
  accounts: PortfolioAccount[];
  accountId: string | null;
  summary: { cash: number; positionsValue: number; unrealized: number; realized: number };
  positions: PositionRow[];
  openOrders: OpenOrderRow[];
  journal: JournalRow[];
};

// `requested` is an account id from the URL; anything else shows all accounts.
export async function loadPortfolio(requested: string | undefined, odds: OddsFormat): Promise<Portfolio> {
  const supabase = await createClient();
  const [accounts, positions, open, history, settlements] = await Promise.all([
    supabase
      .from("accounts")
      .select("id, kind, label, cash, starting_cash")
      .order("created_at")
      .overrideTypes<
        { id: string; kind: string; label: string; cash: number; starting_cash: number | null }[],
        { merge: false }
      >(),
    supabase
      .from("paper_positions")
      .select(`account_id, side, quantity, average_price, ${MARKET}`)
      .overrideTypes<
        { account_id: string; side: Side; quantity: number; average_price: number; market: Market }[],
        { merge: false }
      >(),
    supabase
      .from("orders")
      .select(ORDER)
      .in("status", OPEN)
      .order("created_at", { ascending: false })
      .overrideTypes<StoredOrder[], { merge: false }>(),
    supabase
      .from("orders")
      .select(ORDER)
      .order("created_at", { ascending: false })
      .limit(200)
      .overrideTypes<StoredOrder[], { merge: false }>(),
    supabase
      .from("paper_settlements")
      .select(`id, account_id, side, quantity, price, settled_at, ${MARKET}`)
      .order("settled_at", { ascending: false })
      .limit(200)
      .overrideTypes<
        { id: string; account_id: string; side: Side; quantity: number; price: number; settled_at: string; market: Market }[],
        { merge: false }
      >(),
  ]);

  const allAccounts = accounts.data ?? [];
  const accountId = allAccounts.some((account) => account.id === requested) ? requested! : null;
  const inScope = <T extends { account_id: string }>(rows: T[] | null) =>
    (rows ?? []).filter((row) => accountId == null || row.account_id === accountId);
  const label = new Map(allAccounts.map((account) => [account.id, account.label]));
  const held = inScope(positions.data);
  const contracts = await liveContracts(held.map((position) => position.market));

  const positionRows = held.map((position): PositionRow => {
    const contract = contracts.get(position.market.id)?.contract;
    const yes = contract ? chanceOf(contract) : null;
    const mark = yes == null ? null : position.side === "yes" ? yes : round4(1 - yes);
    return {
      ...listing(position.market),
      key: `${position.account_id}:${position.market.id}:${position.side}`,
      account: label.get(position.account_id) ?? "",
      accountId: position.account_id,
      marketId: position.market.id,
      side: position.side,
      quantity: position.quantity,
      average: position.average_price,
      mark,
      value: position.quantity * (mark ?? position.average_price),
      pnl: mark == null ? null : position.quantity * (mark - position.average_price),
    };
  });

  const scopedAccounts = allAccounts.filter((account) => accountId == null || account.id === accountId);
  // A paper account only changes through trades and payouts, so whatever it
  // has gained beyond the cost of what it still holds is realized.
  const realized = scopedAccounts
    .filter((account) => account.kind === "paper" && account.starting_cash != null)
    .reduce((total, account) => {
      const cost = (positions.data ?? [])
        .filter((position) => position.account_id === account.id)
        .reduce((sum, position) => sum + position.quantity * position.average_price, 0);
      return total + account.cash + cost - account.starting_cash!;
    }, 0);

  return {
    accounts: allAccounts.map(({ id, label }) => ({ id, label })),
    accountId,
    summary: {
      cash: scopedAccounts.reduce((total, account) => total + account.cash, 0),
      positionsValue: positionRows.reduce((total, row) => total + row.value, 0),
      unrealized: positionRows.reduce((total, row) => total + (row.pnl ?? 0), 0),
      realized,
    },
    positions: positionRows,
    openOrders: inScope(open.data).map((order) => ({
      ...listing(order.market),
      id: order.id,
      account: label.get(order.account_id) ?? "",
      order: describeOrder(order, odds),
      filled: `${formatCount(order.filled_quantity)} / ${formatCount(order.quantity)}`,
      timeInForce: order.time_in_force.toUpperCase(),
      placedAt: order.created_at,
    })),
    journal: [
      ...inScope(history.data).map(
        (order): JournalRow => ({
          ...listing(order.market),
          id: order.id,
          at: order.created_at,
          order: describeOrder(order, odds),
          status: STATUS[order.status],
          group: GROUP[order.status],
          note: order.reject_reason,
          thesis: order.thesis,
          editable: true,
        }),
      ),
      ...inScope(settlements.data).map(
        (settlement): JournalRow => ({
          ...listing(settlement.market),
          id: settlement.id,
          at: settlement.settled_at,
          order: `${formatCount(settlement.quantity)} ${settlement.side.toUpperCase()} paid ${formatCents(settlement.price)} each`,
          status: "Settled",
          group: "settled",
          note: null,
          thesis: null,
          editable: false,
        }),
      ),
    ].sort((left, right) => right.at.localeCompare(left.at)),
  };
}

export type TradingContext = {
  account: { id: string; label: string; available: number };
  holdings: { contractId: string; side: Side; quantity: number; average: number }[];
};

// What the order ticket on an event page needs: the paper account, its cash
// not held by resting buys, and what it holds in this event.
export async function loadTradingContext(platform: Platform, eventId: string): Promise<TradingContext | null> {
  const supabase = await createClient();
  const { data: account } = await supabase
    .from("accounts")
    .select("id, label, cash")
    .eq("kind", "paper")
    .eq("status", "active")
    .order("created_at")
    .limit(1)
    .maybeSingle<{ id: string; label: string; cash: number }>();
  if (!account) return null;

  const [resting, held] = await Promise.all([
    supabase
      .from("orders")
      .select("price, quantity, filled_quantity")
      .eq("account_id", account.id)
      .eq("action", "buy")
      .eq("status", "resting")
      .overrideTypes<{ price: number; quantity: number; filled_quantity: number }[], { merge: false }>(),
    supabase
      .from("paper_positions")
      .select("side, quantity, average_price, market:markets!inner(ticker, venue, event_ticker)")
      .eq("account_id", account.id)
      .eq("market.venue", VENUE_OF[platform])
      .eq("market.event_ticker", eventId)
      .overrideTypes<
        { side: Side; quantity: number; average_price: number; market: { ticker: string } }[],
        { merge: false }
      >(),
  ]);
  const reserved = (resting.data ?? []).reduce(
    (total, order) => total + (order.quantity - order.filled_quantity) * order.price,
    0,
  );
  return {
    account: { id: account.id, label: account.label, available: account.cash - reserved },
    holdings: (held.data ?? []).map((position) => ({
      contractId: position.market.ticker,
      side: position.side,
      quantity: position.quantity,
      average: position.average_price,
    })),
  };
}

function listing(market: Market): Listing {
  const platform = PLATFORM_OF[market.venue];
  const outcome = market.outcome && market.outcome !== market.title ? ` — ${market.outcome}` : "";
  return { platform, market: market.title + outcome, href: marketPath(platform, market.event_ticker) };
}

// "Buy 10 YES @ 56¢" once filled, "Buy 10 YES @ 56¢ limit" while it rests.
function describeOrder(order: StoredOrder, odds: OddsFormat) {
  const what = `${order.action === "buy" ? "Buy" : "Sell"} ${formatCount(order.quantity)} ${order.side.toUpperCase()}`;
  if (order.average_fill_price != null) return `${what} @ ${formatOdds(order.average_fill_price, odds)}`;
  if (order.price != null) return `${what} @ ${formatOdds(order.price, odds)} limit`;
  return `${what} at market`;
}

const STATUS: Record<OrderStatus, string> = {
  pending: "Pending",
  resting: "Resting",
  partially_filled: "Partially filled",
  filled: "Filled",
  canceled: "Canceled",
  rejected: "Rejected",
  expired: "Expired",
};

const GROUP: Record<OrderStatus, JournalRow["group"]> = {
  pending: "open",
  resting: "open",
  partially_filled: "filled",
  filled: "filled",
  canceled: "canceled",
  rejected: "canceled",
  expired: "canceled",
};

// The paper account as the accounts page shows it: where its money is, how it
// has done since it started, and what a reset would delete.
export type PaperAccount = {
  id: string;
  label: string;
  startingCash: number;
  cash: number;
  // Cash promised to resting buy orders.
  reserved: number;
  // Open positions at live prices, or at cost where a market did not answer.
  positionsValue: number;
  equity: number;
  pnl: number;
  openedAt: string;
  counts: { positions: number; openOrders: number; orders: number; filled: number; notes: number; settlements: number };
};

export async function loadPaperAccount(odds: OddsFormat): Promise<PaperAccount | null> {
  const supabase = await createClient();
  const { data: account } = await supabase
    .from("accounts")
    .select("id, label, cash, starting_cash, created_at")
    .eq("kind", "paper")
    .order("created_at")
    .limit(1)
    .maybeSingle<{ id: string; label: string; cash: number; starting_cash: number | null; created_at: string }>();
  if (!account) return null;

  const count = (table: "orders" | "paper_settlements") =>
    supabase.from(table).select("id", { count: "exact", head: true }).eq("account_id", account.id);
  const [portfolio, orders, filled, notes, settlements] = await Promise.all([
    loadPortfolio(account.id, odds),
    count("orders"),
    count("orders").eq("status", "filled"),
    count("orders").not("thesis", "is", null),
    count("paper_settlements"),
  ]);
  const { data: resting } = await supabase
    .from("orders")
    .select("price, quantity, filled_quantity")
    .eq("account_id", account.id)
    .eq("action", "buy")
    .eq("status", "resting")
    .overrideTypes<{ price: number; quantity: number; filled_quantity: number }[], { merge: false }>();

  const startingCash = account.starting_cash ?? 10_000;
  const positionsValue = portfolio.summary.positionsValue;
  const equity = account.cash + positionsValue;
  return {
    id: account.id,
    label: account.label,
    startingCash,
    cash: account.cash,
    reserved: (resting ?? []).reduce((total, order) => total + (order.quantity - order.filled_quantity) * order.price, 0),
    positionsValue,
    equity,
    pnl: equity - startingCash,
    openedAt: account.created_at,
    counts: {
      positions: portfolio.positions.length,
      openOrders: portfolio.openOrders.length,
      orders: orders.count ?? 0,
      filled: filled.count ?? 0,
      notes: notes.count ?? 0,
      settlements: settlements.count ?? 0,
    },
  };
}
