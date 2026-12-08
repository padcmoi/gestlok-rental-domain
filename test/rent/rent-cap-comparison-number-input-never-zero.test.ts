/**
 * THE "SILENT 0" OF THE VALIDATION SCREEN (finding A.3 of the 16/08 audit).
 *
 * On the mandate sending screen (EnvoiMandat.vue), a number field emptied or
 * reduced to its unit ("€") went out as 0 to MyNotary: duration 0 months,
 * rate 0 %, under a valid identifier, accepted and written into the deed
 * without any alert. The cause: Number("") is 0, not NaN.
 *
 * EnvoiMandat.vue now delegates its number parsing to parseEnteredNumber
 * (rent-cap-comparison.ts): NO DIGIT = null, never 0, and a null field blocks
 * the sending instead of going out. These cases pin the exact contract the
 * screen relies on; if someone "simplifies" parseEnteredNumber by removing the
 * remaining digit test, this file breaks and names the stake.
 */
import { describe, expect, it } from "vitest";
import { parseEnteredNumber } from "../../src/rent/rent-cap-comparison";

describe("a number field of the sending screen never goes out as 0", () => {
  it("rejects an emptied field (null, never 0)", () => {
    expect(parseEnteredNumber("")).toBeNull();
    expect(parseEnteredNumber(null)).toBeNull();
    expect(parseEnteredNumber(undefined)).toBeNull();
  });

  it("rejects a field reduced to its unit or to text, without any digit", () => {
    // The exact case of the finding: only "€" is left in the field.
    expect(parseEnteredNumber("€")).toBeNull();
    expect(parseEnteredNumber(" % ")).toBeNull();
    expect(parseEnteredNumber("mois")).toBeNull();
    expect(parseEnteredNumber("à définir")).toBeNull();
  });

  it('does not confuse "rejected" with "intended zero"', () => {
    // A TYPED 0 is a value from the manager; only a 0 MADE UP from nothing is
    // forbidden.
    expect(parseEnteredNumber("0")).toBe(0);
    expect(parseEnteredNumber(0)).toBe(0);
  });

  it("keeps reading French inputs as before", () => {
    expect(parseEnteredNumber("8,25")).toBe(8.25);
    expect(parseEnteredNumber("1 180,40 €")).toBe(1180.4);
    expect(parseEnteredNumber("12 mois")).toBe(12);
  });
});
