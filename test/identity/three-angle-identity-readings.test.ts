import { describe, expect, it } from "vitest";

import {
  hasProvenMrz,
  identityReadingInconsistencies,
  pickBestIdentity,
  NO_NAME_READING_REASON,
  shouldTryAnotherReading,
} from "../../src/identity/three-angle-identity-readings";

/**
 * ⚠⚠ THE AGENCY'S ORDER, 28/08/2026: "do the second reading, and make it
 * reliable, even if it takes a 3rd reading."
 *
 * What existed re-read the SAME file with the SAME engine: Mr PELLAN's card
 * (file 6029) thus returned the same error twice, and the report concluded
 * "it does not verify any better than the first". Yet the 27/08 rule says the
 * opposite: a second reading CHANGES ANGLE.
 */

/** A fictitious zone, of the same shape as the one on the 6836 passport. */
const PROVEN_MRZ = "POCHNXU<<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE58151578CHN7910203F3002212XRETXVJY<<<<N894";
/** The same, with the number's check digit changed from 8 to 7. */
const UNPROVEN_MRZ = "POCHNXU<<LAN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n" + "EE58151577CHN7910203F3002212XRETXVJY<<<<N894";

const reading = (mrz: string | null, extra: Record<string, unknown> = {}) => ({
  typeReel: "cni",
  cni: {
    typeDocument: "passeport",
    nom: "XU",
    prenoms: "LAN",
    dateNaissance: "1979-10-20",
    dateExpiration: "2030-02-21",
    sexe: "F",
    numeroDocument: "EE5815157",
    mrz,
    ...extra,
  },
});

/**
 * ⚠⚠ THE 03/09/2026 LOCK: IDENTITY CHECKS MUST REACH THE SCREEN. The server
 * computed them on every reading and stored them in the document; no screen
 * and no module read that field. They only appeared in the server log, which
 * nobody opens. The "computed, never stored" defect, for the third time in
 * three days.
 */
describe("identity checks come up to the box", () => {
  it("⚠⚠ the message of an anomaly set by the server is shown", () => {
    const issues = identityReadingInconsistencies(
      reading(null, {
        anomaliesIdentite: [
          {
            regle: "nom-est-un-prenom",
            gravite: "bloquant",
            message: "Le nom lu (« SHAN YI ») est composé uniquement de prénoms.",
          },
        ],
      })
    );
    expect(issues).toContain("Le nom lu (« SHAN YI ») est composé uniquement de prénoms.");
  });

  it("⚠ the same message twice is shown only once", () => {
    const sameMessage = "Le nom lu est composé uniquement de prénoms.";
    const issues = identityReadingInconsistencies(
      reading(null, {
        anomaliesIdentite: [
          { regle: "a", gravite: "bloquant", message: sameMessage },
          { regle: "b", gravite: "bloquant", message: sameMessage },
        ],
      })
    );
    expect(issues.filter((d) => d === sameMessage)).toHaveLength(1);
  });

  it("⚠ a healthy document says nothing: no alert on what is fine", () => {
    expect(identityReadingInconsistencies(reading(null))).toEqual([]);
  });

  it("⚠ a malformed anomaly does not break the screen", () => {
    // The field comes from the server: it can arrive in any state.
    const issues = identityReadingInconsistencies(reading(null, { anomaliesIdentite: [null, {}, { message: 42 }, "texte"] }));
    expect(issues).toEqual([]);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE READING THAT CONTRADICTS ITSELF (05/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The values of these tests follow the SHAPE of the server's kept reading of
 * file 6455 (05/09): names, dates and places are fictitious, of the same
 * shape.
 * The card of the manager of SCI KAN IMMOBILIER says "NOVAK"; the fast model
 * returned "NOVAR" twice in a row, and nothing noticed.
 *
 * These are the checks that escalate to a stronger model. They cost nothing:
 * they compare the reading with itself.
 */
describe("⚠⚠ the reading that contradicts itself", () => {
  /** The kept 6455 reading, in its shape (fictitious values). */
  const READING_6455 = {
    typeReel: "cni",
    cni: {
      nom: "NOVAR",
      prenoms: "ERIK",
      sexe: "M",
      dateNaissance: "1974-09-08",
      lieuNaissance: "DISTRICT FICTIF",
      mrz: "IDFRANOVAK<<<<<<<<<<<<<<<<99777613ERIK<<<<<<<<<<7409082M6",
      resume: "CNI NOVAR ERLK, née 1974, Française, valide 2024-02-19",
      typeDocument: "titre_sejour",
    },
  };

  it("⚠⚠ THE REAL 6455 CASE: the card read as « NOVAR » is flagged", () => {
    const issues = identityReadingInconsistencies(READING_6455);
    expect(issues.length).toBeGreaterThan(0);
    // Two contradictions show without paying anything: the summary writes
    // "ERLK" where the box holds "ERIK", and the zone contains "NOVAR" nowhere.
    expect(issues.join(" ")).toMatch(/résumé/i);
    expect(issues.join(" ")).toMatch(/bande optique recopiée ne porte nulle part/i);
  });

  it("⚠ and so one more reading is tried: that is what was missing", () => {
    expect(shouldTryAnotherReading(READING_6455)).toBe(true);
  });

  it("the summary that does not carry the name filed in the box", () => {
    const issues = identityReadingInconsistencies(reading(null, { nom: "NOVAK", resume: "CNI NOVAR Erik, né 1974" }));
    expect(issues.join(" ")).toMatch(/ne porte pas le nom/i);
  });

  it("⚠ a summary that SHORTENS multiple given names does not count: only the first is tested", () => {
    // "Anne, Claude, Valérie" summarised as "Anne" is the common case, not
    // a contradiction. Flagging it would drown the real signal.
    const issues = identityReadingInconsistencies(
      reading(null, {
        nom: "GIRAUD",
        prenoms: "Anne, Claude, Valérie",
        resume: "CNI GIRAUD Anne, née 1958",
      })
    );
    expect(issues).toEqual([]);
  });

  it("⚠⚠ a passport whose first chevron is read as « O » does NOT trigger", () => {
    // "POCHNXU" instead of "P<CHNXU": the zone is good, it passes all its
    // check digits. My first version split the names area and accused
    // healthy cards. So the name is searched in the WHOLE zone: "XU" is
    // indeed in "POCHNXU".
    expect(identityReadingInconsistencies(reading(PROVEN_MRZ))).toEqual([]);
  });

  it("⚠ no summary, no check: a missing field is not held against the reading", () => {
    expect(identityReadingInconsistencies(reading(null, { resume: null }))).toEqual([]);
  });

  /**
   * ⚠⚠ THE HOLE THE CHECKS ABOVE LEFT, found one hour after writing them, by
   * rerunning the real route on the real card.
   *
   * The reading returned nom null, prenoms null, and "Titre de séjour
   * français délivré à Villefictive" as summary. No check fired: they all compared
   * the read name to something, and there was no read name. An empty reading
   * does not contradict itself, yet it is the worst case.
   */
  it("⚠⚠ A READING THAT RETURNS NEITHER SURNAME NOR GIVEN NAME is flagged", () => {
    const issues = identityReadingInconsistencies({
      typeReel: "cni",
      cni: {
        nom: null,
        prenoms: null,
        typeDocument: "titre_sejour",
        adresse: "3 RUE DU MOULIN\nFAUSSEVILLE (99)",
        resume: "Titre de séjour français délivré à Villefictive, valide du 20.02.2014 au 19.02.2024",
      },
    });
    expect(issues).toContain(NO_NAME_READING_REASON);
  });

  /**
   * ⚠⚠ AND AN ADDRESS IS NOT ENOUGH TO MAKE IT A BACK SIDE. I first wrote the
   * opposite: "no name but an address, so it is a back side, no re-reading".
   * This test refused it at once, and rightly so: the failed reading above
   * carries an address, invented (a town the card does not carry),
   * on a document holding BOTH sides. A back side and a failed reading look
   * exactly alike: only a re-reading tells them apart.
   */
  it("⚠ the reason is NAMED, because it does not escalate one more tier", () => {
    // This is what prevents insisting on a real back side: the engine stops
    // as soon as a higher model finds no more civil status.
    expect(NO_NAME_READING_REASON).toMatch(/verso/i);
    expect(identityReadingInconsistencies({ typeReel: "cni", cni: { nom: null, prenoms: null } })).toEqual([
      NO_NAME_READING_REASON,
    ]);
  });

  it("⚠ and it does trigger one more reading", () => {
    expect(shouldTryAnotherReading({ typeReel: "cni", cni: { nom: null, prenoms: null } })).toBe(true);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE READ NAME AGAINST WHAT THE FILE EXPECTS (05/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's order, after I wrote "we will not be reliable against a consistent
 * error": "I disagree, because you can cross-check with the other documents,
 * with GP1, with the deed, or other."
 *
 * It is the only check that does not depend on the reading itself: the others
 * compare the reading with itself, and a wrong but consistent reading escapes
 * them. This one confronts it with an outside, free source.
 */
describe("⚠⚠ the read name against what the file expects", () => {
  const card = (name: string, extra: Record<string, unknown> = {}) => ({
    typeReel: "cni",
    cni: { nom: name, prenoms: "ERIK", ...extra },
  });

  it("⚠⚠ THE 6455 CASE: « NOVAR » when the company register names the manager « NOVAK »", () => {
    const issues = identityReadingInconsistencies(card("NOVAR"), ["NOVAK ERIK"]);
    expect(issues.join(" ")).toMatch(/ne correspond à aucun nom attendu/i);
  });

  it("⚠⚠ THE COMPARISON IS STRICT, AND THAT IS THE WHOLE POINT", () => {
    // The repository has `memePersonneAUneLettrePres`, used to ATTACH a
    // document despite a misread character. Using it HERE would be absurd: NOVAR
    // against NOVAK is precisely one letter apart, and the tolerant match would
    // HIDE the error instead of raising it. Tolerant to attach, strict to
    // decide a re-reading.
    expect(identityReadingInconsistencies(card("NOVAR"), ["NOVAK ERIK"]).length).toBeGreaterThan(0);
  });

  it("a matching name says nothing", () => {
    expect(identityReadingInconsistencies(card("NOVAK"), ["NOVAK ERIK"])).toEqual([]);
  });

  it("⚠ several principals: ONE match is enough", () => {
    // Two owners = two principals, and both their cards are legitimate
    // (lesson of 6312, then 6836 with Lan XU and Hao WANG).
    expect(identityReadingInconsistencies(card("NOVAK"), ["HERVE JEAN-FRANÇOIS", "NOVAK ERIK"])).toEqual([]);
  });

  it("⚠ the BIRTH NAME counts as identity: it is not another person", () => {
    // GP1 often holds the married name while the card holds the birth name
    // (rule 32). Both forms are in the expected names.
    const issues = identityReadingInconsistencies(
      { typeReel: "cni", cni: { nom: "HOK", nomNaissance: "HOK", prenoms: "Sreyna" } },
      ["Sreyna HERVE", "HOK Sreyna"]
    );
    expect(issues).toEqual([]);
  });

  it("⚠ without expected names, the check is skipped without complaint", () => {
    expect(identityReadingInconsistencies(card("NOVAR"))).toEqual([]);
    expect(identityReadingInconsistencies(card("NOVAR"), [])).toEqual([]);
    expect(identityReadingInconsistencies(card("NOVAR"), [null, undefined, "  "])).toEqual([]);
  });

  it("⚠ and it does trigger one more reading", () => {
    expect(shouldTryAnotherReading(card("NOVAR"), ["NOVAK ERIK"])).toBe(true);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ IS THE READ SURNAME ACTUALLY A GIVEN NAME? (Mrs HOK's back side, file 6312)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Values in the shape of the server's kept reading (fictitious). The zone reads
 * "HOK<<SREYNA": the surname BEFORE the double chevron, the given names
 * after. The engine put "SREYNA" in the SURNAME box and left the given names
 * empty.
 *
 * No check flinched: "SREYNA" is indeed in the zone, and the summary
 * faithfully repeated it. The card thus came out in the name of a person who
 * does not exist, and nothing said so.
 */
describe("⚠⚠ the read surname is a given name of the zone", () => {
  const HOK_BACK_SIDE = {
    typeReel: "cni",
    cni: {
      nom: "SREYNA",
      prenoms: null,
      mrz: "IDFRABG33G2Y557<<<<<<<<<<<<<<<\n" + "8405313F3210020FRA<<<<<<<<<<<4\n" + "HOK<<SREYNA<<<<<<<<<<<<<<<<<<<",
      resume: "CNI verso, SREYNA, née 1961, française, adresse Fictiville, valide 2032",
    },
  };

  it("⚠⚠ THE REAL CASE: « SREYNA » in the surname box, « HOK » in the zone", () => {
    const issues = identityReadingInconsistencies(HOK_BACK_SIDE);
    expect(issues.join(" ")).toMatch(/est un PRÉNOM dans la bande/i);
    expect(issues.join(" ")).toMatch(/HOK/);
  });

  it("⚠ and it triggers one more reading", () => {
    expect(shouldTryAnotherReading(HOK_BACK_SIDE)).toBe(true);
  });

  it("⚠ a card whose surname IS the zone's says nothing", () => {
    const issues = identityReadingInconsistencies({
      typeReel: "cni",
      cni: {
        nom: "HOK",
        prenoms: "SREYNA",
        mrz: "IDFRABG33G2Y557<<<<<<<<<<<<<<<\n" + "8405313F3210020FRA<<<<<<<<<<<4\n" + "HOK<<SREYNA<<<<<<<<<<<<<<<<<<<",
        resume: "CNI HOK Sreyna, née 1984",
      },
    });
    expect(issues.join(" ")).not.toMatch(/est un PRÉNOM dans la bande/i);
  });

  it("⚠ and the real surname filed ELSEWHERE (birth name) does not trigger either", () => {
    // A swap already visible in the fields is not an empty box: flagging it
    // would make noise where the information is present.
    const issues = identityReadingInconsistencies({
      typeReel: "cni",
      cni: {
        nom: "SREYNA",
        nomNaissance: "HOK",
        mrz: "IDFRABG33G2Y557<<<<<<<<<<<<<<<\n" + "8405313F3210020FRA<<<<<<<<<<<4\n" + "HOK<<SREYNA<<<<<<<<<<<<<<<<<<<",
        resume: "CNI SREYNA née HOK",
      },
    });
    expect(issues.join(" ")).not.toMatch(/est un PRÉNOM dans la bande/i);
  });

  it("⚠⚠ THE REAL 6273 CASE: « BENKHALED ép. HAMIDI » in the surname box, BENKHALED in the zone: NOTHING", () => {
    // The kept reading of 6273: the married name mention is stuck to the
    // surname. Until 15/09/2026, the WHOLE label was compared to the zone and
    // the card was accused ("the zone nowhere carries the read name") while
    // the record sent to MyNotary was right: only the text was wrong, and it
    // made someone open a good document (rule 31). Only the birth name is
    // compared (`birthNameFromNameLabel`, the split of
    // `construireFichePersonne`).
    const issues = identityReadingInconsistencies(
      {
        typeReel: "passeport",
        cni: {
          nom: "BENKHALED ép. HAMIDI",
          nomUsage: "HAMIDI",
          prenoms: "SAMIRA MÉLINA",
          mrz: "P<FRABENKHALED<<SAMIRA<MELINA<<<<<<<<<<<<<<<<\n13EJ33560FRA8401209F3112205<<<<<<<<<<<<<<04",
          resume: "Passeport BENKHALED ép. HAMIDI Samira Mélina, née 1984",
        },
      },
      ["Samira Mélina BENKHALED"]
    );
    expect(issues).toEqual([]);
  });
});

describe("should one more reading be tried", () => {
  it("no when the zone is already proven: it would be paying for nothing", () => {
    expect(shouldTryAnotherReading(reading(PROVEN_MRZ))).toBe(false);
  });

  it("yes when it is not proven", () => {
    expect(shouldTryAnotherReading(reading(UNPROVEN_MRZ))).toBe(true);
  });

  it("⚠ yes also when there is NO zone - the front side case", () => {
    // The front of a 2021 or later card carries none: that is precisely why
    // the other side must be looked at.
    expect(shouldTryAnotherReading(reading(null))).toBe(true);
  });

  it("no on what is not an identity document", () => {
    expect(shouldTryAnotherReading({ typeReel: "rib", rib: {} })).toBe(false);
    expect(shouldTryAnotherReading(null)).toBe(false);
  });
});

describe("the best of the three readings", () => {
  it("⚠⚠ selects THE OTHER SIDE when it carries the proven zone", () => {
    const choice = pickBestIdentity([
      { lecture: reading(null), angle: "la pièce" },
      { lecture: reading(PROVEN_MRZ), angle: "l'autre face" },
    ])!;
    expect(hasProvenMrz(choice.retenue)).toBe(true);
    expect(choice.mention).toMatch(/l'autre face.*chiffres de contrôle/);
  });

  it("⚠⚠ FILLS the gaps with what the other sides saw", () => {
    // A card has two sides: the address on the back, the names on the front.
    // Taking "the best" and dropping the other lost fields of the file.
    const choice = pickBestIdentity([
      { lecture: reading(null, { adresse: "1 CHEMIN DES CERISES" }), angle: "la pièce" },
      { lecture: reading(PROVEN_MRZ, { adresse: null }), angle: "l'autre face" },
    ])!;
    expect((choice.retenue.cni as Record<string, unknown>).adresse).toBe("1 CHEMIN DES CERISES");
    expect(choice.completes.join(" ")).toMatch(/adresse/);
  });

  it("⚠ NEVER mixes the zone of one side with the verdict of another", () => {
    const choice = pickBestIdentity([
      { lecture: reading(PROVEN_MRZ), angle: "la pièce" },
      { lecture: reading(UNPROVEN_MRZ), angle: "l'autre face" },
    ])!;
    expect((choice.retenue.cni as Record<string, unknown>).mrz).toBe(PROVEN_MRZ);
  });

  it("⚠⚠ on a tie, the FIRST stays in place", () => {
    // Replacing without proof trades a known error for an unknown one - the
    // BOURDAIS lesson.
    const choice = pickBestIdentity([
      { lecture: reading(UNPROVEN_MRZ, { nom: "PREMIÈRE" }), angle: "la pièce" },
      { lecture: reading(UNPROVEN_MRZ, { nom: "SECONDE" }), angle: "l'autre face" },
    ])!;
    expect((choice.retenue.cni as Record<string, unknown>).nom).toBe("PREMIÈRE");
  });

  it("⚠ SAYS SO when none of the three proves anything", () => {
    const choice = pickBestIdentity([
      { lecture: reading(UNPROVEN_MRZ), angle: "la pièce" },
      { lecture: reading(UNPROVEN_MRZ), angle: "l'autre face" },
      { lecture: reading(UNPROVEN_MRZ), angle: "retournée" },
    ])!;
    expect(choice.mention).toMatch(/AUCUNE ne passe ses chiffres de contrôle/);
    expect(choice.mention).toMatch(/à ouvrir et à vérifier à l'oeil/);
  });

  it("returns null when nothing is an identity document", () => {
    expect(pickBestIdentity([{ lecture: { typeReel: "rib" }, angle: "la pièce" }])).toBeNull();
    expect(pickBestIdentity([])).toBeNull();
  });

  /**
   * ⚠⚠ THE 6312 CASE, MRS HOK'S CARD, 01/09/2026 (fictitious values).
   *
   * Machine-readable zone VERIFIED, all check digits green, and yet the engine
   * had put her birth PLACE in the birth NAME field, leaving the place empty.
   *
   * No re-reading fired, because the proven zone stopped everything.
   * Downstream: the file's box turned RED for a person whose document was
   * there.
   *
   * The agency's order the same day: "back to your max passes in case of a
   * reading problem OR INCONSISTENCY."
   */
  describe("a proven zone no longer prevents re-reading when a field contradicts it", () => {
    const mrsHokCard = {
      typeReel: "cni",
      cni: {
        nom: "HOK",
        prenoms: "Sreyna",
        // ⚠ The defect: a PLACE in the birth NAME box…
        nomNaissance: "VILLEFICTIVE",
        // …and the place box left empty.
        lieuNaissance: null,
        dateNaissance: "1984-05-31",
        mrz:
          "IDFRABG33G2Y557<<<<<<<<<<<<<<<<<<<\n" +
          "8405313F3210020FRA<<<<<<<<<<<<<<<<4\n" +
          "HOK<<SREYNA<<<<<<<<<<<<<<<<<<<<<<<<<",
        controleMrz: {
          statut: "verifiee",
          champsMrz: { nom: "HOK", prenomsZone: ["SREYNA"], dateNaissance: "1984-05-31" },
        },
      },
    };

    it("⚠⚠ the inconsistency is seen, and named", () => {
      const issues = identityReadingInconsistencies(mrsHokCard);
      expect(issues.length).toBeGreaterThan(0);
      expect(issues.join(" ")).toContain("VILLEFICTIVE");
      expect(issues.join(" ")).toContain("intervertis");
    });

    it("⚠⚠ one more reading is therefore tried, despite the proven zone", () => {
      expect(shouldTryAnotherReading(mrsHokCard)).toBe(true);
    });

    it("a healthy card does NOT pay for another reading", () => {
      const healthyCard = {
        typeReel: "cni",
        cni: {
          nom: "HOK",
          prenoms: "Sreyna",
          nomNaissance: "HOK",
          lieuNaissance: "VILLEFICTIVE",
          dateNaissance: "1984-05-31",
          mrz:
            "IDFRABG33G2Y557<<<<<<<<<<<<<<<<<<<\n" +
            "8405313F3210020FRA<<<<<<<<<<<<<<<<4\n" +
            "HOK<<SREYNA<<<<<<<<<<<<<<<<<<<<<<<<<",
          controleMrz: {
            statut: "verifiee",
            champsMrz: { nom: "HOK", prenomsZone: ["SREYNA"], dateNaissance: "1984-05-31" },
          },
        },
      };
      expect(identityReadingInconsistencies(healthyCard)).toEqual([]);
    });

    it("⚠ a read surname contradicting the zone is flagged: the READING is at fault", () => {
      const contradictedCard = {
        typeReel: "cni",
        cni: {
          nom: "HERVE",
          prenoms: "Sreyna",
          dateNaissance: "1984-05-31",
          controleMrz: {
            statut: "verifiee",
            champsMrz: { nom: "HOK", dateNaissance: "1984-05-31" },
          },
        },
      };
      expect(identityReadingInconsistencies(contradictedCard).join(" ")).toContain("bande optique");
      expect(shouldTryAnotherReading(contradictedCard)).toBe(true);
    });

    it("a document that is not an identity card never triggers anything", () => {
      expect(identityReadingInconsistencies({ typeReel: "rib" })).toEqual([]);
      expect(shouldTryAnotherReading({ typeReel: "rib" })).toBe(false);
    });
  });
});
