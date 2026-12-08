import { describe, expect, it } from "vitest";
import { leaseFindings, missingLeasePages } from "../../src/lease/lease-findings";
import type { ExtractedLease } from "../../src/documents/extracted-document-types";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE 6718 LEASE, AND EVERYTHING THAT HAD TO BE OPENED TO SEE IT.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER, 09/09/2026: "you must ask for the complete lease, and
 * note the inconsistencies for the manager."
 *
 * ⚠ THIS BENCH EXISTS BECAUSE THE AGENCY DOUBTED. Faced with "furnished lease,
 * 9 months", it wrote: "9 months, are you sure?? it looks odd". It was right,
 * and opening the document showed far worse than the term.
 *
 * THE VALUES IN THIS FILE ARE FICTITIOUS. They keep the shape of the contract
 * read by eye on the PDF images on 09/09/2026: a misread handwritten rent, a
 * deposit that betrays it, the first and last printed pages only.
 */

/** The 6718 lease, as the reading returned it BEFORE correction. */
const LEASE_6718_AS_READ: ExtractedLease = {
  locataires: [{ prenom: "Sophie", nom: "BARDET", telephone: null, email: null }],
  loyerMensuel: 605, // ⚠ the contract says "Six cent cinquante cinq euros"
  chargesMensuelles: 62,
  typeCharges: "forfait",
  depotGarantie: 1310,
  dateEffet: null,
  dateSignature: "2024-02-19",
  dureeMois: 9,
  meuble: true,
  colocation: false,
  surfaceLogement: 27,
  manuscrit: true,
  pagesImprimees: [1, 7],
  equipementsCollectifs: ["ascenseur", "chauffage collectif", "digicode"],
};

describe("⚠⚠ a TRUNCATED uploaded lease is requested again", () => {
  it("⚠⚠ THE REAL CASE: pages 1 and 7 of a seven-page contract", () => {
    expect(missingLeasePages(LEASE_6718_AS_READ)).toEqual([2, 3, 4, 5, 6]);
  });

  it("⚠⚠ and the finding SAYS the complete lease must be requested again", () => {
    const findings = leaseFindings(LEASE_6718_AS_READ);
    const missing = findings.find((x) => x.aReclamer);
    expect(missing).toBeDefined();
    expect(missing!.texte).toContain("INCOMPLET");
    expect(missing!.texte).toContain("bail complet");
    expect(missing!.gravite).toBe("alerte");
  });

  /**
   * ⚠⚠ WE DO NOT COUNT SHEETS, WE READ THE NUMBERING. Our reading cap also
   * cuts long documents: an eight-page lease of which only six are read would
   * wrongly look truncated, and the landlord would be asked for a document
   * already sent in full.
   */
  it("⚠ a continuous sequence misses nothing, even if incomplete at the end", () => {
    expect(missingLeasePages({ ...LEASE_6718_AS_READ, pagesImprimees: [1, 2, 3, 4, 5, 6] })).toEqual([]);
  });

  it("⚠ a document without numbering is not requested: we do not know", () => {
    expect(missingLeasePages({ ...LEASE_6718_AS_READ, pagesImprimees: [] })).toEqual([]);
    expect(missingLeasePages({ ...LEASE_6718_AS_READ, pagesImprimees: null })).toEqual([]);
    expect(missingLeasePages({ ...LEASE_6718_AS_READ, pagesImprimees: [1] })).toEqual([]);
  });

  it("⚠ and with no lease at all, there is nothing to say", () => {
    expect(leaseFindings(null)).toEqual([]);
  });
});

describe("⚠⚠ a HANDWRITTEN lease gets checked by the manager", () => {
  /**
   * ⚠⚠ THE AGENCY'S RULING, 09/09/2026, on my question about a reading by a more
   * expensive model: "no, a handwritten lease will be checked by the
   * manager, write in the lease box: handwritten lease".
   */
  it("⚠⚠ the « BAIL MANUSCRIT » mention is written out in full", () => {
    const findings = leaseFindings(LEASE_6718_AS_READ);
    expect(findings.some((x) => x.texte.includes("BAIL MANUSCRIT"))).toBe(true);
  });

  it("⚠ a typed lease does not carry this mention", () => {
    const findings = leaseFindings({ ...LEASE_6718_AS_READ, manuscrit: false, pagesImprimees: [] });
    expect(findings.some((x) => x.texte.includes("BAIL MANUSCRIT"))).toBe(false);
  });

  it("⚠ nor does a lease whose form is unknown: we do not invent", () => {
    const findings = leaseFindings({ ...LEASE_6718_AS_READ, manuscrit: null, pagesImprimees: [] });
    expect(findings.some((x) => x.texte.includes("BAIL MANUSCRIT"))).toBe(false);
  });
});

describe("⚠⚠ the security deposit exposes a misread rent", () => {
  /**
   * ⚠⚠ THE CHECK THAT WOULD HAVE CAUGHT THE 605 WITHOUT OPENING THE DOCUMENT.
   * The law caps the deposit at two months of rent excluding charges when
   * furnished. The deposit here is 1,310 €, exactly twice 655 €, not twice
   * 605 €.
   */
  it("⚠⚠ THE REAL CASE: a 1,310 € deposit betrays a rent of 655, not 605", () => {
    const findings = leaseFindings({ ...LEASE_6718_AS_READ, pagesImprimees: [] });
    const alert = findings.find((x) => x.texte.includes("dépôt de garantie"));
    expect(alert).toBeDefined();
    expect(alert!.texte).toContain("655");
    expect(alert!.gravite).toBe("alerte");
  });

  it("⚠ with the REAL rent, the figures add up and nothing shows", () => {
    const findings = leaseFindings({ ...LEASE_6718_AS_READ, loyerMensuel: 655, pagesImprimees: [] });
    expect(findings.some((x) => x.texte.includes("dépôt de garantie"))).toBe(false);
  });

  it("⚠ for an UNFURNISHED letting, the cap is a single month", () => {
    const findings = leaseFindings({
      ...LEASE_6718_AS_READ,
      meuble: false,
      loyerMensuel: 655,
      depotGarantie: 1310,
      pagesImprimees: [],
    });
    expect(findings.some((x) => x.texte.includes("dépôt de garantie"))).toBe(true);
  });
});

describe("⚠ what the other sources say about the same property", () => {
  it("⚠ a rent different from GP1's is reported, without being decided", () => {
    const findings = leaseFindings({ ...LEASE_6718_AS_READ, loyerMensuel: 655, pagesImprimees: [] }, { loyerGp1: 702 });
    const finding = findings.find((x) => x.texte.includes("loyer du bail"));
    expect(finding).toBeDefined();
    expect(finding!.texte).toContain("702");
    // ⚠ A yearly revision explains a gap: we do not cry error.
    expect(finding!.gravite).toBe("surveillance");
  });

  it("⚠ different charges are reported too", () => {
    const findings = leaseFindings({ ...LEASE_6718_AS_READ, loyerMensuel: 655, pagesImprimees: [] }, { chargesGp1: 75 });
    expect(findings.some((x) => x.texte.includes("charges du bail"))).toBe(true);
  });

  it("⚠ identical values produce no noise", () => {
    const findings = leaseFindings(
      { ...LEASE_6718_AS_READ, loyerMensuel: 655, pagesImprimees: [] },
      { loyerGp1: 655, chargesGp1: 62 }
    );
    expect(findings.some((x) => x.texte.includes("loyer du bail"))).toBe(false);
    expect(findings.some((x) => x.texte.includes("charges du bail"))).toBe(false);
  });
});

describe("⚠⚠ the lease contradicts the diagnostics: the diagnostics are authoritative", () => {
  /**
   * ⚠⚠ THE AGENCY'S RULING, 09/09/2026: "keep the diagnostics before the lease".
   *
   * The 6718 lease ticks "chauffage collectif", the energy report describes an
   * individual gas boiler. The question is not cosmetic: an individual boiler makes the indoor gas installation
   * diagnostic MANDATORY, a shared one does not.
   */
  it("⚠⚠ THE REAL CASE: shared heating in the lease, gas boiler in the energy report", () => {
    const findings = leaseFindings(
      { ...LEASE_6718_AS_READ, loyerMensuel: 655, pagesImprimees: [] },
      { equipementsDesDiagnostics: ["chaudiereGaz"] }
    );
    const finding = findings.find((x) => x.texte.includes("CHAUFFAGE COLLECTIF"));
    expect(finding).toBeDefined();
    expect(finding!.gravite).toBe("alerte");
    // ⚠ And the finding says WHICH one is kept, otherwise it is useless.
    expect(finding!.texte).toContain("DIAGNOSTICS qui font foi");
    expect(finding!.texte).toContain("gaz obligatoire");
  });

  it("⚠ without contradiction, nothing shows", () => {
    const findings = leaseFindings(
      {
        ...LEASE_6718_AS_READ,
        loyerMensuel: 655,
        pagesImprimees: [],
        equipementsCollectifs: ["ascenseur"],
      },
      { equipementsDesDiagnostics: ["chaudiereGaz"] }
    );
    expect(findings.some((x) => x.texte.includes("CHAUFFAGE COLLECTIF"))).toBe(false);
  });

  it("⚠ and without a diagnostic saying otherwise, no conflict is made up", () => {
    const findings = leaseFindings({ ...LEASE_6718_AS_READ, loyerMensuel: 655, pagesImprimees: [] }, {});
    expect(findings.some((x) => x.texte.includes("CHAUFFAGE COLLECTIF"))).toBe(false);
  });
});
