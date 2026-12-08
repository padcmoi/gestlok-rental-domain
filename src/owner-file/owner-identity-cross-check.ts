/**
 * WHO IS THE OWNER? Cross-check of every document in the file.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS FILE EXISTS (file 6381, 2026-08-03)
 *
 * The deed was a photo of a notarial certificate. It said everything, and it
 * was PERFECTLY READABLE:
 *     « Par : la Société … S.A.R.O. … »           ← the SELLER
 *     « Au profit de : Madame Christine VIAL »    ← the BUYER
 * The engine named the SELLER as owner. We do not know why, and we must not
 * make it up: the "au profit de" mention was there, and so was the rule.
 *
 * ⚠ NEVER REJECT A DOCUMENT ON ITS SIZE IN BYTES. A light page can be
 * perfectly readable, as this one was. A size threshold would be one more
 * proxy criterion, just like "the dominant block".
 *
 * ⚠ WHAT DESIGNATES THE OWNER IS THE ROLE, AND NOTHING ELSE:
 * "acquéreur", "au profit de", "bénéficiaire". NEVER the position of the block
 * on the page, its length, its level of detail, or how much it looks like an
 * identity. A seller is almost always introduced before the buyer, with a
 * fuller civil status: relying on that is wrong every time.
 *
 * Yet the file held THREE documents that told the truth:
 *   - the tax record: « TITULAIRE DE DROIT SUR LE BIEN : CHRISTINE
 *     GINETTE VIAL, Propriétaire »;
 *   - the identity card: VIAL Christine Ginette;
 *   - the "Au profit de" of the certificate itself.
 *
 * The application followed the fourth. A property professional would have
 * seen at a glance that every document bears the same name.
 *
 * ⚠ THIS MODULE FIXES NOTHING ON ITS OWN. It CROSS-CHECKS and it WARNS.
 * Deciding in the manager's place would swap one silent error for another:
 * the manager decides, with the facts in front of them.
 */

/** Where a name found in the file comes from, and what it is worth. */
export type OwnerNameEvidence = {
  /** Name as written on the document. */
  nom: string;
  /** What the manager will read: "la carte d'identité", "le RIB"… */
  source: string;
  /**
   * Weight of the document as proof of OWNERSHIP.
   *
   * The tax record names the holder of the right on the property: it is the
   * strongest document after the deed. Bank details only prove that an
   * account exists under that name: a child may pay their mother's charges.
   */
  poids: number;
};

/** Weight per kind of document. Change it here, never case by case. */
export const OWNER_EVIDENCE_WEIGHTS = {
  /** "Titulaire de droit sur le bien", spelled out. */
  ficheBien: 4,
  /** The notice is issued in the name of the property tax payer. */
  taxe: 3,
  /** Proves the identity of the uploader, not ownership, but strongly. */
  cni: 3,
  /** The holder of a non-occupying owner insurance policy. */
  pno: 3,
  /** The service charge statement is addressed to the co-owner. */
  charges: 2,
  /** A bank account under the same name: consistent, nothing more. */
  rib: 1,
} as const;

export type OwnerCrossCheckVerdict = {
  /** The name that stands out from the file, all documents combined. */
  consensus: string | null;
  /** The documents bearing that name. */
  appuis: OwnerNameEvidence[];
  /** The documents bearing ANOTHER name. */
  divergents: OwnerNameEvidence[];
  /** True when the deed names someone that nothing else confirms. */
  desaccord: boolean;
  /** Message for the manager. null when everything agrees. */
  alerte: string | null;
};

/* ------------------------------------------------------- comparison */

const STOP_WORDS = new Set([
  "DE",
  "DU",
  "DES",
  "LA",
  "LE",
  "LES",
  "ET",
  "D",
  "L",
  "SOCIETE",
  "SCI",
  "SAS",
  "SARL",
  "SASU",
  "SCCV",
  "SCP",
  "MADAME",
  "MONSIEUR",
  "MME",
  "MR",
  "M",
  "EPOUSE",
  "EPOUX",
  "VEUVE",
  "NEE",
  "NE",
]);

/** Splits a name into meaningful words, without accents or punctuation. */
export function significantNameWords(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((m) => m.length >= 2 && !STOP_WORDS.has(m));
}

/**
 * Do two spellings designate the same person?
 *
 * « VIAL Christine Ginette » and « Christine VIAL » must match: the order
 * changes from one document to another, and a middle name shows up here and
 * not there. So we compare SETS OF WORDS, not strings.
 *
 * ⚠ The former comparison glued everything together (« VIALCHRISTINEGINETTE »
 * against « CHRISTINEVIAL ») and found nothing: that is what let the
 * disagreement pass silently.
 */
export function isSamePerson(a: string, b: string) {
  const wordsA = new Set(significantNameWords(a));
  const wordsB = new Set(significantNameWords(b));
  if (wordsA.size === 0 || wordsB.size === 0) return false;

  const shared = [...wordsA].filter((m) => wordsB.has(m));
  if (shared.length === 0) return false;

  // Two shared words are enough (surname + first name). A single one is enough
  // only when one name fits entirely in the other (« VIAL » against
  // « VIAL Christine »), otherwise two people sharing a surname would match.
  if (shared.length >= 2) return true;
  const smaller = wordsA.size <= wordsB.size ? wordsA : wordsB;
  return shared.length === smaller.size;
}

/**
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE SAME NAME BUT FOR ONE LETTER: THE READING SLIPPED, THE PERSON DID
 * NOT CHANGE.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 05/09/2026, card open: « 2 fois que je te fais lire
 * la pièce et 2 fois que tu la lis mal : pourtant elle est simple à lire. »
 *
 * ⚠ WHAT THE CARD OF 6455 BEARS, CHECKED BY EYE ON THE IMAGE: « Nom : NOVAK,
 * Prénom(s) : ERIK », with a home address that is the very address of the
 * SCI's registered office, whose Kbis names « NOVAK Erik » as manager. The
 * reading returned « NOVAR »: a K taken for an R.
 *
 * ⚠⚠ WHAT A SINGLE LETTER COST: the strict match found no shared word between
 * « NOVAK ERIK » and « NOVAR ERIK », the card was attached to nobody, the
 * manager's box turned RED, and the document fell into "identity document in
 * another person's name", the most serious signal on the board, triggered by
 * one letter.
 *
 * ⚠ THIS IS NOT A LOOSENING OF THE MATCH. The conditions are strict, and that
 * is what prevents two people from being confused:
 *   - all words agree EXCEPT ONE;
 *   - that word differs by only ONE character (substituted, added or dropped);
 *   - and it has at least three letters, otherwise « MAX » and « MAY » would do.
 *
 * ⚠⚠ AND IT DECIDES NOTHING: the match is always shown on screen, with both
 * spellings, so that the manager decides with the document open. We match so
 * as not to lose the document, never to assert the identity.
 */
export function isSamePersonWithinOneLetter(a: string, b: string) {
  // ⚠ The strict match goes first: this is only a SECOND resort.
  if (isSamePerson(a, b)) return false;
  return nameWordsWithinOneLetter(a, b);
}

/**
 * ⚠⚠ THE WORDS OF BOTH SPELLINGS ALL AGREE BUT ONE, WITHIN ONE CHARACTER
 * (the rule above, WITHOUT first going through `isSamePerson`). For the
 * reader that has already done its strict match another way
 * (`carteRattacheeAUneLettrePres`, decision 16 f of 16/09/2026): a card
 * « Fabrice, Marc, Gérard ROZF » for « Fabrice Marc Gérard ROZE » has three
 * shared first names, `isSamePerson` holds it for the same person and
 * `isSamePersonWithinOneLetter` therefore rejects it outright; while the
 * strict match of 16 f requires the SURNAME. The second resort was
 * unreachable for any card with two first names or more (the ordinary case in
 * the portfolio, measured on 6520 as reworked by review 17).
 */
export function nameWordsWithinOneLetter(a: string, b: string) {
  const wordsA = significantNameWords(a);
  const wordsB = significantNameWords(b);
  if (wordsA.length === 0 || wordsB.length === 0) return false;

  const shared = wordsA.filter((m) => wordsB.includes(m));
  const leftoverA = wordsA.filter((m) => !wordsB.includes(m));
  const leftoverB = wordsB.filter((m) => !wordsA.includes(m));
  // Exactly one word must be left on each side, and the rest must agree.
  if (leftoverA.length !== 1 || leftoverB.length !== 1) return false;
  if (shared.length === 0) return false;
  return differsByOneCharacter(leftoverA[0], leftoverB[0]);
}

/**
 * Do two words differ by only one character?
 *
 * ⚠ Three possible kinds of difference, and only one at a time: a REPLACED
 * letter (NOVAK / NOVAR), an EXTRA letter (XUU / XU), a MISSING letter.
 * These are the three ways a transcription goes wrong.
 */
function differsByOneCharacter(a: string, b: string) {
  if (a.length < 3 || b.length < 3) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a === b) return false;

  if (a.length === b.length) {
    let mismatchCount = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) mismatchCount++;
    return mismatchCount === 1;
  }
  // Lengths differ by one: the shorter must be found in the longer by
  // skipping ONE letter.
  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i++;
      j++;
      continue;
    }
    if (skipped) return false;
    skipped = true;
    j++;
  }
  return true;
}

/* --------------------------------------------------- several bank details */

/** A bank details document found in the file. */
export type FoundBankDetails = {
  nomFichier: string;
  titulaire: string | null;
  banque: string | null;
  iban: string | null;
  /**
   * ⚠⚠ WHICH DOCUMENT THIS ACCOUNT COMES FROM, SO IT CAN BE OPENED.
   *
   * The agency's order, 04/09/2026, in front of the screen "Sur quel compte
   * reverser les loyers ?": « ici tu dois permettre la lecture des pièces pour
   * choisir », then « tu as oublié de faire un bouton pour ouvrir la pièce pour
   * pouvoir choisir ».
   *
   * The screen named both files without any way to look at them: it asked for
   * a decision without giving what to decide with. The file name is not
   * enough to open a document, its identifier is needed.
   *
   * ⚠ Optional: this type is also used by the upload flow, where documents
   * have no document store identifier.
   */
  documentId?: string;
};

export type BankDetailsVerdict = {
  /** True as soon as at least two DIFFERENT accounts were uploaded. */
  plusieurs: boolean;
  /** The distinct accounts, in reading order. */
  comptes: FoundBankDetails[];
  /** Message for the landlord. null when there is nothing to decide. */
  alerte: string | null;
};

/**
 * Field labels of bank details. They are NEVER answers.
 *
 * Bank details are a form: each value is preceded by its label. On a photo,
 * the engine sometimes copies the label instead of the value, as seen on file
 * 6381, where both the bank and the holder came back as field labels.
 */
const BANK_DETAILS_LABELS = [
  "titulaire du compte",
  "nom du titulaire",
  "titulaire",
  "domiciliation",
  "etablissement",
  "banque",
  "iban",
  "international bank account number",
  "intermediate bank account number",
  "bic",
  "bank identifier code",
  "code banque",
  "code guichet",
  "numero de compte",
  "cle rib",
  "releve d identite bancaire",
  "account holder",
  "bank name",
  "identifiant national de compte",
];

/**
 * Label fragments that can NEVER belong to a person's name or a bank brand.
 * They catch labels distorted by the photo, where exact comparison fails.
 *
 * ⚠ Deliberately SHORT and unambiguous. "banque" is not in it: many real
 * bank brands contain that word.
 */
const LABEL_FRAGMENTS = [
  "account number",
  "account holder",
  "bank identifier",
  "identite bancaire",
  "titulaire du compte",
  "nom du titulaire",
  "code guichet",
  "code banque",
  "cle rib",
];

/** Is this value actually the label of its own field? */
export function isCopiedFieldLabel(value: string | null | undefined) {
  const v = (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!v) return false;
  if (BANK_DETAILS_LABELS.includes(v)) return true;
  // Label DISTORTED by the photo: « BAN Intermédiaire Bancaire Account
  // Number » matches no exact entry, but contains « account number », and no
  // bank or person is called that.
  return LABEL_FRAGMENTS.some((b) => v.includes(b));
}

/**
 * Cleans read bank details: a copied label becomes null.
 *
 * ⚠ This safeguard is DELIBERATELY hard-coded, next to the instruction given
 * to the engine. An instruction steers, it does not guarantee; this filter
 * gives the same result on every reading. An empty field can be used and asked
 * again; a label taken for a holder ends up in the mandate.
 */
export function sanitizeReadBankDetails<
  T extends { titulaire?: string | null; banque?: string | null; iban?: string | null; bic?: string | null },
>(rib: T) {
  const clean = (v: string | null | undefined) => (!v || isCopiedFieldLabel(v) ? null : v);
  return {
    ...rib,
    titulaire: clean(rib.titulaire),
    banque: clean(rib.banque),
    iban: clean(rib.iban),
    bic: clean(rib.bic),
  };
}

/** The last four characters of an IBAN, the only ones safe to display. */
function ibanLastFour(iban: string | null) {
  const c = (iban ?? "").replace(/\s/g, "");
  return c.length >= 4 ? c.slice(-4) : "";
}

/**
 * Several bank details in one upload: which one should receive the rent?
 *
 * The case came up on file 6381: two documents, two different banks. Picking
 * one alone would mean paying the rent into a random account: the landlord
 * must say which.
 *
 * ⚠ Two files with the SAME IBAN are not two accounts: it is the same
 * document uploaded twice, and it raises no question.
 */
export function crossCheckBankDetails(ribs: FoundBankDetails[]) {
  const usable = ribs.filter((r) => r.iban || r.titulaire || r.banque);
  const accounts: FoundBankDetails[] = [];

  for (const r of usable) {
    const key = (r.iban ?? "").replace(/\s/g, "").toUpperCase();
    const existing = accounts.find((c) => {
      const otherKey = (c.iban ?? "").replace(/\s/g, "").toUpperCase();
      // Without a readable IBAN on both sides, we cannot conclude it is a
      // duplicate: better to ask than to merge two distinct accounts.
      return key && otherKey && key === otherKey;
    });
    if (!existing) accounts.push(r);
  }

  if (accounts.length < 2) {
    return { plusieurs: false, comptes: accounts, alerte: null };
  }

  const describeAccount = (r: FoundBankDetails) => {
    const parts = [r.banque, r.titulaire].filter(Boolean);
    const lastFour = ibanLastFour(r.iban);
    if (lastFour) parts.push(`compte se terminant par ${lastFour}`);
    return parts.length ? parts.join(", ") : r.nomFichier;
  };

  return {
    plusieurs: true,
    comptes: accounts,
    alerte:
      `${accounts.length} relevés d'identité bancaire différents ont été déposés : ` +
      accounts.map((c) => `« ${describeAccount(c)} »`).join(" et ") +
      ". Indiquez celui sur lequel les loyers doivent être versés.",
  };
}

/* ------------------------------------------------------- the verdict */

/**
 * Cross-checks the holder or holders read in the deed against everything the
 * other documents say.
 *
 * `deedHolders`: the names as the deed gives them (natural person or company
 * name). `evidence`: one per document that names someone.
 */
export function crossCheckOwner(deedHolders: string[], evidence: OwnerNameEvidence[]) {
  const usable = evidence.filter((i) => i.nom && significantNameWords(i.nom).length > 0);
  const deedNames = deedHolders.filter((d) => d && significantNameWords(d).length > 0);

  if (usable.length === 0) {
    return {
      consensus: null,
      appuis: [],
      divergents: [],
      desaccord: false,
      alerte: null,
    } satisfies OwnerCrossCheckVerdict;
  }

  // Group the documents by the person they designate.
  const groups: Array<{ nom: string; membres: OwnerNameEvidence[]; poids: number }> = [];
  for (const item of usable) {
    const g = groups.find((x) => isSamePerson(x.nom, item.nom));
    if (g) {
      g.membres.push(item);
      g.poids += item.poids;
      // Keep the fullest spelling: it will be offered to the manager, so it
      // may as well be readable.
      if (significantNameWords(item.nom).length > significantNameWords(g.nom).length) g.nom = item.nom;
    } else {
      groups.push({ nom: item.nom, membres: [item], poids: item.poids });
    }
  }
  groups.sort((a, b) => b.poids - a.poids || b.membres.length - a.membres.length);

  const strongest = groups[0];
  const deedAgrees = deedNames.length === 0 || deedNames.some((d) => isSamePerson(d, strongest.nom));

  const dissenting = groups.slice(1).flatMap((g) => g.membres);

  if (deedAgrees) {
    return {
      consensus: strongest.nom,
      appuis: strongest.membres,
      divergents: dissenting,
      desaccord: false,
      alerte: null,
    } satisfies OwnerCrossCheckVerdict;
  }

  // The deed names someone that NO other document confirms.
  const sources = strongest.membres.map((m) => m.source);
  const sourceList = sources.length === 1 ? sources[0] : `${sources.slice(0, -1).join(", ")} et ${sources[sources.length - 1]}`;

  return {
    consensus: strongest.nom,
    appuis: strongest.membres,
    divergents: dissenting,
    desaccord: true,
    alerte:
      `L'acte désigne « ${deedNames.join(", ")} » comme propriétaire, mais ` +
      `${strongest.membres.length} autre${strongest.membres.length > 1 ? "s" : ""} ` +
      `pièce${strongest.membres.length > 1 ? "s" : ""} du dossier ` +
      `${strongest.membres.length > 1 ? "portent" : "porte"} le nom de ` +
      `« ${strongest.nom} » (${sourceList}). ` +
      `Cherchez dans l'acte la mention « au profit de », « acquéreur » ou ` +
      `« bénéficiaire » : c'est elle, et elle seule, qui désigne le ` +
      `propriétaire. Corrigez avant d'envoyer le mandat.`,
  } satisfies OwnerCrossCheckVerdict;
}
