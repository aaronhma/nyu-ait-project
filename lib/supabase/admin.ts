import "server-only";
import { createClient } from "@supabase/supabase-js";
import { secretSupabaseEnv } from "@/lib/supabase/env";

// Bypasses Row Level Security. Server jobs only, never a Client Component.
export function createAdminClient() {
  const { url, key } = secretSupabaseEnv();
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
