"use server";

import { cookies } from "next/headers";
import { ODDS_FORMATS } from "@/lib/markets/format";
import { ODDS_COOKIE } from "@/lib/odds";

// Setting the cookie re-renders the page, so server-drawn prices follow.
export async function saveOddsFormat(format: unknown) {
  const chosen = ODDS_FORMATS.find((option) => option === format);
  if (!chosen) return;
  (await cookies()).set(ODDS_COOKIE, chosen, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: true,
  });
}
