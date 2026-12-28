import { NextResponse } from "next/server";
import { normalizeInviteCode } from "@/lib/validation/portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      role?: "lawyer" | "client";
      inviteCode?: string;
    };

    const role = body.role === "client" ? "client" : "lawyer";
    const inviteCode =
      role === "client" && body.inviteCode
        ? normalizeInviteCode(body.inviteCode)
        : "";

    const isProd = process.env.NODE_ENV === "production";
    const response = NextResponse.json({ ok: true });

    response.cookies.set("lexora-oauth-role", role, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      maxAge: 600,
    });

    if (inviteCode) {
      response.cookies.set("lexora-oauth-invite", inviteCode, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        maxAge: 600,
      });
    } else {
      response.cookies.set("lexora-oauth-invite", "", {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        maxAge: 0,
      });
    }

    return response;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
