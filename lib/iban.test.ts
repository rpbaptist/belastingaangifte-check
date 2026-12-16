import { describe, expect, it } from "vitest";
import { isInvalidIban } from "./iban";

describe("isInvalidIban", () => {
  it.each(["NL22INGB0673345785", "NL22 INGB 0673 3457 85", "DE89370400440532013000"])(
    "accepts the valid IBAN %s",
    (iban) => {
      expect(isInvalidIban(iban)).toBe(false);
    }
  );

  it("rejects an IBAN with one misread digit", () => {
    expect(isInvalidIban("NL22INGB0673345786")).toBe(true);
  });

  it("rejects an IBAN with two adjacent digits swapped", () => {
    expect(isInvalidIban("NL22INGB0673347585")).toBe(true);
  });

  it.each(["NL22INGB067334578", "NL22INGB06733457855", "NL22INGB0673"])(
    "rejects the Dutch IBAN %s with a missing or extra digit",
    (iban) => {
      expect(isInvalidIban(iban)).toBe(true);
    }
  );

  // Rekeningnummers that are not IBANs carry no checksum, so there is nothing to judge.
  it.each([
    "",
    "johndoe",
    "******ist",
    "NL22 INGB **** **57 85",
    "SAXO1234567",
    "001739943L01",
    "135.689.600",
    "Nummer1926.58.069",
    "2100 3093 2649",
    "johndoe / flatexDEGIRO Bank AG / 0532013000",
  ])("does not judge %j", (value) => {
    expect(isInvalidIban(value)).toBe(false);
  });
});
