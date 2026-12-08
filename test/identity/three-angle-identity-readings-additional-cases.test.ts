import { describe, it, expect } from "vitest";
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
 * The identity record carried by the selected reading. The field must really
 * be an object: what the engine returns has no guaranteed shape.
 */
const idCardOf = (selected: Record<string, unknown>) => {
  const rawIdCard = selected.cni;
  const idCard: Record<string, unknown> =
    typeof rawIdCard === "object" && rawIdCard !== null ? Object.fromEntries(Object.entries(rawIdCard)) : {};
  return idCard;
};

/**
 * What a reading is worth, judged on its machine-readable zone alone.
 *
 * ⚠ Nothing but the check digits attests: a zone read without being verified
 * proves no more than a copied box.
 */
describe("what a reading is worth, on its zone alone", () => {
  it("⚠ what is not an identity document carries no zone to prove", () => {
    // A bank details form, a tax notice, a missing reading: there is nothing
    // to judge, and above all no zone to announce as verified.
    expect(hasProvenMrz({ typeReel: "rib" })).toBe(false);
    expect(hasProvenMrz(null)).toBe(false);
    expect(hasProvenMrz(undefined)).toBe(false);
  });

  it("⚠ an identity record that is not an object does not break the reading", () => {
    // What the engine returns has no guaranteed shape: the box can arrive as
    // raw text instead of a record.
    expect(hasProvenMrz({ typeReel: "cni", cni: "carte nationale d'identité" })).toBe(false);
  });

  it("only a zone whose digits add up is proven", () => {
    expect(hasProvenMrz(reading(PROVEN_MRZ))).toBe(true);
    expect(hasProvenMrz(reading(UNPROVEN_MRZ))).toBe(false);
    expect(hasProvenMrz(reading(null))).toBe(false);
  });
});

describe("should one more reading be tried", () => {
  it("⚠ yes also when there is NO zone - the front side case", () => {
    // The front of a 2021 or later card carries none: that is precisely why
    // the other side must be looked at.
    expect(shouldTryAnotherReading(reading(null))).toBe(true);
  });
});

describe("the best of the three readings", () => {
  it("⚠⚠ FILLS the gaps with what the other sides saw", () => {
    // A card has two sides: the address on the back, the names on the front.
    // Taking "the best" and dropping the other lost fields of the file.
    const choice = pickBestIdentity([
      { lecture: reading(null, { adresse: "1 CHEMIN DES CERISES" }), angle: "la pièce" },
      { lecture: reading(PROVEN_MRZ, { adresse: null }), angle: "l'autre face" },
    ])!;
    expect(idCardOf(choice.retenue).adresse).toBe("1 CHEMIN DES CERISES");
    expect(choice.completes.join(" ")).toMatch(/adresse/);
  });

  it("⚠ NEVER mixes the zone of one side with the verdict of another", () => {
    const choice = pickBestIdentity([
      { lecture: reading(PROVEN_MRZ), angle: "la pièce" },
      { lecture: reading(UNPROVEN_MRZ), angle: "l'autre face" },
    ])!;
    expect(idCardOf(choice.retenue).mrz).toBe(PROVEN_MRZ);
  });

  it("⚠⚠ on a tie, the FIRST stays in place", () => {
    // Replacing without proof trades a known error for an unknown one - the
    // BOURDAIS lesson.
    const choice = pickBestIdentity([
      { lecture: reading(UNPROVEN_MRZ, { nom: "PREMIÈRE" }), angle: "la pièce" },
      { lecture: reading(UNPROVEN_MRZ, { nom: "SECONDE" }), angle: "l'autre face" },
    ])!;
    expect(idCardOf(choice.retenue).nom).toBe("PREMIÈRE");
  });

  it("⚠⚠ ALSO FILLS WHAT IS NOT TEXT: a number, a list, a false", () => {
    // The back side does not carry only strings. The page count is precisely
    // the "computed, never stored" defect of 01/09, and the anomalies set by
    // the server arrive as a list: filling only text would lose both,
    // silently.
    const choice = pickBestIdentity([
      {
        lecture: { typeReel: "cni", cni: { nom: "VERLAINE", prenoms: "CAMILLE", dateNaissance: "1979-04-02" } },
        angle: "la pièce",
      },
      {
        lecture: {
          typeReel: "cni",
          cni: {
            nom: "VERLAINE",
            prenoms: "CAMILLE",
            dateNaissance: "1979-04-02",
            adresse: "4 ALLEE DES CAPUCINES",
            pagesTotal: 2,
            rectoLu: false,
            anomaliesIdentite: [
              { regle: "lieu-naissance-vide", gravite: "avertissement", message: "Le lieu de naissance est vide." },
            ],
            mentionsComplementaires: [],
          },
        },
        angle: "l'autre face",
      },
    ])!;
    expect(idCardOf(choice.retenue).pagesTotal).toBe(2);
    expect(idCardOf(choice.retenue).anomaliesIdentite).toHaveLength(1);
    // ⚠ A "false" is a VALUE, not an absence: it fills too.
    expect(idCardOf(choice.retenue).rectoLu).toBe(false);
    // ⚠ An EMPTY list brings nothing: a gap does not fill a gap.
    expect(idCardOf(choice.retenue).mentionsComplementaires).toBeUndefined();
    expect(choice.completes).toEqual([
      "adresse (l'autre face)",
      "pagesTotal (l'autre face)",
      "rectoLu (l'autre face)",
      "anomaliesIdentite (l'autre face)",
    ]);
  });

  it("⚠ a SINGLE reading corroborates nothing, and the result does not claim otherwise", () => {
    // There is nothing to compare: no matching field, and no field "carried by
    // a single reading" either - the mark would make no sense with one angle,
    // and setting it everywhere would be the noise the agency refuses.
    const choice = pickBestIdentity([{ lecture: reading(null), angle: "la pièce" }])!;
    expect(choice.concordantsEntreFaces).toEqual([]);
    expect(choice.nonRecoupes).toEqual([]);
    expect(choice.completes).toEqual([]);
    expect(choice.mention).toMatch(/1 lecture\(s\) faite\(s\)/);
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

    it("⚠ a BIRTH DATE contradicting the zone is flagged too", () => {
      // The zone copies the date; when the box next to it holds another one,
      // the document is not doubtful, the READING is. A month read as 08
      // instead of 05 shows nowhere else, and goes into the mandate as is if
      // nobody compares.
      const contradictedDate = {
        typeReel: "cni",
        cni: {
          nom: "HOK",
          prenoms: "Sreyna",
          dateNaissance: "1984-05-31",
          controleMrz: {
            statut: "verifiee",
            champsMrz: { nom: "HOK", dateNaissance: "1984-08-31" },
          },
        },
      };
      expect(identityReadingInconsistencies(contradictedDate)).toEqual([
        "La date de naissance lue (1984-05-31) ne correspond pas à celle de la bande optique (1984-08-31).",
      ]);
      expect(shouldTryAnotherReading(contradictedDate)).toBe(true);
    });
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ TWO SIDES THAT SAY THE SAME THING CORROBORATE EACH OTHER (31/08/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding on the file's cards: "they are perfect and very legible".
 * Announcing "open and check by eye" on a document whose two sides give the
 * same civil status sent the manager to re-enter an identity already
 * corroborated.
 *
 * ⚠ AND IT IS STILL NOT PROOF: only the check digits attest. We say what we
 * have, and nothing more.
 */
describe("⚠⚠ two sides giving the same identity", () => {
  const FRONT = {
    typeReel: "cni",
    cni: {
      nom: "VERLAINE",
      prenoms: "CAMILLE",
      dateNaissance: "1979-04-02",
      lieuNaissance: "PREMIEREVILLE",
      sexe: "F",
      // ⚠ The front does not always carry the number: the box stays empty.
      numeroDocument: null,
      dateExpiration: "2031-04-01",
    },
  };
  const OTHER_SIDE = {
    typeReel: "cni",
    cni: {
      nom: "VERLAINE",
      prenoms: "CAMILLE",
      dateNaissance: "1979-04-02",
      // ⚠ A place that differs from one side to the other: nothing corroborated there.
      lieuNaissance: "SECONDEVILLE",
      sexe: "F",
      numeroDocument: "D8N4T2P1Q",
      dateExpiration: "2031-04-01",
    },
  };

  const bothSides = () =>
    pickBestIdentity([
      { lecture: FRONT, angle: "la pièce" },
      { lecture: OTHER_SIDE, angle: "l'autre face", independant: true },
    ])!;

  it("⚠⚠ the fields BOTH sides carry identically are named", () => {
    // The birth place differs and the number is missing on the front: neither
    // is corroborated, and we do not claim so.
    expect(bothSides().concordantsEntreFaces).toEqual(["nom", "prenoms", "dateNaissance", "sexe", "dateExpiration"]);
  });

  it("⚠⚠ and the mention stops sending the manager to open the document, WITHOUT announcing a verified zone", () => {
    const mention = bothSides().mention;
    expect(mention).toMatch(/MÊME identité sur 5 champs/);
    expect(mention).toMatch(/la bande, elle, n'atteste rien/);
    expect(mention).not.toMatch(/à vérifier à l'oeil/);
    // The angles are stated, so the manager knows what comes from where.
    expect(mention).toMatch(/la pièce, l'autre face/);
  });

  it("⚠ what a SINGLE side carries is marked: an empty field is not approving silence", () => {
    // Lesson of 6312: a place had been put in the birth name by ONE of the
    // three readings, the other two having the field empty. Nothing in the
    // result set it apart from a value three angles had confirmed.
    expect(bothSides().nonRecoupes).toEqual(["lieuNaissance", "numeroDocument"]);
  });

  it("⚠ the number only the other side carried still completes the record", () => {
    // Not corroborated does not mean discarded: the full civil status is the
    // SUM of both sides, it is marked without being lost.
    expect(idCardOf(bothSides().retenue).numeroDocument).toBe("D8N4T2P1Q");
    expect(bothSides().completes).toEqual(["numeroDocument (l'autre face)"]);
  });

  it("⚠⚠ a RE-READING OF THE SAME SIDE corroborates NOTHING: Mr PELLAN's card", () => {
    // The same file re-read by the same engine returns the same error, and two
    // identical errors prove nothing. Only a physically different medium
    // confirms: that is the whole point of `independant`.
    const reread = pickBestIdentity([
      { lecture: FRONT, angle: "la pièce" },
      { lecture: FRONT, angle: "retournée" },
    ])!;
    expect(reread.concordantsEntreFaces).toEqual([]);
    expect(reread.mention).toMatch(/à ouvrir et à vérifier à l'oeil/);
  });

  it("⚠ a field reduced to a dash corroborates nothing: it has no letter to compare", () => {
    // The engine sometimes writes a dash where it could read nothing. Two
    // dashes facing each other are not two sides in agreement.
    const sideWithDash = (angle: string, independent: boolean) => ({
      lecture: { typeReel: "cni", cni: { nom: "VERLAINE", prenoms: "CAMILLE", lieuNaissance: "-" } },
      angle,
      independant: independent,
    });
    const withoutPlace = pickBestIdentity([sideWithDash("la pièce", false), sideWithDash("l'autre face", true)])!;
    expect(withoutPlace.concordantsEntreFaces).toEqual(["nom", "prenoms"]);
    expect(withoutPlace.nonRecoupes).toEqual([]);
  });

  it("⚠ two matching fields are not enough: below three, the document must be opened", () => {
    const thin = pickBestIdentity([
      { lecture: { typeReel: "cni", cni: { nom: "VERLAINE", prenoms: "CAMILLE" } }, angle: "la pièce" },
      { lecture: { typeReel: "cni", cni: { nom: "VERLAINE", prenoms: "CAMILLE" } }, angle: "l'autre face", independant: true },
    ])!;
    expect(thin.concordantsEntreFaces).toEqual(["nom", "prenoms"]);
    expect(thin.mention).toMatch(/AUCUNE ne passe ses chiffres de contrôle/);
  });

  it("⚠ a proven zone needs no corroboration: proof beats a hint", () => {
    const proven = pickBestIdentity([
      { lecture: reading(PROVEN_MRZ), angle: "la pièce" },
      { lecture: reading(PROVEN_MRZ), angle: "l'autre face", independant: true },
    ])!;
    expect(proven.concordantsEntreFaces).toEqual([]);
    expect(proven.mention).toMatch(/passe ses chiffres de contrôle, c'est elle qui est retenue/);
  });
});
