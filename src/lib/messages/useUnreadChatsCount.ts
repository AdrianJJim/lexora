"use client";

import { useEffect, useState } from "react";
import { UNREAD_CHATS_UPDATED_EVENT } from "./unread";

const POLL_INTERVAL_MS = 25_000;

/**
 * Mantiene sincronizado el número de chats sin leer en la barra lateral
 * (valor inicial SSR + refresco al navegar, volver a la pestaña, marcar leídos o sondeo suave).
 */
export function useUnreadChatsCount(
  initialCount: number,
  pathname: string
): number {
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    setCount(initialCount);
  }, [initialCount]);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;

    async function refresh() {
      if (!active) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }

      controller?.abort();
      controller = new AbortController();

      try {
        const res = await fetch("/api/messages/unread-chats", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          unreadChats?: number;
        };
        if (active && data.ok && typeof data.unreadChats === "number") {
          setCount(Math.max(0, data.unreadChats));
        }
      } catch {
        // Ignorar abortos o errores transitorios de red
      }
    }

    // Refrescar al cambiar de ruta (p. ej. al abrir Mensajes o salir de un chat)
    void refresh();

    const handleUpdateEvent = () => {
      void refresh();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };

    window.addEventListener(UNREAD_CHATS_UPDATED_EVENT, handleUpdateEvent);
    window.addEventListener("focus", handleUpdateEvent);
    document.addEventListener("visibilitychange", handleVisibility);

    const timer = window.setInterval(() => {
      void refresh();
    }, POLL_INTERVAL_MS);

    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener(UNREAD_CHATS_UPDATED_EVENT, handleUpdateEvent);
      window.removeEventListener("focus", handleUpdateEvent);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(timer);
    };
  }, [pathname]);

  return count;
}
