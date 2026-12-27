import { describe, expect, it } from "vitest";
import {
  formatPhoneWithPrefix,
  parsePhoneWithPrefix,
  toWhatsAppDigits,
} from "./prefixes";

describe("phone prefixes helpers", () => {
  it("parses Spanish and UK international numbers accurately", () => {
    expect(parsePhoneWithPrefix("+34 612 345 678")).toEqual({
      prefix: "+34",
      nationalNumber: "612 345 678",
    });
    expect(parsePhoneWithPrefix("+44 7700 900123")).toEqual({
      prefix: "+44",
      nationalNumber: "7700 900123",
    });
    expect(parsePhoneWithPrefix("+351 912 345 678")).toEqual({
      prefix: "+351",
      nationalNumber: "912 345 678",
    });
    expect(parsePhoneWithPrefix("0033 6 12 34 56 78")).toEqual({
      prefix: "+33",
      nationalNumber: "6 12 34 56 78",
    });
  });

  it("falls back to default prefix for bare national numbers", () => {
    expect(parsePhoneWithPrefix("612 345 678")).toEqual({
      prefix: "+34",
      nationalNumber: "612 345 678",
    });
    expect(parsePhoneWithPrefix("", "+44")).toEqual({
      prefix: "+44",
      nationalNumber: "",
    });
  });

  it("formats phone with prefix and returns empty when local number is blank", () => {
    expect(formatPhoneWithPrefix("+34", "")).toBe("");
    expect(formatPhoneWithPrefix("+34", "   ")).toBe("");
    expect(formatPhoneWithPrefix("+44", "7700 900123")).toBe("+44 7700 900123");
    expect(formatPhoneWithPrefix("+34", "+44 7700 900123")).toBe(
      "+44 7700 900123"
    );
  });

  it("builds WhatsApp digits for national and international numbers", () => {
    expect(toWhatsAppDigits("612 345 678")).toBe("34612345678");
    expect(toWhatsAppDigits("+34 612 345 678")).toBe("34612345678");
    expect(toWhatsAppDigits("+44 7700 900123")).toBe("447700900123");
    expect(toWhatsAppDigits("00351 912 345 678")).toBe("351912345678");
    expect(toWhatsAppDigits("")).toBe("");
  });
});
