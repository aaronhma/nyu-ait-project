import { loadBoard } from "@/lib/markets/load";
import { parseBoardQuery } from "@/lib/markets/query";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = parseBoardQuery({
    q: params.get("q"),
    venue: params.get("venue"),
    category: params.get("category"),
  });
  return Response.json(await loadBoard(query), { headers: { "cache-control": "no-store" } });
}
