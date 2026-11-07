import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { hasSupabaseEnv, MISSING_SUPABASE_ENV, publishableSupabaseEnv } from "@/lib/supabase/env";

const PUBLIC_PREFIXES = ["/markets", "/login", "/auth", "/api/markets"];

// The path itself and anything below it: "/login" and "/login/x", but not "/loginx".
function isUnder(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

// Refreshes the Supabase session, then sends visitors on private pages to sign in.
export async function proxy(request: NextRequest) {
  const configured = hasSupabaseEnv();
  let response = NextResponse.next({ request });
  let signedIn = false;

  if (configured) {
    const { url, key } = publishableSupabaseEnv();
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          for (const [header, value] of Object.entries(headers ?? {})) response.headers.set(header, value);
        },
      },
    });

    // Do not run code between createServerClient and getClaims(). Anything in
    // between makes expired sessions sign the user out at random.
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims);
  }

  const { pathname } = request.nextUrl;
  const register = isUnder(pathname, "/register");
  const isPublic = pathname === "/" || PUBLIC_PREFIXES.some((prefix) => isUnder(pathname, prefix));

  if (signedIn && (pathname === "/login" || register)) return redirect(request, response, "/");
  if (register) return redirect(request, response, "/login");
  if (!signedIn && !isPublic) {
    const param: [string, string] = configured ? ["next", pathname] : ["error", MISSING_SUPABASE_ENV];
    return redirect(request, response, "/login", param);
  }
  return response;
}

// Without `param` the query string is dropped; with it, the query string is kept
// and `param` is added. Refreshed session cookies and cache headers carry over.
function redirect(
  request: NextRequest,
  session: NextResponse,
  pathname: string,
  param?: [string, string],
) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  if (param) url.searchParams.set(...param);
  else url.search = "";

  const response = NextResponse.redirect(url);
  session.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = session.headers.get(header);
    if (value) response.headers.set(header, value);
  }
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - image files
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
