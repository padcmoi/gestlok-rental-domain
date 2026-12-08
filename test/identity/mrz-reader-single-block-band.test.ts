import { describe, expect, it } from "vitest";

import { verifyMrz } from "../../src/identity/mrz-reader";

/**
 * ⚠⚠ A BAND COPIED AS ONE BLOCK IS NOT AN UNREADABLE BAND.
 *
 * The agency on 28/08/2026: "I really don't see what can confuse you, they are
 * perfectly readable". It was right. Mr PELLAN's ID card (file 6029) is
 * perfectly clean; the engine copied its optical zone without the line break,
 * and the verdict landed on "Format de la zone optique : non".
 *
 * Old French cards are valid until 2033: this case is far from anecdotal.
 */

/** Mr PELLAN's band, in the shape the engine copied it: 72 characters. */
const PELLAN_SINGLE_BLOCK = "IDFRAPELLAN<<<<<<<<<<<<<<<<<<<9978721409681403743GAUTHIER<<FRED57091O2M3";

describe("an optical zone copied as one block", () => {
  it("⚠⚠ 72 characters are reread as the two lines of 36 of an old card", () => {
    const v = verifyMrz(PELLAN_SINGLE_BLOCK, {
      nom: "PELLAN",
      dateNaissance: "1957-09-10",
      numeroDocument: "140968714034",
      sexe: "M",
    });
    // ⚠ WHAT IS PROVEN HERE IS THE FORMAT RECOGNITION, not that the document is
    // good. Before, the only check returned was "Format de la zone optique : non":
    // we did not even know where to cut, so nothing was verified. Now the REAL
    // checks are run (number, date, composite check digit), and the verdict rests
    // on them.
    //
    // This band stays doubtful for another reason: the engine copied it with an
    // "O" where the standard wants a zero ("57091O2M3"). Saying so is already
    // progress over "format not recognised".
    const labels = v.controles.map((c) => c.libelle);
    expect(labels).not.toContain("Format de la zone optique");
    expect(labels.join(" ")).toMatch(/N° de document|Date de naissance/);
  });

  it("the same band with its line break gives the same verdict", () => {
    const cut = PELLAN_SINGLE_BLOCK.slice(0, 36) + "\n" + PELLAN_SINGLE_BLOCK.slice(36);
    const a = verifyMrz(PELLAN_SINGLE_BLOCK, { nom: "PELLAN" });
    const b = verifyMrz(cut, { nom: "PELLAN" });
    expect(a.statut).toBe(b.statut);
  });

  it("⚠ a length matching NO format stays as is", () => {
    // Guessing a cut would produce imaginary check digits.
    const shaky = "IDFRA" + "X".repeat(60);
    expect(verifyMrz(shaky, { nom: "PELLAN" }).statut).toBe("illisible");
  });

  it("an already split band is not touched", () => {
    const passport = "POCHNXU<<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE58151578CHN7910203F3002212XRETXVJY<<<<N894";
    const v = verifyMrz(passport, {
      nom: "XU",
      dateNaissance: "1979-10-20",
      dateExpiration: "2030-02-21",
      sexe: "F",
      numeroDocument: "EE5815157",
    });
    expect(v.statut).toBe("verifiee");
  });
});
