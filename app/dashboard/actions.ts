"use server";

import { cookies } from "next/headers";
import { DASHBOARD_WATCHLIST_COOKIE } from "@/lib/dashboard";
import { UUID } from "@/lib/watchlists/store";

// Setting the cookie re-renders the dashboard with the chosen watchlist. The
// page only ever shows the signed-in user's own lists, so the id needs no check here.
export async function showWatchlist(id: unknown) {
  if (typeof id !== "string" || !UUID.test(id)) return;
  (await cookies()).set(DASHBOARD_WATCHLIST_COOKIE, id, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: true,
  });
}
