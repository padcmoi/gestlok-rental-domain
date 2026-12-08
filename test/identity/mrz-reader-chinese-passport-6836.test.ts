/**
 * THE CHINESE PASSPORT OF FILE 6836: a fictitious band of the same shape.
 *
 * ⚠ Its optical band starts with "PO" and not "P<": China writes "PO" for an
 * ordinary passport. Our parser accepts it.
 *
 * ⚠⚠ AND THE SURNAME COMES FIRST. The passport prints "XU, LAN": XU is the
 * surname, LAN the given name. GP1 says the same (`owner_last_name = "XU"`,
 * `owner_first_name = "LAN"`).
 *
 * This test exists to PIN DOWN a fact: the band parser has no problem with
 * this document. When the screen flagged "identity document of another
 * person" on this file, the cause was in the READING of the image, not here.
 */
import { describe, expect, it } from "vitest";

import { verifyMrz } from "../../src/identity/mrz-reader";

const MRZ_6836 = "POCHNXU<<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE58151578CHN7910203F3002212XRETXVJY<<<<N894";

describe("6836 Chinese passport: what the band really says", () => {
  const v = verifyMrz(MRZ_6836, {});

  it("the check digits validate the band", () => {
    expect(v.statut).toBe("verifiee");
    expect(v.mode).toBe("checksums");
    expect(v.controles.every((c) => c.ok)).toBe(true);
  });

  it("the surname is XU, the given name LAN, in that order", () => {
    expect(v.champsMrz?.nom).toBe("XU");
    expect(v.champsMrz?.prenomsZone).toEqual(["LAN"]);
  });

  it("the dates and the number are read", () => {
    expect(v.champsMrz?.dateNaissance).toBe("1979-10-20");
    expect(v.champsMrz?.dateExpiration).toBe("2030-02-21");
    expect(v.champsMrz?.numeroDocument).toBe("EE5815157");
    expect(v.champsMrz?.sexe).toBe("F");
  });
});
