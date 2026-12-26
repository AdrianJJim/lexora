import type { SupabaseClient } from "@supabase/supabase-js";
import { countUnreadChats } from "./unread";

/**
 * Número de chats (clientes activos) con mensajes pendientes de leer por el abogado.
 */
export async function getLawyerUnreadChatsCount(
  supabase: SupabaseClient,
  lawyerUserId: string
): Promise<number> {
  try {
    const { data, error } = await supabase
      .from("client_messages")
      .select("client_id, clients!inner(id)")
      .eq("user_id", lawyerUserId)
      .eq("sender_role", "client")
      .eq("read_by_lawyer", false)
      .is("clients.deleted_at", null);

    if (!error) {
      return countUnreadChats(data as Array<{ client_id?: string | null }>);
    }

    // Fallback si la relación no resuelve en caché de esquema
    const fallback = await supabase
      .from("client_messages")
      .select("client_id")
      .eq("user_id", lawyerUserId)
      .eq("sender_role", "client")
      .eq("read_by_lawyer", false);

    if (fallback.error) return 0;
    return countUnreadChats(
      fallback.data as Array<{ client_id?: string | null }>
    );
  } catch {
    return 0;
  }
}

/**
 * Número de chats con mensajes del abogado pendientes de leer en el Portal del Cliente.
 */
export async function getClientUnreadChatsCount(
  supabase: SupabaseClient
): Promise<number> {
  try {
    const { data, error } = await supabase
      .from("client_messages")
      .select("client_id")
      .eq("channel", "portal")
      .eq("sender_role", "lawyer")
      .eq("read_by_client", false);

    if (error) return 0;
    return countUnreadChats(data as Array<{ client_id?: string | null }>);
  } catch {
    return 0;
  }
}
