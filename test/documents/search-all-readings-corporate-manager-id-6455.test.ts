import { describe, expect, it } from "vitest";
import { documentsInWrongName } from "../../src/documents/search-all-readings";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

/**
 * THE MANAGER'S CARD IS NOT A STRANGER'S CARD (6455, 05/09/2026).
 *
 * ⚠⚠ The file is in the name of KAN IMMOBILIER, a company. Its ID card is that
 * of its manager, NOVAK ERIK, whom the Kbis names in full and whom the screen
 * shows: "REPRÉSENTANT LÉGAL (le Kbis) : NOVAK Erik (Gérant)".
 *
 * Yet it came out as "PIÈCE D'IDENTITÉ AU NOM D'UNE AUTRE PERSONNE". The agency:
 * "you have the manager, and I reread the card, and the error remains; we
 * worked a lot together and I thought it was finally solved."
 *
 * ⚠ THE CAUSE WAS A SECOND COMPUTATION PATH. That very morning the rule had
 * been fixed where documents are read; the screen, however, built its own
 * list of expected names, made of the GP1 owner and their co-landlords. The
 * Kbis was not in it.
 *
 * ⚠⚠ THE FIX FOLLOWS THE AGENCY'S ORDER: "read the card, and do your matching
 * afterwards." The check now looks for the name read in EVERYTHING the file
 * contains, instead of waiting to be given a list.
 */
function file6455() {
  let r: DocumentReadingRegistry = {};
  // ⚠ `registerDocumentReading` is PURE: it returns a registry, it does not
  // modify its own.
  r = registerDocumentReading(r, {
    documentId: "app_folder.6455.kbis",
    libelleGed: "Kbis",
    nomFichier: "kbis_KAN_IMMOBILIER_a1c2e.pdf",
    nature: "kbis",
    champs: {
      typeReel: "kbis",
      kbis: {
        raisonSociale: "KAN IMMOBILIER",
        siren: "123456789",
        representants: [
          { nom: "NOVAK Erik", qualite: "Gérant - Associé indéfiniment responsable" },
          { nom: "KAN Lina", qualite: "Associé indéfiniment responsable" },
          { nom: "LEMAIRE Gaspard Noël", qualite: "Associé indéfiniment responsable" },
        ],
      },
    },
    luLe: "2026-09-05T10:00:00.000Z",
  });
  r = registerDocumentReading(r, {
    documentId: "app_folder.6455.piece_identite",
    libelleGed: "Piece identite",
    nomFichier: "piece_identite_KAN_IMMOBILIER_f3b4d.pdf",
    nature: "cni",
    champs: {
      typeReel: "cni",
      cni: { nom: "NOVAK", prenoms: "Erik", dateNaissance: "1977-06-15" },
    },
    luLe: "2026-09-05T10:05:00.000Z",
  });
  return r;
}

describe("the manager's card of a principal company", () => {
  it('⚠⚠ NO LONGER shows up as "document in another person\'s name"', () => {
    // What the screen provided: the company, and nothing else.
    const warnings = documentsInWrongName(file6455(), ["KAN IMMOBILIER"]);
    expect(warnings).toEqual([]);
  });

  /**
   * ⚠ AND THE CHECK IS NOT WEAKENED. That is the 6273 case: a passport in the
   * name of "LECLERC Agathe" filed under HADDOUCHE appears in NO document of the
   * file, and it must keep coming out red.
   */
  it("⚠⚠ a card that NO document names still raises an alert", () => {
    let r = file6455();
    r = registerDocumentReading(r, {
      documentId: "app_folder.6455.piece_identite_2",
      libelleGed: "Piece identite",
      nomFichier: "piece_identite_inconnue.pdf",
      nature: "cni",
      champs: {
        typeReel: "cni",
        cni: { nom: "LECLERC", prenoms: "Agathe", dateNaissance: "1984-11-03" },
      },
      luLe: "2026-09-05T10:06:00.000Z",
    });
    const warnings = documentsInWrongName(r, ["KAN IMMOBILIER"]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.nomSurLaPiece).toContain("LECLERC");
  });

  it("⚠ a partner, not only the manager, is a person of the file", () => {
    let r: DocumentReadingRegistry = {};
    r = registerDocumentReading(r, {
      documentId: "app_folder.6455.kbis",
      libelleGed: "Kbis",
      nomFichier: "kbis.pdf",
      nature: "kbis",
      champs: {
        typeReel: "kbis",
        kbis: {
          raisonSociale: "KAN IMMOBILIER",
          representants: [
            { nom: "NOVAK Erik", qualite: "Gérant" },
            { nom: "KAN Lina", qualite: "Associé indéfiniment responsable" },
          ],
        },
      },
      luLe: "2026-09-05T10:00:00.000Z",
    });
    r = registerDocumentReading(r, {
      documentId: "app_folder.6455.piece_identite",
      libelleGed: "Piece identite",
      nomFichier: "cni_lina.pdf",
      nature: "cni",
      champs: { typeReel: "cni", cni: { nom: "KAN", prenoms: "Lina" } },
      luLe: "2026-09-05T10:05:00.000Z",
    });
    expect(documentsInWrongName(r, ["KAN IMMOBILIER"])).toEqual([]);
  });
});
