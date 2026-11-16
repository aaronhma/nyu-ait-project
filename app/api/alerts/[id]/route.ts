import { removeAlert, updateAlert } from "@/lib/alerts/store";
import { getCurrentUser } from "@/lib/auth";
import { getOddsFormat } from "@/lib/odds";

type Params = { params: Promise<{ id: string }> };

// Changes an alert that is waiting: { condition, price, note } → { alert, at }.
export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  if (!(await getCurrentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const result = await updateAlert(id, body, await getOddsFormat());
  return Response.json(result, { status: "error" in result ? 400 : 200 });
}

// Cancels an alert that is waiting, or clears one that is done: → { at }.
export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  if (!(await getCurrentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const result = await removeAlert(id);
  return Response.json(result, { status: "error" in result ? 404 : 200 });
}
