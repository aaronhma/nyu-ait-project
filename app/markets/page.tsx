import type { Metadata } from "next";
import { MarketsBoard } from "@/components/markets-board";
import { getCurrentUser } from "@/lib/auth";
import { loadBoard } from "@/lib/markets/load";
import { parseBoardQuery } from "@/lib/markets/query";
import { loadBoardHoldings } from "@/lib/trading/portfolio";
import { loadBoardWatch } from "@/lib/watchlists/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Markets - Polytrading",
  description: "Live Kalshi and Polymarket event contracts.",
};

export default async function MarketsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const query = parseBoardQuery(
    Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value])),
  );
  const [board, user] = await Promise.all([loadBoard(query), getCurrentUser()]);
  // Visitors have no watchlists or positions, so their rows get no watch button or tickets.
  const [watch, holdings] = user
    ? await Promise.all([loadBoardWatch().catch(() => null), loadBoardHoldings().catch(() => [])])
    : [null, []];

  return (
    <section className="py-2">
      <h1 className="text-3xl font-semibold tracking-tight">Markets</h1>
      <p className="mt-1 text-sm text-muted">Kalshi and Polymarket US, side by side.</p>
      <MarketsBoard initial={board} query={query} watch={watch} holdings={holdings} />
    </section>
  );
}
