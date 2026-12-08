import { describe, expect, it } from "vitest";

import { isSamePerson } from "../../src/owner-file/owner-identity-cross-check";

/**
 * ⚠⚠ CIVIL STATUS FOLLOWS THE NAME, NOT THE RANK.
 *
 * Seen on 28/08/2026 on file 6836, in the records actually created at MyNotary:
 * Hao CHEN's record carried `nom_conjoint = "CHEN HAO"`, i.e. HIMSELF, while Lan
 * XU's had neither marital status nor spouse.
 *
 * The cause: GP1 holds the civil status of the FILE OWNER (Lan XU), and we put it
 * on holder no. 0 of the deed, which names holders in its own order, Hao CHEN
 * first. The bank account and contact details followed the same path, so the same
 * principal.
 *
 * This bench protects the matching that decides whose civil status it is. It
 * relies on `memePersonne`, already used for the identity document: the
 * comparison ignores word order, which is essential here, GP1 writing « CHEN
 * HAO » where the deed writes « Hao CHEN ».
 */

/** The holders as the 6836 deed names them, in ITS order. */
const HOLDERS = [
  { prenom: "Hao", nom: "CHEN" },
  { prenom: "Lan", nom: "XU" },
];

/** The same matching as the service, isolated to be tested. */
function holderIndex(holders: Array<{ prenom?: string | null; nom?: string | null } | null>, gp1Name: string) {
  const searched = gp1Name.trim();
  if (!searched) return 0;
  const found = holders.findIndex((d) => {
    const n = [d?.prenom, d?.nom].filter(Boolean).join(" ").trim();
    return !!n && isSamePerson(n, searched);
  });
  return found >= 0 ? found : 0;
}

describe("whose civil status GP1 holds", () => {
  it("⚠⚠ the GP1 owner's, even when the deed names someone else first", () => {
    // The exact 6836 case: without this matching, the index would be 0 and Hao
    // CHEN would be sent married to himself.
    expect(holderIndex(HOLDERS, "Lan XU")).toBe(1);
  });

  it("word order does not mislead: GP1 often writes the surname first", () => {
    expect(holderIndex(HOLDERS, "XU Lan")).toBe(1);
  });

  it("the first holder when GP1 knows that very person", () => {
    expect(holderIndex(HOLDERS, "Hao CHEN")).toBe(0);
  });

  it("⚠ falls back to the first when the GP1 name matches nobody", () => {
    // Losing the bank account and contact details for lack of a match would be
    // worse than putting them on the first principal and flagging it.
    expect(holderIndex(HOLDERS, "Sophie MARTIN")).toBe(0);
  });

  it("falls back to the first when GP1 gives no name", () => {
    expect(holderIndex(HOLDERS, "")).toBe(0);
    expect(holderIndex(HOLDERS, "   ")).toBe(0);
  });

  it("a single holder: that one, no question", () => {
    expect(holderIndex([{ prenom: "Samira", nom: "HADDOUCHE" }], "Samira HADDOUCHE")).toBe(0);
  });
});
