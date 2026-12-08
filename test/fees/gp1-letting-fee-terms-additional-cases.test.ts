import { describe, expect, it } from "vitest";
import { parseGp1LettingFeeBasis, computeLettingFeeAmount } from "../../src/fees/gp1-letting-fee-terms";

// ⚠ The rent, charges and surface below are fictitious.
const FILE_INPUTS = { loyerHorsCharges: 660, charges: 45, surface: 41.5 };

/**
 * ── THE WORDINGS THE SURVEY HAD NOT SHOWN ───────
 *
 * ⚠ The sentences below are MADE UP, built on the forms the
 * module itself declares it recognises. None comes from a file.
 *
 * They cover the paths the frequent cases leave aside: the
 * fractions of a month, unconditional free of charge, the incomplete file, and the
 * places where returning a figure would be worse than handing back control.
 */

/** A file of which nothing is known yet: no rent, no charges, no surface. */
const EMPTY_INPUTS = { loyerHorsCharges: null, charges: null, surface: null };

/**
 * A number that overflows what a number can hold, as an unfortunate
 * copy-paste drops into a free-text field.
 */
const IMPOSSIBLE_FIGURE = "9".repeat(400);

describe("the field GP1 never filled in", () => {
  it("treats a missing value as the empty field", () => {
    expect(parseGp1LettingFeeBasis(undefined)).toMatchObject({ forme: "aPreciser", brut: "" });
  });

  it("treats a whitespace-only field as empty", () => {
    expect(parseGp1LettingFeeBasis("   ")).toMatchObject({ forme: "aPreciser", brut: "" });
  });

  it("carries the question up to the amount, instead of computing zero", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis(undefined), FILE_INPUTS);
    expect("manque" in r && r.manque).toBe("GP1 ne porte aucune valeur.");
  });
});

describe("fractions of a month, in their spellings", () => {
  it("reads « 1 mois de loyer » in digits like « Un mois de loyer »", () => {
    expect(parseGp1LettingFeeBasis("1 mois de loyer charges comprises")).toMatchObject({
      forme: "moisDeLoyer",
      mois: 1,
      charges: "incluses",
    });
  });

  it("reads « Deux mois de loyer », and computes for two", () => {
    expect(parseGp1LettingFeeBasis("Deux mois de loyer chargé")).toMatchObject({ forme: "moisDeLoyer", mois: 2 });
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("Deux mois de loyer chargé"), FILE_INPUTS);
    // 660 + 45 = 705 of rent including charges, twice.
    expect(r).toMatchObject({ montant: 1410 });
    expect("calcul" in r && r.calcul).toContain("2 mois de loyer chargé");
    expect("calcul" in r && r.calcul).toContain("1 410,00 €");
  });

  it("reads the half month, in words as in decimals", () => {
    expect(parseGp1LettingFeeBasis("Demi mois de loyer chargé")).toMatchObject({ forme: "moisDeLoyer", mois: 0.5 });
    expect(parseGp1LettingFeeBasis("0,5 mois de loyer hors charges")).toMatchObject({
      forme: "moisDeLoyer",
      mois: 0.5,
      charges: "exclues",
    });
  });

  it("writes the half month French-style in its proof", () => {
    // A « 0.5 mois » with an English decimal point reads like a mistake on a mandate.
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("0,5 mois de loyer hors charges"), FILE_INPUTS);
    expect(r).toMatchObject({ montant: 330 });
    expect("calcul" in r && r.calcul).toContain("0,5 mois de loyer hors charges");
  });
});

describe("the free service granted to the landlord", () => {
  it("reads « Gratuit » like « Offert », with no reserved inventory", () => {
    expect(parseGp1LettingFeeBasis("Gratuit pour le bailleur")).toMatchObject({
      forme: "offert",
      edlAuMetreCarre: null,
    });
  });

  it("computes free as zero without asking the file anything", () => {
    // Here zero is a negotiated VALUE, not a gap: nothing is due, and the
    // rent and surface are irrelevant.
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("Gratuit pour le bailleur"), EMPTY_INPUTS);
    expect(r).toMatchObject({ montant: 0, calcul: "offert au bailleur" });
  });

  it("stops when the surface is missing and the inventory is reserved", () => {
    // ⚠ Returning 0 € here would lose the inventory, which is still due.
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("Offert (EDL à 3€/m2 en sus)"), { ...FILE_INPUTS, surface: null });
    expect("manque" in r && r.manque).toContain("surface");
  });
});

describe("an amount settled in the file is self-sufficient", () => {
  it("computes the flat amount without asking for anything else", () => {
    // The amount was negotiated as is: neither the rent nor the surface enter
    // this calculation, and their absence must not stop it.
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("560"), EMPTY_INPUTS);
    expect(r).toMatchObject({ montant: 560, calcul: "montant arrêté au dossier" });
  });

  it("reads an amount suffixed with euros", () => {
    expect(parseGp1LettingFeeBasis("745 euros")).toMatchObject({ forme: "montantFixe", euros: 745 });
  });

  it("does NOT read an amount with spaced thousands: it goes back as a question", () => {
    // ⚠ « 1 350 € » is not recognised, and that is the right answer: reading it
    // as « 1 € » would cost the mandate 1,349 € without anyone noticing.
    expect(parseGp1LettingFeeBasis("1 350 €")).toMatchObject({ forme: "aPreciser" });
  });
});

describe("a percentage is only read if it says of what", () => {
  it("reads the percentage of collected rents", () => {
    expect(parseGp1LettingFeeBasis("4% des loyers encaissés")).toMatchObject({
      forme: "pourcentageAnnuel",
      taux: 4,
    });
  });

  it("refuses a percentage without a basis rather than assuming the year", () => {
    // « 9% du loyer »: of the monthly rent, or the annual rent? Twelve times the gap.
    expect(parseGp1LettingFeeBasis("9% du loyer")).toMatchObject({ forme: "aPreciser" });
  });

  it("computes a decimal rate excluding charges, and writes it French-style", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("6,5% du loyer annuel hors charges"), {
      ...FILE_INPUTS,
      charges: null,
    });
    // 660 × 12 = 7 920 ; 6,5 % = 514,80.
    expect(r).toMatchObject({ montant: 514.8 });
    expect("calcul" in r && r.calcul).toContain("6,5 % du loyer hors charges annuel");
  });
});

describe("the per-m² scale without surcharge", () => {
  it("computes the scale alone, without adding a phantom letting fee", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("12€/m²"), FILE_INPUTS);
    // 41,50 × 12 = 498,00.
    expect("montant" in r && r.montant).toBeCloseTo(498, 2);
    expect("calcul" in r && r.calcul).toContain("12,00 €/m²");
    expect("calcul" in r && r.calcul).toContain("498,00 €");
    expect("calcul" in r && r.calcul).not.toContain("+");
  });
});

describe("the limits of refusing to decide", () => {
  it("only refuses to split when BOTH shares are named", () => {
    // « propriétaire » alone does not set two shares: the sentence stays readable,
    // and sending it back as a question would be manual work for nothing.
    expect(parseGp1LettingFeeBasis("Un mois de loyer propriétaire")).toMatchObject({
      forme: "moisDeLoyer",
      mois: 1,
    });
  });

  it("computes a single per-m² scale, and refuses only from two", () => {
    expect(parseGp1LettingFeeBasis("10€/m2 zone tendue")).toMatchObject({ forme: "auMetreCarre", euros: 10 });
  });
});

describe("a figure that is not one never becomes an amount", () => {
  it("returns « à préciser » when the number overflows, instead of an infinite amount", () => {
    // ⚠ An infinite amount sent to the mandate would print as is; a
    // question asked to the property manager, however, gets handled.
    expect(parseGp1LettingFeeBasis(IMPOSSIBLE_FIGURE)).toMatchObject({ forme: "aPreciser" });
    expect(parseGp1LettingFeeBasis(`${IMPOSSIBLE_FIGURE}% du loyer annuel`)).toMatchObject({ forme: "aPreciser" });
    expect(parseGp1LettingFeeBasis(`${IMPOSSIBLE_FIGURE}€/m²`)).toMatchObject({ forme: "aPreciser" });
  });

  it("keeps the legible scale and drops only the illegible surcharge", () => {
    expect(parseGp1LettingFeeBasis(`14€/m² + ${IMPOSSIBLE_FIGURE}€`)).toMatchObject({
      forme: "auMetreCarre",
      euros: 14,
      supplement: 0,
    });
  });
});

describe("an incomplete file stops the computation, never the reverse", () => {
  it("stops when the rent is missing, for a month as for a percentage", () => {
    // ⚠ A missing rent is not zero: it means « we do not know ».
    const months = computeLettingFeeAmount(parseGp1LettingFeeBasis("Un mois de loyer charges comprises"), {
      ...FILE_INPUTS,
      loyerHorsCharges: null,
    });
    expect("manque" in months && months.manque).toContain("loyer");
    const percentage = computeLettingFeeAmount(parseGp1LettingFeeBasis("8% TTC du loyer annuel charges incluses"), {
      ...FILE_INPUTS,
      loyerHorsCharges: null,
    });
    expect("manque" in percentage && percentage.manque).toContain("loyer");
  });

  it("keeps the original sentence even when refusing to compute", () => {
    // It is the one that was negotiated: it follows the question to the property manager.
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("Un mois de loyer charges comprises"), EMPTY_INPUTS);
    expect("brut" in r && r.brut).toBe("Un mois de loyer charges comprises");
  });
});
