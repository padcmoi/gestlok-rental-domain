import { describe, expect, it } from "vitest";

import {
  alertsConcerningDiagnostic,
  installationConclusionReportsAnomaly,
  collectDiagnosticIssues,
} from "../../src/diagnostics/diagnostics-summary";
import type { DetectedDiagnostic } from "../../src/documents/extracted-document-types";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ « ICI TU DEVAIS ÉNUMÉRER LES DÉFAUTS » (the agency, 05/09/2026)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * In front of the « État de l'installation électrique » card of file 6029,
 * which showed « Anomalies détectées » and nothing else: « c'est d'autant plus
 * nécessaire que le document n'ouvre pas sur le diag concerné ».
 *
 * ⚠ THE VALUES OF THIS FILE ARE MADE UP, but they keep the exact shape of
 * the reading of file 6029 (document filed under « amiante », read on
 * 28/08/2026): the defects were there, paid for, and the screen threw
 * them away.
 */

/**
 * The electrical diagnostic of file 6029, in the shape the reading returns.
 *
 * ⚠ TYPED, NOT `as never`. My first draft wrote `as never` to go fast: the
 * eight tests went green and the COMPILER rejected the whole package
 * (« Property 'conclusion' does not exist on type 'never' »). That is rule 6
 * in action: vitest does not check types.
 */
const ELEC_6029: DetectedDiagnostic = {
  type: "elec",
  dateRealisation: "2020-06-15",
  validiteAffichee: null,
  conclusion:
    "L'installation intérieure d'électricité comporte une ou des anomalies pour " +
    "laquelle ou lesquelles il est vivement recommandé d'agir afin d'éliminer les " +
    "dangers qu'elle(s) présente(nt)",
  resume: "Anomalies détectées",
  presence: null,
};

/** The document's alerts, as the reading carries them. */
const ALERTS_6029 = [
  "Disjoncteur de branchement non accessible depuis le logement",
  "Plomb positif (4 unités classe 1)",
  "Liaison équipotentielle supplémentaire absente dans la salle de bain",
];

describe("⚠⚠ does the conclusion report an anomaly", () => {
  /**
   * ⚠ THIS IS THE DEFECT THAT SILENCED EVERYTHING. The rule only looked at
   * `presence === true`; this diagnostic carries `presence: null`, and the
   * CONCLUSION says it all. The condition therefore never fired, and the most
   * serious report of the file showed no item.
   */
  it("⚠⚠ THE 6029 CASE: presence is null, the conclusion speaks", () => {
    expect(installationConclusionReportsAnomaly(ELEC_6029.conclusion)).toBe(true);
    expect(collectDiagnosticIssues(ELEC_6029).length).toBeGreaterThan(0);
  });

  /**
   * ⚠⚠ THE TRAP TO AVOID: « ne comporte aucune anomalie » CONTAINS the word
   * « anomalie ». A plain `includes` would have flagged a defect on perfectly
   * sound reports, the exact opposite of the need. This is the conclusion of
   * the GAS diagnostic of the same document.
   */
  it("⚠⚠ « ne comporte aucune anomalie » triggers NOTHING", () => {
    expect(installationConclusionReportsAnomaly("L'installation ne comporte aucune anomalie")).toBe(false);
    expect(installationConclusionReportsAnomaly("Installation sans anomalie")).toBe(false);
    expect(installationConclusionReportsAnomaly("Aucune anomalie relevée")).toBe(false);
  });

  it("an empty or missing conclusion says nothing", () => {
    expect(installationConclusionReportsAnomaly(null)).toBe(false);
    expect(installationConclusionReportsAnomaly("")).toBe(false);
    expect(installationConclusionReportsAnomaly("   ")).toBe(false);
  });
});

describe("⚠⚠ detailed defects, attached to the right report", () => {
  it("⚠⚠ THE 6029 CASE: the two electrical defects go under electricity", () => {
    const retained = alertsConcerningDiagnostic("elec", ALERTS_6029);
    expect(retained).toHaveLength(2);
    expect(retained.join(" | ")).toMatch(/Disjoncteur de branchement/);
    expect(retained.join(" | ")).toMatch(/Liaison équipotentielle/);
  });

  it("⚠ and lead does NOT go under electricity", () => {
    expect(alertsConcerningDiagnostic("elec", ALERTS_6029).join(" ")).not.toMatch(/Plomb positif/);
    expect(alertsConcerningDiagnostic("plomb", ALERTS_6029)).toEqual(["Plomb positif (4 unités classe 1)"]);
  });

  /**
   * ⚠⚠ `alertes` IS GLOBAL TO THE DOCUMENT, and this document carries SEVERAL
   * reports. Distributing at random would put a plumbing defect under
   * electricity: an alert that names no diagnostic is attached to NONE.
   */
  it("⚠⚠ an alert that names nothing is attached to NO diagnostic", () => {
    const vague = ["Document illisible par endroits", "Rapport incomplet"];
    for (const type of ["elec", "gaz", "plomb", "amiante"]) {
      expect(alertsConcerningDiagnostic(type, vague)).toEqual([]);
    }
  });

  it("⚠ a diagnostic without its own vocabulary gets nothing", () => {
    // DPE and ERP have no keywords: better to show nothing than to give
    // them the defects of the others.
    expect(alertsConcerningDiagnostic("dpe", ALERTS_6029)).toEqual([]);
    expect(alertsConcerningDiagnostic("erp", ALERTS_6029)).toEqual([]);
  });

  it("⚠ a malformed input does not bring the screen down", () => {
    expect(alertsConcerningDiagnostic("elec", null)).toEqual([]);
    expect(alertsConcerningDiagnostic("elec", "pas un tableau")).toEqual([]);
    expect(alertsConcerningDiagnostic("elec", [null, 42, "", "   "])).toEqual([]);
  });
});
