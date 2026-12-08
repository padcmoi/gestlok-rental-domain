import { describe, expect, it } from "vitest";
import { summarizeDiagnostics } from "../../src/diagnostics/diagnostics-summary";
import { registerDocumentReading } from "../../src/documents/document-reading-registry";
import type { DiagnosticPropertyContext } from "../../src/diagnostics/diagnostic-requirements-and-validity";
import { buildMissingDocumentsRequest } from "../../src/owner-file/missing-documents-request";

/**
 * AN EXPIRED DOCUMENT IS REQUESTED, NOT ONLY FLAGGED.
 *
 * The agency's order, 08/09/2026, as a systematic rule: request missing documents,
 * but also expired ones, hence the new DPE and the new ERP.
 *
 * WHAT HAPPENED: an expired diagnostic became an "attention point" for the
 * manager, nothing more. `manquants` only kept what was ABSENT from the file,
 * so the landlord was never asked for the new document, and the file went on
 * with a lapsed DPE until a human noticed.
 *
 * AN EXPIRED DOCUMENT IS NOT A DOCUMENT. A DPE from before 01/07/2021 is
 * lapsed, a risk report older than six months is invalid at signing: both
 * must be REDONE, exactly as if never provided. The only difference is what
 * the landlord is told, and it matters: asking for "your DPE" right after
 * they sent it would make them send the same one again.
 */

/**
 * A diagnostics file where TWO documents expired and a third did not.
 *
 * Dates sit on the rule's real thresholds: the 2019 DPE uses the old method
 * (lapsed since 01/07/2021), the risk report is over six months old, and the
 * negative 2022 asbestos survey stays valid indefinitely.
 */
const EXPIRED_REPORTS = {
  diagnosticsPresents: [
    {
      type: "dpe",
      dateRealisation: "2019-11-05",
      validiteAffichee: "2029-11-04",
      resume: "Classe D, 232 kWh/m²/an",
    },
    {
      type: "erp",
      dateRealisation: "2024-02-20",
      validiteAffichee: null,
      resume: "État des risques et pollutions",
    },
    {
      type: "amiante",
      dateRealisation: "2022-10-11",
      validiteAffichee: null,
      resume: "Absence d'amiante",
      presence: false,
      materiaux: [],
    },
  ],
  dpe: {
    classeEnergie: "D",
    classeGes: "C",
    consommationEnergie: 232,
    emissionsGes: 41,
    surfaceHabitable: 58,
    anneeConstruction: 1969,
    validite: "2029-11-04",
    numeroAdeme: null,
    equipements: [],
  },
  erp: null,
  alertes: [],
};

function expiredRegistry() {
  return registerDocumentReading(
    {},
    {
      documentId: "app_folder.test.diags",
      libelleGed: "Diagnostics",
      nomFichier: "diagnostics_groupes.pdf",
      nature: "diagnostic",
      champs: { typeReel: "diagnostic", diagnostics: EXPIRED_REPORTS },
      luLe: "2026-09-08T09:00:00.000Z",
    }
  );
}

// 1969 flat in a co-ownership: DPE, ERP and asbestos are required.
const PROPERTY: DiagnosticPropertyContext = {
  anneeConstruction: 1969,
  copropriete: true,
  gazFixe: false,
  vefa: false,
  ville: "EXEMPLEVILLE",
};

const TODAY = new Date("2026-09-08T08:00:00Z");

describe("expired diagnostics are requested like missing ones", () => {
  it("the lapsed DPE and the expired ERP are listed as MISSING", () => {
    const s = summarizeDiagnostics(expiredRegistry(), PROPERTY, TODAY);
    const codes = s.manquants.map((l) => l.code);
    expect(codes).toContain("dpe");
    expect(codes).toContain("erp");
  });

  it("a still valid asbestos survey is not requested", () => {
    const s = summarizeDiagnostics(expiredRegistry(), PROPERTY, TODAY);
    const asbestos = s.lignes.find((l) => l.code === "amiante")!;
    expect(asbestos.present).toBe(true);
    expect(asbestos.validite).toBe("valide");
    expect(s.manquants.some((l) => l.code === "amiante")).toBe(false);
  });

  /**
   * WE SAY THEY SENT IT. That is the difference between missing and expired,
   * and it is everything for the reader: asking for "your DPE" from someone
   * who just sent it makes them resend it, or think we made a mistake.
   */
  it("the reason says it was received and a NEW one must be drawn up", () => {
    const s = summarizeDiagnostics(expiredRegistry(), PROPERTY, TODAY);
    const dpe = s.manquants.find((l) => l.code === "dpe")!;
    expect(dpe.motifExigence).toContain("Vous nous l'avez bien transmis");
    expect(dpe.motifExigence).toContain("il n'est plus valable");
    expect(dpe.motifExigence).toContain("en faire établir un nouveau");
    // And it says WHY it is no longer valid: the date, not an empty phrase.
    expect(dpe.motifExigence).toContain("01/07/2021");
  });

  /**
   * UNKNOWN IS NOT INCLUDED. A validity we cannot decide stays an attention
   * point: requesting a possibly valid diagnostic would make the landlord pay
   * for nothing, the exact opposite mistake.
   */
  it("an UNKNOWN validity is not requested", () => {
    const undated = {
      ...EXPIRED_REPORTS,
      diagnosticsPresents: [
        {
          type: "dpe",
          dateRealisation: null,
          validiteAffichee: null,
          resume: "Classe D",
        },
      ],
    };
    const r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.test.sansdate",
        libelleGed: "Diagnostics",
        nomFichier: "dpe_sans_date.pdf",
        nature: "diagnostic",
        champs: { typeReel: "diagnostic", diagnostics: undated },
        luLe: "2026-09-08T09:00:00.000Z",
      }
    );
    const s = summarizeDiagnostics(r, PROPERTY, TODAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.validite).toBe("inconnue");
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(false);
  });

  /**
   * AND THE RULE GOES ALL THE WAY TO THE EMAIL, otherwise it is useless. The end
   * of the chain is what counts: the landlord must READ the request.
   */
  it("the email to the landlord does request the new DPE", () => {
    const s = summarizeDiagnostics(expiredRegistry(), PROPERTY, TODAY);
    const m = buildMissingDocumentsRequest(
      { cases: [] },
      s.manquants.map((l) => ({ libelle: l.libelle, motif: l.motifExigence })),
      { attendues: 10, traitees: 8 }
    );
    expect(m.rienAReclamer).toBe(false);
    expect(m.texte).toContain("Vous nous l'avez bien transmis");
    expect(m.texte).toContain("en faire établir un nouveau");
  });
});
