import { describe, expect, it } from "vitest";
import {
  callRequestSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  mapAuthError,
  registerSchema,
  resetPasswordSchema,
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

  it("validates forgot password email requests", () => {
    const valid = forgotPasswordSchema.safeParse({
      email: "  abogada@lexora.es ",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe("abogada@lexora.es");
    }

    expect(forgotPasswordSchema.safeParse({ email: "" }).success).toBe(false);
    expect(forgotPasswordSchema.safeParse({ email: "no-es-correo" }).success).toBe(
      false
    );
  });

  it("validates password reset with strong rules and matching confirmation", () => {
    expect(
      resetPasswordSchema.safeParse({
        password: "NuevaClave2027!",
        confirmPassword: "NuevaClave2027!",
      }).success
    ).toBe(true);

    expect(
      resetPasswordSchema.safeParse({
        password: "NuevaClave2027!",
        confirmPassword: "OtraClave2027!",
      }).success
    ).toBe(false);

    expect(
      resetPasswordSchema.safeParse({
        password: "debil",
        confirmPassword: "debil",
      }).success
    ).toBe(false);
  });

  it("maps Supabase auth errors to clear Spanish messages", () => {
    expect(mapAuthError("Invalid login credentials")).toContain("incorrectos");
    expect(mapAuthError("Provider is not enabled")).toContain("Google");
    expect(
      mapAuthError("New password should be different from the old password.")
    ).toContain("diferente");
    expect(mapAuthError("Email link is invalid or has expired")).toContain(
      "caducado"
    );
    expect(
      mapAuthError("For security purposes, you can only request this after 45 seconds.")
    ).toContain("Espera");
    expect(
      mapAuthError('Email address "sofia.mendoza@example.com" is invalid')
    ).toContain("@example.com");
    expect(mapAuthError("Error sending confirmation mail")).toContain("SMTP");
    expect(mapAuthError("Database error saving new user")).toContain(
      "base de datos"
    );
  });
});
