import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  getClientUnreadChatsCount,
  getLawyerUnreadChatsCount,
} from "@/lib/messages/unread-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, unreadChats: 0 },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const role = await getUserRole(supabase, user.id);
  const unreadChats =
    role === "client"
      ? await getClientUnreadChatsCount(supabase)
      : await getLawyerUnreadChatsCount(supabase, user.id);

  return NextResponse.json(
    { ok: true, unreadChats },
    { headers: { "Cache-Control": "no-store" } }
  );
}
