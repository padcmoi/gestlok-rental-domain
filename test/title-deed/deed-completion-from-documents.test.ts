import { describe, expect, it } from "vitest";

import { completeDeedFromDocument, completeDeedFromDocuments } from "../../src/title-deed/deed-completion-from-documents";
import type { TitleDeedExtraction } from "../../src/owner-file/owner-file-types";

/**
 * Real case: file 6381, a sale certificate split into ONE-page files. The
 * values below are fictitious; the shape of the defect is the real one.
 *
 * The page kept as the deed stops on "Lot numéro quarante-deux (42) :
 * Bâtiment B, au deuxième étage :". The next page, present in the same upload and
 * also recognised as a deed, carries the dwelling type, its layout, the shares
 * and a second lot (parking space).
 */

function baseDeed() {
  const deed: TitleDeedExtraction = {
    typeTitre: "vefa",
    adresse: "6 Avenue Lavoisier",
    cp: "00001",
    ville: "EXAMPLEVILLE",
    surface: null,
    surfaceCarrez: null,
    pieces: null,
    anneeConstruction: null,
    copropriete: false,
    lots: [{ num: "42", nature: null, description: "Bâtiment B, au deuxième étage :" }],
    cadastre: { section: "AB", numero: "123" },
    natureDetention: "physique",
    detenteurs: [{ type: "physique", nom: "VIAL", prenom: "Christine" } as never],
    dateAcquisition: "2023-10-05",
    origineProp: "achat",
    notaire: null,
  };
  return deed;
}

function nextPage() {
  const deed: TitleDeedExtraction = {
    ...baseDeed(),
    pieces: 2,
    copropriete: true,
    notaire: "MARTIN & ASSOCIÉS",
    lots: [
      {
        num: "42",
        nature: "Appartement T2",
        description:
          "Logement à droite en sortant de l'ascenseur B, de type T2, portant le n° B207, comprenant séjour, cuisine, chambre, salle de bains et W.C. Balcon. Et les 431/100000èmes.",
      },
      {
        num: "309",
        nature: "Emplacement de stationnement",
        description: "Au deuxième sous-sol, un emplacement de stationnement portant le n°88. Et les 37/100000èmes.",
      },
    ],
  };
  return deed;
}

describe("completing the deed from another document of the upload", () => {
  it("replaces a CUT description with the complete one", () => {
    const result = completeDeedFromDocument(baseDeed(), nextPage(), "page 2.pdf");
    const lot42 = result.extraction.lots.find((lot) => lot.num === "42");
    expect(lot42?.nature).toBe("Appartement T2");
    expect(lot42?.description).toContain("de type T2");
    expect(result.completes.map((field) => field.champ)).toContain("lots.42.nature");
    expect(result.completes.map((field) => field.champ)).toContain("lots.42.description");
  });

  it("adds the lot the retained deed does not mention", () => {
    const result = completeDeedFromDocument(baseDeed(), nextPage(), "page 2.pdf");
    const lot309 = result.extraction.lots.find((lot) => lot.num === "309");
    expect(lot309?.nature).toBe("Emplacement de stationnement");
    expect(result.completes.find((field) => field.champ === "lots.309")?.depuis).toBe("page 2.pdf");
  });

  it("completes the missing room count and notary", () => {
    const result = completeDeedFromDocument(baseDeed(), nextPage(), "page 2.pdf");
    expect(result.extraction.pieces).toBe(2);
    expect(result.extraction.notaire).toBe("MARTIN & ASSOCIÉS");
    expect(result.completes.map((field) => field.libelle)).toContain("le nombre de pièces");
  });

  it("names the source document for EVERY completed field", () => {
    const result = completeDeedFromDocument(baseDeed(), nextPage(), "page 2.pdf");
    expect(result.completes.length).toBeGreaterThan(0);
    expect(result.completes.every((field) => field.depuis === "page 2.pdf")).toBe(true);
  });

  it("NEVER overwrites what the retained deed already says", () => {
    const base = { ...baseDeed(), pieces: 3, notaire: "Maître DUPONT" };
    const other = { ...nextPage(), pieces: 2, notaire: "MARTIN" };
    const result = completeDeedFromDocument(base, other, "page 2.pdf");
    expect(result.extraction.pieces).toBe(3);
    expect(result.extraction.notaire).toBe("Maître DUPONT");
    expect(result.completes.map((field) => field.champ)).not.toContain("pieces");
    expect(result.completes.map((field) => field.champ)).not.toContain("notaire");
  });

  it("touches NEITHER the address NOR the holders, even when empty", () => {
    const base = { ...baseDeed(), adresse: "", detenteurs: [] };
    const other = { ...nextPage(), adresse: "9 rue des Lilas" };
    const result = completeDeedFromDocument(base, other, "page 2.pdf");
    expect(result.extraction.adresse).toBe("");
    expect(result.extraction.detenteurs).toEqual([]);
    expect(result.completes.map((field) => field.champ)).not.toContain("adresse");
  });

  it("matches lots by their NUMBER, not by their position", () => {
    // The same lots, listed the other way round: the matching must hold.
    const other = { ...nextPage(), lots: [...nextPage().lots].reverse() };
    const result = completeDeedFromDocument(baseDeed(), other, "page 2.pdf");
    expect(result.extraction.lots.find((lot) => lot.num === "42")?.nature).toBe("Appartement T2");
    expect(result.extraction.lots.find((lot) => lot.num === "309")?.nature).toBe("Emplacement de stationnement");
  });

  it("flips co-ownership from no to yes, never the reverse", () => {
    const result = completeDeedFromDocument(baseDeed(), nextPage(), "page 2.pdf");
    expect(result.extraction.copropriete).toBe(true);

    const reversed = completeDeedFromDocument(
      { ...baseDeed(), copropriete: true },
      { ...nextPage(), copropriete: false },
      "page 2.pdf"
    );
    expect(reversed.extraction.copropriete).toBe(true);
  });

  it("completes nothing when the other document brings nothing", () => {
    const result = completeDeedFromDocument(nextPage(), baseDeed(), "page 1.pdf");
    expect(result.completes).toEqual([]);
  });

  it("chains several documents without a later one overwriting an earlier one", () => {
    const partial: TitleDeedExtraction = { ...baseDeed(), pieces: 2, lots: [] };
    const late: TitleDeedExtraction = { ...baseDeed(), pieces: 9, lots: [] };
    const result = completeDeedFromDocuments(baseDeed(), [
      { nom: "page 2.pdf", extraction: partial },
      { nom: "page 3.pdf", extraction: late },
    ]);
    expect(result.extraction.pieces).toBe(2);
    expect(result.completes.filter((field) => field.champ === "pieces")).toHaveLength(1);
    expect(result.completes[0]?.depuis).toBe("page 2.pdf");
  });
});
