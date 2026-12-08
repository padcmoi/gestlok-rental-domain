/**
 * THREE READINGS, THREE ANGLES - and the best identity of the three.
 *
 * ⚠⚠ THE AGENCY'S ORDER, 28/08/2026: "do the second reading, and make it
 * reliable, even if it takes a 3rd reading."
 *
 * What existed was not enough, and Mr PELLAN's card (file 6029) showed it:
 * the second reading **re-read the same file with the same engine**. It thus
 * returned the same error, and the report concluded "it does not verify any
 * better than the first". Yet the agency's rule of 27/08 says exactly the
 * opposite: the second reading CHANGES ANGLE - another method, another tool,
 * another orientation.
 *
 * The three angles, in order of cost:
 *
 *   1. the document as uploaded;
 *   2. THE OTHER SIDE, which is in the file and was never used. This is the
 *      real change of angle: on a French card issued before 2021 the
 *      machine-readable zone is on the FRONT, on a 2021 or later card it is on
 *      the BACK. Reading one side only sometimes means looking for a zone
 *      where there is none;
 *   3. the same side rotated, when the first two prove nothing.
 *
 * ⚠ AND WE MERGE, WE DO NOT ONLY PICK. An identity card has two sides and the
 * full civil status is the SUM of both: the front carries the names and the
 * photo, the back the address and often the zone. Taking "the best" and
 * dropping the other lost fields the file had.
 */

import { isSamePerson } from "../owner-file/owner-identity-cross-check";
import { birthNameFromNameLabel } from "./person-name-matching";
import { readMrzName, verifyMrz } from "./mrz-reader";

/**
 * ⚠⚠ THE "NEITHER SURNAME NOR GIVEN NAME" REASON, NAMED so it can be handled
 * apart.
 *
 * It is the only reason that does NOT escalate to the next model tier: one
 * re-reading is enough to know whether this is a back side (which will never
 * carry one) or a failed reading. Insisting on a back side would mean paying
 * to look for a name that is not printed there.
 */
export const NO_NAME_READING_REASON =
  "La lecture ne rend ni nom ni prénom : c'est soit un verso, qui n'en porte pas, " +
  "soit une lecture qui a échoué. Une relecture tranche.";

/** A document reading, as the engine returns it. */
export type IdentityReading = Record<string, unknown> | null | undefined;

/**
 * What a reading is worth, judged on its machine-readable zone alone.
 *
 * ⚠ "corroboree" is not proof: see `verdict-bande-optique-fiable`. It ranks
 * above an inconsistency (it carries usable names) but never above check
 * digits that add up.
 */
const READING_RANKS: Record<string, number> = {
  verifiee: 4,
  corroboree: 3,
  incoherence: 2,
  illisible: 1,
  absente: 0,
};

/** A field that really is an object: what comes from the engine arrives in any state. */
function isRecord(value: unknown): value is Record<string, unknown>;
// Inferred from the body alone, the predicate would only be `value is object`, whose fields cannot be read.
function isRecord(value: unknown) {
  return typeof value === "object" && value !== null;
}

/** The text of a field, or nothing: only what is written is checked. */
function textOrNull(value: unknown) {
  return typeof value === "string" ? value : null;
}

function idCardOf(reading: IdentityReading) {
  const idCard = reading?.cni;
  return isRecord(idCard) ? idCard : null;
}

/** The rank of a reading: the maximum when its check digits add up. */
export function identityReadingRank(reading: IdentityReading) {
  const idCard = idCardOf(reading);
  if (!idCard) return 0;
  const verdict = verifyMrz(textOrNull(idCard.mrz), {
    nom: textOrNull(idCard.nom),
    nomNaissance: textOrNull(idCard.nomNaissance),
    prenoms: textOrNull(idCard.prenoms),
    dateNaissance: textOrNull(idCard.dateNaissance),
    dateExpiration: textOrNull(idCard.dateExpiration),
    sexe: textOrNull(idCard.sexe),
    numeroDocument: textOrNull(idCard.numeroDocument),
  });
  return READING_RANKS[verdict.statut] ?? 0;
}

/** Does this reading carry a zone whose checks add up? */
export function hasProvenMrz(reading: IdentityReading) {
  return identityReadingRank(reading) === READING_RANKS.verifiee;
}

/** The text of a field, reduced so it compares regardless of case. */
function bareLetters(value: unknown) {
  return typeof value === "string"
    ? value
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^A-Za-z]/g, "")
        .toUpperCase()
    : "";
}

/**
 * ⚠⚠ WHAT IS WRONG IN A READING, EVEN WHEN THE ZONE IS GOOD.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * THE AGENCY'S ORDER, 01/09/2026: "back to your max passes in case of a reading
 * problem OR INCONSISTENCY." And on 31/08: "never leave an error without a
 * re-reading from another angle", "whatever the cost".
 *
 * Until then, a zone whose digits added up stopped everything: no re-reading.
 * Yet the zone proves ONLY what it carries - surname, given names, dates,
 * number. It says nothing of the fields the engine filed next to it, and
 * that is where the error happened.
 *
 * ⚠ MEASURED ON 6312, Mrs KEO's card, 01/09/2026: zone "verified", all checks
 * green, and yet `nomNaissance` held a place name, her birth PLACE, while
 * `lieuNaissance` stayed empty. No re-reading was
 * triggered, and the file's box turned RED for a person whose document was
 * there.
 * ═══════════════════════════════════════════════════════════════════════════
 */
export function identityReadingInconsistencies(
  reading: IdentityReading,
  /**
   * ⚠⚠ THE NAMES THE FILE EXPECTS FROM ELSEWHERE - the strongest check, and
   * the only one that catches a reading that is WRONG AND SELF-CONSISTENT.
   *
   * The agency's order of 05/09/2026, answering my "we will not be reliable
   * against a consistent error": "I disagree, because you can cross-check
   * with the other documents, with GP1, with the deed, or other." The agency is
   * right, and I had described this safety net two lines earlier before
   * concluding it did not exist.
   *
   * These are the principals' names as GP1, the deed and the company
   * register give them - for a company, the MANAGER's name, which is the
   * one expected on the card.
   *
   * ⚠ THE COMPARISON IS STRICT, ON PURPOSE. The repository also has
   * `memePersonneAUneLettrePres`, used to ATTACH a document despite a
   * misread character. Using it here would be absurd: "NOVAR" against "NOVAK" is
   * precisely one letter apart, and the tolerant match would HIDE the error
   * instead of raising it. Tolerant to attach, strict to decide a re-reading.
   *
   * ⚠ THESE NAMES ARE NEVER HINTED TO THE MODEL. They only decide whether to
   * re-read, never steer the reading: giving it the expected answer is the
   * best way to have it confirmed on a document that says something else.
   *
   * Missing or empty = check skipped, without complaint.
   */
  expectedNames?: Array<string | null | undefined>
) {
  const idCard = idCardOf(reading);
  if (!idCard) return [];

  const mrzCheck: Record<string, unknown> = isRecord(idCard.controleMrz) ? idCard.controleMrz : {};
  const mrzFields: Record<string, unknown> = isRecord(mrzCheck.champsMrz) ? mrzCheck.champsMrz : {};
  const issues: string[] = [];

  /**
   * ⚠ A BIRTH NAME FOUND NEITHER IN THE ZONE NOR IN THE READ SURNAME, next to
   * an EMPTY BIRTH PLACE: the sign that the two fields were swapped. A card
   * always carries a birth place; seeing it missing while an unknown word
   * fills the name box has no other explanation.
   */
  const birthName = bareLetters(idCard.nomNaissance);
  if (birthName && !bareLetters(idCard.lieuNaissance)) {
    const knownNames = [bareLetters(idCard.nom), bareLetters(mrzFields.nom)].filter(Boolean);
    if (!knownNames.includes(birthName)) {
      issues.push(
        `Le nom de naissance lu (« ${String(idCard.nomNaissance)} ») ne figure ni dans la bande ` +
          `optique ni dans le nom porté par la pièce, et le lieu de naissance est vide : ` +
          `les deux champs ont probablement été intervertis.`
      );
    }
  }

  /**
   * ⚠ THE READ SURNAME AGAINST THE ZONE'S SURNAME. The zone is authoritative:
   * when the two differ, it is not the document that is doubtful, it is the
   * reading.
   *
   * ⚠⚠ THE BIRTH NAME ONLY (15/09/2026). A reading sometimes puts the married
   * name mention in the name box ("HADDOUCHE ép. HAMIDI", file 6273); the
   * zone carries only the birth name. Comparing the whole label accused a
   * good card: "the zone nowhere carries the read name (« HADDOUCHE ép.
   * HAMIDI »)", while the record sent to MyNotary was right. The split is
   * the one of `construireFichePersonne` (`birthNameFromNameLabel`, rule
   * 13 bis).
   */
  const readName = bareLetters(birthNameFromNameLabel(typeof idCard.nom === "string" ? idCard.nom : null) || idCard.nom);
  const mrzName = bareLetters(mrzFields.nom);
  if (readName && mrzName && readName !== mrzName) {
    issues.push(
      `Le nom lu (« ${String(idCard.nom)} ») ne correspond pas à celui de la bande optique ` + `(« ${String(mrzFields.nom)} »).`
    );
  }

  /** ⚠ The birth date, same check: the zone carries it, it decides. */
  const readBirthDate = typeof idCard.dateNaissance === "string" ? idCard.dateNaissance : "";
  const mrzBirthDate = typeof mrzFields.dateNaissance === "string" ? mrzFields.dateNaissance : "";
  if (readBirthDate && mrzBirthDate && readBirthDate !== mrzBirthDate) {
    issues.push(
      `La date de naissance lue (${readBirthDate}) ne correspond pas à celle de la bande ` + `optique (${mrzBirthDate}).`
    );
  }

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE EIGHT IDENTITY CHECKS COME UP THROUGH HERE, AND NOWHERE ELSE.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ WHAT WAS BROKEN, ON 03/09/2026. The server computes these checks on
   * every reading and stores them in `cni.anomaliesIdentite`. No screen and no
   * domain module read that field: they only appeared in the server log,
   * which nobody opens. The checks written that very morning to answer
   * "everything must be automated, without re-reading through Claude Code"
   * were thus invisible to the manager.
   *
   * ⚠ AND THE TWO RULES ABOVE WERE DEAD AT THE SAME TIME. They compare against
   * the zone's content (`controleMrz.champsMrz`), which is no longer set since
   * the zone was suspended. Without this pass-through, the box showed NO
   * identity check at all, and the screen looked healthy.
   *
   * ⚠ This is the "computed, never stored" defect, for the third time in three
   * days: `pagesTotal` on 01/09, the married name on 02/09, this one on 03/09.
   * It shows neither to the compiler, nor to the tests, nor on screen.
   */
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE READING THAT CONTRADICTS ITSELF. The agency's order of 05/09/2026.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The engine writes the `resume` AFTER filling the boxes, IN THE SAME CALL.
   * Both must therefore carry the same name. When they differ, neither the
   * document nor the file is at fault: the engine disagrees with itself, one
   * second apart.
   *
   * ⚠ IT IS THE ONLY CHECK THAT ASKS NOTHING OF ANYONE. No other side, no
   * zone, no outside source, not one token: it runs on what is already there,
   * so it also benefits documents ALREADY paid for.
   *
   * ⚠ MEASURED ON THE CARDS ON THE SERVER on 05/09/2026: it fires on a few of
   * them, without a single false positive. On 6455, the box read "ERIK" while the
   * summary wrote "NOVAR ERLK" - and the read surname, NOVAR, was wrong (the card
   * says NOVAK). Nobody saw it, because nothing was looking.
   *
   * ⚠ ONLY THE FIRST WORD IS COMPARED: the summary often shortens multiple
   * given names, and flagging that would drown the real signal.
   */
  /**
   * ⚠⚠ THE READING THAT RETURNS NOTHING. THE HOLE I HAD LEFT.
   *
   * Measured on 05/09/2026, one hour after writing the checks below and
   * believing them sufficient: rerun on the 6455 card, the reading returned
   * `nom: null`, `prenoms: null`, and "titre de séjour" as summary. NO check
   * fired, for a silly reason: they all compared the read name to something,
   * and there was no read name.
   *
   * **An empty reading does not contradict itself.** Yet it is the worst case:
   * where a wrong reading can still give itself away, an empty one passes for
   * polite silence. And an identity document ALWAYS carries a name.
   *
   * ⚠⚠ BACK SIDE OR FAILED READING? IT CANNOT BE DECIDED WITHOUT LOOKING.
   *
   * The agency's clarification of 05/09/2026: "when I said only the front counts,
   * I did not mean forgetting the back: you must be able to IDENTIFY that it
   * is a back side, but a precise reading is not needed."
   *
   * A back side carries neither surname nor given names in clear: it carries
   * the address, height, authority and dates. A failed reading carries
   * neither surname nor given names either. **The two look exactly alike.**
   *
   * ⚠ I FIRST THOUGHT I COULD TELL THEM APART by the presence of an address or
   * a height. That was wrong, and a test showed it at once: the failed 6455
   * reading carried an address, made up, and would have passed for a back
   * side. And that document holds BOTH sides on one page.
   *
   * ⚠ SO WE RE-READ ONCE, AND THE RE-READING DECIDES. If the higher model finds
   * no more name, it is indeed a back side and we stop there (see
   * `NO_NAME_READING_REASON`: this reason never escalates to the next tier).
   * Cost: one re-reading, once, since the result is then kept.
   */
  if (!bareLetters(idCard.nom) && !bareLetters(idCard.prenoms)) {
    issues.push(NO_NAME_READING_REASON);
  }

  const summary = bareLetters(idCard.resume);
  if (summary) {
    for (const key of ["nom", "prenoms"] as const) {
      const firstWord = bareLetters(textOrNull(idCard[key])?.split(/[\s,]+/)[0]);
      if (firstWord && !summary.includes(firstWord)) {
        issues.push(
          `Le résumé écrit par le moteur (« ${String(idCard.resume)} ») ne porte pas le ` +
            `${key === "nom" ? "nom" : "prénom"} qu'il a lui-même rangé dans la case ` +
            `(« ${String(idCard[key])} ») : la lecture se contredit.`
        );
      }
    }
  }

  /**
   * ⚠⚠ THE ZONE AGAINST THE BOX, EVEN WHEN THE ZONE IS SUSPENDED.
   *
   * The 03/09 rule switched the zone off as PROOF of authenticity, and rightly
   * so. It did not switch off what the zone COPIES: here we do not ask it to
   * validate the document, only to state the same name as the box next to
   * it. When the two differ, the document is not at fault - the READING is.
   * That is the whole distinction.
   *
   * ⚠ The rule above (`mrzFields.nom`) no longer works since the suspension,
   * because it reads `controleMrz.champsMrz`, which is no longer set. This one
   * goes through the shared reader `readMrzName`, which decodes the raw zone
   * and depends on no verdict.
   *
   * ⚠ A ZONE THAT CAN NO LONGER BE DECODED IS ALSO A SIGNAL: measured on the
   * server's cards, it is the symptom of a faulty copy, and a faulty copy
   * goes with a faulty reading.
   */
  if (typeof idCard.mrz === "string" && idCard.mrz.trim() && readName) {
    /**
     * ⚠⚠ THE NAME IS SEARCHED IN THE WHOLE ZONE, not SPLIT out. This is the
     * second version of this check, and the first was wrong.
     *
     * I first called `readMrzName`, which splits the names area. On a
     * passport whose first chevron was copied as an O ("POCHNXU" instead of
     * "P<CHNXU"), the split returns "POCHNXU" and the check fired on a zone
     * that passes all its check digits. Measured: healthy cards wrongly
     * accused, and a repository test broken - the very one that guards
     * against needless spending.
     *
     * The name is therefore searched in the WHOLE zone, prefixes and chevrons
     * removed. "XU" is in "POCHNXU": nothing to report. "NOVAR" is nowhere in
     * "IDFRANOVAK…": the reading disagrees with itself, which is the 6455 case.
     */
    if (!bareLetters(idCard.mrz).includes(readName)) {
      issues.push(
        `La bande optique recopiée ne porte nulle part le nom lu (« ${String(idCard.nom)} ») : ` +
          `le moteur ne s'accorde pas avec lui-même sur cette pièce.`
      );
    }

    /**
     * ⚠⚠ IS THE READ SURNAME ACTUALLY A GIVEN NAME? The case of Mrs KEO's back
     * side (file 6312), measured on 05/09/2026.
     *
     * Her zone reads "KEO<<SOPHEA": the surname BEFORE the double chevron, the
     * given names after. The engine put "SOPHEA" in the SURNAME box and left
     * the given names empty. No check flinched: "SOPHEA" is indeed in the
     * zone, and the summary faithfully repeated it. The card thus came out in
     * the name of a person who does not exist.
     *
     * ⚠ WE DO NOT CORRECT, WE REPORT. "Where the card carries a printed name,
     * that name is authoritative": rewriting the name from the zone would turn
     * back on, as a corrector, what the 03/09 order switched off. We say what
     * we see, the manager decides, and the correction action exists on screen.
     *
     * ⚠ READING IS NOT VERIFYING: no key is recomputed, no authenticity verdict
     * is given. We take the letters written on each side of the double
     * chevron, which `readMrzName` already does, and for this very case (it
     * was added on 04/09 for a back side of the same person).
     */
    const mrzNameParts = readMrzName(idCard.mrz);
    const mrzSurname = bareLetters(mrzNameParts?.nom);
    const mrzGivenNames = (mrzNameParts?.prenoms ?? []).map(bareLetters).filter(Boolean);
    if (
      mrzSurname &&
      mrzSurname !== readName &&
      mrzGivenNames.includes(readName) &&
      // The real surname must be in NO read identity field: otherwise it is a
      // plain swap already visible, not an empty box.
      ![idCard.nom, idCard.nomNaissance, idCard.nomUsage, idCard.prenoms].some((v) => bareLetters(v) === mrzSurname)
    ) {
      issues.push(
        `Le nom lu (« ${String(idCard.nom)} ») est un PRÉNOM dans la bande optique, dont le nom ` +
          `est « ${String(mrzNameParts?.nom)} » : le nom et le prénom ont probablement été intervertis.`
      );
    }
  }

  /**
   * ⚠⚠ THE READ NAME AGAINST WHAT THE FILE EXPECTS. See the parameter's
   * comment: it is the only check that does not depend on the reading itself,
   * so the only one that survives a wrong but consistent reading.
   *
   * ⚠ Everything the document carries as identity (surname, birth name, given
   * names) is compared to each expected name: a card in the birth name while
   * GP1 holds the married name is the SAME person (rule 32), and the expected
   * list already holds both forms.
   */
  const expected = (expectedNames ?? []).map((n) => n?.trim() ?? "").filter(Boolean);
  const readIdentity = [idCard.nom, idCard.nomNaissance, idCard.nomUsage, idCard.prenoms]
    .filter((v) => typeof v === "string")
    .filter((v) => v.trim().length > 0)
    .join(" ");
  if (expected.length && readIdentity && !expected.some((n) => isSamePerson(readIdentity, n))) {
    issues.push(
      `Le nom lu (« ${readIdentity} ») ne correspond à aucun nom attendu du dossier ` +
        `(${expected.join(", ")}) : soit la pièce est celle d'un tiers, soit elle est mal lue.`
    );
  }

  // The field must really be an array, whose content is unknown.
  const anomalies: unknown[] = Array.isArray(idCard.anomaliesIdentite) ? idCard.anomaliesIdentite : [];
  for (const anomaly of anomalies) {
    const message = isRecord(anomaly) ? anomaly.message : null;
    if (typeof message === "string" && message.trim() && !issues.includes(message)) {
      issues.push(message);
    }
  }

  return issues;
}

/**
 * Should one more reading be tried?
 *
 * ⚠ NO when the document is not an identity document.
 * ⚠ NO when the zone is proven AND nothing is wrong beside it.
 *
 * ⚠⚠ BUT YES AS SOON AS AN INCONSISTENCY IS DETECTED, proven zone or not. This
 * is the agency's order of 01/09/2026, and cost is no argument: one more reading
 * is paid once, a wrong identity goes into the mandate.
 */
export function shouldTryAnotherReading(
  reading: IdentityReading,
  /** ⚠ See `identityReadingInconsistencies`: what comes from outside the reading. */
  expectedNames?: Array<string | null | undefined>
) {
  if (!idCardOf(reading)) return false;
  if (identityReadingInconsistencies(reading, expectedNames).length > 0) return true;
  /**
   * ⚠⚠ DO NOT CUT THIS LINE WHEN THE ZONE IS SUSPENDED. I tried on
   * 03/09/2026, to save a reading, and the test "yes also when there is NO
   * zone, which is the front side case" refused it at once. It was right,
   * and here is why:
   *
   * ⚠ WHAT THIS "YES" TRIGGERS IS NOT A RE-READING OF THE SAME IMAGE: it is
   * THE OTHER SIDE. A card has two sides, and the full civil status is the
   * sum of both (the agency's rule 30). The zone is only one reason to look at
   * the back; the married name, birth place and issue dates are others, and
   * those depend on no optical zone.
   *
   * ⚠ THE SAVING WAS ELSEWHERE, and it is done: the three rotations of
   * `meilleureLectureCni` were paid on every card for a result discarded in
   * advance. They now only fire on a truly failing reading.
   */
  return !hasProvenMrz(reading);
}

/** Whether a field holds something, to know which one to keep. */
function isFilled(value: unknown) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

export type IdentityChoice = {
  /** The selected reading, completed with what the others brought. */
  retenue: Record<string, unknown>;
  /** The rank (0 to 3) of the reading whose zone was selected. */
  angleRetenu: number;
  /** What to tell the manager. Never silence. */
  mention: string;
  /** The fields ANOTHER reading brought, for the log. */
  completes: string[];
  /**
   * The identity fields on which TWO READINGS FROM DIFFERENT ANGLES say
   * exactly the same thing.
   *
   * ⚠⚠ IT IS NOT PROOF, AND IT IS NOT NOTHING EITHER (the agency, 31/08/2026:
   * "they are perfect and very legible"). Two sides read separately that give
   * the same name, birth and number corroborate each other: the reading did
   * not go wrong. The screen can then stop treating the document as doubtful,
   * without ever announcing a verified zone.
   *
   * Empty when only one reading exists, or when the sides disagree.
   */
  concordantsEntreFaces: string[];
  /**
   * ⚠ THE FIELDS ONLY ONE READING CARRIES, with no other saying the same.
   *
   * ═══════════════════════════════════════════════════════════════════════
   * ⚠⚠ THIS IS THE COMMON CASE, NOT AN ALERT. The agency's order of 01/09/2026:
   * "keep it discreet, because it will be the norm, it must not clutter the
   * reading". Most fields appear on one side only: the address on the back,
   * the given names on the front. Flagging them loudly would drown what
   * matters.
   * ═══════════════════════════════════════════════════════════════════════
   *
   * ⚠ BUT IT IS NOT NOTHING EITHER, and 6312 showed it: her birth place was put in
   * the birth name by ONE of the three readings. The other two had the field
   * EMPTY - they neither confirmed nor contradicted it. The value entered the
   * result as if it had been corroborated. **An empty field is not approving
   * silence.**
   *
   * The screen uses it for a discreet mark, never for an alert.
   */
  nonRecoupes: string[];
};

/** A reading with where it comes from, as passed by the caller. */
type AngledReading = { lecture: IdentityReading; angle: string; independant?: boolean };

/** The civil status fields that make the identity, compared side by side. */
const IDENTITY_FIELDS = [
  "nom",
  "prenoms",
  "nomNaissance",
  "dateNaissance",
  "lieuNaissance",
  "sexe",
  "numeroDocument",
  "dateExpiration",
] as const;

function comparableForm(value: unknown) {
  if (typeof value !== "string") return null;
  const normalized = value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return normalized.length ? normalized : null;
}

/**
 * The fields on which a SECOND SOURCE confirms the first, word for word.
 *
 * ⚠⚠ AN INDEPENDENT SOURCE IS NEEDED, and only one thing is: THE OTHER SIDE.
 * Re-reading the same side with the same engine returns the same error, and
 * two identical errors prove nothing: that is exactly what Mr PELLAN's card
 * showed, and why the re-reading does not count here. Two PHYSICALLY
 * DIFFERENT sides carrying the same civil status, on the other hand, truly
 * corroborate each other.
 *
 * ⚠ AND IT IS STILL NOT PROOF. It only says the reading did not go wrong,
 * never that the document is authentic. Only the check digits attest, and
 * they alone give "vérifiée".
 */
function fieldsMatchingAcrossSides(readings: AngledReading[]) {
  const idCards = readings.flatMap((r) => {
    const idCard = idCardOf(r.lecture);
    return idCard ? [{ angle: r.angle, independent: !!r.independant, idCard }] : [];
  });
  const first = idCards.find((c) => !c.independent);
  const otherSides = idCards.filter((c) => c.independent);
  if (!first || !otherSides.length) return [];

  const matching: string[] = [];
  for (const key of IDENTITY_FIELDS) {
    const expectedValue = comparableForm(first.idCard[key]);
    if (expectedValue === null) continue;
    // ⚠⚠ ONE OTHER SIDE CONFIRMING IS ENOUGH, all readings need NOT agree.
    //
    // The first version required all THREE readings to agree. But the third
    // is a re-reading of the same side, the noisiest path: on the 6312 cards
    // it differed by one character and dropped the corroboration of fields
    // that both sides gave identically. Corroboration is TWO INDEPENDENT
    // SOURCES saying the same thing; a stuttering re-reading takes nothing
    // away from them.
    if (otherSides.some((c) => comparableForm(c.idCard[key]) === expectedValue)) matching.push(key);
  }
  return matching;
}

/**
 * THE FIELDS ONLY ONE READING CARRIES.
 *
 * ⚠⚠ AN EMPTY FIELD IS NOT A CONFIRMATION. That is the 6312 lesson: a place
 * was put in the birth name by ONE of the three readings, the other two
 * having the field empty. Nothing in the final result set it apart from a
 * value three angles had confirmed.
 *
 * ⚠ Only readings that said something about the field are counted: a silent
 * reading votes neither for nor against.
 */
function uncorroboratedFields(readings: AngledReading[], selected: Record<string, unknown>) {
  const idCards = readings.map((r) => idCardOf(r.lecture)).filter((c) => !!c);
  if (idCards.length < 2) return [];

  const lone: string[] = [];
  for (const key of IDENTITY_FIELDS) {
    const value = comparableForm(selected[key]);
    if (value === null) continue;
    // How many readings carry THIS value? Silent ones do not count.
    const holders = idCards.filter((c) => comparableForm(c[key]) === value).length;
    if (holders <= 1) lone.push(key);
  }
  return lone;
}

/**
 * Picks and completes, from all the readings made.
 *
 * `angles` describes where each reading comes from, in order: "the document",
 * "the other side", "rotated". The first is always the reference:
 * ⚠ on equal proof, IT STAYS. Replacing without proof trades a known error for
 * an unknown one (BOISSIER lesson: on a front side without a zone, a zone
 * invented by a re-reading passed for progress).
 */
export function pickBestIdentity(
  readings: Array<{
    lecture: IdentityReading;
    angle: string;
    /**
     * ⚠ TRUE FOR THE OTHER SIDE, AND FOR IT ONLY. It is the only reading on a
     * physically different medium: it can therefore confirm the first. A
     * re-reading of the same side cannot.
     */
    independant?: boolean;
  }>
) {
  const usable = readings.filter((r) => !!idCardOf(r.lecture));
  if (!usable.length) return null;

  const first = usable[0];
  let best = first;
  let bestRank = identityReadingRank(first.lecture);
  for (const candidate of usable.slice(1)) {
    const rank = identityReadingRank(candidate.lecture);
    // ⚠ STRICTLY GREATER: a tie leaves the first in place.
    if (rank > bestRank) {
      best = candidate;
      bestRank = rank;
    }
  }

  // The selected record, copied: a kept reading is never modified.
  const copy: unknown = JSON.parse(JSON.stringify(best.lecture));
  const selected: Record<string, unknown> = isRecord(copy) ? copy : {};
  const selectedIdCard = idCardOf(selected)!;

  // ⚠ THE GAPS ARE FILLED with what the other sides saw. A card has two sides:
  // the address is often on the back, the names on the front. What is already
  // filled is NEVER overwritten: the selected side is authoritative on what it
  // carries.
  const completedFields: string[] = [];
  for (const other of usable) {
    if (other === best) continue;
    const otherIdCard = idCardOf(other.lecture);
    if (!otherIdCard) continue;
    for (const [key, value] of Object.entries(otherIdCard)) {
      // The zone and the verdict belong to the selected side: mixing them
      // would produce a verdict that is not about the zone displayed.
      if (key === "mrz" || key === "controleMrz") continue;
      if (!isFilled(selectedIdCard[key]) && isFilled(value)) {
        selectedIdCard[key] = value;
        completedFields.push(`${key} (${other.angle})`);
      }
    }
  }

  const readingCount = usable.length;
  const matchingAcrossSides = hasProvenMrz(selected) ? [] : fieldsMatchingAcrossSides(usable);
  const completedSuffix = completedFields.length ? ` Champs complétés par une autre face : ${completedFields.join(", ")}.` : "";

  let mention: string;
  if (hasProvenMrz(selected)) {
    mention =
      `${readingCount} lecture(s) faite(s) : celle de « ${best.angle} » passe ses ` +
      `chiffres de contrôle, c'est elle qui est retenue.${completedSuffix}`;
  } else if (matchingAcrossSides.length >= 3) {
    // ⚠ WE SAY WHAT WE HAVE, AND NOTHING MORE. The zone proves nothing, but two
    // sides read separately giving the same civil status did not go wrong
    // together. Announcing "check by eye" on a card whose two sides agree sent
    // the manager to re-enter an identity already corroborated (the agency's
    // finding of 31/08/2026).
    mention =
      `${readingCount} lectures faites sous des angles différents (${usable
        .map((r) => r.angle)
        .join(", ")}) : aucune bande ne passe ses chiffres de contrôle, mais les ` +
      `faces donnent la MÊME identité sur ${matchingAcrossSides.length} champs ` +
      `(${matchingAcrossSides.join(", ")}). L'identité se recoupe ; la bande, elle, ` +
      `n'atteste rien.${completedSuffix}`;
  } else {
    mention =
      `${readingCount} lecture(s) faite(s) sous des angles différents (${usable
        .map((r) => r.angle)
        .join(", ")}) : AUCUNE ne passe ses chiffres de contrôle. La pièce est à ` +
      `ouvrir et à vérifier à l'oeil.${completedSuffix}`;
  }

  return {
    retenue: selected,
    angleRetenu: bestRank,
    mention,
    completes: completedFields,
    concordantsEntreFaces: matchingAcrossSides,
    // ⚠ Discreet by nature: the common case, not an alert.
    nonRecoupes: uncorroboratedFields(usable, selectedIdCard),
  } satisfies IdentityChoice;
}
