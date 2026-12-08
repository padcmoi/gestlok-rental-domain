import { describe, expect, it } from "vitest";

import { assembleMandate } from "../../src/mandate/mandate-assembly";
import { MANDATE_REQUIREMENTS } from "../../src/mandate/mandate-requirements";

/**
 * ⚠⚠ A FALSE ADMISSION IS WORSE THAN SILENCE.
 *
 * The agency's finding of 28/08/2026: the drafting screen showed in RED « ces
 * valeurs n'ont pas de case dans le mandat - Autres propriétaires du bien,
 * co-mandants : retenue, mais elle ne partira pas à MyNotary », and the same
 * for the spouse name.
 *
 * It was true the day this message was written. It no longer is since 27/08:
 * each co-owner gets a LANDLORD record at MyNotary, and the spouse gets one
 * too. They only travel through a THIRD block, `gp1`, that the assembly did
 * not know about: neither `extraction` nor `decisions`.
 *
 * The manager was therefore about to retype by hand what had already gone.
 */

const entry = (key: string, value: string) => ({
  registre: {},
  valeursGp1: {},
  choix: {},
  saisies: { [key]: value },
  valeursLues: () => [],
  besoins: MANDATE_REQUIREMENTS.filter((b) => b.cle === key),
});

describe("the values the GP1 block carries", () => {
  it("⚠⚠ co-principals are NOT reported as lost", () => {
    const a = assembleMandate(entry("coMandants", "Hao CHEN"));
    expect(a.nonPlacees).toEqual([]);
    expect(a.retenues[0]?.canal).toBe("gp1");
    expect(a.retenues[0]?.chemin).toBe("gp1.coBailleurs");
  });

  it("⚠⚠ nor is the principal's spouse", () => {
    const a = assembleMandate(entry("conjointMandant", "Mr Amar HAMIDI"));
    expect(a.nonPlacees).toEqual([]);
    expect(a.retenues[0]?.canal).toBe("gp1");
    expect(a.retenues[0]?.chemin).toBe("gp1.nomConjoint");
  });

  it("a value that REALLY has no box is still reported", () => {
    // The lot description is composed at sending time from each lot: writing
    // a ruling there would overwrite each lot number. The admission itself
    // stays true, and it must keep showing.
    const a = assembleMandate(entry("designationLots", "Lot 12 et lot 34"));
    expect(a.nonPlacees).toHaveLength(1);
    expect(a.nonPlacees[0]?.cle).toBe("designationLots");
  });
});
