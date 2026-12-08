import { describe, expect, it } from "vitest";

import {
  countryIsoAlpha2,
  internationalPhoneNumber,
  phoneNumberLooksIncomplete,
} from "../../src/mynotary/mynotary-mandate-records";

/**
 * ⚠⚠ THIS BENCH WAS BORN FROM A WRONG NUMBER MADE UP BY OUR OWN CODE.
 *
 * The agency's finding of 28/08/2026, with a MyNotary screenshot: the record of
 * the owner of 6836 showed « +33 04 12 23 34 4 » and the warning
 * « Veuillez renseigner un numéro de téléphone valide ». Yet GP1 holds
 * « 00 41 22 33 44 », a SWISS number.
 *
 * Once the punctuation is removed, « 0041223344 » is ten digits starting
 * with zero: the French rule caught it before the international prefix
 * rule, and turned it into « +33 » followed by the rest. A foreign number
 * became French, without a single line saying so.
 */

describe("the phone number, in the format MyNotary expects", () => {
  it("⚠⚠ a FOREIGN number does not become French", () => {
    // The exact case of 6836, on the owner's side.
    expect(internationalPhoneNumber("00 41 22 33 44")).toBe("+41223344");
    expect(internationalPhoneNumber("00 41 78 12 34 56 7")).toBe("+41781234567");
    expect(internationalPhoneNumber("0049 30 123456")).toBe("+4930123456");
  });

  it("⚠⚠ « OO » at the start is the 00 prefix, not letters", () => {
    // GP1 holds « OO 41 78 12 34 56 7 » for the co-owner: two capital O
    // instead of the double zero. Two O followed by a country code can only
    // be a prefix: that is not guessing, that is reading.
    expect(internationalPhoneNumber("OO 41 78 12 34 56 7")).toBe("+41781234567");
    expect(internationalPhoneNumber("oo 41 22 33 44")).toBe("+41223344");
  });

  it("⚠ a letter ELSEWHERE than at the start is not corrected: the field stays empty", () => {
    // An O in the middle may be a zero... or not. A number rebuilt the wrong
    // way does not show: it fails on the day of the signature.
    expect(internationalPhoneNumber("06 12 O4 56 78")).toBeNull();
    expect(internationalPhoneNumber("06 12 34 56 7B")).toBeNull();
  });

  it("a French number stays French", () => {
    expect(internationalPhoneNumber("06 12 34 56 78")).toBe("+33612345678");
    expect(internationalPhoneNumber("0612345678")).toBe("+33612345678");
    expect(internationalPhoneNumber("33612345678")).toBe("+33612345678");
    expect(internationalPhoneNumber("+33612345678")).toBe("+33612345678");
  });

  it("a comment in parentheses does not get the number rejected", () => {
    expect(internationalPhoneNumber("06 12 34 56 78 (portable)")).toBe("+33612345678");
  });

  it("returns null on empty input", () => {
    expect(internationalPhoneNumber(null)).toBeNull();
    expect(internationalPhoneNumber("   ")).toBeNull();
    expect(internationalPhoneNumber("sans objet")).toBeNull();
  });
});

describe("the obviously truncated number", () => {
  it("⚠ flags « 00 41 22 33 44 »: six digits for a Swiss number", () => {
    // A Swiss mobile has nine digits after the country code. Three are missing,
    // and nobody will notice before the day of the signature.
    expect(phoneNumberLooksIncomplete("00 41 22 33 44")).toBe(true);
  });

  it("does not flag a complete number", () => {
    expect(phoneNumberLooksIncomplete("OO 41 78 12 34 56 7")).toBe(false);
    expect(phoneNumberLooksIncomplete("06 12 34 56 78")).toBe(false);
  });

  it("flags nothing when there is no number", () => {
    expect(phoneNumberLooksIncomplete(null)).toBe(false);
    expect(phoneNumberLooksIncomplete("06 12 O4 56 78")).toBe(false);
  });
});

describe("the nationality read on the identity document", () => {
  it("⚠⚠ « CHN » from the passport becomes « CN »", () => {
    // The nationality of the owner of 6836 stayed empty in MyNotary although
    // her passport carries it: the table stopped at the Mediterranean basin
    // and the three-letter ICAO code found nothing in it.
    expect(countryIsoAlpha2("CHN")).toBe("CN");
    expect(countryIsoAlpha2("chinoise")).toBe("CN");
    expect(countryIsoAlpha2("Chine")).toBe("CN");
  });

  it("two-letter codes pass through unchanged", () => {
    expect(countryIsoAlpha2("CN")).toBe("CN");
    expect(countryIsoAlpha2("fr")).toBe("FR");
  });

  it("⚠ an unknown country sets NOTHING rather than a wrong code", () => {
    expect(countryIsoAlpha2("sylvanienne")).toBeNull();
    expect(countryIsoAlpha2("")).toBeNull();
    expect(countryIsoAlpha2(null)).toBeNull();
  });
});
