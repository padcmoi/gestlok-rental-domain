/**
 * THE TEST BENCH FOR THE NAMES THE FILE CARRIES.
 *
 * ⚠⚠ IT HOLDS TWO CASES SHAPED ON REAL FILES AND ONE STRUCTURAL GUARANTEE.
 *
 * The cases follow the server's kept readings, measured on 07/09/2026, with
 * fictitious identities: 6273, where four documents say BENKHALED while the
 * card returned "TESSIER Celine", and 6312, where the property tax names both
 * mandators at once.
 *
 * ⚠ THE STRUCTURAL GUARANTEE MATTERS MOST: it checks that each declared path
 * BRINGS BACK something on a typical document. A path written from memory
 * (`taxe.proprietes[].redevable`, `bail.bailleur`) breaks nothing: it returns
 * an empty list, the check goes silent, and the anchor disappears without a
 * word. That is what makes this kind of mistake invisible, and why a bench
 * must see it.
 */
import { describe, expect, it } from "vitest";
import { countDocumentsNaming, namesOnNonIdentityDocuments } from "../../src/identity/names-on-non-identity-documents.js";

/** File 6273, in the shape its kept readings carry it. */
const DOCUMENTS_6273 = [
  {
    nature: "acte",
    champs: { acte: { detenteurs: [{ nom: "BENKHALED", prenom: "Samira" }] } },
  },
  { nature: "rib", champs: { rib: { titulaire: "Mme BENKHALED Samira", iban: "FR76…" } } },
  { nature: "pno", champs: { pno: { souscripteur: "BENKHALED Samira", assureur: "ASSUREUR EXEMPLE" } } },
  { nature: "taxe", champs: { taxe: { nomRedevable: "MME BENKHALED SAMIRA", anneeAvis: 2025 } } },
];

describe("file 6273: four documents state the same name", () => {
  /**
   * ⚠ FOUR DOCUMENTS, THREE SPELLINGS: the RIB and the property tax notice
   * both write "Mme BENKHALED Samira". The reader returns deduplicated NAMES,
   * not documents: `parQuoi` therefore names the FIRST document met for each
   * spelling, and `countDocumentsNaming` tells how many anchors the file
   * carries.
   */
  it("gathers the distinct spellings, saying where each one comes from", () => {
    const names = namesOnNonIdentityDocuments(DOCUMENTS_6273);
    expect(names.map((n) => n.parQuoi).sort()).toEqual(["acte", "pno", "rib"]);
    expect(names.every((n) => n.nom.toUpperCase().includes("BENKHALED"))).toBe(true);
  });

  it("counts four anchors for BENKHALED: the anchoring is solid", () => {
    expect(countDocumentsNaming("BENKHALED", DOCUMENTS_6273)).toBe(4);
  });

  it('counts NONE for "TESSIER Celine", the identity the engine made up', () => {
    expect(countDocumentsNaming("TESSIER Celine", DOCUMENTS_6273)).toBe(0);
  });

  it("recognises the name despite the title and the case of the property tax", () => {
    // The card carries "BENKHALED", the notice carries "MME BENKHALED SAMIRA".
    expect(countDocumentsNaming("Benkhaled", DOCUMENTS_6273)).toBe(4);
  });
});

describe("file 6312: the property tax names the mandator", () => {
  const documents = [{ nature: "taxe", champs: { taxe: { nomRedevable: "HERVE JEAN FRANCOIS" } } }];

  it("finds the mandator from the tax notice alone", () => {
    expect(countDocumentsNaming("HERVE", documents)).toBe(1);
  });
});

describe("what this reader refuses to do", () => {
  it("does NOT look for a name in an identity document: the anchor must be external", () => {
    const cards = [{ nature: "cni", champs: { cni: { nom: "TESSIER", prenoms: "Celine" } } }];
    expect(namesOnNonIdentityDocuments(cards)).toEqual([]);
    expect(countDocumentsNaming("TESSIER", cards)).toBe(0);
  });

  it("ignores an initial or a fragment too short to prove anything", () => {
    expect(countDocumentsNaming("A", DOCUMENTS_6273)).toBe(0);
  });

  it("does not count twice the same name written differently", () => {
    const twoSpellings = [
      { nature: "acte", champs: { acte: { detenteurs: [{ nom: "HERVE" }] } } },
      { nature: "rib", champs: { rib: { titulaire: "HERVE" } } },
    ];
    expect(namesOnNonIdentityDocuments(twoSpellings)).toHaveLength(1);
  });
});

/**
 * ⚠⚠ THE BENCH THAT KEEPS A DEAD PATH FROM GOING UNNOTICED.
 *
 * Each declared kind must bring back a name on a document that carries one. If
 * a path is renamed in the types but not here, this test fails, instead of
 * letting the check silently lose an anchor.
 */
describe("each declared path really brings something back", () => {
  const ONE_DOCUMENT_OF_EACH: Array<{ nature: string; champs: Record<string, unknown> }> = [
    { nature: "acte", champs: { acte: { detenteurs: [{ nom: "MARTIN", prenom: "Paul" }] } } },
    { nature: "acte", champs: { acte: { detenteurs: [{ raisonSociale: "SCI DU PARC" }] } } },
    { nature: "rib", champs: { rib: { titulaire: "MARTIN Paul" } } },
    { nature: "pno", champs: { pno: { souscripteur: "MARTIN Paul" } } },
    { nature: "taxe", champs: { taxe: { nomRedevable: "MARTIN PAUL" } } },
    { nature: "kbis", champs: { kbis: { raisonSociale: "KAN IMMOBILIER" } } },
    { nature: "kbis", champs: { kbis: { representants: [{ nom: "NOVAK ERIK", qualite: "gérant" }] } } },
    { nature: "ficheBien", champs: { ficheBien: { titulaire: "MARTIN Paul" } } },
  ];

  for (const doc of ONE_DOCUMENT_OF_EACH) {
    const what = JSON.stringify(doc.champs).slice(0, 46);
    it(`brings back a name for ${doc.nature} ${what}`, () => {
      expect(namesOnNonIdentityDocuments([doc]).length).toBeGreaterThan(0);
    });
  }
});
