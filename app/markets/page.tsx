import type { Metadata } from "next";
import { MarketsBoard } from "@/components/markets-board";
import { loadBoard } from "@/lib/markets/load";
import { parseBoardQuery } from "@/lib/markets/query";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Markets · Polytrading",
  description: "Open Kalshi and Polymarket US events with live yes prices.",
};

export default async function MarketsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; venue?: string; category?: string }>;
}) {
  const query = parseBoardQuery(await searchParams);
  const board = await loadBoard(query);

  return (
    <section className="py-6">
      <h1 className="text-3xl font-semibold tracking-tight">Markets</h1>
      <p className="mt-2 max-w-xl text-muted">
        Open events from Kalshi and Polymarket US, with live yes prices.
      </p>
      <MarketsBoard initial={board} query={query} />
    </section>
  );
}
