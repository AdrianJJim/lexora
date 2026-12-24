import { describe, expect, it } from "vitest";
import {
  clientInviteRegisterSchema,
  formatInviteCodeDisplay,
  generateInviteCode,
  mapInviteReasonMessage,
  normalizeInviteCode,
} from "./portal";

describe("Portal del Cliente — códigos de invitación", () => {
  it("genera códigos legibles con prefijo LX y 8 caracteres sin caracteres ambiguos", () => {
    const code = generateInviteCode();
    expect(code).toMatch(/^LX-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
  });

  it("normaliza y formatea códigos introducidos con espacios o minúsculas", () => {
    expect(normalizeInviteCode("lx-4k9m 2p7q")).toBe("LX4K9M2P7Q");
    expect(formatInviteCodeDisplay("lx4k9m2p7q")).toBe("LX-4K9M-2P7Q");
    expect(formatInviteCodeDisplay("4k9m-2p7q")).toBe("LX-4K9M-2P7Q");
  });

  it("valida el registro de cliente con código de invitación y contraseña fuerte", () => {
    const valid = clientInviteRegisterSchema.safeParse({
      inviteCode: "lx-4k9m-2p7q",
      firstName: "Lucía",
      lastName: "Pérez",
      email: "lucia.cliente@example.com",
      password: "Password1!",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.inviteCode).toBe("LX4K9M2P7Q");
    }

    const shortCode = clientInviteRegisterSchema.safeParse({
      inviteCode: "123",
      firstName: "Lucía",
      lastName: "Pérez",
      email: "lucia.cliente@example.com",
      password: "Password1!",
    });
    expect(shortCode.success).toBe(false);

    const weakPwd = clientInviteRegisterSchema.safeParse({
      inviteCode: "LX-4K9M-2P7Q",
      firstName: "Lucía",
      lastName: "Pérez",
      email: "lucia.cliente@example.com",
      password: "password",
    });
    expect(weakPwd.success).toBe(false);
  });

  it("mapea razones de rechazo de invitación a mensajes claros en español", () => {
    expect(mapInviteReasonMessage("already_used")).toContain("Ya tengo cuenta");
    expect(mapInviteReasonMessage("already_linked_other")).toContain("otro portal");
    expect(mapInviteReasonMessage("lawyer_account")).toContain("Abogado");
    expect(mapInviteReasonMessage("expired")).toContain("caducado");
    expect(mapInviteReasonMessage("disabled")).toContain("desactivado");
    expect(mapInviteReasonMessage("not_found")).toContain("no es válido");
  });
});
