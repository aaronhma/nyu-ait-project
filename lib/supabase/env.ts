export const MISSING_SUPABASE_ENV = "Add your Supabase URL and publishable key to .env.local.";

export function hasSupabaseEnv() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

export function publishableSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local. Use the publishable key (sb_publishable_...), not the legacy anon key.",
    );
  }
  return { url, key };
}

// The .env.example placeholder ("sb_secret_...") counts as missing.
export function hasSupabaseSecret() {
  const key = process.env.SUPABASE_SECRET_KEY;
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && key && !key.endsWith("..."));
}

export function secretSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key || !hasSupabaseSecret()) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY. The secret key (sb_secret_...) stays on the server and bypasses Row Level Security.",
    );
  }
  return { url, key };
}
