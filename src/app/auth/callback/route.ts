import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getUserRole } from "@/lib/supabase/auth-cache";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");

  if (!isSupabaseConfigured() || !code) {
    return NextResponse.redirect(`${origin}/login?error=oauth_callback`);
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }

  const role = await getUserRole(supabase, data.user.id);
  const defaultDest = role === "client" ? "/portal" : "/app";
  const allowedPrefix = role === "client" ? "/portal" : "/app";
  const safeNext =
    next && next.startsWith(allowedPrefix) ? next : defaultDest;

  const response = NextResponse.redirect(`${origin}${safeNext}`);
  response.cookies.set("lexora-remember", "1", {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
