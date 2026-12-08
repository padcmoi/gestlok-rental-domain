import { describe, expect, it } from "vitest";
import { isEmptyReadingField, mergeWithoutOverwriting } from "../../src/documents/merge-readings-without-overwrite";

/**
 * ⚠⚠ TWO SEGMENTS OF THE SAME FILE CARRY AN EPC BLOCK: THEY COMPLEMENT EACH OTHER.
 *
 * The agency, 11/09/2026, file 6587: « tu n'as rien coché dans les équipements,
 * est-ce que tu penses que tu n'avais rien à cocher ? » The summary gave the
 * rating and the ADEME number; the report also gave the heat pump, the pellet
 * stove, the air conditioning and the ventilation.
 * The first block won, the second was discarded.
 */
describe("⚠⚠ merging two readings, without overwriting or discarding", () => {
  const SUMMARY = {
    classeEnergie: "C",
    classeGes: "8",
    consommationEnergie: 163,
    surfaceHabitable: 41.2,
    anneeConstruction: null,
    chauffageDescription: null,
    equipements: [],
    equipementsProposes: [],
    numeroAdeme: "2600E1234567X",
    validite: "2029-10-13",
  };
  const REPORT = {
    classeEnergie: "C",
    classeGes: "B",
    consommationEnergie: null,
    surfaceHabitable: null,
    anneeConstruction: 1994,
    chauffageDescription: "PAC air/air sans réseau de distribution avec en appoint un poêle à granulés (système individuel)",
    equipements: ["chaudierePAC", "cheminee", "climatisation", "vmc"],
    equipementsProposes: ["ballonThermo"],
    numeroAdeme: null,
    validite: null,
  };

  it("⚠⚠ the report completes the summary: the equipment arrives, nothing is lost", () => {
    const f = mergeWithoutOverwriting(SUMMARY, REPORT)!;
    expect(f.equipements).toEqual(["chaudierePAC", "cheminee", "climatisation", "vmc"]);
    expect(f.equipementsProposes).toEqual(["ballonThermo"]);
    expect(f.chauffageDescription).toContain("poêle à granulés");
    expect(f.anneeConstruction).toBe(1994);
    // What the summary already held stays: no overwriting.
    expect(f.numeroAdeme).toBe("2600E1234567X");
    expect(f.validite).toBe("2029-10-13");
    expect(f.consommationEnergie).toBe(163);
    expect(f.surfaceHabitable).toBe(41.2);
  });

  it("⚠ the first filled value stays, even when the second differs", () => {
    // classeGes: « 8 » read first, « B » next. We do not decide here: the base
    // keeps its own, as the front of a card keeps its field over the back.
    const f = mergeWithoutOverwriting(SUMMARY, REPORT)!;
    expect(f.classeGes).toBe("8");
    const g = mergeWithoutOverwriting(REPORT, SUMMARY)!;
    expect(g.classeGes).toBe("B");
    expect(g.numeroAdeme).toBe("2600E1234567X");
  });

  it("⚠ lists are joined without duplicates, in arrival order", () => {
    const f = mergeWithoutOverwriting({ equipements: ["vmc", "cheminee"] }, { equipements: ["cheminee", "chaudierePAC"] })!;
    expect(f.equipements).toEqual(["vmc", "cheminee", "chaudierePAC"]);
  });

  it("⚠ nested objects are merged the same way", () => {
    const f = mergeWithoutOverwriting(
      { dpe: { classe: "D", equipements: [] }, erp: null },
      { dpe: { classe: "C", equipements: ["vmc"], validite: "2030-01-01" }, erp: { zone: 2 } }
    )!;
    expect(f.dpe).toEqual({ classe: "D", equipements: ["vmc"], validite: "2030-01-01" });
    expect(f.erp).toEqual({ zone: 2 });
  });

  it("⚠ a single side: it comes back as is, copied", () => {
    expect(mergeWithoutOverwriting(null, REPORT)).toEqual(REPORT);
    expect(mergeWithoutOverwriting(SUMMARY, null)).toEqual(SUMMARY);
    expect(mergeWithoutOverwriting(null, undefined)).toBeNull();
    const copy = mergeWithoutOverwriting(SUMMARY, null)!;
    expect(copy).not.toBe(SUMMARY);
  });

  it("⚠ nothing is modified in place", () => {
    const base = { equipements: ["vmc"], classe: null as string | null };
    const complement = { equipements: ["cheminee"], classe: "D" };
    mergeWithoutOverwriting(base, complement);
    expect(base).toEqual({ equipements: ["vmc"], classe: null });
    expect(complement).toEqual({ equipements: ["cheminee"], classe: "D" });
  });

  it("isEmptyReadingField: null, missing, empty string and empty list; not 0 or false", () => {
    expect(isEmptyReadingField(null)).toBe(true);
    expect(isEmptyReadingField(undefined)).toBe(true);
    expect(isEmptyReadingField("  ")).toBe(true);
    expect(isEmptyReadingField([])).toBe(true);
    expect(isEmptyReadingField(0)).toBe(false);
    expect(isEmptyReadingField(false)).toBe(false);
    expect(isEmptyReadingField("D")).toBe(false);
  });
});
