import { loadHistory } from "@/lib/markets/depth";
import { loadEvent } from "@/lib/markets/load";
import { HISTORY_RANGES, type HistoryRange } from "@/lib/markets/types";

export const dynamic = "force-dynamic";

// The chart draws at most this many outcomes.
const MAX_LINES = 4;

// GET ?range=1D&contracts=ID,ID: YES price history for some of an event's contracts.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ platform: string; eventId: string }> },
) {
  const { platform, eventId } = await params;
  const search = new URL(request.url).searchParams;
  const range = (HISTORY_RANGES as string[]).includes(search.get("range") ?? "")
    ? (search.get("range") as HistoryRange)
    : "1D";

  try {
    const event = await loadEvent(platform, eventId);
    if (!event) return Response.json({ error: "Unknown market." }, { status: 404 });
    // Only ids this event lists reach the venue.
    const known = new Set(event.contracts.map((contract) => contract.id));
    const ids = [...new Set((search.get("contracts") ?? "").split(","))].filter((id) => known.has(id)).slice(0, MAX_LINES);
    const series = await loadHistory(event, ids, range);
    return Response.json({ range, series }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "The exchange did not answer." }, { status: 502 });
  }
}
