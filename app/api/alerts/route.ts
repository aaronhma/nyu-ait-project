import { createAlert, loadAlerts } from "@/lib/alerts/store";
import { getCurrentUser } from "@/lib/auth";
import { getOddsFormat } from "@/lib/odds";

export const dynamic = "force-dynamic";

const SIGN_IN = () => Response.json({ error: "Sign in first." }, { status: 401 });

// The user's alerts with live prices. Every signed-in page polls this, and
// loading them is what checks them: `fired` lists the ones this request triggered.
export async function GET() {
  if (!(await getCurrentUser())) return SIGN_IN();
  return Response.json(await loadAlerts(), { headers: { "cache-control": "no-store" } });
}

// Sets an alert: { platform, eventId, contractId, condition, price, note } → { alert, at }.
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return SIGN_IN();
  const body: unknown = await request.json().catch(() => null);
  const result = await createAlert(user.id, body, await getOddsFormat());
  return Response.json(result, { status: "error" in result ? 400 : 201 });
}
