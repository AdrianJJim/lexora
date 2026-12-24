import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "./config";

type CookieToSet = { name: string; value: string; options?: CookieOptions };

function isLawyerPath(pathname: string): boolean {
  return pathname === "/app" || pathname.startsWith("/app/");
}

function isClientPortalPath(pathname: string): boolean {
  return pathname === "/portal" || pathname.startsWith("/portal/");
}

function isProtectedPath(pathname: string): boolean {
  return isLawyerPath(pathname) || isClientPortalPath(pathname);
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

  // Enforce "Recuérdame" = false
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

  if (user) {
    const needsRoleResolution =
      isProtectedPath(pathname) ||
      pathname === "/login" ||
      pathname === "/register";

    if (needsRoleResolution) {
      let role: "lawyer" | "client" =
        user.user_metadata?.role === "client" ? "client" : "lawyer";

      const { data: profileData } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (
        profileData &&
        (profileData as { role?: string }).role === "client"
      ) {
        role = "client";
      } else if (
        profileData &&
        (profileData as { role?: string }).role === "lawyer"
      ) {
        role = "lawyer";
      }

      if (pathname === "/login" || pathname === "/register") {
        const destUrl = request.nextUrl.clone();
        destUrl.pathname = role === "client" ? "/portal" : "/app";
        destUrl.search = "";
        return NextResponse.redirect(destUrl);
      }

      // Aislamiento estricto entre rol Cliente (/portal) y rol Abogado (/app)
      if (role === "client" && isLawyerPath(pathname)) {
        const portalUrl = request.nextUrl.clone();
        portalUrl.pathname = "/portal";
        portalUrl.search = "";
        return NextResponse.redirect(portalUrl);
      }

      if (role === "lawyer" && isClientPortalPath(pathname)) {
        const appUrl = request.nextUrl.clone();
        appUrl.pathname = "/app";
        appUrl.search = "";
        return NextResponse.redirect(appUrl);
      }
    }
  }

  return supabaseResponse;
}
