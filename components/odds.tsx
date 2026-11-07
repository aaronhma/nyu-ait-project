"use client";

import { createContext, startTransition, useContext, useOptimistic, type ReactNode } from "react";
import { saveOddsFormat } from "@/app/preferences/actions";
import { formatOdds, type OddsFormat } from "@/lib/markets/format";

const OddsContext = createContext<{ format: OddsFormat; choose: (format: OddsFormat) => void }>({
  format: "price",
  choose: () => {},
});

// Shares the reader's odds format with the page. A new choice shows at once;
// saving it re-renders the server-drawn prices to match.
export function OddsProvider({ saved, children }: { saved: OddsFormat; children: ReactNode }) {
  const [format, show] = useOptimistic(saved);

  function choose(next: OddsFormat) {
    startTransition(async () => {
      show(next);
      // If saving fails, the page goes back to the saved format.
      await saveOddsFormat(next).catch(() => {});
    });
  }

  return <OddsContext value={{ format, choose }}>{children}</OddsContext>;
}

export function useOddsFormat() {
  return useContext(OddsContext);
}

// Formats a price (0 to 1) the way the reader chose to see odds.
export function useOdds() {
  const { format } = useContext(OddsContext);
  return (price: number | null) => formatOdds(price, format);
}
