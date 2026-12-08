/**
 * THE CO-OWNERSHIP SHARES CHECK, TRIED ON FILE 6273: THE MISSING CASES.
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
import {
  checkCoOwnershipShares,
  parseShareFractions,
  generalSharesFromChargeStatement,
} from "../../src/title-deed/co-ownership-shares-check";

/**
 * ──────────────────────────────────────────────────────────────────────────
 * THE MISSING CASES, ON MADE-UP DATA.
 *
 * No figure, label or description in this second half comes from a file:
 * they are built to hold the branches the module claims to hold, keeping the
 * shape of a real managing agent's statement and a real title deed.
 */

/** Three fictitious lots of a co-ownership in ten-thousandths: 85 + 24 + 7 = 116. */
const MADE_UP_LOTS = [
  "Lot numéro 12 : un appartement de trois pièces au deuxième étage. Et les quatre-vingt-cinq /dix millièmes (85 /10000 èmes) des parties communes générales.",
  "Lot numéro 34 : une cave au premier sous-sol. Et les vingt-quatre /dix millièmes (24 /10000 èmes) des parties communes générales.",
  "Lot numéro 56 : un emplacement de stationnement extérieur. Et les sept /dix millièmes (7 /10000 èmes) des parties communes générales.",
];

/**
 * ⚠ An "indisponible" verdict cross-checks nothing, so it carries no base
 * reservation: the status is decided before reading it, and a file that
 * cross-checked nothing stops the test here rather than slipping on an
 * undefined.
 */
const crossCheckedVerdict = (verdict: ReturnType<typeof checkCoOwnershipShares>) => {
  if (verdict.statut === "indisponible") throw new Error(`verdict « indisponible » : ${verdict.message}`);

  return verdict;
};

describe("the general share offered to the mandate (generalSharesFromChargeStatement)", () => {
  it("returns the sum of the lots on the general key, not the building key that comes first", () => {
    // ⚠ THE 27/08/2026 DEFECT: the first statement fraction was pre-ticked as
    // the property's shares. A building key only concerns one lot; what goes
    // to the mandate is the general key, and only that one.
    const shares = generalSharesFromChargeStatement([
      { label: "070 - CHARGES BATIMENT NORD", tantiemes: "37/1000" },
      { label: "001 - CHARGES GENERALES", tantiemes: "85/10000" },
      { label: "001 - CHARGES GENERALES", tantiemes: "24/10000" },
      { label: "001 - CHARGES GENERALES", tantiemes: "7/10000" },
    ]);
    expect(shares).toBe("116/10000");
  });

  it("offers nothing when no key calls itself general: no random pick", () => {
    const shares = generalSharesFromChargeStatement([
      { label: "410 - CHARGES ASCENSEUR", tantiemes: "241/10000" },
      { label: "070 - CHARGES BATIMENT NORD", tantiemes: "37/1000" },
    ]);
    expect(shares).toBeNull();
  });

  it("offers nothing when the statement carries no readable fraction", () => {
    expect(generalSharesFromChargeStatement([{ label: "001 - CHARGES GENERALES", tantiemes: "non lu" }])).toBeNull();
    expect(generalSharesFromChargeStatement([])).toBeNull();
  });

  it("without the deed's base, keeps the first general key met", () => {
    // Called from the mandate requirement, the function has ONLY the
    // statement: nothing breaks a tie between two general keys, and a garages
    // key must not overtake the common parts because it comes later.
    const shares = generalSharesFromChargeStatement([
      { label: "001 - CHARGES GENERALES", tantiemes: "116/10000" },
      { label: "900 - CHARGES GENERALES DES GARAGES", tantiemes: "30/2000" },
    ]);
    expect(shares).toBe("116/10000");
  });

  it("when the deed's base is known, it breaks the tie between the two general keys", () => {
    const shares = generalSharesFromChargeStatement(
      [
        { label: "100 - CHARGES GENERALES BATIMENT A", tantiemes: "40/5000" },
        { label: "001 - CHARGES GENERALES", tantiemes: "116/10000" },
      ],
      10000
    );
    expect(shares).toBe("116/10000");
  });
});

describe("two keys call themselves general: the deed's base decides", () => {
  it("keeps the one carrying EXACTLY the deed's base", () => {
    const v = crossCheckedVerdict(
      checkCoOwnershipShares(
        [
          { label: "100 - CHARGES GENERALES BATIMENT A", tantiemes: "40/5000" },
          { label: "001 - CHARGES GENERALES", tantiemes: "85/10000" },
          { label: "001 - CHARGES GENERALES", tantiemes: "24/10000" },
          { label: "001 - CHARGES GENERALES", tantiemes: "7/10000" },
        ],
        MADE_UP_LOTS
      )
    );
    expect(v.statut).toBe("ok");
    expect(v.message).toContain("116/10000");
    expect(v.message).toContain("001 - CHARGES GENERALES");
    expect(v.message).not.toContain("40/5000");
    expect(v.reserveBase).toBeUndefined();
  });

  it("without an exact match, keeps THE CLOSEST to the deed's base", () => {
    // ⚠ An amendment to the regulation moves the base by a few units
    // (10000 → 9980), never by a factor of five: the garages key stays the
    // garages key, even if it calls itself general.
    const v = crossCheckedVerdict(
      checkCoOwnershipShares(
        [
          { label: "900 - CHARGES GENERALES DES GARAGES", tantiemes: "30/2000" },
          { label: "001 - CHARGES GENERALES", tantiemes: "116/9980" },
        ],
        MADE_UP_LOTS
      )
    );
    expect(v.statut).toBe("ok");
    expect(v.message).toContain("116/9980");
    expect(v.message).not.toContain("30/2000");
    expect(v.reserveBase).toContain("9980");
  });
});

describe("a mismatch carries ITS base reservation, and a one-lot deed does not add up", () => {
  /** A fictitious title with a single lot: nothing to add. */
  const SINGLE_LOT = [
    "Lot numéro 7 : un studio au rez-de-chaussée sur cour. Et les cent seize /dix millièmes (116 /10000 èmes) des parties communes générales.",
  ];

  it("writes « contre 116 à l'acte » with no sum, and attaches the base reservation", () => {
    const v = crossCheckedVerdict(checkCoOwnershipShares([{ label: "CHARGES GENERALES", tantiemes: "80/9980" }], SINGLE_LOT));
    expect(v.statut).toBe("ecart");
    expect(v.message).toContain("80/9980");
    expect(v.message).toContain("contre 116 à l'acte");
    expect(v.message).not.toContain("116 + ");
    // The two findings stay separate: the share mismatch on one side, the
    // disagreement on the total number of shares on the other.
    expect(v.reserveBase).toContain("9980");
    expect(v.reserveBase).toContain("10000");
  });
});

describe("the deed's reference base is the MOST FREQUENT one, not the first read", () => {
  it("ignores the special key mentioned in passing in a description", () => {
    // A lot description sometimes quotes a second key (lift, heating) on top
    // of its general share. It must not become the reference of the check:
    // two lots on /10000 weigh more than a lone mention.
    const v = checkCoOwnershipShares(
      [{ label: "001 - CHARGES GENERALES", tantiemes: "109/10000" }],
      [
        "Lot numéro 12 : un appartement de trois pièces. Et les quatre-vingt-cinq /dix millièmes (85 /10000 èmes) des parties communes générales, ensemble les douze /trois centièmes (12 /300 èmes) des charges de l'ascenseur.",
        "Lot numéro 34 : une cave au premier sous-sol. Et les vingt-quatre /dix millièmes (24 /10000 èmes) des parties communes générales.",
      ]
    );
    expect(v.statut).toBe("ok");
    expect(v.message).toContain("85 + 24 = 109");
    expect(v.message).not.toContain("300");
  });
});

describe("what the statement writes badly stays readable", () => {
  it("goes through a missing line without inventing anything", () => {
    const v = checkCoOwnershipShares([null, undefined, "116/10000"], MADE_UP_LOTS);
    expect(v.statut).toBe("ok");
    expect(v.message).toContain("116/10000");
    expect(v.detailDecompte).toEqual(["ligne sans intitulé : 116/10000"]);
  });

  it("sums two unlabelled lines carried on the same base", () => {
    // Without a label, the base is the only marker: two lines on the same base
    // are two lots of one key, and they add up as such.
    const v = checkCoOwnershipShares([{ tantiemes: "85/10000" }, { tantiemes: "31/10000" }], MADE_UP_LOTS);
    expect(v.statut).toBe("ok");
    expect(v.detailDecompte).toEqual(["ligne sans intitulé : 116/10000"]);
    expect(v.message).toContain("retenue sur sa base /10000");
  });

  it("treats the same label written with and without accent as ONE key, and quotes both spellings", () => {
    const v = checkCoOwnershipShares(
      [
        { label: "Charges Générales", tantiemes: "85/10000" },
        { label: "CHARGES GENERALES", tantiemes: "31/10000" },
      ],
      MADE_UP_LOTS
    );
    expect(v.statut).toBe("ok");
    expect(v.detailDecompte).toEqual(["Charges Générales + CHARGES GENERALES : 116/10000"]);
  });
});

describe("what looks like a fraction without being one", () => {
  it("reads nothing in an empty or missing text", () => {
    expect(parseShareFractions(null)).toEqual([]);
    expect(parseShareFractions(undefined)).toEqual([]);
    expect(parseShareFractions("")).toEqual([]);
  });

  it("skips a date, a part and a number: they are not allocations", () => {
    expect(parseShareFractions("Acte reçu le 15/06, part de 2/3 revenant au vendeur")).toEqual([]);
  });

  it("skips a numerator larger than its base", () => {
    expect(parseShareFractions("Emplacement référencé 500/100 au plan de masse")).toEqual([]);
  });

  it("skips the base itself: 9875/9875 is nobody's share", () => {
    expect(parseShareFractions("La totalité de l'immeuble, soit 9875/9875 èmes")).toEqual([]);
  });

  it("reads a base written with a thousands separator, space or dot", () => {
    // ⚠ The 26/07/2026 bug: « 9875 » was cut to « 987 ».
    expect(parseShareFractions("Et les cent soixante-deux /neuf mille huit cent soixante-quinzièmes (162 /9 875 èmes)")).toEqual([
      { numerateur: 162, denominateur: 9875 },
    ]);
    expect(parseShareFractions("162/9.875")).toEqual([{ numerateur: 162, denominateur: 9875 }]);
  });

  it("skips a run of digits so long it is no longer a number", () => {
    // A derailing OCR spits out a block of digits: it does not become a share
    // because it carries a fraction slash.
    const block = "9".repeat(320);
    expect(parseShareFractions(`${block}/10000`)).toEqual([]);
    expect(parseShareFractions(`145/${block}`)).toEqual([]);
  });
});
