import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "./server";
import type { Profile, UserRole } from "@/types/database";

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
  // Seleccionar '*' para mantener compatibilidad antes/después de ejecutar 004_client_portal.sql
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  return data as Profile | null;
});

export async function getUserRole(
  supabase?: SupabaseClient,
  userId?: string
): Promise<UserRole> {
  if (!supabase || !userId) {
    const profile = await getCurrentProfile();
    if (profile?.role === "client") return "client";
    const user = await getCurrentUser();
    return user?.user_metadata?.role === "client" ? "client" : "lawyer";
  }

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  return (data as Profile | null)?.role === "client" ? "client" : "lawyer";
}
