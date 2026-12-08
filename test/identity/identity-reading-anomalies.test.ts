import { describe, expect, it } from "vitest";
import { detectIdentityReadingAnomalies } from "../../src/identity/identity-reading-anomalies";

/**
 * EVERY DEFECT FOUND BY HAND BECOMES A RULE THAT RUNS ON ITS OWN.
 *
 * ⚠⚠ The agency's order of 03/09/2026: "you must keep the coded memory of what you
 * learn. Every new submission brings the same kind of error, often on identity
 * [...] at some point everything must be automated, with no review through
 * Claude Code."
 *
 * Each case below was SEEN on a real document, opened and looked at. The
 * identities are replaced: what is tested is the shape of the defect.
 */
describe("the checks that catch identity errors on their own", () => {
  it("⚠⚠ the read surname is actually a given name (Mrs MA's card, 6141)", () => {
    const a = detectIdentityReadingAnomalies({ nom: "SHAN YI", prenoms: "SHAN YI NADIA" });
    expect(a.map((x) => x.regle)).toContain("nom-est-un-prenom");
    expect(a[0].gravite).toBe("bloquant");
  });

  /**
   * ⚠⚠ THE FALSE POSITIVES THIS RULE PRODUCED THE DAY IT WAS BORN. One
   * French surname in two is also a given name, and the split cut compound names
   * in two. Each of these cases came out "bloquant" on a perfectly normal
   * identity, and an alert that cries over what is fine stops being read.
   */
  it("⚠⚠ a surname that is also a given name triggers NOTHING", () => {
    for (const testCase of [
      { nom: "HERVE", prenoms: "Jean, François, Hervé" },
      { nom: "MARTIN", prenoms: "Paul Martin" },
      { nom: "PIERRE-LOUIS", prenoms: "Jean Pierre Louis" },
      { nom: "SIMON", prenoms: "Simon" },
      { nom: "LAURENT", prenoms: "Marie Laurent" },
    ]) {
      expect(
        detectIdentityReadingAnomalies(testCase).map((x) => x.regle),
        `${testCase.nom} / ${testCase.prenoms}`
      ).not.toContain("nom-est-un-prenom");
    }
  });

  it("⚠⚠ the read surname is the document number (badly split MRZ, 6141)", () => {
    const a = detectIdentityReadingAnomalies({
      nom: "DJGPCTPY3",
      prenoms: "Weimin",
      numeroDocument: "DJGPCTPY3",
    });
    expect(a.map((x) => x.regle)).toContain("nom-est-le-numero");
  });

  it("⚠⚠ the read surname is the birth place (Mr GAO's card, 6141)", () => {
    const a = detectIdentityReadingAnomalies({
      nom: "FICTIVILLE",
      prenoms: "Weimin",
      lieuNaissance: "FICTIVILLE (PAYS FICTIF)",
    });
    expect(a.map((x) => x.regle)).toContain("nom-est-un-lieu");
  });

  it("⚠ the nationality landed in the birth place (6141)", () => {
    const a = detectIdentityReadingAnomalies({ nom: "GAO", prenoms: "Weimin", lieuNaissance: "FRA" });
    expect(a.map((x) => x.regle)).toContain("nationalite-dans-lieu-naissance");
  });

  it("⚠ the birth name is a place, and the place is empty (Mrs HOK, 6312)", () => {
    const a = detectIdentityReadingAnomalies(
      { nom: "HOK", nomNaissance: "VILLEFICTIVE", prenoms: "Sreyna", lieuNaissance: null },
      "HOK"
    );
    expect(a.map((x) => x.regle)).toContain("nom-de-naissance-est-un-lieu");
  });

  /**
   * ⚠⚠ THE SAME RULE, BUT WITHOUT THE MRZ: this is how it will always be called.
   * The caller passes no MRZ argument, and the MRZ has not been read since
   * 03/09/2026. The test above, which gives it "HOK", therefore described a call
   * that exists nowhere: it went green while the rule was dead in production.
   */
  it("⚠⚠ the birth name is a place, WITHOUT an MRZ (the real call)", () => {
    const a = detectIdentityReadingAnomalies({
      nom: "HOK",
      nomNaissance: "VILLEFICTIVE",
      prenoms: "Sreyna",
      lieuNaissance: null,
    });
    expect(a.map((x) => x.regle)).toContain("nom-de-naissance-est-un-lieu");
  });

  it("⚠ but a normal birth name triggers nothing", () => {
    // Mrs BERNARD married name MARTIN: birth name different from the usage name,
    // the most common case, and the birth place is filled in.
    const a = detectIdentityReadingAnomalies({
      nom: "MARTIN",
      nomNaissance: "BERNARD",
      prenoms: "Claire",
      lieuNaissance: "LYON",
    });
    expect(a.map((x) => x.regle)).not.toContain("nom-de-naissance-est-un-lieu");
  });

  it("⚠⚠ the engine's swap of the two dates does not stay silent", () => {
    // The engine puts issue and expiry back in order before this check sees
    // them: the comparison can therefore never fire, and without this flag the
    // correction would be silent.
    const a = detectIdentityReadingAnomalies({
      nom: "MA",
      dateDelivrance: "2022-04-26",
      dateExpiration: "2032-04-25",
      datesReordonnees: true,
    });
    expect(a.map((x) => x.regle)).toContain("dates-remises-dans-l-ordre");
  });

  it("⚠ a card whose dates did not move says nothing", () => {
    const a = detectIdentityReadingAnomalies({
      nom: "MA",
      dateDelivrance: "2022-04-26",
      dateExpiration: "2032-04-25",
    });
    expect(a.map((x) => x.regle)).not.toContain("dates-remises-dans-l-ordre");
  });

  it("⚠⚠ the two dates are swapped", () => {
    const a = detectIdentityReadingAnomalies({
      nom: "DUPONT",
      dateDelivrance: "2035-09-04",
      dateExpiration: "2015-09-04",
    });
    expect(a.map((x) => x.regle)).toContain("expiration-avant-delivrance");
  });

  it("⚠⚠ issue and expiry carry the same date", () => {
    const a = detectIdentityReadingAnomalies({
      nom: "DUPONT",
      dateDelivrance: "2022-04-25",
      dateExpiration: "2022-04-25",
    });
    expect(a.map((x) => x.regle)).toContain("expiration-egale-delivrance");
  });

  it("no name read at all", () => {
    const a = detectIdentityReadingAnomalies({ prenoms: "Jean" });
    expect(a.map((x) => x.regle)).toContain("aucun-nom");
  });

  /**
   * ⚠⚠ FOUND BY THE BENCH ITSELF, on its very first run over the identity
   * documents already read on the server: the "no name" rule cried over the BACK
   * of Mr PELLAN's card (file 6029), perfectly read nonetheless. A back side
   * carries no name, it carries the address, the height and the MRZ. A bench
   * that cries over what is fine stops being read.
   */
  it("⚠⚠ a card BACK does not trigger the no-name rule: it carries no name", () => {
    const a = detectIdentityReadingAnomalies({
      nom: null,
      prenoms: null,
      dateNaissance: null,
      adresse: "8 RUE DES ORCHIDEES, 99990 EXEMPLEVILLE",
      dateDelivrance: "2022-04-26",
      mrz: "IDFRAX4K7M2P9Q6<<<<<<<<<<<<<<<",
    });
    expect(a).toEqual([]);
  });

  it("⚠ but a side with NOTHING at all is still flagged", () => {
    // No identity, no address, no MRZ: the reading returned nothing.
    const a = detectIdentityReadingAnomalies({ nom: null, prenoms: null });
    expect(a.map((x) => x.regle)).toContain("aucun-nom");
  });

  /**
   * ⚠⚠ THE MOST IMPORTANT CHECK: a document WITHOUT defects must trigger
   * nothing. A bench that cries over everything is useless, and the agency would stop
   * reading it, which would amount to not having it.
   */
  it("⚠⚠ a perfectly read document triggers NOTHING", () => {
    const a = detectIdentityReadingAnomalies(
      {
        nom: "GAO",
        prenoms: "Weimin",
        lieuNaissance: "FICTIVILLE",
        nationalite: "FRA",
        dateDelivrance: "2025-06-23",
        dateExpiration: "2035-06-22",
        numeroDocument: "DJGPCTPY3",
      },
      "GAO",
      ["WEIMIN"]
    );
    expect(a).toEqual([]);
  });

  it("⚠ a usage name different from the MRZ triggers nothing: it is legitimate", () => {
    // A married woman shows her husband's name in the displayed civil status,
    // and her birth name in the MRZ. That is not a reading error.
    const a = detectIdentityReadingAnomalies(
      {
        nom: "MARTIN",
        nomNaissance: "DUPONT",
        prenoms: "Marie",
        lieuNaissance: "BORDEAUX",
        dateDelivrance: "2020-01-01",
        dateExpiration: "2030-01-01",
      },
      "DUPONT",
      ["MARIE"]
    );
    expect(a).toEqual([]);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE READ SURNAME AGAINST THE NAME WRITTEN IN THE MRZ. WE READ, WE DO NOT VERIFY.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Measured on Mrs MA's card, file 6141, two rereads on 04/09/2026. The card
 * prints "NOM : MA", "Prénoms : Shan Yi, Nadia" and "NOM D'USAGE : ép. GAO".
 * The engine returned "Shan Yi", then "SHAN" after a stricter prompt: it slips
 * one line, a two-letter name being taken for scan noise. Its MRZ spells
 * "MA<<SHAN<YI<NADIA".
 *
 * No other check could catch it: the wrong name is not among the returned given
 * names, is not a place, is not the document number.
 */
describe("the read surname against the name written in the MRZ", () => {
  it("⚠⚠ catches Mrs MA's card, on which the reading slips one line", () => {
    const a = detectIdentityReadingAnomalies({ nom: "SHAN", prenoms: "YI, NADIA" }, "MA");
    expect(a.map((x) => x.regle)).toContain("nom-different-de-la-bande");
    expect(a.find((x) => x.regle === "nom-different-de-la-bande")!.message).toContain("MA");
  });

  it("⚠ a matching name says nothing", () => {
    const a = detectIdentityReadingAnomalies({ nom: "GAO", prenoms: "WEIMIN" }, "GAO");
    expect(a.map((x) => x.regle)).not.toContain("nom-different-de-la-bande");
  });

  it("⚠ a compound name truncated on one side triggers no alert", () => {
    // "PIERRE-LOUIS" read, "PIERRELOUIS" in the MRZ: same person.
    const a = detectIdentityReadingAnomalies({ nom: "PIERRE-LOUIS", prenoms: "Jean" }, "PIERRELOUIS");
    expect(a.map((x) => x.regle)).not.toContain("nom-different-de-la-bande");
  });

  it("⚠ without a readable MRZ, the rule stays silent instead of accusing", () => {
    const a = detectIdentityReadingAnomalies({ nom: "SHAN", prenoms: "YI, NADIA" }, null);
    expect(a.map((x) => x.regle)).not.toContain("nom-different-de-la-bande");
  });

  it("⚠⚠ it FLAGS and never corrects: the read surname stays as it is", () => {
    // Correcting automatically would switch back on what the 03/09 order turned off.
    const card = { nom: "SHAN", prenoms: "YI, NADIA" };
    detectIdentityReadingAnomalies(card, "MA");
    expect(card.nom).toBe("SHAN");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ "BUPONTVILLE": A WRONG ADDRESS THAT BOTH SIDES CONFIRM.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Found on 04/09/2026 while checking that file 6312 was properly recorded before
 * its deletion. BOTH sides of Mr HERVÉ's card carry, in the kept reading, the
 * same address: "5 RUE DES LILAS BUPONTVILLE (99)".
 *
 * The town is DUPONTVILLE (99990). A D read as a B, exactly the fault of Mr PELLAN's
 * card. And three other documents of the same file write the right town: the
 * deed, the bank details, and Madame's card.
 *
 * ⚠⚠ WHAT THIS CASE TEACHES, BEYOND ITSELF. Cross-checking BOTH SIDES of one card
 * proves nothing about what is printed identically on both: the two sides agreed
 * on BUPONTVILLE, and a cross-check would have confirmed one with the other. What
 * proves is crossing DIFFERENT DOCUMENTS: in a household, the same address is
 * carried by the cards, the bank details, the deed and the property tax notice.
 * That cross-check is free.
 *
 * ⚠ The word "BUPONTVILLE" existed in no test, no source file and no memory note: it
 * lived only in the two readings the agency was about to delete.
 */
describe("a wrong address that both sides of a card confirm", () => {
  it("⚠⚠ no check looks at a card's address, and that must be known", () => {
    // Mr HERVÉ's card, in the shape the kept reading carried it (fictitious values).
    const a = detectIdentityReadingAnomalies({
      nom: "HERVÉ",
      prenoms: "JEAN-FRANÇOIS",
      dateNaissance: "1966-02-11",
      lieuNaissance: "EXEMPLEVILLE",
      adresse: "5 RUE DES LILAS BUPONTVILLE (99)",
    });
    // ⚠ This test PINS A LIMIT, it does not celebrate a success: the eight
    // identity checks work on names and dates, never on the address. A misread
    // town therefore goes through without a word.
    expect(a.map((x) => x.regle)).not.toContain("adresse-douteuse");
    expect(a).toEqual([]);
  });

  it("⚠ the real town is written by three other documents of the same file", () => {
    // What file 6312 carried elsewhere, in the same shape (fictitious address).
    // This cross-check should have decided, and it cost nothing.
    const elsewhere = [
      "5 rue des Lilas, 99990 Dupontville", // the RIB
      "5 RUE DES LILAS, 99990 DUPONTVILLE, FRANCE", // l'acte
      "5 RUE DES LILAS 99990 DUPONTVILLE FRANCE", // Madame's card
    ];
    for (const a of elsewhere) expect(a.toUpperCase()).toContain("DUPONTVILLE");
    // And Monsieur's card writes BUPONTVILLE on BOTH its sides.
    expect("5 RUE DES LILAS BUPONTVILLE (99)").not.toContain("DUPONTVILLE");
  });
});
