/**
 * Format checks: the expected keys are RECOMPUTED IN THE TEST
 * by an independent path (another mod 97 implementation, another
 * Luhn implementation, completion by exhaustive search of the check
 * digit). No « exemple connu » taken from memory: if the two computations do not
 * agree, one of them is wrong and the test says so.
 */
import { describe, expect, it } from "vitest";
import {
  isIbanChecksumValid,
  isAdemeNumberWellFormed,
  isPremisesTaxNumberValid,
  isSirenSiretChecksumValid,
} from "../../src/shared/identifier-format-checks";

/* ============================================================
   Independent mini computations (deliberately written DIFFERENTLY
   from the library: 7-digit chunks for the modulo,
   completion by trying all 10 digits for Luhn).
   ============================================================ */

/** Letters to digits (A=10 ... Z=35), as the standard writes it. */
function toNumeric(text: string) {
  let out = "";
  for (const c of text) {
    out += /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55);
  }
  return out;
}

/** Mod 97 remainder, computed in chunks of 7 digits (different path). */
function independentMod97(numeric: string) {
  let remainder = 0;
  for (let i = 0; i < numeric.length; i += 7) {
    remainder = Number(String(remainder) + numeric.slice(i, i + 7)) % 97;
  }
  return remainder;
}

/**
 * Builds a VALID IBAN from an arbitrary BBAN: the key is computed by
 * appending « pays + 00 », key = 98 minus the mod 97 remainder. This is the
 * official generation procedure, redone here by hand.
 */
function buildIban(country: string, bban: string) {
  const remainder = independentMod97(toNumeric(bban + country + "00"));
  const checkDigits = String(98 - remainder).padStart(2, "0");
  return country + checkDigits + bban;
}

/** Independent Luhn sum: even/odd indices counted from the end. */
function independentLuhnSum(digits: string) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const fromEnd = digits.length - 1 - i;
    let d = Number(digits[i]);
    if (fromEnd % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum;
}

/** Completes a digit base with THE check digit that satisfies Luhn. */
function completeLuhn(base: string) {
  for (let d = 0; d <= 9; d++) {
    if (independentLuhnSum(base + String(d)) % 10 === 0) return base + String(d);
  }
  throw new Error("aucun chiffre de clé ne convient : impossible pour Luhn");
}

/* ============================================================
   IBAN : clé modulo 97
   ============================================================ */

describe("isIbanChecksumValid (mod 97 key)", () => {
  // Arbitrary French BBAN: 23 characters (bank 5, branch 5, account 11,
  // RIB key 2). The IBAN key is recomputed by the test's mini computation.
  const frenchIban = buildIban("FR", "12345678901234567890123");

  it("accepts a French IBAN whose key was just recomputed by hand", () => {
    expect(frenchIban).toHaveLength(27);
    expect(isIbanChecksumValid(frenchIban)).toBe(true);
  });

  it("accepts the copy in groups of 4 (spaces are part of the copy)", () => {
    const groups = frenchIban.replace(/(.{4})/g, "$1 ").trim();
    expect(isIbanChecksumValid(groups)).toBe(true);
    expect(isIbanChecksumValid(frenchIban.toLowerCase())).toBe(true);
  });

  it("rejects ANY single digit change (the misread character scenario)", () => {
    // This is the exact defect the audit targets: a character misread on the
    // photo. Each account position is altered, one by one: none
    // may pass.
    for (let i = 4; i < frenchIban.length; i++) {
      const replaced = String((Number(frenchIban[i]) + 1) % 10);
      const altered = frenchIban.slice(0, i) + replaced + frenchIban.slice(i + 1);
      expect(isIbanChecksumValid(altered)).toBe(false);
    }
  });

  it("rejects a wrong key", () => {
    const currentCheckDigits = frenchIban.slice(2, 4);
    const wrongCheckDigits = currentCheckDigits === "11" ? "12" : "11";
    expect(isIbanChecksumValid("FR" + wrongCheckDigits + frenchIban.slice(4))).toBe(false);
  });

  it("rejects a truncated French IBAN EVEN if its key happens to match", () => {
    // A 22 character BBAN can carry a perfectly valid mod 97 key:
    // only the fixed French length (27) gives it away.
    const truncated = buildIban("FR", "1234567890123456789012");
    expect(truncated).toHaveLength(26);
    expect(independentMod97(toNumeric(truncated.slice(4) + truncated.slice(0, 4)))).toBe(1);
    expect(isIbanChecksumValid(truncated)).toBe(false);
  });

  it("accepts another country's IBAN (key recomputed the same way)", () => {
    const ibanOf = buildIban("DE", "123456781234567890");
    expect(ibanOf).toHaveLength(22);
    expect(isIbanChecksumValid(ibanOf)).toBe(true);
  });

  it("rejects empty, null and labels", () => {
    expect(isIbanChecksumValid(null)).toBe(false);
    expect(isIbanChecksumValid(undefined)).toBe(false);
    expect(isIbanChecksumValid("")).toBe(false);
    expect(isIbanChecksumValid("International Bank Account Number")).toBe(false);
  });
});

/* ============================================================
   SIREN / SIRET: Luhn check digit
   ============================================================ */

describe("isSirenSiretChecksumValid (Luhn key)", () => {
  // 8 arbitrary digits, 9th digit found by the test's exhaustive search:
  // the resulting SIREN satisfies Luhn by construction.
  const siren = completeLuhn("12345678");
  // SIRET = this SIREN + a NIC whose last digit is completed the same way.
  const siret = completeLuhn(siren + "0001");

  it("accepts a 9 digit SIREN whose key was just completed by hand", () => {
    expect(siren).toHaveLength(9);
    expect(isSirenSiretChecksumValid(siren)).toBe(true);
  });

  it("accepts a 14 digit SIRET built on that SIREN", () => {
    expect(siret).toHaveLength(14);
    expect(isSirenSiretChecksumValid(siret)).toBe(true);
  });

  it("tolerates grouping spaces", () => {
    const group = siren.slice(0, 3) + " " + siren.slice(3, 6) + " " + siren.slice(6);
    expect(isSirenSiretChecksumValid(group)).toBe(true);
  });

  it("rejects any single digit change", () => {
    for (let i = 0; i < siren.length; i++) {
      const replaced = String((Number(siren[i]) + 1) % 10);
      expect(isSirenSiretChecksumValid(siren.slice(0, i) + replaced + siren.slice(i + 1))).toBe(false);
    }
  });

  it("rejects lengths other than 9 or 14, valid key or not", () => {
    // 10 digits that satisfy Luhn: the length alone must be enough to reject.
    const tenDigits = completeLuhn("123456789");
    expect(tenDigits).toHaveLength(10);
    expect(independentLuhnSum(tenDigits) % 10).toBe(0);
    expect(isSirenSiretChecksumValid(tenDigits)).toBe(false);
    expect(isSirenSiretChecksumValid(siren.slice(0, 8))).toBe(false);
  });

  it("rejects the share capital taken for a number scenario (2026-07-20)", () => {
    // « 12 345 678,90 € »: once the non-digits are removed, 10
    // digits remain, never 9 or 14.
    expect(isSirenSiretChecksumValid("12 345 678,90 €")).toBe(false);
    expect(isSirenSiretChecksumValid(null)).toBe(false);
    expect(isSirenSiretChecksumValid("")).toBe(false);
  });
});

/* ============================================================
   Premises tax number: exactly 12 digits
   ============================================================ */

describe("isPremisesTaxNumberValid (exactly 12 digits)", () => {
  it("accepts 12 digits, joined or spaced", () => {
    expect(isPremisesTaxNumberValid("123456789012")).toBe(true);
    expect(isPremisesTaxNumberValid("1234 5678 9012")).toBe(true);
  });

  it("rejects a PERSON's tax number (13 digits): the targeted confusion", () => {
    expect(isPremisesTaxNumberValid("1234567890123")).toBe(false);
  });

  it("rejects too short, letters, empty", () => {
    expect(isPremisesTaxNumberValid("12345678901")).toBe(false);
    expect(isPremisesTaxNumberValid("12345678901A")).toBe(false);
    expect(isPremisesTaxNumberValid("")).toBe(false);
    expect(isPremisesTaxNumberValid(null)).toBe(false);
  });
});

/* ============================================================
   ADEME number: 13 alphanumeric characters
   ============================================================ */

describe("isAdemeNumberWellFormed (13 alphanumeric characters)", () => {
  it("accepts a well-formed number (2400N1234567A)", () => {
    // A placeholder with the shape of a real ADEME number.
    expect(isAdemeNumberWellFormed("2400N1234567A")).toBe(true);
  });

  it("⚠ lets the 14/08 invention through: 13 digits are still 13 characters", () => {
    // ACCEPTED limit of the format check: « 2400012345678 », 13 digits like
    // the number invented by the engine, has the right length and alphabet.
    // Only the cross-check (« une seule lecture = à confirmer ») can stop it.
    // This test documents the limit so it is not mistaken for a protection.
    expect(isAdemeNumberWellFormed("2400012345678")).toBe(true);
  });

  it("rejects wrong lengths and punctuation", () => {
    expect(isAdemeNumberWellFormed("2400N1234567")).toBe(false); // 12
    expect(isAdemeNumberWellFormed("2400N1234567A9")).toBe(false); // 14
    expect(isAdemeNumberWellFormed("2400N-234567A")).toBe(false); // tiret
    expect(isAdemeNumberWellFormed("2400N 1234567")).toBe(false); // espace interne
    expect(isAdemeNumberWellFormed("")).toBe(false);
    expect(isAdemeNumberWellFormed(null)).toBe(false);
  });

  it("tolerates EDGE spaces only (copy with a stuck space)", () => {
    expect(isAdemeNumberWellFormed(" 2400N1234567A ")).toBe(true);
  });
});
