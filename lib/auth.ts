import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export type CurrentUser = {
  id: string;
  username: string | null;
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  if (!hasSupabaseEnv()) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (error || !id) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", id)
    .maybeSingle();

  return {
    id,
    username: profile?.username ?? null,
  };
}
