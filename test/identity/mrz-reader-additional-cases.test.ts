import { describe, it, expect } from "vitest";
import {
  reconcileWithMrz,
  realignMrzLines,
  fillBlanksFromMrz,
  mrzConfirmedExpiryDate,
  mrzConfirmedBirthDate,
  readMrzExpiry,
  readMrzName,
  reclassifyLegacyMrzVerdict,
  verifyMrz,
} from "../../src/identity/mrz-reader";
import type { MrzVerdict } from "../../src/identity/mrz-reader";

/**
 * THE MACHINE-READABLE ZONE READER.
 *
 * ⚠⚠ EVERY BAND IN THIS FILE IS INVENTED, and their check digits are REAL:
 * they are recomputed here by an independent path (7-3-1 weighting rewritten
 * below), never copied from a real document. A real band in a git-tracked file
 * would expose a landlord's civil status; a band with invented check digits
 * would be declared unreadable and prove nothing about the chosen layout.
 *
 * Each case reproduces an INCIDENT named by the module's comments: the band
 * copied as one block, the lost line break, the "O" read for a "0", miscounted
 * filler chevrons, the composite check digit read as a letter, surname and
 * given name swapped by the visual reading, the document in someone else's
 * name.
 */

/* ════════════ Check digit computation, rewritten independently ═══════════════ */

/** Value of a character: 0-9, A=10…Z=35, chevron = 0. */
function value(c: string) {
  if (c >= "0" && c <= "9") return Number(c);
  if (c >= "A" && c <= "Z") return c.charCodeAt(0) - 55;
  return 0;
}

/** ICAO check digit, weights 7-3-1, written differently from the module. */
function key(zone: string) {
  const weights = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < zone.length; i++) sum += value(zone[i]) * weights[i % 3];
  return String(sum % 10);
}

const fill = (text: string, size: number) => text.padEnd(size, "<");

/** A 2021+ ID card or a residence permit: 3 lines of 30. */
function td1Band(p: { nom: string; prenoms: string[]; doc: string; naissance: string; sexe: string; expiration: string }) {
  const doc = fill(p.doc, 9);
  const l1 = fill(`IDFRA${doc}${key(doc)}`, 30);
  const l2Start = fill(`${p.naissance}${key(p.naissance)}${p.sexe}${p.expiration}${key(p.expiration)}FRA`, 29);
  const l2 = l2Start + key(l1.slice(5, 30) + l2Start.slice(0, 7) + l2Start.slice(8, 15) + l2Start.slice(18, 29));
  return [l1, l2, fill(`${p.nom}<<${p.prenoms.join("<")}`, 30)];
}

/** A passport: 2 lines of 44. */
function td3Band(p: { nom: string; prenoms: string[]; doc: string; naissance: string; sexe: string; expiration: string }) {
  const l1 = fill(`P<FRA${p.nom}<<${p.prenoms.join("<")}`, 44);
  const doc = fill(p.doc, 9);
  const personal = fill("", 14);
  const l2Start =
    doc +
    key(doc) +
    "FRA" +
    p.naissance +
    key(p.naissance) +
    p.sexe +
    p.expiration +
    key(p.expiration) +
    personal +
    key(personal);
  const l2 = l2Start + key(l2Start.slice(0, 10) + l2Start.slice(13, 20) + l2Start.slice(21, 43));
  return [l1, l2];
}

/** A PRE-2021 French ID card: 2 lines of 36, the surname on line 1. */
function td2Band(p: { nom: string; prenoms: string[]; doc: string; naissance: string; sexe: string }) {
  const l1 = `IDFRA${fill(p.nom, 25)}755130`;
  const doc = fill(p.doc, 12);
  const l2Start = doc + key(doc) + fill(p.prenoms.join("<<"), 14) + p.naissance + key(p.naissance) + p.sexe;
  return [l1, l2Start + key(l1 + l2Start.slice(0, 35))];
}

/* ══════════════════════ Three invented identities ══════════════════════ */

/** Mrs VERLANCOURT, Amandine Clémence, 2021 ID card (TD1). */
const TD1 = td1Band({
  nom: "VERLANCOURT",
  prenoms: ["AMANDINE", "CLEMENCE"],
  doc: "X4K7M2P9Q",
  naissance: "850312",
  sexe: "F",
  expiration: "350904",
});
const TD1_FIELDS = {
  nom: "VERLANCOURT",
  prenoms: "Amandine Clémence",
  dateNaissance: "1985-03-12",
  dateExpiration: "2035-09-04",
  sexe: "F",
  numeroDocument: "X4K7M2P9Q",
};

/** Mr MARBROUSSE, Théophile Lucien, passport (TD3). */
const TD3 = td3Band({
  nom: "MARBROUSSE",
  prenoms: ["THEOPHILE", "LUCIEN"],
  doc: "22ZZ44556",
  naissance: "791123",
  sexe: "M",
  expiration: "310507",
});
const TD3_FIELDS = {
  nom: "MARBROUSSE",
  prenoms: "Théophile Lucien",
  dateNaissance: "1979-11-23",
  dateExpiration: "2031-05-07",
  sexe: "M",
  numeroDocument: "22ZZ44556",
};

/** Mrs BELFONTAINE, Odile Marie, pre-2021 ID card (2 × 36). */
const TD2 = td2Band({
  nom: "BELFONTAINE",
  prenoms: ["ODILE", "MARIE"],
  doc: "930456789012",
  naissance: "620719",
  sexe: "F",
});
const TD2_FIELDS = {
  nom: "BELFONTAINE",
  prenoms: "Odile Marie",
  dateNaissance: "1962-07-19",
  sexe: "F",
  numeroDocument: "930456789012",
};

const toLines = (lines: string[]) => lines.join("\n");
const singleBlock = (lines: string[]) => lines.join("");

/** Replaces the character at one position, to damage ONE precise spot of a band. */
function damage(line: string, rank: number, char: string) {
  return line.slice(0, rank) + char + line.slice(rank + 1);
}

/** The number check digit read as a chevron: a noisy copy, not a forgery. */
const PASSPORT_LOST_CHECK_DIGIT = [TD3[0], damage(TD3[1], 9, "<")];

/** The back of a card whose names zone carries only the surname. */
const NO_GIVEN_NAME = [TD1[0], TD1[1], fill("VERLANCOURT", 30)];

/** A lost chevron: the names zone no longer has its separator. */
const NAMES_WITHOUT_SEPARATOR = [TD1[0], TD1[1], "VERLANCOURT<AMANDINE<CLEMENCE<"];

/** A single letter before the double chevron: copy noise. */
const ONE_LETTER_NAME = [TD1[0], TD1[1], fill("A<<AMANDINE<CLEMENCE", 30)];

/* ═════════════════════ What a clean band returns ════════════════════ */

describe("the standard's three layouts, clean band and matching fields", () => {
  it("a 2021 ID card is verified, and the band certifies its fields", () => {
    const v = verifyMrz(toLines(TD1), TD1_FIELDS);
    expect(v.statut).toBe("verifiee");
    expect(v.mode).toBe("checksums");
    expect(v.champsMrz).toEqual({
      dateNaissance: "1985-03-12",
      dateExpiration: "2035-09-04",
      sexe: "F",
      numeroDocument: "X4K7M2P9Q",
      nom: "VERLANCOURT",
      premierPrenom: "AMANDINE",
      prenomsZone: ["AMANDINE", "CLEMENCE"],
    });
  });

  it("a passport is verified, and its number comes out without the filler chevrons", () => {
    const v = verifyMrz(toLines(TD3), TD3_FIELDS);
    expect(v.statut).toBe("verifiee");
    expect(v.champsMrz?.numeroDocument).toBe("22ZZ44556");
    expect(v.champsMrz?.nom).toBe("MARBROUSSE");
    expect(v.champsMrz?.prenomsZone).toEqual(["THEOPHILE", "LUCIEN"]);
  });

  it("⚠⚠ a pre-2021 ID card reads the surname on line 1 and the given names on line 2", () => {
    // The owner reader looked for the birth date in the middle of the given
    // names: no French card could pass this check.
    const v = verifyMrz(toLines(TD2), TD2_FIELDS);
    expect(v.statut).toBe("verifiee");
    expect(v.champsMrz?.nom).toBe("BELFONTAINE");
    // ⚠ The given names of a pre-2021 card are separated by a DOUBLE chevron:
    // the certified zone stops at the first one, and only the names reader
    // returns them all (see below).
    expect(v.champsMrz?.prenomsZone).toEqual(["ODILE"]);
    expect(v.champsMrz?.premierPrenom).toBe("ODILE");
    expect(v.champsMrz?.dateNaissance).toBe("1962-07-19");
    // A pre-2021 card carries NO expiry date in its band.
    expect(v.champsMrz?.dateExpiration).toBeNull();
  });

  it("a missing band is stated, not guessed", () => {
    expect(verifyMrz(null, {}).statut).toBe("absente");
    expect(verifyMrz(undefined, {}).statut).toBe("absente");
    expect(verifyMrz("   ", {}).statut).toBe("absente");
    expect(verifyMrz("", {}).controles).toEqual([]);
  });
});

/* ═══════════ The format is read from the structure, not the length ═══════ */

describe("a copy that lost its line breaks stays readable", () => {
  it("⚠⚠ a 2021 ID card copied as one block returns the SURNAME, not the document number", () => {
    const v = verifyMrz(singleBlock(TD1), TD1_FIELDS);
    expect(v.champsMrz?.nom).toBe("VERLANCOURT");
    expect(v.champsMrz?.nom).not.toBe(TD1_FIELDS.numeroDocument);
    expect(v.statut).toBe("verifiee");
  });

  it("⚠⚠ a 2021 ID card missing only its first line break returns the SURNAME", () => {
    const twoLines = `${TD1[0]}${TD1[1]}\n${TD1[2]}`;
    const v = verifyMrz(twoLines, TD1_FIELDS);
    expect(v.champsMrz?.nom).toBe("VERLANCOURT");
    expect(v.statut).toBe("verifiee");
  });

  it("a one-block passport stays a passport", () => {
    expect(verifyMrz(singleBlock(TD3), TD3_FIELDS).statut).toBe("verifiee");
  });

  it("⚠⚠ a one-block pre-2021 ID card is not taken for a 2021 card", () => {
    // The trap: the double chevron separating the given names of line 2 falls in
    // the middle of the band. What rules it out: DIGITS still follow it, so it is
    // not a names line.
    const v = verifyMrz(singleBlock(TD2), TD2_FIELDS);
    expect(v.statut).toBe("verifiee");
    expect(v.champsMrz?.nom).toBe("BELFONTAINE");
  });

  it("a card with the international layout, surname right after the country code, is recognised as such", () => {
    // "In TD2 the names start right after ID + country, hence very early": the
    // reader must find the SURNAME there, and certainly not the document number.
    const international = `IDFRADUBOISNEUF<<AMELIE${"<".repeat(13)}9304567890128FRA6207199F3304156<<<<1`;
    const v = verifyMrz(international, { nom: "DUBOISNEUF" });
    expect(v.controles.map((c) => c.libelle)).not.toContain("Format de la zone optique");
    expect(readMrzName(international)?.nom).toBe("DUBOISNEUF");
  });

  it("separators spelled out and carriage returns are reread", () => {
    expect(verifyMrz(TD1.join("\\n"), TD1_FIELDS).statut).toBe("verifiee");
    expect(verifyMrz(TD1.join("\r\n"), TD1_FIELDS).statut).toBe("verifiee");
  });

  it("a line too short to be a band is left out of the split", () => {
    expect(verifyMrz(`VU AU DOS\n${toLines(TD1)}`, TD1_FIELDS).statut).toBe("verifiee");
  });
});

describe("what the reader refuses to guess", () => {
  it("⚠ a length matching no format stays as is, and is declared unreadable", () => {
    const v = verifyMrz(`IDFRA${"X".repeat(60)}`, { nom: "VERLANCOURT" });
    expect(v.statut).toBe("illisible");
    expect(v.motif).toContain("ne correspond à aucun format officiel");
    expect(v.controles).toEqual([{ libelle: "Format de la zone optique", ok: false }]);
  });

  it("⚠ without a birth date to mark the cut, the first line is not cut at random", () => {
    // The landmark is the first digit following a chevron, once past the header
    // and number. A copy that left no digit gives no landmark, and guessing the
    // cut would make up check digits.
    const withoutDigit = `IDFRAABCDEFGHIJKLMNOPQRSTUVWXYZ${"<".repeat(14)}DUBOISNEUF<<AMELIE${"<".repeat(10)}`;
    expect(verifyMrz(withoutDigit, { nom: "DUBOISNEUF" }).statut).toBe("illisible");
  });

  it("⚠ the same cut is refused when the band already arrives in two pieces", () => {
    const head = `IDFRAABCDEFGHIJKLMNOPQRSTUVWXYZ${"<".repeat(20)}`;
    const names = `DUBOISNEUF<<AMELIE${"<".repeat(14)}`;
    expect(verifyMrz(`${head}\n${names}`, { nom: "DUBOISNEUF" }).statut).not.toBe("verifiee");
  });

  it("⚠ two lines whose second is not a names line are not glued back", () => {
    // The copy slid the start of line 2 to the end of line 1: the second line no
    // longer carries a names zone, so nothing says where to cut.
    const v = verifyMrz(`${TD3[0]}${TD3[1].slice(0, 5)}\n${TD3[1].slice(5)}`, TD3_FIELDS);
    expect(v.statut).toBe("corroboree");
    // The passport is still read as a passport: the surname comes from line 1.
    expect(v.champsMrz?.nom).toBe("MARBROUSSE");
  });

  it("⚠ a names line that does not START the line is not used as a cut landmark", () => {
    const v = verifyMrz(`${TD1[0]}${TD1[1]}\n<<${TD1[2]}`, TD1_FIELDS);
    expect(v.statut).not.toBe("verifiee");
  });

  it("⚠⚠ three lines returned out of order do not make a 2021 card", () => {
    // The names zone opens the LAST line of a TD1: found in the first half of the
    // band, it proves no layout.
    const shuffled = TD1[0] + TD1[2] + TD1[1];
    expect(verifyMrz(shuffled, TD1_FIELDS).statut).not.toBe("verifiee");
  });

  it("⚠ a passport whose copy stopped halfway is not split in two", () => {
    expect(verifyMrz(TD3[0].slice(0, 29), TD3_FIELDS).statut).toBe("illisible");
  });

  it("⚠ a band starting with neither P nor I is only split on a normative length", () => {
    // 90 characters: the length of a 2021+ ID card, the only fallback left when
    // the structure said nothing certain.
    const withoutHeader = `ZZ${singleBlock(TD1).slice(2)}`;
    expect(verifyMrz(withoutHeader, TD1_FIELDS).controles.map((c) => c.libelle)).not.toContain("Format de la zone optique");
    // 88 characters without a recognisable names zone: split into two lines of
    // 44, but no format is recognised afterwards.
    expect(verifyMrz("ID" + "7".repeat(86), { nom: "VERLANCOURT" }).statut).not.toBe("verifiee");
  });
});

/* ═════════════════════════ The repairs ═══════════════════════════ */

describe("the repairs, each validated by the standard and never by guesswork", () => {
  it('⚠⚠ an "O" read in place of a zero in the composite check digit is repaired', () => {
    // The incident that made the composite check digit count in the score: while
    // only line by line checks were counted, a repair that ONLY fixed that
    // character raised nothing, and was dropped.
    const damaged = [TD2[0], damage(TD2[1], 35, "O")];
    const v = verifyMrz(toLines(damaged), TD2_FIELDS);
    expect(v.bandeReparee).toBe(true);
    expect(v.statut).toBe("verifiee");
  });

  it("⚠ a repair that makes no additional check pass is dropped", () => {
    // "G" reads "6" in a numeric zone, but the expected check digit is a 9: the
    // repaired band is no better than the one read.
    const damaged = [TD2[0], damage(TD2[1], 33, "G")];
    const v = verifyMrz(toLines(damaged), TD2_FIELDS);
    expect(v.bandeReparee).toBeUndefined();
    expect(v.statut).not.toBe("verifiee");
  });

  it("⚠⚠ a miscounted filler chevron is restored, and the failing check passes", () => {
    // Almost none of the documents read carried a band of normative length:
    // counting twenty identical chevrons on a photo is not what a visual reading
    // does best, and check digits apply to POSITIONS.
    const damaged = [TD2[0], TD2[1].replace("MARIE<<", "MARIE<")];
    const v = verifyMrz(toLines(damaged), TD2_FIELDS);
    expect(v.bandeRealignee).toBe(true);
    expect(v.champsMrz?.dateNaissance).toBe("1962-07-19");
  });

  it("⚠⚠ the composite check digit, which spans several lines, has its own realignment", () => {
    // Each line passed its own checks, and the composite check digit was computed
    // on shifted positions: line by line realignment could not catch it.
    const damaged = [TD1[0], TD1[1].replace("<<<<<<<<<<<0", "<<<<<<<<<<0"), TD1[2]];
    const v = verifyMrz(toLines(damaged), TD1_FIELDS);
    expect(v.bandeRealignee).toBe(true);
    expect(v.statut).toBe("verifiee");
  });

  it("⚠ a line that no chevron can bring back to the standard stays as is", () => {
    // Beyond two characters of difference, it is no longer a miscounted chevron:
    // it is a truncated line or two lines stuck together, and we do not guess.
    const tooShort = "8503120F3509043FRA<<<<<<<<<<<<<0";
    expect(realignMrzLines("TD1", [TD1[0], tooShort, TD1[2]])[1]).toBe(tooShort);
    // A line without any chevron offers no filler to adjust.
    const withoutChevron = "8503120F3509043FRA12345678901";
    expect(realignMrzLines("TD1", [TD1[0], withoutChevron, TD1[2]])[1]).toBe(withoutChevron);
    // Isolated chevrons cannot give back the two extra characters.
    const isolatedChevrons = "8503120F3509043FRA<1<2<3<4<5<6<7";
    expect(realignMrzLines("TD1", [TD1[0], isolatedChevrons, TD1[2]])[1]).toBe(isolatedChevrons);
  });

  it("⚠ the names line is NEVER realigned: nothing could prove it", () => {
    // A moved "<<" separator would change the name read.
    const shortNames = TD1[2].slice(0, 28);
    expect(realignMrzLines("TD1", [TD1[0], TD1[1], shortNames])[2]).toBe(shortNames);
  });

  it("a band where everything already matches is not touched", () => {
    expect(realignMrzLines("TD1", TD1)).toEqual(TD1);
    expect(realignMrzLines("TD3", TD3)).toEqual(TD3);
  });
});

/* ══════════════════ The boundary between proof and consistency ═════════════ */

describe('"verified" is only used for a proof', () => {
  it('⚠⚠ failing check digits give "corroborated", never "verified"', () => {
    const v = verifyMrz(toLines(PASSPORT_LOST_CHECK_DIGIT), TD3_FIELDS);
    expect(v.statut).toBe("corroboree");
    expect(v.mode).toBe("concordance");
  });

  it("⚠ a corroborated band sets the NAMES, but neither date nor number", () => {
    // Check digits cover line 2: a noisy line 2 says nothing about the names
    // line. Copying the dates, however, would give credit to noise, since they are
    // exactly what the check digits protect.
    const v = verifyMrz(toLines(PASSPORT_LOST_CHECK_DIGIT), TD3_FIELDS);
    expect(v.champsMrz?.nom).toBe("MARBROUSSE");
    expect(v.champsMrz?.premierPrenom).toBe("THEOPHILE");
    expect(v.champsMrz?.dateNaissance).toBeNull();
    expect(v.champsMrz?.dateExpiration).toBeNull();
    expect(v.champsMrz?.sexe).toBeNull();
    expect(v.champsMrz?.numeroDocument).toBeNull();
  });

  it("⚠ a clean band with one wrong check digit does NOT indict the document", () => {
    // A reading that confuses a 7 and an 8 produces exactly this, and it is
    // commonplace: the "clean band = suspicious document" safeguard was removed.
    const v = verifyMrz(toLines(PASSPORT_LOST_CHECK_DIGIT), TD3_FIELDS);
    expect(v.statut).not.toBe("incoherence");
  });

  it("fewer than three fields found: the zone is declared unreadable, without an alert on the document", () => {
    const v = verifyMrz(toLines(PASSPORT_LOST_CHECK_DIGIT), { nom: "GRANDVILLIERS" });
    expect(v.statut).toBe("illisible");
    expect(v.motif).toContain("chiffres de contrôle faux");
    expect(v.motif).toContain("la pièce n'est pas mise en cause");
  });

  it("the reason says what was found anyway, in singular and plural", () => {
    const single = verifyMrz(toLines(PASSPORT_LOST_CHECK_DIGIT), { nom: "MARBROUSSE", dateNaissance: "1990-01-01" });
    expect(single.motif).toContain("introuvable dans la bande (en revanche nom concorde)");

    const two = verifyMrz(toLines(PASSPORT_LOST_CHECK_DIGIT), {
      nom: "MARBROUSSE",
      dateNaissance: "1979-11-23",
      dateExpiration: "2040-01-01",
      numeroDocument: "ZZZZ99999",
    });
    expect(two.motif).toContain("introuvables dans la bande");
    expect(two.motif).toContain("concordent");
  });

  it("a consistency check does without the surname when the document gave none", () => {
    // The BACK of a card carries no plain name: only height, address, dates and
    // the band.
    const v = verifyMrz(toLines(PASSPORT_LOST_CHECK_DIGIT), {
      dateNaissance: "1979-11-23",
      dateExpiration: "2031-05-07",
      numeroDocument: "22ZZ44556",
    });
    expect(v.statut).toBe("corroboree");
    expect(v.controles.map((c) => c.libelle)).not.toContain("Nom présent dans la zone");
  });

  it("the reason counts the extra and the missing characters", () => {
    const damaged = [TD1[0], damage(TD1[1], 6, "0"), `${TD1[2]}XX`];
    const v = verifyMrz(toLines(damaged), { nom: "VERLANCOURT", dateNaissance: "1990-01-01" });
    expect(v.statut).toBe("illisible");
    expect(v.motif).toContain("recopie bruitée");
    expect(v.motif).toContain("caractère(s) en trop");

    const truncatedBand = [TD1[0], damage(TD1[1], 6, "0"), TD1[2].slice(0, 27)];
    expect(verifyMrz(toLines(truncatedBand), { nom: "VERLANCOURT" }).motif).toContain("caractère(s) manquant(s)");
  });

  it("⚠⚠ a document in someone else's name stays rejected, check digits or not", () => {
    // The remaining safeguard: a band belonging to a third party carries none of
    // the file's names. Without it, a mandate would go out in a stranger's name.
    const other = td3Band({
      nom: "GRANDVILLIERS",
      prenoms: ["SOLENE"],
      doc: "22ZZ44556",
      naissance: "791123",
      sexe: "F",
      expiration: "310507",
    });
    const v = verifyMrz(toLines(other), TD3_FIELDS);
    expect(v.statut).toBe("incoherence");
    expect(v.motif).toContain("le nom de la bande ne correspond pas");
    expect(v.champsMrz).toBeUndefined();
  });

  it("⚠⚠ surname and given name swapped by the visual reading: the band says so, and it is not a contradiction", () => {
    const v = verifyMrz(toLines(TD1), { ...TD1_FIELDS, nom: "AMANDINE" });
    expect(v.statut).toBe("verifiee");
    expect(v.nomsInverses).toBe(true);
    expect(v.controles.map((c) => c.libelle)).toContain("Nom concordant (nom et prénoms inversés par la lecture visuelle)");
  });

  it("⚠ the remaining gaps decide nothing: the band prevails, they are only reported", () => {
    const v = verifyMrz(toLines(TD1), {
      ...TD1_FIELDS,
      dateNaissance: "1985-03-21",
      dateExpiration: "2023-09-04",
      sexe: "M",
      numeroDocument: "Z9Z9Z9Z9Z",
    });
    expect(v.statut).toBe("verifiee");
    const labels = v.controles.map((c) => c.libelle).join(" | ");
    expect(labels).toContain("Date de naissance corrigé par la bande");
    expect(labels).toContain("Date d'expiration corrigé par la bande");
    expect(labels).toContain("Sexe corrigé par la bande");
    expect(labels).toContain("N° de document corrigé par la bande");
  });

  it("a document with no field read is still verified on its check digits alone", () => {
    expect(verifyMrz(toLines(TD1), {}).statut).toBe("verifiee");
  });

  it("⚠ a band without a given name cannot rescue a surname that does not match it", () => {
    // The back carries only the surname: there is no given name in which to find
    // the word the visual reading put in the "nom" field.
    const v = verifyMrz(toLines(NO_GIVEN_NAME), { nom: "GRANDVILLIERS" });
    expect(v.statut).toBe("incoherence");
    expect(v.nomsInverses).toBeUndefined();
  });

  it("⚠ a chevron lost in the names line: no more separator, so no more certified given name", () => {
    const v = verifyMrz(toLines(NAMES_WITHOUT_SEPARATOR), { nom: "VERLANCOURT" });
    expect(v.statut).toBe("verifiee");
    expect(v.champsMrz?.premierPrenom).toBeNull();
    expect(v.champsMrz?.prenomsZone).toBeNull();
  });

  it("⚠ a surname reduced to one letter is not certified: a wrong name is worth less than no name", () => {
    const v = verifyMrz(toLines(ONE_LETTER_NAME), { nom: "VERLANCOURT" });
    expect(v.statut).toBe("verifiee");
    expect(v.champsMrz?.nom).toBeNull();
  });

  it("⚠ an unspecified sex and an uncopied number are not certified either", () => {
    // The check digits match, but the standard allows an unspecified sex and the
    // copy left nothing of the number: only what is written is certified.
    const incomplete = td1Band({
      nom: "VERLANCOURT",
      prenoms: ["AMANDINE"],
      doc: "",
      naissance: "850312",
      sexe: "<",
      expiration: "350904",
    });
    const v = verifyMrz(toLines(incomplete), TD1_FIELDS);
    expect(v.statut).toBe("verifiee");
    expect(v.champsMrz?.sexe).toBeNull();
    expect(v.champsMrz?.numeroDocument).toBeNull();
  });

  it("the BIRTH name is a candidate on a par with the married name", () => {
    // The visual reading had put the birthplace in the birth name: both names are
    // candidates, one is enough to match.
    const v = verifyMrz(toLines(TD1), { ...TD1_FIELDS, nom: "GRANDVILLIERS", nomNaissance: "VERLANCOURT" });
    expect(v.statut).toBe("verifiee");
  });
});

/* ══════════════ Readings stored before 27/08/2026 ═══════════════ */

describe("reclassifying a verdict written before 27/08/2026", () => {
  it('⚠⚠ a "vérifiée" in consistency mode becomes "corroborée" again', () => {
    const corroborated = verifyMrz(toLines([TD3[0], damage(TD3[1], 9, "<")]), TD3_FIELDS);
    const legacy = { ...corroborated, statut: "verifiee" } satisfies MrzVerdict;
    expect(reclassifyLegacyMrzVerdict(legacy).statut).toBe("corroboree");
  });

  it("a real proof is not downgraded along the way", () => {
    const v = verifyMrz(toLines(TD1), TD1_FIELDS);
    expect(reclassifyLegacyMrzVerdict(v)).toBe(v);
    expect(reclassifyLegacyMrzVerdict(v).statut).toBe("verifiee");
  });
});

/* ═══════════ Reading the band's name, without verifying anything ═══════════════ */

describe("the name written in the band, read at the standard's positions", () => {
  it("the three layouts return the surname and given names, and say where the reading comes from", () => {
    expect(readMrzName(toLines(TD1))).toEqual({
      nom: "VERLANCOURT",
      prenoms: ["AMANDINE", "CLEMENCE"],
      format: "TD1",
    });
    expect(readMrzName(toLines(TD3))).toEqual({
      nom: "MARBROUSSE",
      prenoms: ["THEOPHILE", "LUCIEN"],
      format: "TD3",
    });
    expect(readMrzName(singleBlock(TD2))).toEqual({
      nom: "BELFONTAINE",
      prenoms: ["ODILE", "MARIE"],
      format: "TD2",
    });
  });

  it("⚠⚠ on a pre-2021 card, the SURNAME of line 1 comes out, not the first given name", () => {
    // The "first double chevron" landmark gave the GIVEN NAME on every pre-2021
    // card, and the sending presented a misread band as a doubtful document.
    expect(readMrzName(toLines(TD2))?.nom).toBe("BELFONTAINE");
    expect(readMrzName(toLines(TD2))?.nom).not.toBe("ODILE");
  });

  it("⚠ a names line ALONE is read, without a format", () => {
    expect(readMrzName(`VERLANCOURT<<AMANDINE${"<".repeat(9)}`)).toEqual({
      nom: "VERLANCOURT",
      prenoms: ["AMANDINE"],
      format: null,
    });
  });

  it("⚠ a band carrying digits without a recognised format returns NOTHING", () => {
    // We do not guess a name in a copy we cannot split.
    expect(readMrzName("9304567<<AMELIE<<DUBOISNEUF")).toBeNull();
  });

  it("⚠ without a double chevron, we do not guess where the surname ends", () => {
    // A lost chevron: a name that would be the whole line is worth less than no
    // name at all.
    expect(readMrzName(`BELFONTAINE<ODILE<MARIE${"<".repeat(9)}`)).toBeNull();
  });

  it("⚠ a zone without a given name after its double chevron returns nothing", () => {
    expect(readMrzName(`VERLANCOURT<<A<B<C${"<".repeat(12)}`)).toBeNull();
    expect(readMrzName(toLines(NO_GIVEN_NAME))).toBeNull();
  });

  it("⚠ a names line without ANY double chevron does not say where the surname ends", () => {
    expect(readMrzName(toLines(NAMES_WITHOUT_SEPARATOR))).toBeNull();
  });

  it("⚠ a single letter before the double chevron is copy noise, not a name", () => {
    expect(readMrzName(toLines(ONE_LETTER_NAME))).toBeNull();
  });

  it("a missing or blank band returns nothing", () => {
    expect(readMrzName(null)).toBeNull();
    expect(readMrzName(undefined)).toBeNull();
    expect(readMrzName("   ")).toBeNull();
  });
});

/* ════════ Deciding between two birth dates by the check digit alone ══════════ */

describe("which of these birth dates does the band validate", () => {
  it("⚠⚠ two readings of the same card, and the band decides", () => {
    // Two readings (front then back) returned two years. The band validates only
    // one, yet the record went out with the first one at hand.
    expect(mrzConfirmedBirthDate(singleBlock(TD1), ["1980-03-12", "1985-03-12"])).toBe("1985-03-12");
  });

  it("no candidate validated: nothing, rather than the first one at hand", () => {
    expect(mrzConfirmedBirthDate(singleBlock(TD1), ["1980-03-12", "1977-07-07"])).toBeNull();
  });

  it("a candidate that is not a date, or not a string, is skipped", () => {
    expect(mrzConfirmedBirthDate(singleBlock(TD1), [null, undefined, "12/03/1985", "1985-03-12"])).toBe("1985-03-12");
  });

  it("⚠ a date followed by something other than its check digit is searched FURTHER in the band", () => {
    // The same six-digit sequence may appear elsewhere by chance: we do not stop
    // at the first match.
    expect(mrzConfirmedBirthDate(`850312X${singleBlock(TD1)}`, ["1985-03-12"])).toBe("1985-03-12");
  });

  it("⚠ a copy truncated right after the date proves nothing", () => {
    expect(mrzConfirmedBirthDate(`${"X".repeat(20)}850312`, ["1985-03-12"])).toBeNull();
  });

  it("a missing or blank band validates no date", () => {
    expect(mrzConfirmedBirthDate(null, ["1985-03-12"])).toBeNull();
    expect(mrzConfirmedBirthDate("   ", ["1985-03-12"])).toBeNull();
  });
});

/* ════════════ The expiry date the band carries ══════════════════ */

describe("the expiry date carried by the band", () => {
  it("⚠⚠ it also returns its six digits: the century is GUESSED, it is not compared", () => {
    // "350904" reads 1935 or 2035 and the date always picks 20xx. Comparing a read
    // date with the rebuilt date alone made up a reassurance.
    expect(readMrzExpiry(toLines(TD1))).toEqual({ aammjj: "350904", date: "2035-09-04" });
    expect(readMrzExpiry(toLines(TD3))).toEqual({ aammjj: "310507", date: "2031-05-07" });
  });

  it("the visual reading said expired, the band says valid", () => {
    expect(mrzConfirmedExpiryDate(singleBlock(TD1))).toBe("2035-09-04");
    expect(mrzConfirmedExpiryDate(toLines(TD3))).toBe("2031-05-07");
  });

  it("⚠ a pre-2021 ID card has none", () => {
    expect(mrzConfirmedExpiryDate(toLines(TD2))).toBeNull();
  });

  it("a check digit that does not match returns nothing", () => {
    expect(mrzConfirmedExpiryDate(toLines([TD1[0], damage(TD1[1], 14, "9"), TD1[2]]))).toBeNull();
  });

  it("⚠ six digits that do not make a date return nothing, even with a matching check digit", () => {
    const impossibleMonth = td1Band({
      nom: "VERLANCOURT",
      prenoms: ["AMANDINE"],
      doc: "X4K7M2P9Q",
      naissance: "850312",
      sexe: "F",
      expiration: "351304",
    });
    expect(mrzConfirmedExpiryDate(toLines(impossibleMonth))).toBeNull();
  });

  it("a missing, blank or unrecognised format band returns nothing", () => {
    expect(mrzConfirmedExpiryDate(null)).toBeNull();
    expect(mrzConfirmedExpiryDate("   ")).toBeNull();
    expect(mrzConfirmedExpiryDate(`IDFRA${"X".repeat(60)}`)).toBeNull();
  });
});

/* ═══════════════ Fill the empty cells, never overwrite ═════════════ */

describe("filling a document with what the band CERTIFIES", () => {
  it("an empty cell is filled, and the filled field is named", () => {
    const fields: Record<string, unknown> = { nom: "VERLANCOURT" };
    const filled = fillBlanksFromMrz(fields, verifyMrz(toLines(TD1), TD1_FIELDS));
    expect(fields.dateNaissance).toBe("1985-03-12");
    expect(fields.numeroDocument).toBe("X4K7M2P9Q");
    expect(filled).toContain("dateNaissance");
    // The given names list is a working list, not a document field.
    expect(filled).not.toContain("prenomsZone");
    expect(fields.prenomsZone).toBeUndefined();
  });

  it("⚠ NOTHING is ever overwritten: only an empty cell is filled", () => {
    const fields: Record<string, unknown> = { nom: "BELFONTAINE", dateNaissance: "1990-01-01", sexe: 0 };
    const filled = fillBlanksFromMrz(fields, verifyMrz(toLines(TD1), TD1_FIELDS));
    expect(fields.dateNaissance).toBe("1990-01-01");
    // Any value already set counts, even when it is not text.
    expect(fields.sexe).toBe(0);
    expect(filled).not.toContain("dateNaissance");
    expect(filled).not.toContain("sexe");
  });

  it("a blank cell counts as empty", () => {
    const fields: Record<string, unknown> = { dateNaissance: "   " };
    fillBlanksFromMrz(fields, verifyMrz(toLines(TD1), TD1_FIELDS));
    expect(fields.dateNaissance).toBe("1985-03-12");
  });

  it("⚠ a field the band does not carry stays empty", () => {
    // A pre-2021 card has no expiry date in its band.
    const fields: Record<string, unknown> = {};
    fillBlanksFromMrz(fields, verifyMrz(toLines(TD2), TD2_FIELDS));
    expect(fields.dateExpiration).toBeUndefined();
    expect(fields.dateNaissance).toBe("1962-07-19");
  });

  it("⚠⚠ a merely corroborated band fills NO cell", () => {
    // Setting a value nothing attests, in a cell nobody would later question.
    const fields: Record<string, unknown> = {};
    const v = verifyMrz(toLines([TD3[0], damage(TD3[1], 9, "<")]), TD3_FIELDS);
    expect(fillBlanksFromMrz(fields, v)).toEqual([]);
    expect(fields).toEqual({});
  });

  it("an unreadable band fills nothing either", () => {
    const fields: Record<string, unknown> = {};
    expect(fillBlanksFromMrz(fields, verifyMrz(`IDFRA${"X".repeat(60)}`, {}))).toEqual([]);
  });
});

/* ═══════════ Aligning the visual zone on the verified band ═══════════ */

describe("the verified band prevails over the visual zone, field by field", () => {
  const verdictTd1 = () => verifyMrz(toLines(TD1), TD1_FIELDS);

  it("⚠⚠ dates, sex and number: the band replaces any different visual value", () => {
    const fields: Record<string, unknown> = {
      nom: "VERLANCOURT",
      dateNaissance: "1985-12-03",
      dateExpiration: "2023-09-04",
      sexe: "M",
      numeroDocument: "Z9Z9Z9Z9Z",
    };
    const corrected = reconcileWithMrz(fields, verdictTd1());
    expect(fields.dateNaissance).toBe("1985-03-12");
    expect(fields.dateExpiration).toBe("2035-09-04");
    expect(fields.sexe).toBe("F");
    expect(fields.numeroDocument).toBe("X4K7M2P9Q");
    expect(corrected).toEqual(expect.arrayContaining(["dateNaissance", "dateExpiration", "sexe", "numeroDocument"]));
  });

  it("an empty or missing cell is not corrected: correcting it would be inventing", () => {
    const fields: Record<string, unknown> = { nom: "VERLANCOURT", dateNaissance: "   ", sexe: null };
    const corrected = reconcileWithMrz(fields, verdictTd1());
    expect(fields.dateNaissance).toBe("   ");
    expect(fields.sexe).toBeNull();
    expect(corrected).not.toContain("dateNaissance");
  });

  it("⚠ a field the band does not certify is left as is", () => {
    const fields: Record<string, unknown> = { nom: "BELFONTAINE", dateExpiration: "2019-01-01" };
    reconcileWithMrz(fields, verifyMrz(toLines(TD2), TD2_FIELDS));
    expect(fields.dateExpiration).toBe("2019-01-01");
  });

  it("⚠⚠ surname and given name swapped: BOTH are put back in order", () => {
    // Correcting the birth name alone would leave the given name in the "nom"
    // field, and the same value would end up in both fields.
    const fields: Record<string, unknown> = { nom: "AMANDINE", prenoms: "Verlancourt" };
    const v = verifyMrz(toLines(TD1), { nom: "AMANDINE" });
    const corrected = reconcileWithMrz(fields, v);
    expect(fields.nom).toBe("VERLANCOURT");
    expect(corrected).toContain("nom");
  });

  it("a swap reported while the surname read is already right corrects nothing", () => {
    const fields: Record<string, unknown> = { nom: "VERLANCOURT" };
    const v = verifyMrz(toLines(TD1), { nom: "AMANDINE" });
    expect(reconcileWithMrz(fields, v)).not.toContain("nom");
  });

  it("⚠⚠ the surname read is actually a given name, and only the band separates them", () => {
    // The same value in both fields never happens on a real document.
    const fields: Record<string, unknown> = { nom: "AMANDINE", nomNaissance: "VERLANCOURT", prenoms: "Amandine Clémence" };
    const v = verifyMrz(toLines(TD1), { nom: "AMANDINE", nomNaissance: "VERLANCOURT" });
    expect(v.nomsInverses).toBeUndefined();
    const corrected = reconcileWithMrz(fields, v);
    expect(fields.nom).toBe("VERLANCOURT");
    expect(corrected).toContain("nom");
  });

  it("⚠ a compound surname with only one word being a given name is NOT touched", () => {
    // Overwriting it would lose a real name: a married person's married name
    // legitimately differs from the band.
    const fields: Record<string, unknown> = { nom: "MARTINET AMANDINE", nomNaissance: "VERLANCOURT" };
    reconcileWithMrz(fields, verifyMrz(toLines(TD1), { nomNaissance: "VERLANCOURT" }));
    expect(fields.nom).toBe("MARTINET AMANDINE");
  });

  it("⚠ the BIRTH name is corrected only if neither contains the other", () => {
    const foreign: Record<string, unknown> = { nom: "VERLANCOURT", nomNaissance: "GRANDVILLIERS" };
    expect(reconcileWithMrz(foreign, verdictTd1())).toContain("nomNaissance");
    expect(foreign.nomNaissance).toBe("VERLANCOURT");

    // The married name is the fallback when the birth name is empty.
    const byName: Record<string, unknown> = { nom: "VERLANCOURT", nomNaissance: "  " };
    expect(reconcileWithMrz(byName, verdictTd1())).not.toContain("nomNaissance");

    // With no name at all, nothing to compare: we do not invent a birth name.
    const nothing: Record<string, unknown> = {};
    expect(reconcileWithMrz(nothing, verdictTd1())).toEqual([]);
    expect(nothing.nomNaissance).toBeUndefined();
  });

  it("⚠⚠ given names are compared word by word, and the visual accents are kept", () => {
    // "Samira Malina" where the band says SAMIRA<MELINA: the consistency check did
    // not compare given names, and the wrong given name went out on a mandate.
    const fields: Record<string, unknown> = { nom: "VERLANCOURT", prenoms: "Amandine Clémentine" };
    const corrected = reconcileWithMrz(fields, verdictTd1());
    expect(fields.prenoms).toBe("Amandine CLEMENCE");
    expect(corrected).toContain("prenoms");
  });

  it("⚠ a band word that is a PREFIX of the visual word is a truncation: the full visual word stays", () => {
    const truncated = td1Band({
      nom: "VERLANCOURT",
      prenoms: ["AMANDINE", "CLEM"],
      doc: "X4K7M2P9Q",
      naissance: "850312",
      sexe: "F",
      expiration: "350904",
    });
    const fields: Record<string, unknown> = { nom: "VERLANCOURT", prenoms: "Amandine Clémence" };
    const corrected = reconcileWithMrz(fields, verifyMrz(toLines(truncated), { nom: "VERLANCOURT" }));
    expect(fields.prenoms).toBe("Amandine Clémence");
    expect(corrected).not.toContain("prenoms");
  });

  it("⚠ an extra given name carried by the band is appended, a given name it lacks is kept", () => {
    const missing: Record<string, unknown> = { nom: "VERLANCOURT", prenoms: "Amandine" };
    expect(reconcileWithMrz(missing, verdictTd1())).toContain("prenoms");
    expect(missing.prenoms).toBe("Amandine CLEMENCE");

    const additional: Record<string, unknown> = { nom: "VERLANCOURT", prenoms: "Amandine Clémence Solange" };
    reconcileWithMrz(additional, verdictTd1());
    expect(additional.prenoms).toBe("Amandine Clémence Solange");
  });

  it("an empty given names cell is not filled here: that is the filling step's job", () => {
    const fields: Record<string, unknown> = { nom: "VERLANCOURT", prenoms: "   " };
    reconcileWithMrz(fields, verdictTd1());
    expect(fields.prenoms).toBe("   ");
  });

  it("⚠ a corroborated band sets the names, and only them", () => {
    // ⚠ "Lucienne" would not do to test it: a visual given name that STARTS with
    // the band's one passes for a truncation, and the visual one wins on purpose.
    // A real divergence is needed.
    const fields: Record<string, unknown> = { nom: "MARBROUSSE", prenoms: "Théophile Lucas", dateNaissance: "1990-01-01" };
    const v = verifyMrz(toLines([TD3[0], damage(TD3[1], 9, "<")]), TD3_FIELDS);
    const corrected = reconcileWithMrz(fields, v);
    expect(fields.prenoms).toBe("Théophile LUCIEN");
    expect(fields.dateNaissance).toBe("1990-01-01");
    expect(corrected).not.toContain("dateNaissance");
  });

  it("⚠ without a certified surname in the band, nothing is aligned on it", () => {
    const v = verifyMrz(toLines(ONE_LETTER_NAME), { nom: "VERLANCOURT" });
    const fields: Record<string, unknown> = { nom: "VERLANCOURT", nomNaissance: "GRANDVILLIERS" };
    expect(reconcileWithMrz(fields, v)).not.toContain("nomNaissance");
    expect(fields.nomNaissance).toBe("GRANDVILLIERS");
  });

  it("⚠ without a given name in the band, the surname read is never requalified as a given name", () => {
    // The band is the only source that separates the two fields: when it carries
    // no given name, it settles nothing.
    const v = verifyMrz(toLines(NO_GIVEN_NAME), { nom: "VERLANCOURT" });
    const fields: Record<string, unknown> = { nom: "AMANDINE", nomNaissance: "VERLANCOURT" };
    reconcileWithMrz(fields, v);
    expect(fields.nom).toBe("AMANDINE");
  });

  it("an unreadable or missing band corrects nothing", () => {
    const fields: Record<string, unknown> = { nom: "VERLANCOURT", dateNaissance: "1990-01-01" };
    expect(reconcileWithMrz(fields, verifyMrz(`IDFRA${"X".repeat(60)}`, {}))).toEqual([]);
    expect(reconcileWithMrz(fields, verifyMrz(null, {}))).toEqual([]);
    expect(fields.dateNaissance).toBe("1990-01-01");
  });
});
