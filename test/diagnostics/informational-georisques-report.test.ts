import { describe, expect, it } from "vitest";
import {
  informationalGeorisquesManagerNote,
  INFORMATIONAL_GEORISQUES_LANDLORD_NOTICE,
  findInformationalGeorisquesReport,
} from "../../src/diagnostics/informational-georisques-report";
import { registerDocumentReading } from "../../src/documents/document-reading-registry";

/**
 * THE 6312 GÉORISQUES REPORT (06/09/2026).
 *
 * ⚠⚠ The agency: "are you sure the Géorisques statement matches what we expect?
 * I don't think so." The document was opened, and it says so itself on its
 * first page: « Ce rapport de risques est délivré à titre informatif. Il a
 * pour but de vous montrer une vision simplifiée des risques naturels et
 * technologiques situés près de chez vous. »
 *
 * Across its pages: no "État des risques et pollutions" title, no articles
 * L.125-5 to L.125-7, no "seller / landlord" mention, no date, no signature.
 * It is the georisques.gouv.fr lookup report, which is not attached to the
 * lease. The regulatory form is produced on errial.georisques.gouv.fr.
 *
 * ⚠ AND THE CHECK IS FREE: the reading had already described the document
 * exactly this way. We read what is written in a paid reading.
 */

/** The description as the reading returns it, word for word (the address is made up). */
const REAL_DESCRIPTION =
  "Rapport Géorisques (georisques.gouv.fr) délivré à titre informatif, " +
  "présentant une vision simplifiée des risques naturels et technologiques " +
  "situés à l'adresse 1 rue de l'Exemple, 00000 Exempleville.";

function fileWith(description: string | null) {
  // ⚠ `registerDocumentReading` is PURE: it returns a registry, it does not modify its own.
  return registerDocumentReading(
    {},
    {
      documentId: "app_folder.6312.etat_risques_pollutions",
      libelleGed: "Etat risques pollutions",
      nomFichier: "etat_risques_pollutions_Jean_baptisteFAURE_7c3e1.pdf",
      nature: "autre",
      champs: description ? { typeReel: "autre", descriptionSiAutre: description } : { typeReel: "autre" },
      luLe: "2026-09-04T09:30:00.000Z",
    }
  );
}

describe("the Géorisques report is not the risk statement", () => {
  it("⚠⚠ the 6312 case is recognised, from what the reading returned", () => {
    const report = findInformationalGeorisquesReport(fileWith(REAL_DESCRIPTION));
    expect(report).not.toBeNull();
    expect(report?.nomFichier).toContain("etat_risques_pollutions");
    expect(report?.documentId).toBe("app_folder.6312.etat_risques_pollutions");
  });

  it("⚠ the note to the manager NAMES the uploaded document", () => {
    const report = findInformationalGeorisquesReport(fileWith(REAL_DESCRIPTION))!;
    const note = informationalGeorisquesManagerNote(report);
    // "Missing from the file" would be wrong: the document is there.
    expect(note).toContain("a bien été déposé");
    expect(note).toContain("etat_risques_pollutions_Jean_baptisteFAURE_7c3e1.pdf");
    expect(note).toContain("errial.georisques.gouv.fr");
  });

  it("⚠ the sentence to the landlord says WHICH one they sent and where to get the right one", () => {
    expect(INFORMATIONAL_GEORISQUES_LANDLORD_NOTICE).toContain("rapport Géorisques");
    expect(INFORMATIONAL_GEORISQUES_LANDLORD_NOTICE).toContain("errial.georisques.gouv.fr");
    // ⚠ Written FOR THEM: no blame, just what to do.
    expect(INFORMATIONAL_GEORISQUES_LANDLORD_NOTICE).not.toContain("vous auriez dû");
  });

  /**
   * ⚠⚠ NO ALARM ON A REAL RISK STATEMENT. The regulatory form is not filed as
   * "autre" and never calls itself informational: nothing must come out.
   */
  it("⚠⚠ a regulatory risk statement triggers NOTHING", () => {
    const registry = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6273.etat_risques_pollutions",
        libelleGed: "Etat risques pollutions",
        nomFichier: "erp.pdf",
        nature: "diagnostic",
        champs: {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [{ type: "erp", resume: "Sismicité 3/5" }],
            erp: { risques: "Sismicité 3/5" },
          },
        },
        luLe: "2026-09-05T10:00:00.000Z",
      }
    );
    expect(findInformationalGeorisquesReport(registry)).toBeNull();
  });

  it("⚠ an « autre » document that does not mention Géorisques triggers nothing", () => {
    const registry = fileWith("Facture d'entretien de climatisation, entreprise DUPONT.");
    expect(findInformationalGeorisquesReport(registry)).toBeNull();
  });

  it("⚠ a Géorisques document that does NOT call itself informational triggers nothing", () => {
    // ⚠ The content decides: errial does produce a regulatory risk statement,
    // and it also carries the word "georisques" in its address.
    const registry = fileWith("État des risques et pollutions établi sur errial.georisques.gouv.fr.");
    expect(findInformationalGeorisquesReport(registry)).toBeNull();
  });

  it("a document without description triggers nothing", () => {
    expect(findInformationalGeorisquesReport(fileWith(null))).toBeNull();
    expect(findInformationalGeorisquesReport({})).toBeNull();
  });
});
