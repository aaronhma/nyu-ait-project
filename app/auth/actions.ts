"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_NEXT_COOKIE, safeNext } from "@/lib/auth-redirect";
import { isEmail } from "@/lib/pending-email";
import { hasSupabaseEnv, MISSING_SUPABASE_ENV } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type AuthResult = { ok: true } | { error: string };

export async function sendMagicLink(email: string, nextPath: string): Promise<AuthResult> {
  if (!hasSupabaseEnv()) return { error: MISSING_SUPABASE_ENV };

  const normalized = email.trim().toLowerCase();
  if (!isEmail(normalized)) return { error: "Enter a valid email address." };

  const origin = (await headers()).get("origin");
  if (!origin) return { error: "Could not build the sign-in link." };

  // The callback sends the user here once the link is opened.
  (await cookies()).set(AUTH_NEXT_COOKIE, safeNext(nextPath), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60,
  });

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: normalized,
    options: { shouldCreateUser: true, emailRedirectTo: `${origin}/auth/callback` },
  });
  return error ? { error: error.message } : { ok: true };
}

export async function logout() {
  if (hasSupabaseEnv()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
