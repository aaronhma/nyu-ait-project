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
  const type = url.searchParams.get("type") as EmailOtpType | null; // checked against OTP_TYPES

  let error: { message: string } | null = { message: "The sign-in link is invalid or expired." };
  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else if (tokenHash && type && OTP_TYPES.has(type)) {
    ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type }));
  }

  if (!error) {
    cookieStore.set(AUTH_NEXT_COOKIE, "", { path: "/", maxAge: 0 });
    return redirectTo(next);
  }

  return redirectTo(`/login?${new URLSearchParams({ error: error.message })}`);
}

// A relative Location keeps the browser on the host it used. Behind Render's
// proxy, request.url reads https://localhost:<PORT>, so absolute URLs built
// from it send users to localhost.
function redirectTo(path: string) {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}
