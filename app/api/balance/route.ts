import { getCurrentUser } from "@/lib/auth";
import { loadBalance } from "@/lib/trading/portfolio";

export const dynamic = "force-dynamic";

// The signed-in user's cash and what they hold at live prices:
// { cash, positionsValue, fetchedAt }. The nav bar asks for it from every page.
export async function GET() {
  if (!(await getCurrentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    return Response.json(await loadBalance(), { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load the balance." }, { status: 502 });
  }
}
