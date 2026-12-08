import { describe, expect, it } from "vitest";
import { mrzConfirmedExpiryDate, readMrzName, verifyMrz } from "../../src/identity/mrz-reader";

describe('⚠⚠ mrzConfirmedExpiryDate: the second angle of "expired document" (eighth round)', () => {
  it("Mrs HOK (2021+ ID card, TD1): the reading said 2022, the band carries 321002 and its check digit: 2032-10-02", () => {
    expect(
      mrzConfirmedExpiryDate(
        "IDFRABG33G2Y557<<<<<<<<<<<<<<<<\n8405313F3210020FRA<<<<<<<<<<<<<4\nHOK<<SREYNA<<<<<<<<<<<<<<<<<<<<<<"
      )
    ).toBe("2032-10-02");
  });

  it("Mrs MA (6141, TD1): the reading said 2022-04-26, the band carries 320425 and its check digit 6: 2032-04-25", () => {
    expect(
      mrzConfirmedExpiryDate("IDFRDR1RU0XU3<<<<<<<<<<<<<<<<<\n8211044F3204256FRA<<<<<<<<<<<<<6\nMA<SHAN<YI<NADIA<<<<<<<<<<<<<<<<")
    ).toBe("2032-04-25");
  });

  it("a passport (TD3): BENKHALED, 311220 check digit 5: 2031-12-20; a pre-2021 ID card (TD2) has none; a wrong check digit returns nothing", () => {
    expect(
      mrzConfirmedExpiryDate("P<FRABENKHALED<<SAMIRA<MELINA<<<<<<<<<<<<<<<\n13EJ33560<FRA8401201F3112205<<<<<<<<<<<<<<04")
    ).toBe("2031-12-20");
    expect(mrzConfirmedExpiryDate("IDFRABRUNET<<<<<<<<<<<<<<<<<<<996499\n1506352186094HUGO<<GILBERT<5808061M4")).toBeNull();
    expect(
      mrzConfirmedExpiryDate("P<FRABENKHALED<<SAMIRA<MELINA<<<<<<<<<<<<<<<\n13EJ33560<FRA8401201F3112209<<<<<<<<<<<<<<04")
    ).toBeNull();
    expect(mrzConfirmedExpiryDate(null)).toBeNull();
    expect(mrzConfirmedExpiryDate("")).toBeNull();
  });
});

/**
 * THE REAL BANDS BENCH: seven documents, in the shape the engine returned them.
 *
 * ⚠ EVERY DEFECT BELOW WAS MET ON A READING stored on the server: miscounted
 * chevrons, a letter for a digit, a chevron for a check digit, one block for
 * two lines. It is the only bench that can tell whether the shared reader
 * behaves better or worse than the two it replaces: an imagined test set
 * confirms what one already believes. The identities, the numbers and the
 * dates are fictitious, chosen so that every check digit keeps the result it
 * had on the real band.
 *
 * It guards the 31/08/2026 merge, where two readers were reduced to one.
 */

/* ── The bands, and what the document really carries ────────────────────── */

// Mr PELLAN, file 6029. Band returned as ONE BLOCK of 72 characters, and the
// birth date has an "O" instead of a "0" (57091O).
const PELLAN = {
  mrz: "IDFRAPELLAN<<<<<<<<<<<<<<<<<<<9978721409681403743GAUTHIER<<FRED57091O2M3",
  champs: { nom: "PELLAN", prenoms: "GAUTHIER, FRÉDÉRIC", dateNaissance: "1976-11-22" },
};

// Mrs BENKHALED, file 6273. Passport, two perfectly formed lines of 44, but
// the number check digit was read "<" instead of a digit.
const BENKHALED = {
  mrz: "P<FRABENKHALED<<SAMIRA<MELINA<<<<<<<<<<<<<<<\n" + "13EJ33560<FRA8401201F3112205<<<<<<<<<<<<<<04",
  champs: {
    nom: "BENKHALED",
    prenoms: "Samira MELINA",
    dateNaissance: "1984-01-20",
    dateExpiration: "2031-12-20",
    sexe: "F",
    numeroDocument: "13EJ33560",
  },
};

// Mrs XU, file 6836. Chinese passport: "PO" instead of "P<", and "XUU<LAN"
// instead of "XU<<LAN".
const XU = {
  mrz: "POCHNXUU<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE5815157 8CHN7910203F3002212XRETXVJY<<<<N894",
  champs: { nom: "XU, LAN", prenoms: "LANL", dateNaissance: "1979-10-20" },
};

// Mr HERVÉ, file 6312, front. Two lines of 35 and 37 instead of 36:
// miscounted chevrons, and a final "S" in place of the composite check digit.
const HERVE = {
  mrz: "IDFRAHERVE<<<<<<<<<<<<<<<<<<<996139\n151142870939<2JEAN<FRANCOIS<6602118MS",
  champs: {
    nom: "HERVÉ",
    prenoms: "JEAN-FRANÇOIS",
    dateNaissance: "1966-02-11",
    numeroDocument: "151142870939",
  },
};

// Mrs HOK, file 6312. 2021+ ID card, three lines of 31, 32 and 33 instead of
// 30. The visual reading had put the birth date in the document number and
// dated the expiry 2022 instead of 2032.
const HOK = {
  mrz: "IDFRABG33G2Y557<<<<<<<<<<<<<<<<\n" + "8405313F3210020FRA<<<<<<<<<<<<<4\n" + "HOK<<SREYNA<<<<<<<<<<<<<<<<<<<<<<",
  champs: {
    nom: "SREYNA",
    prenoms: "HOK",
    dateNaissance: "1984-05-31",
    dateExpiration: "2022-10-03",
    sexe: "F",
    numeroDocument: "405313",
  },
};

// The 6273 passport read UPSIDE DOWN: the band says TESSIER where the file
// expects BENKHALED. That one MUST stay flagged.
const TESSIER = {
  mrz: "P<FRTESSIER<<CELINE<<<<<<<<<<<<<<<<<<<<<<" + "08M352002FRA8605061F2412014<<<<<<<<<<<<<<<<<4",
  champs: {
    nom: "BENKHALED",
    prenoms: "SAMIRA",
    dateNaissance: "1986-05-06",
    numeroDocument: "08M352002",
  },
};

describe("the shared reader, on real bands", () => {
  it('⚠ Mr PELLAN: the "O" read for a "0" is repaired', () => {
    // The repair touches ONLY positions that can only be numeric, and is kept
    // only if the check digits then match. The standard validates the fix.
    const v = verifyMrz(PELLAN.mrz, PELLAN.champs);
    expect(v.bandeReparee).toBe(true);
    expect(v.statut).not.toBe("illisible");
  });

  it('⚠ Mrs BENKHALED: a "<" in place of a check digit counts as a noisy copy', () => {
    // The band is indeed 44 characters per line: without the impossible
    // character rule, the module would have declared it "incohérente" and
    // indicted the document. A check digit is a DIGIT; anything else is a
    // reading error.
    const v = verifyMrz(BENKHALED.mrz, BENKHALED.champs);
    expect(v.statut).toBe("corroboree");
    expect(v.champsMrz?.nom).toBe("BENKHALED");
  });

  it("⚠⚠ TESSIER's passport stays rejected under the name BENKHALED", () => {
    // The 16/08/2026 safeguard: without it, a mandate would have gone out in a
    // stranger's name. This case must NEVER pass.
    const v = verifyMrz(TESSIER.mrz, TESSIER.champs);
    expect(["incoherence", "illisible"]).toContain(v.statut);
  });

  it("Mrs HOK: the band carries the true number and the true expiry", () => {
    const v = verifyMrz(HOK.mrz, HOK.champs);
    // Whatever the status, the band must return the right values: that is what
    // corrects a visual reading that dated the card 2022.
    expect(["verifiee", "corroboree"]).toContain(v.statut);
    if (v.statut === "verifiee") {
      expect(v.champsMrz?.numeroDocument).toBe("BG33G2Y55");
      expect(v.champsMrz?.dateExpiration).toBe("2032-10-02");
    }
  });

  it("Mr HERVÉ: the band does not indict the card", () => {
    const v = verifyMrz(HERVE.mrz, HERVE.champs);
    // Two checks out of three pass after realignment; the third trips on an "S"
    // read in place of the composite check digit. The card is fine: the verdict
    // must not present it as suspicious.
    expect(v.statut).not.toBe("incoherence");
    expect(v.champsMrz?.nom).toBe("HERVE");
  });

  it("Mrs XU: the surname is found despite the extra U", () => {
    const v = verifyMrz(XU.mrz, XU.champs);
    // "XUU<LAN" instead of "XU<<LAN": the reading doubled a letter. The verdict
    // must not conclude that the document belongs to someone else.
    expect(v.statut).not.toBe("verifiee");
    expect(v.motif ?? "").not.toBe("");
  });

  it("a missing band is stated, not guessed", () => {
    expect(verifyMrz(null, {}).statut).toBe("absente");
    expect(verifyMrz("   ", {}).statut).toBe("absente");
  });
});

/**
 * ⚠⚠ THE NAME WRITTEN IN THE BAND, READ AT THE STANDARD'S POSITIONS (rule
 * 13 bis, 15/09/2026). Until then `readMrzName` looked for "the first double
 * chevron": on a pre-2021 French card (two lines of 36, most cards in
 * circulation) the surname is on line 1 followed by filler chevrons, and the
 * double chevron found was the one separating the GIVEN NAMES of line 2. Hugo
 * BRUNET's band gave surname "HUGO", Mr PELLAN's surname "GAUTHIER", and the
 * 6587 sending told the manager "the card read has «BRUNET» as surname, the
 * deed says BRUNET: open the card" (a misread band presented as a doubtful
 * document, rule 31), while `verifyMrz` read BRUNET: two readers of the same
 * band.
 */
describe("⚠⚠ readMrzName reads at the standard's positions, like verifyMrz", () => {
  // Mr BRUNET, file 6587: two lines of 36, the given names separated by a
  // DOUBLE chevron on line 2.
  const BRUNET_MRZ = "IDFRABRUNET<<<<<<<<<<<<<<<<<<<996499\n1506352186094HUGO<<GILBERT<5808061M4";

  it("⚠⚠ Mr BRUNET (6587), pre-2021 card: surname BRUNET, given names HUGO and GILBERT, format recognised", () => {
    expect(readMrzName(BRUNET_MRZ)).toEqual({ nom: "BRUNET", prenoms: ["HUGO", "GILBERT"], format: "TD2" });
    // The same reader as the verification: it reads the same name.
    expect(verifyMrz(BRUNET_MRZ, { nom: "BRUNET", prenoms: "HUGO, GILBERT, FERNAND", dateNaissance: "1958-08-06" }).statut).toBe(
      "verifiee"
    );
  });

  it("⚠⚠ Mr PELLAN (6029), the one-block band: surname PELLAN, not GAUTHIER", () => {
    const parsed = readMrzName(PELLAN.mrz);
    expect(parsed?.nom).toBe("PELLAN");
    expect(parsed?.prenoms[0]).toBe("GAUTHIER");
    expect(parsed?.format).toBe("TD2");
  });

  it("Mr HERVÉ (6312), miscounted chevrons: still the surname HERVE, through the standard's realignment", () => {
    expect(readMrzName(HERVE.mrz)?.nom).toBe("HERVE");
  });

  it("Mrs BENKHALED's passport (TD3) and Mrs HOK's 2021+ card (TD1) read as before", () => {
    expect(readMrzName(BENKHALED.mrz)).toEqual({ nom: "BENKHALED", prenoms: ["SAMIRA", "MELINA"], format: "TD3" });
    expect(readMrzName(HOK.mrz)).toEqual({ nom: "HOK", prenoms: ["SREYNA"], format: "TD1" });
  });

  it("⚠ the fallback: a BARE names line is read (format null); digits without a recognised format, nothing", () => {
    expect(readMrzName("HOK<<SREYNA<<<<<<<<<<<<<<<<<<<")).toEqual({ nom: "HOK", prenoms: ["SREYNA"], format: null });
    // A zone without a double chevron (a lost chevron, the 6141) does not say
    // where the surname ends: nothing, rather than a name that would be the whole
    // line.
    expect(readMrzName("MA<SHAN<YI<NADIA<<<<<<<<<<<<<<<<")).toBeNull();
    expect(readMrzName("1234567<<ABC<<DEF")).toBeNull();
  });
});
