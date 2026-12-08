import { describe, expect, it } from "vitest";
import {
  authoritativeTitleDeed,
  rankTitleDeeds,
  deedOwnerNames,
  deedRejectionReason,
} from "../../src/title-deed/authoritative-deed-selection";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

/**
 * WHICH DEED IS AUTHORITATIVE WHEN THE FILE HOLDS SEVERAL.
 *
 * ⚠⚠ THE REAL 6141 CASE, ON 03/09/2026: an asbestos diagnostics file
 * had been classified as a deed by the reader, IN ADDITION to the real title.
 * The file context was taken from that document because it came first in
 * the document store. On screen: no owner named, no co-ownership, so a
 * generic identity box instead of one per principal, and no charge statement
 * requested although the property IS in co-ownership.
 */

function deedReading(registry: DocumentReadingRegistry, fileName: string, deedFields: Record<string, unknown>) {
  return registerDocumentReading(registry, {
    documentId: fileName,
    libelleGed: "",
    nomFichier: fileName,
    nature: "acte",
    champs: { typeReel: "acte", acte: deedFields },
    luLe: "2026-09-03T10:00:00.000Z",
  });
}

/** What the real 6141 title carries: two holders, the co-ownership, one lot. */
const REAL_TITLE_DEED = {
  typeTitre: "acte_complet",
  adresse: "12 rue des Lilas",
  cp: "00001",
  ville: "Exampleville",
  copropriete: true,
  detenteurs: [{ prenom: "Elise", nom: "GAO" }, { nom: "HU" }],
  lots: [{ num: "17", tantiemes: "352/10000" }],
  anneeConstruction: 1978,
};

/** What the asbestos file returned once classified as a deed: almost nothing. */
const MISFILED_ASBESTOS_FILE = {
  adresse: "12 rue des Lilas",
  copropriete: false,
  detenteurs: [],
};

describe("the authoritative deed", () => {
  it("⚠⚠ the asbestos file classified as a deed no longer beats the real title", () => {
    // ⚠ The asbestos file is registered FIRST, as the document store served it on the 6141.
    let r = deedReading({}, "amiante_EliseGAO_c71d4.pdf", MISFILED_ASBESTOS_FILE);
    r = deedReading(r, "titre_propriete_EliseGAO_b58e2.pdf", REAL_TITLE_DEED);

    const kept = authoritativeTitleDeed(r)!;
    expect(kept.nomFichier).toBe("titre_propriete_EliseGAO_b58e2.pdf");
    expect(kept.detenteurs).toEqual(["Elise GAO", "HU"]);
    expect(kept.acte.copropriete).toBe(true);
  });

  it("⚠ the registry order decides nothing: the real title also wins in second place", () => {
    // The agency's rule 21: no weight, no size, no POSITION.
    let r = deedReading({}, "titre_propriete_EliseGAO_b58e2.pdf", REAL_TITLE_DEED);
    r = deedReading(r, "amiante_EliseGAO_c71d4.pdf", MISFILED_ASBESTOS_FILE);
    expect(authoritativeTitleDeed(r)!.nomFichier).toBe("titre_propriete_EliseGAO_b58e2.pdf");
  });

  it("prefers the one that NAMES owners", () => {
    let r = deedReading({}, "sans-personne.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      ville: "Exampleville",
      copropriete: true,
      detenteurs: [],
    });
    r = deedReading(r, "avec-personne.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    expect(authoritativeTitleDeed(r)!.nomFichier).toBe("avec-personne.pdf");
  });

  it("⚠ a holder with nothing readable is not a name", () => {
    // Counting it would suggest one more owner without saying which.
    expect(deedOwnerNames({ detenteurs: [{ prenom: "", nom: "  " }, {}] })).toEqual([]);
    expect(deedOwnerNames({ detenteurs: [{ raisonSociale: "SCI EXEMPLE" }] })).toEqual(["SCI EXEMPLE"]);
  });

  it("⚠⚠ with equal holders, the full deed beats the certificate", () => {
    let r = deedReading({}, "attestation.pdf", {
      typeTitre: "attestation",
      adresse: "x",
      ville: "Exampleville",
      cp: "00001",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    r = deedReading(r, "acte-complet.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    expect(authoritativeTitleDeed(r)!.nomFichier).toBe("acte-complet.pdf");
  });

  it("⚠ the NUMBER of owners does not break ties: the type decides", () => {
    // A certificate naming two is not better than a full deed naming one: it
    // carries neither regime nor easements.
    let r = deedReading({}, "attestation.pdf", {
      typeTitre: "attestation",
      adresse: "x",
      detenteurs: [
        { prenom: "Corentin", nom: "FAURE" },
        { prenom: "Sophea", nom: "PEN" },
      ],
    });
    r = deedReading(r, "acte-complet.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    expect(authoritativeTitleDeed(r)!.nomFichier).toBe("acte-complet.pdf");
  });

  it("a title type not returned ranks BETWEEN the full deed and the certificate", () => {
    let r = deedReading({}, "attestation.pdf", {
      typeTitre: "attestation",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    r = deedReading(r, "type-inconnu.pdf", {
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    r = deedReading(r, "acte-complet.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    expect(rankTitleDeeds(r).map((c) => c.nomFichier)).toEqual(["acte-complet.pdf", "type-inconnu.pdf", "attestation.pdf"]);
  });

  it("with equal type and holders, the richest reading wins", () => {
    let r = deedReading({}, "pauvre.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    r = deedReading(r, "riche.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      cp: "00001",
      ville: "Exampleville",
      surface: 47,
      anneeConstruction: 1978,
      lots: [{ num: "17" }],
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    expect(authoritativeTitleDeed(r)!.nomFichier).toBe("riche.pdf");
  });

  it("⚠ an empty field does not count as a carried mention", () => {
    let r = deedReading({}, "creux.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      ville: "",
      cp: null,
      surface: null,
      lots: [],
      cadastre: {},
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    r = deedReading(r, "plein.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      ville: "Exampleville",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    expect(authoritativeTitleDeed(r)!.nomFichier).toBe("plein.pdf");
  });

  it("⚠ a document classified as a deed whose reading returned nothing is not a candidate", () => {
    let r = deedReading({}, "vide.pdf", {});
    r = deedReading(r, "lu.pdf", { adresse: "x", detenteurs: [{ prenom: "Corentin", nom: "FAURE" }] });
    expect(rankTitleDeeds(r).map((c) => c.nomFichier)).toEqual(["lu.pdf"]);
  });

  it("no deed read: nothing is kept, and nothing is invented", () => {
    expect(authoritativeTitleDeed({})).toBeNull();
    expect(rankTitleDeeds(deedReading({}, "vide.pdf", {}))).toEqual([]);
  });

  it("⚠ the file name decides nothing (rule 20)", () => {
    // The file is called « titre_propriete », the document names nobody.
    let r = deedReading({}, "titre_propriete.pdf", { adresse: "x", detenteurs: [] });
    r = deedReading(r, "scan_0057.pdf", {
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    expect(authoritativeTitleDeed(r)!.nomFichier).toBe("scan_0057.pdf");
  });

  it("⚠ on a PERFECT tie, the registry order is kept without pretending to choose", () => {
    const sameContent = {
      typeTitre: "acte_complet",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    };
    let r = deedReading({}, "premier.pdf", sameContent);
    r = deedReading(r, "second.pdf", sameContent);
    expect(rankTitleDeeds(r).map((c) => c.nomFichier)).toEqual(["premier.pdf", "second.pdf"]);
  });
});

/**
 * ⚠⚠ REJECTING IS A DECISION, AND A DECISION IS RECORDED (rule 22).
 *
 * A document set aside without a word is exactly what cost a day on the
 * 6141: the screen showed a wrong context without saying where it came from.
 */
describe("why a document was rejected", () => {
  it("says it names no owner", () => {
    let r = deedReading({}, "amiante_EliseGAO_c71d4.pdf", MISFILED_ASBESTOS_FILE);
    r = deedReading(r, "titre_propriete_EliseGAO_b58e2.pdf", REAL_TITLE_DEED);
    const [kept, rejected] = rankTitleDeeds(r);
    expect(deedRejectionReason(kept, rejected)).toContain("ne nomme aucun propriétaire");
  });

  it("says the kept document is the full deed", () => {
    let r = deedReading({}, "attestation.pdf", {
      typeTitre: "attestation",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    r = deedReading(r, "acte-complet.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    const [kept, rejected] = rankTitleDeeds(r);
    expect(deedRejectionReason(kept, rejected)).toContain("acte complet");
    expect(deedRejectionReason(kept, rejected)).toContain("attestation");
  });

  it("says how many fewer mentions it carries", () => {
    let r = deedReading({}, "pauvre.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    r = deedReading(r, "riche.pdf", {
      typeTitre: "acte_complet",
      adresse: "x",
      ville: "Exampleville",
      cp: "00001",
      detenteurs: [{ prenom: "Corentin", nom: "FAURE" }],
    });
    const [kept, rejected] = rankTitleDeeds(r);
    expect(deedRejectionReason(kept, rejected)).toContain("moins de mentions");
  });
});
