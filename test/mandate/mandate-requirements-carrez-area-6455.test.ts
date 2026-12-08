import { describe, expect, it } from "vitest";
import { valuesReadForMandateRequirement } from "../../src/mandate/mandate-requirements";
import { authoritativeTitleDeed } from "../../src/title-deed/authoritative-deed-selection";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

/**
 * ═════════════════════════════════════════════════════════════════════════
 * 6455: TWO MEASUREMENTS OF THE SAME BUILDING, AND THE WRONG ONE WENT OUT.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 05/09/2026, document open: the screen showed the
 * building's Carrez total as the dwelling's area, quoting the Carrez
 * certificate of the whole building. That document is a CARREZ LAW PRIVATE
 * PART AREA CERTIFICATE, whose detail lists every premises of the building,
 * cellars and attics included.
 *
 * The dwelling itself is far smaller, and the DPE confirms its area to the
 * square metre.
 *
 * ⚠ Carrez measures what is SOLD, Boutin what is LET. The gap was large, and
 * the tenant's fees are capped per square metre.
 */

const registry6455 = (carrezSummary: string) => {
  let r = registerDocumentReading(
    {},
    {
      documentId: "app_proofofowner.90001.files",
      libelleGed: "Piece jointe",
      nomFichier: "4f5a6_LoiCarrezImmeuble.pdf",
      nature: "diagnostic",
      champs: {
        typeReel: "diagnostic",
        diagnostics: {
          diagnosticsPresents: [{ type: "surface", dateRealisation: "2024-11-18", resume: carrezSummary }],
        },
      },
      luLe: "2026-09-04T18:00:00.000Z",
    }
  );
  r = registerDocumentReading(r, {
    documentId: "app_folder.6455.diagnostic_surface",
    libelleGed: "Diagnostic surface",
    nomFichier: "diagnostic_surface_GAMMA_IMMOBILIER_8a9b0.PDF",
    nature: "diagnostic",
    champs: {
      typeReel: "diagnostic",
      diagnostics: {
        diagnosticsPresents: [{ type: "surface", dateRealisation: "2022-06-07", surfaceMesuree: 28.64 }],
      },
    },
    luLe: "2026-09-04T18:00:00.000Z",
  });
  return r;
};

const values = (r: DocumentReadingRegistry) => valuesReadForMandateRequirement("surfaceHabitable", r).map((v) => v.valeur);

describe("the Carrez area is never offered as the living area", () => {
  it('⚠⚠ a summary that says "Carrez" is rejected, whatever its figure', () => {
    const v = values(registry6455("Surface Loi Carrez 96.38 m²"));
    expect(v).toContain("28.64");
    expect(v.join(" ")).not.toContain("96.38");
  });

  it('⚠ "partie privative" is also enough to recognise it', () => {
    const v = values(registry6455("Superficie de la partie privative 96.38 m²"));
    expect(v.join(" ")).not.toContain("96.38");
  });

  /**
   * ⚠⚠ AND WHEN THE LABEL LIES, THE NUMBER OF SOURCES DECIDES.
   *
   * On 6455, the reading had summarised the Carrez certificate as a "Surface
   * Boutin": the text filter could see nothing. But the dwelling's area is
   * written twice - by the measurement and by the DPE - and the Carrez total
   * only once.
   */
  it("⚠⚠ a value confirmed by TWO documents ranks ahead of a lone value", () => {
    let r = registry6455("Surface Boutin 96.38 m²");
    r = registerDocumentReading(r, {
      documentId: "app_folder.6455.dpe_file",
      libelleGed: "DPE",
      nomFichier: "dpe_file_GAMMA_IMMOBILIER_1c2d3.pdf",
      nature: "diagnostic",
      champs: {
        typeReel: "diagnostic",
        diagnostics: { diagnosticsPresents: [], dpe: { surfaceHabitable: 28.64 } },
      },
      luLe: "2026-09-04T18:00:00.000Z",
    });
    expect(values(r)[0]).toBe("28.64");
  });

  it("⚠⚠ but the authoritative measurement stays ahead of two sources contradicting it", () => {
    // The counter-test protecting the business rule: the deed and the tax
    // record may repeat the same outdated area, the measurement decides. Without
    // it, sorting by confirmations would have overturned everything.
    let r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.x.diagnostic_surface",
        libelleGed: "Diagnostic surface",
        nomFichier: "mesurage.pdf",
        nature: "diagnostic",
        champs: {
          typeReel: "diagnostic",
          diagnostics: { diagnosticsPresents: [{ type: "surface", surfaceMesuree: 45 }] },
        },
        luLe: "2026-09-05T10:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "app_folder.x.titre",
      libelleGed: "Titre propriete",
      nomFichier: "acte.pdf",
      nature: "acte",
      champs: { typeReel: "acte", acte: { surface: 50, detenteurs: [] } },
      luLe: "2026-09-05T10:00:00.000Z",
    });
    r = registerDocumentReading(r, {
      documentId: "app_folder.x.descriptif",
      libelleGed: "Descriptif bien impots",
      nomFichier: "fiche.pdf",
      nature: "ficheBien",
      champs: { typeReel: "ficheBien", ficheBien: { surface: 50 } },
      luLe: "2026-09-05T10:00:00.000Z",
    });
    expect(values(r)[0]).toBe("45");
  });

  it("⚠ a living area written in the summary does pass", () => {
    // The dedicated field is optional: on 6273 the value was ONLY in the
    // sentence. We do not close that door, we keep it clean.
    const v = values(registry6455("Surface habitable (Boutin) 61.73 m²"));
    expect(v).toContain("61.73");
  });
});

/**
 * ⚠⚠ AND THE PLOT AREA IS NOT THE DWELLING'S AREA.
 *
 * Same file, same day: the deed's second pass returned the plot area as
 * "surface", for a dwelling many times smaller. The field had no description
 * in the schema; the engine put the land area in it.
 */
describe("the deed's second pass no longer fills the area", () => {
  it("⚠⚠ an area from pass 2 no longer fills the selected deed", () => {
    const r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6455.titre_propriete",
        libelleGed: "Titre propriete",
        nomFichier: "titre_propriete_GAMMA_IMMOBILIER_3c4d5.pdf",
        nature: "acte",
        champs: {
          typeReel: "acte",
          acte: { typeTitre: "attestation", surface: null, detenteurs: [{ nom: "X", prenom: "Y" }] },
          acteComplements: { surface: 213, syndic: "CABINET UNTEL" },
        },
        luLe: "2026-09-04T18:00:00.000Z",
      }
    );
    const deed = authoritativeTitleDeed(r)?.acte as Record<string, unknown>;
    expect(deed.surface).toBeNull();
    // ⚠ But what does not have this defect is still filled: we do not throw
    // away what was paid for, we only refuse what we cannot qualify.
    expect(deed.syndic).toBe("CABINET UNTEL");
  });
});
