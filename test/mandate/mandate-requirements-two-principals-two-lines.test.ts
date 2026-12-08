import { describe, expect, it } from "vitest";
import { valuesReadForMandateRequirement } from "../../src/mandate/mandate-requirements";
import { registerDocumentReading } from "../../src/documents/document-reading-registry";

/**
 * TWO PRINCIPALS MAKE TWO LINES (6312, 05/09/2026).
 *
 * ⚠⚠ The agency's finding: there are 2 different principals here but the two
 * names and the two first names are glued together; split them into 2 lines.
 * Under « Identité du mandant : nom, prénoms, naissance, nationalité » the
 * screen showed:
 *
 *     FAURE PEN Jean-Baptiste Sophea
 *
 * ⚠ THE CAUSE: the recipe lists `acte.detenteurs.nom` then
 * `acte.detenteurs.prenom`, and each path CROSSES the array. All the names
 * were collected first, all the first names next, and the pairing person by
 * person got lost on the way.
 *
 * ⚠⚠ IT IS NOT ONLY A DISPLAY MATTER: it is the value the manager rereads
 * before sending, and « FAURE PEN Jean-Baptiste Sophea » can no longer be
 * split back without mistakes.
 */
function deedWith(titleHolders: Array<Record<string, unknown>>) {
  // ⚠ `registerDocumentReading` is PURE: it returns a registry, it does not modify the given one.
  return registerDocumentReading(
    {},
    {
      documentId: "app_folder.6312.titre_propriete",
      libelleGed: "Titre propriete",
      nomFichier: "titre_propriete_Jean_baptisteFAURE_2a7c3.pdf",
      nature: "acte",
      champs: { typeReel: "acte", acte: { detenteurs: titleHolders } },
      luLe: "2026-09-05T10:00:00.000Z",
    }
  );
}

describe("the principals' identity, read in the deed", () => {
  it("⚠⚠ two title holders give TWO values, not one glued phrase", () => {
    const registry = deedWith([
      { nom: "FAURE", prenom: "Jean-Baptiste" },
      { nom: "PEN", prenom: "Sophea" },
    ]);
    const values = valuesReadForMandateRequirement("identiteMandant", registry).map((v) => v.valeur);

    expect(values).toContain("FAURE Jean-Baptiste");
    expect(values).toContain("PEN Sophea");
    // ⚠ Above all: never again the four words in the same box.
    expect(values).not.toContain("FAURE PEN Jean-Baptiste Sophea");
    for (const value of values) expect(value).not.toMatch(/FAURE.*PEN/);
  });

  it("⚠ a single title holder stays a single, complete value", () => {
    const registry = deedWith([{ nom: "HADDOUCHE", prenom: "Samira" }]);
    const values = valuesReadForMandateRequirement("identiteMandant", registry).map((v) => v.valeur);
    expect(values).toContain("HADDOUCHE Samira");
  });

  /**
   * ⚠⚠ THE SPLIT MUST ONLY TOUCH ARRAYS OF PERSONS. The deed's address is made
   * of four fields of a single OBJECT (`acte.adresse`, `acte.complement`,
   * `acte.cp`, `acte.ville`): it must stay ONE value, otherwise the screen
   * would show again the four competing tiles of 6273.
   */
  it("⚠⚠ the composed address stays a single value", () => {
    const registry = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.titre_propriete",
        libelleGed: "Titre propriete",
        nomFichier: "acte.pdf",
        nature: "acte",
        champs: {
          typeReel: "acte",
          acte: { adresse: "12 Rue des Lilas", cp: "37000", ville: "TOURS" },
        },
        luLe: "2026-09-05T10:00:00.000Z",
      }
    );
    const values = valuesReadForMandateRequirement("adresseBien", registry).map((v) => v.valeur);
    expect(values).toContain("12 Rue des Lilas 37000 TOURS");
  });
});
