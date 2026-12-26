export const UNREAD_CHATS_UPDATED_EVENT = "lexora:unread-chats-updated";

export interface UnreadMessageClientRef {
  client_id?: string | null;
}

/**
 * Cuenta el número de conversaciones (chats) distintas que tienen al menos
 * un mensaje sin leer, agrupadas por `client_id`.
 */
export function countUnreadChats(
  rows: ReadonlyArray<UnreadMessageClientRef> | null | undefined
): number {
  if (!rows || rows.length === 0) return 0;
  const uniqueClients = new Set<string>();
  for (const row of rows) {
    const id = typeof row.client_id === "string" ? row.client_id.trim() : "";
    if (id) uniqueClients.add(id);
  }
  return uniqueClients.size;
}

/** Formatea el contador de la bolita (máx. "99+"). */
export function formatUnreadChatsBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "";
  const safe = Math.floor(count);
  return safe > 99 ? "99+" : String(safe);
}

/** Notifica a la barra lateral que debe refrescar el contador de chats sin leer. */
export function notifyUnreadChatsUpdated(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(UNREAD_CHATS_UPDATED_EVENT));
}
