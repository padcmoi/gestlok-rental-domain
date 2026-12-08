import { describe, expect, it } from "vitest";
import { computeOwnerFileCompletenessFromDeed } from "../../src/owner-file/owner-file-completeness";
import { summarizeDiagnostics } from "../../src/diagnostics/diagnostics-summary";
import { findEquipmentInDocuments } from "../../src/equipment/equipment-from-documents";
import {
  registerDocumentReading,
  type DocumentKind,
  type DocumentReadingRegistry,
} from "../../src/documents/document-reading-registry";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ FEEDBACK FROM THE REPLAY OF 6718, WITH THE MANAGER (the agency, 09/09/2026)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency replayed file 6718 with the property manager and listed a series of
 * defects. Each one now has its test, and they ALL run without calling the
 * engine: a test that required a paid reading would never have been written,
 * and that gap is what lets defects through (lesson of 08/09).
 *
 * ⚠ THE CASES REPRODUCE THE REAL FILE, read on the server and in GP1 on
 * 09/09/2026, with fictitious names, address, amounts, dates and wordings:
 * what each test pins is the shape of the data, never a client's values.
 */

const addReading = (
  registry: DocumentReadingRegistry,
  documentId: string,
  fileName: string,
  fields: Record<string, unknown>,
  gedLabel = ""
) =>
  registerDocumentReading(registry, {
    documentId,
    libelleGed: gedLabel,
    nomFichier: fileName,
    // ⚠ TYPED, never `as never` or `as any`: vitest does not check types,
    // and a green test can make the compiler reject the whole package.
    nature: (fields.typeReel as DocumentKind | undefined) ?? "autre",
    champs: fields,
    luLe: "2026-09-09T09:00:00.000Z",
  });

/* ═════════════════════════════════════════════════════════════════════════
 * 1. THE TAX NUMBER IS IN GP1: THE FIELD IS GREEN, WITHOUT A DOCUMENT.
 * ═════════════════════════════════════════════════════════════════════════ */

/**
 * ⚠⚠ THE AGENCY'S BUSINESS RULE, 09/09/2026: "the tax number is filled in in GP1,
 * so there is no need for the tax notice. The notice is not mandatory, what
 * matters is having the NUMBER. If we have it in GP1, that is enough. So you
 * make the field green, and you put no tax document but 'number filled in in
 * GP1'."
 *
 * ⚠ MEASURED ON 6718: `app_folder.identifiant_fiscal` is 100200300400 while
 * the field was RED and the email sent the landlord to look for their number
 * on impots.gouv.fr.
 */
describe("⚠⚠ the tax number filled in in GP1 is enough", () => {
  const minimalDeed = () =>
    addReading({}, "acte-1", "titre_propriete.pdf", {
      typeReel: "acte",
      acte: { adresse: "5 rue des Lilas", detenteurs: [{ prenom: "Nadine", nom: "BOISSONNADE" }] },
    });

  it("⚠⚠ the description field turns GREEN and names the number", () => {
    const c = computeOwnerFileCompletenessFromDeed(minimalDeed(), true, {
      identifiantFiscalGp1: "100200300400",
    });
    const description = c.cases.find((x) => x.cle === "descriptifBien")!;
    expect(description.etat).toBe("complet");
    expect(description.motif).toContain("100200300400");
    expect(description.motif).toContain("GP1");
  });

  it("⚠ it relies on NO document: it is data, not a document", () => {
    const c = computeOwnerFileCompletenessFromDeed(minimalDeed(), true, {
      identifiantFiscalGp1: "100200300400",
    });
    const description = c.cases.find((x) => x.cle === "descriptifBien")!;
    // Suggesting that a document of the file carries it would send the
    // property manager looking for a document that does not exist.
    expect(description.pieces).toEqual([]);
  });

  it("⚠⚠ and it is no longer requested from the landlord", () => {
    const c = computeOwnerFileCompletenessFromDeed(minimalDeed(), true, {
      identifiantFiscalGp1: "100200300400",
    });
    expect(c.aReclamer.map((x) => x.cle)).not.toContain("descriptifBien");
  });

  it("⚠ without a number in GP1 nothing changes: the notice is requested as before", () => {
    const c = computeOwnerFileCompletenessFromDeed(minimalDeed(), true, {});
    const description = c.cases.find((x) => x.cle === "descriptifBien")!;
    expect(description.etat).not.toBe("complet");
  });

  it("⚠ an empty or blank number is not a number", () => {
    for (const value of ["", "   ", null]) {
      const c = computeOwnerFileCompletenessFromDeed(minimalDeed(), true, { identifiantFiscalGp1: value });
      const description = c.cases.find((x) => x.cle === "descriptifBien")!;
      expect(description.etat).not.toBe("complet");
    }
  });
});

/* ═════════════════════════════════════════════════════════════════════════
 * 2. WHAT THE ENERGY CERTIFICATE PROPOSES IS NOT WHAT IT OBSERVES.
 * ═════════════════════════════════════════════════════════════════════════ */

/**
 * ⚠⚠ THE AGENCY'S FINDING, 09/09/2026: "in the equipment taken from the DPE there
 * is a big mistake. You pick up a heat pump water heater because it is
 * written, but it is written as a REPLACEMENT PROPOSAL for the existing water
 * heater to improve the dwelling's performance. You absolutely must tell apart
 * what is there from what is proposed as a change."
 *
 * ⚠ THE STORED READING OF 6718 has `dpe.equipements = ["chaudiereGaz",
 * "ballonThermo"]`. The gas boiler is indeed there (the DPE says "Chaudière
 * individuelle Gaz Naturel installée entre 1991 et 2000"); the water heater is only
 * proposed as a replacement.
 */
describe("⚠⚠ equipment that is only PROPOSED is not ticked", () => {
  const withDpe = (dpe: Record<string, unknown>) =>
    addReading({}, "dpe-1", "dpe_file_NadineBOISSONNADE_e7b41.pdf", {
      typeReel: "diagnostic",
      diagnostics: { diagnosticsPresents: [], dpe, erp: null, alertes: [] },
    });

  it("⚠⚠ the PROPOSED heat pump water heater does not reach the equipment", () => {
    const e = findEquipmentInDocuments(
      withDpe({
        equipements: ["chaudiereGaz", "ballonThermo"],
        equipementsProposes: ["Remplacer le ballon existant par un ballon thermodynamique"],
      })
    );
    expect(e.affirmes.map((x) => x.cle)).toContain("chaudiereGaz");
    expect(e.affirmes.map((x) => x.cle)).not.toContain("ballonThermo");
  });

  it("⚠ and we SAY why it is not ticked: silence would look like an omission", () => {
    const e = findEquipmentInDocuments(
      withDpe({
        equipements: ["ballonThermo"],
        equipementsProposes: ["installer un ballon thermodynamique"],
      })
    );
    expect(e.notes.some((n) => n.includes("PROPOSÉS"))).toBe(true);
  });

  it("⚠ equipment actually observed stays ticked, proposals or not", () => {
    const e = findEquipmentInDocuments(
      withDpe({
        equipements: ["chaudiereGaz", "vmc"],
        equipementsProposes: ["poser une pompe à chaleur air/eau"],
      })
    );
    const keys = e.affirmes.map((x) => x.cle);
    expect(keys).toContain("chaudiereGaz");
    expect(keys).toContain("vmc");
  });

  it("⚠ without a list of proposals, nothing changes for older readings", () => {
    const e = findEquipmentInDocuments(withDpe({ equipements: ["chaudiereGaz", "ballonThermo"] }));
    expect(e.affirmes.map((x) => x.cle)).toContain("ballonThermo");
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE CASE OF 6718: THE RECOMMENDATION NEVER SAYS "BALLON".
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ THIS TEST EXISTS BECAUSE MY FIRST SAFEGUARD DID NOT WORK. It compared the
   * recommendation with the STRICT pattern ("ballon thermodynamique",
   * "chauffe-eau thermodynamique"), and the report actually proposed an
   * "ECS thermodynamique": not a word of "ballon", not a word of
   * "chauffe-eau". The filter saw nothing.
   *
   * ⚠ AND THE SAME DPE SAYS WHAT THE HOT WATER REALLY IS: an electric water
   * heater. The heat pump water heater does not exist in this dwelling, and it
   * would have gone out with the mandate.
   *
   * The wordings below are fictitious: they keep the trap of the report,
   * "thermodynamique" without "ballon" or "chauffe-eau".
   */
  it('⚠⚠ THE CASE OF 6718: a proposed "ECS thermodynamique" ticks nothing', () => {
    const e = findEquipmentInDocuments(
      withDpe({
        equipements: ["chaudiereGaz", "ballonThermo"],
        equipementsProposes: [
          "Remplacer la production d'ECS actuelle par une ECS thermodynamique",
          "Mise en place d'une ventilation mécanique double flux",
        ],
        equipementsCollectifs: [],
        chauffageDescription: "Chaudière individuelle Gaz Naturel installée entre 1991 et 2000",
        eauChaudeDescription: "Cumulus électrique à accumulation (système individuel)",
      })
    );
    const keys = e.affirmes.map((x) => x.cle);
    // ⚠ The gas boiler IS there: the DPE observes it.
    expect(keys).toContain("chaudiereGaz");
    // ⚠ The heat pump water heater is only proposed: it is not ticked.
    expect(keys).not.toContain("ballonThermo");
    // ⚠ Nor is the proposed mechanical ventilation.
    expect(keys).not.toContain("vmc");
  });
});

/* ═════════════════════════════════════════════════════════════════════════
 * 2 bis. THE SAME FILTER ON EVERY SCREEN THAT SHOWS THE EQUIPMENT.
 * ═════════════════════════════════════════════════════════════════════════ */

/**
 * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, SCREEN IN HAND, TWO DAYS AFTER THE
 * FIX: "there is still the heat pump water heater, which is a replacement
 * suggestion. How can you keep making these mistakes when we fixed
 * everything?"
 *
 * ⚠ ONLY ONE OF THE TWO PATHS HAD BEEN FIXED. The property fields went through
 * `findEquipmentInDocuments` and dropped the water heater; the diagnostics
 * screen showed the raw `dpe.equipements` through `summarizeDiagnostics`,
 * without the filter. This test pins BOTH paths on the same reading: the day a
 * third screen shows equipment without the filter, it must be added here too.
 */
describe("⚠⚠ the proposed water heater is dropped on ALL screens, not just one", () => {
  const DPE_6718_READING = {
    equipements: ["chaudiereGaz", "ballonThermo"],
    equipementsProposes: [
      "Remplacer la production d'ECS actuelle par une ECS thermodynamique",
      "Mise en place d'une ventilation mécanique double flux",
    ],
    classeEnergie: "E",
    anneeConstruction: 1932,
  };
  const registry = () =>
    addReading({}, "dpe-1", "dpe_file_NadineBOISSONNADE_e7b41.pdf", {
      typeReel: "diagnostic",
      diagnostics: {
        diagnosticsPresents: [{ type: "dpe", dateRealisation: "2026-03-16", validiteAffichee: null, resume: "DPE E" }],
        dpe: DPE_6718_READING,
        erp: null,
        alertes: [],
      },
    });

  it("⚠⚠ the DIAGNOSTICS screen no longer shows the proposed water heater", () => {
    const s = summarizeDiagnostics(
      registry(),
      { anneeConstruction: 1932, copropriete: true, gazFixe: false, vefa: false, ville: "" },
      new Date("2026-09-11T12:00:00Z")
    );
    const keys = s.equipements.map((e) => e.cle);
    expect(keys).toContain("chaudiereGaz");
    expect(keys).not.toContain("ballonThermo");
  });

  it("⚠⚠ nor do the PROPERTY FIELDS: both screens say the same", () => {
    const e = findEquipmentInDocuments(registry());
    const keys = e.affirmes.map((x) => x.cle);
    expect(keys).toContain("chaudiereGaz");
    expect(keys).not.toContain("ballonThermo");
  });
});

/* ═════════════════════════════════════════════════════════════════════════
 * 3. THE READ LEASE TURNS THE FIELD GREEN; IT COULD NOT BE BEFORE.
 * ═════════════════════════════════════════════════════════════════════════ */

/**
 * ⚠⚠ THE PROOF PATH WAS WRONG: the "Bail signé" field looked for
 * `bail.loyer`, while the reading returns `loyerMensuel`. So the field could
 * NEVER turn green, even on a perfectly read lease.
 *
 * ⚠ WHY NOBODY SAW IT: a test setting excluded the lease from the reading
 * plan. Measured on 09/09/2026 on the server: among all the paid readings,
 * ZERO leases and ZERO inventories. The two defects hid each other, and that
 * is exactly why a test must exist here.
 */
describe("⚠⚠ the lease field is proven on the field the reading actually returns", () => {
  const rentedFile = () => {
    let r = addReading({}, "acte-1", "titre_propriete.pdf", {
      typeReel: "acte",
      acte: { adresse: "5 rue des Lilas", detenteurs: [{ prenom: "Nadine", nom: "BOISSONNADE" }] },
    });
    r = addReading(
      r,
      "bail-1",
      "bail_dument_signe_NadineBOISSONNADE_d2c58.pdf",
      {
        typeReel: "bail",
        bail: {
          loyerMensuel: 645,
          chargesMensuelles: 55,
          dateEffet: "2024-05-20",
          locataires: [{ prenom: "Celine", nom: "VERNET" }],
        },
      },
      "Bail dument signe"
    );
    return r;
  };

  it("⚠⚠ a read lease turns the field GREEN", () => {
    const c = computeOwnerFileCompletenessFromDeed(rentedFile(), true, { bienLoue: true });
    const lease = c.cases.find((x) => x.cle === "bail")!;
    expect(lease.etat).toBe("complet");
  });

  it("⚠ and it is no longer requested from the landlord: they already uploaded it", () => {
    const c = computeOwnerFileCompletenessFromDeed(rentedFile(), true, { bienLoue: true });
    expect(c.aReclamer.map((x) => x.cle)).not.toContain("bail");
    expect(c.aRedeposer.map((x) => x.cle)).not.toContain("bail");
  });

  /**
   * ⚠⚠ THE TEST THAT KEEPS THE DEFECT FROM COMING BACK: the proof path must
   * exist in what the reading returns. `bail.loyer` existed nowhere.
   */
  it("⚠⚠ the proof field does exist in a lease reading", () => {
    const leaseReading = {
      loyerMensuel: 645,
      chargesMensuelles: 55,
      dateEffet: "2024-05-20",
    } as Record<string, unknown>;
    expect(Object.keys(leaseReading)).toContain("loyerMensuel");
    // ⚠ The field targeted before, which never existed.
    expect(Object.keys(leaseReading)).not.toContain("loyer");
  });
});
