import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "./config";

type CookieToSet = { name: string; value: string; options?: CookieOptions };

function isProtectedPath(pathname: string): boolean {
  return pathname === "/app" || pathname.startsWith("/app/");
}

export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const config = getSupabaseConfig();

  // Landing ("/"), login, register, oauth callback, and public APIs are accessible without auth.
  if (!config) {
    if (isProtectedPath(pathname)) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Enforce "Recuérdame" = false: if user logged in without Remember Me,
  // `lexora-remember=0` persists while `lexora-session-alive` is a session cookie
  // that expires when the browser closes.
  const rememberCookie = request.cookies.get("lexora-remember")?.value;
  const sessionAliveCookie = request.cookies.get("lexora-session-alive")?.value;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user && rememberCookie === "0" && !sessionAliveCookie) {
    await supabase.auth.signOut();
    supabaseResponse.cookies.delete("lexora-remember");
    if (isProtectedPath(pathname)) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      const redirectResponse = NextResponse.redirect(loginUrl);
      redirectResponse.cookies.delete("lexora-remember");
      return redirectResponse;
    }
    return supabaseResponse;
  }

  if (!user && isProtectedPath(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && (pathname === "/login" || pathname === "/register")) {
    const appUrl = request.nextUrl.clone();
    appUrl.pathname = "/app";
    appUrl.search = "";
    return NextResponse.redirect(appUrl);
  }

  return supabaseResponse;
}
