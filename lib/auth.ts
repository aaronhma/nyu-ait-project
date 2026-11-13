import { cache } from "react";
import { cached } from "@/lib/markets/cache";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export type CurrentUser = {
  id: string;
  username: string | null;
};

// Every page and API call asks who is signed in, so this has to be cheap.
// The session is checked on this server, against the project's public signing
// keys. The username only labels the account menu and never changes, so it is
// looked up once and kept: a database round trip costs about a quarter of a
// second, and this used to spend one on every click.
//
// Cached per request too, so the layout and the page share one check.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  if (!hasSupabaseEnv()) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (error || !id) return null;

  const username = await cached(`username:${id}`, 10 * 60_000, async () => {
    const { data: profile, error: failed } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", id)
      .maybeSingle<{ username: string }>();
    // Thrown, so a lookup that failed is tried again rather than remembered.
    if (failed) throw new Error(failed.message);
    return profile?.username ?? null;
  }).catch(() => null);
  return { id, username };
});
