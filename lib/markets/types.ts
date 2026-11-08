export const VENUE_LABELS = {
  all: "All venues",
  kalshi: "Kalshi",
  polymarketus: "Polymarket US",
} as const;

export const CATEGORY_LABELS = {
  all: "All",
  politics: "Politics",
  economics: "Economics",
  sports: "Sports",
  crypto: "Crypto",
  culture: "Culture",
  climate: "Climate & Weather",
} as const;

export const SORT_LABELS = {
  volume: "Top volume",
  closing: "Closing soon",
  tossup: "Toss-ups",
} as const;

export const VIEW_LABELS = { list: "List", grid: "Cards" } as const;

export type VenueFilter = keyof typeof VENUE_LABELS;
export type Platform = Exclude<VenueFilter, "all">;
export type CategoryFilter = keyof typeof CATEGORY_LABELS;

export const VENUES = Object.keys(VENUE_LABELS) as VenueFilter[];
export const CATEGORIES = Object.keys(CATEGORY_LABELS) as CategoryFilter[];

export type SortKey = keyof typeof SORT_LABELS;
export type BoardView = keyof typeof VIEW_LABELS;
export const SORTS = Object.keys(SORT_LABELS) as SortKey[];
export const VIEWS = Object.keys(VIEW_LABELS) as BoardView[];
// Each "Load more" asks both venues for another page, up to this many.
export const MAX_PAGES = 5;

export type BoardQuery = {
  q: string;
  venue: VenueFilter;
  category: CategoryFilter;
  sort: SortKey;
  page: number;
  // How the page draws the board. The API ignores it.
  view: BoardView;
};

// Limit prices from `start` to `end` must be whole steps of `step` dollars.
export type Tick = { start: number; end: number; step: number };

// A picture the venue publishes. `dark`, where the venue makes one, is the
// version drawn for dark backgrounds.
export type Picture = { src: string; dark: string | null };

export type Contract = {
  id: string;
  label: string;
  yesBid: number | null;
  yesAsk: number | null;
  last: number | null;
  // The last price 24 hours ago, where the venue reports it.
  previous: number | null;
  volume: number | null;
  openInterest: number | null;
  closeTime: string | null;
  open: boolean;
  // What one YES contract paid once the market resolved (usually 1 or 0).
  settlement: number | null;
  ticks: Tick[];
  // How the venue says this contract settles.
  rules: string | null;
  // The YES outcome's picture: a candidate, a team, a flag.
  image: Picture | null;
};

export type ListedEvent = {
  platform: Platform;
  eventId: string;
  title: string;
  category: string;
  categoryKey: Exclude<CategoryFilter, "all"> | "other";
  series: string | null;
  subtitle: string | null;
  // The contract the headline quote (subtitle, bid, ask, chance) comes from.
  leadId: string;
  yesBid: number | null;
  yesAsk: number | null;
  chance: number | null;
  volume: number | null;
  closeTime: string | null;
  // When trading opened, and when the venue expects to pay out.
  openTime: string | null;
  settleTime: string | null;
  open: boolean;
  href: string;
  // The event's artwork. A head-to-head game without any has both sides'
  // logos instead. Empty when the venue has none.
  images: Picture[];
  contracts: Contract[];
};

// LIVE is the last minute, at the finest grain each venue publishes.
export type HistoryRange = "LIVE" | "1H" | "6H" | "1D" | "1W" | "ALL";
export const HISTORY_RANGES: HistoryRange[] = ["LIVE", "1H", "6H", "1D", "1W", "ALL"];
export const LIVE_SECONDS = 60;

// YES price over time, oldest first. `t` is seconds since the epoch.
export type PricePoint = { t: number; p: number };
export type ContractHistory = { contractId: string; points: PricePoint[] };

// YES-side depth. Bids run best (highest) first, asks best (lowest) first.
export type BookLevel = { price: number; size: number };
export type OrderBook = { bids: BookLevel[]; asks: BookLevel[] };

export type Trade = {
  id: string;
  time: string;
  // The side the taker bought.
  side: "yes" | "no";
  // YES price of the fill.
  price: number;
  size: number;
};

export type Depth = {
  book: OrderBook;
  // Null where the venue does not publish a public tape.
  trades: Trade[] | null;
  fetchedAt: string;
};

export type Board = {
  events: ListedEvent[];
  fetchedAt: string;
  errors: string[];
  // True when a venue filled its page, so asking for another may find more.
  hasMore: boolean;
};
