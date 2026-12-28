import { describe, expect, it } from "vitest";
import { deadlineSchema } from "./deadlines";

describe("deadlineSchema", () => {
  const baseInput = {
    title: "Contestar a la demanda",
    itemType: "plazo" as const,
    dueDate: "2026-06-15",
    priority: "alta" as const,
  };

  it("allows omitting status for backwards compatibility", () => {
    const parsed = deadlineSchema.safeParse(baseInput);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBeUndefined();
    }
  });

  it("accepts pendiente and completado statuses", () => {
    const completed = deadlineSchema.safeParse({
      ...baseInput,
      status: "completado",
    });
    expect(completed.success).toBe(true);
    if (completed.success) {
      expect(completed.data.status).toBe("completado");
    }

    const pending = deadlineSchema.safeParse({
      ...baseInput,
      status: "pendiente",
    });
    expect(pending.success).toBe(true);
    if (pending.success) {
      expect(pending.data.status).toBe("pendiente");
    }
  });

  it("rejects invalid status values", () => {
    const invalid = deadlineSchema.safeParse({
      ...baseInput,
      status: "cancelado",
    });
    expect(invalid.success).toBe(false);
  });
});
