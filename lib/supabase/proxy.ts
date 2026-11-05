import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { hasSupabaseEnv, publishableSupabaseEnv } from "@/lib/supabase/env";

const PUBLIC_PATH =
  /^\/$|^\/markets(?:\/|$)|^\/login(?:\/|$)|^\/auth(?:\/|$)/;

function isRegisterPath(pathname: string) {
  return pathname === "/register" || pathname.startsWith("/register/");
}

function isPublicPath(pathname: string) {
  return PUBLIC_PATH.test(pathname);
}

export async function updateSession(request: NextRequest) {
  if (!hasSupabaseEnv()) {
    if (isRegisterPath(request.nextUrl.pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    if (isPublicPath(request.nextUrl.pathname)) {
      return NextResponse.next({ request });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set(
      "error",
      "Add your Supabase URL and publishable key to .env.local.",
    );
    return NextResponse.redirect(url);
  }

  let supabaseResponse = NextResponse.next({ request });
  const { url, key } = publishableSupabaseEnv();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        if (headers) {
          Object.entries(headers).forEach(([header, value]) => {
            supabaseResponse.headers.set(header, value);
          });
        }
      },
    },
  });

  // Do not run code between createServerClient and getClaims(). Anything in
  // between makes expired sessions sign the user out at random.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;
  const { pathname } = request.nextUrl;

  if (user && (pathname === "/login" || isRegisterPath(pathname))) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/";
    redirectUrl.search = "";
    return carrySession(supabaseResponse, NextResponse.redirect(redirectUrl));
  }

  if (isRegisterPath(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.search = "";
    return carrySession(supabaseResponse, NextResponse.redirect(redirectUrl));
  }

  if (!user && !isPublicPath(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("next", pathname);
    return carrySession(supabaseResponse, NextResponse.redirect(redirectUrl));
  }

  return supabaseResponse;
}

function carrySession(sessionResponse: NextResponse, response: NextResponse) {
  sessionResponse.cookies.getAll().forEach((cookie) => {
    response.cookies.set(cookie);
  });
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = sessionResponse.headers.get(header);
    if (value) response.headers.set(header, value);
  }
  return response;
}
