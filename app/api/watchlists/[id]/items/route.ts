import { getCurrentUser } from "@/lib/auth";
import { addItem } from "@/lib/watchlists/store";

// Adds a market: { platform, eventId, contractId } → { row }.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getCurrentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const result = await addItem(id, body);
  if ("error" in result) return Response.json(result, { status: 400 });
  return Response.json(result, { status: 201 });
}
