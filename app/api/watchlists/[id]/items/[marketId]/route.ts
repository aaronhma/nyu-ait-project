import { getCurrentUser } from "@/lib/auth";
import { removeItem, saveNote } from "@/lib/watchlists/store";

type Params = { params: Promise<{ id: string; marketId: string }> };

const SIGN_IN = () => Response.json({ error: "Sign in first." }, { status: 401 });

// Edits the note on one market: { note } → { note }.
export async function PATCH(request: Request, { params }: Params) {
  const { id, marketId } = await params;
  if (!(await getCurrentUser())) return SIGN_IN();
  const body: unknown = await request.json().catch(() => null);
  const result = await saveNote(id, marketId, body);
  return Response.json(result, { status: "error" in result ? 400 : 200 });
}

export async function DELETE(_request: Request, { params }: Params) {
  const { id, marketId } = await params;
  if (!(await getCurrentUser())) return SIGN_IN();
  const result = await removeItem(id, marketId);
  return Response.json(result, { status: "error" in result ? 404 : 200 });
}
