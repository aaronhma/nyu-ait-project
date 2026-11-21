import {
  CATEGORIES,
  MAX_PAGES,
  MAX_SEARCH,
  SORTS,
  VENUES,
  VIEWS,
  type BoardQuery,
  type Platform,
  type SortKey,
} from "./types";

export function isPlatform(value: string): value is Platform {
  return value !== "all" && (VENUES as string[]).includes(value);
}

export function isEventId(platform: Platform, value: string) {
  if (platform === "polymarketus") return /^[0-9]{1,12}$/.test(value);
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value);
}

export function marketPath(platform: Platform, eventId: string) {
  return `/markets/${platform}/${encodeURIComponent(eventId)}`;
}

// An event page with one outcome and side loaded into the ticket.
export function tradeHref(eventHref: string, contractId: string, side: "yes" | "no") {
  return `${eventHref}?${new URLSearchParams({ outcome: contractId, side })}`;
}

type RawQuery = {
  q?: string | null;
  venue?: string | null;
  category?: string | null;
  sort?: string | null;
  page?: string | null;
  view?: string | null;
};

// The order a board is in when nobody has chosen one: a search's best matches
// first, and without a search, the busiest markets.
export function defaultSort(q: string): SortKey {
  return q ? "relevance" : "volume";
}

export function parseBoardQuery(input: RawQuery): BoardQuery {
  const page = Number.parseInt(input.page ?? "", 10);
  const q = (input.q ?? "").trim().slice(0, MAX_SEARCH);
  const sort = oneOf(SORTS, input.sort, defaultSort(q));
  return {
    q,
    venue: oneOf(VENUES, input.venue, "all"),
    category: oneOf(CATEGORIES, input.category, "all"),
    // There is no best match without a search.
    sort: sort === "relevance" && !q ? "volume" : sort,
    page: Number.isFinite(page) ? Math.min(MAX_PAGES, Math.max(1, page)) : 1,
    view: oneOf(VIEWS, input.view, "grid"),
  };
}

// The filters a board's address asks for.
export function boardQueryOf(href: string): BoardQuery {
  const search = href.includes("?") ? href.slice(href.indexOf("?") + 1) : "";
  return parseBoardQuery(Object.fromEntries(new URLSearchParams(search)));
}

// Changing a filter starts over at the first page, unless the patch sets one.
export function boardHref(query: BoardQuery, patch: Partial<BoardQuery> = {}, base = "/markets") {
  const next = { ...query, page: 1, ...patch };
  // An order nobody chose follows the search: starting one turns to its best
  // matches, and clearing it turns back to volume. A chosen order stays.
  if (patch.sort == null && query.sort === defaultSort(query.q)) next.sort = defaultSort(next.q);
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.venue !== "all") params.set("venue", next.venue);
  if (next.category !== "all") params.set("category", next.category);
  if (next.sort !== defaultSort(next.q)) params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  if (next.view !== "grid") params.set("view", next.view);
  const search = params.toString();
  return search ? `${base}?${search}` : base;
}

// The same filters, for the polling API. The view does not change the data.
export function boardApiHref(query: BoardQuery) {
  return boardHref(query, { page: query.page, view: "grid" }, "/api/markets");
}

function oneOf<T extends string>(allowed: readonly T[], value: string | null | undefined, fallback: T): T {
  return (allowed as readonly string[]).includes(value ?? "") ? (value as T) : fallback;
}
