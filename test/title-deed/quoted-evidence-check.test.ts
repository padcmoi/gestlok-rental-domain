/**
 * Mechanical check of quotes.
 *
 * The passages keep the shape of the deed of file 6381 (notarial certificate,
 * off-plan sale). Names, places, dates and amounts are fictitious.
 */
import { describe, expect, it } from "vitest";
import { retainedDeedAddress, quoteProvesBuyer } from "../../src/title-deed/quoted-evidence-check";

const BUYER_QUOTE =
  "Au profit de : Madame Christine Ginette VIAL, infirmière, demeurant à EXAMPLEVILLE (00001) " +
  "12 rue des Lilas. Née à SAINT-EXEMPLE (00002), le 14 mai 1951.";

const SELLER_QUOTE =
  "Par : La Société dénommée SOCIETE EXEMPLE DE PROMOTION - S.E.P., " +
  "Société par actions simplifiée au capital de 150.000 €, dont le siège est à EXAMPLEVILLE.";

describe("does the quote prove the buyer?", () => {
  it("accepts a quote carrying the wording and the name", () => {
    const v = quoteProvesBuyer("Christine Ginette VIAL", BUYER_QUOTE);
    expect(v.valide).toBe(true);
    expect(v.raison).toBeNull();
  });

  it("REFUSES the passage designating the seller", () => {
    // This is the exact error of 6381: the engine returns the company, quoting
    // the seller's block. The answer is rejected before it reaches the screen.
    const v = quoteProvesBuyer("SOCIETE EXEMPLE DE PROMOTION - S.E.P.", SELLER_QUOTE);
    expect(v.valide).toBe(false);
    expect(v.raison).toContain("VENDEUR");
  });

  it("refuses an answer without a quote: unverifiable", () => {
    const v = quoteProvesBuyer("Christine VIAL", null);
    expect(v.valide).toBe(false);
    expect(v.raison).toContain("aucun passage");
  });

  it("refuses a name missing from the quoted passage", () => {
    const v = quoteProvesBuyer("Jean DUPONT", BUYER_QUOTE);
    expect(v.valide).toBe(false);
    expect(v.raison).toContain("ne figure pas");
  });

  it("refuses a passage without any role wording", () => {
    const v = quoteProvesBuyer("Christine VIAL", "Madame Christine VIAL, infirmière, demeurant à Exampleville.");
    expect(v.valide).toBe(false);
    expect(v.raison).toContain("au profit de");
  });

  it("tolerates word order and secondary given names", () => {
    const v = quoteProvesBuyer("VIAL Christine", BUYER_QUOTE);
    expect(v.valide).toBe(true);
  });

  it("requires nothing when no name is returned", () => {
    // Empty holders: there is nothing to prove, and above all nothing to refuse.
    expect(quoteProvesBuyer(null, null).valide).toBe(true);
    expect(quoteProvesBuyer("", SELLER_QUOTE).valide).toBe(true);
  });
});

describe("address corrected by hand", () => {
  it("retains the handwritten correction", () => {
    // The 15 struck out, the 17 written over it: the 17 prevails.
    const r = retainedDeedAddress("15 Avenue Lavoisier", "17 Avenue Lavoisier");
    expect(r.adresse).toBe("17 Avenue Lavoisier");
    expect(r.correctionManuscrite).toBe(true);
  });

  it("reports nothing when there is no strike-through", () => {
    const r = retainedDeedAddress("17 Avenue Lavoisier", null);
    expect(r.adresse).toBe("17 Avenue Lavoisier");
    expect(r.correctionManuscrite).toBe(false);
  });

  it("reports nothing when the correction repeats the same address", () => {
    const r = retainedDeedAddress("17 Avenue Lavoisier", "17 Avenue Lavoisier");
    expect(r.correctionManuscrite).toBe(false);
  });
});
