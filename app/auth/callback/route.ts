import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_NEXT_COOKIE, safeNext } from "@/lib/auth-redirect";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

export async function GET(request: Request) {
  const url = new URL(request.url);
  const cookieStore = await cookies();
  const next = safeNext(cookieStore.get(AUTH_NEXT_COOKIE)?.value);
  const supabase = await createClient();

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");

  let errorMessage = "The sign-in link is invalid or expired.";

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return finish(url.origin, next, cookieStore);
    errorMessage = error.message;
  } else if (tokenHash && type && OTP_TYPES.has(type as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    if (!error) return finish(url.origin, next, cookieStore);
    errorMessage = error.message;
  }

  const login = new URL("/login", url.origin);
  login.searchParams.set("error", errorMessage);
  return NextResponse.redirect(login);
}

function finish(
  origin: string,
  next: string,
  cookieStore: Awaited<ReturnType<typeof cookies>>,
) {
  cookieStore.set(AUTH_NEXT_COOKIE, "", { path: "/", maxAge: 0 });
  return NextResponse.redirect(new URL(next, origin));
}
