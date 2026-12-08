import { describe, expect, it } from "vitest";

import { reconcileWithMrz, reclassifyLegacyMrzVerdict, verifyMrz } from "../../src/identity/mrz-reader";

/**
 * ⚠⚠ "I DON'T WANT LENIENT, I WANT RELIABLE" (the agency, 27/08/2026).
 *
 * An optical band whose CHECK DIGITS fail is not a verified document, even
 * when everything the document carries is found in it. That consistency only
 * proves the reading is consistent WITH ITSELF, which an invented identity
 * always is. The 6273 passport, scanned upside down and read "TESSIER Celine"
 * for Samira BENKHALED, was perfectly consistent with itself.
 *
 * This bench guards the boundary: "verifiee" is only written on a proof.
 */

/** A fictitious band, of the same shape as the one on the 6836 Chinese passport. */
const PROVEN_BAND = "POCHNXU<<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE58151578CHN7910203F3002212XRETXVJY<<<<N894";

/** The same, whose number check digit alone goes from 8 to 7. */
const UNPROVEN_BAND = "POCHNXU<<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE58151577CHN7910203F3002212XRETXVJY<<<<N894";

const FIELDS = {
  nom: "XU",
  nomNaissance: null,
  dateNaissance: "1979-10-20",
  dateExpiration: "2030-02-21",
  sexe: "F",
  numeroDocument: "EE5815157",
};

describe("the verdict of an optical band", () => {
  it('"verifiee" when the check digits match', () => {
    const v = verifyMrz(PROVEN_BAND, FIELDS);
    expect(v.statut).toBe("verifiee");
    expect(v.mode).toBe("checksums");
  });

  it('⚠⚠ "corroboree", NEVER "verifiee", when they fail', () => {
    const v = verifyMrz(UNPROVEN_BAND, FIELDS);
    expect(v.statut).toBe("corroboree");
    expect(v.mode).toBe("concordance");
  });

  it("⚠ a corroborated band still sets the NAMES", () => {
    // Line 1 carries NO check digit: a noisy line 2 says nothing about the names
    // line. That gain must not be lost while gaining rigour.
    //
    // ⚠ "LANL" would not do to test it: a visual given name that STARTS with the
    // band's given name is taken as a truncation of the band, and the visual one
    // wins on purpose. A real divergence is needed.
    const v = verifyMrz(UNPROVEN_BAND, FIELDS);
    expect(v.champsMrz?.nom).toBe("XU");
    const fields: Record<string, unknown> = { ...FIELDS, prenoms: "LNA" };
    expect(reconcileWithMrz(fields, v)).toContain("prenoms");
    expect(fields.prenoms).toBe("LAN");
  });

  it("⚠ a corroborated band sets NEITHER date NOR number", () => {
    // These are precisely the fields the check digits protect, and they failed:
    // copying them would give credit to noise.
    const v = verifyMrz(UNPROVEN_BAND, FIELDS);
    expect(v.champsMrz?.dateNaissance).toBeNull();
    expect(v.champsMrz?.dateExpiration).toBeNull();
    expect(v.champsMrz?.numeroDocument).toBeNull();
  });
});

describe("the readings stored before 27/08/2026", () => {
  it('⚠⚠ a "verifiee" in consistency mode becomes "corroboree" again', () => {
    // Without this reclassification, every document already read would keep
    // showing a proof that never existed.
    const kept = verifyMrz(UNPROVEN_BAND, FIELDS);
    const legacy = { ...kept, statut: "verifiee" as const };
    expect(reclassifyLegacyMrzVerdict(legacy).statut).toBe("corroboree");
  });

  it("a real proof is not downgraded along the way", () => {
    const v = verifyMrz(PROVEN_BAND, FIELDS);
    expect(reclassifyLegacyMrzVerdict(v)).toBe(v);
    expect(reclassifyLegacyMrzVerdict(v).statut).toBe("verifiee");
  });
});
