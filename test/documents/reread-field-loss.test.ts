import { describe, expect, it } from "vitest";
import { filledFieldPaths, detectPoorerReread } from "../../src/documents/reread-field-loss";

/**
 * THE REAL CASE OF FILE 6273, ON 05/09/2026.
 *
 * ⚠⚠ I REREAD THE DIAGNOSTICS REPORT TO FIX A MISREAD EMISSION VALUE, AND THE
 * REREAD RETURNED `dpe: null`. The file lost at once its energy class, its
 * consumption, its living area and its ADEME number. No DPE was left. Without
 * a backup taken by hand just before, the original reading was lost and would
 * have had to be paid for again. The values below are fictitious.
 *
 * The agency, the same day: "I do not want this error to happen again".
 */
const BEFORE = {
  diagnostics: {
    diagnosticsPresents: [{ type: "dpe" }, { type: "amiante" }],
    dpe: {
      classeEnergie: "E",
      classeGes: "C",
      consommationEnergie: 268,
      emissionsGes: 64,
      surfaceHabitable: 61.73,
      numeroAdeme: "2500E7654321B",
      validite: null,
      anneeConstruction: null,
      equipements: [],
    },
    erp: null,
    alertes: ["Amiante : matériaux à surveiller"],
  },
};

/** What the reread actually returned: the whole block set to null. */
const AFTER = {
  diagnostics: {
    diagnosticsPresents: [{ type: "dpe" }, { type: "amiante" }],
    dpe: null,
    erp: null,
    alertes: ["Repérage amiante : un matériau de la liste B à surveiller (évaluation périodique)"],
  },
};

describe("a reread that loses fields is rejected", () => {
  it("⚠⚠ case 6273: the whole DPE set to null is detected", () => {
    const result = detectPoorerReread(BEFORE, AFTER);
    expect(result.appauvrie).toBe(true);
    // The six DPE values that disappear.
    expect(result.perdus).toContain("diagnostics.dpe.classeEnergie");
    expect(result.perdus).toContain("diagnostics.dpe.consommationEnergie");
    expect(result.perdus).toContain("diagnostics.dpe.surfaceHabitable");
    expect(result.perdus).toContain("diagnostics.dpe.numeroAdeme");
  });

  /**
   * ⚠ A REWORDING IS NOT A LOSS. Both readings carry an asbestos alert, worded
   * differently. Counting that as a loss would reject every reread, good ones
   * included.
   */
  it("⚠ a reworded text does not count as a loss", () => {
    const a = { diagnostics: { alertes: ["anomalie A"] } };
    const b = { diagnostics: { alertes: ["anomalie A, reformulée autrement"] } };
    expect(detectPoorerReread(a, b).appauvrie).toBe(false);
  });

  it("⚠ but an alert that DISAPPEARS is one", () => {
    const a = { diagnostics: { alertes: ["anomalie A", "anomalie B"] } };
    const b = { diagnostics: { alertes: ["anomalie A"] } };
    expect(detectPoorerReread(a, b).appauvrie).toBe(true);
  });

  it("a reread that adds without losing anything passes", () => {
    const result = detectPoorerReread(AFTER, BEFORE);
    expect(result.appauvrie).toBe(false);
    expect(result.apres).toBeGreaterThan(result.avant);
  });

  it("two identical readings lose nothing", () => {
    expect(detectPoorerReread(BEFORE, BEFORE).appauvrie).toBe(false);
  });

  /**
   * ⚠ WHAT COUNTS IS THE NUMBER OF LOST FIELDS, NOT THE DIFFERENCE IN TOTALS. A
   * reading that adds ten fields and loses one is still a loss: the lost field
   * will not come back on its own.
   */
  it("⚠⚠ adding a lot does not make up for losing a little", () => {
    const a = { bien: { surface: 61.73 }, acte: { notaire: "Maître X" } };
    const b = { bien: { surface: 61.73, etage: 3, lot: 35, cave: true, parking: true } };
    const result = detectPoorerReread(a, b);
    expect(result.appauvrie).toBe(true);
    expect(result.perdus).toEqual(["acte.notaire"]);
    expect(result.apres).toBeGreaterThan(result.avant);
  });

  it("an empty, null or blank value never counts as filled", () => {
    expect(filledFieldPaths({ a: "", b: null, c: undefined, d: "   ", e: [] })).toEqual([]);
    expect(filledFieldPaths({ a: 0, b: false })).toEqual(["a", "b"]);
  });
});
