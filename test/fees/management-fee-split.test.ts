import { describe, expect, it } from "vitest";
import { TERMS } from "../fixtures/agency-terms";
import { splitManagementFees, vacancyCoverSurcharge } from "../../src/fees/management-fee-split";

/**
 * Fictitious GP1 totals, shaped like the ones the files carry: each one is split against the group contracts of the
 * test agency terms.
 */
describe("the split of the GP1 total into management and insurance", () => {
  it("subtracts the 3.2 points of the GLI contract from the GP1 total", () => {
    for (const [total, expected] of [
      [9.2, 6.0],
      [10.9, 7.7],
      [8.9, 5.7],
      [11.4, 8.2],
      [9.6, 6.4],
    ] as const) {
      const r = splitManagementFees(TERMS, { totalTtc: total, vacanceLocative: false });
      expect("gestion" in r && r.gestion).toBeCloseTo(expected, 10);
    }
  });

  it("ALSO subtracts the rental vacancy cover when the option is taken", () => {
    // GP1 13.30 -> mandate 7.80, i.e. 3.2 + 2.3.
    const r = splitManagementFees(TERMS, { totalTtc: 13.3, vacanceLocative: true });
    expect("gestion" in r && r.gestion).toBeCloseTo(7.8, 10);
    expect(vacancyCoverSurcharge(TERMS)).toBe(2.3);
  });

  it("does NOT subtract the vacancy cover when the option is not taken", () => {
    // Subtracting it everywhere would take the vacancy points off every other file.
    const r = splitManagementFees(TERMS, { totalTtc: 13.3, vacanceLocative: false });
    expect("gestion" in r && r.gestion).toBeCloseTo(10.1, 10);
  });

  it("shows its working, term by term", () => {
    const r = splitManagementFees(TERMS, { totalTtc: 9.2, vacanceLocative: false });
    expect("calcul" in r && r.calcul).toBe("9,2 % − 3,2 % de GLI = 6 % TTC de gestion");
    const v = splitManagementFees(TERMS, { totalTtc: 13.3, vacanceLocative: true });
    expect("calcul" in v && v.calcul).toContain("vacance locative");
  });
});

describe("what the split refuses to do", () => {
  it("warns instead of returning a zero or negative management rate", () => {
    // A total mistyped in GP1: the column holds the management rate alone,
    // without the GLI. On a total below the insurance share, subtracting it
    // would turn management negative. We warn.
    const r = splitManagementFees(TERMS, { totalTtc: 1.8, vacanceLocative: false });
    expect("manque" in r).toBe(true);
    expect("manque" in r && r.manque).toContain("ne comprend probablement pas la GLI");
  });

  it("invents nothing when GP1 carries no rate", () => {
    // A 0 % management rate would reach the mandate as a granted free service.
    const r = splitManagementFees(TERMS, { totalTtc: null, vacanceLocative: false });
    expect("manque" in r).toBe(true);
  });

  it("lets the file override the agency setting", () => {
    // `taux_gli` is almost always empty, but when it is there, it wins.
    const r = splitManagementFees(TERMS, {
      totalTtc: 9.2,
      vacanceLocative: false,
      tauxGliDuDossier: 3.1,
    });
    expect("gestion" in r && r.gestion).toBeCloseTo(6.1, 10);
    expect("selonLeDossier" in r && r.selonLeDossier).toBe(true);
  });

  it("flags when the share comes from the group contract and not from the file", () => {
    const r = splitManagementFees(TERMS, { totalTtc: 9.2, vacanceLocative: false });
    expect("selonLeDossier" in r && r.selonLeDossier).toBe(false);
  });
});
