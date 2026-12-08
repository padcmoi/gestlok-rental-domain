import { describe, expect, it } from "vitest";
import { parseGp1LettingFeeBasis, computeLettingFeeAmount, type LettingFeeBasis } from "../../src/fees/gp1-letting-fee-terms";

// ⚠ THESE STRINGS KEEP THE SHAPES GP1 CARRIES (survey of 2026-08-14), HTML
// entities included. The rates, prices and amounts are fictitious.
const FILE_INPUTS = { loyerHorsCharges: 660, charges: 45, surface: 41.5 };

describe("the wordings GP1 actually carries", () => {
  it("reads « Un mois de loyer charges comprises »", () => {
    const b = parseGp1LettingFeeBasis("Un mois de loyer charges comprises");
    expect(b.forme).toBe("moisDeLoyer");
    expect((b as Extract<LettingFeeBasis, { forme: "moisDeLoyer" }>).mois).toBe(1);
    expect((b as Extract<LettingFeeBasis, { forme: "moisDeLoyer" }>).charges).toBe("incluses");
  });

  it("tells rent with charges from rent without charges", () => {
    const excludingCharges = parseGp1LettingFeeBasis("Un mois de loyer Hors Charges");
    expect((excludingCharges as Extract<LettingFeeBasis, { forme: "moisDeLoyer" }>).charges).toBe("exclues");
  });

  it("reads « 8% TTC du loyer annuel charges incluses »", () => {
    const b = parseGp1LettingFeeBasis("8% TTC du loyer annuel charges incluses");
    expect(b.forme).toBe("pourcentageAnnuel");
    expect(b).toMatchObject({ forme: "pourcentageAnnuel", taux: 8 });
    expect((b as Extract<LettingFeeBasis, { forme: "pourcentageAnnuel" }>).charges).toBe("incluses");
  });

  it("reads « 6% du loyer annuel hors charges »", () => {
    const b = parseGp1LettingFeeBasis("6% du loyer annuel hors charges");
    expect(b).toMatchObject({ forme: "pourcentageAnnuel", taux: 6 });
    expect((b as Extract<LettingFeeBasis, { forme: "pourcentageAnnuel" }>).charges).toBe("exclues");
  });

  it("reads « Offert (EDL à 3€/m2 en sus) »", () => {
    const b = parseGp1LettingFeeBasis("Offert (EDL à 3€/m2 en sus)");
    expect(b.forme).toBe("offert");
    expect((b as Extract<LettingFeeBasis, { forme: "offert" }>).edlAuMetreCarre).toBe(3);
  });

  it("reads per-m² scales in every spelling", () => {
    for (const s of ["12€/M²", "12€/m²", "14€/m2", "8€/m²", "10€/m²"]) {
      expect(parseGp1LettingFeeBasis(s).forme).toBe("auMetreCarre");
    }
  });

  it("reads the letting surcharge, HTML entity included", () => {
    // Same shape as GP1: it stores the apostrophe encoded.
    const b = parseGp1LettingFeeBasis("14€/M2 + 90€ d&#x27;entremise");
    expect(b.forme).toBe("auMetreCarre");
    expect(b).toMatchObject({ forme: "auMetreCarre", euros: 14, supplement: 90 });
  });

  it("reads French-style decimals", () => {
    const b = parseGp1LettingFeeBasis("14,26€/m²+90€");
    expect(b).toMatchObject({ forme: "auMetreCarre", euros: 14.26, supplement: 90 });
  });

  it("reads a flat amount", () => {
    expect(parseGp1LettingFeeBasis("560").forme).toBe("montantFixe");
    expect(parseGp1LettingFeeBasis(2135).forme).toBe("montantFixe");
  });
});

describe("what the module refuses to guess", () => {
  it("does not decide when the sentence sets BOTH shares", () => {
    // « UN MOIS DE LOYER POUR LE PROPRIETAIRE, UN MOIS POUR LE LOCATAIRE ».
    // The module does not know which one is the landlord's.
    const b = parseGp1LettingFeeBasis("UN MOIS DE LOYER POUR LE PROPRIETAIRE, UN MOIS POUR LE LOCATAIRE");
    expect(b.forme).toBe("aPreciser");
  });

  it("does not pick the zone for the property manager", () => {
    const b = parseGp1LettingFeeBasis("8€/m2 (zone non tendue) ; 10€/m2 (zone tendue) ; 12€/m2 (zone très tendue)");
    expect(b.forme).toBe("aPreciser");
  });

  it("NEVER falls back to one month of rent", () => {
    // ⚠ This is the most frequent case, hence the one we would be tempted to
    // assume, and assuming here means billing a month to someone we had
    // promised it free.
    const b = parseGp1LettingFeeBasis("à voir avec le propriétaire");
    expect(b.forme).toBe("aPreciser");
  });

  it("treats empty as a question, not as zero", () => {
    expect(parseGp1LettingFeeBasis("").forme).toBe("aPreciser");
    expect(parseGp1LettingFeeBasis(null).forme).toBe("aPreciser");
  });

  it("always keeps the original sentence", () => {
    // It is what was negotiated, not our interpretation.
    for (const s of ["Un mois de loyer charges comprises", "560", "Offert (EDL à 3€/m2 en sus)", "n’importe quoi"]) {
      expect(parseGp1LettingFeeBasis(s).brut).toBe(s);
    }
  });
});

describe("the amount, and its proof", () => {
  it("computes one month of rent with charges", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("Un mois de loyer charges comprises"), FILE_INPUTS);
    expect(r).toMatchObject({ montant: 705 });
    expect("calcul" in r && r.calcul).toContain("705,00 €");
  });

  it("computes an annual percentage", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("8% TTC du loyer annuel charges incluses"), FILE_INPUTS);
    // 705 × 12 = 8 460 ; 8 % = 676,80.
    expect(r).toMatchObject({ montant: 676.8 });
    // Thousands are spaced: the computation is meant to be checked by eye.
    expect("calcul" in r && r.calcul).toContain("8 460,00 €");
  });

  it("computes a per-m² scale with letting surcharge", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("14€/m² + 90€"), FILE_INPUTS);
    // 41,50 × 14 + 90 = 671,00.
    expect(r).toMatchObject({ montant: 671 });
  });

  it("computes « offert » as zero, without hiding the inventory", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("Offert (EDL à 3€/m2 en sus)"), FILE_INPUTS);
    expect(r).toMatchObject({ montant: 124.5 });
    expect("calcul" in r && r.calcul).toContain("offerte");
  });

  it("stops when the surface is missing, instead of returning zero", () => {
    // ⚠ A missing surface is not zero: a 0 € fee sent to the
    // mandate is lost revenue nobody will notice.
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("12€/m²"), {
      ...FILE_INPUTS,
      surface: null,
    });
    expect("manque" in r).toBe(true);
  });

  it("stops when charges are missing while the basis includes them", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("Un mois de loyer charges comprises"), {
      ...FILE_INPUTS,
      charges: null,
    });
    expect("manque" in r).toBe(true);
  });

  it("does not need the charges when the basis excludes them", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("Un mois de loyer Hors Charges"), {
      ...FILE_INPUTS,
      charges: null,
    });
    expect(r).toMatchObject({ montant: 660 });
  });

  it("raises the question when the sentence was not understood", () => {
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("à négocier"), FILE_INPUTS);
    expect("manque" in r).toBe(true);
    expect("brut" in r && r.brut).toBe("à négocier");
  });

  it("always proves its figure", () => {
    // A bare number cannot be checked; the computation can be at a glance.
    const r = computeLettingFeeAmount(parseGp1LettingFeeBasis("Un mois de loyer charges comprises"), FILE_INPUTS);
    expect("calcul" in r && r.calcul.length).toBeGreaterThan(15);
  });
});
