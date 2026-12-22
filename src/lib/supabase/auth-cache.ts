import { cache } from "react";
import { createServerSupabaseClient } from "./server";
import type { Profile } from "@/types/database";

export const getCurrentUser = cache(async () => {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("profiles")
    .select(
      "id, first_name, last_name, full_name, firm_name, bar_number, avatar_url, created_at, updated_at"
    )
    .eq("id", user.id)
    .maybeSingle();

  return data as Profile | null;
});
