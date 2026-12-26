import { describe, expect, it } from "vitest";
import { countUnreadChats, formatUnreadChatsBadge } from "./unread";

describe("unread chats counter", () => {
  it("devuelve 0 cuando no hay mensajes pendientes", () => {
    expect(countUnreadChats([])).toBe(0);
    expect(countUnreadChats(null)).toBe(0);
    expect(countUnreadChats(undefined)).toBe(0);
  });

  it("cuenta chats distintos y no mensajes individuales", () => {
    const rows = [
      { client_id: "cliente-1" },
      { client_id: "cliente-1" },
      { client_id: "cliente-1" },
      { client_id: "cliente-2" },
    ];
    expect(countUnreadChats(rows)).toBe(2);
  });

  it("cuenta 1 chat para el cliente aunque el abogado haya enviado varios mensajes", () => {
    const rows = [
      { client_id: "mi-ficha" },
      { client_id: "mi-ficha" },
      { client_id: "mi-ficha" },
    ];
    expect(countUnreadChats(rows)).toBe(1);
  });

  it("ignora entradas vacías o nulas", () => {
    const rows = [
      { client_id: null },
      { client_id: "" },
      { client_id: "   " },
      { client_id: "cliente-3" },
    ];
    expect(countUnreadChats(rows)).toBe(1);
  });

  it("formatea correctamente la bolita del badge", () => {
    expect(formatUnreadChatsBadge(0)).toBe("");
    expect(formatUnreadChatsBadge(-2)).toBe("");
    expect(formatUnreadChatsBadge(1)).toBe("1");
    expect(formatUnreadChatsBadge(12)).toBe("12");
    expect(formatUnreadChatsBadge(99)).toBe("99");
    expect(formatUnreadChatsBadge(100)).toBe("99+");
    expect(formatUnreadChatsBadge(250)).toBe("99+");
  });
});
