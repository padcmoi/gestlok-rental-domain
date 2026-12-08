/**
 * SEARCH EVERYWHERE, RATHER THAN WHERE I HAD PLANNED.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS ENGINE EXISTS (the agency, 2026-08-16)
 *
 * "Build a generic engine that keeps everything you discover in memory,
 * because the goal is not that every time I have to step in to tell you to
 * search better. Search everything before answering."
 *
 * All the defects seen on screen that day had THE SAME CAUSE: a list of paths
 * written by hand, and wrong in a different way each time. The detail of each
 * case is instructive, because no careful review would have caught more than
 * one of them:
 *
 *   - the measured area was in `resume`, not in the planned field, which
 *     exists but which the engine had not filled on that document;
 *   - the easements came from the deed's SECOND pass, stored elsewhere;
 *   - the property tax address was in an ARRAY of properties;
 *   - the TEOM too, in the same array.
 *
 * A list of paths is a bet on the shape of what will be read. This file
 * replaces the bet with a SEARCH: it walks down everything a document
 * returned, and keeps what looks like what is sought.
 *
 * ⚠ THE PATH TABLE IS NOT REMOVED, AND MUST NOT BE. It stays the PRIORITY
 * source: it says where the value is supposed to be, hence which one to keep
 * first. The search only adds what the table missed, and
 * `discoveredFieldPaths()` names the places found outside the table, so that
 * they get added to it.
 *
 * ⚠ THIS IS NOT A GUESSING ENGINE. Three barriers keep it from picking up
 * anything: the field name must belong to the need's vocabulary, the value
 * must have the right SHAPE, and some words are explicitly excluded (the
 * Carrez area is not the living area).
 */

import { MRZ_CHECK_SUSPENDED } from "../identity/mrz-check-suspension";
import { isSamePerson, significantNameWords } from "../owner-file/owner-identity-cross-check";
import { readMrzName, verifyMrz } from "../identity/mrz-reader";
import type { DocumentKind, RegisteredDocumentReading, DocumentReadingRegistry } from "./document-reading-registry";

/** A value found, and the EXACT place where it was found. */
export type ReadingSearchHit = {
  valeur: string;
  /** The real path in what the document returned, arrays walked through. */
  chemin: string;
  documentId: string;
  nature: DocumentKind;
};

/* ═══════════════════════════════════════════ Walking down the tree ══════ */

/**
 * All the leaves of an object, with their path.
 *
 * ⚠ ARRAYS ARE WALKED THROUGH WITHOUT LEAVING AN INDEX IN THE PATH. The two
 * properties of a property tax notice therefore give the same path
 * `taxe.proprietes.adresse` twice, with two different values: that is exactly
 * what is needed to offer both to the manager.
 *
 * The depth is bounded: a structure referencing itself would make the search
 * run forever, and the screen would wait forever.
 */
const leaves: (value: unknown, path?: string, depth?: number) => Generator<{ chemin: string; valeur: unknown }> = function* (
  value,
  path = "",
  depth = 0
) {
  if (depth > 12) return;
  if (value === null || value === undefined) return;
  if (Array.isArray(value)) {
    for (const e of value) yield* leaves(e, path, depth + 1);
    return;
  }
  if (typeof value === "object") {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      yield* leaves(child, path ? `${path}.${key}` : key, depth + 1);
    }
    return;
  }
  yield { chemin: path, valeur: value };
};

/** Reduces a word to its letters, to compare "surfaceHabitable" and "surface". */
function pathWords(path: string) {
  return path
    .split(".")
    .pop()!
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/* ═════════════════════════════════════════════ Expected shapes ══════════ */

/** A number of m², bare or buried in a sentence. */
function areas(value: unknown) {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 && value < 10000 ? [String(value)] : [];
  }
  if (typeof value !== "string") return [];
  // A lone number in an area field is an area.
  const bare = Number(value.replace(",", ".").trim());
  if (Number.isFinite(bare) && bare > 0 && bare < 10000) return [String(bare)];
  const out: string[] = [];
  const pattern = /(\d{1,4}(?:[.,]\d{1,2})?)\s*m(?:²|2)(?![a-z0-9])/gi;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(value)) !== null) {
    const raw = m[1];
    if (!raw) continue;
    // ⚠ "DPE D, consommation 123 kWh/m²/an": the number does come before "m²".
    // Without this exclusion, a consumption became a living area.
    const before = value.slice(Math.max(0, m.index - 12), m.index).toLowerCase();
    if (/kwh|kg|co2|€|eur|\/m/.test(before)) continue;
    out.push(raw.replace(",", "."));
  }
  return out;
}

/** A sum of money, bare or in words followed by the unit. */
function amounts(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? [String(value)] : [];
  if (typeof value !== "string") return [];
  const bare = Number(value.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(bare) ? [String(bare)] : [];
}

/**
 * A YEAR, AND NOTHING BUT THE YEAR.
 *
 * ⚠ The agency's finding of 16/08/2026: the deed's "year" field carried a whole
 * paragraph ("Acquisition en l'état futur d'achèvement par acte du [date]
 * (origine de propriété...)") and the search showed it AS IS under
 * "Année d'achèvement de l'immeuble". But the chain of title TRACES EVERY
 * TRANSFER since construction: almost every building was sold new one day.
 * The paragraph therefore suggested that THIS property had been bought off
 * plan, which is wrong.
 *
 * Only the year is kept, the only thing asked for here. Bounds: 1700 (real old
 * buildings) to the coming year (planned delivery).
 */
function years(value: unknown) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1700 && value <= 2100 ? [String(value)] : [];
  }
  if (typeof value !== "string") return [];
  const out: string[] = [];
  for (const m of value.matchAll(/\b(1[789]\d{2}|20\d{2})\b/g)) {
    const year = m[1];
    if (!out.includes(year)) out.push(year);
  }
  return out;
}

/** Any readable scalar, as written. */
function rawText(value: unknown) {
  if (typeof value === "boolean" || value === null || value === undefined) return [];
  if (typeof value === "object") return [];
  // A reading is JSON data: a function is never a readable scalar.
  const scalar =
    typeof value === "string"
      ? value
      : typeof value === "number" || typeof value === "bigint"
        ? String(value)
        : typeof value === "symbol"
          ? value.toString()
          : "";
  const t = scalar.trim();
  if (!t || /^[{[]/.test(t)) return [];
  return [t];
}

/* ═════════════════════════════════════════════ The vocabulary ═══════════ */

type Vocabulary = {
  /** The words a field name must contain to be a candidate. */
  cles: RegExp;
  /** The words that DISQUALIFY a field, even when `cles` matches. */
  exclure?: RegExp;
  /**
   * Full paths to leave out, when the field name alone is not enough.
   *
   * ⚠ SOME ARE NEEDED, AND THE FIRST CASE SAYS IT ALL: in the deed, `adresse`
   * is the address OF THE PROPERTY, not the owner's home, which is read under
   * `detenteurs.domicile`. Same word, opposite notion.
   */
  exclureChemin?: RegExp;
  /** What is accepted as a value, and in which form it is kept. */
  forme?: (value: unknown) => string[];
  /** Restricts the search to some document kinds. */
  natures?: DocumentKind[];
};

/**
 * What each need looks for, in words and in shape.
 *
 * ⚠ A NEED MISSING FROM THIS TABLE IS NOT SEARCHED, it sticks to its paths.
 * On purpose: better find nothing than pick up a homonymous field. This table
 * is completed as a need turns out to be poorly served.
 */
const VOCABULARY: Record<string, Vocabulary> = {
  surfaceHabitable: {
    cles: /surface|superficie|habitable|mesuree/,
    // ⚠ NEITHER CARREZ, NOR LAND, NOR PLOT. The Carrez area is another notion
    // (domain rule: "the living area is NEVER copied"), and the land of a
    // condominium building is not the dwelling.
    exclure: /carrez|terrain|parcelle|sol\b|jardin|balcon|cave|garage/,
    forme: areas,
  },
  // (surfaceCarrez: need removed on 16/08/2026. ⚠ Its key MUST leave this table
  // too: discoveredFieldPaths() loops over this vocabulary, and a discovery for
  // a missing need would show on screen under its raw key.)
  adresseBien: {
    cles: /adresse|localisation|situation/,
    // The address of the TAXPAYER and of the POLICYHOLDER is not the property's.
    exclure: /redevable|souscripteur|siege|titulaire|domicile|notaire|syndic|agence/,
    // ⚠⚠ A RIB NEVER CARRIES A PROPERTY ADDRESS. The agency's finding of
    // 27/08/2026 on file 6836: "the RIB belongs to the owner, so the address
    // is the owner's address, not the property's". The field is just called
    // `adresse`: the word gives nothing away, the DOCUMENT KIND decides. File
    // 6836 thus offered "7 impasse des Glycines, 9999 Exempeldorf", the
    // landlady's Swiss home, as the address of the flat being let.
    //
    // It stays a candidate for the HOME address, where it belongs.
    exclureChemin: /^rib\./,
    forme: rawText,
  },
  domicileMandant: {
    cles: /domicile|adresse/,
    exclure: /logement|bien|siege|immeuble|syndic|notaire|agence/,
    // ⚠⚠ TWO ADDRESSES ON A PROPERTY TAX NOTICE, AND THEY ARE SWAPPED.
    // The agency's clarification, 2026-08-16: "the property tax is sent to the
    // mandator at their known address": that is the FRONT,
    // `taxe.adresseRedevable`. The BACK, where the tax is computed, carries the
    // PROPERTY address, in `taxe.proprietes[].adresse`. The search took the
    // latter as the home: the mandate would have had the owner live in the
    // flat she is letting.
    //
    // ⚠ SAME TRAP IN THE DEED: `acte.adresse` is the property's, the landlord's
    // home is under `detenteurs.domicile`.
    exclureChemin: /^acte\.(adresse|complement|cp|ville)$|^taxe\.proprietes\.adresse$/,
    forme: rawText,
    // The home address is read on the PERSON's documents, not the property's.
    natures: ["cni", "rib", "taxe", "acte"],
  },
  professionMandant: { cles: /profession|metier|qualite/, forme: rawText },
  regimeMatrimonial: { cles: /matrimonial|regime|situation famille/, forme: rawText },
  servitudes: { cles: /servitude|mention particuliere|charge speciale/, forme: rawText },
  syndic: { cles: /syndic|gestionnaire copropriete/, forme: rawText },
  teom: { cles: /teom|ordures|menageres/, forme: amounts },
  numeroFiscal: { cles: /fiscal/, exclure: /titulaire|redevable/, forme: rawText },
  referencesCadastrales: { cles: /cadastr|parcelle|section/, forme: rawText },
  // ⚠ `years` and NOT `rawText`: the year alone (the agency, 16/08/2026: "in
  // construction date just take the year"). A chain of title paragraph shown
  // here made an old transfer look like the way the property was acquired.
  anneeConstruction: { cles: /annee|construction|achevement/, forme: years },
  dpe: { cles: /classe energie|classe|energie/, exclure: /ges/, forme: rawText },
  coproprieteNom: { cles: /copropriete|immatriculation|residence/, forme: rawText },
};

/* ═════════════════════════════════════════════════ The search ═══════════ */

/**
 * Looks for a need EVERYWHERE in what was read.
 *
 * Returns the values found with their real path. The order follows the order
 * of the documents in the registry, hence the reading order, the deed first.
 */
export function searchAllReadings(needKey: string, registry: DocumentReadingRegistry) {
  const out: ReadingSearchHit[] = [];
  const v = VOCABULARY[needKey];
  if (!v) return out;
  const shape = v.forme ?? rawText;
  const seen = new Set<string>();

  for (const doc of Object.values(registry)) {
    if (v.natures && !v.natures.includes(doc.nature)) continue;
    for (const { chemin: path, valeur: value } of leaves(doc.champs)) {
      const words = pathWords(path);
      if (!v.cles.test(words)) continue;
      if (v.exclure?.test(words)) continue;
      if (v.exclureChemin?.test(path)) continue;
      for (const kept of shape(value)) {
        // ⚠ The same value found twice in the SAME document counts once; found
        // in two documents, it counts twice, because two sources that agree is
        // information.
        const fingerprint = `${doc.documentId}|${kept}`;
        if (seen.has(fingerprint)) continue;
        seen.add(fingerprint);
        out.push({
          valeur: kept,
          chemin: path,
          documentId: doc.documentId,
          nature: doc.nature,
        });
      }
    }
  }
  return out;
}

/**
 * WHAT THE SEARCH FOUND WHERE THE TABLE WAS NOT LOOKING.
 *
 * ⚠⚠ THIS IS THE ENGINE'S MEMORY, AND IT EXISTS SO THAT THE AGENCY NO LONGER HAS
 * TO SAY "SEARCH BETTER". Each entry is a real path, seen on a real document,
 * that the table ignored. It is read on screen and copied into
 * `CHEMINS_PAR_BESOIN`: the table learns, instead of being guessed.
 */
export function discoveredFieldPaths(registry: DocumentReadingRegistry, knownPaths: (requirementKey: string) => string[]) {
  const out: Array<{ cleBesoin: string; chemin: string; exemple: string; nature: DocumentKind }> = [];
  const alreadySeen = new Set<string>();
  for (const needKey of Object.keys(VOCABULARY)) {
    const known = new Set(knownPaths(needKey));
    for (const t of searchAllReadings(needKey, registry)) {
      if (known.has(t.chemin)) continue;
      const fingerprint = `${needKey}|${t.chemin}`;
      if (alreadySeen.has(fingerprint)) continue;
      alreadySeen.add(fingerprint);
      out.push({
        cleBesoin: needKey,
        chemin: t.chemin,
        exemple: t.valeur,
        nature: t.nature,
      });
    }
  }
  return out;
}

/* ═════════════════════ Is the document in the mandator's name? ══════════ */

export type DocumentInWrongName = {
  documentId: string;
  libelleGed: string;
  nomFichier: string;
  /** The name read ON the document. */
  nomSurLaPiece: string;
  /** The owner's name, as known elsewhere. Empty when unknown. */
  nomAttendu: string;
  /**
   * Why this identity is rejected.
   *
   * ⚠ THE TWO REASONS ARE NOT HANDLED THE SAME WAY. A different name can be a
   * misfiling: the document exists, it is just in the wrong place. A
   * machine-readable zone that does not verify means the READING is wrong: it
   * must be read again, not refiled.
   */
  motif: "nomDifferent" | "bandeNonVerifiee";
  /** The sentence to show, which proves itself. */
  explication: string;
};

/**
 * AN IDENTITY DOCUMENT THAT IS NOT THE OWNER'S.
 *
 * ⚠⚠ SEEN FOR REAL ON 16/08/2026, AND IT HAD GONE THROUGH WITHOUT A WORD. File
 * 6273 holds a file named `piece_identite_SamiraHADDOUCHE_7f3a1.pdf` which
 * actually contains AGATHE LECLERC'S PASSPORT: the
 * machine-readable zone confirms it (`P<FRLECLERC<<AGATHE<<<`). The engine had
 * read perfectly; the filing in GP1 is what is wrong.
 *
 * The module took this identity as is and presented it as the mandator's. A
 * mandate would have gone out in a stranger's name. The agency: "that is
 * completely wrong [...] who is Leclerc?"
 *
 * ⚠ THE FILE NAME PROVES NOTHING, it is even the opposite here: it carried the
 * right name and the wrong content. Only comparing the CONTENT with the known
 * owner (the deed, GP1) could tell.
 *
 * ⚠ NOTHING IS FIXED, IT IS REPORTED. Maybe the document is misfiled, maybe
 * the file changed hands: the manager decides. But the mandate cannot go out
 * with an identity that is not the mandator's.
 */
/**
 * THE BACK OF A CARD WHOSE FRONT IS ALREADY LINKED TO THE FILE.
 *
 * ⚠⚠ REAL CASE OF 6312, measured on the kept readings. The back of Madame's
 * card carries "KEO" and NOTHING ELSE: the first name is not on it. Compared
 * with the mandators "Jean baptiste Faure" and "Sophea Faure", it shares no
 * word, and so came out as "identity document in another person's name".
 *
 * Yet its FRONT carries "KEO Sophea" and links fine to the file (birth name of
 * Mrs Sophea FAURE). A side that carries the SAME NAME as an already
 * recognised document is the second side of the same card, or a second
 * document of the same person. Either way, it is not a stranger.
 *
 * ⚠ THE SAFEGUARD: the OTHER document must itself be linked to a mandator.
 * Two documents of the same stranger do not validate each other.
 */
function sharesNameWithAnotherLinkedDocument(
  registry: DocumentReadingRegistry,
  doc: RegisteredDocumentReading,
  expectedNames: string[]
) {
  const cni = doc.champs.cni as Record<string, unknown> | undefined;
  const ownName = comparableIdentity(cni?.nom);
  if (!ownName) return false;

  for (const other of Object.values(registry)) {
    if (other.documentId === doc.documentId) continue;
    if (other.nature !== "cni") continue;
    const theirs = other.champs.cni as Record<string, unknown> | undefined;
    if (!theirs) continue;
    if (comparableIdentity(theirs.nom) !== ownName) continue;
    // Is this other document, ITSELF, linked to the file?
    // ⚠ The married name counts here too: GP1 often knows the person under
    // that name, and forgetting it makes a legitimate card look like a
    // stranger's (Mrs KEO, married name FAURE, 6312).
    const theirParts = [theirs.nom, theirs.nomNaissance, theirs.nomUsage, theirs.prenoms]
      .flatMap((v) => (typeof v === "string" && v.trim().length > 0 ? [v] : []))
      .join(" ");
    if (!theirParts) continue;
    if (expectedNames.some((n) => isSamePerson(theirParts, n)) || isBirthNameOfAMandator(theirParts, expectedNames)) {
      return true;
    }
  }
  return false;
}

/**
 * DOES ANOTHER DOCUMENT OF THE FILE STATE THE SAME IDENTITY?
 *
 * ⚠⚠ THE CROSS-CHECK HAPPENS HERE, AT DISPLAY TIME, AND THAT IS WHAT MAKES IT
 * USEFUL.
 *
 * The front and the back of a card are TWO DOCUMENTS of the file, uploaded in
 * two GP1 slots and read separately, each by its own engine pass. Two
 * independent readings that return the same civil status were not wrong
 * together: the identity is cross-checked, even if the machine-readable zone
 * proves nothing.
 *
 * ⚠ WHY NOT ONLY `identiteRecoupee`. That field is computed at READING time
 * and frozen in the kept reading: documents read before the fix of 31/08/2026
 * have it empty, and a reading would have to be PAID AGAIN to fill it. Seen
 * for real: the agency re-read at 14:50, the fix only went out at 15:00, and the
 * screen gave the same verdict. The cross-check between documents is
 * recomputed on every display and immediately benefits everything already
 * read.
 *
 * ⚠ AND IT STILL PROVES NOTHING ABOUT THE DOCUMENT. It says the reading was
 * not wrong, never that the document is genuine. Only the check digits attest.
 */
function anotherDocumentConfirms(registry: DocumentReadingRegistry, doc: RegisteredDocumentReading) {
  const cni = doc.champs.cni as Record<string, unknown> | undefined;
  if (!cni) return false;
  const IDENTITY_KEYS = ["nom", "prenoms", "dateNaissance", "lieuNaissance", "numeroDocument"] as const;
  const ownValue = (key: string) => comparableIdentity(cni[key]);
  if (!ownValue("nom")) return false;

  for (const other of Object.values(registry)) {
    if (other.documentId === doc.documentId) continue;
    if (other.nature !== "cni") continue;
    const theirs = other.champs.cni as Record<string, unknown> | undefined;
    if (!theirs) continue;
    // The NAME must match, otherwise these are two different people.
    if (comparableIdentity(theirs.nom) !== ownValue("nom")) continue;
    // And at least three civil status fields in all, so that it is a
    // cross-check and not a mere namesake.
    const matches = IDENTITY_KEYS.filter((c) => {
      const a = ownValue(c);
      const b = comparableIdentity(theirs[c]);
      return a !== null && b !== null && a === b;
    }).length;
    if (matches >= 3) return true;
  }
  return false;
}

/** Normalises a civil status value to compare it from one document to another. */
function comparableIdentity(v: unknown) {
  if (typeof v !== "string") return null;
  const n = v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return n.length ? n : null;
}

/**
 * DOES THE DOCUMENT CARRY THE BIRTH NAME OF A MARRIED MANDATOR?
 *
 * ⚠⚠ REAL CASE OF 6312, SPOTTED BY THE AGENCY ON SCREEN ("again!!"). GP1 records
 * the co-owner as "Sophea FAURE", her MARRIED name, her husband's. Her
 * identity card carries "KEO Sophea", her BIRTH name. Only one shared word
 * (the first name), so `isSamePerson` refused, and the document came out as
 * "identity document in another person's name".
 *
 * THE DECISIVE PROOF: the word the document lacks ("FAURE") is precisely the
 * name of ANOTHER mandator of the file. That is the signature of a married
 * couple: Madame carries Monsieur's name in the file, and her document carries
 * her birth name. Same situation on 6273, "HADDOUCHE" as birth name and
 * "HAMIDI" as married name.
 *
 * ⚠ THIS IS NOT LENIENCY, AND THE SAFEGUARD HOLDS. THREE things are needed
 * together: a word shared with the mandator (the first name), all the
 * remaining words of that mandator found in ANOTHER mandator, and at least two
 * mandators in the file. The passport of "LECLERC Agathe" found under the name
 * HADDOUCHE shares NO word with anyone: it still comes out as an alert.
 */
function isBirthNameOfAMandator(nameParts: string, expectedNames: string[]) {
  if (expectedNames.length < 2) return false;
  const words = new Set(significantNameWords(nameParts));
  if (!words.size) return false;

  for (const expectedName of expectedNames) {
    const mandatorWords = significantNameWords(expectedName);
    if (mandatorWords.length < 2) continue;
    const shared = mandatorWords.filter((m) => words.has(m));
    // At least one shared word (the first name), otherwise this is not the
    // same person at all.
    if (!shared.length) continue;
    const missing = mandatorWords.filter((m) => !words.has(m));
    if (!missing.length) continue;
    // Each word the document lacks must be the name of ANOTHER mandator: that
    // is what makes the name in the file a married name, and not a stranger's.
    const otherMandatorsWords = new Set(expectedNames.filter((n) => n !== expectedName).flatMap((n) => significantNameWords(n)));
    if (missing.every((m) => otherMandatorsWords.has(m))) return true;
  }
  return false;
}

export function documentsInWrongName(
  registry: DocumentReadingRegistry,
  /**
   * The expected name or NAMES, as the deed or GP1 gives them.
   *
   * ⚠⚠ ALL THE MANDATORS, NOT ONLY THE FIRST (the agency's finding of 31/08/2026,
   * file 6312). The property is held by Mr FAURE and Mrs KEO; Madame's card,
   * filed in GP1 under "propriétaire 2", was compared with Monsieur's name only
   * and came out as "identity document in another person's name". Yet it is in
   * the name of a mandator of the file. Two owners = two mandators, and both
   * their documents are legitimate.
   */
  expected: string | Array<string | null | undefined> | null | undefined
) {
  const received = (Array.isArray(expected) ? expected : [expected]).map((n) => n?.trim() ?? "").filter(Boolean);

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ READ THE CARD, THEN LOOK FOR THAT NAME IN THE WHOLE FILE.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ THE AGENCY'S ORDER, 05/09/2026, in front of the 6455 manager's card filed as
   * "identity document in another person's name": "why work like this? Read
   * the card, you know how to, you proved it this morning, and do your
   * matching afterwards."
   *
   * ⚠⚠ AND THE AGENCY'S WAY IS SAFER THAN MINE. I started from a list of expected names
   * built upstream by the screen: the GP1 owner and their co-landlords, nothing
   * else. Forgetting ONE source was enough to raise a false alarm, and that is
   * exactly what happened: the 6455 Kbis names "NOVAK Erik, Gérant" in full, the
   * screen showed it, and the list did not know it. The manager's card thus
   * came out red, on the very file where we had fixed this defect that
   * morning, but on the OTHER computation path.
   *
   * ⚠ SEARCHING THE FILE REQUIRES REMEMBERING NOTHING: the day a new document
   * names people, they will count without feeding a list anywhere.
   *
   * ⚠ AND THIS DOES NOT WEAKEN THE CHECK. The passport of "LECLERC Agathe"
   * found under the name HADDOUCHE appears in NO document of the file: it still
   * comes out as an alert, exactly as before.
   */
  const namesFromDocuments: string[] = [];
  for (const doc of Object.values(registry)) {
    const fields = doc.champs;
    // The people the Kbis lists: the manager who will sign, and the partners.
    // A card in their name is not a stranger's card.
    const kbis = fields.kbis as { representants?: unknown } | undefined;
    for (const r of Array.isArray(kbis?.representants) ? kbis.representants : []) {
      const name = (r as { nom?: unknown })?.nom;
      if (typeof name === "string" && name.trim()) namesFromDocuments.push(name.trim());
    }
  }

  const expectedNames = [...received, ...namesFromDocuments];
  // The first named stays the one quoted in the message: it is the main
  // mandator, the one the manager has in front of her.
  const expectedName = received[0] ?? expectedNames[0] ?? "";
  const out: DocumentInWrongName[] = [];

  for (const doc of Object.values(registry)) {
    if (doc.nature !== "cni") continue;
    // ⚠⚠ A DOCUMENT OPENED AND VALIDATED BY THE MANAGER NO LONGER COMES UP
    // (the agency's request of 31/08/2026). They saw with their own eyes what the
    // module could not prove: a zone with a single miscopied character does not
    // make the card doubtful. The module reports, the human decides, and the
    // decision is dated in the document (see `corrections-identite.ts`).
    if (doc.champs.identiteValideeParLeGestionnaire === true) {
      continue;
    }
    const cni = doc.champs.cni as Record<string, unknown> | undefined;
    if (!cni) continue;
    /**
     * ═════════════════════════════════════════════════════════════════════════
     * ⚠⚠ A BACK SIDE CARRIES NO NAME IN PLAIN TEXT, AND ITS NAME IS IN THE ZONE.
     * ═════════════════════════════════════════════════════════════════════════
     *
     * The agency's finding, 04/09/2026, in front of
     * `piece_identite_verso_SopheaFAURE` filed under "Pièce d'identité au nom
     * d'une autre personne": "even if I asked you to stop checking the MRZ,
     * READING that it is the name of KEO SOPHEA is not hard."
     *
     * ⚠ READING IS NOT CHECKING, and that is the whole nuance. No key is
     * recomputed, no authenticity verdict is given: the letters written before
     * the double chevron are taken. What has been suspended since 03/09 is the
     * PROOF drawn from the zone, not the reading of what it writes.
     *
     * ⚠ AND ONLY WHEN THE SIDE IS SILENT. A card's back carries the height, the
     * address, the dates and the zone: neither "NOM" nor "Prénoms". Without
     * this fallback, it has no identity to compare, and a perfectly valid side
     * falls among the documents foreign to the file. Where a name is printed,
     * it is the one that prevails, always.
     */
    /**
     * ⚠⚠ THE MARRIED NAME COUNTS AS MUCH AS THE BIRTH NAME, AND IT WAS MISSING.
     *
     * ⚠ THE AGENCY'S FINDING, 05/09/2026, IN FRONT OF MRS KEO'S CARD: "how can you
     * still say that? Isn't the attachment clear enough?" Her card carries,
     * under printed labels:
     *
     *     NOM / Surname ................ KEO
     *     LIEU DE NAISSANCE ............ BOURG-EXEMPLE
     *     NOM D'USAGE / Alternate name . ép. FAURE
     *
     * And our reading had picked it up: `nomUsage = "FAURE"`. It is this
     * matching that did not look at it. It compared `nom`, `nomNaissance` and
     * `prenoms`, and stopped there.
     *
     * ⚠⚠ CONSEQUENCE: Mrs KEO Sophea, married name FAURE, known to GP1 as
     * "Sophea FAURE", was not recognised in her own card. I then hacked
     * matching rules to rebuild a piece of information ALREADY EXTRACTED and
     * stored in the right place.
     *
     * ⚠ The oversight was systematic: four places compared an identity without
     * this field, while `identite-trois-lectures` and `controles-identite` read
     * it correctly.
     */
    let nameParts = [cni.nom, cni.nomNaissance, cni.nomUsage, cni.prenoms]
      .flatMap((v) => (typeof v === "string" && v.trim().length > 0 ? [v] : []))
      .join(" ");
    if (!nameParts) {
      const mrzName = readMrzName(typeof cni.mrz === "string" ? cni.mrz : null);
      if (mrzName) nameParts = [mrzName.nom, ...mrzName.prenoms].join(" ");
    }
    if (!nameParts) continue;

    const common = {
      documentId: doc.documentId,
      libelleGed: doc.libelleGed,
      nomFichier: doc.nomFichier,
      nomSurLaPiece: nameParts,
      nomAttendu: expectedName,
    };

    // ── 1. THE MACHINE-READABLE ZONE PROVES ITSELF, AND IT IS FREE ────────
    //
    // ⚠⚠ THE DEFECT OF 16/08/2026, AND THE MOST SERIOUS OF THE PROJECT. The
    // passport of file 6273 is scanned UPSIDE DOWN. Instead of answering
    // "unreadable", the engine returned a whole identity ("LECLERC Agathe",
    // with a birth date) with a flawless-looking zone. Yet the document really is
    // Samira HADDOUCHE's: fingerprint checked byte for byte, scan without text.
    // The reading was therefore an INVENTION.
    //
    // A wrong value can be spotted; a fabricated zone passes every form check.
    // Except one: the ICAO 9303 standard gives the zone its OWN check digits
    // (7-3-1 weighting). A made-up zone has no reason to satisfy them, and the
    // 6273 one does not.
    //
    // ⚠ REJECTION COMES BEFORE COMPARING NAMES: a name drawn from a reading that
    // does not prove itself is worth nothing, even if it looked like the right one.
    /**
     * ⚠⚠ THE ZONE NO LONGER TRIGGERS ANYTHING. The agency's order of 03/09/2026:
     * "leave this problem aside, you no longer read the zones". The why and the
     * character-level measurement are in `bande-optique-suspendue.ts`.
     *
     * ⚠ What takes over, and needs no machine-readable zone: the checks of
     * `controles-identite.ts`, plus the comparison with the mandator's name,
     * just below, which stays whole.
     */
    const mrz = MRZ_CHECK_SUSPENDED ? null : typeof cni.mrz === "string" ? cni.mrz : null;
    if (mrz) {
      const v = verifyMrz(mrz, {
        nom: typeof cni.nom === "string" ? cni.nom : null,
        nomNaissance: typeof cni.nomNaissance === "string" ? cni.nomNaissance : null,
        dateNaissance: typeof cni.dateNaissance === "string" ? cni.dateNaissance : null,
        dateExpiration: typeof cni.dateExpiration === "string" ? cni.dateExpiration : null,
        sexe: typeof cni.sexe === "string" ? cni.sexe : null,
        numeroDocument: typeof cni.numeroDocument === "string" ? cni.numeroDocument : null,
      });
      // ⚠⚠ "CORROBOREE" COUNTS AS NOT PROVEN (the agency, 27/08/2026: "I don't want
      // lenient, I want reliable"). A zone whose check digits fail but whose
      // values are found in it is only consistent with itself: a made-up zone
      // always is. The manager must open the document.
      //
      // ⚠⚠ EXCEPT WHEN BOTH SIDES CROSS-CHECK (the agency, 31/08/2026: "what is
      // going on again with these ID cards? They are perfect and very
      // readable"). The front and back of file 6312 are read SEPARATELY, by two
      // distinct passes, and return the same name, first names, birth and
      // number. Two independent readings are not wrong in the same way: the
      // identity is cross-checked, even if the zone proves nothing.
      //
      // ⚠ THIS IS NOT LENIENCY EXTENDED TO EVERYTHING: an "unreadable" or
      // "inconsistent" zone stays reported whatever happens, and the NAME must
      // be among the cross-checked fields. The 6273 passport, which carried
      // LECLERC when the file expected HADDOUCHE, is "inconsistent": it still
      // comes out as an alert.
      const crossCheckedFields = doc.champs.identiteRecoupee;
      const identityCrossChecked =
        (Array.isArray(crossCheckedFields) && crossCheckedFields.length >= 3 && crossCheckedFields.includes("nom")) ||
        anotherDocumentConfirms(registry, doc);
      /**
       * ⚠⚠ A "CORROBORATED" ZONE NO LONGER RAISES AN ALERT. THE AGENCY'S ORDER OF
       * 03/09/2026, in front of the two cards of 6141: "here you still show
       * errors although you read the documents. Is it because of the MRZ zone?
       * If so, cancel this process, you cannot handle it reliably."
       *
       * THE AGENCY IS RIGHT, AND HERE IS THE MEASUREMENT. Monsieur's card carries,
       * printed:
       *     IDFRAAGGLFVMN88<<<   7707191M3506226FRA<<<0
       * The engine copied:
       *     IDFRAAGGLFVMN8<<<<   7707191H3506226FRA<<<D
       * Three wrong characters on a perfect card: the number's key swallowed,
       * an H for the M of the sex, a D for the 0 of the overall key. The check
       * digits CANNOT come out right, so the alert fired on every clean card.
       * An alert that cries over what is fine stops being read, and that is
       * worse than no alert at all.
       *
       * ⚠ WHAT IS KEPT, BECAUSE IT WORKS: the zone is still read and used to
       * FIX the fields. On the same day it gave back her name to Mrs HU (the
       * engine had put "YING XI", her first names) and to Mr GAO (the engine had
       * put his birthplace there). The VERDICT is cancelled, never the
       * reading.
       *
       * ⚠ WHAT STILL PROTECTS, and the 6273 hole is not reopened: an
       * "inconsistent" zone and an "unreadable" zone stay reported, and the
       * comparison with the mandator's name happens just below. The passport
       * that carried LECLERC when the file expected HADDOUCHE comes out through
       * these two paths, not through this one.
       */
      /**
       * ⚠⚠ BUT THE ALERT IS KEPT WHEN THE ZONE CONTRADICTS THE NAME READ, and
       * this safeguard was set by the test itself: without it, the 6273
       * passport, whose zone carries LECLERC while the document shows HADDOUCHE,
       * stopped being reported. That is exactly the hole we do not want.
       *
       * The difference with the 6141 cards: there the zone CONFIRMS the name
       * (it says HU, the document says HU once reconciled), it does not
       * contradict it. A zone that confirms has no reason to alert, even when
       * its check digits could not be recomputed.
       */
      const nameInMrz = v.champsMrz?.nom ?? null;
      const readName = typeof cni.nom === "string" ? cni.nom : null;
      const mrzContradictsName =
        v.statut === "corroboree" && !!nameInMrz && !!readName && !isSamePerson(nameInMrz, readName) && !identityCrossChecked;

      if (v.statut === "illisible" || v.statut === "incoherence" || mrzContradictsName) {
        // ⚠ REPORT, DO NOT DECIDE (the agency's instruction, 16/08). And do not
        // blame the document: the READING of the zone has often been wrong on a
        // perfectly good document. The verdict only says that the reading does
        // not prove itself: the manager's eye decides, document open.
        out.push({
          ...common,
          motif: "bandeNonVerifiee",
          explication:
            "La lecture de cette pièce n’a pas pu être vérifiée par ses " +
            "chiffres de contrôle. Le plus souvent c’est la lecture qui est en " +
            "cause (photo, scan retourné), pas la pièce : ouvrez-la et comparez " +
            "l’identité affichée à ce qu’elle porte ; corrigez par une saisie " +
            "si la lecture s’est trompée.",
        });
        continue;
      }
    }

    // ── 2. Only then: is it really ONE of the mandators? ────────────────
    if (!expectedNames.length) continue;
    if (expectedNames.some((n) => isSamePerson(nameParts, n))) continue;
    if (isBirthNameOfAMandator(nameParts, expectedNames)) continue;
    if (sharesNameWithAnotherLinkedDocument(registry, doc, expectedNames)) continue;
    // ⚠ SAME RULE: report, never decide. The name may differ because the
    // document is misfiled, because the reading was wrong, or because it is
    // the same person under another name (marriage, married name).
    out.push({
      ...common,
      motif: "nomDifferent",
      explication:
        `La lecture donne ${nameParts}, alors que le dossier est au nom de ` +
        `${expectedNames.join(" et ")}. Ouvrez la pièce et tranchez : pièce mal ` +
        `classée dans GP1, lecture qui s'est trompée, ou même personne sous un ` +
        `autre nom.`,
    });
  }
  return out;
}
