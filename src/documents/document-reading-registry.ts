/**
 * THE REGISTRY OF DOCUMENTS ALREADY READ: a document is read only once.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THE RULE, SET BY THE AGENCY ON 2026-08-10
 *
 * « Si tu lis la pièce qui s'appelle PNO et que ce n'est pas une PNO, tu ne la
 * retiens pas pour la PNO. Mais si c'est un RIB et que tu l'as compris, garde-le
 * en mémoire pour y retourner quand tu auras besoin du RIB - sinon tu risques
 * de faire des doubles lectures. »
 *
 * Three steps, in this order:
 *  1. the document management LABEL picks which document to open first. It is
 *     a reading order, never a decision: the "Titre propriete" slot of file
 *     6381 held page 1 of a certificate, duplicated.
 *  2. the READING says what the document really is.
 *  3. the REGISTRY keeps it. Every later need draws on it, without paying again.
 *
 * ⚠ WHAT WE LOOKED FOR IS NOT WHAT WE KEEP. A reading started to find the
 * insurance that returns a bank details form is not a failure: it is a bank
 * details form acquired. Discarding it because it did not answer the current
 * question would mean buying it again later.
 */

/** The document kinds the reading can recognize. */
export type DocumentKind =
  | "acte"
  | "cni"
  | "rib"
  | "kbis"
  /**
   * ⚠ THE COMPANY ARTICLES, distinct from the Kbis. The agency's order of
   * 04/09/2026: « dans une société les statuts doivent être mis dans une case
   * à côté du Kbis qui verdit quand les statuts sont présents et lus. » The Kbis
   * says WHO the manager is, the articles say WHAT THEY MAY DO.
   */
  | "statuts"
  | "taxe"
  | "charges"
  | "pno"
  | "bail"
  | "edl"
  | "ficheBien"
  | "diagnostic"
  | "autre";

export type RegisteredDocumentReading = {
  /** Document id in the document store: the only key that never lies. */
  documentId: string;
  /** The document store label, kept to SAY where the document comes from. */
  libelleGed: string;
  nomFichier: string;
  /** What the READING established. This is authoritative. */
  nature: DocumentKind;
  /** The extracted fields, as the engine returns them. */
  champs: Record<string, unknown>;
  /** When it was read, and what it cost. */
  luLe: string;
  coutUsd?: number;
};

export type DocumentReadingRegistry = Record<string, RegisteredDocumentReading>;

/**
 * Did the document store label announce this kind?
 *
 * ⚠ USED TO FLAG, NOT TO CLASSIFY. A label / content mismatch is wrong data
 * in GP1 that the manager can fix, but it changes nothing about what the
 * document IS.
 */
const LABEL_TO_KIND: Array<{ motif: RegExp; nature: DocumentKind }> = [
  { motif: /titre\w*\s*(de\s+)?propriete|\bacte\b/, nature: "acte" },
  // ⚠ ORDER MATTERS, THE FIRST PATTERN WINS. "Relevé d'identité bancaire"
  // contains "identité": placed after the identity card, a bank details form
  // would be announced as an identity document. The most specific pattern
  // always comes first.
  { motif: /\brib\b|releve\s*d?\s*identite\s*bancaire|\biban\b|bancaire/, nature: "rib" },
  { motif: /piece\s*d?\s*identite|\bidentite\b|\bcni\b|passeport/, nature: "cni" },
  /**
   * ⚠ "STATUS SOCIETE": the label GP1 actually uses, without accent and with
   * an English-style "status" (measured on 6455). It comes BEFORE the Kbis:
   * both documents are about the same company, and a label naming the
   * articles must not light up the Kbis slot.
   */
  { motif: /\bstatuts?\b|\bstatus\b/, nature: "statuts" },
  { motif: /\bkbis\b|immatricul/, nature: "kbis" },
  { motif: /fonciere/, nature: "taxe" },
  { motif: /charge|decompte|appel\s*de\s*fonds|syndic/, nature: "charges" },
  { motif: /\bpno\b|assurance/, nature: "pno" },
  { motif: /\bbail\b|location\s*meublee|contrat\s*de\s*location/, nature: "bail" },
  { motif: /\bedl\b|etat\s*des\s*lieux/, nature: "edl" },
  /**
   * ⚠⚠ "DESCRIPTIF BIEN IMPOTS" WAS MAPPED TO NOTHING, and it is the label
   * GP1 actually uses.
   *
   * Measured on 04/09/2026 on the documents of file 6312: several labels
   * announced no kind, this one included. The "Numéro fiscal du logement (avis
   * des impôts)" slot, which expects precisely a `ficheBien` document, stayed
   * silent during the whole reading WHILE THE DOCUMENT WAS IN THE FILE.
   *
   * ⚠ This mapping decides nothing: it only says which slot to light up while
   * the document is opened. The CONTENT decides afterwards.
   */
  {
    motif: /fiche\s*(du\s*)?bien|informations?\s*sur\s*un?\s*bien|descriptif\s*(du\s*)?bien|releve\s*de\s*propriete/,
    nature: "ficheBien",
  },
  { motif: /\bdpe\b|diagnostic|\berp\b|risque|carrez|amiante|plomb|electri|\bgaz\b/, nature: "diagnostic" },
];

/**
 * Reduces a label to a comparable form: no accents, no case, no
 * punctuation, collapsed spaces.
 *
 * ⚠ ESSENTIAL. The document store writes "Titre de propriete" without accent,
 * "Pièce d'identité" with one, and "TAXE FONCIÈRE" in capitals. Comparing raw
 * strings would require writing every variant by hand, and the first one
 * forgotten would make a document look unidentified.
 */
function normalize(label: string) {
  return (label ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The kind the label LEADS US TO EXPECT. Null when it announces nothing. */
export function kindAnnouncedByLabel(label: string) {
  const l = normalize(label);
  if (!l) return null;
  return LABEL_TO_KIND.find((r) => r.motif.test(l))?.nature ?? null;
}

/** Do the label and the content contradict each other? */
export function hasMisleadingLabel(reading: RegisteredDocumentReading) {
  const announced = kindAnnouncedByLabel(reading.libelleGed);
  return announced !== null && announced !== reading.nature;
}

/** Registers a reading. A document already registered is never overwritten. */
export function registerDocumentReading(registry: DocumentReadingRegistry, reading: RegisteredDocumentReading) {
  if (registry[reading.documentId]) return registry;
  return { ...registry, [reading.documentId]: reading };
}

/** Has this document already been read? The question that avoids paying twice. */
export function isDocumentAlreadyRead(registry: DocumentReadingRegistry, documentId: string) {
  return Boolean(registry[documentId]);
}

/** All documents of a given kind, in the order they were read. */
export function readingsOfKind(registry: DocumentReadingRegistry, kind: DocumentKind) {
  return Object.values(registry).filter((p) => p.nature === kind);
}

/**
 * IN WHICH ORDER TO OPEN THE DOCUMENTS to find a given kind.
 *
 * Returns first what the registry already knows (zero cost), then the unread
 * documents whose LABEL suggests this kind, then the rest. The label decides
 * nothing: it only avoids opening ten documents before the right one.
 *
 * ⚠ DOCUMENTS ALREADY READ AS ANOTHER KIND ARE EXCLUDED: reopening them would
 * mean paying again to learn what we already know.
 */
export function documentReadingOrder(
  registry: DocumentReadingRegistry,
  available: Array<{ documentId: string; libelle: string }>,
  wanted: DocumentKind
) {
  const alreadyRead = readingsOfKind(registry, wanted);

  const candidates = available.filter((d) => !isDocumentAlreadyRead(registry, d.documentId));
  const promising: string[] = [];
  const others: string[] = [];
  for (const c of candidates) {
    if (kindAnnouncedByLabel(c.libelle) === wanted) promising.push(c.documentId);
    else others.push(c.documentId);
  }

  return {
    deja: alreadyRead,
    /** Those whose label announces this kind. To open first. */
    prometteurs: promising,
    /**
     * Everything else, unread.
     *
     * ⚠ NOT A LIST TO IGNORE. The label proves nothing: the real PNO of 6381
     * was filed under a slot that did not announce it. Nor is it a list to
     * open right away: opening them all would mean reading the whole file,
     * which this module exists to avoid. We only get there if the need is
     * still unmet after the promising ones.
     */
    autres: others,
    /** Both lists end to end, in order. */
    aLire: [...promising, ...others],
  };
}

/*
 * ⚠ coutRegistre was REMOVED (audit of 16/08/2026): a cost estimate never
 * wired, which contradicted the rule of the ACTUAL record (cost comes from the
 * API spending ledger, never from a screen computation). Do not recreate a
 * local estimate: a future screen would show it as a measured figure.
 */
