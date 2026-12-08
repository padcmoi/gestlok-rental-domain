/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE CHECKS THAT CATCH ON THEIR OWN WHAT WE HAD TO FIND BY HAND.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER OF 03/09/2026, THE MOST IMPORTANT ONE OF THE DAY:
 *
 *   "I see you do lots of rereads to fix things, but the problem is that you
 *   must keep the coded memory of what you learn. Every new submission brings
 *   the same kind of error, often on identity. Either you can learn and correct
 *   yourself, or you cannot and we rethink things, but at some point everything
 *   must be automated, with no review through Claude Code."
 *
 * This file is the answer. Every defect found on a real file becomes a RULE
 * that runs on every following file, without anyone having to ask. These are
 * not suspicions: each one was seen at least once, document open, and carries
 * its original case.
 *
 * ⚠ THESE CHECKS ARE FREE. They work on what has already been read and never
 * rerun the engine. So they are replayed on the whole history after each fix,
 * to measure what improves and what breaks.
 *
 * ⚠ THEY FLAG, THEY DO NOT DECIDE. Each anomaly carries what was seen, what is
 * expected, and the action to take. The manager decides, document open
 * (the agency's rule 22).
 */

export type IdentityAnomaly = {
  /** The rule that fired, as a stable keyword for the counters. */
  regle:
    | "nom-est-un-prenom"
    | "nom-est-le-numero"
    | "nom-est-un-lieu"
    | "nationalite-dans-lieu-naissance"
    | "expiration-avant-delivrance"
    | "expiration-egale-delivrance"
    | "nom-de-naissance-est-un-lieu"
    | "dates-remises-dans-l-ordre"
    | "nom-different-de-la-bande"
    | "aucun-nom";
  /** What is shown on screen, in French, with the action to take. */
  message: string;
  /** The severity: a wrong identity document sends a mandate in a stranger's name. */
  gravite: "bloquant" | "a-verifier";
};

const normalize = (s: unknown) =>
  typeof s === "string"
    ? s
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
    : "";

const words = (s: unknown) => (typeof s === "string" ? s.split(/[\s,'-]+/).filter(Boolean) : []);

/** The three-letter nationality codes we have seen land in other fields. */
const NATIONALITIES = /^(FRA|FRANCAISE|FRANCAIS|ESP|ITA|PRT|DEU|GBR|CHN|MAR|DZA|TUN)$/;

/**
 * ⚠⚠ IS THIS SIDE A BACK? A back side carries NO name, and that is normal: it
 * carries the address, the height, the issue date and the MRZ.
 *
 * Found by the test bench itself, on its very first run, on the back of
 * Mr PELLAN's card (file 6029): the "no name" rule fired on a perfectly read
 * side. A bench that cries over what is fine stops being read.
 *
 * ⚠ The criterion is the CONTENT, never the file name: a side with no name, no
 * given names and no birth date, but carrying an MRZ or an address, is a back
 * side. Both sides are merged elsewhere, and the full civil status is the sum of
 * the two (the agency's rule 30).
 */
function isBackSide(card: Record<string, unknown>) {
  const hasNoIdentity = !normalize(card.nom) && !normalize(card.prenoms) && !normalize(card.dateNaissance);
  const carriesBackSideData = Boolean(normalize(card.mrz) || normalize(card.adresse) || normalize(card.dateDelivrance));
  return hasNoIdentity && carriesBackSideData;
}

/**
 * EVERYTHING WRONG IN A READ IDENTITY DOCUMENT, without reopening it.
 *
 * @param card the fields returned by the engine for this document
 * @param mrzSurname the name certified by the machine-readable zone, when it spoke
 */
export function detectIdentityReadingAnomalies(
  card: Record<string, unknown>,
  mrzSurname?: string | null,
  mrzGivenNames?: string[] | null
) {
  const anomalies: IdentityAnomaly[] = [];
  const surname = card.nom;
  const givenNames = card.prenoms;

  /**
   * ⚠⚠ IS THE SURNAME A GIVEN NAME? Mrs HU's card, file 6141, 03/09/2026: the
   * card reads "NOM : HU" and "Prénoms : Ying Xi, Elise", the engine returned
   * nom = "YING XI". The same value in two fields never happens on a real
   * document.
   */
  if (typeof surname === "string" && surname.trim()) {
    /**
     * ⚠⚠ AT LEAST TWO WORDS, AND A HYPHEN DOES NOT COUNT AS A SPACE.
     *
     * Fixed on 03/09/2026, the very day the rule was written: it cried
     * "bloquant" on perfectly normal identities, measured on three everyday
     * cases:
     *
     *   surname ROMAN,        given names "Jean, Baptiste, Roman"
     *   surname MARTIN,       given names "Paul Martin"
     *   surname PIERRE-LOUIS, given names "Jean Pierre Louis"
     *
     * ⚠ TWO CAUSES. First, one French surname in two is also a given name
     * (Martin, André, Bernard, Laurent, Simon, Vincent): on a ONE-word surname,
     * the coincidence proves nothing. Then `words()` splits on the hyphen, which
     * turned the compound surname PIERRE-LOUIS into two separate given names.
     *
     * ⚠ WHAT WE KEEP, THE REAL CASE: Mrs HU, 6141, surname read "YING XI" while
     * her given names are "Ying Xi, Elise". TWO words, both given names of the
     * same person: that does not happen on a real document.
     *
     * ⚠ AND WE PREFER TO STAY SILENT. A one-word surname taken from the given
     * names cannot be told apart from a real surname: crying over it would make
     * people stop reading alerts, which costs more than the missed case.
     */
    const surnameWords = surname.split(/[\s,']+/).filter(Boolean);
    const referenceGivenNames = mrzGivenNames?.length ? mrzGivenNames : words(givenNames);
    if (
      referenceGivenNames.length > 0 &&
      surnameWords.length >= 2 &&
      surnameWords.every((m) => referenceGivenNames.some((p) => normalize(p) === normalize(m)))
    ) {
      anomalies.push({
        regle: "nom-est-un-prenom",
        gravite: "bloquant",
        message:
          `Le nom lu (« ${surname} ») est composé uniquement de prénoms de cette même personne. ` +
          "Ouvrez la pièce : le nom de famille est sur la ligne « NOM / Surname », " +
          "jamais sur celle des prénoms.",
      });
    }

    /**
     * ⚠⚠ IS THE SURNAME THE DOCUMENT NUMBER? Cards of file 6141: the MRZ reader
     * looked for the name in the wrong place and found "AGGLFVMN8" there, which
     * the screen displayed as the surname.
     */
    const documentNumber = card.numeroDocument;
    if (typeof documentNumber === "string" && documentNumber.trim() && normalize(surname) === normalize(documentNumber)) {
      anomalies.push({
        regle: "nom-est-le-numero",
        gravite: "bloquant",
        message:
          `Le nom lu (« ${surname} ») est le numéro du document. ` +
          "C'est une erreur de lecture de la zone optique, pas un défaut de la pièce.",
      });
    }

    /**
     * ⚠⚠ IS THE SURNAME THE BIRTH PLACE? Mr GAO's card, file 6141: the engine
     * returned as nom the name of his birth city. And on file 6312, the
     * province where Mrs KEO was born had become her birth name.
     */
    const birthPlace = card.lieuNaissance;
    if (
      typeof birthPlace === "string" &&
      birthPlace.trim() &&
      normalize(birthPlace).startsWith(normalize(surname)) &&
      normalize(surname).length >= 3
    ) {
      anomalies.push({
        regle: "nom-est-un-lieu",
        gravite: "bloquant",
        message:
          `Le nom lu (« ${surname} ») est aussi le début du lieu de naissance (« ${birthPlace} »). ` +
          "Une ville n'est pas un nom, même écrite en majuscules.",
      });
    }
    if (
      mrzSurname &&
      normalize(surname) !== normalize(mrzSurname) &&
      typeof birthPlace === "string" &&
      normalize(birthPlace).includes(normalize(surname))
    ) {
      anomalies.push({
        regle: "nom-est-un-lieu",
        gravite: "bloquant",
        message:
          `Le nom lu (« ${surname} ») se retrouve dans le lieu de naissance, et la zone optique ` +
          `porte « ${mrzSurname} ». C'est ce dernier qui fait foi.`,
      });
    }
  } else if (!normalize(card.nomNaissance) && !isBackSide(card)) {
    anomalies.push({
      regle: "aucun-nom",
      gravite: "bloquant",
      message: "Aucun nom n'a pu être lu sur cette pièce. Ouvrez-la et saisissez-le.",
    });
  }

  /**
   * ⚠ A BIRTH NAME THAT IS A PLACE. Mrs KEO, 6312, 01/09/2026: `nomNaissance`
   * held her birth province and `lieuNaissance` was empty.
   */
  /**
   * ⚠⚠ THIS RULE WAS DEAD, AND IT WAS THE ONLY ONE THAT CAUGHT THE KEO CASE.
   *
   * Written on 03/09/2026, it required `mrzSurname` to rule. But no caller
   * passes that argument, and the MRZ has not been read since that same day: the
   * condition could therefore NEVER be true. A rule that never fires still reads
   * like a protection in place.
   *
   * ⚠ WHAT REPLACES IT, WITHOUT ANY MRZ: the name carried by the document. The
   * signal of the KEO case does not depend on the MRZ, it depends on this: a
   * card ALWAYS carries a birth place. Seeing it empty while an unknown word
   * fills the birth name field can only be explained by the two fields being
   * mixed up.
   *
   * ⚠ The MRZ keeps priority when it spoke: the day it is switched back on, it
   * remains authoritative.
   */
  const birthName = card.nomNaissance;
  const reference = mrzSurname ?? (typeof card.nom === "string" ? card.nom : null);
  if (
    typeof birthName === "string" &&
    birthName.trim() &&
    !normalize(card.lieuNaissance) &&
    reference &&
    normalize(reference) &&
    normalize(birthName) !== normalize(reference)
  ) {
    anomalies.push({
      regle: "nom-de-naissance-est-un-lieu",
      gravite: "a-verifier",
      message:
        `Le nom de naissance lu (« ${birthName} ») ne correspond pas au nom porté par la ` +
        `pièce (« ${reference} »), et le lieu de naissance est resté vide. ` +
        "C'est le plus souvent un lieu rangé dans la case du nom.",
    });
  }

  /**
   * ⚠ THE NATIONALITY IN THE BIRTH PLACE. Mr GAO's card, 6141: `lieuNaissance`
   * was "FRA".
   */
  const birthPlace = card.lieuNaissance;
  if (typeof birthPlace === "string" && NATIONALITIES.test(normalize(birthPlace))) {
    anomalies.push({
      regle: "nationalite-dans-lieu-naissance",
      gravite: "a-verifier",
      message:
        `Le lieu de naissance lu (« ${birthPlace} ») est une nationalité, pas un lieu. ` +
        "Les deux lignes se suivent sur la carte, elles ont été confondues.",
    });
  }

  /**
   * ⚠⚠ THE TWO DATES. Mrs HU's card, 6141: the card reads "DATE D'EXPIR.
   * 25 04 2032" on the front and "DATE DE DÉLIVRANCE 26 04 2022" on the back.
   * The engine took the second for the first, which declared expired a card
   * still valid for ten years, and would have blocked the file.
   */
  /**
   * ⚠⚠ THE ENGINE ALREADY PUT THE TWO DATES BACK IN ORDER: IT MUST SAY SO.
   *
   * Found on 03/09/2026. The rule below compares `issue > expiry`, but the
   * engine SWAPS these two values just before calling it, and sets a flag. The
   * comparison is therefore always false when it runs: the rule could never
   * fire, and the swap stayed silent.
   *
   * ⚠ A SILENT SWAP IS THE WORST OF BOTH WORLDS. It fixes the common case, Mrs
   * HU whose card expires in 2032 and was issued in 2022, but if ONLY ONE of the
   * two dates was misread, it produces a wrong value that looks flawless.
   * "Observe, never decide" (rule 22): the engine may correct, it may not stay
   * silent.
   */
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ DOES THE READ SURNAME MATCH THE ONE WRITTEN IN THE MRZ?
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ WE READ, WE DO NOT VERIFY, AND THE NUANCE COMES FROM THE AGENCY (04/09/2026):
   * "even if I asked you to stop verifying the MRZ, READING that it is KEO
   * SOPHEA's name is not complicated." No check digit is recomputed here, no
   * authenticity verdict is given: we take the letters before the double chevron
   * and compare them with what the visual reading put in `nom`.
   *
   * ⚠ AND WE DO NOT CORRECT. Overwriting the read name with the MRZ one would
   * switch back on the automatic correction that the 03/09 order turned off. We
   * FLAG, the manager opens the document and decides: that is rule 22.
   *
   * ⚠⚠ MEASURED ON MRS HU'S CARD, file 6141, two rereads on 04/09/2026. The card
   * reads "NOM : HU", "Prénoms : Ying Xi, Elise" and "NOM D'USAGE : ép. GAO".
   * The engine returned "Ying Xi" then, with a stricter prompt, "YING": it slips
   * one line, probably because a two-letter name looks like scan noise. Its MRZ
   * spells "HU<<YING<XI<ELISE" in full. No other check could catch it: the wrong
   * name is not among the returned given names, is not a place, is not the
   * document number.
   */
  if (typeof surname === "string" && surname.trim() && mrzSurname && normalize(mrzSurname)) {
    const mrzName = normalize(mrzSurname);
    /**
     * ⚠⚠ WE COMPARE WITH EVERY NAME THE DOCUMENT CARRIES, not only "nom".
     *
     * The test "a married name different from the MRZ triggers nothing" rejected
     * the first version of this rule, and rightly so: on a French card, the MRZ
     * carries the BIRTH NAME, while the screen often shows a married woman's
     * usage name. "MARTIN" read against "DUPONT" in the MRZ is perfectly normal,
     * and crying over it would have flagged one card in two.
     *
     * ⚠ Inclusion is tolerated both ways too: a compound name may be truncated on
     * either side without the document being at fault.
     */
    const carriedNames = [surname, card.nomNaissance, card.nomUsage].map((v) => normalize(v)).filter((v) => v.length > 0);
    const matches = carriedNames.some((p) => p === mrzName || p.includes(mrzName) || mrzName.includes(p));
    if (!matches) {
      anomalies.push({
        regle: "nom-different-de-la-bande",
        gravite: "bloquant",
        message:
          `Le nom lu sur la carte (« ${surname} ») ne correspond pas à celui qui est écrit ` +
          `dans sa zone de lecture : « ${mrzSurname} ». Ouvrez la pièce et corrigez le ` +
          "nom : la ligne « NOM / Surname » est souvent en petits caractères, et une " +
          "lecture qui la manque prend la ligne des prénoms à sa place.",
      });
    }
  }

  if (card.datesReordonnees === true) {
    anomalies.push({
      regle: "dates-remises-dans-l-ordre",
      gravite: "a-verifier",
      message:
        "La délivrance et l'expiration ont été lues dans le désordre, et remises " +
        "d'office dans le bon sens. Ouvrez la pièce pour confirmer les deux dates : " +
        "si une seule des deux est mal lue, l'échange en fabrique une fausse.",
    });
  }

  const issuedOn = typeof card.dateDelivrance === "string" ? card.dateDelivrance : null;
  const expiresOn = typeof card.dateExpiration === "string" ? card.dateExpiration : null;
  if (issuedOn && expiresOn) {
    if (issuedOn > expiresOn) {
      anomalies.push({
        regle: "expiration-avant-delivrance",
        gravite: "bloquant",
        message: `La pièce serait délivrée le ${issuedOn} et expirée le ${expiresOn} : les deux dates sont inversées.`,
      });
    } else if (issuedOn === expiresOn) {
      anomalies.push({
        regle: "expiration-egale-delivrance",
        gravite: "bloquant",
        message: `La délivrance et l'expiration portent la même date (${issuedOn}) : l'une des deux est mal lue.`,
      });
    }
  }

  return anomalies;
}
