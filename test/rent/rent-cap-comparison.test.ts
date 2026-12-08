/**
 * Rent cap: the calculation that decides on a red flag.
 *
 * These amounts are shown to the submitter then to the manager, and drive the
 * declaration of a rent supplement at MyNotary. A wrong excess here would
 * produce either an unjustified alert or, much worse, an excess that goes
 * unnoticed.
 */
import { describe, expect, it } from "vitest";
import { compareRentToCap, rentCapExcessMessage, parseEnteredNumber } from "../../src/rent/rent-cap-comparison";

describe("parsing an amount typed on the keyboard", () => {
  it("accepts the French decimal comma and attached units", () => {
    expect(parseEnteredNumber("12,80")).toBe(12.8);
    expect(parseEnteredNumber("12.8 €")).toBe(12.8);
    expect(parseEnteredNumber(" 1 180,40 ")).toBe(1180.4);
    expect(parseEnteredNumber(12)).toBe(12);
  });

  it("does not make a number out of nothing", () => {
    expect(parseEnteredNumber("")).toBeNull();
    expect(parseEnteredNumber(null)).toBeNull();
    expect(parseEnteredNumber("abc")).toBeNull();
  });
});

describe("comparison with the cap", () => {
  it("computes the maximum rent and declares it compliant", () => {
    const c = compareRentToCap("12,80", 58.5, "690")!;
    expect(c.loyerMaximum).toBe(748.8); // 12.80 x 58.5
    expect(c.depasse).toBe(false);
    expect(c.ecartEuros).toBe(0);
    expect(c.ecartPourcent).toBe(0);
  });

  it("flags an excess with the gap in euros AND as a percentage", () => {
    const c = compareRentToCap("12,80", 58.5, "790")!;
    expect(c.loyerMaximum).toBe(748.8);
    expect(c.depasse).toBe(true);
    expect(c.ecartEuros).toBe(41.2); // 790 - 748.8
    // 41.2 / 748.8 = 5.502... -> 5.5 %
    expect(c.ecartPourcent).toBe(5.5);
  });

  it("a rent EQUAL to the cap is compliant, not exceeding", () => {
    // The boundary matters: a rent exactly at the cap is lawful, and raising an
    // alert there would make the manager doubt everything else.
    const c = compareRentToCap(11, 40, 440)!;
    expect(c.loyerMaximum).toBe(440);
    expect(c.depasse).toBe(false);
  });

  it("gives the maximum even without a known rent, to pre-fill the box", () => {
    const c = compareRentToCap("12", 63.45, "")!;
    expect(c.loyerMaximum).toBe(761.4);
    expect(c.loyerDemande).toBeNull();
    expect(c.depasse).toBe(false);
  });

  it("compares nothing without a cap or without an area", () => {
    expect(compareRentToCap("", 58.5, "690")).toBeNull();
    expect(compareRentToCap("12,80", null, "690")).toBeNull();
    expect(compareRentToCap("0", 58.5, "690")).toBeNull();
    expect(compareRentToCap("12,80", 0, "690")).toBeNull();
  });

  it("the flag message carries the three useful figures", () => {
    const m = rentCapExcessMessage(compareRentToCap("12,80", 58.5, "790")!);
    expect(m).toContain("41.20");
    expect(m).toContain("5.5");
    expect(m).toContain("748.80");
  });
});
