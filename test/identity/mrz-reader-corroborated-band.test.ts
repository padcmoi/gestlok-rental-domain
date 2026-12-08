import { describe, expect, it } from "vitest";

import { fillBlanksFromMrz, verifyMrz } from "../../src/identity/mrz-reader";

/**
 * ⚠⚠ AN UNPROVEN BAND IS NOT CALLED VERIFIED. This bench was born on
 * 28/08/2026, the day the rule was set (the agency: "I don't want lenient, I want
 * reliable").
 *
 * It covers that rule only.
 */

/**
 * A passport where EVERYTHING matches: a fictitious band of the same shape as
 * the one of file 6836.
 */
const PROVEN_BAND = "POCHNXU<<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE58151578CHN7910203F3002212XRETXVJY<<<<N894";
const PROVEN_FIELDS = {
  nom: "XU",
  nomNaissance: null,
  dateNaissance: "1979-10-20",
  dateExpiration: "2030-02-21",
  sexe: "F",
  numeroDocument: "EE5815157",
};

/**
 * The same, with a stray character SLIPPED IN AT THE START of line 2: every
 * position shifts, so the check digits miss. That is what a skewed scan
 * produces. The values, however, are still present in the zone: that is the
 * consistency check.
 */
const UNPROVEN_BAND = "P<FRABENKHALED<<SAMIRA<MELINA<<<<<<<<<<<<<<<<<<<\n" + "X13EJ335608FRA8401201F3112205<<<<<<<<<<<<<<<<<<<";

const FIELDS = {
  nom: "BENKHALED",
  nomNaissance: "BENKHALED",
  dateNaissance: "1984-01-20",
  dateExpiration: "2031-12-20",
  numeroDocument: "13EJ33560",
};

describe("the verdict of an optical band", () => {
  it('⚠⚠ "corroboree", NEVER "verifiee", when the checks fail', () => {
    const v = verifyMrz(UNPROVEN_BAND, FIELDS);
    expect(v.statut).toBe("corroboree");
    expect(v.mode).toBe("concordance");
  });

  it("⚠ a corroborated band fills NO empty cell", () => {
    // `fillBlanksFromMrz` fills what the front did not give. Filling it from an
    // unproven band would copy noise into the record, in a cell nobody would
    // later question.
    //
    // ⚠ THE RULE WAS REFINED IN THE 31/08/2026 MERGE, not relaxed. The verdict now
    // carries the NAMES of a corroborated band, because the official check digits
    // do NOT cover the names line: a noisy line 2 says nothing about their
    // quality. These names CORRECT a visual reading that contradicts them
    // ("Malina" for MELINA on the 6273), never fill a blank.
    const v = verifyMrz(UNPROVEN_BAND, FIELDS);
    expect(v.statut).toBe("corroboree");
    // No certified data: no date, no number, no sex.
    expect(v.champsMrz?.dateNaissance).toBeNull();
    expect(v.champsMrz?.dateExpiration).toBeNull();
    expect(v.champsMrz?.numeroDocument).toBeNull();
    expect(v.champsMrz?.sexe).toBeNull();
    // And nothing is set in an empty record.
    const record: Record<string, unknown> = {};
    expect(fillBlanksFromMrz(record, v)).toEqual([]);
    expect(Object.keys(record)).toEqual([]);
  });

  it('a band that passes its check digits stays "verifiee"', () => {
    const v = verifyMrz(PROVEN_BAND, PROVEN_FIELDS);
    expect(v.statut).toBe("verifiee");
    expect(v.mode).toBe("checksums");
    expect(v.champsMrz?.nom).toBe("XU");
  });

  it("a missing band stays a missing band", () => {
    expect(verifyMrz(null, FIELDS as never).statut).toBe("absente");
    expect(verifyMrz("   ", FIELDS as never).statut).toBe("absente");
  });
});
