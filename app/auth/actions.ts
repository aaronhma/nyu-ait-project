"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_NEXT_COOKIE, safeNext } from "@/lib/auth-redirect";
import { isEmail } from "@/lib/pending-email";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type AuthResult = { ok: true } | { error: string };

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export async function sendMagicLink(
  email: string,
  nextPath: string,
): Promise<AuthResult> {
  if (!hasSupabaseEnv()) {
    return {
      error: "Add your Supabase URL and publishable key to .env.local.",
    };
  }

  const normalized = normalizeEmail(email);
  if (!isEmail(normalized)) {
    return { error: "Enter a valid email address." };
  }

  const origin = (await headers()).get("origin");
  if (!origin) {
    return { error: "Could not build the sign-in link." };
  }

  const cookieStore = await cookies();
  cookieStore.set(AUTH_NEXT_COOKIE, safeNext(nextPath), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60,
  });

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: normalized,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: `${origin}/auth/callback`,
    },
  });

  if (error) return { error: error.message };
  return { ok: true };
}

export async function logout() {
  if (hasSupabaseEnv()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
