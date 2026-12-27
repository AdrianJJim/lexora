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
