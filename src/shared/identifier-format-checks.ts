/**
 * FORMAT checks for data that carries its own proof.
 *
 * Audit finding of 16/08/2026: the IBAN, SIREN/SIRET, premises tax number and
 * ADEME number each embed a check key or an official pattern, and nothing
 * recomputed them in the owner journey. One misread character on a bank
 * details photo passed every screen (the IBAN is masked on display) and became
 * the mandate's rent payout account. The mod 97 key would have rejected it.
 *
 * These functions are PURE and deterministic: they return true/false, never a
 * corrected value. The decision (set to null, mark doubtful, report) belongs
 * to the caller: the reading engine applies them AT READING TIME, once, for
 * every journey.
 */

/**
 * IBAN check key (ISO 13616, ISO 7064 MOD 97-10 key).
 *
 * Spaces are removed first: the bank details instruction asks for an "exact
 * copy, groups of 4", so spaces belong to the faithful copy, not the value.
 *
 * Official computation: the first 4 characters (country + key) move to the
 * end, each letter becomes 10 to 35 (A=10 ... Z=35), and the remainder of the
 * resulting number divided by 97 must be exactly 1.
 *
 * ⚠ A TRUNCATED IBAN has about 1 chance in 97 of passing the key anyway: so
 * the length is bounded too (15 to 34 characters per the official registry),
 * and for France it is FIXED: "FR followed by 25 characters", 27 in total.
 */
export function isIbanChecksumValid(value: string | null | undefined) {
  const iban = (value ?? "").replace(/\s/g, "").toUpperCase();
  // Shape: 2 country letters, 2 key digits, then the national account.
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(iban)) return false;
  if (iban.length < 15 || iban.length > 34) return false;
  if (iban.startsWith("FR") && iban.length !== 27) return false;

  const rearranged = iban.slice(4) + iban.slice(0, 4);
  // Remainder computed digit by digit: the whole number exceeds what a
  // Number holds without loss.
  let remainder = 0;
  for (const char of rearranged) {
    const code = char >= "0" && char <= "9" ? char : String(char.charCodeAt(0) - 55); // A=10 ... Z=35
    for (const digit of code) {
      remainder = (remainder * 10 + (digit.charCodeAt(0) - 48)) % 97;
    }
  }
  return remainder === 1;
}

/** Luhn sum: walk right to left, every second digit doubled. */
function luhnSum(digits: string) {
  let sum = 0;
  const n = digits.length;
  for (let i = 0; i < n; i++) {
    let d = Number(digits[n - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum;
}

/**
 * SIREN (9 digits) or SIRET (14 digits) check key: the Luhn algorithm. Any
 * other length is rejected outright.
 *
 * Lesson of 2026-07-20: a company's SHARE CAPITAL, written in euros and cents,
 * taken for a registration number. Every non-digit is removed before the
 * computation, then the key decides.
 */
export function isSirenSiretChecksumValid(value: string | null | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length !== 9 && digits.length !== 14) return false;
  return luhnSum(digits) % 10 === 0;
}

/**
 * PREMISES tax number: exactly 12 digits, as required by the schema of the
 * DGFiP "INFORMATIONS SUR UN BIEN" sheet ("12 digits, copied in full, no
 * spaces").
 *
 * ⚠ The classic confusion is the PERSON's tax number: 13 digits. That is
 * precisely what this check stops. Grouping spaces are tolerated (removed
 * before counting): twelve spaced digits remain twelve readable digits.
 */
export function isPremisesTaxNumberValid(value: string | null | undefined) {
  return /^\d{12}$/.test((value ?? "").replace(/\s/g, ""));
}

/**
 * ADEME number of a DPE: 13 alphanumeric characters.
 *
 * ⚠ NO MORE PRECISE PATTERN IS KNOWN: the extraction schema declares a plain
 * string, and the only documented real example has the shape "2400N1234567A". Without a
 * certain pattern, only the length (13) and the alphabet (letters and digits)
 * are checked, on purpose: an invented pattern would reject real numbers.
 *
 * ⚠ THIS CHECK DOES NOT STOP EVERY INVENTION: the number invented by the
 * engine on 14/08 was 13 digits long, and 13 digits pass. The real
 * barrier remains the cross-reading ("a single reading = to confirm"): this
 * only catches impossible shapes (wrong length, punctuation, sentence
 * fragment).
 */
export function isAdemeNumberWellFormed(value: string | null | undefined) {
  return /^[A-Za-z0-9]{13}$/.test((value ?? "").trim());
}
