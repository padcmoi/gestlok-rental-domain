/**
 * Security deposit of the mandate.
 *
 * The first three cases come from the audit of 25/08/2026 (file 6273), where
 * the mandate printed a BLANK security deposit. The following ones pin the
 * wordings the module claims to recognise, and the bounds where it returns
 * null rather than an invented figure.
 */
import { describe, expect, it } from "vitest";
import { mandateSecurityDeposit, securityDepositMonthsFromGp1 } from "../../src/lease/security-deposit";

describe("security deposit: GP1 first, the law as fallback, never a blank", () => {
  it('GP1 "2 mois de loyer hors charges" on 1 160 € = 2 320 €', () => {
    expect(securityDepositMonthsFromGp1("2 mois de loyer hors charges")).toBe(2);
    const d = mandateSecurityDeposit({
      typeBail: "meuble",
      loyerMensuelHorsCharges: 1160,
      choixGp1: "2 mois de loyer hors charges",
    });
    expect(d?.montant).toBe(2320);
    expect(d?.origine).toBe("gp1");
    expect(d?.calcul).toContain("2 320,00 €");
  });

  it("without GP1: 2 months furnished, 1 month unfurnished, zero for mobility", () => {
    expect(mandateSecurityDeposit({ typeBail: "meuble", loyerMensuelHorsCharges: 1160 })?.montant).toBe(2320);
    expect(mandateSecurityDeposit({ typeBail: "nu", loyerMensuelHorsCharges: 1160 })?.montant).toBe(1160);
    expect(mandateSecurityDeposit({ typeBail: "mobilite", loyerMensuelHorsCharges: 1160 })?.montant).toBe(0);
  });

  it("without rent or rule: null, never an invented figure", () => {
    expect(mandateSecurityDeposit({ typeBail: "meuble", loyerMensuelHorsCharges: null })).toBeNull();
    expect(mandateSecurityDeposit({ typeBail: null, loyerMensuelHorsCharges: 1160 })).toBeNull();
  });
});

describe("reading the number of months written in type_of_lease_choice", () => {
  it('reads spelled-out wordings ("un mois", "deux mois")', () => {
    expect(securityDepositMonthsFromGp1("un mois de loyer hors charges")).toBe(1);
    expect(securityDepositMonthsFromGp1("deux mois de loyer hors charges")).toBe(2);
  });

  it("handles accents, capitals and the decimal comma", () => {
    expect(securityDepositMonthsFromGp1("DEUX MOIS DE LOYER")).toBe(2);
    expect(securityDepositMonthsFromGp1("1,5 mois de loyer hors charges")).toBe(1.5);
  });

  it("returns null on an empty cell", () => {
    expect(securityDepositMonthsFromGp1("")).toBeNull();
    expect(securityDepositMonthsFromGp1("   ")).toBeNull();
    expect(securityDepositMonthsFromGp1(null)).toBeNull();
    expect(securityDepositMonthsFromGp1(undefined)).toBeNull();
  });

  it("returns null on an unknown sentence rather than a guessed value", () => {
    expect(securityDepositMonthsFromGp1("calcul automatique")).toBeNull();
    expect(securityDepositMonthsFromGp1("2 mois de caution")).toBeNull();
  });

  it("returns null outside the legal bounds (zero or more than two months)", () => {
    expect(securityDepositMonthsFromGp1("0 mois de loyer hors charges")).toBeNull();
    expect(securityDepositMonthsFromGp1("3 mois de loyer hors charges")).toBeNull();
  });
});

describe("security deposit amount, always with its proof", () => {
  it("the mobility lease is zero, and the line says why", () => {
    const d = mandateSecurityDeposit({ typeBail: "mobilite", loyerMensuelHorsCharges: 1160 });
    expect(d?.montant).toBe(0);
    expect(d?.origine).toBe("regle");
    expect(d?.calcul).toContain("la loi interdit tout dépôt de garantie");
  });

  it("the mobility lease wins even when GP1 states two months", () => {
    const d = mandateSecurityDeposit({
      typeBail: "mobilite",
      loyerMensuelHorsCharges: 1160,
      choixGp1: "2 mois de loyer hors charges",
    });
    expect(d?.montant).toBe(0);
    expect(d?.origine).toBe("regle");
  });

  it("the student lease follows furnished: 2 months", () => {
    const d = mandateSecurityDeposit({ typeBail: "etudiant", loyerMensuelHorsCharges: 1160 });
    expect(d?.montant).toBe(2320);
    expect(d?.origine).toBe("regle");
    expect(d?.calcul).toContain("meublé : 2 mois");
  });

  it("the legal rule carries its proof for an unfurnished let", () => {
    const d = mandateSecurityDeposit({ typeBail: "nu", loyerMensuelHorsCharges: 1160 });
    expect(d?.calcul).toContain("location nue : 1 mois");
    expect(d?.calcul).toContain("1 × 1 160,00 € = 1 160,00 €");
  });

  it("the GP1 line quotes the file's condition as entered", () => {
    const d = mandateSecurityDeposit({
      typeBail: "nu",
      loyerMensuelHorsCharges: 1160,
      choixGp1: "  2 mois de loyer hors charges  ",
    });
    expect(d?.origine).toBe("gp1");
    expect(d?.montant).toBe(2320);
    expect(d?.calcul).toContain("« 2 mois de loyer hors charges »");
  });

  it("GP1 wins over the legal rule when both apply", () => {
    // GP1 says 1 month on a furnished let: it is the file's condition, entered
    // before us, and it is not replaced by the law's 2 months.
    const d = mandateSecurityDeposit({
      typeBail: "meuble",
      loyerMensuelHorsCharges: 1160,
      choixGp1: "1 mois de loyer hors charges",
    });
    expect(d?.montant).toBe(1160);
    expect(d?.origine).toBe("gp1");
  });

  it("rounds to the cent", () => {
    const d = mandateSecurityDeposit({ typeBail: "meuble", loyerMensuelHorsCharges: 833.335 });
    expect(d?.montant).toBe(1666.67);
  });

  it("returns null on a zero, negative or non-numeric rent", () => {
    expect(mandateSecurityDeposit({ typeBail: "meuble", loyerMensuelHorsCharges: 0 })).toBeNull();
    expect(mandateSecurityDeposit({ typeBail: "meuble", loyerMensuelHorsCharges: -100 })).toBeNull();
    expect(mandateSecurityDeposit({ typeBail: "meuble", loyerMensuelHorsCharges: Number.NaN })).toBeNull();
  });

  it("returns null when the lease type is missing, even with a known rent", () => {
    expect(mandateSecurityDeposit({ typeBail: undefined, loyerMensuelHorsCharges: 1160 })).toBeNull();
  });
});
