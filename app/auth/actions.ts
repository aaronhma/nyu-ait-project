"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";

function authError(path: "/login" | "/register", message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function login(formData: FormData) {
  if (!hasSupabaseEnv()) {
    authError(
      "/login",
      "Add your Supabase URL and publishable key to .env.local.",
    );
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) {
    authError("/login", "Email and password are required.");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) authError("/login", error.message);

  redirect("/");
}

export async function register(formData: FormData) {
  if (!hasSupabaseEnv()) {
    authError(
      "/register",
      "Add your Supabase URL and publishable key to .env.local.",
    );
  }

  const username = String(formData.get("username") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!/^[A-Za-z0-9_]{3,40}$/.test(username)) {
    authError(
      "/register",
      "Username must be 3–40 characters: letters, numbers, and underscores.",
    );
  }
  if (!email.includes("@")) {
    authError("/register", "Enter a valid email address.");
  }
  if (password.length < 8) {
    authError("/register", "Password must be at least 8 characters.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { username } },
  });
  if (error) authError("/register", error.message);

  if (!data.session) {
    redirect(
      `/login?message=${encodeURIComponent("Check your email to confirm your account.")}`,
    );
  }

  redirect("/");
}

export async function logout() {
  if (hasSupabaseEnv()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
