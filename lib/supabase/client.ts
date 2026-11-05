import { createBrowserClient } from "@supabase/ssr";
import { publishableSupabaseEnv } from "@/lib/supabase/env";

export function createClient() {
  const { url, key } = publishableSupabaseEnv();
  return createBrowserClient(url, key);
}
