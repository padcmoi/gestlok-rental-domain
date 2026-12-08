/**
 * ADDRESS comparison between documents (deed, ID card, bank details, property
 * tax), requested by the agency on 2026-07-21: flag differing addresses and let the
 * landlord KEEP the right one in one click (the last validated one prevails).
 *
 * DELIBERATELY conservative: a missed equivalence yields one extra proposal
 * (harmless, the landlord clicks or ignores it); a false equivalence would
 * SILENCE a real discrepancy. When in doubt, addresses are declared different.
 */

/**
 * "manuelle" = none of the read addresses is right and the landlord typed it
 * (the agency's request, 2026-07-26). A landlord moves without their documents
 * following: ALL their documents may be outdated.
 */
export type AddressSource = "acte" | "cni" | "rib" | "taxe" | "manuelle";

export type CandidateAddress = { valeur: string; source: AddressSource };

/** Common postal abbreviations, expanded before comparison. */
const ABBREVIATIONS: Record<string, string> = {
  RTE: "ROUTE",
  AV: "AVENUE",
  AVE: "AVENUE",
  BD: "BOULEVARD",
  BLVD: "BOULEVARD",
  CHE: "CHEMIN",
  CHEM: "CHEMIN",
  PL: "PLACE",
  IMP: "IMPASSE",
  ALL: "ALLEE",
  RES: "RESIDENCE",
  SQ: "SQUARE",
  FBG: "FAUBOURG",
  ST: "SAINT",
  STE: "SAINTE",
};

/** Words too generic to prove an equivalence on their own. */
const GENERIC_WORDS = new Set([
  "RUE",
  "ROUTE",
  "AVENUE",
  "BOULEVARD",
  "CHEMIN",
  "PLACE",
  "IMPASSE",
  "ALLEE",
  "RESIDENCE",
  "SQUARE",
  "FAUBOURG",
  "BIS",
  "TER",
  "DE",
  "DU",
  "DES",
  "LA",
  "LE",
  "LES",
  "BP",
  "CEDEX",
]);

/** Splits an address into normalized tokens (upper case, no accents). */
export function addressTokens(address: string) {
  return address
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
    .map((t) => ABBREVIATIONS[t] ?? t);
}

/** Words that introduce a street name: what follows IS the street name. */
const STREET_TYPES = new Set([
  "RUE",
  "ROUTE",
  "AVENUE",
  "BOULEVARD",
  "CHEMIN",
  "PLACE",
  "IMPASSE",
  "ALLEE",
  "SQUARE",
  "FAUBOURG",
  "COURS",
  "QUAI",
  "VOIE",
  "SENTE",
  "PASSAGE",
]);

/**
 * The street NAME: the words after the street type, up to the first number
 * (the postcode) or the end.
 *
 * Returns an empty list when the address names no street: nothing can then
 * be concluded about the street, and the caller must not rely on it.
 */
function streetName(tokens: string[]) {
  const i = tokens.findIndex((t) => STREET_TYPES.has(t));
  if (i < 0) return [];
  const nameTokens: string[] = [];
  for (const t of tokens.slice(i + 1)) {
    if (/^\d+$/.test(t)) break;
    if (GENERIC_WORDS.has(t) || t.length < 3) continue;
    nameTokens.push(t);
  }
  return nameTokens;
}

/**
 * THE STREET NUMBER: the one next to the street type, not the first number
 * found.
 *
 * FINDING OF 27/08/2026, FILE 6836. The landlord's Swiss home was written two
 * ways in the file:
 *
 *     "7 IMPASSE DES GLYCINES CH 9999 EXEMPELDORF SUISSE"   (GP1, tax, bank)
 *     "EXEMPELDORF (SUISSE) (9999), 7 impasse des Glycines" (title deed)
 *
 * The screen showed TWO lines to choose from for one place. Cause: **a Swiss
 * postcode has four digits**, so it passed for a street number; and "the first
 * number" depends on writing order, 7 in one case, 9999 in the other. The
 * number check concluded 7 != 9999 and refused the match.
 *
 * The street number does not depend on order: it is the one IMMEDIATELY
 * BEFORE the street type ("7 impasse"), or after it in Germanic style ("Rue des
 * Saules 14"). Both forms yield the same value.
 *
 * Falls back to the first short number when no street type is named: the old
 * behaviour is kept where it worked.
 */
export function streetNumberInTokens(tokens: string[]) {
  const i = tokens.findIndex((t) => STREET_TYPES.has(t));
  if (i >= 0) {
    const before = tokens[i - 1];
    if (before && /^\d{1,4}$/.test(before)) return before;
    // Germanic style: the number closes the street part.
    const after = tokens[i + 1];
    if (after && /^\d{1,4}$/.test(after)) return after;
  }
  return tokens.find((t) => /^\d{1,4}$/.test(t)) ?? null;
}

/**
 * Do two addresses designate the same place?
 *
 * Cumulative requirements: compatible street numbers (if both have one), a
 * shared STREET NAME (if both name it), and at least two significant words in
 * common.
 *
 * THE TOWN IS NOT ENOUGH TO PROVE THE SAME ADDRESS. Without the street name
 * check, "15 rue des Lilas, 99350 Le Val-Exemple" and "15 avenue Lavoisier,
 * 99350 Le Val-Exemple" were declared identical: the town's two words
 * reached the threshold. Two homes two streets apart, and the real gap went
 * unreported.
 */
export function areEquivalentAddresses(a: string, b: string) {
  const tokensA = addressTokens(a);
  const tokensB = addressTokens(b);
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  // A 5-DIGIT NUMBER IS A POSTCODE, NOT A STREET NUMBER. Without this,
  // "Avenue Lavoisier, 99350 Le Val-Exemple" (deed without a number) and
  // "15 Avenue Lavoisier" were declared DIFFERENT: 99350 was compared to 15.
  // No French street has a five-digit number.
  // Street number: the one next to the street type, not the first number found
  // (see `streetNumberInTokens`). If both exist and differ, the places differ.
  const numA = streetNumberInTokens(tokensA);
  const numB = streetNumberInTokens(tokensB);
  if (numA !== null && numB !== null && numA !== numB) return false;

  // THE STREET, when both addresses name it. Two different streets in the same
  // town are not the same address, however many other words they share.
  const streetA = streetName(tokensA);
  const streetB = streetName(tokensB);
  if (streetA.length > 0 && streetB.length > 0) {
    const streetBSet = new Set(streetB);
    if (!streetA.some((t) => streetBSet.has(t))) return false;
  }

  const wordsA = tokensA.filter((t) => !/^\d+$/.test(t) && !GENERIC_WORDS.has(t) && t.length >= 3);
  const wordsB = tokensB.filter((t) => !/^\d+$/.test(t) && !GENERIC_WORDS.has(t) && t.length >= 3);
  if (wordsA.length === 0 || wordsB.length === 0) return false;

  const wordsBSet = new Set(wordsB);
  const sharedCount = wordsA.filter((t) => wordsBSet.has(t)).length;
  const requiredCount = Math.min(2, Math.min(wordsA.length, wordsB.length));
  return sharedCount >= requiredCount;
}
