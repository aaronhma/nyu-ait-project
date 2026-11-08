import { marketPath } from "./query";
import type { Contract, ListedEvent, Tick } from "./types";

type EventDraft = Pick<
  ListedEvent,
  "platform" | "eventId" | "title" | "category" | "series" | "volume" | "contracts"
> & { openTime?: string | null; settleTime?: string | null };

const CENT_TICKS: Tick = { start: 0, end: 1, step: 0.01 };

export function chanceOf({ yesBid, yesAsk, last }: Pick<Contract, "yesBid" | "yesAsk" | "last">) {
  if (last != null && last > 0 && last <= 1) return last;
  if (yesBid != null && yesAsk != null && yesAsk >= yesBid && yesAsk > 0) return (yesBid + yesAsk) / 2;
  return yesBid ?? yesAsk;
}

export function categoryKey(raw: string | null | undefined): ListedEvent["categoryKey"] {
  const value = (raw ?? "").toLowerCase();
  if (/politic|election/.test(value)) return "politics";
  if (/econ|financ|macro/.test(value)) return "economics";
  if (/sport/.test(value)) return "sports";
  if (/crypto/.test(value)) return "crypto";
  if (/culture|entertain/.test(value)) return "culture";
  if (/climate|weather/.test(value)) return "climate";
  return "other";
}

export function matchesQuery(event: ListedEvent, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = [
    event.title,
    event.subtitle ?? "",
    event.category,
    event.series ?? "",
    ...event.contracts.map((contract) => contract.label),
  ]
    .join("\n")
    .toLowerCase();
  // Whole words only, so "fed" does not match "Federico".
  return words.every((word) => {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i").test(hay);
  });
}

export function interleave<T>(left: T[], right: T[]) {
  const rows: T[] = [];
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if (left[index]) rows.push(left[index]);
    if (right[index]) rows.push(right[index]);
  }
  return rows;
}

export function parseKalshiSearch(payload: unknown): ListedEvent[] {
  return asArray(asRecord(payload)?.current_page).flatMap(
    (item) => kalshiEvent(item, "recent_volume") ?? [],
  );
}

export function parseKalshiEvent(payload: unknown): ListedEvent | null {
  const root = asRecord(payload);
  if (!root) return null;
  // Markets come nested in the event, or next to it.
  const event = asRecord(root.event) ?? root;
  const nested = asArray(event.markets);
  const markets = nested.length > 0 ? nested : asArray(root.markets);
  return kalshiEvent({ ...event, markets }, "volume");
}

export function parsePolymarketList(payload: unknown): ListedEvent[] {
  return asArray(asRecord(payload)?.events).flatMap((item) => polymarketEvent(item) ?? []);
}

export function parsePolymarketEvent(payload: unknown): ListedEvent | null {
  const root = asRecord(payload);
  return root ? polymarketEvent(asRecord(root.event) ?? root) : null;
}

// An event with no contracts is not listed.
function summarize(draft: EventDraft): ListedEvent | null {
  if (draft.contracts.length === 0) return null;
  const open = draft.contracts.filter((contract) => contract.open);
  const pool = open.length > 0 ? open : draft.contracts;
  const ranked = byChance(pool);
  // The likeliest outcome, unless it is a near-certain rung on a ladder
  // ("$X or above"), which hides the price people trade.
  const lead = ranked.find((contract) => (chanceOf(contract) ?? 1) < 0.97) ?? ranked[0];
  const summed = pool.reduce((total, contract) => total + (contract.volume ?? 0), 0);

  return {
    platform: draft.platform,
    eventId: draft.eventId,
    title: draft.title,
    category: draft.category,
    categoryKey: categoryKey(draft.category),
    series: draft.series,
    subtitle: lead.label,
    leadId: lead.id,
    yesBid: lead.yesBid,
    yesAsk: lead.yesAsk,
    chance: chanceOf(lead),
    volume: draft.volume != null && draft.volume > 0 ? draft.volume : summed > 0 ? summed : null,
    closeTime: earliest(pool.map((contract) => contract.closeTime)),
    openTime: draft.openTime ?? null,
    settleTime: draft.settleTime ?? null,
    open: open.length > 0,
    href: marketPath(draft.platform, draft.eventId),
    contracts: byChance(draft.contracts),
  };
}

// Likeliest first. Unpriced contracts keep their order at the end.
function byChance(contracts: Contract[]) {
  return [...contracts].sort((left, right) => (chanceOf(right) ?? -1) - (chanceOf(left) ?? -1));
}

// Kalshi's multivariate combos are not single events.
function isCombo(ticker: string) {
  return ticker.toUpperCase().startsWith("KXMVE");
}

function kalshiEvent(value: unknown, volumeKey: "recent_volume" | "volume") {
  const event = asRecord(value);
  if (!event) return null;
  const eventId = str(event.event_ticker);
  const title = str(event.event_title) ?? str(event.title);
  if (!eventId || !title || isCombo(eventId)) return null;
  const markets = asArray(event.markets).map(asRecord);

  return summarize({
    platform: "kalshi",
    eventId,
    title,
    category: str(event.category) ?? "Other",
    series: str(event.series_ticker),
    volume: num(event[volumeKey]),
    contracts: asArray(event.markets).flatMap((market) => kalshiContract(market) ?? []),
    openTime: earliest(markets.map((market) => str(market?.open_time))),
    settleTime: earliest(markets.map((market) => str(market?.expected_expiration_time))),
  });
}

function kalshiContract(value: unknown): Contract | null {
  const market = asRecord(value);
  if (!market) return null;
  const id = str(market.ticker);
  if (!id || isCombo(id)) return null;
  const result = (str(market.result) ?? "").toLowerCase();
  const status = (str(market.status) ?? "").toLowerCase();
  const settled = result === "yes" || result === "no";

  return {
    id,
    label: str(market.yes_subtitle) ?? str(market.yes_sub_title) ?? str(market.title) ?? id,
    yesBid: price(market.yes_bid_dollars) ?? price(market.yes_bid, 100),
    yesAsk: price(market.yes_ask_dollars) ?? price(market.yes_ask, 100),
    last: price(market.last_price_dollars) ?? price(market.last_price, 100),
    previous: price(market.previous_price_dollars) ?? price(market.previous_price, 100),
    volume: num(market.volume_24h_fp) ?? num(market.volume_fp) ?? num(market.volume),
    openInterest: num(market.open_interest_fp) ?? num(market.open_interest),
    closeTime: str(market.close_time) ?? str(market.close_ts),
    open: !settled && ["", "active", "open", "initialized"].includes(status),
    settlement: result === "yes" ? 1 : result === "no" ? 0 : null,
    ticks: kalshiTicks(market.price_ranges),
    rules: joinRules(str(market.rules_primary), str(market.rules_secondary)),
  };
}

// Kalshi lists price bands, e.g. 0.1¢ steps below 10¢ and 1¢ steps above.
function kalshiTicks(value: unknown): Tick[] {
  const ticks = asArray(value).flatMap((band) => {
    const record = asRecord(band);
    const tick = { start: num(record?.start), end: num(record?.end), step: num(record?.step) };
    return isTick(tick) ? [tick] : [];
  });
  return ticks.length > 0 ? ticks : [CENT_TICKS];
}

function isTick(tick: { start: number | null; end: number | null; step: number | null }): tick is Tick {
  const { start, end, step } = tick;
  return start != null && end != null && step != null && start >= 0 && end <= 1 && start < end && step > 0;
}

function polymarketEvent(value: unknown) {
  const event = asRecord(value);
  if (!event || event.hidden === true || event.archived === true) return null;
  const eventId = numericId(event.id);
  const title = str(event.title);
  if (!eventId || !title) return null;

  return summarize({
    platform: "polymarketus",
    eventId,
    title,
    category: str(event.category) ?? "Other",
    series: str(event.seriesSlug),
    volume: num(event.volume24hr) ?? num(event.volume),
    contracts: asArray(event.markets).flatMap((market) => polymarketContract(market, title) ?? []),
    // startDate is when a game begins, not when trading opened.
    openTime: str(event.createdAt) ?? str(event.startDate),
    settleTime: str(event.endDate),
  });
}

function polymarketContract(value: unknown, eventTitle: string): Contract | null {
  const market = asRecord(value);
  if (!market || market.hidden === true || market.archived === true) return null;
  const id = str(market.slug) ?? numericId(market.id);
  if (!id) return null;
  const status = (str(market.status) ?? str(market.ep3Status) ?? "").toUpperCase();
  const closed = market.closed === true || /CLOSED|TERMINATED|EXPIRED|SETTLED/.test(status);
  const yesBid = quotePrice(market.bestBidQuote);
  const yesAsk = quotePrice(market.bestAskQuote);
  const traded = quotePrice(market.lastTradePrice) ?? quotePrice(market.lastTradePx);

  return {
    id,
    label: polymarketLabel(market, eventTitle),
    yesBid,
    yesAsk,
    last: traded ?? (yesBid == null && yesAsk == null ? polymarketYesPrice(market) : null),
    previous: null,
    volume: num(market.volume24hr) ?? num(market.volume),
    openInterest: num(market.openInterest),
    closeTime: str(market.endDate) ?? str(market.gameStartTime),
    open: !closed && market.active !== false,
    settlement: status.includes("RESOLVED") ? polymarketYesPrice(market) : null,
    ticks: [{ start: 0, end: 1, step: tickSize(market.orderPriceMinTickSize) }],
    rules: str(market.description),
  };
}

// The YES ("long") side's own price. `outcomePrices` is ordered long side
// first, but the `outcomes` labels beside it sometimes read ["No", "Yes"], so
// looking prices up by label would flip them.
function polymarketYesPrice(market: Record<string, unknown>) {
  return price(longSides(market)[0]?.price) ?? price(stringList(market.outcomePrices)?.[0]);
}

function joinRules(primary: string | null, secondary: string | null) {
  const parts = [primary, secondary].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join("\n\n") : null;
}

function tickSize(value: unknown) {
  const step = num(value);
  return step != null && step > 0 && step <= 0.1 ? step : CENT_TICKS.step;
}

// The market title, unless it only repeats the event title.
function polymarketLabel(market: Record<string, unknown>, eventTitle: string) {
  const title = str(market.title);
  if (title && title.toLowerCase() !== eventTitle.toLowerCase()) return title;
  const description = longSides(market)
    .map((side) => str(side?.description))
    .find(Boolean);
  if (description && description.toLowerCase() !== "yes") return description;
  return title || str(market.question) || "Yes";
}

function longSides(market: Record<string, unknown>) {
  return asArray(market.marketSides)
    .map(asRecord)
    .filter((side) => side?.long === true);
}

// Accepts a list, or a list encoded as JSON text.
function stringList(value: unknown) {
  try {
    const list: unknown = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(list) ? list.map(String) : null;
  } catch {
    return null;
  }
}

// Polymarket sends { value: "0.56", currency: "USD" }, or the bare price.
function quotePrice(value: unknown) {
  const record = asRecord(value);
  return price(record ? record.value : value);
}

// A price between 0 and `scale` (1 for dollars, 100 for cents), as dollars.
function price(value: unknown, scale = 1) {
  const parsed = num(value);
  return parsed != null && parsed >= 0 && parsed <= scale ? parsed / scale : null;
}

function numericId(value: unknown) {
  if (typeof value === "string" && /^[0-9]{1,12}$/.test(value)) return value;
  const parsed = num(value);
  if (parsed == null || parsed < 0) return null;
  const id = String(Math.trunc(parsed));
  return /^[0-9]{1,12}$/.test(id) ? id : null;
}

// Ties keep the first value.
function earliest(values: (string | null)[]) {
  const dated = values.filter(
    (value): value is string => value != null && !Number.isNaN(Date.parse(value)),
  );
  return dated.sort((left, right) => Date.parse(left) - Date.parse(right))[0] ?? null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asArray(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

// Numbers, and strings that hold one.
function num(value: unknown) {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}
