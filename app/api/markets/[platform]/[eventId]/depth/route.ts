import { loadDepth } from "@/lib/markets/depth";
import { loadEvent } from "@/lib/markets/load";

export const dynamic = "force-dynamic";

// GET ?contract=ID: the order book, and the recent trades where the venue publishes them.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ platform: string; eventId: string }> },
) {
  const { platform, eventId } = await params;
  const contractId = new URL(request.url).searchParams.get("contract") ?? "";

  try {
    const event = await loadEvent(platform, eventId);
    if (!event) return Response.json({ error: "Unknown market." }, { status: 404 });
    if (!event.contracts.some((contract) => contract.id === contractId)) {
      return Response.json({ error: "Unknown outcome." }, { status: 404 });
    }
    return Response.json(await loadDepth(event, contractId), { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "The exchange did not answer." }, { status: 502 });
  }
}
