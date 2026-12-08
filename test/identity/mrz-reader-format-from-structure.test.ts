import { describe, expect, it } from "vitest";
import { reconcileWithMrz, verifyMrz } from "../../src/identity/mrz-reader";

/**
 * A BAND'S FORMAT IS READ FROM ITS STRUCTURE, NOT FROM ITS LENGTH.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WHAT WAS MEASURED ON 03/09/2026, file 6141, two French cards from 2021
 * onwards (three lines of thirty), both PERFECT:
 *
 *   - the wife's arrived as one 88-character block, the copy having swallowed
 *     two chevrons. 88 was treated as a PASSPORT;
 *   - the husband's arrived as two lines, the copy having lost a line break.
 *     Two "ID" lines were treated as a PRE-2021 card, where the surname fills
 *     the first line.
 *
 * In both cases the reader looked for the name where it is not, and found the
 * document NUMBER. The screen showed that number as the surname, and alerted
 * the manager about a flawless card. The agency: "the ID cards are perfect, what
 * are you missing?"
 *
 * ⚠ THE BANDS IN THIS FILE ARE INVENTED. They reproduce the observed
 * structure and defects with an identity that does not exist: a real band in
 * a git-tracked file exposes a landlord's civil status.
 * ═══════════════════════════════════════════════════════════════════════════
 */

/** Mr DUPONT Jean Marc, born 12/03/1985, card valid until 04/09/2035. */
const FIELDS = {
  nom: "DUPONT",
  prenoms: "Jean Marc",
  dateNaissance: "1985-03-12",
  dateExpiration: "2035-09-04",
  numeroDocument: "X4K7M2P9Q",
};

/** The same band, written cleanly: three lines of thirty. */
const CLEAN = "IDFRAX4K7M2P9Q6<<<<<<<<<<<<<<<\n" + "8503124M3509045FRA<<<<<<<<<<2\n" + "DUPONT<<JEAN<MARC<<<<<<<<<<<<<";

describe("a band's format is inferred from its structure", () => {
  it("a 2021 card copied as one block returns the SURNAME, not the number", () => {
    const singleBlock = CLEAN.replace(/\n/g, "");
    const v = verifyMrz(singleBlock, FIELDS);
    expect(v.champsMrz?.nom).toBe("DUPONT");
    // ⚠ The defect showed as follows: the name returned was the number.
    expect(v.champsMrz?.nom).not.toBe(FIELDS.numeroDocument);
    expect(v.statut).not.toBe("illisible");
  });

  it("⚠⚠ a 2021 card whose line break was lost returns the SURNAME, not the number", () => {
    const lines = CLEAN.split("\n");
    // The first two stuck together, the names line left apart: exactly what the
    // engine had copied for the husband.
    const twoLines = `${lines[0]}${lines[1]}\n${lines[2]}`;
    const v = verifyMrz(twoLines, FIELDS);
    expect(v.champsMrz?.nom).toBe("DUPONT");
    expect(v.champsMrz?.nom).not.toBe(FIELDS.numeroDocument);
  });

  it("the given names come out too, and in order", () => {
    const v = verifyMrz(CLEAN.replace(/\n/g, ""), FIELDS);
    expect(v.champsMrz?.prenomsZone).toEqual(["JEAN", "MARC"]);
    expect(v.champsMrz?.premierPrenom).toBe("JEAN");
  });

  /**
   * ⚠⚠ THE SAFEGUARD THAT PAID OFF FROM THE START. A first version took the
   * GIVEN NAMES double chevron of a pre-2021 card ("GAUTHIER<<FRED", in the
   * middle of the band) for the names line of a 2021 card, and split a pre-2021
   * card with the wrong layout. What tells them apart: after the real names
   * line, there are no more digits.
   */
  it("⚠ a PRE-2021 card, as one block, is still read as such", () => {
    // ⚠ Exactly 72 characters, two lines of 36: the layout of a pre-2021 French
    // card, where the surname fills line 1 and the given names line 2. The given
    // names double chevron is the trap of this test.
    // ⚠ Its three check digits are REAL, computed per the standard (weights
    // 7-3-1): a band with invented check digits would be declared unreadable, and
    // the test would prove nothing about the layout chosen.
    const before2021 = "IDFRADUPONT<<<<<<<<<<<<<<<<<<<9935391409681403743JEAN<<MARC<<<<8503127M2";
    const v = verifyMrz(before2021, {
      nom: "DUPONT",
      prenoms: "Jean Marc",
      dateNaissance: "1985-03-12",
    });
    // The surname of a pre-2021 card is on the FIRST line: if it comes out, the
    // chosen layout is the right one.
    expect(v.champsMrz?.nom).toBe("DUPONT");
  });

  /**
   * ⚠⚠ THE EXACT CASE OF THE WIFE'S CARD, file 6141, document opened and looked
   * at on 03/09/2026. The card shows "NOM : MA" and "Prénoms : Shan Yi, Nadia".
   * The engine had returned nom = "SHAN YI" and prenoms = "SHAN YI NADIA": the
   * same value in both fields, which never happens on a real document. The band
   * separates them with a double chevron.
   */
  it("⚠⚠ a surname read that is actually a given name is restored from the band", () => {
    const fields: Record<string, unknown> = {
      nom: "JEAN", // wrong: it is a given name, and it is in prenoms
      prenoms: "Jean Marc",
      dateNaissance: "1985-03-12",
      dateExpiration: "2035-09-04",
      numeroDocument: "X4K7M2P9Q",
    };
    const v = verifyMrz(CLEAN.replace(/\n/g, ""), fields);
    expect(v.champsMrz?.nom).toBe("DUPONT");
    const corrected = reconcileWithMrz(fields, v);
    expect(fields.nom).toBe("DUPONT");
    expect(corrected).toContain("nom");
  });

  it("⚠ but a surname read that is NOT among the given names is not touched", () => {
    // The married name of a married person legitimately differs from the band:
    // correcting it would erase the name GP1 knows them by.
    const fields: Record<string, unknown> = {
      nom: "MARTIN", // married name, absent from the band and the given names
      prenoms: "Jean Marc",
      dateNaissance: "1985-03-12",
      dateExpiration: "2035-09-04",
      numeroDocument: "X4K7M2P9Q",
    };
    const v = verifyMrz(CLEAN.replace(/\n/g, ""), fields);
    reconcileWithMrz(fields, v);
    expect(fields.nom).toBe("MARTIN");
  });

  /**
   * ⚠⚠ THE ORDERING TRAP THAT MADE THE FIRST VERSION FAIL, on the real card and
   * not in the tests: the rule compared with the given names READ, which are
   * themselves corrected by the band a few lines below. When it ran, it still
   * read the old value. It now relies on the BAND's given names, which depend on
   * no order.
   */
  it("⚠⚠ the surname is corrected even when the given names read are still incomplete", () => {
    const fields: Record<string, unknown> = {
      nom: "JEAN", // a given name, taken for the surname
      prenoms: "Marc", // incomplete: the band will correct it further down
      dateNaissance: "1985-03-12",
      dateExpiration: "2035-09-04",
      numeroDocument: "X4K7M2P9Q",
    };
    const v = verifyMrz(CLEAN.replace(/\n/g, ""), fields);
    const corrected = reconcileWithMrz(fields, v);
    expect(fields.nom).toBe("DUPONT");
    expect(corrected).toContain("nom");
  });

  it("⚠ a compound surname with only one word being a given name is NOT touched", () => {
    // "MARTIN JEAN": MARTIN is not in the band, so this is not a surname/given
    // name mix-up, and overwriting it would lose a real name.
    const fields: Record<string, unknown> = {
      nom: "MARTIN JEAN",
      prenoms: "Jean Marc",
      dateNaissance: "1985-03-12",
      dateExpiration: "2035-09-04",
      numeroDocument: "X4K7M2P9Q",
    };
    const v = verifyMrz(CLEAN.replace(/\n/g, ""), fields);
    reconcileWithMrz(fields, v);
    expect(fields.nom).toBe("MARTIN JEAN");
  });

  it("a passport stays a passport", () => {
    const passport = "P<FRADUPONT<<JEAN<MARC<<<<<<<<<<<<<<<<<<<<<<\n" + "13XY33560<FRA8503124M3509045<<<<<<<<<<<<<<06";
    const v = verifyMrz(passport, FIELDS);
    expect(v.champsMrz?.nom).toBe("DUPONT");
  });
});
