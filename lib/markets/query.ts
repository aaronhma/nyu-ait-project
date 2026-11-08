import { CATEGORIES, MAX_PAGES, SORTS, VENUES, VIEWS, type BoardQuery, type Platform } from "./types";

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

export function parseBoardQuery(input: RawQuery): BoardQuery {
  const page = Number.parseInt(input.page ?? "", 10);
  return {
    q: (input.q ?? "").trim().slice(0, 80),
    venue: oneOf(VENUES, input.venue, "all"),
    category: oneOf(CATEGORIES, input.category, "all"),
    sort: oneOf(SORTS, input.sort, "volume"),
    page: Number.isFinite(page) ? Math.min(MAX_PAGES, Math.max(1, page)) : 1,
    view: oneOf(VIEWS, input.view, "grid"),
  };
}

// Changing a filter starts over at the first page, unless the patch sets one.
export function boardHref(query: BoardQuery, patch: Partial<BoardQuery> = {}, base = "/markets") {
  const next = { ...query, page: 1, ...patch };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.venue !== "all") params.set("venue", next.venue);
  if (next.category !== "all") params.set("category", next.category);
  if (next.sort !== "volume") params.set("sort", next.sort);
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
