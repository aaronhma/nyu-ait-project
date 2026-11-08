import { getCurrentUser } from "@/lib/auth";
import { loadRows, quotesOf, watchlistExists } from "@/lib/watchlists/store";

export const dynamic = "force-dynamic";

// Live quotes for every market on a watchlist. The page polls this.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getCurrentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!(await watchlistExists(id))) return Response.json({ error: "Watchlist not found." }, { status: 404 });
  const quotes = quotesOf(await loadRows(id));
  return Response.json({ quotes, fetchedAt: new Date().toISOString() }, { headers: { "cache-control": "no-store" } });
}
