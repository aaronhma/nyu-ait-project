import "server-only";

import { cookies } from "next/headers";

export const DASHBOARD_WATCHLIST_COOKIE = "dashboard-watchlist";

// The watchlist the dashboard shows: the one last chosen there, else the
// first. The choice lives in a cookie, like the odds format, so it is still
// there on the next visit.
export async function dashboardWatchlist<T extends { id: string }>(lists: T[]): Promise<T | null> {
  const saved = (await cookies()).get(DASHBOARD_WATCHLIST_COOKIE)?.value;
  return lists.find((list) => list.id === saved) ?? lists[0] ?? null;
}
