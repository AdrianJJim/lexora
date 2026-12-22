import { describe, expect, it } from "vitest";
import {
  callRequestSchema,
  changePasswordSchema,
  loginSchema,
  mapAuthError,
  registerSchema,
  strongPasswordSchema,
} from "./auth";

describe("strongPasswordSchema", () => {
  it("accepts a password meeting all security requirements", () => {
    expect(strongPasswordSchema.safeParse("Lexora2027!").success).toBe(true);
    expect(strongPasswordSchema.safeParse("Despacho.9").success).toBe(true);
    expect(strongPasswordSchema.safeParse("Abogado?12").success).toBe(true);
  });

  it("rejects passwords shorter than 8 characters", () => {
    expect(strongPasswordSchema.safeParse("Ab1!xyz").success).toBe(false);
  });

  it("rejects passwords without uppercase", () => {
    expect(strongPasswordSchema.safeParse("lexora2027!").success).toBe(false);
  });

  it("rejects passwords without numbers", () => {
    expect(strongPasswordSchema.safeParse("LexoraPass!").success).toBe(false);
  });

  it("rejects passwords without special characters", () => {
    expect(strongPasswordSchema.safeParse("Lexora2027").success).toBe(false);
  });
});

describe("auth and profile schemas", () => {
  it("accepts valid login credentials with rememberMe", () => {
    const result = loginSchema.safeParse({
      email: "  abogada@lexora.es ",
      password: "Password123!",
      rememberMe: false,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("abogada@lexora.es");
      expect(result.data.rememberMe).toBe(false);
    }
  });

  it("validates registration with separated firstName and lastName", () => {
    const result = registerSchema.safeParse({
      firstName: "Elena",
      lastName: "Morales Vega",
      firmName: "Morales & Asociados",
      email: "elena@moraleslegal.es",
      password: "ClaveSegura2027!",
    });
    expect(result.success).toBe(true);
  });

  it("enforces current password and confirmation on password change", () => {
    const mismatch = changePasswordSchema.safeParse({
      currentPassword: "OldPassword1!",
      newPassword: "NewPassword2!",
      confirmPassword: "OtherPassword2!",
    });
    expect(mismatch.success).toBe(false);

    const same = changePasswordSchema.safeParse({
      currentPassword: "SamePassword1!",
      newPassword: "SamePassword1!",
      confirmPassword: "SamePassword1!",
    });
    expect(same.success).toBe(false);

    const valid = changePasswordSchema.safeParse({
      currentPassword: "OldPassword1!",
      newPassword: "NewPassword2!",
      confirmPassword: "NewPassword2!",
    });
    expect(valid.success).toBe(true);
  });

  it("validates public call scheduling requests", () => {
    const result = callRequestSchema.safeParse({
      firstName: "Carlos",
      lastName: "Ruiz",
      email: "carlos@ruizabogados.es",
      phone: "600123456",
      firmName: "Ruiz Legal",
      preferredDate: "2027-01-15",
      preferredSlot: "11:00 - 13:00",
      notes: "Despacho de 3 personas",
    });
    expect(result.success).toBe(true);
  });

  it("maps Supabase auth errors to clear Spanish messages", () => {
    expect(mapAuthError("Invalid login credentials")).toContain("incorrectos");
    expect(mapAuthError("Provider is not enabled")).toContain("Google");
  });
});
