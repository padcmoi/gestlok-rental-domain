/**
 * THE CO-OWNERSHIP SHARES CHECK, TRIED ON FILE 6273.
 *
 * ⚠ THE FIGURES IN THIS FILE ARE FICTITIOUS. They keep the structure of the
 * file's stored readings (a managing agent's statement with five keys on five
 * bases, a title deed with two lots on one base): it is the only way to write
 * a test that proves something.
 *
 * THE FIXED DEFECT (the agency, 17/08/2026): the check added fractions of
 * different bases and announced a total of every key « au décompte » against
 * the deed's share alone, on a fully compliant file.
 */

import { describe, expect, it } from "vitest";
import { checkCoOwnershipShares, parseShareFractions, sumSharesByBase } from "../../src/title-deed/co-ownership-shares-check";

/** The six statement lines of the 6273, as the engine returned them. */
const LINES_6273 = [
  { label: "CHARGES GENERALES", tantiemes: "145/10251", quantite: null },
  { label: "CHARGES HABITATIONS", tantiemes: "126/7963", quantite: null },
  { label: "CHARGES ASCENSEURS", tantiemes: "512/28400", quantite: null },
  { label: "PARTS EGALES VMC", tantiemes: "1/40", quantite: null },
  { label: "CHARGES GARAGES", tantiemes: "19/2310", quantite: null },
  { label: "CHARGES ASCENSEURS", tantiemes: "19/28400", quantite: null },
];

/** The two lots of the deed: flat 23 and garage 58. */
const LOTS_6273 = [
  "Dans le Bâtiment A - escalier 1, un appartement de trois pièces avec cuisine, portant le numéro 14 au plan. Et les cent vingt-six /dix mille deux cent quarantièmes (126 /10240 èmes) des parties communes générales.",
  "Dans le bâtiment A, escalier 1, au premier sous-sol un garage portant le numéro 6 au plan. Et les dix-neuf /dix mille deux cent quarantièmes (19 /10240 èmes) des parties communes générales.",
];

describe("allocation keys do not add up across each other", () => {
  it("declares the 6273 MATCHING: 145 on the statement against 126 + 19 on the deed", () => {
    const v = checkCoOwnershipShares(LINES_6273, LOTS_6273);
    expect(v.statut).toBe("ok");
    expect(v.message).toContain("145/10251");
    expect(v.message).toContain("126 + 19 = 145");
    expect(v.message).toContain("CHARGES GENERALES");
  });

  it("no longer builds the 821 total that mixed five keys", () => {
    const v = checkCoOwnershipShares(LINES_6273, LOTS_6273);
    expect(v.message).not.toContain("821");
    for (const line of v.detailDecompte) expect(line).not.toContain("821");
  });

  it("skips « CHARGES HABITATIONS », whose 126 matches by accident", () => {
    // ⚠ THE FILE'S TRAP: 126/7963 carries the flat's numerator. A key kept on
    // the numerator alone would match on the wrong line, and the check would
    // no longer prove anything.
    const v = checkCoOwnershipShares(LINES_6273, LOTS_6273);
    expect(v.message).not.toContain("7963");
    expect(v.message).not.toContain("CHARGES HABITATIONS");
  });

  it("groups the detail by key, with each key's label", () => {
    const v = checkCoOwnershipShares(LINES_6273, LOTS_6273);
    expect(v.detailDecompte).toContain("CHARGES GENERALES : 145/10251");
    expect(v.detailDecompte).toContain("CHARGES HABITATIONS : 126/7963");
    // Two lots pay the lift on THE SAME base: that sum is the only one that
    // makes sense (512 + 19).
    expect(v.detailDecompte).toContain("CHARGES ASCENSEURS : 531/28400");
    expect(v.detailDecompte).toContain("CHARGES GARAGES : 19/2310");
  });
});

describe("⚠⚠ a shared denominator does not make a shared key (6836)", () => {
  // The agency's finding of 27/08/2026: « à l'acte il n'y a que les charges
  // générales, ici tu mets des charges ascenseur, ça crée l'écart ».
  // The three keys of this statement share the base 10000, and grouping by
  // base alone had merged them: 64 + 241 + 17 = 322 against 85 on the deed.
  // Two lifts are split on the same base as the common parts, but NOT over
  // the same lots.
  const LINES_6836 = [
    { label: "001 - CHARGES GENERALES", tantiemes: "64/10000" },
    { label: "001 - CHARGES GENERALES", tantiemes: "9/10000" },
    { label: "001 - CHARGES GENERALES", tantiemes: "12/10000" },
    { label: "410 - CHARGES ASCENSEUR B", tantiemes: "241/10000" },
    { label: "420 - CHARGES ASCENSEUR C", tantiemes: "17/10000" },
  ];
  // The three lots of the deed, in their literal form, like the 6273.
  const LOTS_6836 = [
    "Un appartement portant le numéro 12. Et les soixante-quatre /dix millièmes (64 /10000 èmes) des parties communes générales.",
    "Une cave portant le numéro 34. Et les neuf /dix millièmes (9 /10000 èmes) des parties communes générales.",
    "Un parking portant le numéro 56. Et les douze /dix millièmes (12 /10000 èmes) des parties communes générales.",
  ];

  it("no longer mixes the lifts into the general charges", () => {
    const v = checkCoOwnershipShares(LINES_6836, LOTS_6836);
    expect(v.message).not.toContain("322");
    expect(v.message).not.toContain("ASCENSEUR");
  });

  it("keeps the single general charges key, and concludes MATCHING", () => {
    const v = checkCoOwnershipShares(LINES_6836, LOTS_6836);
    // The three lines of the SAME key add up: 64 + 9 + 12 = 85.
    expect(v.message).toContain("85/10000");
    expect(v.statut).toBe("ok");
  });

  it("puts each lift in ITS own key", () => {
    const v = checkCoOwnershipShares(LINES_6836, LOTS_6836);
    expect(v.detailDecompte).toContain("001 - CHARGES GENERALES : 85/10000");
    expect(v.detailDecompte).toContain("410 - CHARGES ASCENSEUR B : 241/10000");
    expect(v.detailDecompte).toContain("420 - CHARGES ASCENSEUR C : 17/10000");
  });
});

describe("a differing base is a SEPARATE reservation, not a mismatch", () => {
  it("reports /10251 against /10240 without breaking the matching verdict", () => {
    const v = checkCoOwnershipShares(LINES_6273, LOTS_6273);
    expect(v.statut).toBe("ok");
    expect(v.reserveBase).toBeDefined();
    expect(v.reserveBase).toContain("10251");
    expect(v.reserveBase).toContain("10240");
  });

  it("says nothing about the base when both documents count the same", () => {
    const v = checkCoOwnershipShares([{ label: "CHARGES GENERALES", tantiemes: "145/10240" }], LOTS_6273);
    expect(v.statut).toBe("ok");
    expect(v.reserveBase).toBeUndefined();
  });
});

describe("a real share mismatch stays a mismatch", () => {
  it("says so when the statement carries another general share", () => {
    const v = checkCoOwnershipShares([{ label: "CHARGES GENERALES", tantiemes: "200/10240" }], LOTS_6273);
    expect(v.statut).toBe("ecart");
    expect(v.message).toContain("200/10240");
    expect(v.message).toContain("145");
  });
});

describe("what cannot be cross-checked is SAID, never a default green", () => {
  it("refuses to conclude when no key carries the general charges", () => {
    const v = checkCoOwnershipShares(
      [
        { label: "CHARGES ASCENSEURS", tantiemes: "512/28400" },
        { label: "CHARGES GARAGES", tantiemes: "19/2310" },
      ],
      LOTS_6273
    );
    expect(v.statut).toBe("indisponible");
    expect(v.message).toContain("10240");
    expect(v.message).toContain("CHARGES ASCENSEURS");
  });

  it("rescues a statement with silent labels through the deed's base", () => {
    // ⚠ The label guides, the denominator decides: a key set on the deed's
    // own base IS the general common parts key.
    const v = checkCoOwnershipShares(
      [
        { label: "", tantiemes: "145/10240" },
        { label: "", tantiemes: "512/28400" },
      ],
      LOTS_6273
    );
    expect(v.statut).toBe("ok");
    expect(v.message).toContain("145/10240");
  });

  it("reports missing shares on both sides", () => {
    expect(checkCoOwnershipShares([], LOTS_6273).statut).toBe("indisponible");
    expect(checkCoOwnershipShares(LINES_6273, []).statut).toBe("indisponible");
    expect(checkCoOwnershipShares(LINES_6273, []).message).toContain("CHARGES GENERALES");
  });

  it("skips a metered line: it is not an allocation", () => {
    const v = checkCoOwnershipShares(
      [
        { label: "EAU FROIDE GENERALE", tantiemes: "145/10240", quantite: 42 },
        { label: "CHARGES GENERALES", tantiemes: "145/10240" },
      ],
      LOTS_6273
    );
    expect(v.statut).toBe("ok");
    // The metered line did not double the general share.
    expect(v.message).toContain("145/10240");
  });

  it("still accepts a plain string, for older callers", () => {
    const v = checkCoOwnershipShares(["145/10240"], LOTS_6273);
    expect(v.statut).toBe("ok");
  });
});

describe("the fraction reading helpers", () => {
  it("reads a fraction written with spaces in the description", () => {
    expect(parseShareFractions(LOTS_6273[0])).toEqual([{ numerateur: 126, denominateur: 10240 }]);
  });

  it("sums per base, and per base only", () => {
    const sum = sumSharesByBase([
      { numerateur: 512, denominateur: 28400 },
      { numerateur: 19, denominateur: 28400 },
      { numerateur: 145, denominateur: 10251 },
    ]);
    expect(sum.get(28400)).toBe(531);
    expect(sum.get(10251)).toBe(145);
  });
});
