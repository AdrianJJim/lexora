import { describe, expect, it } from "vitest";
import {
  getAiLanguageDirective,
  getRequestLocale,
  normalizeLocale,
  readLocaleFromCookieHeader,
} from "./locale";
import { translateTextToEnGb } from "./en-gb-dictionary";

describe("i18n locale helpers", () => {
  it("normalises locale values to es or en-GB", () => {
    expect(normalizeLocale("en-GB")).toBe("en-GB");
    expect(normalizeLocale("en")).toBe("en-GB");
    expect(normalizeLocale("UK")).toBe("en-GB");
    expect(normalizeLocale("es")).toBe("es");
    expect(normalizeLocale(undefined)).toBe("es");
  });

  it("reads locale from cookie header and request", () => {
    expect(
      readLocaleFromCookieHeader("foo=bar; lexora-locale=en-GB; a=1")
    ).toBe("en-GB");
    expect(readLocaleFromCookieHeader("foo=bar")).toBe("es");

    const req = new Request("https://example.com/api/ai/chat", {
      headers: { cookie: "lexora-locale=en-GB" },
    });
    expect(getRequestLocale(req)).toBe("en-GB");
    expect(getRequestLocale(req, "es")).toBe("es");
  });

  it("builds UK English AI directive when en-GB is active", () => {
    const directive = getAiLanguageDirective("en-GB");
    expect(directive).toContain("British English");
    expect(directive).toContain("organisation");
  });
});

describe("translateTextToEnGb", () => {
  it("translates exact phrases and preserves required asterisks and whitespace", () => {
    expect(translateTextToEnGb("Gestión Jurídica")).toBe("Legal Management");
    expect(translateTextToEnGb("  Correo electrónico * ")).toBe(
      "  Email address * "
    );
    expect(translateTextToEnGb("Crear una cuenta")).toBe("Create an account");
    expect(translateTextToEnGb("Teléfono *")).toBe("Phone number *");
  });

  it("translates login/register loading labels and split JSX dashboard nodes", () => {
    expect(translateTextToEnGb("Verificando credenciales...")).toBe(
      "Verifying credentials..."
    );
    expect(translateTextToEnGb("Entrando al despacho...")).toBe(
      "Opening your practice..."
    );
    expect(translateTextToEnGb("Abriendo tu portal...")).toBe(
      "Opening your portal..."
    );
    expect(translateTextToEnGb("Creando cuenta...")).toBe("Creating account...");
    expect(translateTextToEnGb("Hola, ")).toBe("Hello, ");
    expect(translateTextToEnGb("Pulsa ")).toBe("Press ");
    expect(
      translateTextToEnGb(
        " en cualquier momento para encontrar un cliente, expediente o documento al instante."
      )
    ).toBe(
      " at any time to find a client, matter or document instantly."
    );
    expect(translateTextToEnGb("Documentos recientes")).toBe("Recent documents");
    expect(translateTextToEnGb("Ver archivo")).toBe("View archive");
  });

  it("normalises multiline JSX whitespace and translates split portal fragments", () => {
    expect(
      translateTextToEnGb(
        "Cuando un cliente llama,\n          encuentras su ficha, su estado procesal,\n          sus plazos y toda su documentación en un solo sitio y en segundos."
      )
    ).toBe(
      "When a client rings, you can find their profile, procedural status, deadlines and full documentation in one place in seconds."
    );
    expect(translateTextToEnGb("Bienvenido al portal de clientes de ")).toBe(
      "Welcome to the client portal of "
    );
    expect(
      translateTextToEnGb(
        ". Consulta tus asuntos, próximas citas, documentos, firmas y facturas."
      )
    ).toBe(
      ". View your matters, upcoming appointments, documents, signatures and invoices."
    );
    expect(translateTextToEnGb("Pendientes de tu firma (")).toBe(
      "Awaiting your signature ("
    );
    expect(translateTextToEnGb("Vence 28/12/2026")).toBe("Due 28/12/2026");
    expect(translateTextToEnGb(" · Gracia 29/12/2026")).toBe(
      " · Grace 29/12/2026"
    );
    expect(translateTextToEnGb(" · Exp. 2026/0011")).toBe(" · Matter 2026/0011");
  });

  it("translates structured dynamic UI patterns safely", () => {
    expect(translateTextToEnGb("Pendientes de tu firma (3)")).toBe(
      "Awaiting your signature (3)"
    );
    expect(translateTextToEnGb("Hola, María López")).toBe("Hello, María López");
    expect(translateTextToEnGb("En 5 d")).toBe("In 5 d");
  });

  it("does not alter user-specific data or unrecognised prose", () => {
    expect(translateTextToEnGb("Construcciones Guadalquivir S.L.")).toBe(
      "Construcciones Guadalquivir S.L."
    );
    expect(translateTextToEnGb("2026/0014")).toBe("2026/0014");
  });
});
