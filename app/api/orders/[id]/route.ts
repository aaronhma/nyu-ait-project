import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Edits an order's thesis note. Row level security limits the update to the
// signed-in user's own orders, and the thesis is the only column users may change.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getCurrentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const thesis = (body as { thesis?: unknown } | null)?.thesis;
  if (typeof thesis !== "string" || thesis.length > 1000) {
    return Response.json({ error: "Keep the thesis under 1,000 characters." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .update({ thesis: thesis.trim() || null })
    .eq("id", id)
    .select("id, thesis")
    .maybeSingle<{ id: string; thesis: string | null }>();
  if (!data) return Response.json({ error: "Order not found." }, { status: 404 });
  return Response.json(data);
}
