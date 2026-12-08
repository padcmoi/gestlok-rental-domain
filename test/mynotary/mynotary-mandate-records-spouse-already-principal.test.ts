/**
 * TWO OWNERS, SO TWO PRINCIPALS (file 6836).
 *
 * ⚠⚠ Rule set by the agency on 27/08/2026: "in GP we have owner 1 and owner 2
 * [...] here we have 2 owners, so they are 2 principals". On 6273, by
 * contrast, a single married owner: the spouse is mentioned, not a principal.
 *
 * ⚠ AND THE 6836 TRAP: GP1 has Hao CHEN as owner 2 AND writes "conjoint :
 * CHEN HAO" on Lan XU's record. It is the same person.
 */
import { describe, expect, it } from "vitest";

import { spouseIsAlreadyPrincipal } from "../../src/mynotary/mynotary-mandate-records";

describe("is the spouse already a principal?", () => {
  it("⚠⚠ yes on 6836, despite the reversed word order", () => {
    // GP1 writes "CHEN HAO" on the spouse side and "HAO CHEN" on the owner 2 side.
    expect(
      spouseIsAlreadyPrincipal("CHEN HAO", [
        { prenom: "LAN", nom: "XU" },
        { prenom: "HAO", nom: "CHEN" },
      ])
    ).toBe(true);
  });

  it("no on 6273: the spouse is not an owner", () => {
    expect(spouseIsAlreadyPrincipal("Mr Amar HAMIDI", [{ prenom: "Samira Odélia", nom: "HADDOUCHE" }])).toBe(false);
  });

  it("a spouse sharing ONLY the surname is not enough to call them a principal", () => {
    // "CHEN" and "HAO CHEN": only one word in common out of two. Two brothers,
    // two wives of one family: the surname proves nothing.
    expect(spouseIsAlreadyPrincipal("Ming CHEN", [{ prenom: "HAO", nom: "CHEN" }])).toBe(false);
  });

  it("GP1 silent about the spouse: nothing to compare", () => {
    expect(spouseIsAlreadyPrincipal(null, [{ prenom: "HAO", nom: "CHEN" }])).toBe(false);
    expect(spouseIsAlreadyPrincipal("   ", [{ prenom: "HAO", nom: "CHEN" }])).toBe(false);
  });

  it("no principal named: no conclusion", () => {
    expect(spouseIsAlreadyPrincipal("CHEN HAO", [])).toBe(false);
    expect(spouseIsAlreadyPrincipal("CHEN HAO", [{ prenom: null, nom: null }])).toBe(false);
  });
});
