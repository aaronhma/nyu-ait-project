import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";
import { ODDS_FORMATS, type OddsFormat } from "@/lib/markets/format";

export const ODDS_COOKIE = "odds";

// The reader's odds format. It lives in a cookie so prices drawn on the server
// match the ones drawn in the browser. Prices show in cents until one is chosen.
export const getOddsFormat = cache(async (): Promise<OddsFormat> => {
  const saved = (await cookies()).get(ODDS_COOKIE)?.value;
  return ODDS_FORMATS.find((format) => format === saved) ?? "price";
});
