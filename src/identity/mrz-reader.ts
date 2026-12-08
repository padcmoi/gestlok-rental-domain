/**
 * THE MACHINE-READABLE ZONE READER, SHARED BY EVERY APPLICATION.
 *
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ ONE READER ONLY, BY ORDER (the agency, 31/08/2026)
 *
 * "Use shared readers so that a change made for one applies to all."
 *
 * There used to be TWO readers, and they drifted apart unnoticed (birth date
 * positions on a pre-2021 French ID card, shape confusions such as "O" for "0"
 * as on Mr PELLAN's card "57091O", miscounted chevrons, consistency fallback on
 * a CLEAN band). This file merges the best of both: any fix made here applies
 * to the whole application.
 *
 * ═════════════════════════════════════════════════════════════════════════
 * WHAT THIS MODULE DOES
 *
 * 100% internal and free: the chevron lines carry official CHECK DIGITS
 * (ICAO 9303, weights 7-3-1) that validate the document and cross-check it
 * against the fields read by eye.
 *
 * Three formats:
 *   - passport (TD3): 2 lines of 44;
 *   - 2021+ ID card and residence permits (TD1): 3 lines of 30;
 *   - pre-2021 French ID card: 2 lines of 36.
 *
 * ⚠⚠ A BAND THAT FAILS ITS CHECKS INDICTS THE READING, NOT THE DOCUMENT.
 * Measured on 31/08/2026 over everything read: almost no document had a band
 * of the normative length, and each remaining alert came from ONE miscopied
 * character. Those documents were all fine.
 */

export type MrzCheck = { libelle: string; ok: boolean };

export type MrzVerdict = {
  /**
   * ⚠⚠ "VERIFIEE" IS USED ONLY FOR A PROOF, the agency's decision of 27/08/2026:
   * "I don't want lenient, I want reliable".
   *
   * A band whose CHECK DIGITS failed used to be declared "verified" merely
   * because the values read by eye were found in it. That only proves the
   * reading is consistent WITH ITSELF, which an invented identity always is.
   * That is the trap of the 6273 passport.
   *
   * "corroboree" names this case for what it is: the reading holds together,
   * nothing attests it.
   */
  statut: "verifiee" | "corroboree" | "incoherence" | "illisible" | "absente";
  /**
   * WHY the check does not succeed (the agency, 22/07/2026): abnormal line lengths,
   * wrong check digits, fields not found. Shown as is to the manager: a verdict
   * without a reason sends them searching blindly.
   */
  motif?: string;
  /**
   * "checksums": official check digits recomputed and correct.
   * "concordance": copy too noisy for the check digits, but every extracted
   * field is found in the zone.
   */
  mode?: "checksums" | "concordance";
  /**
   * A shape confusion ("O" read for "0") was fixed in a zone that can only be
   * numeric, and the checks then pass.
   */
  bandeReparee?: boolean;
  /**
   * Filler chevrons were recounted to bring a line back to its normative
   * length, and a failing check digit then passed.
   */
  bandeRealignee?: boolean;
  /**
   * ⚠ The visual reading put the given name in the surname and vice versa, and
   * the band shows it. Reported separately so that `reconcileWithMrz` puts them
   * back in order: fixing one without the other would write the same value in
   * both fields.
   */
  nomsInverses?: boolean;
  controles: MrzCheck[];
  /**
   * Fields CERTIFIED by the check digits. They FILL what the document did not
   * provide and ALIGN the visual zone on the band.
   */
  champsMrz?: {
    dateNaissance: string | null;
    dateExpiration: string | null;
    sexe: string | null;
    numeroDocument: string | null;
    /** Surname as printed in the band (BIRTH name). */
    nom: string | null;
    /**
     * First given name only: the next ones are often truncated by the band width.
     * This is the SAFE field, the one `fillBlanksFromMrz` puts in an empty cell.
     */
    premierPrenom: string | null;
    /**
     * ALL the words of the given names zone, in order. The last one may be
     * truncated: `reconcileWithMrz` applies the prefix rule.
     */
    prenomsZone: string[] | null;
  };
};

const CHAR_VALUES: Record<string, number> = {};
"0123456789".split("").forEach((c, i) => (CHAR_VALUES[c] = i));
"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").forEach((c, i) => (CHAR_VALUES[c] = 10 + i));
CHAR_VALUES["<"] = 0;

function checkDigit(text: string) {
  const weights = [7, 3, 1] as const;
  let sum = 0;
  for (let i = 0; i < text.length; i++) {
    sum += (CHAR_VALUES[text[i]] ?? 0) * (weights[i % 3] as number);
  }
  return sum % 10;
}

function checkDigitMatches(zone: string, digit: string | undefined) {
  if (!digit || !/\d/.test(digit)) return false;
  return checkDigit(zone) === Number(digit);
}

/** YYYY-MM-DD → YYMMDD (MRZ format). */
function dateToMrz(date: string | null | undefined) {
  const m = (date ?? "").match(/^(\d{2})(\d{2})-(\d{2})-(\d{2})$/);
  return m ? `${m[2]}${m[3]}${m[4]}` : null;
}

function normalizeMrzName(name: string | null | undefined) {
  return (name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, ""); // apostrophes, spaces, hyphens → nothing (MRZ convention)
}

/**
 * Cleans the copied band and splits it back into lines.
 *
 * Three real-world traps:
 *  - the separator sometimes arrives SPELLED OUT (a backslash followed by n):
 *    otherwise everything ends up on one line and no format is recognised;
 *  - stray spaces and apostrophes are added by the copy;
 *  - the band may arrive in one piece, with no separator at all.
 *
 * ⚠⚠ A BAND COPIED AS ONE BLOCK IS NOT AN UNREADABLE BAND. The agency on
 * 28/08/2026: "I really don't see what can confuse you, they are perfectly
 * readable". Mr PELLAN's card is perfectly clean; the engine had copied its
 * zone without the line break.
 *
 * ⚠ We only split on a length that leaves no doubt: 72, 88 or 90. Any other
 * length stays as is, a guessed cut would produce imaginary check digits.
 */
/**
 * WHERE THE NAMES ZONE STARTS, in its "SURNAME<<GIVENNAMES" form.
 *
 * ⚠ This is the most reliable landmark of a band, because it depends NEITHER
 * on the length NOR on the number of lines, the two things automated copying
 * damages. A double chevron between two blocks of letters only appears there.
 */
function namesZoneStart(text: string) {
  return text.search(/[A-Z]{2,}<<[A-Z]/);
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * READ THE NAME WRITTEN IN THE BAND. NOTHING CHECKED, NOTHING VALIDATED.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE DISTINCTION COMES FROM THE AGENCY, 04/09/2026, looking at the back of
 * Mrs KEO's card classified "identity document of another person": "even if I
 * asked you to stop verifying the MRZ, READING that it is KEO SOPHEA's name is
 * not hard."
 *
 * The agency is right, and the two acts are unrelated:
 *
 *   VERIFYING a band means recomputing its check digits to derive a proof of
 *   authenticity. That is what is suspended, because character copying is too
 *   fragile for a failure to indict the document.
 *
 *   READING the name means taking the letters before the double chevron. No
 *   computation, no verdict, no check digit: just what is written.
 *
 * ⚠ WHAT IT IS FOR, AND ITS ONLY USE. The BACK of a card carries no plain
 * name: no "NOM", no "Prénoms", only height, address, dates and the band.
 * Without this reading, a perfectly valid side has no identity to compare,
 * and the module files it among documents foreign to the case. That is what
 * the agency was looking at.
 *
 * ⚠ IT NEVER CORRECTS A VISUAL READING. Where the card has a printed name,
 * that name prevails: otherwise the band would revive what the 03/09 order
 * switched off.
 *
 * ⚠⚠ IT READS AT THE STANDARD'S POSITIONS, THROUGH THE SAME READER AS
 * `verifyMrz` (rule 13 bis), the fix of 15/09/2026. Until then it looked for
 * "the first double chevron between two blocks of letters". But on a pre-2021
 * French card (two lines of 36, most cards in circulation) the surname is on
 * line 1 FOLLOWED by filler chevrons, and it is the GIVEN NAMES of line 2 that
 * carry the double chevron: Hugo BRUNET's band (6587) gave surname "HUGO",
 * given names "GILBERT", Mr PELLAN's (6029) surname "GREGOIRE", while
 * `verifyMrz` knew the format and read BRUNET. Two readers of the same band
 * diverging: the 6587 sending told the manager "the card read has «BRUNET» as
 * surname, the deed says BRUNET: open the card", a misread band presented as
 * a doubtful document (rule 31, Mr PELLAN's very case).
 *
 * `format` tells where the reading comes from: a recognised format (the
 * standard's positions, chevrons realigned by it), or null for the only
 * fallback left: a names line ALONE, with no header nor digit ("KEO<<SOPHEA").
 * A band carrying digits without a recognised format gives NOTHING: we do not
 * guess a name in a copy we cannot split.
 *
 * Returns null when the names zone is not found, or when it has no given name
 * after its double chevron ("HU<YING<XI<ELISE", a lost chevron): a name that
 * would be the whole line is worth less than no name.
 */
export function readMrzName(rawMrz: string | null | undefined) {
  type MrzName = { nom: string; prenoms: string[]; format: MrzFormat | null };
  if (typeof rawMrz !== "string" || !rawMrz.trim()) return null;
  const rawLines = cleanMrz(rawMrz);
  const format = bandFormat(rawLines);
  if (format) {
    // Miscounted chevrons are restored by the standard (a check digit that
    // passes), never by guesswork: see `realignMrzLines`.
    const parsed = nameAndGivenNamesOfZone(namesZoneOf(format, realignMrzLines(format, rawLines)));
    const name: MrzName | null = parsed ? { ...parsed, format } : null;
    return name;
  }
  // The fallback: a names line alone. Digits without a recognised format are a
  // band we cannot split: nothing.
  const text = rawMrz.toUpperCase().replace(/[^A-Z0-9<]/g, "");
  if (/\d/.test(text)) return null;
  const start = namesZoneStart(text);
  if (start === -1) return null;
  const parsed = nameAndGivenNamesOfZone(text.slice(start));
  const name: MrzName | null = parsed ? { ...parsed, format: null } : null;
  return name;
}

/**
 * "HADDOUCHE<<SAMIRA<KARIMA<<<" → surname "HADDOUCHE", given names [SAMIRA, KARIMA].
 * Digits slipped into the zone by a shifted copy are not letters of a name:
 * they are dropped. Without a given name after the double chevron, nothing:
 * the zone lacks its separator, we do not guess where the surname ends.
 *
 * ⚠ The given names are EVERYTHING after the first double chevron, separated
 * by ONE OR MORE chevrons: on a pre-2021 French card (TD2), line 2 separates
 * them by a double chevron ("HUGO<<GILBERT", the 6587), and cutting at the
 * next double chevron only returned the first one (15/09/2026).
 */
function nameAndGivenNamesOfZone(zone: string | null) {
  if (!zone) return null;
  const cut = zone.indexOf("<<");
  const before = cut === -1 ? zone : zone.slice(0, cut);
  const after = cut === -1 ? "" : zone.slice(cut + 2);
  const name = before
    .replace(/[^A-Z<]/g, "")
    .replace(/</g, " ")
    .trim();
  // ⚠ At least two letters: a single one would be copy noise, and a wrong name
  // is worth less than no name at all.
  if (name.length < 2) return null;
  const givenNames = after
    .split(/<+/)
    .map((p) => p.replace(/[^A-Z]/g, "").trim())
    .filter((p) => p.length >= 2);
  if (!givenNames.length) return null;
  return { nom: name, prenoms: givenNames };
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * WHICH OF THESE BIRTH DATES DOES THE BAND VALIDATE THROUGH ITS CHECK DIGIT?
 * The agency's rule 31: realign before checking, and never take the first one.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ MEASURED ON THE 6963 ON 15/09/2026: two readings of the SAME card (front,
 * then back) give two birth dates, 1986-03-14 and 1996-03-14. The copied band
 * carries "9603149": 960314 followed by its check digit 9
 * (9·7 + 6·3 + 0·1 + 3·7 + 1·3 + 4·1 = 109 → 9); 860314 would give 2. The
 * band settles on 1996, yet the manager's record went out with 1986, the
 * first reading at hand.
 *
 * No authenticity verdict here: only ONE digit is recomputed, the date's, over
 * the six characters before it, to decide between values already read.
 * Returns the first candidate date the band validates, null if none (band
 * missing, unreadable, or no candidate in it).
 */
export function mrzConfirmedBirthDate(rawMrz: string | null | undefined, candidates: Array<string | null | undefined>) {
  if (typeof rawMrz !== "string" || !rawMrz.trim()) return null;
  const band = rawMrz.toUpperCase().replace(/[^A-Z0-9<]/g, "");
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const asMrz = dateToMrz(candidate);
    if (!asMrz) continue;
    let from = 0;
    while (from < band.length) {
      const i = band.indexOf(asMrz, from);
      if (i === -1) break;
      const key = band[i + asMrz.length];
      if (key !== undefined && checkDigitMatches(asMrz, key)) return candidate;
      from = i + 1;
    }
  }
  return null;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE EXPIRY DATE CARRIED BY THE BAND, VALIDATED BY ITS CHECK DIGIT
 * (eighth round of 15/09/2026, rule zero on "expired document").
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The second angle of "the document has expired": the visual reading gives an
 * expiry date, the band carries one AT THE STANDARD'S POSITIONS (TD1: line 2,
 * characters 9 to 14 and its check digit; TD3: line 2, characters 22 to 27
 * and its check digit; a pre-2021 ID card (TD2) has none). On the 6141 the
 * reading said "expires on 2022-04-26" and the band carries 320425
 * (25/04/2032): the document is valid, the reading was wrong, and the sending
 * said "expired" on that reading alone.
 *
 * No authenticity verdict: only ONE digit is recomputed, the date's. Returns
 * the date as YYYY-MM-DD, null if the band is missing, of a format without
 * expiry, or if the check digit does not match.
 */
export function mrzConfirmedExpiryDate(rawMrz: string | null | undefined) {
  return readMrzExpiry(rawMrz)?.date ?? null;
}

/**
 * The same date, WITH its six digits as the band carries them ("YYMMDD").
 *
 * ⚠⚠ THE BAND DOES NOT CARRY THE CENTURY (eleventh round, 16/09/2026): the
 * same six digits read as 19YY or 20YY, and `date` always picks 20xx
 * ("future" pivot). On the 6094 the reading gave an expiry date in the last
 * century and the band carried the same six digits: the SAME date, yet the
 * sending wrote that the optical band put it in this century and that "the
 * document is probably valid", a reassurance made up by the guessed century.
 * Whoever compares a read date with the band compares `aammjj`, never `date`
 * alone.
 */
export function readMrzExpiry(rawMrz: string | null | undefined) {
  if (typeof rawMrz !== "string" || !rawMrz.trim()) return null;
  const rawLines = cleanMrz(rawMrz);
  const format = bandFormat(rawLines);
  if (!format || format === "TD2") return null;
  const lines = realignMrzLines(format, rawLines);
  const l2 = (lines[1] ?? "").padEnd(format === "TD1" ? 30 : 44, "<");
  const [start, end] = format === "TD1" ? [8, 14] : [21, 27];
  const date = l2.slice(start, end);
  const key = l2[end];
  if (!/^\d{6}$/.test(date) || key === undefined || !checkDigitMatches(date, key)) return null;
  const iso = mrzToDate(date, "futur");
  return iso ? { aammjj: date, date: iso } : null;
}

/**
 * ⚠⚠ DOES THIS DOUBLE CHEVRON REALLY OPEN THE LAST LINE OF A TD1?
 *
 * The "SURNAME<<GIVENNAMES" pattern alone is not enough, as the test of
 * Mr PELLAN's card showed: on a PRE-2021 French card the given names of the
 * second line also carry a double chevron ("GREGOIRE<<HENR"), in the middle
 * of the band. Taken for a TD1 names line, it made a pre-2021 card split like
 * a 2021 card.
 *
 * What tells them apart: the third line of a TD1 contains ONLY letters and
 * filler chevrons, up to the end. On a pre-2021 card the birth date and the
 * check digits follow the given names, hence DIGITS.
 */
function isNamesLine(text: string, start: number) {
  return start !== -1 && !/\d/.test(text.slice(start));
}

/**
 * WHERE THE FIRST LINE OF A TD1 ENDS, when the first two are stuck together.
 *
 * ⚠⚠ CUTTING IN THE MIDDLE DOES NOT WORK, as the husband's card (file 6141)
 * showed: its first line had one chevron too many, so the half fell one
 * character too far, the birth date lost its first digit, and every check
 * digit became wrong. The band went from "wrong name" to "unreadable", which
 * is no progress.
 *
 * The landmark comes from the standard: line 1 ends with filler chevrons, and
 * line 2 opens with the BIRTH DATE, six digits. The cut is therefore at the
 * first digit following a chevron, once past the header and document number.
 *
 * Returns -1 when this landmark is not found: we do not cut at random.
 */
function td1FirstLineEnd(head: string) {
  const AFTER_HEADER_AND_NUMBER = 13;
  const m = /<\d/.exec(head.slice(AFTER_HEADER_AND_NUMBER));
  return m ? AFTER_HEADER_AND_NUMBER + m.index + 1 : -1;
}

/**
 * ⚠⚠ WHICH FORMAT, FROM THE STRUCTURE AND NOT FROM THE LENGTH.
 *
 * Measured on 03/09/2026 on the two cards of file 6141, both French cards from
 * 2021 onwards (TD1, 3 lines of 30):
 *
 *   - the wife's arrived as one 88-character block, because the copy had
 *     swallowed two chevrons. 88 was treated as a PASSPORT and split 2 × 44;
 *   - the husband's arrived as 2 lines starting with "ID", because the copy
 *     had lost a line break. Two "ID" lines were treated as a PRE-2021 card,
 *     where the surname is on the first line.
 *
 * In both cases the reader looked for the name where it is not, and found the
 * document NUMBER: the screen showed "AGGLFVMN8" as the surname, and the
 * manager saw an alert on a perfect card.
 *
 * Two landmarks that do not lie:
 *   1. the FIRST CHARACTER: "P" for a passport, "I" for an ID card or a
 *      residence permit. It is printed, not inferred;
 *   2. the POSITION OF THE NAMES ZONE: in TD1 it is on the LAST line, in TD2
 *      and TD3 on the FIRST.
 *
 * A card whose names are in the last third is therefore a TD1, whatever the
 * length of the copy.
 */
function formatFromStructure(text: string) {
  if (text.startsWith("P")) return "TD3";
  if (!text.startsWith("I")) return null;
  const names = namesZoneStart(text);
  if (names === -1) return null;
  // In TD2, the names start right after "ID" + country, hence very early.
  if (names <= 8) return "TD2";
  // In TD1, they open the LAST line: after them, no more digits.
  return names >= text.length / 2 && isNamesLine(text, names) ? "TD1" : null;
}

function cleanMrz(raw: string) {
  const normalized = raw
    .replace(/\\+[rn]/g, "\n")
    .replace(/\r/g, "\n")
    .toUpperCase();
  const lines = normalized
    .split(/\n+/)
    .map((l) => l.replace(/[^A-Z0-9<]/g, ""))
    .filter((l) => l.length >= 25);

  const splitInto = (single: string, size: number, count: number) =>
    Array.from({ length: count }, (_, i) => single.slice(i * size, (i + 1) * size)).filter((l) => l.length > 0);

  /**
   * ⚠ TWO LINES WHOSE FIRST IS FAR TOO LONG: these are the first two lines of a
   * TD1 stuck together, with the third one apart. That is the husband's card
   * (63 then 33 characters, instead of 30, 30, 30). Without this split, the
   * format is read as a pre-2021 card.
   */
  if (
    lines.length === 2 &&
    (lines[0] ?? "").length > 44 &&
    isNamesLine(lines[1] ?? "", namesZoneStart(lines[1] ?? "")) &&
    namesZoneStart(lines[1] ?? "") === 0
  ) {
    const head = lines[0];
    const names = lines[1];
    const cutIndex = td1FirstLineEnd(head);
    if (cutIndex > 0) return [head.slice(0, cutIndex), head.slice(cutIndex), names];
  }

  if (lines.length !== 1) return lines;

  const single = lines[0];
  if (!single) return lines;

  /**
   * ⚠⚠ STRUCTURE COMES BEFORE LENGTH. A copied band almost never has its
   * normative length: almost none of the documents read had it. Splitting on
   * a character count is therefore a lottery.
   */
  const format = formatFromStructure(single);
  if (format === "TD1") {
    // The names open the last line: the split is anchored on them, and the
    // realignment then brings each line back to its length.
    const names = namesZoneStart(single);
    const head = single.slice(0, names);
    // ⚠ Same landmark as above: line 2 opens with the birth date.
    const cutIndex = td1FirstLineEnd(head);
    if (cutIndex > 0) {
      return [head.slice(0, cutIndex), head.slice(cutIndex), single.slice(names)];
    }
  }
  if (format === "TD3") return splitInto(single, 44, 2);
  if (format === "TD2") return splitInto(single, 36, 2);

  // The structure said nothing certain: fall back on the normative lengths,
  // which remain right when the copy is clean.
  if (single.length === 90) return splitInto(single, 30, 3); // 2021+ ID card / residence permit
  if (single.length === 88) return splitInto(single, 44, 2); // passport
  if (single.length === 72) return splitInto(single, 36, 2); // pre-2021 ID card
  return lines;
}

type IdCardFields = {
  nom?: string | null;
  nomNaissance?: string | null;
  prenoms?: string | null;
  dateNaissance?: string | null;
  dateExpiration?: string | null;
  sexe?: string | null;
  numeroDocument?: string | null;
};

/* ═════════════════════ The three layouts of the standard ══════════════════ */

export type MrzFormat = "TD1" | "TD2" | "TD3";
const LINE_LENGTH: Record<MrzFormat, number> = { TD1: 30, TD2: 36, TD3: 44 };

function bandFormat(lines: string[]) {
  if (lines.length === 3) return "TD1";
  if (lines.length === 2 && (lines[0] ?? "").startsWith("P")) return "TD3";
  if (lines.length === 2 && (lines[0] ?? "").startsWith("ID")) return "TD2";
  return null;
}

/**
 * THE NAMES ZONE OF A BAND, REBUILT AS "SURNAME<<GIVENNAMES", at the
 * standard's positions for each format:
 *   - passport (TD3): line 1 after "P<FRA";
 *   - 2021+ ID card and residence permit (TD1): the whole of line 3;
 *   - pre-2021 French ID card (TD2): the SURNAME is on line 1 (characters 6
 *     to 30, before the filler chevrons and the department), the GIVEN NAMES
 *     on line 2 (14 to 27, after the number and its check digit). We rebuild
 *     the usual format, otherwise a French card band never gives a given name.
 *
 * ⚠⚠ ONE READER ONLY (rule 13 bis): `verifyMrz` and `readMrzName` both go
 * through here since 15/09/2026. Until then, the latter looked for the double
 * chevron by guesswork and read the GIVEN NAME as the surname on every
 * pre-2021 card (see its note).
 *
 * ⚠ THE SURNAME FILLER CHEVRONS (TD2) ARE STRIPPED BEFORE REBUILDING. On
 * line 1 the surname is FOLLOWED by chevrons up to the department ("BRUNET
 * followed by nineteen chevrons"): rebuilt as is, the zone's first double
 * chevron fell in that filler, and any reader cutting at the first "<<"
 * (surname, then given names) found EMPTY given names: Hugo BRUNET's band
 * (6587) and Mr PELLAN's (6029) gave no name (measured on 15/09/2026, second
 * round). A single chevron inside the surname ("DE<LA") stays: it is a space.
 */
function namesZoneOf(format: MrzFormat, lines: string[]) {
  if (format === "TD3") return (lines[0] ?? "").slice(5);
  if (format === "TD1") return lines[2] ?? null;
  const l1 = (lines[0] ?? "").padEnd(36, "<");
  const l2 = (lines[1] ?? "").padEnd(36, "<");
  return `${l1.slice(5, 30).replace(/<+$/, "")}<<${l2.slice(13, 27)}`;
}

/**
 * The official check digits carried by ONE given line.
 *
 * Each line is checked on its own: this allows realigning line by line
 * without trying every combination. A line without checks (the names line)
 * returns an empty list, and nothing can then prove its alignment.
 *
 * ⚠⚠ POSITIONS OF THE PRE-2021 FRENCH ID CARD (verified on a real card,
 * the agency 22/07/2026): line 2 = number (1-12), its check digit (13), GIVEN
 * NAMES (14-27), birth date (28-33), its check digit (34), sex (35), composite
 * check digit (36). The owner module read the birth date at 14-19, in the
 * middle of the given names: it took "EAN<BA" for a date and expected a digit
 * where there is a letter. No French card could pass this check.
 */
function lineChecks(format: MrzFormat, index: number, line: string) {
  const l = line.padEnd(LINE_LENGTH[format], "<");
  // ⚠ THE COMPOSITE CHECK DIGIT IS NOT HERE: it spans several lines for two of
  // the three formats, so it is computed separately (see `compositeDigit`).
  // Putting it here would compute it twice, and they would diverge one day.
  if (format === "TD3" && index === 1) {
    return [
      { libelle: "N° de document", ok: checkDigitMatches(l.slice(0, 9), l[9]) },
      { libelle: "Date de naissance", ok: checkDigitMatches(l.slice(13, 19), l[19]) },
      { libelle: "Date d'expiration", ok: checkDigitMatches(l.slice(21, 27), l[27]) },
    ];
  }
  if (format === "TD1" && index === 0) {
    return [{ libelle: "N° de document", ok: checkDigitMatches(l.slice(5, 14), l[14]) }];
  }
  if (format === "TD1" && index === 1) {
    return [
      { libelle: "Date de naissance", ok: checkDigitMatches(l.slice(0, 6), l[6]) },
      { libelle: "Date d'expiration", ok: checkDigitMatches(l.slice(8, 14), l[14]) },
    ];
  }
  if (format === "TD2" && index === 1) {
    return [
      { libelle: "N° de document", ok: checkDigitMatches(l.slice(0, 12), l[12]) },
      { libelle: "Date de naissance", ok: checkDigitMatches(l.slice(27, 33), l[33]) },
    ];
  }
  return [];
}

/* ═════════ Repairing shape confusions ("O" for "0") ═══════ */

/**
 * A band is read from a photo: the reader regularly confuses characters that
 * look alike. Real cases: "O304155" instead of "0304155" (BOISSIER,
 * 24/07/2026), and "57091O" instead of "570910" (PELLAN, 28/08/2026), a letter
 * O for a zero, and the whole card became unverifiable.
 *
 * ⚠ ONLY POSITIONS THAT CAN ONLY BE NUMERIC ARE TOUCHED, and the repair is
 * kept ONLY if the official check digits then match. No error can be
 * introduced: the standard itself validates the fix.
 */
const LETTER_TO_DIGIT: Record<string, string> = {
  O: "0",
  D: "0",
  Q: "0",
  I: "1",
  L: "1",
  Z: "2",
  S: "5",
  B: "8",
  G: "6",
  T: "7",
};

/** Positions that can only be numeric, per format. */
const NUMERIC_POSITIONS: Record<MrzFormat, Array<[line: number, start: number, end: number]>> = {
  TD1: [
    [0, 14, 15], // document number check digit
    [1, 0, 7], // birth + its check digit
    [1, 8, 15], // expiry + its check digit
    [1, 29, 30], // composite check digit
  ],
  TD3: [
    [1, 9, 10], // document number check digit
    [1, 13, 20], // birth + its check digit
    [1, 21, 28], // expiry + its check digit
    [1, 42, 44], // personal number check digit + composite check digit
  ],
  TD2: [
    [1, 12, 13], // document number check digit
    [1, 27, 34], // birth + its check digit
    [1, 35, 36], // composite check digit
  ],
};

function repairNumericZones(lines: string[], format: MrzFormat) {
  const repaired = [...lines];
  let touched = false;
  for (const [line, start, end] of NUMERIC_POSITIONS[format] ?? []) {
    const current = repaired[line];
    if (!current) continue;
    const chars = current.split("");
    for (let i = start; i < Math.min(end, chars.length); i++) {
      const replacement = LETTER_TO_DIGIT[chars[i] ?? ""];
      if (replacement) {
        chars[i] = replacement;
        touched = true;
      }
    }
    repaired[line] = chars.join("");
  }
  return touched ? repaired : lines;
}

/**
 * Does a position that can only be numeric carry something else?
 *
 * ⚠ USED BY THE FALLBACK SAFEGUARD. A band of the right length whose check
 * digit is a "<" is not a suspicious document: it is a noisy copy. The case
 * came up on Mrs HADDOUCHE's passport, two perfectly formed lines of 44, with
 * a chevron in place of the number's check digit.
 */
function hasImpossibleCharacter(lines: string[], format: MrzFormat) {
  for (const [line, start, end] of NUMERIC_POSITIONS[format] ?? []) {
    const current = lines[line];
    if (!current) continue;
    for (let i = start; i < Math.min(end, current.length); i++) {
      if (!/\d/.test(current[i] ?? "")) return true;
    }
  }
  return false;
}

/* ═══════════ Realigning miscounted chevrons ═════════════════════ */

/**
 * ⚠⚠ THE AGENCY ON 31/08/2026: "what is going on again with these ID cards? They
 * are perfect and very readable." Almost none of the documents read carried a
 * band of the normative length.
 *
 * The cause is neither the document nor its sharpness: it is the filler
 * chevrons. A band lines up to twenty identical ones, and counting twenty
 * identical signs on an image is not what a visual reading does best. Yet the
 * check digits apply to FIXED POSITIONS.
 *
 * ⚠ THIS IS NOT LENIENCY: only the number of chevrons is adjusted, never a
 * meaningful character, and a variant is kept only if it makes a failing
 * official check digit pass.
 */
function alignedVariants(line: string, target: number) {
  const delta = target - line.length;
  if (delta === 0) return [line];
  // Beyond two characters of difference, it is no longer a miscounted chevron:
  // it is a truncated line or two lines stuck together. We do not guess.
  if (Math.abs(delta) > 2) return [];

  const blocks: Array<{ debut: number; longueur: number }> = [];
  for (const m of line.matchAll(/<+/g)) {
    blocks.push({ debut: m.index, longueur: m[0].length });
  }
  if (!blocks.length) return [];

  const variants: string[] = [];
  for (const block of blocks) {
    if (delta > 0) {
      variants.push(line.slice(0, block.debut) + "<".repeat(delta) + line.slice(block.debut));
    } else if (block.longueur >= -delta) {
      variants.push(line.slice(0, block.debut) + line.slice(block.debut - delta));
    }
  }
  return variants;
}

/**
 * Realigns the lines whose length is not the standard's.
 *
 * ⚠ ONLY A REALIGNMENT THAT PROVES ITSELF IS KEPT: the variant must pass
 * STRICTLY MORE check digits than the original line. A line without check
 * digits (the names line) is never realigned: nothing could prove it, and a
 * moved "<<" separator would change the name read.
 */
export function realignMrzLines(format: MrzFormat, lines: string[]) {
  const target = LINE_LENGTH[format];
  return lines.map((line, index) => {
    const checks = lineChecks(format, index, line);
    if (!checks.length) return line;
    const originalScore = checks.filter((c) => c.ok).length;
    if (originalScore === checks.length) return line;

    let best = line;
    let bestScore = originalScore;
    for (const variant of alignedVariants(line, target)) {
      const score = lineChecks(format, index, variant).filter((c) => c.ok).length;
      // Strictly better: on a tie, the original reading stays.
      if (score > bestScore) {
        best = variant;
        bestScore = score;
      }
    }
    return best;
  });
}

/**
 * How many official checks pass, over the whole band.
 *
 * ⚠⚠ THE COMPOSITE CHECK DIGIT IS PART OF IT, and forgetting it cost a card.
 *
 * This score decides whether a repair is KEPT or DROPPED: a repaired band is
 * kept only if it passes more checks than the original. While it only counted
 * line by line checks, a repair that ONLY fixed the composite check digit
 * character raised nothing: it was computed, then dropped, every time.
 *
 * That is Mr FAURE's card, whose composite check digit was read "S" instead of
 * a digit: the repair existed, it was never kept. Found on 31/08/2026 by a
 * review that tried to prove me wrong.
 */
function bandScore(format: MrzFormat, lines: string[]) {
  let score = 0;
  for (let i = 0; i < lines.length; i++) {
    score += lineChecks(format, i, lines[i] ?? "").filter((c) => c.ok).length;
  }
  if (compositeDigit(format, lines)?.ok) score += 1;
  return score;
}

/**
 * THE COMPOSITE CHECK DIGIT, which spans SEVERAL LINES at once.
 *
 * ⚠ It cannot be checked line by line, so `realignMrzLines` cannot make it
 * pass: on Mrs KEO's card the three lines were 31, 32 and 33 characters long,
 * each passed its own checks, and the composite check digit was computed on
 * shifted positions.
 */
function compositeDigit(format: MrzFormat, lines: string[]) {
  const l1 = (lines[0] ?? "").padEnd(LINE_LENGTH[format], "<");
  const l2 = (lines[1] ?? "").padEnd(LINE_LENGTH[format], "<");
  if (format === "TD3") {
    return {
      libelle: "Clé générale",
      ok: checkDigitMatches(l2.slice(0, 10) + l2.slice(13, 20) + l2.slice(21, 43), l2[43]),
    };
  }
  if (format === "TD1") {
    return {
      libelle: "Clé générale",
      ok: checkDigitMatches(l1.slice(5, 30) + l2.slice(0, 7) + l2.slice(8, 15) + l2.slice(18, 29), l2[29]),
    };
  }
  // ⚠⚠ PRE-2021 FRENCH ID CARD: the check digit covers the WHOLE OF LINE 1 then
  // line 2 up to 34. The owner journey computed it on line 2 alone, and
  // recomputing on TWO real cards showed it (Mr PELLAN's, Mr RIVET's): the old
  // formula missed the digit each card carries, this one finds it.
  // Consequence: almost NO old French card could be declared verified, and
  // neither the birth date, the sex nor the number were ever certified.
  return { libelle: "Clé générale", ok: checkDigitMatches(l1 + l2.slice(0, 35), l2[35]) };
}

/**
 * Brings the lines that are not at the normative length back to it, so that
 * the composite check digit can be computed on the right positions.
 *
 * ⚠ KEPT ONLY IF THE COMPOSITE CHECK DIGIT THEN PASSES, and it failed before.
 * The standard validates, as for the rest: never an adjustment by guesswork.
 */
function alignForCompositeDigit(format: MrzFormat, lines: string[]) {
  const before = compositeDigit(format, lines);
  if (!before || before.ok) return lines;

  const target = LINE_LENGTH[format];
  const attempt = lines.map((line) => {
    if (line.length === target) return line;
    const variants = alignedVariants(line, target);
    // The longest block of chevrons is the filler: that is the one we adjust.
    return variants.length ? variants[variants.length - 1] : line;
  });
  const after = compositeDigit(format, attempt);
  return after?.ok ? attempt : lines;
}

/* ═══════════════════════════ The verdict ════════════════════════════════ */

export function verifyMrz(rawMrz: string | null | undefined, fields: IdCardFields) {
  if (!rawMrz || !rawMrz.trim()) {
    const verdict: MrzVerdict = { statut: "absente", controles: [] };
    return verdict;
  }
  const rawLines = cleanMrz(rawMrz);
  const format = bandFormat(rawLines);

  if (!format) {
    const verdict: MrzVerdict = {
      statut: "illisible",
      motif:
        `la bande recopiée compte ${rawLines.length} ligne(s) de ${rawLines.map((l) => l.length).join(" et ")} caractères, ` +
        "ce qui ne correspond à aucun format officiel (2 × 36 pour une CNI d'avant 2021, 3 × 30 pour une CNI 2021+, 2 × 44 pour un passeport) : " +
        "la lecture de la photo a mal recopié la zone, les chiffres de contrôle ne peuvent pas être recalculés",
      controles: [{ libelle: "Format de la zone optique", ok: false }],
    };
    return verdict;
  }

  // ── Two repairs, in this order, each validated by the standard ────
  //
  // ⚠ THE BAND IS BROUGHT BACK TO ITS NORMATIVE LENGTH BEFORE CHECKING IT:
  // otherwise a single miscopied chevron shifts every position and the
  // computation runs on the wrong characters.
  const perLine = realignMrzLines(format, rawLines);
  // Then the composite check digit, which spans several lines and which the
  // line by line realignment cannot catch.
  const aligned = alignForCompositeDigit(format, perLine);
  const realignedBand = aligned.some((l, i) => l !== rawLines[i]);

  // Then the shape confusions, in the numeric positions only.
  const repairedLines = repairNumericZones(aligned, format);
  const scoreBefore = bandScore(format, aligned);
  const scoreAfter = bandScore(format, repairedLines);
  const repairedBand = scoreAfter > scoreBefore;
  const lines = repairedBand ? repairedLines : aligned;

  const checks: MrzCheck[] = [];
  let documentNumber: string | null;
  let mrzBirthDate: string | null;
  let mrzExpiryDate: string | null = null;
  let mrzSex: string | null;
  let namesZone: string | null;

  if (format === "TD3") {
    /*
     * Passport (TD3, 2 × 44), ICAO 9303 part 4.
     * line 2: no. (0-8) · check (9) · nationality (10-12) · birth (13-18) ·
     *   check (19) · sex (20) · expiry (21-26) · check (27) · personal no.
     *   (28-41) · check (42) · composite check (43), over 0-9, 13-19, 21-42.
     */
    const l2 = (lines[1] ?? "").padEnd(44, "<");
    documentNumber = l2.slice(0, 9).replace(/</g, "");
    mrzBirthDate = l2.slice(13, 19);
    mrzSex = l2.slice(20, 21);
    mrzExpiryDate = l2.slice(21, 27);
    namesZone = namesZoneOf("TD3", lines);
    checks.push(...lineChecks("TD3", 1, lines[1] ?? ""));
  } else if (format === "TD1") {
    /*
     * 2021+ ID card and residence permits (TD1, 3 × 30), ICAO 9303 part 5.
     * line 1: ID · country (2-4) · document no. (5-13) · check (14)
     * line 2: birth (0-5) · check (6) · sex (7) · expiry (8-13) ·
     *   check (14) · nationality (15-17) · composite check (29).
     */
    const l1 = (lines[0] ?? "").padEnd(30, "<");
    const l2 = (lines[1] ?? "").padEnd(30, "<");
    documentNumber = l1.slice(5, 14).replace(/</g, "");
    mrzBirthDate = l2.slice(0, 6);
    mrzSex = l2.slice(7, 8);
    mrzExpiryDate = l2.slice(8, 14);
    namesZone = namesZoneOf("TD1", lines);
    checks.push(...lineChecks("TD1", 0, lines[0] ?? ""), ...lineChecks("TD1", 1, lines[1] ?? ""));
  } else {
    /*
     * Pre-2021 French ID card (2 × 36), positions VERIFIED on a real card
     * (the agency, 22/07/2026):
     *   line 1: ID FRA · surname (5-29) · department + issuer (30-35)
     *   line 2: no. (0-11) · check (12) · given names (13-26) · birth (27-32) ·
     *           check (33) · sex (34) · composite check (35), computed over the
     *           whole of line 1 plus line 2 up to 34.
     */
    const l2 = (lines[1] ?? "").padEnd(36, "<");
    documentNumber = l2.slice(0, 12).replace(/</g, "");
    mrzBirthDate = l2.slice(27, 33);
    mrzSex = l2.slice(34, 35);
    // ⚠ The SURNAME is on line 1, the GIVEN NAMES on line 2: the zone is rebuilt
    // as "SURNAME<<GIVENNAMES" by `namesZoneOf`, the shared reader.
    namesZone = namesZoneOf("TD2", lines);
    checks.push(...lineChecks("TD2", 1, lines[1] ?? ""));
  }

  // The composite check digit, for the three formats, computed in one place.
  const key = compositeDigit(format, lines);
  if (key) checks.push(key);

  // Expected lengths: a line too long or too short betrays a noisy copy
  // (extra or missing characters).
  const expectedLength = LINE_LENGTH[format];
  const abnormalLines = lines.map((l, i) => ({ n: i + 1, ecart: l.length - expectedLength })).filter((x) => x.ecart !== 0);

  if (!checks.every((c) => c.ok)) {
    /*
     * ⚠⚠ WHY THERE IS NO LONGER A "CLEAN BAND = SUSPICIOUS DOCUMENT" SAFEGUARD.
     *
     * The former second reader refused the consistency fallback when the band was
     * perfectly formed: wrong check digits on a clean band having "no technical
     * explanation", it concluded the document was at fault. That rule dated from
     * 22/07/2026, when the consistency check still returned "VERIFIED": without it,
     * a consistent forgery showed up as a proof, which was unacceptable.
     *
     * Since 27/08/2026 the consistency check no longer returns "verified" but
     * "CORROBORATED", and a corroborated document already raises an on-screen
     * alert, band unproven. The safeguard has lost its purpose, and now wrongly
     * indicts the document: a reading that confuses a 7 and an 8 produces exactly
     * a clean band with one wrong check digit. That is commonplace, not a forgery.
     *
     * ⚠ NOTHING IS RELAXED: the status stays "corroborated", the reason says what
     * failed, and no field is certified. What changes is that the document is no
     * longer indicted where the copy alone explains the mismatch.
     */
    const zone = lines.join("");
    const matches: MrzCheck[] = [];
    const birth = dateToMrz(fields.dateNaissance);
    if (birth) {
      matches.push({ libelle: "Date de naissance présente dans la zone", ok: zone.includes(birth) });
    }
    const expiration = dateToMrz(fields.dateExpiration);
    if (expiration) {
      matches.push({ libelle: "Date d'expiration présente dans la zone", ok: zone.includes(expiration) });
    }
    const docNumber = (fields.numeroDocument ?? "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
    if (docNumber.length >= 5) {
      matches.push({ libelle: "N° de document présent dans la zone", ok: zone.includes(docNumber) });
    }
    const expectedZoneName = normalizeMrzName(fields.nomNaissance || fields.nom);
    if (expectedZoneName.length >= 2) {
      matches.push({ libelle: "Nom présent dans la zone", ok: zone.replace(/</g, "").includes(expectedZoneName) });
    }
    // A field NOT FOUND in a noisy copy is no proof of contradiction: we validate
    // if at least 3 fields are found, otherwise we declare the zone unreadable.
    // Never an alert on the sole basis of a doubtful copy.
    const found = matches.filter((c) => c.ok);
    if (found.length >= 3) {
      const verdict: MrzVerdict = {
        // ⚠⚠ "CORROBOREE", NOT "VERIFIEE": the check digits FAILED, only internal
        // consistency holds.
        statut: "corroboree",
        mode: "concordance",
        bandeRealignee: realignedBand || undefined,
        bandeReparee: repairedBand || undefined,
        controles: found,
        // ⚠⚠ THE NAMES REMAIN USABLE EVEN IN CONSISTENCY MODE, a property of the
        // standard: the check digits cover line 2 (number, dates), not the NAMES line.
        // A noisy line 2 says nothing about the quality of the names line.
        champsMrz: {
          dateNaissance: null,
          dateExpiration: null,
          sexe: null,
          numeroDocument: null,
          nom: zoneSurname(namesZone),
          premierPrenom: zoneFirstGivenName(namesZone),
          prenomsZone: zoneGivenNames(namesZone),
        },
      };
      return verdict;
    }

    // WHY it is impossible: abnormal lengths, wrong checks, and what was or was
    // not found in the band.
    const documents: string[] = [];
    if (abnormalLines.length > 0) {
      documents.push(
        "recopie bruitée : " +
          abnormalLines
            .map(
              (x) => `ligne ${x.n} : ${x.ecart > 0 ? `${x.ecart} caractère(s) en trop` : `${-x.ecart} caractère(s) manquant(s)`}`
            )
            .join(", ") +
          ` (${expectedLength} attendus)`
      );
    }
    const wrong = checks.filter((c) => !c.ok).map((c) => c.libelle.toLowerCase());
    if (wrong.length > 0) documents.push(`chiffres de contrôle faux : ${wrong.join(", ")}`);
    const missing = matches.filter((c) => !c.ok).map((c) => c.libelle.replace(/ présent.*| présente.*/, "").toLowerCase());
    if (missing.length > 0) {
      documents.push(
        `${missing.join(", ")} : introuvable${missing.length > 1 ? "s" : ""} dans la bande` +
          (found.length > 0
            ? ` (en revanche ${found
                .map((c) => c.libelle.replace(/ présent.*| présente.*/, "").toLowerCase())
                .join(" et ")} concorde${found.length > 1 ? "nt" : ""})`
            : "")
      );
    }
    const verdict: MrzVerdict = {
      statut: "illisible",
      motif:
        (documents.join(" · ") || "les chiffres de contrôle officiels ne tombent pas juste") +
        " : la pièce n'est pas mise en cause, c'est la recopie automatique de la bande qui est incertaine, le gestionnaire contrôlera à l'oeil",
      bandeRealignee: realignedBand || undefined,
      bandeReparee: repairedBand || undefined,
      controles: checks,
    };
    return verdict;
  }

  // ─────────────────────────────────────────────────────────────────────
  // Cross-check with the fields read by eye on the document.
  //
  // ⚠⚠ WHAT DECIDES THE VERDICT: the official check digits, and THE NAME.
  // Nothing else.
  //
  // Until 31/08/2026, the slightest gap between the band and the visual reading
  // turned the verdict into "incohérence", even when all three check digits
  // were correct. That was self-contradictory: a band whose checks pass is
  // CERTIFIED by the standard, and the visual reading is wrong when it
  // contradicts it. The proof was discarded in favour of the error. Mrs KEO's
  // card (6312): band 3/3, carrying the true number and a 2032 expiry, while the
  // visual reading had put the birth date in the number and dated the expiry
  // 2022.
  //
  // ⚠ THE NAME REMAINS THE SAFEGUARD: a band belonging to someone else does not
  // carry the person's name.
  // ─────────────────────────────────────────────────────────────────────
  let swappedNames = false;
  // ⚠ BOTH NAMES ARE CANDIDATES: the visual reading had put the birthplace in
  // the birth name on the 6312.
  const candidateNames = [fields.nomNaissance, fields.nom].map((n) => normalizeMrzName(n)).filter((n) => n.length >= 2);
  const expectedName = candidateNames[0] ?? "";
  if (expectedName && namesZone) {
    const zoneName = normalizeMrzName(namesZone.split("<<")[0]);
    const isMatch = candidateNames.some((n) => zoneName.includes(n) || n.includes(zoneName));
    // ⚠⚠ SURNAME AND GIVEN NAME SWAPPED BY THE VISUAL READING: not a
    // contradiction, a reading error the band corrects. The 6312 band carries
    // "KEO<<SOPHEA"; the reading had put SOPHEA as the surname. A card foreign to
    // the case would carry NEITHER word.
    const swapped =
      !isMatch &&
      (zoneGivenNames(namesZone) ?? []).some((p) =>
        candidateNames.some((n) => normalizeMrzName(p) === n || n.includes(normalizeMrzName(p)))
      );
    swappedNames = swapped;
    checks.push({
      libelle: swapped ? "Nom concordant (nom et prénoms inversés par la lecture visuelle)" : "Nom concordant",
      ok: isMatch || swapped,
    });
  }

  // The remaining gaps decide nothing: the band prevails, they are reported as
  // corrections so that nothing happens silently.
  const mismatch = (what: string, seen: string | null, band: string | null) => {
    if (!seen || !band || seen === band) return;
    checks.push({ libelle: `${what} corrigé par la bande (lu ${seen}, bande ${band})`, ok: true });
  };
  mismatch("Date de naissance", dateToMrz(fields.dateNaissance), mrzBirthDate);
  if (mrzExpiryDate && /^\d{6}$/.test(mrzExpiryDate)) {
    mismatch("Date d'expiration", dateToMrz(fields.dateExpiration), mrzExpiryDate);
  }
  if (mrzSex === "M" || mrzSex === "F") {
    mismatch("Sexe", fields.sexe ?? null, mrzSex);
  }
  if (fields.numeroDocument && documentNumber) {
    const expectedNumber = fields.numeroDocument.replace(/[^A-Z0-9]/gi, "").toUpperCase();
    if (!documentNumber.includes(expectedNumber) && !expectedNumber.includes(documentNumber)) {
      mismatch("N° de document", expectedNumber, documentNumber);
    }
  }

  const status = checks.every((c) => c.ok) ? ("verifiee" as const) : ("incoherence" as const);
  const verdict: MrzVerdict = {
    statut: status,
    mode: "checksums",
    bandeRealignee: realignedBand || undefined,
    bandeReparee: repairedBand || undefined,
    nomsInverses: swappedNames || undefined,
    motif:
      status === "incoherence"
        ? "les chiffres de contrôle officiels tombent juste, mais le nom de la bande ne correspond pas à celui du document : la pièce doit être ouverte"
        : undefined,
    controles: checks,
    champsMrz:
      status === "verifiee"
        ? {
            dateNaissance: mrzToDate(mrzBirthDate, "passe"),
            dateExpiration: mrzToDate(mrzExpiryDate, "futur"),
            sexe: mrzSex === "M" || mrzSex === "F" ? mrzSex : null,
            numeroDocument: documentNumber || null,
            nom: zoneSurname(namesZone),
            premierPrenom: zoneFirstGivenName(namesZone),
            prenomsZone: zoneGivenNames(namesZone),
          }
        : undefined,
  };
  return verdict;
}

/**
 * YYMMDD (MRZ) → YYYY-MM-DD. The band only carries two year digits: the
 * century follows from the kind of date. A BIRTH is never in the future; an
 * EXPIRY is never in the last century. Without this distinction, Mrs
 * BOISSIER's card expired a century too early.
 */
function mrzToDate(mrz: string | null, pivot: "passe" | "futur") {
  if (!mrz || !/^\d{6}$/.test(mrz)) return null;
  const yy = Number(mrz.slice(0, 2));
  const mm = mrz.slice(2, 4);
  const dd = mrz.slice(4, 6);
  if (Number(mm) < 1 || Number(mm) > 12 || Number(dd) < 1 || Number(dd) > 31) return null;
  const year = pivot === "passe" && 2000 + yy > new Date().getFullYear() ? 1900 + yy : 2000 + yy;
  return `${year}-${mm}-${dd}`;
}

/**
 * ⚠⚠ RECLASSIFIES A VERDICT WRITTEN BEFORE 27/08/2026.
 *
 * Readings stored on disk carry the verdict as it was returned on the day of
 * the reading. All those before 27/08 say "verified" where the band was only
 * corroborated: reopening them without reclassifying would make the screen lie
 * on every document already read.
 *
 * Pure computation: no paid re-reading, the mode was already stored next to
 * the status.
 */
export function reclassifyLegacyMrzVerdict(verdict: MrzVerdict) {
  if (verdict.statut === "verifiee" && verdict.mode === "concordance") {
    return { ...verdict, statut: "corroboree" } satisfies MrzVerdict;
  }
  return verdict;
}

/** "HADDOUCHE<<SAMIRA<KARIMA<<<" → "HADDOUCHE". */
function zoneSurname(zone: string | null) {
  if (!zone) return null;
  const name = (zone.split("<<")[0] ?? "").replace(/</g, " ").trim();
  return name.length >= 2 ? name : null;
}

/**
 * First given name of the zone. The next ones are often TRUNCATED by the band
 * width ("ODET" for Odette): only the first is safe, and it is the only one
 * `fillBlanksFromMrz` puts in an empty cell.
 */
function zoneFirstGivenName(zone: string | null) {
  if (!zone) return null;
  const after = zone.split("<<")[1] ?? "";
  const first = after.split("<").filter(Boolean)[0]?.trim() ?? "";
  return first.length >= 2 ? first : null;
}

/** "HADDOUCHE<<SAMIRA<KARIMA<<<" → ["SAMIRA", "KARIMA"]. */
function zoneGivenNames(zone: string | null) {
  if (!zone) return null;
  const after = zone.split("<<")[1] ?? "";
  const words = after
    .split("<")
    .map((m) => m.trim())
    .filter((m) => m.length >= 2);
  return words.length ? words : null;
}

/**
 * Fills the EMPTY fields of a document with those the band CERTIFIES.
 *
 * Real BOISSIER case (24/07/2026): only the back readable, birth date empty
 * on screen although the verified band carried it. Data we have must not be
 * lost.
 *
 * ⚠ NOTHING IS EVER OVERWRITTEN HERE: only empty cells are filled. To
 * CORRECT a value the band contradicts, see `reconcileWithMrz`.
 */
export function fillBlanksFromMrz(fields: Record<string, unknown>, verdict: MrzVerdict) {
  // ⚠⚠ ONLY A BAND VERIFIED BY ITS CHECK DIGITS FILLS AN EMPTY CELL. Rule kept
  // as is in the 31/08/2026 merge: filling a missing field from a merely
  // CORROBORATED band would set a value nothing attests, in a cell nobody would
  // later question.
  //
  // The names of a corroborated band remain usable to CORRECT a visual reading
  // that contradicts them (see `reconcileWithMrz`): correcting is not
  // inventing, and the gap is visible.
  if (verdict.statut !== "verifiee" || !verdict.champsMrz) return [];
  const filled: string[] = [];
  for (const [key, value] of Object.entries(verdict.champsMrz)) {
    // `prenomsZone` is a working list, not a document field.
    if (key === "prenomsZone") continue;
    if (value == null) continue;
    const current = fields[key];
    // A cell is FILLED if it holds non-blank text; any other value already set
    // also counts, only emptiness gets filled.
    const alreadyFilled = typeof current === "string" ? current.trim() !== "" : current != null;
    if (alreadyFilled) continue;
    fields[key] = value;
    filled.push(key);
  }
  return filled;
}

/**
 * ⚠⚠ THE VERIFIED BAND PREVAILS OVER THE VISUAL ZONE, field by field.
 *
 * Found on 25/08/2026, 6273 passport read upside down: band verified 4/4, yet
 * the visual zone carried "Samira Karina" where the band says SAMIRA<KARIMA.
 * The consistency check did not compare given names, and "Karina" went to
 * MyNotary on a mandate. A band whose official check digits pass is CERTIFIED
 * by the standard: when the visual zone contradicts it, the visual reading is
 * wrong.
 *
 * Rules, field by field:
 * - birth date, expiry, sex, document number: the band replaces any
 *   DIFFERENT visual value;
 * - surname: the band carries the BIRTH name; it corrects `nomNaissance`
 *   only when neither contains the other;
 * - given names: word by word. An equal visual word (accents ignored) is
 *   KEPT, it has the accents the band lacks; a band word that is a PREFIX of
 *   the visual word is a word truncated by the width ("ODET" for Odette), the
 *   full visual word stays; any other gap is a visual reading error, the band
 *   corrects. A word the band carries in addition is appended.
 *
 * ⚠ IN CONSISTENCY MODE, ONLY THE NAMES ARE SET: the check digits cover
 * line 2, a noisy line 2 says nothing about the names line.
 *
 * Returns the list of corrected fields, for the log and the screen.
 */
export function reconcileWithMrz(fields: Record<string, unknown>, verdict: MrzVerdict) {
  if ((verdict.statut !== "verifiee" && verdict.statut !== "corroboree") || !verdict.champsMrz) {
    return [];
  }
  const corrected: string[] = [];
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");

  for (const key of ["dateNaissance", "dateExpiration", "sexe", "numeroDocument"] as const) {
    const certified = verdict.champsMrz[key];
    if (!certified) continue;
    const visual = fields[key];
    if (typeof visual === "string" && visual.trim() && norm(visual) !== norm(certified)) {
      fields[key] = certified;
      corrected.push(key);
    }
  }

  const mrzName = verdict.champsMrz.nom;
  // ⚠ SURNAME AND GIVEN NAME SWAPPED BY THE VISUAL READING: both are put back in
  // order. Correcting the birth name alone would leave the given name in the
  // "nom" field, and the same value would end up in both fields.
  if (verdict.nomsInverses && mrzName && typeof fields.nom === "string" && fields.nom.trim()) {
    if (norm(fields.nom) !== norm(mrzName)) {
      fields.nom = mrzName;
      corrected.push("nom");
    }
  }
  /**
   * ⚠⚠ IS THE NAME READ ACTUALLY A GIVEN NAME? The band says so, and it must be
   * believed.
   *
   * Measured on 03/09/2026 on the wife's card (file 6141), document opened and
   * looked at: the card shows "NOM : HU" and "Prénoms : Ying Xi, Elise". The
   * engine returned nom = "YING XI" and prenoms = "YING XI ELISE". The same
   * value in both fields, which never happens on a real document: the name read
   * is actually a piece of the given names.
   *
   * ⚠ We only correct if the band carries another surname, and that surname is
   * not among the given names: otherwise we would replace one error with
   * another. The band is the only source that tells the two fields apart, since
   * it separates them with a double chevron.
   */
  /**
   * ⚠⚠ WE COMPARE WITH THE BAND'S GIVEN NAMES, NOT WITH THOSE READ.
   *
   * First version: it compared with the visual given names. It worked in the
   * tests and FAILED on the real card, because those given names are themselves
   * corrected by the band a few lines below. When the rule ran, it still read
   * the old value ("Elise" alone), and "YING XI" was not in it.
   *
   * The band's given names depend on no order: they are there from the start,
   * separated from the surname by a double chevron.
   */
  const bandGivenNames = verdict.champsMrz.prenomsZone ?? [];
  if (
    mrzName &&
    bandGivenNames.length > 0 &&
    typeof fields.nom === "string" &&
    fields.nom.trim() &&
    norm(fields.nom) !== norm(mrzName) &&
    // Every word of the name read is a given name of the band: it is not a surname.
    fields.nom
      .split(/[\s,'-]+/)
      .filter(Boolean)
      .every((word) => bandGivenNames.some((p) => norm(p) === norm(word)))
  ) {
    fields.nom = mrzName;
    corrected.push("nom");
  }

  if (mrzName) {
    const current =
      typeof fields.nomNaissance === "string" && fields.nomNaissance.trim()
        ? fields.nomNaissance
        : typeof fields.nom === "string"
          ? fields.nom
          : "";
    if (current.trim() && !norm(current).includes(norm(mrzName)) && !norm(mrzName).includes(norm(current))) {
      fields.nomNaissance = mrzName;
      corrected.push("nomNaissance");
    }
  }

  const zone = verdict.champsMrz.prenomsZone;
  if (zone?.length && typeof fields.prenoms === "string" && fields.prenoms.trim()) {
    const visualNames = fields.prenoms.split(/[\s,]+/).filter(Boolean);
    const merged: string[] = [];
    let touched = false;
    for (let i = 0; i < Math.max(visualNames.length, zone.length); i++) {
      const v = visualNames[i];
      const m = zone[i];
      if (v && m) {
        if (norm(v) === norm(m) || (norm(m).length >= 3 && norm(v).startsWith(norm(m)))) {
          merged.push(v);
        } else {
          merged.push(m);
          touched = true;
        }
      } else if (v) {
        merged.push(v);
      } else if (m) {
        merged.push(m);
        touched = true;
      }
    }
    if (touched) {
      fields.prenoms = merged.join(" ");
      corrected.push("prenoms");
    }
  }

  return corrected;
}
