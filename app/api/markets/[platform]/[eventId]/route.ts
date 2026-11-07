import { loadEvent } from "@/lib/markets/load";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ platform: string; eventId: string }> },
) {
  const { platform, eventId } = await params;
  try {
    const event = await loadEvent(platform, eventId);
    if (!event) return Response.json({ error: "Unknown market." }, { status: 404 });
    return Response.json(
      { event, fetchedAt: new Date().toISOString() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "The exchange did not answer." }, { status: 502 });
  }
}
