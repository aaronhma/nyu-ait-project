import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publishableSupabaseEnv } from "@/lib/supabase/env";

export async function createClient() {
  const { url, key } = publishableSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // setAll was called from a Server Component. The proxy refreshes
          // the session and writes the cache headers, so this write can be ignored here.
        }
      },
    },
  });
}
