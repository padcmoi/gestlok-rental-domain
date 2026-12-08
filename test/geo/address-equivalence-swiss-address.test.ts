/**
 * THE SWISS HOME OF FILE 6836, written two ways.
 *
 * The agency's finding, 27/08/2026: the screen offered TWO lines to choose from for
 * one single place. Cause: a Swiss postcode has FOUR digits, so it passed for
 * a street number; and "the first number" depends on writing order, 7 in one
 * case, 9999 in the other. The check concluded 7 != 9999 and refused the match.
 */
import { describe, expect, it } from "vitest";

import { areEquivalentAddresses, streetNumberInTokens, addressTokens } from "../../src/geo/address-equivalence";
import { groupMatchingAddresses } from "../../src/geo/property-address-cross-check";

const GP1 = "7 IMPASSE DES GLYCINES CH 9999 EXEMPELDORF SUISSE";
const DEED = "EXEMPELDORF (SUISSE) (9999), 7 impasse des Glycines";

describe("the street number does not depend on writing order", () => {
  it("reads it before the street type, not at the start of the line", () => {
    expect(streetNumberInTokens(addressTokens(GP1))).toBe("7");
    expect(streetNumberInTokens(addressTokens(DEED))).toBe("7");
  });

  it("a 4-digit Swiss postcode is not a street number", () => {
    // Without this rule, the form starting with the town returned "9999".
    expect(streetNumberInTokens(addressTokens(DEED))).not.toBe("9999");
  });

  it("Germanic style puts the number AFTER the street", () => {
    expect(streetNumberInTokens(addressTokens("Rue des Saules 14, 9999 Exempeldorf"))).toBe("14");
  });

  it("without a named street type, the first short number is kept", () => {
    expect(streetNumberInTokens(addressTokens("15 Lavoisier 99350 Le Val"))).toBe("15");
  });
});

describe("the two 6836 forms designate the same place", () => {
  it("are declared equivalent", () => {
    expect(areEquivalentAddresses(GP1, DEED)).toBe(true);
  });

  it("form a single choice line, with its two sources", () => {
    const groups = groupMatchingAddresses([GP1, DEED]);
    expect(groups).toHaveLength(1);
    expect(groups[0].membres).toHaveLength(2);
  });

  it("and the most complete form is the one offered", () => {
    const groups = groupMatchingAddresses([GP1, DEED]);
    expect(groups[0].retenue).toBe(GP1);
  });
});

describe("two distinct places are still NOT grouped", () => {
  it("two different numbers on the same street stay separate", () => {
    const groups = groupMatchingAddresses(["7 impasse des Glycines 9999 Exempeldorf", "9 impasse des Glycines 9999 Exempeldorf"]);
    expect(groups).toHaveLength(2);
  });

  it("the managing agent office stays out of the property group (case 6273)", () => {
    expect(
      areEquivalentAddresses(
        "17 B Rue des Saules 99123 Villeneuve-les-Essais",
        "6 rue Capitaine Pierre Lavigne 99123 Villeneuve-les-Essais"
      )
    ).toBe(false);
  });
});
