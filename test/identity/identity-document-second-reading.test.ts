import { describe, expect, it } from "vitest";

import { verifyMrz } from "../../src/identity/mrz-reader";
import {
  chooseBetweenTwoReadings,
  needsSecondReading,
  mrzVerificationRank,
} from "../../src/identity/identity-document-second-reading";

/** A fictitious band, of the same shape as the one on the 6836 Chinese passport. */
const CORRECT_BAND = "POCHNXU<<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE58151578CHN7910203F3002212XRETXVJY<<<<N894";

/**
 * A band THAT DOES NOT PROVE ITSELF: the document number check digit went from
 * 8 to 7.
 *
 * ⚠ The real defect of the 6836 (a chevron read as a U in the name) is NOT
 * enough to fail the verification: line 1 carries no check digit, and the
 * name comparison tolerates truncation. The "SURNAME, GIVEN NAME" split solved
 * it. To exercise the second reading, a genuinely unverifiable band is needed.
 */
const BROKEN_BAND = "POCHNXU<<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE58151577CHN7910203F3002212XRETXVJY<<<<N894";

const reading = (mrz: string | null, extra: Record<string, unknown> = {}) => ({
  typeReel: "cni",
  cni: {
    typeDocument: "passeport",
    nom: "XU",
    prenoms: "LAN",
    dateNaissance: "1979-10-20",
    dateExpiration: "2030-02-21",
    sexe: "F",
    numeroDocument: "EE5815157",
    mrz,
    ...extra,
  },
});

describe("when a document needs a second reading", () => {
  it("⚠ yes: band present that does not verify (unverifiable band)", () => {
    expect(needsSecondReading(reading(BROKEN_BAND))).toBe(true);
  });

  it("no: the band already verifies, rereading would be paying for nothing", () => {
    expect(needsSecondReading(reading(CORRECT_BAND))).toBe(false);
  });

  it("⚠⚠ no: NO band. The front of a recent ID card has none", () => {
    // Trap of 24/07/2026: without a band, a reread cannot prove anything, and the
    // slightest INVENTED band would pass for progress.
    expect(needsSecondReading(reading(null))).toBe(false);
    expect(needsSecondReading(reading("  "))).toBe(false);
  });

  it("no: it is not an identity document", () => {
    expect(needsSecondReading({ typeReel: "rib", rib: {} })).toBe(false);
    expect(needsSecondReading(null)).toBe(false);
  });
});

describe("choosing between two readings", () => {
  it("⚠ keeps the second when ITS band verifies and the first one's does not", () => {
    const c = chooseBetweenTwoReadings(reading(BROKEN_BAND), reading(CORRECT_BAND));
    expect(c.secondeRetenue).toBe(true);
    expect(c.mention).toMatch(/passe ses chiffres de contrôle/);
  });

  it("⚠⚠ keeps the first when the second does NOT verify either", () => {
    // Replacing without proof trades a known error for an unknown one.
    const c = chooseBetweenTwoReadings(reading(BROKEN_BAND), reading(BROKEN_BAND));
    expect(c.secondeRetenue).toBe(false);
    expect(c.mention).toMatch(/ne se vérifie pas davantage/);
  });

  it("keeps the first when the second verifies worse", () => {
    const c = chooseBetweenTwoReadings(reading(CORRECT_BAND), reading(BROKEN_BAND));
    expect(c.secondeRetenue).toBe(false);
    expect(c.mention).toMatch(/MOINS bien/);
  });

  it("says what happened when the second returned nothing", () => {
    const c = chooseBetweenTwoReadings(reading(BROKEN_BAND), null);
    expect(c.secondeRetenue).toBe(false);
    expect(c.mention).toMatch(/n'a rien rendu/);
  });
});

describe("the rank of a reading is judged by its band alone", () => {
  it("the maximum for a proven band, less otherwise", () => {
    expect(mrzVerificationRank(reading(CORRECT_BAND))).toBe(4);
    expect(mrzVerificationRank(reading(BROKEN_BAND))).toBeLessThan(4);
    expect(mrzVerificationRank(reading(null))).toBe(0);
  });

  it("⚠⚠ a CORROBORATED band is not worth a proven band", () => {
    // The agency, 27/08/2026: "I don't want lenient, I want reliable".
    // BROKEN_BAND carries the same values as the document (they agree), but its
    // check digit fails. It must stay BELOW the proven band, and so keep calling
    // for a second reading.
    expect(verifyMrz(BROKEN_BAND, reading(BROKEN_BAND).cni).statut).toBe("corroboree");
    expect(mrzVerificationRank(reading(BROKEN_BAND))).toBeLessThan(mrzVerificationRank(reading(CORRECT_BAND)));
    expect(needsSecondReading(reading(BROKEN_BAND))).toBe(true);
  });
});
