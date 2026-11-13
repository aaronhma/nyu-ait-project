import type { Metadata } from "next";
import { MarketsBoard } from "@/components/markets-board";
import { getCurrentUser } from "@/lib/auth";
import { loadBoard } from "@/lib/markets/load";
import { parseBoardQuery } from "@/lib/markets/query";
import { loadBoardHoldings, type BoardHolding } from "@/lib/trading/portfolio";
import { loadBoardWatch, type BoardWatch } from "@/lib/watchlists/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Markets - Polytrading",
  description: "Live Kalshi and Polymarket event contracts.",
};

// The signed-in user's watchlists and positions, which mark their rows on the board.
async function loadMine(): Promise<{ watch: BoardWatch | null; holdings: BoardHolding[] }> {
  if (!(await getCurrentUser())) return { watch: null, holdings: [] };
  const [watch, holdings] = await Promise.all([loadBoardWatch().catch(() => null), loadBoardHoldings().catch(() => [])]);
  return { watch, holdings };
}

export default async function MarketsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const query = parseBoardQuery(
    Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value])),
  );
  // The user's watchlists and positions are asked for while the exchanges
  // answer. Visitors have neither, so their rows get no watch button or tickets.
  const [board, { watch, holdings }] = await Promise.all([loadBoard(query), loadMine()]);

  return (
    <section className="py-2">
      <h1 className="text-3xl font-semibold tracking-tight">Markets</h1>
      <p className="mt-1 text-sm text-muted">Kalshi and Polymarket US, side by side.</p>
      <MarketsBoard initial={board} query={query} watch={watch} holdings={holdings} />
    </section>
  );
}
