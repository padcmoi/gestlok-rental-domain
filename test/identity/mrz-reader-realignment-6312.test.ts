import { describe, expect, it } from "vitest";
import { reconcileWithMrz, realignMrzLines, verifyMrz } from "../../src/identity/mrz-reader";
import { pickBestIdentity } from "../../src/identity/three-angle-identity-readings";
import { documentsInWrongName } from "../../src/documents/search-all-readings";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

/**
 * THE TWO CARDS OF FILE 6312, IN THE SHAPE THE ENGINE RETURNED THEM.
 *
 * ⚠⚠ THE AGENCY ON 31/08/2026: "what is going on again with these ID cards? They
 * are perfect and very readable." The four documents of the file came out as
 * "lecture non vérifiée".
 *
 * Measuring the identity documents already read gave the cause: almost none
 * carried a band of the normative length. Most were one or two
 * characters too long or too short, always because of the filler chevrons,
 * which image reading does not count exactly. Yet check digits are computed on
 * fixed positions: one chevron too many, and the document number is taken one
 * cell further.
 *
 * The bands below keep the SHAPE of the readings stored on 31/08/2026: every
 * miscounted chevron and every stray character is where the engine put it.
 * That is the whole point of this bench: the defects come from real life, not
 * from a case built to pass. The identities, the numbers and the dates are
 * fictitious, chosen so that every check digit keeps the result it had on the
 * real band.
 */

// Mrs HOK. New format card, 3-line band.
// Lines returned: 31, 32 and 33 characters, instead of 30 each.
const MRZ_HOK = "IDFRABG33G2Y557<<<<<<<<<<<<<<<<\n" + "8405313F3210020FRA<<<<<<<<<<<<<4\n" + "HOK<<SREYNA<<<<<<<<<<<<<<<<<<<<<<";

/**
 * Mr HERVÉ. Old French card, 2-line band.
 * Lines returned: 35 and 37 characters, instead of 36 each.
 *
 * ⚠⚠ THIS FILE CLAIMED AN UNTOUCHED COPY, AND IT CARRIED AN EDIT. Found on
 * 04/09/2026, while checking that the 6312 was properly recorded before the agency
 * had it erased. The stored reading has a **B** after the document number
 * ("151142870939B2JEAN"); this file had a **chevron** instead
 * ("151142870939<2JEAN"), and that single character made the realignment test
 * pass.
 *
 * A test that claims to copy real data and edits it gives false assurance: it
 * proves the code works on a made-up case, while the real card is not
 * handled. The band therefore keeps the shape the engine returned, B included,
 * and the test now states what the code REALLY does with it.
 */
const MRZ_HERVE = "IDFRAHERVE<<<<<<<<<<<<<<<<<<<996139\n" + "151142870939B2JEAN<FRANCOIS<6602118MS";

/**
 * ⚠ THE SAME BAND, WITH THE CHEVRON THAT WAS WRITTEN HERE BY MISTAKE. It is
 * kept to show what the realignment can do when the stray character IS a
 * filler chevron: a real case, met elsewhere, but not Mr HERVÉ's.
 */
const MRZ_WITH_STRAY_CHEVRON = "IDFRAHERVE<<<<<<<<<<<<<<<<<<<996139\n" + "151142870939<2JEAN<FRANCOIS<6602118MS";

describe("realigning a band whose chevrons are miscounted", () => {
  it("realigns NOTHING for Mrs HOK: her checks already matched", () => {
    // ⚠ ONLY WHAT NEEDS IT IS TOUCHED, and here nothing does. The extra
    // chevrons are all AFTER the checked fields: the number, both dates and
    // their check digits are in place, and the three check digits match as is.
    //
    // What this card demonstrates is therefore ELSEWHERE: its band was good
    // from the start, and it was the rule "the slightest gap with the visual
    // reading means inconsistency" that discarded it, along with the true
    // document number and the true expiry date.
    expect(realignMrzLines("TD1", MRZ_HOK.split("\n"))).toEqual(MRZ_HOK.split("\n"));
  });

  it("touches no meaningful character", () => {
    const lines = realignMrzLines("TD1", MRZ_HOK.split("\n"));
    for (const [i, line] of lines.entries()) {
      expect(line.replace(/</g, "")).toBe(MRZ_HOK.split("\n")[i].replace(/</g, ""));
    }
  });

  it("makes Mrs HOK's three check digits match", () => {
    const verdict = verifyMrz(MRZ_HOK, {
      // What the visual reading had returned, errors included.
      nom: "SREYNA",
      nomNaissance: null,
      prenoms: "HOK",
      dateNaissance: "1984-05-31",
      dateExpiration: "2022-10-03",
      sexe: "F",
      numeroDocument: "405313",
    });

    expect(verdict.mode).toBe("checksums");
    expect(verdict.statut).toBe("verifiee");
    for (const label of ["N° de document", "Date de naissance", "Date d'expiration"]) {
      expect(verdict.controles.find((c) => c.libelle === label)?.ok).toBe(true);
    }
  });

  it("sees that the visual reading swapped surname and given name", () => {
    const verdict = verifyMrz(MRZ_HOK, {
      nom: "SREYNA",
      prenoms: "HOK",
      dateNaissance: "1984-05-31",
      sexe: "F",
    });
    expect(verdict.nomsInverses).toBe(true);
    expect(verdict.champsMrz?.nom).toBe("HOK");
    expect(verdict.champsMrz?.prenomsZone).toEqual(["SREYNA"]);
  });

  it("corrects the document number, the expiry and the name order", () => {
    const fields: Record<string, unknown> = {
      nom: "SREYNA",
      prenoms: "HOK",
      nomNaissance: "VILLEFICTIVE",
      dateNaissance: "1984-05-31",
      // ⚠ THE TWO ERRORS THAT MATTER. The visual reading had put the birth date
      // (31/05/1984, i.e. 840531 in the band) in the document number, and dated
      // the expiry 2022: the card looked expired whereas it runs until 2032.
      numeroDocument: "405313",
      dateExpiration: "2022-10-03",
      sexe: "F",
    };
    const verdict = verifyMrz(MRZ_HOK, fields);
    const corrected = reconcileWithMrz(fields, verdict);

    expect(fields.numeroDocument).toBe("BG33G2Y55");
    expect(fields.dateExpiration).toBe("2032-10-02");
    expect(fields.nom).toBe("HOK");
    expect(fields.prenoms).toBe("SREYNA");
    expect(corrected).toContain("numeroDocument");
    expect(corrected).toContain("dateExpiration");
  });

  it("brings back to 36 characters a line whose extra character is a CHEVRON", () => {
    const lines = realignMrzLines("TD2", MRZ_WITH_STRAY_CHEVRON.split("\n"));
    expect(lines[1]).toHaveLength(36);
    // The stray chevron slipped after the document number was dropped, and
    // nothing else moved.
    expect(lines[1]).toBe("1511428709392JEAN<FRANCOIS<6602118MS");
    expect(lines[1].replace(/</g, "")).toBe("1511428709392JEANFRANCOIS6602118MS");
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ AND ON MR HERVÉ'S REAL BAND, THE REALIGNMENT DOES NOTHING.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * This is the real case, the one the stored reading carries: the extra
   * character is not a filler chevron but a **B**, and the aligner only removes
   * chevrons, rightly so, since deleting a letter would rewrite the document.
   *
   * ⚠ THIS TEST DOES NOT DESCRIBE A SUCCESS, IT PINS A KNOWN LIMIT. It is here
   * so that nobody believes, on the strength of the neighbouring test, that
   * Mr HERVÉ's card is handled. It is not, and that has no consequence today
   * since the band is no longer read (see `mrz-check-suspension.ts`): the day
   * it is read again, this test will say exactly what is left to do.
   */
  it("⚠⚠ but on Mr HERVÉ's REAL band, it stays at 37: the overflow is a LETTER", () => {
    const lines = realignMrzLines("TD2", MRZ_HERVE.split("\n"));
    expect(MRZ_HERVE).toContain("151142870939B2JEAN");
    expect(lines[1]).toHaveLength(37);
    // ⚠ Nothing was invented to reach 36: that is the right behaviour.
    expect(lines[1]).toBe("151142870939B2JEAN<FRANCOIS<6602118MS");
  });

  /**
   * ⚠ THIS TEST USES THE CHEVRON BAND, and that must be known. Before
   * 04/09/2026 it only held because Mr HERVÉ's band had been copied here with a
   * chevron in place of its B. With the real band restored, its two check
   * digits no longer match: the extra letter shifts everything. What it shows
   * remains true and useful: once the line is brought back to 36, the standard's
   * fields are at the right positions, and the birth date reads at 28-33, not
   * 14-19.
   */
  it("once the line is at 36, the number and the birth date are at the right positions", () => {
    const l2 = realignMrzLines("TD2", MRZ_WITH_STRAY_CHEVRON.split("\n"))[1];
    // Direct recomputation of the standard's two check digits (7-3-1).
    const value = (c: string) => (/\d/.test(c) ? Number(c) : c === "<" ? 0 : c.charCodeAt(0) - 55);
    const key = (zone: string) => {
      const weights = [7, 3, 1];
      let s = 0;
      for (let i = 0; i < zone.length; i++) s += value(zone[i]) * weights[i % 3];
      return s % 10;
    };
    expect(key(l2.slice(0, 12))).toBe(Number(l2[12]));
    // ⚠ The birth date is at 28-33, not 14-19: that is where the module was
    // wrong, and so no French card could pass.
    expect(l2.slice(27, 33)).toBe("660211");
    expect(key(l2.slice(27, 33))).toBe(Number(l2[33]));
  });

  it('leaves Mr HERVÉ "corroborated": his composite check digit is not a digit', () => {
    // ⚠ NOTHING IS FORCED. The last character of the band is the composite check
    // digit; the reading returned "S" where the standard wants a digit (classic
    // S/5 confusion). Two checks out of three pass, not all three: the verdict
    // stays "corroborated", and it is the cross-check of both sides that takes
    // this card out of the red, never a tolerance on the check digits.
    const verdict = verifyMrz(MRZ_HERVE, {
      nom: "HERVÉ",
      prenoms: "JEAN-FRANÇOIS",
      dateNaissance: "1966-02-11",
      dateExpiration: "2030-11-24",
      sexe: "M",
      numeroDocument: "151142870939",
    });
    expect(verdict.statut).toBe("corroboree");
  });

  it("sees that Mr HERVÉ's front and back state the same identity", () => {
    // Both sides as read on 31/08/2026: two separate engine passes, on two
    // different images, returning the same civil status to the character.
    const side = (mrz: string) => ({
      typeReel: "cni",
      cni: {
        nom: "HERVÉ",
        prenoms: "JEAN-FRANÇOIS",
        dateNaissance: "1966-02-11",
        lieuNaissance: "EXEMPLEVILLE",
        sexe: "M",
        numeroDocument: "151142870939",
        dateExpiration: "2030-11-24",
        mrz,
      },
    });
    const choice = pickBestIdentity([
      { lecture: side(MRZ_HERVE), angle: "la pièce déposée" },
      { lecture: side(MRZ_HERVE), angle: "l'autre face", independant: true },
    ])!;
    expect(choice.concordantsEntreFaces).toContain("nom");
    expect(choice.concordantsEntreFaces.length).toBeGreaterThanOrEqual(3);
    expect(choice.mention).toMatch(/donnent la MÊME identité/);
    // ⚠ AND THE SENTENCE PROMISES NOTHING MORE: the band still attests nothing.
    expect(choice.mention).toMatch(/la bande, elle, n'atteste rien/);
  });

  it("does NOT count a reread of the same side as a confirmation", () => {
    // ⚠ THIS IS THE LESSON OF MR PELLAN'S CARD: rereading the same side with the
    // same engine returns the same error. Two identical errors prove nothing, and
    // this card must stay to be checked by eye.
    const side = {
      typeReel: "cni",
      cni: { nom: "HERVÉ", prenoms: "JEAN-FRANÇOIS", dateNaissance: "1966-02-11", mrz: MRZ_HERVE },
    };
    const choice = pickBestIdentity([
      { lecture: side, angle: "la pièce déposée" },
      { lecture: side, angle: "relue" },
    ])!;
    expect(choice.concordantsEntreFaces).toEqual([]);
    expect(choice.mention).toMatch(/AUCUNE ne passe ses chiffres de contrôle/);
  });

  it("cross-checks both sides even when the REREAD stumbles", () => {
    // ⚠⚠ THE 31/08/2026 DEFECT, SPOTTED BY THE AGENCY AFTER REREADING THE DOCUMENTS:
    // "I reread the documents and I still have the error". The rule required the
    // agreement of all THREE readings. But the third is a reread of the same side,
    // the noisiest path: it differed by one character and broke a cross-check that
    // both sides gave identically.
    const idCard = (extra: Record<string, unknown> = {}) => ({
      typeReel: "cni",
      cni: {
        nom: "HERVE",
        prenoms: "JEAN-FRANÇOIS",
        dateNaissance: "1966-02-11",
        numeroDocument: "151142870939",
        mrz: MRZ_HERVE,
        ...extra,
      },
    });
    const choice = pickBestIdentity([
      { lecture: idCard(), angle: "la pièce déposée" },
      { lecture: idCard(), angle: "l'autre face", independant: true },
      // The reread is wrong on the name AND the number: it takes nothing away from
      // what both sides say together.
      { lecture: idCard({ nom: "HERVÉE", numeroDocument: "151142870930" }), angle: "relue" },
    ])!;
    expect(choice.concordantsEntreFaces).toContain("nom");
    expect(choice.concordantsEntreFaces).toContain("numeroDocument");
    expect(choice.mention).toMatch(/donnent la MÊME identité/);
  });

  it("does not flag the SECOND principal's document as foreign to the file", () => {
    // ⚠⚠ File 6312: the property is held by Mr HERVÉ and Mrs HOK. The wife's
    // card, filed under "owner 2", was compared with the husband's name only and
    // came out as "identity document of another person". Two owners = two
    // principals.
    const registry: DocumentReadingRegistry = registerDocumentReading(
      {},
      {
        documentId: "authentication_otherowner.1234.piece_identite",
        libelleGed: "Piece identite",
        nomFichier: "piece_identite_SreynaHERVE_0b0b2.jpg",
        nature: "cni",
        champs: { typeReel: "cni", cni: { nom: "HOK", prenoms: "Sreyna", nomNaissance: "VILLEFICTIVE" } },
        luLe: "2026-08-31T13:52:00.000Z",
      }
    );

    // With the husband's name only: flagged, wrongly.
    expect(documentsInWrongName(registry, "Jean francois Herve")).toHaveLength(1);
    // With both principals: nothing left to report.
    expect(documentsInWrongName(registry, ["Jean francois Herve", "Sreyna HOK"])).toEqual([]);
  });

  it("accepts the BIRTH NAME when the file carries the married name", () => {
    // ⚠⚠ Real 6312 case, spotted by the agency on screen ("again!!"). GP1 records the
    // co-owner as "Sreyna Herve", her married name, her husband's. Her card
    // carries "HOK Sreyna", her birth name. A single common word, the given name:
    // the document came out as "in another person's name". The missing word,
    // HERVE, is the other principal's surname: the signature of a married couple.
    const registry: DocumentReadingRegistry = registerDocumentReading(
      {},
      {
        documentId: "authentication_otherowner.1234.piece_identite",
        libelleGed: "Piece identite",
        nomFichier: "piece_identite_SreynaHERVE_0b0b2.jpg",
        nature: "cni",
        champs: { typeReel: "cni", cni: { nom: "HOK", prenoms: "Sreyna" } },
        luLe: "2026-08-31T14:50:00.000Z",
      }
    );
    expect(documentsInWrongName(registry, ["Jean francois Herve", "Sreyna Herve"])).toEqual([]);
  });

  it("⚠ accepts the birth name ONLY if another principal carries that name", () => {
    // The same given name, but a single principal on file: nothing says HOK is a
    // birth name, and the document stays to be checked.
    const registry: DocumentReadingRegistry = registerDocumentReading(
      {},
      {
        documentId: "d-cni",
        libelleGed: "Piece identite",
        nomFichier: "piece.jpg",
        nature: "cni",
        champs: { typeReel: "cni", cni: { nom: "HOK", prenoms: "Sreyna" } },
        luLe: "2026-08-31T14:50:00.000Z",
      }
    );
    expect(documentsInWrongName(registry, ["Sreyna Herve"])).toHaveLength(1);
  });

  it("front and back confirm each other, without paying for a reading again", () => {
    // ⚠⚠ This cross-check happens AT DISPLAY TIME, which is what makes it useful:
    // readings stored before 31/08/2026 have an empty `identiteRecoupee`, and
    // filling it would mean PAYING for a reading again. Seen in real life: the agency
    // reread at 14:50, the fix only shipped at 15:00.
    const side = (documentId: string, label: string) => ({
      documentId,
      libelleGed: label,
      nomFichier: `${documentId}.pdf`,
      nature: "cni" as const,
      champs: {
        typeReel: "cni",
        cni: {
          nom: "HERVÉ",
          prenoms: "JEAN-FRANÇOIS",
          dateNaissance: "1966-02-11",
          lieuNaissance: "EXEMPLEVILLE",
          numeroDocument: "151142870939",
          mrz: MRZ_HERVE,
        },
      },
      luLe: "2026-08-31T13:50:00.000Z",
    });
    let r: DocumentReadingRegistry = registerDocumentReading({}, side("app_folder.6312.piece_identite", "Piece identite"));
    r = registerDocumentReading(r, side("app_folder.6312.piece_identite_verso", "Piece identite verso"));
    // The band is corroborated, not verified: without the cross-check of both
    // sides, both documents would come out as "lecture non vérifiée".
    expect(documentsInWrongName(r, ["Jean francois Herve"])).toEqual([]);
  });

  /**
   * ⚠⚠ THIS TEST CHANGED MEANING ON 03/09/2026: "you no longer read the bands"
   * (the agency). A side whose band does not verify no longer raises an alert,
   * since the band is not consulted at all. The reader itself stays whole and
   * tested just above: its USE is what is suspended.
   */
  it("⚠⚠ a side whose band does not verify no longer shows up: the band is no longer read", () => {
    const r: DocumentReadingRegistry = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.piece_identite",
        libelleGed: "Piece identite",
        nomFichier: "piece.pdf",
        nature: "cni",
        champs: {
          typeReel: "cni",
          cni: { nom: "HERVÉ", prenoms: "JEAN-FRANÇOIS", dateNaissance: "1966-02-11", mrz: MRZ_HERVE },
        },
        luLe: "2026-08-31T13:50:00.000Z",
      }
    );
    expect(documentsInWrongName(r, ["Jean francois Herve"])).toEqual([]);
  });

  it("links the BACK that carries only the surname, when the front is recognised", () => {
    // ⚠⚠ Measured on the real 6312 readings: the back of the wife's card carries
    // "HOK" and nothing else, no given name. Compared with both principals, it
    // shares no word and came out as "in another person's name". Its front
    // carries "HOK Sreyna" and matches.
    let r: DocumentReadingRegistry = registerDocumentReading(
      {},
      {
        documentId: "authentication_otherowner.1234.piece_identite",
        libelleGed: "Piece identite",
        nomFichier: "piece_identite_SreynaHERVE_0b0b2.jpg",
        nature: "cni",
        champs: { typeReel: "cni", cni: { nom: "HOK", prenoms: "Sreyna" } },
        luLe: "2026-08-31T13:52:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "authentication_otherowner.1234.piece_identite_verso",
      libelleGed: "Piece identite verso",
      nomFichier: "piece_identite_verso_SreynaHERVE_0c0c3.jpg",
      nature: "cni",
      champs: { typeReel: "cni", cni: { nom: "HOK", prenoms: null } },
      luLe: "2026-08-31T13:54:00.000Z",
    });
    expect(documentsInWrongName(r, ["Jean francois Herve", "Sreyna Herve"])).toEqual([]);
  });

  it("⚠ two documents of the same STRANGER do not validate each other", () => {
    // The safeguard: the other document must itself match a principal.
    let r: DocumentReadingRegistry = registerDocumentReading(
      {},
      {
        documentId: "d-cni-1",
        libelleGed: "Piece identite",
        nomFichier: "recto.jpg",
        nature: "cni",
        champs: { typeReel: "cni", cni: { nom: "TESSIER", prenoms: "Celine" } },
        luLe: "2026-08-31T13:52:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "d-cni-2",
      libelleGed: "Piece identite verso",
      nomFichier: "verso.jpg",
      nature: "cni",
      champs: { typeReel: "cni", cni: { nom: "TESSIER", prenoms: null } },
      luLe: "2026-08-31T13:54:00.000Z",
    });
    expect(documentsInWrongName(r, ["Jean francois Herve", "Sreyna Herve"])).toHaveLength(2);
  });

  it("still flags an identity foreign to ALL principals", () => {
    // The 6273 safeguard holds: TESSIER is neither one nor the other.
    const registry: DocumentReadingRegistry = registerDocumentReading(
      {},
      {
        documentId: "d-cni",
        libelleGed: "Piece identite",
        nomFichier: "piece_identite_SamiraBENKHALED_0d0d4.pdf",
        nature: "cni",
        champs: { typeReel: "cni", cni: { nom: "TESSIER", prenoms: "CELINE" } },
        luLe: "2026-08-31T13:52:00.000Z",
      }
    );
    const warnings = documentsInWrongName(registry, ["Jean francois Herve", "Sreyna HOK"]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].motif).toBe("nomDifferent");
    expect(warnings[0].explication).toContain("Sreyna HOK");
  });

  it("refuses to align what is not a miscounted chevron", () => {
    // Three characters off: no longer a lost chevron, it is a truncated line. We
    // do not guess, the line stays as is.
    const short = "IDFRAHERVE<<<<<<<<<<<<<<<<<996139";
    expect(realignMrzLines("TD2", [short, "1511428709392JEAN<FRANCOIS<6602118MS"])[0]).toBe(short);
  });

  it("never validates an alignment the check digits reject", () => {
    // An invented band: lengths can be adjusted, but no variant makes a check
    // digit match. The original line stays, and the verdict does not rise.
    const invented = "IDFRAMARTIN<<<<<<<<<<<<<<<<<<111111\n" + "999999999999<9JEAN<<<<<<<<<<<<9901019MX";
    const verdict = verifyMrz(invented, {
      nom: "MARTIN",
      prenoms: "JEAN",
      dateNaissance: "1999-01-01",
    });
    expect(verdict.statut).not.toBe("verifiee");
  });
});
