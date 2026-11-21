import { polymarketGameRef } from "./live-model";
import { marketPath } from "./query";
import type { Contract, GameRef, ListedEvent, Picture, Platform, Tick } from "./types";

type EventDraft = Pick<
  ListedEvent,
  "platform" | "eventId" | "title" | "category" | "series" | "tags" | "volume" | "images" | "contracts"
> & {
  openTime?: string | null;
  settleTime?: string | null;
  game?: GameRef | null;
  // The event's main market (a game's winner), led with once nothing trades.
  mainId?: string | null;
};

// An event's pictures, apart from its prices: its artwork, and each
// outcome's picture by contract id.
export type EventPictures = { images: Picture[]; outcomes: Record<string, Picture> };

const CENT_TICKS: Tick = { start: 0, end: 1, step: 0.01 };
// Kalshi serves each series' artwork here, named by its ticker.
const KALSHI_SERIES_IMAGES = "https://assets.kalshi.com/series-images-webp";

export function chanceOf({ yesBid, yesAsk, last }: Pick<Contract, "yesBid" | "yesAsk" | "last">) {
  if (last != null && last > 0 && last <= 1) return last;
  if (yesBid != null && yesAsk != null && yesAsk >= yesBid && yesAsk > 0) return (yesBid + yesAsk) / 2;
  return yesBid ?? yesAsk;
}

// The middle of the best bid and ask, or null with a side of the book empty,
// which Kalshi sends as a bid of 0 or an ask of $1.
export function midOf({ yesBid, yesAsk }: Pick<Contract, "yesBid" | "yesAsk">) {
  if (yesBid == null || yesAsk == null || yesBid <= 0 || yesAsk >= 1 || yesAsk < yesBid) return null;
  return Math.round((yesBid + yesAsk) * 5_000) / 10_000;
}

// The YES price the charts draw and alerts watch: the midpoint, which holds
// still while trades bounce between the bid and the ask. With a side of the
// book empty it is the last price, and once the market resolves, what YES paid.
export function markOf(contract: Pick<Contract, "yesBid" | "yesAsk" | "last" | "settlement">) {
  if (contract.settlement != null) return contract.settlement;
  const price = midOf(contract) ?? chanceOf(contract);
  return price == null ? null : Math.round(price * 10_000) / 10_000;
}

// The live price of the kind a venue's history is drawn in, so the end of a
// chart carries on from what came before it. Kalshi's history is the
// midpoint. Polymarket US publishes its YES ask to the cent, or its bid when
// nobody is offering.
export function chartMark(
  platform: Platform,
  contract: Pick<Contract, "yesBid" | "yesAsk" | "last" | "settlement">,
) {
  const quote = contract.yesAsk ?? contract.yesBid;
  if (platform === "kalshi" || contract.settlement != null || quote == null) return markOf(contract);
  return Math.round(quote * 100) / 100;
}

// How a settled contract resolved: the side that paid, and its name.
// "Broncos" where the market names its sides, else Yes or No. A scalar market
// pays a price between, with no winning side.
export type Resolution = { side: "yes" | "no" | null; name: string | null; payout: number };

export function resolutionOf(contract: Pick<Contract, "settlement" | "sideNames">): Resolution | null {
  const payout = contract.settlement;
  if (payout == null) return null;
  const side = payout >= 1 ? "yes" : payout <= 0 ? "no" : null;
  if (!side) return { side, name: null, payout };
  const name = contract.sideNames ? contract.sideNames[side === "yes" ? 0 : 1] : side === "yes" ? "Yes" : "No";
  return { side, name, payout };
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

// What one venue has for a search: what its own search found, in its order,
// and the open events of the series the search names, the best series first.
export type SearchResults = { found: ListedEvent[]; series: ListedEvent[] };

// A search's results from both venues, the best matches first.
//
// Each venue's search sends its results in its own order of relevance, and
// the two orders cannot be compared. Sorting them by volume would not do
// either: Polymarket US publishes none, so its results would all come last,
// under whatever Kalshi trades most. So each result is graded here by how the
// search's words are found in it, and within a grade the venues take turns,
// each in its own order.
//
// Neither venue's search finds a word inside a longer one ("15" in "15m"), and
// Kalshi's is slow to learn of a market that opened minutes ago. The series a
// search names fill that in, and lead their venue's turn: asking for "15"
// is asking for the 15 minute markets.
//
// Kalshi's search also knows more than its listings show (a team's nickname,
// a market's rules), so what it found that matches nowhere is kept, and comes
// last. Polymarket's is looser ("recession" finds "receptions", and "taylor
// swift" finds every Swift), so there a result that misses a word is dropped.
export function rankSearch(q: string, kalshi: SearchResults, polymarket: SearchResults) {
  const words = wordsOf(q);
  const [ours, theirs] = [gradeResults(kalshi, words), gradeResults(polymarket, words)];
  const graded = (results: Graded[], grade: Grade) =>
    results.filter((result) => result.grade === grade).map((result) => result.event);
  return [
    ...([4, 3, 2, 1] as const).flatMap((grade) => interleave(graded(ours, grade), graded(theirs, grade))),
    ...ours.filter((result) => result.grade === 0 && result.found).map((result) => result.event),
  ];
}

// How a search's words are found in an event. A word found whole counts for
// more than one that only starts a longer word ("fed" in "Federico"), and the
// title for more than the outcomes and tags.
// 4: every word is in the title, whole. 3: every word is somewhere, whole.
// 2: every word at least starts a word of the title. 1: every word at least
// starts a word somewhere. 0: some word is nowhere.
type Grade = 0 | 1 | 2 | 3 | 4;
type Graded = { event: ListedEvent; grade: Grade; found: boolean };

function gradeResults(results: SearchResults, words: string[]): Graded[] {
  const found = new Map(results.found.map((event) => [event.eventId, event]));
  const series = new Map(results.series.map((event) => [event.eventId, event]));
  const ids = new Set(interleave(results.series, results.found).map((event) => event.eventId));
  return [...ids].flatMap((id) => {
    const [fresh, sent] = [series.get(id), found.get(id)];
    const event = fresh && sent ? bothCopies(fresh, sent) : (fresh ?? sent);
    return event ? [{ event, grade: gradeOf(event, words), found: sent != null }] : [];
  });
}

// An event on both of a venue's lists, listed once. The series' copy has the
// quotes of the moment, where a search's index runs behind a market that
// opened minutes ago. The search's copy has the pictures and the game, which
// Kalshi's series do not send.
function bothCopies(fresh: ListedEvent, sent: ListedEvent): ListedEvent {
  return {
    ...withPictures(fresh, picturesOf(sent)),
    game: sent.game ?? fresh.game,
    volume: fresh.volume ?? sent.volume,
    tags: texts(...fresh.tags, ...sent.tags),
  };
}

function gradeOf(event: ListedEvent, words: string[]): Grade {
  const title = new Set(wordsOf(event.title));
  const all = new Set(
    wordsOf(
      [
        event.title,
        event.subtitle ?? "",
        event.category,
        event.series ?? "",
        ...event.tags,
        ...event.contracts.map((contract) => contract.label),
      ].join("\n"),
    ),
  );
  const every = (text: Set<string>, whole: boolean) => words.every((word) => hasWord(text, word, whole));
  if (words.length === 0) return 0;
  if (every(title, true)) return 4;
  if (every(all, true)) return 3;
  if (every(title, false)) return 2;
  return every(all, false) ? 1 : 0;
}

// Whether some text has a word of a search. Whole, it is one of the text's
// own words. Otherwise it may be the start of one, since a search is read
// while it is typed ("bitc" finds "Bitcoin"), or the plural of one ("cuts"
// finds "Rate Cut"). A single letter or digit only ever matches whole.
function hasWord(text: Set<string>, word: string, whole: boolean) {
  if (text.has(word)) return true;
  if (whole || word.length < 2) return false;
  const singular = word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : null;
  for (const other of text) {
    if (other.startsWith(word) || other === singular) return true;
  }
  return false;
}

// The words in some text, as search compares them: in lowercase, without
// accents ("beyonce" finds "Beyoncé"), and with letters apart from digits, so
// "15" finds "15m" and "btc15min" finds "BTC 15 min".
function wordsOf(text: string): string[] {
  const plain = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return plain.match(/\p{L}+|\p{N}+/gu) ?? [];
}

// A family of events a venue lists under one name: Kalshi's "BTC 15 min",
// which opens a new event every quarter of an hour.
export type Series = {
  // What the venue's events API asks for it by: Kalshi's ticker, Polymarket's id.
  id: string;
  // What its events name it by, as their `series`: the ticker again, or
  // Polymarket's slug.
  slug: string;
  title: string;
  categoryKey: ListedEvent["categoryKey"] | null;
  // What an event of the series is filed under, beside its own tags.
  tags: string[];
  // Which of two matching series comes first: the higher.
  weight: number;
  // The words search finds it by.
  words: string[];
};

// The series a search names, the best first: those with every word whole
// before those where a word only starts one of theirs, then by weight.
export function matchSeries(q: string, series: Series[], limit: number) {
  const words = wordsOf(q);
  if (words.length === 0) return [];
  const matched = series.flatMap((item) => {
    const text = new Set(item.words);
    const whole = words.every((word) => hasWord(text, word, true));
    return whole || words.every((word) => hasWord(text, word, false)) ? [{ item, whole }] : [];
  });
  return matched
    .sort((left, right) => Number(right.whole) - Number(left.whole) || right.item.weight - left.item.weight)
    .slice(0, limit)
    .map((match) => match.item);
}

// Kalshi's list of every series, with the volume each has traded.
export function parseKalshiSeries(payload: unknown): Series[] {
  return asArray(asRecord(payload)?.series).flatMap((value) => {
    const series = asRecord(value);
    const id = str(series?.ticker);
    const title = str(series?.title);
    if (!series || !id || !title || isCombo(id)) return [];
    const category = str(series.category);
    const tags = texts(...asArray(series.tags));
    return {
      id,
      slug: id,
      title,
      categoryKey: categoryKey(category),
      tags: texts(title, ...tags),
      weight: num(series.volume_fp) ?? num(series.volume) ?? 0,
      words: wordsOf([title, id, category ?? "", ...tags].join("\n")),
    };
  });
}

// Polymarket US's list of series. It publishes no volume for them, so the
// longest-standing come first. Its events carry tags of their own.
export function parsePolymarketSeries(payload: unknown): Series[] {
  return asArray(asRecord(payload)?.series).flatMap((value) => {
    const series = asRecord(value);
    const id = numericId(series?.id);
    const slug = str(series?.slug);
    const title = str(series?.title);
    if (!series || !id || !slug || !title) return [];
    return { id, slug, title, categoryKey: null, tags: [], weight: -Number(id), words: wordsOf(`${title}\n${slug}`) };
  });
}

// The lists take turns: the first of each, then the second of each.
export function interleave<T>(...lists: T[][]) {
  const rows: T[] = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let index = 0; index < longest; index += 1) {
    for (const list of lists) {
      if (index < list.length) rows.push(list[index]);
    }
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

// The open events of some of Kalshi's series, as its site lists them. Each
// takes its series' tags, which the list does not repeat on its events.
export function parseKalshiEvents(payload: unknown, series: Series[] = []): ListedEvent[] {
  const tags = new Map(series.map((item) => [item.slug, item.tags]));
  return asArray(asRecord(payload)?.events).flatMap((item) => {
    const event = kalshiEvent(item, "volume");
    return event ? [{ ...event, tags: texts(...event.tags, ...(tags.get(event.series ?? "") ?? [])) }] : [];
  });
}

// The events of each series, in the order the series are given, the series
// taking turns: something of each before more of any.
export function bySeries(events: ListedEvent[], series: Series[], each: number) {
  return interleave(...series.map((item) => events.filter((event) => event.series === item.slug).slice(0, each)));
}

export function parsePolymarketList(payload: unknown): ListedEvent[] {
  return asArray(asRecord(payload)?.events).flatMap((item) => polymarketEvent(item) ?? []);
}

export function parsePolymarketEvent(payload: unknown): ListedEvent | null {
  const root = asRecord(payload);
  return root ? polymarketEvent(asRecord(root.event) ?? root) : null;
}

export function picturesOf(event: ListedEvent): EventPictures {
  const outcomes: Record<string, Picture> = {};
  for (const contract of event.contracts) {
    if (contract.image) outcomes[contract.id] = contract.image;
  }
  return { images: event.images, outcomes };
}

// Kalshi's trade API sends no pictures, so its events borrow them from
// another listing of the same event, matched by contract id.
export function withPictures(event: ListedEvent, pictures: EventPictures | null): ListedEvent {
  if (!pictures) return event;
  return {
    ...event,
    images: pictures.images.length > 0 ? pictures.images : event.images,
    contracts: event.contracts.map((contract) => ({
      ...contract,
      image: contract.image ?? pictures.outcomes[contract.id] ?? null,
    })),
  };
}

// An event with no contracts is not listed.
function summarize(draft: EventDraft): ListedEvent | null {
  if (draft.contracts.length === 0) return null;
  const open = draft.contracts.filter((contract) => contract.open);
  const pool = open.length > 0 ? open : draft.contracts;
  const ranked = byChance(pool);
  // The likeliest outcome, unless it is a near-certain rung on a ladder
  // ("$X or above"), which hides the price people trade. Once trading is over,
  // every price is near certain: the event leads with its main market (a
  // game's winner), else the outcome that won.
  const lead =
    open.length === 0
      ? (draft.contracts.find((contract) => contract.id === draft.mainId) ??
        ranked.find((contract) => contract.settlement === 1) ??
        ranked[0])
      : (ranked.find((contract) => (chanceOf(contract) ?? 1) < 0.97) ?? ranked[0]);
  const summed = pool.reduce((total, contract) => total + (contract.volume ?? 0), 0);

  return {
    platform: draft.platform,
    eventId: draft.eventId,
    title: draft.title,
    category: draft.category,
    categoryKey: categoryKey(draft.category),
    series: draft.series,
    tags: draft.tags,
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
    images: draft.images,
    contracts: byChance(draft.contracts),
    game: draft.game ?? null,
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
  // Kalshi's search, its trade API and its site's event lists each spell a
  // few fields their own way.
  const eventId = str(event.event_ticker) ?? str(event.ticker);
  const title = str(event.event_title) ?? str(event.title);
  if (!eventId || !title || isCombo(eventId)) return null;
  const markets = asArray(event.markets).map(asRecord);
  const category = str(event.category) ?? "Other";

  return summarize({
    platform: "kalshi",
    eventId,
    title,
    category,
    series: str(event.series_ticker),
    // "Highest temperature in NYC", for an event titled with "New York City".
    tags: texts(event.series_title, event.event_subtitle, event.sub_title, ...asArray(event.tags)),
    volume: num(event[volumeKey]),
    images: kalshiImages(event),
    contracts: asArray(event.markets).flatMap((market) => kalshiContract(market) ?? []),
    openTime: earliest(markets.map((market) => str(market?.open_time) ?? str(market?.open_date))),
    settleTime: earliest(markets.map((market) => str(market?.expected_expiration_time))),
    game: kalshiGameRef(event, category),
  });
}

// Kalshi's search names the milestone (the game) an event belongs to, and a
// game's props share it. Its trade API does not, so load.ts asks search.
function kalshiGameRef(event: Record<string, unknown>, category: string): GameRef | null {
  const id = str(event.milestone_id);
  return id && categoryKey(category) === "sports" ? { id, timeline: true, stats: true, score: null } : null;
}

function kalshiContract(value: unknown): Contract | null {
  const market = asRecord(value);
  if (!market) return null;
  const id = str(market.ticker) ?? str(market.ticker_name);
  if (!id || isCombo(id)) return null;
  const result = (str(market.result) ?? "").toLowerCase();
  const status = (str(market.status) ?? "").toLowerCase();
  // A scalar market settles at a price between, with no yes or no.
  const scalar = !["yes", "no"].includes(result) && ["settled", "finalized"].includes(status)
    ? price(market.settlement_value_dollars)
    : null;
  const settled = result === "yes" || result === "no" || scalar != null;

  return {
    id,
    label: str(market.yes_subtitle) ?? str(market.yes_sub_title) ?? str(market.title) ?? id,
    yesBid: price(market.yes_bid_dollars) ?? price(market.yes_bid, 100),
    yesAsk: price(market.yes_ask_dollars) ?? price(market.yes_ask, 100),
    last: price(market.last_price_dollars) ?? price(market.last_price, 100),
    previous: price(market.previous_price_dollars) ?? price(market.previous_price, 100),
    volume:
      num(market.volume_24h_fp) ??
      num(market.volume_24h_contracts_fp) ??
      num(market.volume_fp) ??
      num(market.volume),
    openInterest: num(market.open_interest_fp) ?? num(market.open_interest),
    closeTime: str(market.close_time) ?? str(market.close_ts) ?? str(market.close_date),
    open: !settled && ["", "active", "open", "initialized"].includes(status),
    settlement: result === "yes" ? 1 : result === "no" ? 0 : scalar,
    settledAt: settled ? str(market.settlement_ts) : null,
    sideNames: null,
    ticks: kalshiTicks(market.price_ranges),
    rules: joinRules(str(market.rules_primary), str(market.rules_secondary)),
    image: picture(market.image_url_light_mode, market.image_url_dark_mode),
  };
}

// Search names the artwork, or an override of it. The trade API names neither,
// so its events fall back to the series' artwork, by ticker.
function kalshiImages(event: Record<string, unknown>): Picture[] {
  const meta = asRecord(event.product_metadata);
  const series = str(event.series_ticker);
  const fallback = series ? `${KALSHI_SERIES_IMAGES}/${encodeURIComponent(series)}.webp` : null;
  const found = picture(meta?.custom_image_url) ?? picture(meta?.image_url) ?? picture(fallback);
  return found ? [found] : [];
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
    // "Bitcoin" on an event titled with "BTC", and a team's full name beside
    // its short one: "Los Angeles Lakers" for "LA Lakers".
    tags: texts(
      ...asArray(event.tags).map((tag) => asRecord(tag)?.label),
      ...asArray(event.teams).flatMap((team) => [asRecord(team)?.name, asRecord(team)?.alias]),
    ),
    volume: num(event.volume24hr) ?? num(event.volume),
    images: polymarketImages(event),
    contracts: asArray(event.markets).flatMap((market) => polymarketContract(market, title) ?? []),
    // startDate is when a game begins, not when trading opened.
    openTime: str(event.createdAt) ?? str(event.startDate),
    settleTime: str(event.endDate),
    game: polymarketGameRef(event, eventId),
    mainId: polymarketMainId(event),
  });
}

// A game's moneyline: who wins.
function polymarketMainId(event: Record<string, unknown>) {
  const main = asArray(event.markets)
    .map(asRecord)
    .find((market) => market && (str(market.marketType) === "moneyline" || /MONEYLINE/.test(str(market.sportsMarketTypeV2) ?? "")));
  return main ? (str(main.slug) ?? numericId(main.id)) : null;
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
    // Polymarket says when trading ended, not when it paid.
    settledAt: null,
    sideNames: polymarketSideNames(market),
    ticks: [{ start: 0, end: 1, step: tickSize(market.orderPriceMinTickSize) }],
    rules: str(market.description),
    // A game's market has no picture of its own, but its YES side is a team.
    image: picture(market.image) ?? picture(asRecord(longSides(market)[0]?.team)?.logo),
  };
}

// A head-to-head game has no artwork, so it shows both teams' logos.
function polymarketImages(event: Record<string, unknown>): Picture[] {
  const own = picture(event.image);
  if (own) return [own];
  const teams = asArray(event.teams).map((team) => picture(asRecord(team)?.logo));
  return teams.length === 2 && teams.every((team) => team != null) ? (teams as Picture[]) : [];
}

// A picture from https addresses only, with its dark version where that differs.
function picture(light: unknown, dark?: unknown): Picture | null {
  const src = imageUrl(light) ?? imageUrl(dark);
  if (!src) return null;
  const alternate = imageUrl(dark);
  return { src, dark: alternate && alternate !== src ? alternate : null };
}

function imageUrl(value: unknown) {
  const text = str(value);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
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

// "Broncos" and "Panthers" for a game's winner; null for a plain yes or no.
function polymarketSideNames(market: Record<string, unknown>): [string, string] | null {
  const sides = asArray(market.marketSides).map(asRecord);
  const yes = str(sides.find((side) => side?.long === true)?.description);
  const no = str(sides.find((side) => side?.long === false)?.description);
  if (!yes || !no || [yes, no].some((name) => /^(yes|no)$/i.test(name))) return null;
  return [yes, no];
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

// The values that are text, each once.
function texts(...values: unknown[]) {
  return [...new Set(values.flatMap((value) => str(value) ?? []))];
}

// Numbers, and strings that hold one.
function num(value: unknown) {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}
