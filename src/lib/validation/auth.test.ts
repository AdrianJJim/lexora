import { describe, expect, it } from "vitest";
import { loginSchema, mapAuthError, registerSchema } from "./auth";

describe("auth validation schemas", () => {
  it("accepts valid login credentials", () => {
    const result = loginSchema.safeParse({
      email: "  abogada@lexora.es ",
      password: "Password123!",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("abogada@lexora.es");
    }
  });

  it("rejects malformed email and short password on login", () => {
    const result = loginSchema.safeParse({
      email: "no-es-correo",
      password: "123",
    });
    expect(result.success).toBe(false);
  });

  it("validates registration fields including firm name", () => {
    const result = registerSchema.safeParse({
      fullName: "Elena Morales",
      firmName: "Morales & Asociados",
      email: "elena@moraleslegal.es",
      password: "ClaveSegura2027!",
    });
    expect(result.success).toBe(true);
  });

  it("maps Supabase auth errors to clear Spanish messages", () => {
    expect(mapAuthError("Invalid login credentials")).toContain("incorrectos");
    expect(mapAuthError("Email not confirmed")).toContain("confirmar");
    expect(mapAuthError("User already registered")).toContain("Ya existe");
  });
});
