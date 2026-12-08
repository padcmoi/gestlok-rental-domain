/**
 * THE PROPERTY KIND TEST SUITE, AND WHAT IT CHANGES TO THE DIAGNOSTICS.
 *
 * ⚠⚠ REAL CASE, FILE 6094, RECORDED IN GP1 ON 08/09/2026:
 *
 *     location_type   « Stationnement »     dpe    « Non Applicable »
 *
 * The screen still asked the landlord for a DPE, a living area measurement,
 * an electrical installation report and a lead survey, for a car space.
 * The agency: « ce dossier est un parking à louer, donc il y a beaucoup moins de
 * documents requis, et tu ne l'as pas vu alors que c'est dans GP. »
 *
 * ⚠ THIS SUITE HOLDS BOTH DIRECTIONS, and the second matters most: what must
 * DISAPPEAR for a parking space, and what must STAY no matter what.
 */
import { describe, expect, it } from "vitest";
import { propertyKindNotice, propertyKindNoun, propertyKindFromGp1 } from "../../src/property/property-kind";

describe("what the property manager is told", () => {
  it("⚠ GP1 WITHOUT A PROPERTY TYPE: the notice stays silent, it does not quote an empty box", () => {
    // `location_type` missing from the GP1 record (the column exists, the
    // value does not): the kind is unknown, but there is NOTHING to quote.
    // Saying « GP1 annonce un bien de type «  » » would suggest a failed
    // reading where the input is missing, and the property manager would look
    // for a label that was never written.
    expect(propertyKindNotice(null)).toBeNull();
    expect(propertyKindNotice(undefined)).toBeNull();
    expect(propertyKindNotice("   ")).toBeNull();
    // The kind itself stays « inconnue »: a dwelling's documents are
    // requested, no question is dropped on a doubt.
    expect(propertyKindFromGp1(null)).toBe("inconnue");
  });

  it("⚠⚠ A GP1 LABEL OPENING WITH A SEPARATOR GIVES NO WORD, and the email does not invent one", () => {
    // GP1 lets through whatever is typed: « , Maison » (a comma from an old
    // concatenated field left at the start). It is a dwelling, yet the
    // sentence « la mise en location de votre ... » has no first word to
    // take: null is returned rather than a truncated sentence.
    expect(propertyKindFromGp1(", Maison")).toBe("logement");
    expect(propertyKindNoun(", Maison")).toBeNull();
    expect(propertyKindNoun(" , Appartement T3")).toBeNull();
    // The same label without its leading comma is spoken normally.
    expect(propertyKindNoun("Maison")).toBe("maison");
  });
});
