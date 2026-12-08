/**
 * "SURNAME, GIVEN NAME": THE FORM PASSPORTS PRINT, WHICH THE READING DOES NOT
 * ALWAYS SPLIT.
 *
 * ⚠⚠ FINDING OF 27/08/2026, FILE 6836. The landlady's Chinese passport prints,
 * under the characters 徐兰:
 *
 *     姓名/Name    XU, LAN
 *
 * The engine returned `nom = "XU, LAN"` and `prenoms = "LANL"`: the whole line
 * in the surname, and a given name with an invented letter. The screen reported
 * "identity document in another person's name" on a perfectly good document.
 *
 * ⚠ IN CHINA, KOREA AND JAPAN THE SURNAME COMES FIRST. The comma is not a
 * layout whim: it is the ICAO 9303 standard separating the surname from the
 * given names. It says exactly where to cut, so the split GUESSES nothing.
 *
 * GP1 confirms it on this file: `owner_last_name = "XU"`,
 * `owner_first_name = "LAN"`.
 *
 * The computation is PURE: no engine call, no paid re-reading. So it also
 * applies to readings already stored, like the agreement on the machine
 * readable zone.
 */

import { isSamePerson } from "../owner-file/owner-identity-cross-check";

/** Single spaces, no duplicates, no leading or trailing space. */
function collapseSpaces(t: string) {
  return t.replace(/\s+/g, " ").trim();
}

/**
 * Splits "SURNAME, GIVEN NAME" when the reading left everything in the surname.
 *
 * Mutates `fields` in place and returns the list of what was corrected, so
 * the screen can SAY it: a silent correction would be one more invented value.
 *
 * ⚠ TOUCHES NOTHING WITHOUT A COMMA. A compound name ("DE LA TOUR") has none;
 * a name with two ("X, Y, Z") is too ambiguous to split, so it is left as is
 * and we do not pretend to know.
 */
export function splitCommaSeparatedName(fields: Record<string, unknown>) {
  const raw = typeof fields.nom === "string" ? fields.nom : null;
  if (!raw) return [];

  const documents = raw.split(",");
  if (documents.length !== 2) return [];

  const name = collapseSpaces(documents[0]);
  const givenNames = collapseSpaces(documents[1]);
  // A comma at the end of the line, or an empty surname: nothing usable.
  if (!name || !givenNames) return [];

  const corrected: string[] = [];

  if (name !== raw) {
    fields.nom = name;
    corrected.push("nom");
  }

  // ⚠ The given name from the "Name" line WINS over the one the reading returned
  // separately: it is read on the document, the other comes from a split
  // that has just failed. On 6836: "LAN" versus "LANL".
  const current = typeof fields.prenoms === "string" ? collapseSpaces(fields.prenoms) : "";
  if (current.toUpperCase() !== givenNames.toUpperCase()) {
    fields.prenoms = givenNames;
    corrected.push("prenoms");
  }

  return corrected;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE USAGE NAME MENTION IN A NAME LABEL: "HADDOUCHE ép. HAMIDI",
 * "ép. GAO", "DURAND née PETIT", "veuve MARTIN".
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * An identity card writes the usage name in one of two ways: on its own line
 * ("NOM D'USAGE : ép. GAO") or attached to the surname ("HADDOUCHE ép. HAMIDI"),
 * depending on the reading. The mention ("ép.", "épouse", "veuve", "née") says
 * what follows it: the usage name for the first three, the BIRTH name for
 * "née" ("DURAND née PETIT": DURAND is the usage name).
 *
 * ⚠⚠ ONE SINGLE SPLIT (rule 13 bis), measured on 15/09/2026 on file 6273:
 * `buildNaturalPersonRecord` already removed the leading mention from the usage
 * name, but `identityReadingInconsistencies` compared the WHOLE label with the
 * machine readable zone and blamed Mrs HADDOUCHE's card: "la bande ne porte
 * nulle part le nom lu (« HADDOUCHE ép. HAMIDI »)". The zone does carry
 * HADDOUCHE, and the record sent to MyNotary was right: only the text was
 * wrong, and it made someone open a good document (rule 31).
 *
 *  - `avant`: what precedes the mention (empty when it starts the label);
 *  - `mention`: the mention as written, or null when the label has none;
 *  - `apres`: what follows the mention (empty without a mention).
 */
export function usageNameMention(raw: string | null | undefined) {
  const t = collapseSpaces(raw ?? "");
  if (!t) return { avant: "", mention: null, apres: "" };
  const m = t.match(/^(.*?)(?:^|\s)(ep\.?|ép\.?|epouse|épouse|veuve|vve\.?|nee|née)\s+(.+)$/i);
  if (!m) return { avant: t, mention: null, apres: "" };
  return { avant: collapseSpaces(m[1] ?? ""), mention: m[2] ?? null, apres: collapseSpaces(m[3] ?? "") };
}

/** The BIRTH name a label carries: before "ép.", after "née", everything without a mention. */
export function birthNameFromNameLabel(raw: string | null | undefined) {
  const m = usageNameMention(raw);
  if (!m.mention) return m.avant;
  return /^n[eé]e$/i.test(m.mention) ? m.apres : m.avant;
}

/**
 * The USAGE name a label carries: after "ép." / "épouse" / "veuve", before
 * "née"; null without a mention (a bare label does not say whether it is a
 * usage name: the line of the card says so).
 */
export function usageNameFromNameLabel(raw: string | null | undefined) {
  const m = usageNameMention(raw);
  if (!m.mention) return null;
  const usageName = /^n[eé]e$/i.test(m.mention) ? m.avant : m.apres;
  return usageName || null;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPARE TWO NAMES BY WHOLE WORDS, NEVER BY SUBSTRING (sixth round,
 * 15/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ "Is the deed on the document?" was decided by substring inclusion
 * (`p.includes(nu(nomActe))`): a short deed name (HU, LE, AN) is contained in
 * almost any misread card name (ARTHUR, LEVEQUE, ROMAN), and a card read MARTINEZ
 * for a deed MARTIN kept precedence. The rule "the card keeps precedence when
 * it carries the deed's name" was then met without the card carrying that
 * name, and the record went out under the misread name without any warning.
 * File 6141 (deed HU, card "YING XI") only escaped it by luck.
 *
 * Here ALL words are kept (nothing is dropped: "DE LA" keeps both words,
 * unlike `significantNameWords`, which removes particles to match people),
 * without accents, upper case, split on anything that is not a letter or a
 * digit.
 */
export function nameWords(raw: string | null | undefined) {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
}

/**
 * Is one name contained WHOLE in the other, word for word? "FONTAINE" in
 * "DE LA FONTAINE", "HADDOUCHE" in "HADDOUCHE EP HAMIDI"; never "HU" in
 * "ARTHUR", nor "MARTIN" in "MARTINEZ". False as soon as either is empty.
 */
export function eitherNameContainsOther(a: string | null | undefined, b: string | null | undefined) {
  const wordsA = nameWords(a);
  const wordsB = nameWords(b);
  if (!wordsA.length || !wordsB.length) return false;
  // The same letters run together ("DELA" read for "DE LA"): the same name.
  if (wordsA.join("") === wordsB.join("")) return true;
  const [shorter, longer] = wordsA.length <= wordsB.length ? [wordsA, wordsB] : [wordsB, wordsA];
  const wordSet = new Set(longer);
  return shorter.every((m) => wordSet.has(m));
}

/**
 * ⚠⚠ ONE WAY ONLY (eleventh round, 16/09/2026): does `container` carry the
 * WHOLE name `contained`, word for word? `eitherNameContainsOther` is
 * symmetric: a card read "FERRAGUT" for a deed "FERRAGUT-CARBONELL" counted as
 * "carrying the deed's name", and the record went to the notary with half the
 * name (file 6094). Here "the card contains the deed" ("DE LA FONTAINE"
 * carries FONTAINE: yes) is told apart from "the deed contains the card"
 * ("FERRAGUT" does not carry FERRAGUT-CARBONELL: no). The same letters run
 * together are still the same name.
 */
export function nameContainsWordForWord(container: string | null | undefined, contained: string | null | undefined) {
  const containerWords = nameWords(container);
  const containedWords = nameWords(contained);
  if (!containerWords.length || !containedWords.length) return false;
  if (containerWords.join("") === containedWords.join("")) return true;
  const wordSet = new Set(containerWords);
  return containedWords.every((m) => wordSet.has(m));
}

/**
 * Do two spellings name the SAME name, word for word, in any order?
 * "Pierre MARTIN" and "MARTIN Pierre": yes; "Jean Pierre MARTIN" and "Pierre
 * MARTIN": no (one more word is another person: father and son in joint
 * ownership). False as soon as either is empty.
 */
export function sameNameWordForWord(a: string | null | undefined, b: string | null | undefined) {
  const wordsA = nameWords(a).sort();
  const wordsB = nameWords(b).sort();
  if (!wordsA.length || wordsA.length !== wordsB.length) return false;
  return wordsA.every((m, i) => m === wordsB[i]);
}

/** The candidate a name designates, or the candidates it could designate. */
type NameMatch<T> = { retenu: T | null; ambigus: T[] };

function matched<T>(candidate: T) {
  const match: NameMatch<T> = { retenu: candidate, ambigus: [] };
  return match;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WHICH OF SEVERAL CANDIDATES THIS NAME DESIGNATES: THE ONLY PERSON
 * MATCHING OF THE SUBMISSION (rule 13 bis).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The couple (the screen, GP1, the names), the owner GP1 knows, the spouse GP1
 * names, a principal's identity card, the "Capacité juridique" line of the
 * screen, the LANDLORD record re-read by the check: all go through here.
 * Written in the sixth round of 15/09/2026 for the capacity lines only (in
 * `mynotary-liens.ts`), moved here in the eighth round because every other
 * matching still used "the first one found".
 *
 * ⚠⚠ WORD FOR WORD FIRST, `isSamePerson` NEXT, AND ONLY WHEN THERE IS A SINGLE
 * CANDIDATE. `isSamePerson` treats two shared words as the same person: between
 * "Jean Pierre MARTIN" and "Pierre MARTIN" (a father and his son in joint
 * ownership, the ordinary inheritance case), the first `find` that matched took
 * one for the other. Replayed on 15/09/2026: the son's wife ("Marie DUPONT",
 * usage name MARTIN) went to the notary MARRIED TO THE FATHER through the three
 * sources of the couple, the son received his father's card, given names and
 * birthplace, and the son's capacity line could declare the father capable. A
 * link their API did not remove (until 21/09/2026), on an invented value.
 *
 *  - `retenu`: the candidate whose name is the same word for word (word order
 *    does not matter), otherwise the ONLY candidate `isSamePerson` recognises;
 *  - `ambigus`: several candidates recognised by `isSamePerson` and none word
 *    for word: nothing is chosen, the caller SAYS so (nothing is declared, to
 *    be settled with the documents open).
 */
export function matchCandidateByName<T>(candidates: T[], nameOf: (c: T) => string, name: string | null | undefined) {
  const noMatch: NameMatch<T> = { retenu: null, ambigus: [] };
  const target = (name ?? "").trim();
  if (!target) return noMatch;
  const exact = candidates.find((c) => sameNameWordForWord(nameOf(c), target));
  if (exact !== undefined) return matched(exact);
  const similar = candidates.filter((c) => {
    const n = (nameOf(c) ?? "").trim();
    return !!n && isSamePerson(n, target);
  });
  if (similar.length === 1) return matched(similar[0]);
  const ambiguous: NameMatch<T> = { retenu: null, ambigus: similar };
  return ambiguous;
}

/**
 * The INDEX of the candidate this name designates in a list of names (the
 * most common form of `matchCandidateByName`): `index` is -1 when nothing is
 * chosen, and `ambigus` then holds the indexes `isSamePerson` recognises
 * (empty when nobody looks alike). An empty name in the list is never chosen.
 */
export function indexMatchedByName(names: Array<string | null | undefined>, name: string | null | undefined) {
  const candidates = names.map((n, index) => ({ index, nom: (n ?? "").trim() })).filter((c) => c.nom !== "");
  const match = matchCandidateByName(candidates, (c) => c.nom, name);
  return { index: match.retenu ? match.retenu.index : -1, ambigus: match.ambigus.map((c) => c.index) };
}
