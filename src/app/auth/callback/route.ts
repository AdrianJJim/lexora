import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getUserRole } from "@/lib/supabase/auth-cache";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const next = searchParams.get("next");
  const isRecovery = next === "/reset-password" || type === "recovery";

  const clearOauthCookies = (res: NextResponse) => {
    res.cookies.set("lexora-oauth-role", "", { path: "/", maxAge: 0 });
    res.cookies.set("lexora-oauth-invite", "", { path: "/", maxAge: 0 });
    return res;
  };

  if (!isSupabaseConfigured() || (!code && !(tokenHash && type === "recovery"))) {
    return NextResponse.redirect(
      isRecovery
        ? `${origin}/reset-password?error=expired_link`
        : `${origin}/login?error=oauth_callback`
    );
  }

  const supabase = await createServerSupabaseClient();
  let user = null;
  let authError = null;

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    user = data.user;
    authError = error;
  } else if (tokenHash && type === "recovery") {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "recovery",
    });
    user = data.user;
    authError = error;
  }

  if (authError || !user) {
    return clearOauthCookies(
      NextResponse.redirect(
        isRecovery
          ? `${origin}/reset-password?error=expired_link`
          : `${origin}/login?error=oauth_failed`
      )
    );
  }

  // Flujo de recuperación de contraseña (válido tanto para abogados como para clientes)
  if (isRecovery) {
    const recoveryRes = NextResponse.redirect(`${origin}/reset-password`);
    recoveryRes.cookies.set("lexora-remember", "1", {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
    });
    return clearOauthCookies(recoveryRes);
  }

  const cookieStore = await cookies();
  const oauthRole = cookieStore.get("lexora-oauth-role")?.value;
  const oauthInvite = cookieStore.get("lexora-oauth-invite")?.value?.trim() || "";

  // Caso 1: El cliente inició Google OAuth habiendo introducido un código de invitación
  if (oauthRole === "client" && oauthInvite) {
    const { data: redeemData, error: redeemError } = await supabase.rpc(
      "redeem_portal_invite_code",
      { p_code: oauthInvite }
    );

    const resObj = (redeemData ?? {}) as { ok?: boolean; reason?: string };
    if (redeemError || !resObj.ok) {
      const reason = resObj.reason ?? "invalid_invite";
      // Si ya es una cuenta de abogado con datos, cerrar sesión para no dejarle en limbo
      if (reason === "lawyer_account") {
        await supabase.auth.signOut();
        return clearOauthCookies(
          NextResponse.redirect(
            `${origin}/login?tipo=cliente&error=lawyer_account_google`
          )
        );
      }

      // Si es cliente nuevo sin vincular todavía, fijar rol cliente y mandarlo a /portal para que reintroduzca el código
      await supabase.rpc("ensure_pending_client_role");
      const portalFallback = NextResponse.redirect(
        `${origin}/portal?invite_error=${encodeURIComponent(reason)}`
      );
      portalFallback.cookies.set("lexora-remember", "1", {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 30,
      });
      return clearOauthCookies(portalFallback);
    }

    await supabase.auth.updateUser({ data: { role: "client" } });
    const okClientRes = NextResponse.redirect(`${origin}/portal`);
    okClientRes.cookies.set("lexora-remember", "1", {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
    });
    return clearOauthCookies(okClientRes);
  }

  // Caso 2: El cliente pulsó "Iniciar sesión con Google" desde la pestaña Cliente sin código
  if (oauthRole === "client") {
    const { data: ensureData, error: ensureErr } = await supabase.rpc(
      "ensure_pending_client_role"
    );
    const ensureObj = (ensureData ?? {}) as {
      ok?: boolean;
      reason?: string;
    };

    if (!ensureErr && !ensureObj.ok && ensureObj.reason === "lawyer_account") {
      await supabase.auth.signOut();
      return clearOauthCookies(
        NextResponse.redirect(
          `${origin}/login?tipo=cliente&error=lawyer_account_google`
        )
      );
    }

    await supabase.auth.updateUser({ data: { role: "client" } });
    const clientPortalRes = NextResponse.redirect(`${origin}/portal`);
    clientPortalRes.cookies.set("lexora-remember", "1", {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
    });
    return clearOauthCookies(clientPortalRes);
  }

  // Caso 3: Acceso estándar (o pestaña Abogado)
  const role = await getUserRole(supabase, user.id);

  if (oauthRole === "lawyer" && role === "client") {
    await supabase.auth.signOut();
    return clearOauthCookies(
      NextResponse.redirect(`${origin}/login?tipo=cliente&error=client_account_google`)
    );
  }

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
  return clearOauthCookies(response);
}
