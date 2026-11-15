import "server-only";

import { formatAgo, formatCents, formatCount, formatOdds, type OddsFormat } from "@/lib/markets/format";
import { loadEventPictures } from "@/lib/markets/load";
import { categoryKey, chanceOf, type EventPictures } from "@/lib/markets/model";
import { marketPath } from "@/lib/markets/query";
import type { Contract, ListedEvent, Picture, Platform } from "@/lib/markets/types";
import { createClient } from "@/lib/supabase/server";
import { replay, type LedgerEntry } from "./ledger";
import { liveContracts, PLATFORM_OF, syncPaper, VENUE_OF, type MarketRef } from "./paper";
import { round4, type Action, type Side } from "./pricing";

// Everything here reads with the signed-in user's session, so row level
// security limits each query to the user's own accounts.

type Market = MarketRef & { title: string; outcome: string | null; category: string | null };
const MARKET_FIELDS = "id, venue, ticker, event_ticker, title, outcome, category";
const MARKET = `market:markets(${MARKET_FIELDS})`;
// For filtering rows by their market's columns.
const MARKET_INNER = `market:markets!inner(${MARKET_FIELDS})`;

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
  fees: number;
  time_in_force: string;
  status: OrderStatus;
  thesis: string | null;
  reject_reason: string | null;
  created_at: string;
  updated_at: string;
  fills: { executed_at: string }[];
  market: Market;
};
type StoredSettlement = {
  id: string;
  account_id: string;
  side: Side;
  quantity: number;
  price: number;
  settled_at: string;
  market: Market;
};
const ORDER_FIELDS = `id, account_id, action, side, price, quantity, filled_quantity, average_fill_price, fees,
  time_in_force, status, thesis, reject_reason, created_at, updated_at, fills:order_fills(executed_at)`;
const ORDER = `${ORDER_FIELDS}, ${MARKET}`;
const SETTLEMENT_FIELDS = "id, account_id, side, quantity, price, settled_at";
const OPEN: OrderStatus[] = ["pending", "resting", "partially_filled"];
// Profits come from replaying every trade, so this many are read. The feed
// shows the latest of them.
const HISTORY = 1000;
const FEED = 200;

type AccountKind = "paper" | "kalshi" | "polymarket";

// Cash is null for an exchange account, whose money stays at the venue.
export type PortfolioAccount = { id: string; label: string; kind: AccountKind; cash: number | null };

// A market as a row shows it.
export type Listing = {
  platform: Platform;
  title: string;
  // Null where it would only repeat the title.
  outcome: string | null;
  // The event page, with this outcome selected.
  href: string;
  // The outcome's picture, else the event's artwork. Empty shows the category's icon.
  images: Picture[];
  categoryKey: ListedEvent["categoryKey"];
};

export type PositionRow = Listing & {
  key: string;
  account: string;
  accountId: string;
  marketId: string;
  side: Side;
  quantity: number;
  average: number;
  mark: number | null;
  cost: number;
  value: number;
  pnl: number | null;
  // Theses live on orders. A holding shows its latest buy's thesis that has
  // one, else its latest buy's, and editing it edits that order.
  thesis: string | null;
  thesisOrderId: string | null;
};

// A resting order, as the activity feed shows it, with its fill and how long it lasts.
export type OpenOrderRow = ActivityRow & {
  filled: string;
  // Contracts still waiting to fill.
  remaining: number;
  timeInForce: string;
};

export type ActivityKind = "bought" | "sold" | "won" | "lost" | "paid" | "open" | "unfilled";

export type ActivityRow = Listing & {
  id: string;
  kind: ActivityKind;
  // "Bought", "Won", "Canceled", …
  verb: string;
  side: Side;
  // "10 YES at 56¢", "10 NO · resolved YES"
  detail: string;
  // Dollars: paid for a buy, received for a sale or payout, lost on a loss.
  // Null for orders that never filled.
  amount: number | null;
  // What a sale or payout made after fees. Null for buys, unfilled orders, and
  // positions whose opening trades are missing.
  profit: number | null;
  // For the receipt. Null for settlements.
  action: Action | null;
  quantity: number;
  // Per contract: what it filled at, what it paid out, or an order's limit
  // (null for a market order that never filled).
  price: number | null;
  // What the contracts cost, fees included: paid for a buy, or the cost of
  // those sold or settled. Null when unknown or unfilled.
  cost: number | null;
  fees: number;
  account: string;
  at: string;
  ago: string;
  note: string | null;
  // Settlements have no thesis to edit.
  thesis: string | null;
  editable: boolean;
};

// Closing trades (sales and payouts) that made or lost money, and how much
// was traded to get there.
export type TrackRecord = {
  wins: number;
  losses: number;
  best: { profit: number; market: string } | null;
  worst: { profit: number; market: string } | null;
  trades: number;
  volume: number;
  fees: number;
};

export type Portfolio = {
  accounts: PortfolioAccount[];
  accountId: string | null;
  summary: { cash: number; positionsValue: number; unrealized: number; realized: number };
  record: TrackRecord;
  positions: PositionRow[];
  openOrders: OpenOrderRow[];
  activity: ActivityRow[];
};

type Draft<T> = Omit<T, keyof Listing> & { market: Market };

// `requested` is an account id from the URL; anything else shows all accounts.
// Pages that only count rows skip the pictures.
export async function loadPortfolio(
  requested: string | undefined,
  odds: OddsFormat,
  { pictures = true }: { pictures?: boolean } = {},
): Promise<Portfolio> {
  const supabase = await createClient();
  const [accounts, positions, orders, settlements] = await Promise.all([
    supabase
      .from("accounts")
      .select("id, kind, label, cash, starting_cash")
      .order("created_at")
      .overrideTypes<
        { id: string; kind: AccountKind; label: string; cash: number | null; starting_cash: number | null }[],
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
      .order("created_at", { ascending: false })
      .limit(HISTORY)
      .overrideTypes<StoredOrder[], { merge: false }>(),
    supabase
      .from("paper_settlements")
      .select(`${SETTLEMENT_FIELDS}, ${MARKET}`)
      .order("settled_at", { ascending: false })
      .limit(HISTORY)
      .overrideTypes<StoredSettlement[], { merge: false }>(),
  ]);

  const allAccounts = accounts.data ?? [];
  const accountId = allAccounts.some((account) => account.id === requested) ? requested! : null;
  const inScope = <T extends { account_id: string }>(rows: T[] | null) =>
    (rows ?? []).filter((row) => accountId == null || row.account_id === accountId);
  const label = new Map(allAccounts.map((account) => [account.id, account.label]));
  const held = inScope(positions.data);
  const scopedOrders = inScope(orders.data);
  const scopedSettlements = inScope(settlements.data);
  const now = Date.now();

  const filled = filledOrders(scopedOrders);

  const contracts = await liveContracts(held.map((position) => position.market));
  const positionDrafts = held.map((position): Draft<PositionRow> => {
    const mark = markFor(position.side, contracts.get(position.market.id)?.contract);
    const buys = filled
      .filter(
        (order) =>
          order.action === "buy" &&
          order.account_id === position.account_id &&
          order.market.id === position.market.id &&
          order.side === position.side,
      )
      .sort((left, right) => Date.parse(filledAt(right)) - Date.parse(filledAt(left)));
    const noted = buys.find((order) => order.thesis) ?? buys[0];
    return {
      thesis: noted?.thesis ?? null,
      thesisOrderId: noted?.id ?? null,
      market: position.market,
      key: `${position.account_id}:${position.market.id}:${position.side}`,
      account: label.get(position.account_id) ?? "",
      accountId: position.account_id,
      marketId: position.market.id,
      side: position.side,
      quantity: position.quantity,
      average: position.average_price,
      mark,
      cost: position.quantity * position.average_price,
      value: position.quantity * (mark ?? position.average_price),
      pnl: mark == null ? null : position.quantity * (mark - position.average_price),
    };
  });

  const orderDrafts = scopedOrders
    .filter((order) => OPEN.includes(order.status))
    .map(
      (order): Draft<OpenOrderRow> => ({
        ...orderActivity(order, null, odds),
        account: label.get(order.account_id) ?? "",
        ago: formatAgo(order.created_at, now),
        filled: `${formatCount(order.filled_quantity)} / ${formatCount(order.quantity)}`,
        remaining: order.quantity - order.filled_quantity,
        timeInForce: order.time_in_force.toUpperCase(),
      }),
    );

  const activityDrafts = activityOf(scopedOrders, scopedSettlements, label, odds, now);

  const scopedAccounts = allAccounts.filter((account) => accountId == null || account.id === accountId);
  // A paper account only changes through trades and payouts, so whatever it
  // has gained beyond the cost of what it still holds is realized.
  const realizedTotal = scopedAccounts
    .filter((account) => account.kind === "paper" && account.starting_cash != null)
    .reduce((total, account) => {
      const cost = (positions.data ?? [])
        .filter((position) => position.account_id === account.id)
        .reduce((sum, position) => sum + position.quantity * position.average_price, 0);
      return total + (account.cash ?? 0) + cost - account.starting_cash!;
    }, 0);

  const feed = activityDrafts.slice(0, FEED);
  const imagesOf = pictures
    ? await picturesFor([...positionDrafts, ...orderDrafts, ...feed].map((draft) => draft.market))
    : () => [];
  const withListing = <T,>({ market, ...rest }: Draft<T>) =>
    ({ ...rest, ...listing(market, imagesOf(market)) }) as unknown as T;
  const positionRows = positionDrafts.map((draft) => withListing<PositionRow>(draft));

  return {
    accounts: allAccounts.map(({ id, label, kind, cash }) => ({ id, label, kind, cash })),
    accountId,
    summary: {
      cash: scopedAccounts.reduce((total, account) => total + (account.cash ?? 0), 0),
      positionsValue: positionRows.reduce((total, row) => total + row.value, 0),
      unrealized: positionRows.reduce((total, row) => total + (row.pnl ?? 0), 0),
      realized: realizedTotal,
    },
    record: trackRecord(activityDrafts, filled),
    positions: positionRows,
    openOrders: orderDrafts.map((draft) => withListing<OpenOrderRow>(draft)),
    activity: feed.map((draft) => withListing<ActivityRow>(draft)),
  };
}

// The portfolio, once resting orders the market has reached are filled and
// settled markets paid out. Checking for those and reading the book are a
// round trip to the database each, so they run together, and the book is read
// again only when the check changed something.
export async function loadSyncedPortfolio(
  userId: string,
  requested: string | undefined,
  odds: OddsFormat,
  options: { pictures?: boolean } = {},
): Promise<Portfolio> {
  const [changed, portfolio] = await Promise.all([syncPaper(userId), loadPortfolio(requested, odds, options)]);
  return changed ? loadPortfolio(requested, odds, options) : portfolio;
}

// What the nav bar shows on every page: the cash in every account, and what
// they hold at live prices, or at cost where a market did not answer.
export type Balance = { cash: number; positionsValue: number; fetchedAt: string };

// Only the two reads and the quotes, since every page asks for this. Nothing
// is filled or paid out first: a fill or a payout moves money between cash
// and positions, and hardly changes their sum.
export async function loadBalance(): Promise<Balance> {
  // Stamped before the read, so a slow answer never replaces a newer one.
  const fetchedAt = new Date().toISOString();
  const supabase = await createClient();
  const [accounts, positions] = await Promise.all([
    supabase.from("accounts").select("cash").overrideTypes<{ cash: number | null }[], { merge: false }>(),
    supabase
      .from("paper_positions")
      .select("side, quantity, average_price, market:markets(id, venue, ticker, event_ticker)")
      .overrideTypes<{ side: Side; quantity: number; average_price: number; market: MarketRef }[], { merge: false }>(),
  ]);
  // Thrown, so a read that failed never shows as an empty account.
  if (accounts.error || positions.error) throw new Error("balance");

  const contracts = await liveContracts(positions.data.map((position) => position.market));
  return {
    cash: accounts.data.reduce((total, account) => total + (account.cash ?? 0), 0),
    positionsValue: positions.data.reduce((total, position) => {
      const mark = markFor(position.side, contracts.get(position.market.id)?.contract);
      return total + position.quantity * (mark ?? position.average_price);
    }, 0),
    fetchedAt,
  };
}

// What one contract of a position is worth at the live price: the YES price,
// or the rest of the dollar for NO. Null when the exchange did not answer.
function markFor(side: Side, contract: Contract | undefined) {
  const yes = contract ? chanceOf(contract) : null;
  return yes == null ? null : side === "yes" ? yes : round4(1 - yes);
}

function filledOrders(orders: StoredOrder[]) {
  return orders.filter((order) => order.average_fill_price != null && order.filled_quantity > 0);
}

// Every order and payout as a feed row, newest first, with what each sale and
// payout made. Profits come from replaying the trades, so the rows must hold
// every trade of each position they touch.
function activityOf(
  orders: StoredOrder[],
  settlements: StoredSettlement[],
  label: Map<string, string>,
  odds: OddsFormat,
  now: number,
): Draft<ActivityRow>[] {
  const realized = replay([
    ...filledOrders(orders).map(
      (order): LedgerEntry => ({
        kind: "trade",
        key: order.id,
        at: filledAt(order),
        position: `${order.account_id}:${order.market.id}:${order.side}`,
        action: order.action,
        quantity: order.filled_quantity,
        price: order.average_fill_price!,
        fee: order.fees,
      }),
    ),
    ...settlements.map(
      (settlement): LedgerEntry => ({
        kind: "payout",
        key: settlement.id,
        at: settlement.settled_at,
        position: `${settlement.account_id}:${settlement.market.id}:${settlement.side}`,
        quantity: settlement.quantity,
        price: settlement.price,
      }),
    ),
  ]);
  return [
    ...orders.map((order) => orderActivity(order, realized.get(order.id) ?? null, odds)),
    ...settlements.map((settlement) => settlementActivity(settlement, realized.get(settlement.id) ?? null)),
  ]
    .map((draft) => ({ ...draft, account: label.get(draft.account) ?? "", ago: formatAgo(draft.at, now) }))
    .sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
}

// When the order filled. Resting orders fill after they are placed.
function filledAt(order: StoredOrder) {
  return order.fills[0]?.executed_at ?? order.updated_at;
}

// `account` holds the account id until the caller swaps in its label.
function orderActivity(
  order: StoredOrder,
  realized: { cost: number | null; profit: number | null } | null,
  odds: OddsFormat,
): Draft<ActivityRow> {
  const shared = {
    market: order.market,
    id: order.id,
    side: order.side,
    action: order.action,
    account: order.account_id,
    note: order.reject_reason,
    thesis: order.thesis,
    editable: true,
    ago: "",
  };
  const price = order.average_fill_price;
  if (price != null && order.filled_quantity > 0) {
    const gross = order.filled_quantity * price;
    const buy = order.action === "buy";
    return {
      ...shared,
      kind: buy ? "bought" : "sold",
      verb: buy ? "Bought" : "Sold",
      detail: `${formatCount(order.filled_quantity)} ${order.side.toUpperCase()} at ${formatOdds(price, odds)}`,
      amount: buy ? gross + order.fees : gross - order.fees,
      profit: buy ? null : (realized?.profit ?? null),
      quantity: order.filled_quantity,
      price,
      cost: buy ? gross + order.fees : (realized?.cost ?? null),
      fees: order.fees,
      at: filledAt(order),
    };
  }
  const open = OPEN.includes(order.status);
  return {
    ...shared,
    kind: open ? "open" : "unfilled",
    verb: open ? "Resting" : STATUS[order.status],
    detail: describeOrder(order, odds),
    amount: null,
    profit: null,
    quantity: order.quantity,
    price: order.price,
    cost: null,
    fees: 0,
    at: order.created_at,
  };
}

// A payout of 1 per contract is a win, 0 a loss. Anything between is a
// partial payout, which may or may not beat what the contracts cost.
function settlementActivity(
  settlement: StoredSettlement,
  realized: { cost: number | null; profit: number | null } | null,
): Draft<ActivityRow> {
  const side = settlement.side.toUpperCase();
  const other = settlement.side === "yes" ? "NO" : "YES";
  const won = settlement.price >= 1;
  const lost = settlement.price <= 0;
  const payout = settlement.quantity * settlement.price;
  return {
    market: settlement.market,
    id: settlement.id,
    kind: won ? "won" : lost ? "lost" : "paid",
    verb: won ? "Won" : lost ? "Lost" : "Paid out",
    side: settlement.side,
    detail: `${formatCount(settlement.quantity)} ${side} · ${
      won ? `resolved ${side}` : lost ? `resolved ${other}` : `paid ${formatCents(settlement.price)} each`
    }`,
    amount: lost ? (realized?.cost ?? null) : payout,
    profit: realized?.profit ?? null,
    action: null,
    quantity: settlement.quantity,
    price: settlement.price,
    cost: realized?.cost ?? null,
    fees: 0,
    account: settlement.account_id,
    at: settlement.settled_at,
    ago: "",
    note: null,
    thesis: null,
    editable: false,
  };
}

function trackRecord(activity: Draft<ActivityRow>[], filled: StoredOrder[]): TrackRecord {
  const closes = activity.filter((row) => row.profit != null && Math.abs(row.profit) >= 0.005);
  const name = (row: Draft<ActivityRow>) => {
    const { title, outcome } = listing(row.market, []);
    return outcome ? `${title} · ${outcome}` : title;
  };
  const best = closes.reduce<Draft<ActivityRow> | null>((top, row) => (row.profit! > (top?.profit ?? 0) ? row : top), null);
  const worst = closes.reduce<Draft<ActivityRow> | null>((low, row) => (row.profit! < (low?.profit ?? 0) ? row : low), null);
  return {
    wins: closes.filter((row) => row.profit! > 0).length,
    losses: closes.filter((row) => row.profit! < 0).length,
    best: best && { profit: best.profit!, market: name(best) },
    worst: worst && { profit: worst.profit!, market: name(worst) },
    trades: filled.length,
    volume: filled.reduce((total, order) => total + order.filled_quantity * order.average_fill_price!, 0),
    fees: filled.reduce((total, order) => total + order.fees, 0),
  };
}

// One request per event, not per row. A market whose event did not answer
// shows its category's icon.
async function picturesFor(markets: Market[]) {
  const events = new Map<string, Promise<EventPictures | null>>();
  for (const market of markets) {
    const key = `${market.venue}:${market.event_ticker}`;
    if (!events.has(key)) {
      events.set(key, loadEventPictures(PLATFORM_OF[market.venue], market.event_ticker).catch(() => null));
    }
  }
  const found = new Map(await Promise.all([...events].map(async ([key, task]) => [key, await task] as const)));
  return (market: Market): Picture[] => {
    const pictures = found.get(`${market.venue}:${market.event_ticker}`);
    const outcome = pictures?.outcomes[market.ticker];
    return outcome ? [outcome] : (pictures?.images ?? []);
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
  // All three at once. The orders and positions are asked for every account
  // the user owns and narrowed to the paper one here, which saves waiting for
  // its id first.
  const [{ data: account }, resting, held] = await Promise.all([
    supabase
      .from("accounts")
      .select("id, label, cash")
      .eq("kind", "paper")
      .eq("status", "active")
      .order("created_at")
      .limit(1)
      .maybeSingle<{ id: string; label: string; cash: number }>(),
    supabase
      .from("orders")
      .select("account_id, price, quantity, filled_quantity")
      .eq("action", "buy")
      .eq("status", "resting")
      .overrideTypes<{ account_id: string; price: number; quantity: number; filled_quantity: number }[], { merge: false }>(),
    supabase
      .from("paper_positions")
      .select("account_id, side, quantity, average_price, market:markets!inner(ticker, venue, event_ticker)")
      .eq("market.venue", VENUE_OF[platform])
      .eq("market.event_ticker", eventId)
      .overrideTypes<
        { account_id: string; side: Side; quantity: number; average_price: number; market: { ticker: string } }[],
        { merge: false }
      >(),
  ]);
  if (!account) return null;
  const own = <T extends { account_id: string }>(rows: T[] | null) =>
    (rows ?? []).filter((row) => row.account_id === account.id);

  const reserved = own(resting.data).reduce(
    (total, order) => total + (order.quantity - order.filled_quantity) * order.price,
    0,
  );
  return {
    account: { id: account.id, label: account.label, available: account.cash - reserved },
    holdings: own(held.data).map((position) => ({
      contractId: position.market.ticker,
      side: position.side,
      quantity: position.quantity,
      average: position.average_price,
    })),
  };
}

// A row of an event page's history: an activity row, with the outcome it was in.
export type HistoryRow = ActivityRow & { contractId: string };

// Every order and payout the user has had in one event, across their
// accounts, newest first. Pictures come from the event, which may still be
// loading: the database is asked meanwhile, not after.
export async function loadEventHistory(
  platform: Platform,
  eventId: string,
  loading: Promise<ListedEvent | null>,
  odds: OddsFormat,
): Promise<HistoryRow[]> {
  const supabase = await createClient();
  const venue = VENUE_OF[platform];
  const [event, accounts, orders, settlements] = await Promise.all([
    loading,
    supabase.from("accounts").select("id, label").overrideTypes<{ id: string; label: string }[], { merge: false }>(),
    supabase
      .from("orders")
      .select(`${ORDER_FIELDS}, ${MARKET_INNER}`)
      .eq("market.venue", venue)
      .eq("market.event_ticker", eventId)
      .order("created_at", { ascending: false })
      .limit(HISTORY)
      .overrideTypes<StoredOrder[], { merge: false }>(),
    supabase
      .from("paper_settlements")
      .select(`${SETTLEMENT_FIELDS}, ${MARKET_INNER}`)
      .eq("market.venue", venue)
      .eq("market.event_ticker", eventId)
      .order("settled_at", { ascending: false })
      .limit(HISTORY)
      .overrideTypes<StoredSettlement[], { merge: false }>(),
  ]);
  if (!event) return [];

  const label = new Map((accounts.data ?? []).map((account) => [account.id, account.label]));
  const pictures = new Map(event.contracts.map((contract) => [contract.id, contract.image]));
  return activityOf(orders.data ?? [], settlements.data ?? [], label, odds, Date.now()).map(({ market, ...rest }) => {
    const outcome = pictures.get(market.ticker);
    return {
      ...rest,
      ...listing(market, outcome ? [outcome] : event.images),
      contractId: market.ticker,
    };
  });
}

// Everything the user holds, tagged with its event, so the markets board can
// mark held outcomes without asking per row.
export type BoardHolding = TradingContext["holdings"][number] & { platform: Platform; eventId: string };

export async function loadBoardHoldings(): Promise<BoardHolding[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("paper_positions")
    .select("side, quantity, average_price, market:markets!inner(venue, ticker, event_ticker)")
    .gt("quantity", 0)
    .overrideTypes<
      {
        side: Side;
        quantity: number;
        average_price: number;
        market: { venue: MarketRef["venue"]; ticker: string; event_ticker: string };
      }[],
      { merge: false }
    >();
  return (data ?? []).map((position) => ({
    platform: PLATFORM_OF[position.market.venue],
    eventId: position.market.event_ticker,
    contractId: position.market.ticker,
    side: position.side,
    quantity: position.quantity,
    average: position.average_price,
  }));
}

function listing(market: Market, images: Picture[]): Listing {
  const platform = PLATFORM_OF[market.venue];
  return {
    platform,
    title: market.title,
    outcome: market.outcome && market.outcome !== market.title ? market.outcome : null,
    href: `${marketPath(platform, market.event_ticker)}?${new URLSearchParams({ outcome: market.ticker })}`,
    images,
    categoryKey: categoryKey(market.category),
  };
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

// Resting orders the market has reached are filled first, and settled markets
// paid out, so the numbers are current. That check runs while the account is
// looked up, and everything about the account is then read at once: two round
// trips to the database, where reading one thing after another took four.
export async function loadPaperAccount(userId: string, odds: OddsFormat): Promise<PaperAccount | null> {
  const supabase = await createClient();
  const [, { data: found }] = await Promise.all([
    syncPaper(userId),
    supabase
      .from("accounts")
      .select("id")
      .eq("kind", "paper")
      .order("created_at")
      .limit(1)
      .maybeSingle<{ id: string }>(),
  ]);
  if (!found) return null;

  const count = (table: "orders" | "paper_settlements") =>
    supabase.from(table).select("id", { count: "exact", head: true }).eq("account_id", found.id);
  // The account itself is read here, after the check, which can change its cash.
  const [{ data: account }, portfolio, orders, filled, notes, settlements, { data: resting }] = await Promise.all([
    supabase
      .from("accounts")
      .select("id, label, cash, starting_cash, created_at")
      .eq("id", found.id)
      .maybeSingle<{ id: string; label: string; cash: number; starting_cash: number | null; created_at: string }>(),
    loadPortfolio(found.id, odds, { pictures: false }),
    count("orders"),
    count("orders").eq("status", "filled"),
    count("orders").not("thesis", "is", null),
    count("paper_settlements"),
    supabase
      .from("orders")
      .select("price, quantity, filled_quantity")
      .eq("account_id", found.id)
      .eq("action", "buy")
      .eq("status", "resting")
      .overrideTypes<{ price: number; quantity: number; filled_quantity: number }[], { merge: false }>(),
  ]);
  if (!account) return null;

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
