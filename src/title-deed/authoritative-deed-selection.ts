/**
 * WHICH DEED IS AUTHORITATIVE WHEN THE FILE HOLDS SEVERAL.
 *
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE DEFECT MEASURED ON FILE 6141, ON 03/09/2026.
 *
 * The diagnostics file « amiante_EliseGAO_c71d4.pdf » was
 * classified as a deed by the reader, IN ADDITION to the real title deed. The
 * file context was then taken from that document: no owner named,
 * `copropriete` false. Yet the real deed carries TWO holders (GAO, HU), the
 * co-ownership, and a lot with its share of the common parts.
 *
 * Two kinds of damage, both invisible on screen:
 *   - the identity box fell back to the generic label « Pièce d'identité de
 *     chaque propriétaire » instead of one box per principal, so the second
 *     owner's card was never requested;
 *   - the charge statement was no longer required although the property IS
 *     in co-ownership.
 *
 * The cause: the context kept the FIRST non-empty deed of the registry, that
 * is the one the document store listed first. That is a choice by POSITION,
 * which the agency's rule 21 forbids: « jamais de critère de substitution : ni
 * poids, ni taille, ni place. Seuls le contenu et les recoupements
 * décident. »
 *
 * The audit raised the same point that day (« l'acte d'ancrage est pris à la
 * première place de la liste, sans préférer l'acte complet ni la lecture la
 * plus riche »).
 * ═════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ ONE SHARED READER (the agency's rule 13 bis, 31/08/2026: « utilise des
 * lecteurs communs pour que si on modifie pour un, ça s'applique pour
 * tous »). This module is the ONLY place that decides which deed is
 * authoritative. Any other module that needs the file's deed must call it,
 * never take `readingsOfKind(registry, "acte")[0]` on its own.
 */

import { isFillableValue } from "../owner-file/field-provenance";
import { readingsOfKind, type DocumentReadingRegistry } from "../documents/document-reading-registry";

/** A file document that the reader recognised as a deed. */
export type TitleDeedCandidate = {
  documentId: string;
  nomFichier: string;
  /** The deed fields, as the reader returned them. */
  acte: Record<string, unknown>;
  /** The title type READ. Null when the reader did not return it. */
  typeTitre: string | null;
  /** The owners the document NAMES, in its order. */
  detenteurs: string[];
  /** How many mentions the document actually carries. */
  mentionsPortees: number;
};

/** What a deed holder carries, as the reader returns it. */
type ReadHolder = {
  raisonSociale?: string | null;
  prenom?: string | null;
  nom?: string | null;
};

/** A field that is really an object: engine output arrives in any shape. */
function isObject(v: unknown) {
  return typeof v === "object" && v !== null;
}

/** The holder list, with nothing known about what each one carries. */
const isHolderList: (v: unknown) => v is ReadHolder[] = (v) => Array.isArray(v);

/** The signals the reader raised for the property manager. */
const isSignalList: (v: unknown) => v is string[] = (v) => Array.isArray(v);

/**
 * WHAT A TITLE TYPE IS WORTH, and nothing beyond what the document says.
 *
 * ⚠ A TYPE THAT WAS NOT RETURNED IS NOT JUDGED: it ranks BETWEEN the two.
 * Ranking it above would let any misfiled document beat a real certificate;
 * ranking it below would lose a full deed whose reading simply left this
 * field empty.
 */
const TITLE_TYPE_RANK: Record<string, number> = {
  acte_complet: 2,
  vefa: 2,
  attestation: 0,
  attestation_sans_prix: 0,
  certificat_carrez: 0,
};

function titleTypeRank(titleType: string | null) {
  if (titleType === null) return 1;
  return TITLE_TYPE_RANK[titleType.trim().toLowerCase()] ?? 1;
}

/**
 * Does the document carry this mention?
 *
 * ⚠ Relies on the shared reader `isFillableValue`, with ONE ADDITION: an
 * object without any key (`cadastre: {}`) is not a carried mention.
 * `isFillableValue` does not say so, because elsewhere it decides whether a
 * field can be filled.
 */
function isStatedMention(v: unknown) {
  if (isFillableValue(v)) return false;
  if (typeof v === "object" && v !== null && !Array.isArray(v)) {
    return Object.keys(v).length > 0;
  }
  return true;
}

/**
 * THE OWNERS THE DEED NAMES, in its order.
 *
 * ⚠ A company is given by its corporate name, a person by first name and
 * surname. A holder with nothing readable is not a name: counting it would
 * suggest one more owner without being able to say which.
 */
export function deedOwnerNames(deed: Record<string, unknown>) {
  const holders = isHolderList(deed.detenteurs) ? deed.detenteurs : [];
  return holders.map((d) => (d.raisonSociale || [d.prenom, d.nom].filter(Boolean).join(" ")).trim()).filter((n) => n !== "");
}

/**
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE SECOND READING OF THE DEED FILLS THE FIRST, AND IT IS ALREADY PAID.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * A deed is read TWICE: one pass on the normalised opening pages, and one
 * pass on the whole document. The second is stored apart, under
 * `acteComplements`, and the merge done at reading time ONLY took the
 * holders' civil status.
 *
 * ⚠ WHAT IT COST, measured on the 6455 on 05/09/2026: the second pass read an
 * AREA and the sentence naming the buyer, which carries the registry office
 * (« immatriculée au Registre du Commerce et des Sociétés de ... »). All of
 * it was paid for, kept on disk, and reached no
 * screen: the area stayed empty and the registry office showed « non lu,
 * relisez le Kbis ». It is the "computed, never stored" defect, the most
 * frequent of all.
 *
 * ⚠ WE FILL, WE NEVER OVERWRITE. Pass 1 reads the normalised part, the most
 * reliable: it keeps priority over everything it filled. And the computation
 * happens HERE, at DISPLAY time: readings already paid for benefit at once,
 * without reopening any document.
 */
function deedWithSupplements(fields: Record<string, unknown>) {
  const readFields: { acte?: Record<string, unknown> | null; acteComplements?: Record<string, unknown> | null } = fields;
  const deed = readFields.acte;
  if (!isObject(deed) || Object.keys(deed).length === 0) return null;
  const supplements = readFields.acteComplements;
  if (!isObject(supplements)) return deed;

  const filled = { ...deed };
  // ⚠ HOLDERS are not filled here: their merge, more delicate (it matches
  // person by person), happens at reading time. It is not redone.
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ NOR IS THE AREA, SINCE 05/09/2026.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * I had added it the day before, because it was "computed, never stored".
   * That was true, and still a mistake: the second pass `surface` field had
   * NO description in the schema, and the engine stored whatever it liked. On
   * the 6455 it put the plot size there, and the screen showed it as the
   * living area of a much smaller house. The agency saw it at once: « il
   * s'agit d'une maison, donc la parcelle doit être le terrain, pas le
   * bâti ».
   *
   * ⚠ THE LESSON: storing a value without knowing WHAT IT MEASURES is worse
   * than leaving it unused. The schema is fixed for future readings (living
   * area on one side, contenanceTerrain on the other), but readings already
   * paid for keep their ambiguous value: it is not taken.
   *
   * ⚠ AND NOTHING IS LOST: the area has a much better source, the
   * measurement certificate, confirmed by the DPE.
   */
  for (const field of ["pieces", "anneeConstruction", "syndic", "servitudes", "mentionsParticulieres", "citationAcquereur"]) {
    if (isStatedMention(filled[field])) continue;
    if (isStatedMention(supplements[field])) filled[field] = supplements[field];
  }
  return correctOwnershipNature(filled);
}

/**
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A COMPANY TURNED INTO "NATURAL PERSONS": WE CORRECT IT, AT NO COST.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 05/09/2026: « je vois que l'acte est mal lu ».
 *
 * ⚠ THE READING WAS RIGHT. On the 6455 it returned the holder
 * { type: "sci", raisonSociale: "KAN IMMOBILIER" } and the sentence « La
 * Société dénommée KAN IMMOBILIER […] A acquis ». An engine safeguard, written
 * to rule out a SELLING company, only recognised the word « morale »: it
 * concluded there was no legal-entity buyer, set
 * natureDetention: "physique" and added a signal contradicting the document.
 *
 * The engine is fixed for future readings. ⚠ But a verdict frozen in a stored
 * reading does not benefit from an engine fix: it would have to be paid for
 * again. This correction happens at DISPLAY time, so files already read
 * benefit at once, without reopening any document.
 *
 * ⚠ A SIGNAL IS NEVER SILENCED QUIETLY: it is replaced by what really
 * happened, so the property manager knows the displayed value is not the one
 * the reading had set.
 */
function correctOwnershipNature(deed: Record<string, unknown>) {
  const holders = isHolderList(deed.detenteurs) ? deed.detenteurs : [];
  const isCompany = holders.some((d) => String(d.raisonSociale ?? "").trim() !== "");
  if (!isCompany || deed.natureDetention !== "physique") return deed;

  const signals = isSignalList(deed.signauxGestionnaire) ? deed.signauxGestionnaire : [];
  const faulty = signals.some((s) => s.includes("ramenée à des personnes physiques"));
  if (!faulty) return deed;

  const name = String(holders.find((d) => d.raisonSociale)?.raisonSociale ?? "").trim();
  return {
    ...deed,
    natureDetention: "societe",
    signauxGestionnaire: [
      ...signals.filter((s) => !s.includes("ramenée à des personnes physiques")),
      `La lecture avait ramené la détention à des personnes physiques : c'était une ` +
        `erreur de règle, corrigée ici sans rien relire. L'acte désigne bien « ${name} », ` +
        `qui est une société, et c'est elle qui signera le mandat.`,
    ],
  };
}

/** Reads a registry document as a candidate. Null when it carries nothing. */
function toCandidate(document: { documentId: string; nomFichier: string; champs: Record<string, unknown> }) {
  // ⚠ A document classified as a deed whose reading returned nothing is not a
  // candidate: it cannot carry anything. It stays visible elsewhere (the
  // « Titre de propriété » box shows it in orange), it is just not
  // authoritative.
  const deed = deedWithSupplements(document.champs);
  if (!deed) return null;

  const titleType = typeof deed.typeTitre === "string" && deed.typeTitre.trim() !== "" ? deed.typeTitre.trim() : null;

  return {
    documentId: document.documentId,
    nomFichier: document.nomFichier,
    acte: deed,
    typeTitre: titleType,
    detenteurs: deedOwnerNames(deed),
    mentionsPortees: Object.values(deed).filter(isStatedMention).length,
  };
}

/**
 * THE ORDER OF PREFERENCE, FROM RICHEST TO POOREST, and nothing coming from
 * anywhere but the CONTENT of the documents.
 *
 *   | Rank | What is compared        | Why it is decisive                      |
 *   |------|-------------------------|-----------------------------------------|
 *   |  1   | does it name owners?    | a title always names the buyer; a       |
 *   |      |                         | misfiled document does not. That is     |
 *   |      |                         | what tells the real deed from the       |
 *   |      |                         | asbestos file on the 6141.              |
 *   |  2   | full deed or            | the certificate proves ownership but    |
 *   |      | certificate?            | carries neither regime nor easements.   |
 *   |  3   | how many mentions       | at equal type, the one that returned    |
 *   |      | carried?                | most is the one with least to request.  |
 *
 * ⚠ THE NUMBER OF OWNERS DOES NOT BREAK TIES, only their PRESENCE counts. A
 * certificate naming two is not better than a full deed naming one: rank 2
 * must then decide.
 *
 * ⚠ ON A PERFECT TIE, the registry order is kept: the sort is stable. It is
 * not a choice, it is admitting there is none to make.
 */
function compareCandidates(a: TitleDeedCandidate, b: TitleDeedCandidate) {
  const byHolders = (b.detenteurs.length > 0 ? 1 : 0) - (a.detenteurs.length > 0 ? 1 : 0);
  if (byHolders !== 0) return byHolders;
  const byType = titleTypeRank(b.typeTitre) - titleTypeRank(a.typeTitre);
  if (byType !== 0) return byType;
  return b.mentionsPortees - a.mentionsPortees;
}

/** All the file's deeds, from richest to poorest. */
export function rankTitleDeeds(registry: DocumentReadingRegistry) {
  return readingsOfKind(registry, "acte")
    .map(toCandidate)
    .filter((c) => c !== null)
    .sort(compareCandidates);
}

/** The authoritative deed for this file. Null when none returned anything. */
export function authoritativeTitleDeed(registry: DocumentReadingRegistry) {
  const ranked = rankTitleDeeds(registry);
  return ranked.length > 0 ? ranked[0] : null;
}

/**
 * WHY THIS DOCUMENT WAS NOT KEPT, in one readable sentence.
 *
 * ⚠⚠ REJECTING IS A DECISION, and a decision is recorded (rule 22). A
 * document set aside without a word is exactly what cost a day on the 6141:
 * the screen showed a wrong context with nothing saying where it came from.
 */
export function deedRejectionReason(kept: TitleDeedCandidate, rejected: TitleDeedCandidate) {
  if (kept.detenteurs.length > 0 && rejected.detenteurs.length === 0) {
    return "elle ne nomme aucun propriétaire, alors que la pièce retenue en nomme " + `${kept.detenteurs.length}`;
  }
  if (titleTypeRank(kept.typeTitre) > titleTypeRank(rejected.typeTitre)) {
    return rejected.typeTitre === null
      ? "la pièce retenue est un acte complet, celle-ci n'a pas dit ce qu'elle était"
      : `la pièce retenue est un acte complet, celle-ci est une ${rejected.typeTitre.replace(/_/g, " ")}`;
  }
  return `elle porte moins de mentions que la pièce retenue (${rejected.mentionsPortees} contre ${kept.mentionsPortees})`;
}
