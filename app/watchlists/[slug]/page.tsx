import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { WatchlistShell } from "@/components/watchlist-shell";
import { WatchlistTable } from "@/components/watchlist-table";
import { getCurrentUser } from "@/lib/auth";
import { listWatchlists, loadRowsBySlug } from "@/lib/watchlists/store";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const list = (await listWatchlists()).find((item) => item.slug === slug);
  return { title: `${list ? list.name : "Watchlist"} - Polytrading` };
}

export default async function WatchlistPage({ params }: Props) {
  const { slug } = await params;
  if (!(await getCurrentUser())) redirect(`/login?next=/watchlists/${encodeURIComponent(slug)}`);

  // Together: each is a round trip to the database.
  const [lists, rows] = await Promise.all([listWatchlists(), loadRowsBySlug(slug)]);
  const list = lists.find((item) => item.slug === slug);
  if (!list) notFound();

  return (
    <WatchlistShell lists={lists} activeId={list.id}>
      <WatchlistTable
        key={list.id}
        list={{ id: list.id, name: list.name }}
        initialRows={rows}
        fetchedAt={new Date().toISOString()}
      />
    </WatchlistShell>
  );
}
