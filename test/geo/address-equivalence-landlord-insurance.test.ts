import { describe, expect, it } from "vitest";

import { areEquivalentAddresses } from "../../src/geo/address-equivalence";

/**
 * Real case of 06/08/2026, file 6381.
 *
 * The agency fixes the property address ("15" instead of "13"), which thus becomes
 * identical to the landlord insurance certificate's. The screen still flagged
 * a mismatch: the check required the insurance address to CONTAIN the
 * property's word for word. Same place, different order and punctuation, and
 * the check cried disagreement.
 */
const PROPERTY = "15 Avenue Lavoisier, LE VAL-EXEMPLE (DEPARTEMENT-EXEMPLE) 99350";
const INSURANCE = "15 AVENUE LAVOISIER, 99350 LE VAL EXEMPLE";

describe("property address checked against the insurance address", () => {
  it("recognizes the same home despite order and punctuation", () => {
    expect(areEquivalentAddresses(PROPERTY, INSURANCE)).toBe(true);
  });

  it("the hyphen in the town name changes nothing", () => {
    expect(areEquivalentAddresses("LE VAL-EXEMPLE", "LE VAL EXEMPLE")).toBe(true);
  });

  it("the department in parentheses changes nothing", () => {
    expect(
      areEquivalentAddresses("15 Avenue Lavoisier, LE VAL-EXEMPLE (DEPARTEMENT-EXEMPLE) 99350", "15 avenue Lavoisier 99350")
    ).toBe(true);
  });

  it("but a DIFFERENT number is still a different home", () => {
    expect(areEquivalentAddresses("13 Avenue Lavoisier 99350", INSURANCE)).toBe(false);
  });

  it("and so is a different street", () => {
    expect(areEquivalentAddresses("15 rue des Lilas, 99350 Le Val-Exemple", INSURANCE)).toBe(false);
  });

  it("a plain text inclusion would have failed on this case", () => {
    // What the old check did, kept for the record: it required the insurance
    // string to contain the property's, character by character.
    const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    expect(compact(INSURANCE).includes(compact(PROPERTY))).toBe(false);
  });
});
