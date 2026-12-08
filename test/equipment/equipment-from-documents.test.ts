/**
 * THE 6273 EQUIPMENT: SEARCHED EVERYWHERE, TICKED NOWHERE WITHOUT PROOF.
 *
 * ⚠ THE DOCUMENTS OF THIS FILE HAVE THE SHAPE OF THE FILE'S KEPT READINGS,
 * with fictitious values: `dpe.equipements` empty, `acteComplements.equipements`
 * empty, and a "PARTS EGALES VMC" line in the service charge statement.
 *
 * ⚠⚠ THAT LINE TICKS NOTHING (the agency's rule of 17/08/2026): a co-ownership
 * charge item designates SHARED building equipment, maintained by the
 * managing agent. It is the opposite of proof that it is private.
 */

import { describe, expect, it } from "vitest";
import { findEquipmentInDocuments } from "../../src/equipment/equipment-from-documents";
import {
  registerDocumentReading,
  type DocumentKind,
  type DocumentReadingRegistry,
} from "../../src/documents/document-reading-registry";

function doc(documentId: string, gedLabel: string, fileName: string, nature: DocumentKind, fields: Record<string, unknown>) {
  return { documentId, libelleGed: gedLabel, nomFichier: fileName, nature, champs: fields, luLe: "2026-08-16T08:00:00.000Z" };
}

const DEED_6273 = {
  typeReel: "acte",
  acte: {
    lots: [
      {
        num: "14",
        nature: "appartement",
        description:
          "Dans le Bâtiment A - escalier 1, un appartement de trois pièces, portant le numéro 5 au plan, comprenant : une entrée, une cuisine, un séjour, deux chambres, un W.C, une salle d'eau, un placard, une loggia.",
      },
      {
        num: "37",
        nature: "garage",
        description: "Dans le bâtiment A, au deuxième sous-sol, un garage portant le numéro 9 au plan.",
      },
    ],
  },
  // ⚠ EMPTY IN THE REAL READING: that is where the defect starts.
  acteComplements: { equipements: [] },
};

const DIAGNOSTIC_6273 = {
  typeReel: "diagnostic",
  diagnostics: {
    diagnosticsPresents: [
      { type: "surface", resume: "Surface Carrez 41,30 m²" },
      { type: "dpe", resume: "DPE D, GES A, 203 kWh/m²/an" },
      { type: "amiante", resume: "Absence d'amiante dans les matériaux sondés" },
      { type: "elec", resume: "Anomalies électriques présentes" },
    ],
    dpe: { classeEnergie: "D", equipements: [] },
  },
};

const CHARGES_6273 = {
  typeReel: "charges",
  charges: {
    lignes: [
      { label: "CHARGES GENERALES", tantiemes: "120/10000", mensuel: 21.3 },
      { label: "CHARGES HABITATIONS", tantiemes: "95/7500", mensuel: 10.15 },
      { label: "CHARGES ASCENSEURS", tantiemes: "410/25000", mensuel: 13.4 },
      { label: "PARTS EGALES VMC", tantiemes: "1/40", mensuel: 2.95 },
      { label: "CHARGES GARAGES", tantiemes: "18/1800", mensuel: 3.8 },
    ],
    totalRecuperableAnnuel: 619.2,
  },
};

function registry6273() {
  let r = registerDocumentReading({}, doc("d-acte", "Titre propriete", "titre_propriete.pdf", "acte", DEED_6273));
  r = registerDocumentReading(r, doc("d-diag", "Etat electrique", "etat_electrique.pdf", "diagnostic", DIAGNOSTIC_6273));
  r = registerDocumentReading(r, doc("d-charges", "Decompte charges", "decompte_charges.pdf", "charges", CHARGES_6273));
  return r;
}

/** The DPE that DOES name the dwelling's equipment. */
const DPE_NAMING = {
  typeReel: "diagnostic",
  diagnostics: {
    diagnosticsPresents: [{ type: "dpe", resume: "Chaudière individuelle gaz, VMC simple flux" }],
  },
};

describe("⚠⚠ a co-ownership charge item ticks NO equipment", () => {
  it('"PARTS EGALES VMC" in the service charge statement does NOT tick the VMC', () => {
    // ⚠⚠ THE RULE PINNED HERE (the agency, 17/08/2026, file 6273): "in that case
    // it is SHARED equipment, not private, so take it out of the equipment".
    // The managing agent maintains this VMC, not the agency.
    const r = findEquipmentInDocuments(registry6273());
    expect(r.affirmes.some((s) => s.cle === "vmc")).toBe(false);
  });

  it("6273 arrives with NO box pre-ticked", () => {
    const r = findEquipmentInDocuments(registry6273());
    expect(r.affirmes).toHaveLength(0);
  });

  it("but the module is not silent: the VMC is flagged as shared", () => {
    // ⚠ Merely not ticking would suggest nothing was seen.
    const r = findEquipmentInDocuments(registry6273());
    const shared = r.communs.find((s) => s.cle === "vmc");
    expect(shared).toBeDefined();
    expect(shared!.origine).toContain("décompte de charges");
    expect(shared!.origine).toContain("decompte_charges.pdf");
    expect(shared!.reserve).toContain("commun de l’immeuble");
    expect(shared!.reserve).toContain("pas un équipement du logement");
  });

  it("nor do the lease's collective equipment and charge items", () => {
    // Same nature: what the lease calls "collectif" or puts in charges belongs
    // to the building, not to the let dwelling.
    const r = findEquipmentInDocuments(
      registerDocumentReading(
        {},
        doc("d-bail", "Bail", "bail.pdf", "bail", {
          typeReel: "bail",
          bail: {
            equipementsCollectifs: ["VMC collective", "eau chaude collective"],
            postesCharges: ["entretien VMC", "ascenseur"],
          },
        })
      )
    );
    expect(r.affirmes.some((s) => s.cle === "vmc")).toBe(false);
    expect(r.communs.some((s) => s.cle === "vmc")).toBe(true);
  });

  it("equipment proven elsewhere stays ticked, without a shared notice", () => {
    // ⚠ The DPE asserts the DWELLING's VMC; the statement bills the building's.
    // The box is rightly ticked: attaching "ce n'est pas un équipement du
    // logement" to it would cast doubt on a correct pre-tick.
    let r = registerDocumentReading({}, doc("d-dpe", "DPE", "dpe.pdf", "diagnostic", DPE_NAMING));
    r = registerDocumentReading(r, doc("d-charges", "Decompte charges", "decompte_charges.pdf", "charges", CHARGES_6273));
    const res = findEquipmentInDocuments(r);
    expect(res.affirmes.some((s) => s.cle === "vmc")).toBe(true);
    expect(res.communs.some((s) => s.cle === "vmc")).toBe(false);
  });
});

describe("the word is in the file, even when the dedicated field is empty", () => {
  it("finds the VMC in a diagnostic's text, dedicated field empty", () => {
    // ⚠ THE FIRST DEFECT (18/08/2026) stays fixed: `dpe.equipements` is [],
    // and the word is still read in the report summary.
    const r = findEquipmentInDocuments(registerDocumentReading({}, doc("d-dpe", "DPE", "dpe.pdf", "diagnostic", DPE_NAMING)));
    const vmc = r.affirmes.filter((s) => s.cle === "vmc");
    expect(vmc.length).toBeGreaterThan(0);
    expect(vmc[0].origine).toContain("diagnostic");
    expect(vmc[0].origine).toContain("dpe.pdf");
  });

  it("reads the DPE's dedicated field when it is filled", () => {
    const r = findEquipmentInDocuments(
      registerDocumentReading(
        {},
        doc("d-dpe", "DPE", "dpe.pdf", "diagnostic", {
          typeReel: "diagnostic",
          diagnostics: { dpe: { classeEnergie: "D", equipements: ["vmc", "chaudiereGaz"] } },
        })
      )
    );
    expect([...new Set(r.affirmes.map((s) => s.cle))].sort()).toEqual(["chaudiereGaz", "vmc"]);
  });

  it("names the document under EACH ticked box, never a global message", () => {
    const r = findEquipmentInDocuments(registerDocumentReading({}, doc("d-dpe", "DPE", "dpe.pdf", "diagnostic", DPE_NAMING)));
    expect(r.affirmes.length).toBeGreaterThan(0);
    for (const s of r.affirmes) {
      expect(s.origine).toMatch(/·/);
      expect(s.origine.trim().length).toBeGreaterThan(5);
    }
  });
});

describe("what is likely is flagged, not ticked", () => {
  it("a gas diagnostic does not tick a gas boiler", () => {
    // The agency's rule of 18/08/2026: the diagnostic proves a gas INSTALLATION,
    // not a boiler - it may be a cooker or a water heater.
    const r = findEquipmentInDocuments(
      registerDocumentReading(
        {},
        doc("d-gaz", "Diagnostic gaz", "etat_gaz.pdf", "diagnostic", {
          typeReel: "diagnostic",
          diagnostics: { diagnosticsPresents: [{ type: "gaz", resume: "Anomalies A2" }] },
        })
      )
    );
    expect(r.affirmes.some((s) => s.cle === "chaudiereGaz")).toBe(false);
    const lead = r.pistes.find((s) => s.cle === "chaudiereGaz");
    expect(lead).toBeDefined();
    expect(lead!.origine).toContain("etat_gaz.pdf");
    expect(lead!.reserve).toContain("installation gaz");
  });

  it("but a gas boiler NAMED in a report is ticked", () => {
    const r = findEquipmentInDocuments(
      registerDocumentReading(
        {},
        doc("d-dpe", "DPE", "dpe.pdf", "diagnostic", {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [{ type: "dpe", resume: "Chaudière individuelle gaz, VMC simple flux" }],
          },
        })
      )
    );
    const keys = r.affirmes.map((s) => s.cle);
    expect(keys).toContain("chaudiereGaz");
    expect(keys).toContain("vmc");
  });

  it('does not take "chauffage collectif au gaz" for a boiler of the dwelling', () => {
    // ⚠ TWO REASONS, ON PURPOSE: the pattern requires the device ("chaudière")
    // and not only its fuel, AND a statement item ticks nothing since
    // 17/08/2026. The day one of the two safeguards fails, the other still
    // holds.
    const r = findEquipmentInDocuments(
      registerDocumentReading(
        {},
        doc("d-charges", "Charges", "charges.pdf", "charges", {
          typeReel: "charges",
          charges: { lignes: [{ label: "CHAUFFAGE COLLECTIF GAZ", mensuel: 36.5 }] },
        })
      )
    );
    expect(r.affirmes.some((s) => s.cle === "chaudiereGaz")).toBe(false);
  });

  it("a gas boiler named IN THE STATEMENT is flagged, not ticked", () => {
    const r = findEquipmentInDocuments(
      registerDocumentReading(
        {},
        doc("d-charges", "Charges", "charges.pdf", "charges", {
          typeReel: "charges",
          charges: { lignes: [{ label: "ENTRETIEN CHAUDIERE COLLECTIVE GAZ", mensuel: 36.5 }] },
        })
      )
    );
    expect(r.affirmes.some((s) => s.cle === "chaudiereGaz")).toBe(false);
    expect(r.communs.some((s) => s.cle === "chaudiereGaz")).toBe(true);
  });
});

describe("when nothing is found, we say WHERE we looked", () => {
  it("names the documents examined in the nothing-found message", () => {
    const r = findEquipmentInDocuments(
      registerDocumentReading(
        {},
        doc("d-taxe", "Taxe fonciere", "taxe_fonciere.pdf", "taxe", {
          typeReel: "taxe",
          taxe: { proprietes: [{ adresse: "7 RUE DES LILAS" }] },
        })
      )
    );
    expect(r.affirmes).toHaveLength(0);
    const noneNote = r.notes.find((n) => n.includes("Aucune pièce"));
    expect(noneNote).toBeDefined();
    expect(noneNote).toContain("taxe_fonciere.pdf");
    expect(noneNote).toContain("avis de taxe foncière");
  });

  it("keeps the electrical report note, with its file", () => {
    const r = findEquipmentInDocuments(registry6273());
    const note = r.notes.find((n) => n.includes("installation électrique"));
    expect(note).toBeDefined();
    expect(note).toContain("etat_electrique.pdf");
  });

  it("does not claim to have searched when nothing was read", () => {
    const r = findEquipmentInDocuments({});
    expect(r.notes.join(" ")).toContain("Aucune pièce n’a encore été lue");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ 6520: THE DESCRIPTION OF THE INSTALLED SYSTEM DECIDES (12/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * A reread of the DPE shaped like the server's answer, with fictitious
 * values: the overview names an air-to-air heat pump "avec en appoint un
 * poêle à granulés", AND the recommendations propose "pompe à chaleur air/air
 * non réversible pour le chauffage". The safeguard unticked the heat pump of a
 * dwelling that has one: the description, copied from the report, says what
 * is INSTALLED.
 */
describe("⚠⚠ the DPE equipment description wins over the recommendations", () => {
  const DPE_6520 = {
    typeReel: "diagnostic",
    diagnostics: {
      diagnosticsPresents: [{ type: "dpe", resume: "DPE C, GES B" }],
      dpe: {
        classeEnergie: "C",
        chauffageDescription:
          "PAC air/air sans réseau de distribution installée en 2017 avec en appoint un poêle à granulés installé en 2021 (système individuel)",
        eauChaudeDescription: "Ballon électrique à accumulation vertical (catégorie C ou 3 étoiles), contenance ballon 150 L",
        equipements: ["chaudierePAC", "cheminee", "climatisation", "vmc"],
        equipementsCollectifs: [],
        equipementsProposes: [
          "pompe à chaleur air/air non réversible pour le chauffage",
          "pompe à chaleur pour l'eau chaude sanitaire",
          "système Solaire pour l'eau chaude sanitaire",
        ],
      },
    },
  };

  /**
   * ⚠⚠ The agency, 12/09/2026, 6963: "are the air conditioning and the heat pump
   * the same thing? if so, keep only air conditioning". An AIR-TO-AIR heat
   * pump is a reversible split: the same machine as the air conditioning.
   */
  it("⚠⚠ the air-to-air heat pump IS the air conditioning: one box, and the recommendation does not remove it", () => {
    const r = findEquipmentInDocuments(registerDocumentReading({}, doc("d-dpe", "DPE", "dpe_6520.pdf", "diagnostic", DPE_6520)));
    const keys = new Set(r.affirmes.map((s) => s.cle));
    expect([...keys].sort()).toEqual(["cheminee", "climatisation", "vmc"]);
    expect(r.notes.join(" ")).toContain("EST la climatisation");
    // The recommendation did not untick the heat pump: the air-to-air rule merged it into the air conditioning.
    expect(r.notes.join(" ")).not.toContain("« chaudierePAC » parmi les travaux PROPOSÉS");
    // A plain water tank fits no box: nothing more.
    expect(keys.has("ballonThermo")).toBe(false);
  });

  it("⚠ an air-to-WATER heat pump with an air conditioner: two devices, two boxes", () => {
    const airToWater = {
      ...DPE_6520,
      diagnostics: {
        ...DPE_6520.diagnostics,
        dpe: {
          ...DPE_6520.diagnostics.dpe,
          chauffageDescription: "PAC air/eau sur plancher chauffant installée en 2016 (système individuel)",
          equipements: ["chaudierePAC", "climatisation"],
          equipementsProposes: [],
        },
      },
    };
    const r = findEquipmentInDocuments(registerDocumentReading({}, doc("d-dpe", "DPE", "dpe.pdf", "diagnostic", airToWater)));
    expect([...new Set(r.affirmes.map((s) => s.cle))].sort()).toEqual(["chaudierePAC", "climatisation"]);
  });

  it("⚠ an air-to-air heat pump WITHOUT air conditioning stays a heat pump", () => {
    const alone = {
      ...DPE_6520,
      diagnostics: {
        ...DPE_6520.diagnostics,
        dpe: {
          ...DPE_6520.diagnostics.dpe,
          chauffageDescription: "PAC air/air non réversible installée en 2013 (système individuel)",
          equipements: ["chaudierePAC"],
          equipementsProposes: [],
        },
      },
    };
    const r = findEquipmentInDocuments(registerDocumentReading({}, doc("d-dpe", "DPE", "dpe.pdf", "diagnostic", alone)));
    expect(r.affirmes.map((s) => s.cle)).toContain("chaudierePAC");
  });

  it("⚠ without a description, the recommendation still unticks (6718 safeguard)", () => {
    const without = {
      ...DPE_6520,
      diagnostics: {
        ...DPE_6520.diagnostics,
        dpe: { ...DPE_6520.diagnostics.dpe, chauffageDescription: null, eauChaudeDescription: null },
      },
    };
    const r = findEquipmentInDocuments(registerDocumentReading({}, doc("d-dpe", "DPE", "dpe.pdf", "diagnostic", without)));
    expect(r.affirmes.map((s) => s.cle)).not.toContain("chaudierePAC");
    expect(r.notes.join(" ")).toContain("« chaudierePAC » parmi les travaux PROPOSÉS");
  });

  it("⚠ a COLLECTIVE description is flagged, it does not tick", () => {
    const collective = {
      ...DPE_6520,
      diagnostics: {
        ...DPE_6520.diagnostics,
        dpe: {
          ...DPE_6520.diagnostics.dpe,
          equipements: [],
          equipementsProposes: [],
          chauffageDescription: "Chaudière collective gaz naturel (système collectif)",
        },
      },
    };
    const r = findEquipmentInDocuments(registerDocumentReading({}, doc("d-dpe", "DPE", "dpe.pdf", "diagnostic", collective)));
    expect(r.affirmes.map((s) => s.cle)).not.toContain("chaudiereGaz");
    expect(r.communs.map((s) => s.cle)).toContain("chaudiereGaz");
  });
});
