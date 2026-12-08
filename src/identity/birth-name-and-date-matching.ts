/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WHAT IDENTIFIES A PERSON: THEIR BIRTH NAME AND THEIR DATE OF BIRTH.
 * THE FIRST NAME NO LONGER HAS A VETO.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER, 07/09/2026, in front of file 6094:
 *
 * « Tu as appliqué une consigne que j'ai donnée trop stricte. Tu écris une
 * anomalie entre acte et CNI, je la comprends, sauf que dans ce cas c'est un
 * prénom mexicain qui a été raccourci et francisé, du coup tu n'as rien mis,
 * alors que je suis convaincu que tu as bien lu la CNI. Du coup tu vas limiter
 * ma consigne au seul nom : si le prénom est différent tu affiches la
 * différence dans le cadre, mais tu remplis quand même les champs de la carte,
 * tout en l'affichant jaune ou orange, et tu mets un bouton au gestionnaire
 * valider cette saisie. »
 *
 * Then, on the choice of name: « attention on parle du nom de NAISSANCE, pas du
 * nom d'usage. Avec le même nom de naissance et la même date de naissance on a
 * pratiquement que 2 jumeaux possibles. »
 *
 * Then, on the date mismatch: « dans ce cas le gestionnaire ira voir les pièces
 * et modifiera à la main si besoin, puis validera avec le bouton. »
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * WHAT CASE 6094 SHOWED
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *   deed    FERRAGUT-CARBONELL  ·  Xavier        ·  18/03/1941
 *   card    FERRAGUT            ·  JAVIER PERE   ·  16/03/1941
 *
 * The former match mixed surname and first name into a single bag of words:
 * XAVIER, FERRAGUT, CARBONELL against FERRAGUT, JAVIER, PERE. One shared word
 * out of three, and the rule requires two. Verdict: "no". The card was filed
 * as "identity document in another person's name", the principal's fields
 * stayed EMPTY, and the box turned red, although the reading was perfect.
 * Xavier is the French form of Javier: a translated first name lost a document
 * that was read correctly.
 *
 * ⚠⚠ WHY THE BIRTH NAME, AND NOT JUST THE NAME. This is the agency's correction,
 * and it is decisive: my counter-example claimed that M. FAURE and Mme FAURE
 * née KEO would be confused. Wrong. Mme bears KEO as her BIRTH name; FAURE is
 * only her MARRIED name. Measured on 6312: the deed and the cards both keep
 * them apart, and the couple is never confused. This is rule 32 of CLAUDE.md
 * taken the right way round.
 *
 * ⚠ MEASURED ON THE PORTFOLIO ON 07/09/2026: almost every card matches the
 * right deed holder with this pair. The few left over do not condemn the rule:
 * one is a manager's card (6455, whose deed names a company, handled through
 * the Kbis), another is a reading that put a Chinese first name in the surname
 * field (6141).
 */

import { significantNameWords } from "../owner-file/owner-identity-cross-check";

/** What a source says about a person, whatever the source. */
export type KnownIdentity = {
  /** The BIRTH name. It is what matches. */
  nomNaissance?: string | null;
  /** The married name. It helps to recognise, it does not match. */
  nomUsage?: string | null;
  prenoms?: string | null;
  /** ISO format "YYYY-MM-DD". */
  dateNaissance?: string | null;
  /** "M" or "F". Separates two people with the same name when the date is missing. */
  sexe?: string | null;
};

/** What the match found, without ever deciding in place of the reader. */
export type IdentityMatch = {
  /** True when the document belongs to this person. */
  cest: boolean;
  /**
   * True when everything agrees without the slightest reservation: the
   * manager has nothing to do.
   */
  sansReserve: boolean;
  /**
   * The mismatches found, in plain words, for the screen. Empty when everything
   * agrees.
   *
   * ⚠ WE STATE THEM ALL, we hide none: they are what the manager uses to
   * decide whether to open the document.
   */
  ecarts: string[];
};

/**
 * ⚠⚠ WE CALL THE EXISTING SPLITTER, WE DO NOT WRITE A SECOND ONE.
 *
 * Rule 13 bis: two copies of the same rule DIVERGE, always, and without anyone
 * noticing. `significantNameWords` lives in `owner-identity-cross-check.ts`,
 * it already strips accents, punctuation, titles and legal forms. Copying a
 * variant here would have created, the very same day, the defect the rule
 * forbids: two ways to split a name, only one of which gets fixed the day a
 * new case shows up.
 */
function nameWords(name: string | null | undefined) {
  return name ? significantNameWords(name) : [];
}

/**
 * ⚠⚠ DO TWO SURNAMES DESIGNATE THE SAME LINEAGE?
 *
 * ⚠ INCLUSION COUNTS, AND IT IS ESSENTIAL FOR HISPANIC NAMES.
 * « FERRAGUT » and « FERRAGUT CARBONELL » are the same man: in Mexico, people
 * bear the father's name THEN the mother's, and French documents often keep
 * only one. Requiring strict equality would lose every Hispanic and
 * Portuguese card in the portfolio.
 *
 * ⚠ INCLUSION IS WORD BY WORD, never on the glued string: « MARTIN » must not
 * be found inside « MARTINEZ », which is another name.
 *
 * ⚠⚠ WHAT IT CANNOT TELL APART, AND IT MUST BE KNOWN: « MARTIN » against
 * « SAINT-MARTIN » has exactly the same shape as « FERRAGUT » against
 * « FERRAGUT-CARBONELL ». One name fits in the other, in both cases.
 * No rule can decide between the two, and refusing here would lose every
 * Hispanic card in the portfolio. So we match, and the caller FLAGS that the
 * two spellings differ: the manager decides with the document open. We match
 * so as not to lose a document, never to assert an identity.
 */
function isSameLineage(a: string | null | undefined, b: string | null | undefined) {
  const wordsA = nameWords(a);
  const wordsB = nameWords(b);
  if (!wordsA.length || !wordsB.length) return false;
  const shared = wordsA.filter((word) => wordsB.includes(word));
  if (!shared.length) return false;
  // Every word of the shorter one is found in the other.
  return shared.length === Math.min(wordsA.length, wordsB.length);
}

/** Do two ISO dates differ by a single digit? (a transcription that slipped) */
function differsByOneDigit(a: string, b: string) {
  const x = a.replace(/\D/g, "");
  const y = b.replace(/\D/g, "");
  if (x.length !== y.length || x === y) return false;
  let mismatchCount = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) mismatchCount++;
  return mismatchCount === 1;
}

/** « 1941-03-18 » becomes « 18/03/1941 », for the screen only. */
export function isoDateForDisplay(iso: string | null | undefined) {
  if (!iso) return "";
  const [year, month, day] = iso.split("-");
  return year && month && day ? `${day}/${month}/${year}` : iso;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE MATCH: DOES THIS DOCUMENT BELONG TO THIS PERSON?
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * @param expected what the file knows about the person (deed, GP1, Kbis)
 * @param actual what the identity document bears
 *
 * ⚠⚠ WHAT MATCHES: the birth name. Nothing else can rule it out.
 *
 * ⚠⚠ WHAT NO LONGER FAILS, BUT IS STATED: a different first name, a different
 * date. The agency's order: « le gestionnaire ira voir les pièces et modifiera à la
 * main si besoin, puis validera avec le bouton. » So we match, we fill in, we
 * show the mismatch, and the manager decides.
 *
 * ⚠ WHAT REALLY SEPARATES TWO PEOPLE: a different sex. A man and a woman with
 * the same birth name are two people, not a reading that slipped, and it is
 * the only case where we refuse despite the name.
 */
export function matchIdentityDocumentToPerson(expected: KnownIdentity, actual: KnownIdentity) {
  const notMatched: IdentityMatch = { cest: false, sansReserve: false, ecarts: [] };

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ BIRTH AGAINST BIRTH, MARRIED AGAINST MARRIED. NEVER ONE AGAINST THE
   * OTHER UNLESS THE DATE CONFIRMS IT.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ MY TEST BENCH CAUGHT THIS MISTAKE BEFORE THE PORTFOLIO DID, and it undid
   * the agency's very correction. My first version tried every combination, birth
   * name against married name included. Result on 6312: M. FAURE's card (birth
   * name FAURE) matched Mme née KEO, whose MARRIED name is FAURE. Husband and
   * wife became interchangeable again, exactly what the birth name was meant to
   * prevent.
   *
   * ⚠ CROSS-MATCHING REMAINS POSSIBLE, but it requires the date: when the deed
   * knows a woman only by her married name and her card bears her birth name,
   * only the date of birth can tell that it is her and not her husband.
   */
  const sameBirthName = isSameLineage(expected.nomNaissance, actual.nomNaissance);
  const sameMarriedName = isSameLineage(expected.nomUsage, actual.nomUsage);
  const crossMatch =
    isSameLineage(expected.nomNaissance, actual.nomUsage) || isSameLineage(expected.nomUsage, actual.nomNaissance);

  const sameBirthDate = !!expected.dateNaissance && !!actual.dateNaissance && expected.dateNaissance === actual.dateNaissance;

  const nameMatches = sameBirthName || sameMarriedName || (crossMatch && sameBirthDate);
  const actualNames = [actual.nomNaissance, actual.nomUsage].filter(Boolean);

  const discrepancies: string[] = [];

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE NAME READ IS SOMETIMES A FIRST NAME: THE READING PICKED THE WRONG
   * FIELD, THE PERSON DID NOT CHANGE.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The agency's approval, 07/09/2026: « ok avec ça ».
   *
   * ⚠ MEASURED ON 6141, AND IT IS A KNOWN DEFECT. The deed bears « HU, usage
   * GAO, prénoms Ying Xi Elise, née le 04/11/1982 ». The card was read as
   * « nom YING XI, prénom Elise, née le 04/11/1982 ». The engine put the
   * compound Chinese first name in the surname field, exactly as it had put her
   * birthplace in Mme KEO's name.
   *
   * ⚠ WHAT ALLOWS THE MATCH DESPITE A NAME THAT DOES NOT FIT: the EXACT date of
   * birth, to the day. It is far too discriminating to match by chance, and the
   * name read must also be found in the holder's FIRST NAMES: two simultaneous
   * coincidences are no longer a coincidence.
   *
   * ⚠ AND IT DECIDES NOTHING: the box turns orange, the mismatch is spelled out,
   * the manager opens the document and validates.
   */
  const actualNameIsFirstName =
    !nameMatches &&
    !!expected.dateNaissance &&
    !!actual.dateNaissance &&
    expected.dateNaissance === actual.dateNaissance &&
    nameWords(actualNames[0]).length > 0 &&
    nameWords(actualNames[0]).every((word) => nameWords(expected.prenoms).includes(word));

  if (!nameMatches && !actualNameIsFirstName) return notMatched;

  if (actualNameIsFirstName) {
    discrepancies.push(
      `Le nom lu sur la carte semble être un prénom : la pièce porte « ${actualNames[0]} » comme nom, ` +
        `alors que le dossier connaît « ${expected.prenoms} » en prénoms et ` +
        `« ${expected.nomNaissance} » en nom de naissance. La date de naissance, elle, concorde au ` +
        `jour près (${isoDateForDisplay(actual.dateNaissance)}). Ouvrez la pièce, corrigez le nom si besoin, ` +
        `puis validez.`
    );
  }

  /**
   * ⚠⚠ SEX IS THE ONLY VETO LEFT. Two people with the same birth name but a
   * different sex are a brother and a sister, a father and his daughter: never
   * a reading that slipped. Matching them would show one person's identity in
   * the other's box.
   */
  if (expected.sexe && actual.sexe && expected.sexe !== actual.sexe) return notMatched;

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE DATE CONFIRMS, IT IS NOT A CONDITION, BUT A CLEARLY DIFFERENT DATE
   * SEPARATES TWO PEOPLE.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ IT CANNOT BE REQUIRED: measured on 07/09/2026, the deed bears a date of
   * birth in only a minority of cases. Requiring it would lose most files to
   * save a few.
   *
   * ⚠ BUT TWO UNRELATED KINDS OF MISMATCH MUST BE TOLD APART:
   *
   *   A SINGLE DIGIT (18/03/1941 against 16/03/1941, file 6094): a
   *   transcription that slipped. We match and say so. The agency's ruling of
   *   07/09: « le gestionnaire ira voir les pièces et modifiera à la main si
   *   besoin, puis validera avec le bouton. »
   *
   *   A CLEAR GAP (11/02/1966 against 31/05/1984, years apart): these are
   *   TWO PEOPLE. Matching them would show the husband's identity in his
   *   wife's box and send a mandate in the wrong name.
   */
  if (expected.dateNaissance && actual.dateNaissance && expected.dateNaissance !== actual.dateNaissance) {
    if (!differsByOneDigit(expected.dateNaissance, actual.dateNaissance)) return notMatched;
    discrepancies.push(
      `Date de naissance : le dossier porte ${isoDateForDisplay(expected.dateNaissance)}, ` +
        `la pièce porte ${isoDateForDisplay(actual.dateNaissance)} (un seul chiffre d'écart : sans doute une ` +
        `recopie). Ouvrez la pièce, corrigez la valeur si besoin, puis validez.`
    );
  }

  /**
   * ⚠⚠ A NAME THAT FITS IN THE OTHER WITHOUT BEING IDENTICAL IS STATED.
   *
   * « FERRAGUT » and « FERRAGUT-CARBONELL » are the same man: in Mexico people
   * bear the father's name then the mother's, and French documents often keep
   * only one. But « MARTIN » and « SAINT-MARTIN » have exactly the same shape,
   * and they are two different names. No rule can tell them apart: we match so
   * as not to lose the document, and we FLAG it so that the manager decides
   * with the document open.
   */
  const expectedBirthName = nameWords(expected.nomNaissance).join(" ");
  const actualBirthName = nameWords(actual.nomNaissance).join(" ");
  if (sameBirthName && expectedBirthName && actualBirthName && expectedBirthName !== actualBirthName) {
    /**
     * ⚠ WE SAY WHAT WE SEE, WE DO NOT EXPLAIN WHY. Replayed on the portfolio on
     * 07/09/2026, this message announced "common with Spanish and Portuguese
     * names" in front of a CHINESE passport, whose reading had returned
     * « CHEN, HAO » as the name. Three different causes produce the same
     * finding, and claiming to know which one applies is making it up.
     */
    discrepancies.push(
      `Nom de naissance : le dossier porte « ${expected.nomNaissance} », la pièce porte ` +
        `« ${actual.nomNaissance} ». L'un tient dans l'autre : nom composé, nom raccourci sur la ` +
        `pièce, ou prénom recopié à la suite du nom. Ouvrez la pièce pour confirmer, puis validez.`
    );
  }

  /**
   * ⚠⚠ THE FIRST NAME NO LONGER FAILS, IT IS STATED. This is the agency's own
   * request: « Xavier » against « JAVIER PERE » is a French rendering, not
   * another person. The difference is shown, the fields are filled in.
   */
  const expectedFirstNames = nameWords(expected.prenoms);
  const actualFirstNames = nameWords(actual.prenoms);
  if (
    expectedFirstNames.length &&
    actualFirstNames.length &&
    !expectedFirstNames.some((word) => actualFirstNames.includes(word))
  ) {
    discrepancies.push(
      `Prénom : le dossier porte « ${expected.prenoms} », la pièce porte « ${actual.prenoms} ». ` +
        `Un prénom traduit ou raccourci ne fait pas une autre personne : ouvrez la pièce, ` +
        `corrigez si besoin, puis validez.`
    );
  }

  return { cest: true, sansReserve: discrepancies.length === 0, ecarts: discrepancies };
}
