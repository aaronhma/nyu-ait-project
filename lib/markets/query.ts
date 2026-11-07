import { CATEGORIES, VENUES, type BoardQuery, type Platform } from "./types";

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

type RawQuery = { q?: string | null; venue?: string | null; category?: string | null };

export function parseBoardQuery(input: RawQuery): BoardQuery {
  return {
    q: (input.q ?? "").trim().slice(0, 80),
    venue: oneOf(VENUES, input.venue, "all"),
    category: oneOf(CATEGORIES, input.category, "all"),
  };
}

export function boardHref(query: BoardQuery, patch: Partial<BoardQuery> = {}) {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.venue !== "all") params.set("venue", next.venue);
  if (next.category !== "all") params.set("category", next.category);
  const search = params.toString();
  return search ? `/markets?${search}` : "/markets";
}

function oneOf<T extends string>(allowed: readonly T[], value: string | null | undefined, fallback: T): T {
  return (allowed as readonly string[]).includes(value ?? "") ? (value as T) : fallback;
}
