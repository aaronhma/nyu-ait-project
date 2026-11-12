import { removeAlert } from "@/lib/alerts/store";
import { getCurrentUser } from "@/lib/auth";

// Cancels an alert that is waiting, or clears one that is done: → { at }.
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getCurrentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const result = await removeAlert(id);
  return Response.json(result, { status: "error" in result ? 404 : 200 });
}
