import { loadCandles } from "@/lib/markets/depth";
import { loadEvent } from "@/lib/markets/load";
import { CANDLE_RANGES } from "@/lib/markets/types";

export const dynamic = "force-dynamic";

// GET ?range=1D&contract=ID: candlestick bars for one of an event's outcomes.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ platform: string; eventId: string }> },
) {
  const { platform, eventId } = await params;
  const search = new URL(request.url).searchParams;
  const range = CANDLE_RANGES.find((option) => option === search.get("range")) ?? "1D";

  try {
    const event = await loadEvent(platform, eventId);
    if (!event) return Response.json({ error: "Unknown market." }, { status: 404 });
    // Only an id this event lists reaches the venue.
    const contract = event.contracts.find((item) => item.id === search.get("contract"));
    if (!contract) return Response.json({ error: "Unknown outcome." }, { status: 404 });
    return Response.json(await loadCandles(event, contract, range), { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "The exchange did not answer." }, { status: 502 });
  }
}
