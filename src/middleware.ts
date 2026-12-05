import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/offline.html", "/manifest.webmanifest", "/icon", "/apple-icon", "/print-helper/", "/sw.js", "/my/", "/t/", "/api/cron/", "/api/wallet/", "/api/ziina/", "/api/robot/", "/.well-known/"];
// Exact public paths (a prefix would also open e.g. /menu for "/me").
const PUBLIC_EXACT = ["/my"];
// Paths that never need a login check, so the middleware skips the auth call for them entirely.
// Customers' stamp card pages (/my), table menus for ordering by QR (/t), their Wallet cards (/api/wallet) and the scheduled jobs have no staff login either.
const STATIC_PATHS = ["/offline.html", "/manifest.webmanifest", "/icon", "/apple-icon", "/print-helper/", "/sw.js", "/my/", "/t/", "/api/cron/", "/api/wallet/", "/api/ziina/", "/api/robot/", "/.well-known/"];

export async function middleware(request: NextRequest) {
  if (STATIC_PATHS.some((p) => request.nextUrl.pathname.startsWith(p)) || PUBLIC_EXACT.includes(request.nextUrl.pathname)) return NextResponse.next();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(list) {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Verifies the login token (locally when Supabase signing keys are on) and refreshes it when it expires.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub;

  const path = request.nextUrl.pathname;
  if (!user && !PUBLIC_PATHS.some((p) => path.startsWith(p)) && !PUBLIC_EXACT.includes(path)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // Remember the page that was asked for (a shared link, a notification, an app shortcut), so
    // signing in continues there instead of at Home.
    const wanted = path + request.nextUrl.search;
    url.search = request.method === "GET" && path !== "/" && !path.startsWith("/api/") ? `?next=${encodeURIComponent(wanted)}` : "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)"],
};
