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

// "Best match" orders a search's results, and is only offered during one.
export const SORT_LABELS = {
  relevance: "Best match",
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
// The longest search, in characters.
export const MAX_SEARCH = 80;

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
  // When the venue paid out, where it says.
  settledAt: string | null;
  // The YES and NO sides' own names, where a market pits two of them against
  // each other ("Broncos" and "Panthers"). Null where NO just means "not this".
  sideNames: [string, string] | null;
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
  // What the venue files the event under: its tags, its series' name, a
  // game's teams. Search reads them. No page shows them.
  tags: string[];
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
  // The game this event is about, where the venue follows one live.
  game: GameRef | null;
};

// Kalshi's milestone id, or Polymarket's event id. A Kalshi game's props
// (touchdowns, rushing yards) share its milestone.
export type GameRef = {
  id: string;
  // Whether the venue publishes plays and box score stats for it.
  timeline: boolean;
  stats: boolean;
  // The last score seen, where the loader attached one.
  score: LiveScore | null;
};

export type Sport =
  | "football"
  | "basketball"
  | "hockey"
  | "soccer"
  | "baseball"
  | "tennis"
  | "table-tennis"
  | "esports"
  | "rugby"
  | "cricket"
  | "volleyball"
  | "combat"
  | "other";

// pre: not started. break: halftime, intermissions, between sets.
// off: postponed or cancelled.
export type LivePhase = "pre" | "live" | "break" | "final" | "off";

export type LiveTeam = {
  // The venue's id for the team or player, which its plays and stats refer to.
  id: string | null;
  name: string;
  // "HOU". Null where the venue has no abbreviation.
  short: string | null;
  logo: Picture | null;
  record: string | null;
  score: number | null;
  // Beside the score: a tennis game's points, a cricket side's wickets.
  note: string | null;
};

// One row of the line score: a quarter, period, half, set or map. A tennis
// set decided by a tiebreak carries its points.
export type LivePeriod = {
  label: string;
  scores: [number | null, number | null];
  tiebreak?: [number | null, number | null];
};

// Teams are in the venue's display order: the visitors first for US leagues
// ("HOU at LAC"), the home side first elsewhere ("Fiorentina vs Juventus").
export type LiveScore = {
  sport: Sport;
  league: string | null;
  phase: LivePhase;
  // "Q2 4:12", "Halftime", "87'", "Final/OT". Empty before the start.
  status: string;
  start: string | null;
  teams: [LiveTeam, LiveTeam];
  // The side with the ball, or serving.
  possession: 0 | 1 | null;
  // "3rd & 5 · LAC 40", "Under review".
  situation: string | null;
  periods: LivePeriod[];
  // Tennis: the game in play's points, "15" and "40", "AD" and "40", or a
  // tiebreak's count. Null between games and in other sports.
  points: [string, string] | null;
  lastPlay: string | null;
  // The venue flags its data feed as running behind.
  delayed: boolean;
};

export type LivePlay = {
  id: string;
  period: string | null;
  clock: string | null;
  // "17 yard TD pass", "Corner kick". Null where the venue only describes it.
  title: string | null;
  text: string;
  team: 0 | 1 | null;
  // The score after the play, in display order, where the venue sends it.
  score: [number, number] | null;
  scoring: boolean;
  // The football drive it belongs to: an id in LiveGame.drives.
  drive: string | null;
};

// A football possession: "Touchdown", "8 plays · 73 yds · 4:44".
export type LiveDrive = {
  id: string;
  team: 0 | 1 | null;
  // How it ended. Null while it is still going.
  result: string | null;
  summary: string | null;
  // The score once it ended, in display order.
  score: [number, number] | null;
};

// Team totals side by side, in display order.
export type LiveStat = { label: string; values: [string, string] };

export type LivePlayerRow = {
  id: string;
  name: string;
  team: 0 | 1 | null;
  position: string | null;
  values: string[];
};

// A box score table: passing, rushing, one team's basketball box.
export type LivePlayerGroup = { key: string; label: string; columns: string[]; rows: LivePlayerRow[] };

export type LiveGame = LiveScore & {
  // Newest first.
  plays: LivePlay[];
  // Football only, newest first.
  drives: LiveDrive[];
  stats: LiveStat[];
  players: LivePlayerGroup[];
};

// LIVE is the last minute, at the finest grain each venue publishes.
export type HistoryRange = "LIVE" | "1H" | "6H" | "1D" | "1W" | "ALL";
export const HISTORY_RANGES: HistoryRange[] = ["LIVE", "1H", "6H", "1D", "1W", "ALL"];
export const LIVE_SECONDS = 60;

// YES price over time, oldest first. `t` is seconds since the epoch.
export type PricePoint = { t: number; p: number };
export type ContractHistory = { contractId: string; points: PricePoint[] };

// One bar of the candlestick chart: the YES price's open, high, low and close
// over the period starting at `t`. `v` is the contracts traded in it, null
// where the venue does not say.
export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number | null };
// Candles have no live view: the finest bar is a minute.
export type CandleRange = Exclude<HistoryRange, "LIVE">;
export const CANDLE_RANGES: CandleRange[] = ["1H", "6H", "1D", "1W", "ALL"];
// One outcome's bars, oldest first. `period` is each bar's length in seconds.
export type CandleBody = { period: number; candles: Candle[] };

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

// What the event page polls for its scoreboard and game center.
export type LiveBody = { game: LiveGame | null; fetchedAt: string };

export type Board = {
  events: ListedEvent[];
  fetchedAt: string;
  errors: string[];
  // True when a venue filled its page, so asking for another may find more.
  hasMore: boolean;
};
