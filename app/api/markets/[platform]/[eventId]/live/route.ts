import { loadGame } from "@/lib/markets/live";
import { loadEvent } from "@/lib/markets/load";
import type { LiveBody } from "@/lib/markets/types";

export const dynamic = "force-dynamic";

// The live scoreboard, plays and box score of the game an event is about.
// `game` is null for an event that is not a game the venue follows.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ platform: string; eventId: string }> },
) {
  const { platform, eventId } = await params;
  try {
    const event = await loadEvent(platform, eventId);
    if (!event) return Response.json({ error: "Unknown market." }, { status: 404 });
    const body: LiveBody = { game: await loadGame(event), fetchedAt: new Date().toISOString() };
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "The exchange did not answer." }, { status: 502 });
  }
}
