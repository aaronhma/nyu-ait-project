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
  climate: "Climate",
} as const;

export type VenueFilter = keyof typeof VENUE_LABELS;
export type Platform = Exclude<VenueFilter, "all">;
export type CategoryFilter = keyof typeof CATEGORY_LABELS;

export const VENUES = Object.keys(VENUE_LABELS) as VenueFilter[];
export const CATEGORIES = Object.keys(CATEGORY_LABELS) as CategoryFilter[];

export type BoardQuery = {
  q: string;
  venue: VenueFilter;
  category: CategoryFilter;
};

export type Contract = {
  id: string;
  label: string;
  yesBid: number | null;
  yesAsk: number | null;
  last: number | null;
  volume: number | null;
  openInterest: number | null;
  closeTime: string | null;
  open: boolean;
};

export type ListedEvent = {
  platform: Platform;
  eventId: string;
  title: string;
  category: string;
  categoryKey: Exclude<CategoryFilter, "all"> | "other";
  series: string | null;
  subtitle: string | null;
  yesBid: number | null;
  yesAsk: number | null;
  chance: number | null;
  volume: number | null;
  closeTime: string | null;
  open: boolean;
  href: string;
  contracts: Contract[];
};

export type Board = {
  events: ListedEvent[];
  fetchedAt: string;
  errors: string[];
};
