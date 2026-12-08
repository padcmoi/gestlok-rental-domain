import { rankTitleDeeds, deedOwnerNames, deedRejectionReason } from "../title-deed/authoritative-deed-selection";
import { leaseFindings } from "../lease/lease-findings";
import { leaseAgeInMonths, sittingTenantCase, RECENT_LEASE_THRESHOLD_MONTHS } from "../lease/sitting-tenant-requirements";
import { isSamePerson, isSamePersonWithinOneLetter } from "./owner-identity-cross-check";
import { documentIdentitySummary, cardSideDiscrepancies } from "../identity/names-on-identity-document";
import type { PropertyKind } from "../property/property-kind";
import { matchIdentityDocumentToPerson } from "../identity/birth-name-and-date-matching";
import type { ExtractedLease } from "../documents/extracted-document-types";
import {
  kindAnnouncedByLabel,
  readingsOfKind,
  type DocumentKind,
  type DocumentReadingRegistry,
} from "../documents/document-reading-registry";

/**
 * THE OWNER FILE DASHBOARD: ONE ITEM PER EXPECTED DOCUMENT.
 *
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE AGENCY'S REQUEST, 01/09/2026:
 *
 * "I want a screen with grey boxes matching the expected documents. They turn
 * green when the document is present, readable and complete, orange on a
 * reading problem, and red when the document is missing. Your report to GP1
 * follows from this screen."
 *
 * ⚠ THIS MODULE IS THEREFORE THE SINGLE SOURCE OF TRUTH: the screen shows it,
 * the report sent to GP1 derives from it, and the email to the owner derives
 * from that in turn. Two separate computations would diverge, and the landlord
 * would receive a request the screen does not show.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ "MISSING" AND "UNREADABLE" ARE NOT HANDLED THE SAME WAY, and mixing them
 * up is costly both ways:
 *
 *   - requesting a document already supplied sends the landlord searching for
 *     nothing, and makes them doubt the rest of the message;
 *   - hiding an unreadable document makes the file look complete, and the
 *     mandate goes out on data nobody read.
 *
 * Real case: on file 6312 the risk report was uploaded, read, and returned
 * nothing. The screen declared it MISSING.
 */

/** The status of an item, in the colours the agency asked for. */
export type ChecklistItemStatus =
  /** Grey: the reading has not happened yet. Unknown. */
  | "attente"
  /** Green: the document is there, was read, and returned what was expected. */
  | "complet"
  /**
   * Yellow: the document is there, returned what was expected, and something
   * harmless remains to REPORT.
   *
   * ⚠⚠ YELLOW IS NOT HALF-ORANGE. The agency's order of 03/09/2026: "you write them
   * in the item, which will then be orange or red, or yellow if it is a note
   * without consequence". A yellow item counts as acquired: it is neither
   * requested nor re-uploaded, and it does not hold the mandate back. It carries
   * a remark the manager reads once, not a task.
   *
   * Without this colour a harmless remark had only two outcomes: stay silent, or
   * turn the item orange and request a document already supplied.
   */
  | "annote"
  /** Orange: the document is there, but its reading returned nothing usable. */
  | "illisible"
  /** Red: no document of the file carries this item. */
  | "absent";

/**
 * What an item has to add, without changing what is requested.
 *
 * ⚠ EACH REMARK CARRIES ITS SOURCE. A GP1 caveat and a gap found between two
 * documents are not fixed in the same place: mixing them would send the
 * manager to the landlord for something that is fixed in GP1.
 */
export type ChecklistItemAnnotation = {
  texte: string;
  /** Where the remark comes from: "GP1", "la pièce", "le rapprochement"... */
  origine: string;
};

export type DocumentChecklistItem = {
  cle: string;
  libelle: string;
  /** The checklist group: "Le bien", "Le propriétaire"... */
  famille: string;
  etat: ChecklistItemStatus;
  /**
   * ⚠ WHY THIS STATUS, in one sentence for the manager. This text feeds the
   * email: a landlord must be able to read it as is.
   */
  motif: string;
  /**
   * The documents of the file that carry this item, if any.
   *
   * ⚠⚠ `porte` SAYS WHAT THE DOCUMENT CONTAINS, and it is what gets displayed.
   *
   * The agency's order of 07/09/2026: "we have said 100 times to read the document
   * and ignore the file name." File 6094 uploads
   * `piece_identite_Marta_elenaFERRAGUT_MASSOT.pdf`: the document holds the
   * passport of JAVIER PERE FERRAGUT, another person. The screen showed the file
   * name, and so confirmed the error instead of correcting it.
   *
   * ⚠ `nomFichier` STAYS, but changes role: it no longer names the document, it
   * only serves to FIND it in GP1. It moves to the background on screen, and
   * `porte` takes its place wherever it is filled.
   */
  pieces: Array<{ documentId: string; nomFichier: string; porte?: string | null }>;
  /**
   * ⚠⚠ THIS ITEM AWAITS THE MANAGER'S VALIDATION.
   *
   * The agency's order of 07/09/2026: "give the manager a button to validate this
   * entry." True when the document is there, read, attached, but a gap was
   * found (translated first name, date off by one digit, truncated Spanish
   * name, a read surname that is actually a first name).
   *
   * ⚠ Rule 14: flagging without offering the action only serves me. Without this
   * button the manager has two outcomes: pay again for a reading that returns
   * the same thing, or ignore the alert.
   */
  aValider?: boolean;
  /**
   * ⚠ REQUIRED OR NOT FOR THIS FILE. A missing document that is not required is
   * not requested: lead on a building built after 1949 need not be asked for.
   */
  exige: boolean;
  /**
   * The remarks attached to THIS item, displayed inside it.
   *
   * ⚠⚠ A CAVEAT IS READ WHERE IT APPLIES. They used to live in a shared banner
   * at the top of the screen, far from their document: one read "GP1 did not
   * give the surface area" without knowing which item to look at. The agency's
   * order of 03/09/2026: the remark goes in the item.
   */
  annotations?: ChecklistItemAnnotation[];
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ WHOSE DOCUMENT THIS IS, WHEN THE ITEM EXPECTS ONE PERSON'S DOCUMENT.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The agency's order, 14/09/2026, file 6587: "an ID card is missing and you request
   * it in your email, rightly, but you must say it is Madame's ID card. Apply
   * this rule all the time: give details in the missing documents." The email
   * said "Your ID document" for everyone: on a file with two principals, one of
   * whom had already supplied theirs, the landlord did not know which was missing.
   *
   * ⚠ A STRUCTURE, NOT A TEXT TO SPLIT AGAIN: the item label keeps its form
   * (another reader, `cochage-gp1`, relies on it), and the email takes the name,
   * birth name and title from here.
   */
  personne?: {
    civilite: "Madame" | "Monsieur" | null;
    prenom: string | null;
    /** The name the person is known by (used name or name on the deed). */
    nom: string;
    /** The birth name when it differs from the displayed name ("née LAMBERT"). */
    nomNaissance: string | null;
    /** For a company: the expected card is its manager's. */
    gerantDe: string | null;
  };
};

export type OwnerFileCompleteness = {
  cases: DocumentChecklistItem[];
  /** What must be requested from the landlord, ready to write in the email. */
  aReclamer: DocumentChecklistItem[];
  /** What is there but unreadable: to re-upload, not to request. */
  aRedeposer: DocumentChecklistItem[];
  /** True when everything required is present and read. */
  complet: boolean;
  /** How many required items are green, out of how many. */
  vertes: number;
  exigees: number;
};

/**
 * THE OFFICIAL CHECKLIST, as the agency supplied it (PDF "Constitution du dossier
 * propriétaire", 10/07/2026).
 *
 * ⚠ IT OVERRIDES ANY SPECIFICATION. It is the business reference: what a
 * manager actually requests from a landlord.
 *
 * ⚠ `natures` says in which document type this item can be found. One upload
 * can carry several: the 6312 diagnostics bundle holds the DPE, asbestos,
 * lead, gas and electricity.
 */
type ExpectedItem = {
  cle: string;
  libelle: string;
  famille: string;
  natures: DocumentKind[];
  /**
   * The field proving the document returned something usable.
   * Dotted path in the fields of the read document.
   */
  preuve: string;
  /** False for documents requested only in some cases. */
  toujoursExige?: boolean;
  /**
   * ⚠⚠ WHAT LOOKS LIKE THIS DOCUMENT WITHOUT BEING ONE.
   *
   * Searched in what the engine UNDERSTOOD of a document it could not classify
   * (its description), never in the file name or the upload label.
   *
   * The agency's order of 03/09/2026, about the 6141 charges statement: "since the
   * document roughly matches what we want, mark it orange but do not exclude it,
   * its data is usable. The right document must still be requested from the
   * owner." The document had been read, paid for, fully understood (the engine
   * described "the tenant charges share, issued by the managing agent, lines
   * with shares and amounts"), then filed under "autre": the item showed
   * "no document of the file carries this item" while it was there.
   */
  approchant?: RegExp;
  /**
   * ⚠⚠ TRUE WHEN THIS PATTERN RECOGNISES THE EXPECTED DOCUMENT ITSELF, not a
   * neighbouring document close to it.
   *
   * The difference drives the ACTION, so everything. "Not exactly this document,
   * ask the landlord" is right for a charges statement replaced by a call for
   * funds; it is wrong for the 6455 articles, which ARE the articles and only
   * need a re-read to be reclassified. Sending the landlord after a document
   * already supplied discredits every other request on the list.
   */
  approchantEstLaPieceElleMeme?: boolean;
};

const EXPECTED_ITEMS: ExpectedItem[] = [
  // ── THE PROPERTY ───────────────────────────────────────────────────────
  {
    cle: "titrePropriete",
    libelle: "Titre de propriété (acte ou attestation)",
    famille: "Le bien",
    natures: ["acte"],
    preuve: "acte.adresse",
    toujoursExige: true,
  },
  {
    cle: "decompteCharges",
    libelle: "Dernier décompte des charges",
    famille: "Le bien",
    natures: ["charges"],
    preuve: "charges.lignes",
    // A charges statement, a call for funds, an adjustment: anything that puts a
    // figure on the co-owner's share, even misfiled.
    approchant:
      /charges?\s+(locatives|de\s+copropri|courantes)|decompte\s+de\s+charges|appel\s+de\s+fonds|regularisation\s+de\s+charges|tanti[eè]mes/i,
  },

  // ── TAXATION ───────────────────────────────────────────────────────────
  /**
   * ⚠⚠ A SEPARATE BLOCK, WITHOUT THE DIAGNOSTICS. The agency's order of 02/09/2026:
   * "your block 4 must be taxation, no need for diagnostics, they are handled
   * elsewhere, and you only put the tax number and the property tax, and
   * whether there was a tax-exempt purchase".
   *
   * ⚠ The tax number kept is the DWELLING's, never the notice holder's: this is
   * the correction the agency required on this very document.
   */
  {
    cle: "descriptifBien",
    libelle: "Numéro fiscal du logement (avis des impôts)",
    famille: "Fiscalité",
    natures: ["ficheBien"],
    preuve: "ficheBien.numeroFiscalLocal",
    toujoursExige: true,
  },
  {
    cle: "taxeFonciere",
    libelle: "Dernière taxe foncière",
    famille: "Fiscalité",
    natures: ["taxe"],
    preuve: "taxe.anneeAvis",
    toujoursExige: true,
  },

  // ── INSURANCE ──────────────────────────────────────────────────────────
  {
    cle: "assurancePno",
    libelle: "Assurance propriétaire non occupant (PNO)",
    famille: "Assurance",
    natures: ["pno"],
    preuve: "pno.assureur",
    toujoursExige: true,
  },

  // ── THE OWNER ──────────────────────────────────────────────────────────
  {
    cle: "pieceIdentite",
    libelle: "Pièce d'identité de chaque propriétaire",
    famille: "Le propriétaire",
    natures: ["cni"],
    preuve: "cni.nom",
    toujoursExige: true,
  },
  {
    cle: "rib",
    libelle: "RIB pour le reversement des loyers",
    famille: "Le propriétaire",
    natures: ["rib"],
    preuve: "rib.iban",
    toujoursExige: true,
  },
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ TWO ITEMS, NOT ONE: THE KBIS AND THE ARTICLES ARE TWO DOCUMENTS.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * The agency's order, 04/09/2026: "for a company the articles must go in an item
   * next to the Kbis, which turns green when the articles are present and read."
   *
   * A single "Kbis and articles" item turned green on the Kbis alone: on 6455
   * the articles were in the file, read and paid for, and nothing on screen
   * said so - they fell among the extra documents, labelled "AUTRE". Conversely,
   * a file without articles would have passed as complete.
   *
   * ⚠ WHAT EACH PROVES, AND WHY BOTH ARE REQUIRED: the Kbis says WHO manages
   * today, the articles say WHAT THEY MAY DO. A mandate signed by a manager the
   * articles do not allow to let does not bind the company.
   */
  {
    cle: "kbis",
    libelle: "Extrait Kbis (si le bien est détenu par une société)",
    famille: "Le propriétaire",
    natures: ["kbis"],
    preuve: "kbis.siren",
  },
  {
    cle: "statuts",
    libelle: "Statuts de la société (si le bien est détenu par une société)",
    famille: "Le propriétaire",
    natures: ["statuts"],
    // ⚠ The company name: it heads every set of articles, and it is the surest
    // proof that the reading returned something.
    preuve: "statuts.raisonSociale",
    /**
     * ⚠⚠ ARTICLES READ BEFORE THIS TYPE EXISTED ARE FILED UNDER "AUTRE".
     *
     * Measured on 6455 on 04/09/2026: the document was read and paid for, and the
     * engine fully understood what it held - "Statuts d'une Société Civile
     * Immobilière (SCI KAN IMMOBILIER)", followed by the date of the general
     * meeting that amended them and the share capital - but no type could
     * receive it.
     *
     * Without this pattern the item would say "no document of the file carries
     * this item" while the document is there: exactly the agency's "why??" on the
     * title deed. It therefore turns ORANGE, with what the document says about
     * itself, and a re-read is enough.
     */
    approchant: /statuts?\s+(d[eu]|constitutifs|mis)|statuts\s+d'une|soci[eé]t[eé]\s+civile\s+immobili/i,
    // ⚠ These ARE the articles: the action is to re-read, not to request again.
    approchantEstLaPieceElleMeme: true,
  },

  /**
   * ⚠⚠ NO "DIAGNOSTICS" ITEM HERE. The agency's order of 02/09/2026: "no need for
   * diagnostics, they are handled elsewhere".
   *
   * They have their own screen, with one card per diagnostic showing its
   * finding, validity and alerts. A "Diagnostics bundle: complete" row in this
   * table said nothing more, and suggested all seven diagnostics were green
   * when a single grouped file had been found.
   */

  // ── IF THE PROPERTY IS ALREADY LET ─────────────────────────────────────
  {
    cle: "bail",
    libelle: "Bail signé (si le bien est déjà loué)",
    famille: "Si le bien est loué",
    natures: ["bail"],
    /**
     * ⚠⚠ THE PATH WAS WRONG, AND THE ITEM COULD NEVER HAVE TURNED GREEN.
     *
     * It targeted `bail.loyer`, which exists nowhere: the `BailExtrait` type
     * carries `loyerMensuel`. The path lookup returned `undefined` and the item
     * stayed ORANGE on a perfectly read lease.
     *
     * ⚠ WHY NOBODY SAW IT: the test settings left the lease out of the reading
     * plan, so no lease was ever read. Measured on 09/09/2026 on the readings kept
     * on the server: among all the paid readings, ZERO leases and ZERO
     * inventories. The two defects hid each other.
     *
     * ⚠ The EFFECTIVE DATE is the second field that matters: it decides whether
     * the lease is older than six months, hence what is requested next.
     */
    preuve: "bail.loyerMensuel",
  },
  {
    cle: "etatDesLieux",
    libelle: "État des lieux d'entrée (si le bien est déjà loué)",
    famille: "Si le bien est loué",
    natures: ["edl"],
    preuve: "edl.date",
  },
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE TWO CASES OF AN ALREADY LET PROPERTY (the agency, 09/09/2026).
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * "When the property is let: for MORE THAN 6 MONTHS, proof of rent payment, to
   * send to the insurer so they take the file over; for LESS THAN 6 MONTHS, the
   * tenant's complete file, and you list the documents needed according to the
   * tenant's status."
   *
   * ⚠ THE TWO ARE EXCLUSIVE: the lease age decides, and the details live in
   * `bien-loue-locataire.ts`.
   */
  {
    cle: "preuvePaiementLoyers",
    libelle: "Preuve du paiement des 6 derniers loyers (bail de plus de 6 mois)",
    famille: "Si le bien est loué",
    /**
     * ⚠ NO DOCUMENT TYPE KNOWN TO THE ENGINE: a tenant statement or a bank
     * statement has no reading type of its own. The item uses the upload, and the
     * manager checks. No extractor is built for a document we only request
     * (the agency: "for now you only ask for the proofs, you do not analyse them").
     */
    natures: [],
    preuve: "",
  },
  {
    cle: "dossierLocataire",
    libelle: "Dossier complet du locataire en place (bail de moins de 6 mois)",
    famille: "Si le bien est loué",
    natures: [],
    preuve: "",
  },
];

/**
 * ⚠⚠ THE DEED SAYS WHAT MUST BE REQUESTED, NOT GP1.
 *
 * The agency's order, 01/09/2026: "as for the automatic version, the deed gives
 * you most of the list of documents to have; so beyond reading GP1, reading
 * the deed is FUNDAMENTAL".
 *
 * The list of expected documents is not fixed: it is DERIVED from the title
 * deed, and from it alone.
 *
 *   | What the deed says         | What it changes in the list               |
 *   |----------------------------|-------------------------------------------|
 *   | two holders                | two ID documents, not one                 |
 *   | a company (SCI) as holder  | Kbis and articles are added               |
 *   | co-owned property          | charges statement, managing agent, shares |
 *   | built before 1949          | lead report mandatory                     |
 *   | built before 1997          | asbestos survey mandatory                 |
 *   | ancillary lots (garage...) | their description in the mandate          |
 *
 * ⚠⚠ UNTIL THE DEED IS READ, THE LIST IS ONLY A BASE. Requesting on that basis
 * makes two mistakes at once: asking for what is not due (lead on a building
 * built after 1949), and omitting what is (the second owner's card, whose existence
 * is not yet known).
 *
 * The deed is therefore the FIRST document to read, and the first to request
 * when missing: without it we do not even know what to ask for.
 */
export type OwnerFileContextFromDeed = {
  acteLu: boolean;
  societe: boolean;
  enCopropriete: boolean;
  anneeConstruction: number | null;
  /** The names on the deed, in its order. */
  mandants: string[];
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE SAME, WITH WHAT IDENTIFIES EACH ONE: birth name, first name,
   * date of birth.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * ⚠ WHY BOTH AND NOT A SINGLE LIST. `mandants` is consumed elsewhere as a list
   * of displayable names, and rule 13 bis targets rules written twice, not two
   * views of one computation: both lists are built IN THE SAME PLACE, from the
   * SAME holders, one after the other. One cannot drift without the other.
   *
   * ⚠ WITHOUT IT, THE 07/09 MATCHING CANNOT RUN. It needs the person's BIRTH
   * name, and a list of full names ("Xavier FERRAGUT-CARBONELL") does not give
   * it: the first name is glued to the surname, and comparing them would fall
   * back into the bag of words we just abandoned.
   */
  mandantsDetailles: ExpectedPrincipal[];
  /**
   * ⚠ WHAT REMAINS UNKNOWN for lack of a read deed, said plainly. The screen
   * must show it: an incomplete list presented as complete is worse than no
   * list.
   */
  reserve: string | null;
  /**
   * ⚠⚠ WHERE THIS CONTEXT COMES FROM: the document itself, not the upload slot.
   *
   * The agency's rule 16: every displayed value carries its ORIGIN. On 6141 the
   * co-ownership and the principals came from an asbestos report filed as
   * "acte", and nothing on screen revealed it.
   */
  acteRetenu: { documentId: string; nomFichier: string } | null;
  /**
   * THE OTHER DOCUMENTS FILED AS "ACTE", SET ASIDE, AND WHY.
   *
   * ⚠⚠ Setting aside IS a decision, and a decision is recorded (rule 22). Two
   * documents filed as "acte" in one file almost always mean a wrong reading:
   * the manager must be able to open it.
   */
  actesEcartes: Array<{ documentId: string; nomFichier: string; motif: string }>;
};

/**
 * ⚠⚠ THE DEED KEPT IS THE RICHEST, NEVER THE FIRST OF THE LIST.
 *
 * The choice is made in `acte-retenu.ts`, the single shared reader of this
 * rule. This module only calls it: duplicating the ranking here would keep two
 * versions alive that would drift unnoticed (the agency's rule 13 bis).
 *
 * ⚠ MEASURED ON 6141 ON 03/09/2026: a long asbestos report filed as "acte"
 * came before the real title, simply because the document store listed it
 * first. The context then showed zero owners and no co-ownership, against two
 * holders and a co-owned lot in the real deed.
 */
export function ownerFileContextFromDeed(registry: DocumentReadingRegistry) {
  const rankedDeeds = rankTitleDeeds(registry);
  const selected = rankedDeeds[0];

  if (!selected) {
    return {
      acteLu: false,
      societe: false,
      enCopropriete: false,
      anneeConstruction: null,
      mandants: [],
      mandantsDetailles: [],
      reserve:
        "Le titre de propriété n'a pas encore été lu. C'est lui qui dit combien de " +
        "propriétaires signent, si le bien appartient à une société, s'il est en " +
        "copropriété et de quelle année il date : sans lui, cette liste n'est qu'un " +
        "socle, et elle peut réclamer à tort comme oublier l'essentiel.",
      acteRetenu: null,
      actesEcartes: [],
    };
  }

  const deed = selected.acte;
  const holders: Array<Record<string, unknown> & { raisonSociale?: string | null }> = Array.isArray(deed.detenteurs)
    ? (deed.detenteurs as Array<Record<string, unknown>>)
    : [];
  const principals = deedOwnerNames(deed);
  /**
   * ⚠⚠ THE SAME LIST, WITH WHAT THE DEED KNOWS OF EACH PERSON.
   *
   * ⚠ Built here, right after `mandants`, from the same holders: the two cannot
   * diverge. The SAME naming rule as the holders' names is applied - company
   * name, or first name and surname - and the same empty entries are dropped, so
   * both lists match one to one.
   */
  const detailedPrincipals: ExpectedPrincipal[] = holders
    .map((d) => {
      const name = ((d.raisonSociale as string | null) || [d.prenom, d.nom].filter(Boolean).join(" ")).trim();
      const isCompany = String(d.raisonSociale ?? "").trim() !== "";
      return {
        nom: name,
        nomPourLaCarte: name,
        societe: isCompany,
        // ⚠ A company has no birth name: its MANAGER carries a card, and the Kbis
        // names them elsewhere.
        nomNaissance: isCompany ? null : ((d.nom as string | null) ?? null),
        nomUsage: (d.nomUsage as string | null) ?? null,
        prenom: (d.prenom as string | null) ?? null,
        dateNaissance: (d.dateNaissance as string | null) ?? null,
      };
    })
    .filter((m) => m.nom !== "");

  const year =
    typeof deed.anneeConstruction === "number" && Number.isFinite(deed.anneeConstruction) ? deed.anneeConstruction : null;

  return {
    acteLu: true,
    acteRetenu: { documentId: selected.documentId, nomFichier: selected.nomFichier },
    actesEcartes: rankedDeeds.slice(1).map((c) => ({
      documentId: c.documentId,
      nomFichier: c.nomFichier,
      motif: deedRejectionReason(selected, c),
    })),
    // ⚠ A company is recognised by its company name, never by a guessed type.
    societe: holders.some((d) => String(d.raisonSociale ?? "").trim() !== ""),
    enCopropriete: deed.copropriete === true,
    anneeConstruction: year,
    mandants: principals,
    mandantsDetailles: detailedPrincipals,
    /**
     * ⚠ THE DEED IS READ BUT DOES NOT SAY EVERYTHING: flag it rather than
     * conclude. A missing construction year leaves lead and asbestos undecidable,
     * and that is information in itself.
     */
    reserve:
      year === null
        ? "L'acte ne donne pas l'année de construction : le constat plomb (avant 1949) " +
          "et le repérage amiante (avant 1997) ne peuvent pas être tranchés, ils sont " +
          "donc réclamés par prudence."
        : holders.length === 0
          ? "L'acte a été lu mais aucun propriétaire n'en a été retenu : le nombre de " +
            "pièces d'identité à réclamer reste inconnu. Ouvrez l'acte."
          : null,
  };
}

/** Follows a dotted path in an object, never throwing. */
function valueAtPath(source: unknown, path: string) {
  let current: unknown = source;
  for (const segment of path.split(".")) {
    if (current === null || current === undefined || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

/** Does the value found prove the reading returned something? */
function isFilled(v: unknown) {
  if (v === null || v === undefined) return false;
  if (typeof v === "string") return v.trim() !== "";
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v).length > 0;
  return true;
}

/**
 * THE STATUS OF EACH EXPECTED DOCUMENT, from the documents read.
 *
 * @param registre     the documents of the file, as the readings filled them
 * @param lectureFaite false until the reading has happened: every item stays
 *                     GREY, and nothing is requested. ⚠ Without this guard, a
 *                     freshly opened file would send the landlord a request
 *                     for all their documents.
 * @param contexte     what makes some documents required or not
 */
/**
 * THE CHECKLIST KEYS, EXPOSED TO BE CHECKED.
 *
 * ⚠ Used by the test that checks every requestable document has its
 * "landlord side" text in `message-dossier-incomplet`. I had written a key
 * from memory ("ficheBienImpots" instead of "descriptifBien"): the dictionary
 * matched nothing, and the email went out with an unexplained line. Neither
 * the compiler nor the tests caught it.
 *
 * ⚠ DO NOT USE IT TO COMPUTE: the items of a file are built by the
 * completeness computation, which applies the requirement rules.
 */
export function ownerChecklistKeys() {
  return EXPECTED_ITEMS.map((a) => a.cle);
}

export function computeOwnerFileCompleteness(
  registry: DocumentReadingRegistry,
  readDone: boolean,
  context: {
    bienLoue?: boolean;
    societe?: boolean;
    enCopropriete?: boolean;
    /**
     * ═════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE DWELLING'S TAX NUMBER, WHEN GP1 ALREADY HOLDS IT.
     * ═════════════════════════════════════════════════════════════════════
     *
     * ⚠⚠ THE AGENCY'S NEW BUSINESS RULE, 09/09/2026: "the tax number is filled in GP1,
     * so the tax notice is not needed. The notice is not mandatory, what matters
     * is the NUMBER. If GP1 has it, that is enough. So the item is green, with no
     * tax document but 'numéro renseigné dans GP1'."
     *
     * ⚠ WHAT WE REQUESTED FOR NOTHING: on 6718 GP1 holds
     * `app_folder.identifiant_fiscal` = 100200300400 while the item was RED and
     * the email asked the landlord to look up the number on impots.gouv.fr. We
     * made them do the work twice.
     *
     * ⚠ It is DATA, not a document: the item uses a GP1 value rather than a
     * document, and SAYS so (rule 16, every value carries its origin). When
     * empty, everything works as before and the notice is requested.
     */
    identifiantFiscalGp1?: string | null;
    /**
     * ⚠⚠ HOW MANY MONTHS THE LEASE HAS BEEN RUNNING. The agency's rule of 09/09/2026:
     * beyond six months the proof of rent payment is requested, below it the
     * tenant's complete file. Null while unknown, and then neither is requested.
     */
    bailDepuisMois?: number | null;
    /**
     * ⚠⚠ WHAT THE PROPERTY IS, ACCORDING TO GP1 (`location_type`).
     *
     * The agency's order of 08/09/2026: "also lighten the file documents, measurement
     * and property sheet." A parking space has neither a living area nor a useful
     * "property information" sheet.
     *
     * ⚠ Optional: when absent, everything stays required as today.
     */
    natureBien?: PropertyKind | null;
    /**
     * ⚠⚠ THE PEOPLE OF THE FILE, IN ORDER. The agency's order, 01/09/2026: "this
     * screen must be interactive, because you will adapt the items to the various
     * cases: several ID cards or passports for several owners, Kbis for a
     * company, etc."
     *
     * A single "ID document" item was wrong as soon as a property is held by two:
     * the file passed as complete with Monsieur's card, and Madame's was never
     * requested. There must be ONE ITEM PER PERSON.
     */
    /**
     * ⚠⚠ A PRINCIPAL MAY BE A COMPANY, AND ITS CARD IS ITS MANAGER'S.
     *
     * The agency, 04/09/2026: "of course the ID card must be in the manager's name",
     * "and the manager is named in the Kbis". A string is therefore no longer
     * enough: the item must know under which name to SEARCH for the document,
     * which is not always the name it DISPLAYS. A plain string is still accepted -
     * the common case, an individual searched under their own name.
     */
    mandants?: Array<string | ExpectedPrincipal>;
    /**
     * ═════════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE DOCUMENTS THE FILE HOLDS THAT THE READING DID NOT RETURN.
     * ═════════════════════════════════════════════════════════════════════════
     *
     * The agency's question, 04/09/2026, in front of a red item "Titre de propriété -
     * ABSENT - aucune pièce du dossier ne porte ce document", on a screen showing
     * just below two other documents read without trouble: "why??"
     *
     * ⚠ BECAUSE THE REGISTRY ONLY RECEIVES SUCCESSFUL READINGS. A document whose
     * reading FAILS, or that GP1 announces without delivering, never enters it:
     * the computation then sees no document of that type and concludes "absent",
     * which is WRONG. The landlord is asked for a document already sent, the worst
     * outcome: it discredits every other request on the list.
     *
     * ⚠ WHAT WE DO WITH THEM: ORANGE, never red. "We have the document, we could
     * not read it" and "send us this document" are two different sentences, and
     * only one is true here.
     */
    piecesNonLues?: Array<{
      documentId: string;
      nomFichier: string;
      /** The label GP1 files it under: it says which item the document claims. */
      libelleGed: string;
      /** What the reading answered, when it answered something. */
      raison?: string | null;
    }>;
  } = {}
) {
  const items: DocumentChecklistItem[] = EXPECTED_ITEMS.flatMap((a) =>
    a.cle === "pieceIdentite"
      ? identityItems(registry, readDone, context.mandants ?? [])
      : [simpleItem(a, registry, readDone, context)]
  );

  const requiredItems = items.filter((c) => c.exige);
  /**
   * ⚠⚠ A YELLOW ITEM IS AN ACQUIRED ITEM. It carries a remark, not a task:
   * counting it as missing would ask the landlord for a document already
   * supplied, and hold the mandate back for an observation.
   */
  const isAcquired = (c: DocumentChecklistItem) => c.etat === "complet" || c.etat === "annote";
  return {
    cases: items,
    // ⚠ ONLY WHAT IS REQUIRED IS REQUESTED. A missing optional document is not a
    // gap: asking for it would waste the landlord's time.
    aReclamer: requiredItems.filter((c) => c.etat === "absent"),
    aRedeposer: requiredItems.filter((c) => c.etat === "illisible"),
    complet: requiredItems.length > 0 && requiredItems.every(isAcquired),
    vertes: requiredItems.filter(isAcquired).length,
    exigees: requiredItems.length,
  };
}

/**
 * WHICH ITEM EXPECTS WHICH DOCUMENT, BEFORE IT IS EVEN OPENED.
 *
 * ⚠⚠ WHY IT IS NEEDED. An item only knows its documents once they are READ:
 * its list is built from the registry, which only holds successful readings.
 * A pending, running or failed document appears in no item. Yet the screen
 * must now show progress INSIDE the item (the agency, 03/09/2026): we must know,
 * before opening, where the result will land.
 *
 * ⚠⚠ THIS ATTACHMENT IS AN OPENING ORDER, NEVER A CLASSIFICATION. It relies on
 * the document store LABEL, which announces what the document is supposed to
 * be and is regularly wrong: the 6381 "Titre propriété" slot held a duplicate
 * certificate, and a file uploaded under "Amiante" carried the DPE. What the
 * document IS is read from its content, and the registry corrects it later.
 * Here we only answer "while it runs, which item should light up".
 *
 * ⚠ A document whose label announces nothing attaches to no item: it goes to
 * the extra documents, the only honest place until it is opened.
 *
 * Returns, for each item key, the ids of the documents it expects.
 * ⚠ Identity items are split per principal on display (`pieceIdentite#0`,
 * `#1`): the key returned here is the base key `pieceIdentite`, to match by
 * prefix.
 */
/**
 * THE DOCUMENTS THE ENGINE COULD NOT CLASSIFY, BUT UNDERSTOOD.
 *
 * ⚠⚠ WE SEARCH ITS DESCRIPTION, that is what it read of the CONTENT. Not the
 * file name, the upload slot or the size: a file name is never information
 * (the agency's rule 20).
 *
 * On file 6141 the charges statement was filed under "autre" with this
 * description, produced by the engine itself: "Courrier de calcul détaillé de
 * la part de charges locatives due par le copropriétaire, établi par la
 * gestionnaire, récapitulant les postes de charges avec tantièmes et
 * montants annuels et mensuels." Everything was there, and the
 * item showed "no document carries this item".
 */
function nearbyDocuments(registry: DocumentReadingRegistry, reason: RegExp) {
  return Object.values(registry)
    .filter((p) => p.nature === "autre")
    .map((p) => {
      const fields: { descriptionSiAutre?: string | null; resume?: string | null } = p.champs;
      return {
        documentId: p.documentId,
        nomFichier: p.nomFichier,
        description: String(fields.descriptionSiAutre ?? fields.resume ?? ""),
      };
    })
    .filter((p) => p.description && reason.test(p.description));
}

export function expectedDocumentsByChecklistItem(steps: Array<{ documentId: string; libelleGed: string }>) {
  const byKey: Record<string, string[]> = {};
  for (const step of steps) {
    const nature = kindAnnouncedByLabel(step.libelleGed);
    if (!nature) continue;
    for (const expected of EXPECTED_ITEMS) {
      if (!expected.natures.includes(nature)) continue;
      (byKey[expected.cle] ??= []).push(step.documentId);
    }
  }
  return byKey;
}

/**
 * ATTACHES THE REMARKS TO THEIR ITEMS, and makes the colour agree with them.
 *
 * ⚠⚠ WHY THIS FUNCTION EXISTS. GP1 caveats were shown in a shared banner at
 * the top of the screen: "GP1 did not give the surface area" without saying
 * which item to look at. The manager had to guess the link, and a harmless
 * remark had only two outcomes, stay silent or turn the item orange. The agency's
 * order of 03/09/2026: the remark goes INTO the item, and turns it yellow when
 * it blocks nothing.
 *
 * ⚠ IT NEVER WORSENS AN ITEM. An orange or red item keeps its colour and gets
 * the remark on top: what blocks outranks what is flagged. Only green turns
 * yellow, because only there could a remark go unnoticed.
 *
 * ⚠ IT IS COMPUTED AT DISPLAY TIME, so readings already paid for benefit
 * without paying anything again.
 */
export function withChecklistAnnotations<T extends OwnerFileCompleteness>(
  base: T,
  notesByKey: Record<string, ChecklistItemAnnotation[]>
) {
  const items = base.cases.map((c) => {
    const notes = notesByKey[c.cle];
    if (!notes?.length) return c;
    return {
      ...c,
      annotations: [...(c.annotations ?? []), ...notes],
      etat: c.etat === "complet" ? ("annote" as const) : c.etat,
    };
  });
  const requiredItems = items.filter((c) => c.exige);
  const isAcquired = (c: DocumentChecklistItem) => c.etat === "complet" || c.etat === "annote";
  return {
    ...base,
    cases: items,
    aReclamer: requiredItems.filter((c) => c.etat === "absent"),
    aRedeposer: requiredItems.filter((c) => c.etat === "illisible"),
    // ⚠ "complet" does not change: a remark does not hold the mandate back.
    complet: requiredItems.length > 0 && requiredItems.every(isAcquired),
    vertes: requiredItems.filter(isAcquired).length,
    exigees: requiredItems.length,
  };
}

/**
 * ONE ID DOCUMENT ITEM PER PERSON, plus the extra cards.
 *
 * ⚠⚠ "You will upload the documents you have, then check that everything you
 * expect is there; if not, you will create extra items that will be empty and
 * red" (the agency, 01/09/2026).
 *
 * So, in this order: each read card is first ATTACHED to the person whose name
 * it carries, then a RED item opens for each person left without a card.
 *
 * ⚠ AND CARDS WE COULD NOT ATTACH TO ANYONE DO NOT DISAPPEAR: they have their
 * own item. An ID document in a stranger's name is the most serious signal of
 * the file - it is what was found on 6273, where a file named after a
 * principal held someone else's passport.
 */
export type ExpectedPrincipal = {
  /** The name DISPLAYED on the item: the principal's, company name included. */
  nom: string;
  /**
   * ⚠⚠ THE NAME THE ID DOCUMENT IS SEARCHED UNDER, not always the displayed
   * one: for a company it is its MANAGER, named by the Kbis. A company has no
   * ID card.
   */
  nomPourLaCarte: string;
  /** True when the principal is a company: the item label says so. */
  societe: boolean;
  /**
   * ⚠⚠ WHAT REALLY IDENTIFIES THE PERSON: their BIRTH name and DATE of birth, as
   * the deed gives them.
   *
   * The agency's order of 07/09/2026: "careful, we mean the birth name, not the
   * used name. With the same birth name and the same date of birth only twins
   * remain possible."
   *
   * ⚠ ALL OPTIONAL, ON PURPOSE: callers passing only a name (the tests, the
   * standalone version) keep working, and matching then falls back on the name
   * alone. A field we lack must never prevent attaching a document that is there.
   */
  nomNaissance?: string | null;
  nomUsage?: string | null;
  prenom?: string | null;
  dateNaissance?: string | null;
  /**
   * "Madame" or "Monsieur" when established (card read, or deed and GP1 agree:
   * see `civiliteDe` in mandants.ts), absent otherwise. Used by the email that
   * requests the card (the agency, 14/09/2026: "Madame's ID card").
   */
  civilite?: "Madame" | "Monsieur" | null;
};

/**
 * ⚠ THE PERSON WHOSE DOCUMENT THE ITEM EXPECTS, as the email will name them.
 * The displayed name is the used name when there is one (the landlord knows
 * the person by it), and the birth name is added when it differs:
 * "Antoinette Louise BRUNET, née LAMBERT".
 */
function personOfItem(m: ExpectedPrincipal) {
  if (m.societe) {
    return {
      civilite: null,
      prenom: null,
      nom: m.nomPourLaCarte,
      nomNaissance: null,
      gerantDe: m.nomPourLaCarte !== m.nom ? m.nom : null,
    };
  }
  const birthName = (m.nomNaissance ?? "").trim() || null;
  const usedName = (m.nomUsage ?? "").trim() || null;
  /**
   * ⚠ FIRST NAMES: the card's when it is read; otherwise those the deed put
   * before the birth name. The item's displayed name is "first names + deed
   * name": we do not guess where the first name ends, we strip the birth name
   * the deed gave separately.
   */
  const stripAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  let firstName = (m.prenom ?? "").trim() || null;
  if (!firstName && birthName) {
    const fullName = m.nom.trim();
    const endsWithBirthName = stripAccents(fullName).endsWith(" " + stripAccents(birthName));
    if (endsWithBirthName) firstName = fullName.slice(0, fullName.length - birthName.length).trim() || null;
  }
  // ⚠ The displayed family name: the used name if any (the landlord knows the
  // person by it), otherwise the birth name.
  const familyName = usedName ?? birthName;
  const name = familyName && firstName ? `${firstName} ${familyName}` : m.nom;
  return {
    civilite: m.civilite ?? null,
    prenom: firstName,
    nom: name,
    nomNaissance: birthName && familyName !== birthName ? birthName : null,
    gerantDe: null,
  };
}

/**
 * ⚠ A STRING IS STILL A VALID PRINCIPAL: the common case, an individual whose
 * card is searched under their own name. Callers unaware of companies (the
 * tests, the standalone version) keep passing names, unchanged.
 */
function normalizePrincipal(m: string | ExpectedPrincipal) {
  return typeof m === "string" ? { nom: m, nomPourLaCarte: m, societe: false } : m;
}

/** The name as the READING returned it, to set against the expected one. */
function nameReadOn(p: { champs: Record<string, unknown> }) {
  const idCard = p.champs.cni as { nom?: string | null; prenoms?: string | null } | undefined;
  return [idCard?.prenoms, idCard?.nom].filter(Boolean).join(" ").trim();
}

/** The item label, which SAYS when the expected card is the manager's. */
function identityLabel(m: ExpectedPrincipal) {
  if (!m.societe) return `Pièce d'identité - ${m.nom}`;
  return m.nomPourLaCarte === m.nom
    ? `Pièce d'identité du gérant - ${m.nom}`
    : `Pièce d'identité du gérant - ${m.nomPourLaCarte} (${m.nom})`;
}

/**
 * WHAT IS SAID WHEN THE CARD IS MISSING, naming an ACTION.
 *
 * ⚠⚠ FOR A COMPANY WHOSE MANAGER IS UNKNOWN, the real action is to read the
 * Kbis, not to write to the landlord: nobody can answer "your SCI must supply
 * its ID document". The Kbis is often already in the file.
 *
 * ⚠ This sentence holds on BOTH paths - the file with no card read, and the
 * one where other cards exist. It only lived on the second: an SCI file with
 * no card at all fell back on "Aucune pièce d'identité au dossier", and the
 * test caught it.
 */
function missingIdentityReason(m: ExpectedPrincipal, fileHasNoIdCard: boolean) {
  if (m.societe && m.nomPourLaCarte === m.nom) {
    return (
      "Le gérant de la société n'est pas connu : c'est le Kbis qui le nomme, et il n'a pas été lu. " +
      "C'est SA pièce d'identité qu'il faut, puisque c'est lui qui signe le mandat."
    );
  }
  if (m.societe) {
    return "Aucune pièce d'identité au nom du gérant. C'est lui qui signe le mandat pour la société.";
  }
  /**
   * ⚠ "MANQUE PIÈCE D'IDENTITÉ" first, as the agency asked on 11/09/2026 on 6587:
   * the missing word must be the first one read. And when the person is known
   * under TWO names (birth name on the deed, used name in GP1), both are named:
   * the card will be uploaded under one or the other.
   */
  const underTheirNames =
    m.nomUsage && m.nomNaissance && m.nomUsage !== m.nomNaissance
      ? ` Elle peut être au nom de ${m.nomNaissance} (nom de naissance) ou de ${m.nomUsage} (nom d'usage).`
      : "";
  return fileHasNoIdCard
    ? `Manque pièce d'identité : aucune au dossier.${underTheirNames}`
    : `Manque pièce d'identité : aucune au nom de cette personne.${underTheirNames}`;
}

function identityItems(
  registry: DocumentReadingRegistry,
  readDone: boolean,
  expectedPrincipals: Array<string | ExpectedPrincipal>
) {
  const principals = expectedPrincipals.map(normalizePrincipal);
  const idCards = readingsOfKind(registry, "cni");
  const shared = {
    famille: "Le propriétaire",
    exige: true,
  };

  /**
   * ⚠⚠ WE NO LONGER GREY EVERYTHING BY DEFAULT, but one case here still calls
   * for it: while NO card has been read, there is nothing to share between the
   * people, and matching a card to a principal makes no sense. From the first
   * card read, the normal computation resumes and the items fill one by one,
   * which the table must show (the agency, 03/09/2026).
   */
  if (idCards.length === 0) {
    const names: ExpectedPrincipal[] = principals.length
      ? principals
      : [{ nom: "le propriétaire", nomPourLaCarte: "le propriétaire", societe: false }];
    return names.map((m, i) => ({
      cle: `pieceIdentite#${i}`,
      libelle: identityLabel(m),
      ...shared,
      // ⚠ Red only once everything is read: before that, we do not know yet.
      etat: readDone ? ("absent" as const) : ("attente" as const),
      motif: readDone ? missingIdentityReason(m, true) : "Les pièces du dossier ne sont pas toutes lues.",
      pieces: [],
      // ⚠ Whose card is expected: this is what the email will write.
      ...(principals.length ? { personne: personOfItem(m) } : {}),
    }));
  }

  const attachedCardIds = new Set<string>();
  const items: DocumentChecklistItem[] = [];

  /**
   * ⚠⚠ A DOCUMENT IS PRESENTED BY WHAT IT CARRIES, NOT BY ITS FILE NAME.
   *
   * The agency's order of 07/09/2026: "we have said 100 times to read the document
   * and ignore the file name." The name is still passed on to find the document
   * in GP1; it no longer NAMES it.
   *
   * ⚠ ONE PLACE DOES IT, called by the three identity paths: attached card, file
   * without a known principal, orphan document. Three copies would end up
   * diverging, and the forgotten one is always the one left on screen.
   */
  const withWhatItCarries = (p: { documentId: string; nomFichier: string; champs: unknown }) => ({
    documentId: p.documentId,
    nomFichier: p.nomFichier,
    porte: documentIdentitySummary((p.champs as Record<string, unknown>)?.cni as Record<string, unknown>),
  });

  // One item per known person, filled by the card bearing their name.
  principals.forEach((m, i) => {
    /**
     * ⚠⚠ SEARCH UNDER THE MANAGER'S NAME WHEN THE PRINCIPAL IS A COMPANY.
     * On 6455 the uploaded card is the manager's: searched under "KAN
     * IMMOBILIER", it was attached to nobody, the item turned red and the
     * document fell into "in another person's name".
     */
    /**
     * ⚠⚠ A NAME FORM NEEDS A FIRST NAME **AND** A SURNAME. Same rule as in
     * `mandants.ts`, and it had to be set HERE TOO: replaying 6455 on the kept
     * readings showed it, not re-reading the code.
     *
     * Without both parts, a card with no birth name produced the form "ERIK"
     * alone, and the same-person check accepts a name fully contained in the
     * other: the manager's item turned green on the FIRST NAME alone, without
     * seeing that the read surname (NOVAR) was not the Kbis one (NOVAK) - and the gap
     * was never stated. A green item for a wrong reason is worse than a red one:
     * nobody checks it.
     */
    const nameFormsOf = (p: (typeof idCards)[number]) => {
      const idCard = p.champs.cni as
        | {
            nom?: string | null;
            prenoms?: string | null;
            nomNaissance?: string | null;
            nomUsage?: string | null;
          }
        | undefined;
      if (!idCard) return [];
      // ⚠⚠ THREE FORMS, NOT TWO: the used name was missing. GP1 often knows the
      // person by it ("Sophea FAURE") while the card carries the birth name
      // ("KEO"). Without this form the card is not attached to its owner.
      return (
        [
          [idCard.prenoms, idCard.nom],
          [idCard.prenoms, idCard.nomNaissance],
          [idCard.prenoms, idCard.nomUsage],
        ] as Array<[string | null | undefined, string | null | undefined]>
      )
        .filter(([a, b]) => (a ?? "").trim() !== "" && (b ?? "").trim() !== "")
        .map(([a, b]) => `${a} ${b}`);
    };
    /**
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠⚠ BIRTH NAME AND DATE OF BIRTH ATTACH FIRST.
     * ═══════════════════════════════════════════════════════════════════════
     *
     * ⚠ THE AGENCY'S ORDER, 07/09/2026, about 6094: "you applied too strict an
     * instruction. It is a shortened, frenchified Spanish first name, so you put
     * nothing, although you read the ID card correctly. Limit my instruction to
     * the surname only." Then: "careful, we mean the BIRTH name, not the used
     * name."
     *
     * ⚠ WHAT THE OLD MATCHING DID: it threw surname and first name into one bag of
     * words and required two common words. "Xavier FERRAGUT-CARBONELL" against
     * "FERRAGUT JAVIER PERE" had only one. The card fell into "in another
     * person's name", the principal's fields stayed EMPTY, the frame turned red -
     * on a perfect reading.
     *
     * ⚠ IT REMAINS AS A FALLBACK, not removed: it can attach a card when the birth
     * name was not returned separately, and it carries the "one letter off"
     * tolerance that saved the 6455 card.
     */
    /**
     * ⚠⚠ THIS MATCHING ONLY RUNS WHEN THE BIRTH NAME IS KNOWN.
     *
     * ⚠ MY TEST BENCH CAUGHT IT: my first version fell back on `nomPourLaCarte`
     * when `nomNaissance` was missing. But `nomPourLaCarte` is a FULL name - "NOVAK
     * Erik", first name included. Comparing it with a birth name ("NOVAK") made up
     * a gap that does not exist, and turned three perfectly green items yellow,
     * including the 6455 manager's.
     *
     * Without a birth name we do not know what we compare: the old matching then
     * does its job, it was never wrong in those cases.
     */
    const principalIdentity = m.nomNaissance
      ? {
          nomNaissance: m.nomNaissance,
          nomUsage: m.nomUsage,
          prenoms: m.prenom,
          dateNaissance: m.dateNaissance,
        }
      : null;
    const identityReadOn = (p: (typeof idCards)[number]) => {
      const idCard = p.champs.cni as Record<string, unknown> | undefined;
      return {
        nomNaissance: (idCard?.nomNaissance as string) ?? (idCard?.nom as string) ?? null,
        nomUsage: (idCard?.nomUsage as string) ?? null,
        prenoms: (idCard?.prenoms as string) ?? null,
        dateNaissance: (idCard?.dateNaissance as string) ?? null,
        sexe: (idCard?.sexe as string) ?? null,
      };
    };
    const byCivilStatus = principalIdentity
      ? idCards
          .map((p) => ({ p, r: matchIdentityDocumentToPerson(principalIdentity, identityReadOn(p)) }))
          .filter((x) => x.r.cest)
      : [];

    const strictMatches = byCivilStatus.length
      ? byCivilStatus.map((x) => x.p)
      : idCards.filter((p) => nameFormsOf(p).some((f) => isSamePerson(m.nomPourLaCarte, f)));

    /**
     * ⚠ THE GAPS THE MATCHING FOUND, all of them, hiding none: frenchified first
     * name, date off by one digit, truncated Spanish name, a read surname that is
     * actually a first name. The manager decides to open the document on them,
     * and they turn the frame orange rather than green.
     */
    const matchingGaps = [...new Set(byCivilStatus.flatMap((x) => x.r.ecarts))];
    /**
     * ⚠⚠ AND THE GAPS BETWEEN THE SIDES OF ONE CARD (the agency, 12/09/2026, 6963:
     * the front and the back gave two different birth years). They are stated with
     * both readings and their files, and turn the frame yellow with the action to
     * fix it. Computed on the CORRECTED registry: a reading fixed by hand that
     * reconciles the sides clears the gap, and the frame turns green again.
     */
    const sideGaps = (docs: typeof idCards) =>
      cardSideDiscrepancies(
        docs.map((p) => ({
          nomFichier: p.nomFichier,
          cni: p.champs.cni as Record<string, unknown> | undefined,
        }))
      );
    /**
     * ⚠⚠ OTHERWISE, THE SAME PERSON ONE LETTER OFF.
     *
     * Measured on 6455 on 05/09/2026, card opened: it prints "NOVAK ERIK", the
     * reading returned "NOVAR ERIK". A K read as an R moved the manager's card into
     * "ID document in another person's name" and left their item RED, on a
     * complete file.
     *
     * ⚠ The attachment is STATED in the reason: it does not decide identity, it
     * only avoids losing a document that is there.
     */
    const nearMatches = strictMatches.length
      ? []
      : idCards.filter((p) => nameFormsOf(p).some((f) => isSamePersonWithinOneLetter(m.nomPourLaCarte, f)));
    const ownCards = strictMatches.length ? strictMatches : nearMatches;
    const offByOneLetter = strictMatches.length === 0 && nearMatches.length > 0;
    ownCards.forEach((p) => attachedCardIds.add(p.documentId));

    const readable = ownCards.filter((p) => isFilled(valueAtPath(p.champs, "cni.nom")));
    /**
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠⚠ A DOCUMENT ATTACHED WITH A GAP IS YELLOW, NEITHER RED NOR GREEN.
     * ═══════════════════════════════════════════════════════════════════════
     *
     * The agency's order of 07/09/2026: "if the first name differs, show the
     * difference in the frame, but still fill the card fields, while showing it
     * yellow or orange, and give the manager a button to validate this entry."
     *
     * ⚠ WHY YELLOW AND NOT ORANGE. Orange (`illisible`) says the reading returned
     * nothing usable: wrong here, the document is there, read, and its fields
     * fill the principal. Yellow (`annote`) says exactly what it is: acquired,
     * not holding the mandate back, with one thing to look at once.
     *
     * ⚠ AND GREEN WOULD BE WORSE THAN RED: a green item for a wrong reason is
     * never checked by anyone.
     */
    const shownGaps = [...matchingGaps, ...sideGaps(ownCards)];
    const hasGap = ownCards.length > 0 && readable.length > 0 && shownGaps.length > 0;

    items.push({
      cle: `pieceIdentite#${i}`,
      libelle: identityLabel(m),
      ...shared,
      etat: ownCards.length === 0 ? "absent" : readable.length === 0 ? "illisible" : hasGap ? "annote" : "complet",
      motif:
        ownCards.length === 0
          ? missingIdentityReason(m, false)
          : readable.length === 0
            ? "Une pièce a été déposée pour cette personne, mais rien n'a pu en être lu."
            : hasGap
              ? // ⚠ THE GAPS IN PLAIN WORDS, ALL OF THEM, with both spellings: this
                // is the text the manager reads before opening the document.
                `Pièce d'identité rattachée à cette personne, avec une réserve. ` + shownGaps.join(" ")
              : offByOneLetter
                ? `Pièce rattachée À UNE LETTRE PRÈS : la lecture donne « ${nameReadOn(ownCards[0])} », ` +
                  `le dossier attend « ${m.nomPourLaCarte} ». C'est presque toujours la lecture qui a ` +
                  `glissé, pas la personne qui change : ouvrez la pièce, puis corrigez la lecture ou ` +
                  `validez-la telle quelle.`
                : m.societe
                  ? "Pièce d'identité du gérant présente et lue."
                  : "Pièce d'identité présente et lue.",
      /**
       * ⚠⚠ THE ACTION IS OFFERED IN PLACE (rule 14 of CLAUDE.md). Flagging without
       * a way to fix only serves me: the item therefore carries what is needed to
       * validate, and the screen shows the "validate this entry" button.
       */
      aValider: hasGap,
      pieces: ownCards.map(withWhatItCarries),
      // ⚠ Whose card is expected: this is what the email will write when it is
      // missing (the agency, 14/09/2026: "Madame's ID card").
      personne: personOfItem(m),
    });
  });

  /**
   * ⚠ WITH NO KNOWN PRINCIPAL, nothing can be shared out: a single item opens
   * rather than inventing people. The file will say how many are needed once
   * GP1 has answered.
   */
  if (principals.length === 0) {
    const readableCards = idCards.filter((p) => isFilled(valueAtPath(p.champs, "cni.nom")));
    return [
      {
        cle: "pieceIdentite",
        libelle: "Pièce d'identité de chaque propriétaire",
        ...shared,
        etat: idCards.length === 0 ? "absent" : readableCards.length === 0 ? "illisible" : "complet",
        motif:
          idCards.length === 0
            ? "Aucune pièce d'identité au dossier."
            : readableCards.length === 0
              ? "Une pièce a été déposée, mais rien n'a pu en être lu."
              : "Pièce d'identité présente et lue. Le nombre de propriétaires n'est pas encore connu : à vérifier quand il le sera.",
        pieces: idCards.map(withWhatItCarries),
      },
    ] satisfies DocumentChecklistItem[];
  }

  // ⚠ Cards no person claims: they are shown.
  const orphanCards = idCards.filter((p) => !attachedCardIds.has(p.documentId));
  if (orphanCards.length) {
    items.push({
      cle: "pieceIdentite#orphelines",
      libelle: `Pièce d'identité au nom d'une autre personne (${orphanCards.length})`,
      famille: "Le propriétaire",
      exige: false,
      etat: "illisible",
      motif:
        "Cette pièce ne correspond à aucun propriétaire connu du dossier. Ouvrez-la : " +
        "soit elle appartient à quelqu'un d'autre, soit un mandant manque à la fiche GP1.",
      pieces: orphanCards.map(withWhatItCarries),
    });
  }

  return items;
}

/** An item for a document expected in a single copy. */
function simpleItem(
  a: ExpectedItem,
  registry: DocumentReadingRegistry,
  readDone: boolean,
  context: {
    bienLoue?: boolean;
    societe?: boolean;
    enCopropriete?: boolean;
    /**
     * ═════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE DWELLING'S TAX NUMBER, WHEN GP1 ALREADY HOLDS IT.
     * ═════════════════════════════════════════════════════════════════════
     *
     * ⚠⚠ THE AGENCY'S NEW BUSINESS RULE, 09/09/2026: "the tax number is filled in GP1,
     * so the tax notice is not needed. The notice is not mandatory, what matters
     * is the NUMBER. If GP1 has it, that is enough. So the item is green, with no
     * tax document but 'numéro renseigné dans GP1'."
     *
     * ⚠ WHAT WE REQUESTED FOR NOTHING: on 6718 GP1 holds
     * `app_folder.identifiant_fiscal` = 100200300400 while the item was RED and
     * the email asked the landlord to look up the number on impots.gouv.fr. We
     * made them do the work twice.
     *
     * ⚠ It is DATA, not a document: the item uses a GP1 value rather than a
     * document, and SAYS so (rule 16, every value carries its origin). When
     * empty, everything works as before and the notice is requested.
     */
    identifiantFiscalGp1?: string | null;
    /**
     * ⚠⚠ HOW MANY MONTHS THE LEASE HAS BEEN RUNNING. The agency's rule of 09/09/2026:
     * beyond six months the proof of rent payment is requested, below it the
     * tenant's complete file. Null while unknown, and then neither is requested.
     */
    bailDepuisMois?: number | null;
    /**
     * ⚠ WHAT THE PROPERTY IS, as GP1 announces it. It lightens the list of
     * requested documents when the property is not a dwelling (the agency, 08/09/2026).
     */
    natureBien?: PropertyKind | null;
    piecesNonLues?: Array<{
      documentId: string;
      nomFichier: string;
      libelleGed: string;
      raison?: string | null;
    }>;
  }
) {
  return (() => {
    const required = isRequiredForThisFile(a, context);

    // Every document of the file belonging to one of the targeted types.
    const candidates = a.natures.flatMap((n) => readingsOfKind(registry, n));

    /**
     * ⚠⚠ AN ITEM FILLS AS SOON AS ITS DOCUMENT IS READ, without waiting for the
     * others. The agency's order of 03/09/2026: the table is the first screen, and
     * "the document reading sequence [happens] directly in the items". The
     * computation used to stop here until the whole reading was done, returning
     * EVERYTHING grey: the table would have stayed grey from start to end, never
     * showing any progress.
     *
     * What `lectureFaite` still drives, and only it: the difference between RED
     * and GREY when nothing was found. While documents remain to open, an empty
     * item means "not known yet", never "absent". Declaring a document missing
     * before reading everything would ask the landlord for a document that may be
     * being read.
     */
    /**
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠⚠ WHAT IS EXPECTED IS NOT A DOCUMENT, IT IS A NUMBER.
     * ═══════════════════════════════════════════════════════════════════════
     *
     * ⚠⚠ THE AGENCY'S NEW BUSINESS RULE, 09/09/2026: "the notice is not mandatory,
     * what matters is the NUMBER. If GP1 has it, that is enough. So the item is
     * green, with no tax document but 'numéro renseigné dans GP1'."
     *
     * ⚠ MEASURED ON 6718: GP1 holds 100200300400 while the item was red and the
     * email sent the landlord to look up the number on impots.gouv.fr. The data
     * was ours from the start.
     *
     * ⚠ THE RULE COMES BEFORE EVERYTHING ELSE, including "a document comes
     * close": on this file the document uploaded in the property sheet slot is
     * actually the property tax notice. It no longer matters, since the document
     * is not what is expected.
     *
     * ⚠ AND THE ORIGIN IS STATED (rule 16): the item announces GP1, not a
     * document, so nobody looks for a document that is not in the file.
     */
    if (a.cle === "descriptifBien") {
      const taxNumber = (context.identifiantFiscalGp1 ?? "").trim();
      if (taxNumber !== "") {
        return {
          cle: a.cle,
          libelle: a.libelle,
          famille: a.famille,
          etat: "complet" as const,
          motif:
            `Numéro fiscal du logement renseigné dans GP1 : ${taxNumber}. ` +
            `L'avis des impôts n'est pas exigé en lui-même, c'est le numéro qui l'est : ` +
            `rien n'est à demander au bailleur.`,
          // ⚠ NO DOCUMENT: the item is served by data, and must not suggest that a
          // document of the file carries it.
          pieces: [],
          exige: required,
        };
      }
    }

    if (candidates.length === 0) {
      /**
       * ⚠⚠ BEFORE SAYING "ABSENT", LOOK AT WHAT COMES CLOSE.
       *
       * The agency's order of 03/09/2026: a document that roughly matches is marked
       * ORANGE, without being set aside, "because its data is usable; the right
       * document must still be requested".
       *
       * ⚠ We search what the engine UNDERSTOOD of the document, never the file name
       * or its upload slot. On 6141 the charges statement had been read and
       * described word for word, then filed under "autre": the item announced "no
       * document of the file carries this item" while the document was there, paid
       * for and readable.
       */
      const nearby = a.approchant ? nearbyDocuments(registry, a.approchant) : [];
      if (nearby.length > 0) {
        return {
          cle: a.cle,
          libelle: a.libelle,
          famille: a.famille,
          etat: "illisible" as const,
          motif: a.approchantEstLaPieceElleMeme
            ? "Le dossier porte bien ce document : il a été lu et payé, mais avant que " +
              "cette pièce ait son propre type. Une relecture suffit à le reclasser, " +
              "ne le redemandez pas au bailleur. " +
              `Ce que la pièce dit d'elle-même : « ${(nearby[0]?.description ?? "").slice(0, 220)} »`
            : "Une pièce du dossier s'en approche et ses données sont exploitables, " +
              "mais ce n'est pas exactement ce document : à demander au bailleur. " +
              `Ce que la pièce dit d'elle-même : « ${(nearby[0]?.description ?? "").slice(0, 220)} »`,
          pieces: nearby.map((p) => ({ documentId: p.documentId, nomFichier: p.nomFichier })),
          exige: required,
        };
      }
      /**
       * ⚠⚠ DOES THE FILE HOLD THIS DOCUMENT WITHOUT US BEING ABLE TO READ IT?
       *
       * This is the agency's "why??" of 04/09/2026, about a title deed declared ABSENT
       * on a file that had one. The registry ONLY receives successful readings: a
       * document whose reading fails vanishes from the computation, and the item
       * concludes "no document of the file carries this item", which is wrong.
       *
       * ⚠ WE RELY ON THE UPLOAD LABEL, the only time it has a say: precisely because
       * the CONTENT could not be read. It never asserts what the document IS, it
       * only says a document claiming this item exists and awaits a re-read.
       */
      const announced = (context.piecesNonLues ?? []).filter((p) => {
        const nature = kindAnnouncedByLabel(p.libelleGed);
        return nature !== null && a.natures.includes(nature);
      });
      if (announced.length > 0) {
        const statedReason = announced.find((p) => (p.raison ?? "").trim())?.raison ?? null;
        return {
          cle: a.cle,
          libelle: a.libelle,
          famille: a.famille,
          // ⚠ ORANGE, NOT RED: the document is there, its reading is what is missing.
          etat: "illisible" as const,
          motif:
            "Le dossier porte bien cette pièce, mais sa lecture n'a rien rendu : " +
            "elle est à rouvrir ou à relire, PAS à redemander au bailleur." +
            inFrench(statedReason),
          pieces: announced.map((p) => ({ documentId: p.documentId, nomFichier: p.nomFichier })),
          exige: required,
        };
      }

      return {
        cle: a.cle,
        libelle: a.libelle,
        famille: a.famille,
        etat: readDone ? ("absent" as const) : ("attente" as const),
        motif: !readDone
          ? "Les pièces du dossier ne sont pas toutes lues."
          : required
            ? "Aucune pièce du dossier ne porte ce document."
            : `Aucune pièce ne le porte, et il n'est pas exigé ici : ${whyNotRequired(a, context)}`,
        pieces: [],
        exige: required,
      };
    }

    /**
     * ⚠ A PRESENT DOCUMENT THAT RETURNED NOTHING IS NOT A MISSING DOCUMENT.
     * That is the whole difference between "send us this document" and
     * "re-upload it, we could not read it".
     */
    const usable = candidates.filter((p) => isFilled(valueAtPath(p.champs, a.preuve)));
    if (usable.length === 0) {
      return {
        cle: a.cle,
        libelle: a.libelle,
        famille: a.famille,
        etat: "illisible" as const,
        motif:
          candidates.length > 1
            ? `${candidates.length} pièces ont été déposées pour ce document, aucune n'a pu être exploitée.`
            : "La pièce a bien été déposée et ouverte, mais rien n'a pu en être tiré.",
        pieces: candidates.map((p) => ({ documentId: p.documentId, nomFichier: p.nomFichier })),
        exige: required,
      };
    }

    /**
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠⚠ A SALE CERTIFICATE IS ENOUGH: THE ITEM IS GREEN, WITH ITS CAVEAT.
     * ═══════════════════════════════════════════════════════════════════════
     *
     * ⚠⚠ THE AGENCY'S NEW BUSINESS RULE, 09/09/2026: "a sale certificate is enough,
     * the deed is not mandatory. So you can show green while flagging that it is
     * a certificate and not the deed."
     *
     * ⚠ WHAT CAME BEFORE, AND WHY IT CHANGES. The item turned ORANGE with the
     * reason "it carries neither the occupation, nor the matrimonial regime, nor
     * the marriage". True for the 6312 preliminary contract certificate, NOT true
     * in general: measured on 09/09/2026 on 6718, whose certificate DOES carry
     * both principals' occupation. The reason asserted an absence without looking
     * for it, and held the file back for a document the business accepts.
     *
     * ⚠⚠ WE NO LONGER STATE WHAT IS MISSING IN GENERAL, WE LOOK AT WHAT THE
     * DOCUMENT RETURNED. Rule 0 ter: the reading is there, field by field, read it
     * instead of reciting. A single missing mention is named; none, and the
     * caveat shrinks to "it is a certificate".
     *
     * ⚠ The matrimonial regime is NOT requested from the landlord when missing:
     * GP1 holds it (`regime_matrimonial`, taken over by `gp1-reprise`). The
     * occupation exists nowhere but in the deed: it is the only one that goes to
     * manual entry, through the existing `professionMandant` need.
     */
    if (a.cle === "titrePropriete") {
      const onlyCertificate = usable.every((p) => valueAtPath(p.champs, "acte.typeTitre") === "attestation");
      if (onlyCertificate) {
        const holders = usable.flatMap((p) => {
          const d = valueAtPath(p.champs, "acte.detenteurs");
          return Array.isArray(d) ? (d as Array<Record<string, unknown>>) : [];
        });
        const carries = (field: string) =>
          holders.length > 0 && holders.some((d) => typeof d[field] === "string" && String(d[field]).trim() !== "");
        const missing = [
          carries("profession") ? null : "la profession",
          carries("statutMatrimonial") ? null : "le régime matrimonial",
        ].filter((x) => x !== null);

        return {
          cle: a.cle,
          libelle: a.libelle,
          famille: a.famille,
          // ⚠ "annote" is GREEN WITH A REMARK: it counts as acquired (see the acquired
          // check), it does not hold the mandate back, and it is visible.
          etat: "annote" as const,
          motif:
            "Titre de propriété établi par une ATTESTATION notariée, et non par l'acte complet. " +
            "Elle suffit à prouver la propriété" +
            (missing.length === 0
              ? " et porte les mentions dont le mandat a besoin."
              : ` mais ne porte pas ${missing.join(" ni ")} : cette mention figure normalement à ` +
                `l'acte, et il faut donc la renseigner à la main.`),
          pieces: usable.map((p) => ({ documentId: p.documentId, nomFichier: p.nomFichier })),
          exige: required,
        };
      }
    }

    /**
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE LEASE: UPLOADED IN FULL? FILLED IN BY HAND?
     * ═══════════════════════════════════════════════════════════════════════
     *
     * ⚠⚠ THE AGENCY'S ORDER, 09/09/2026: "you must request the complete lease, and
     * note the inconsistencies for the manager."
     *
     * ⚠ THE CASE THAT TRIGGERED IT: the 6718 lease holds only the FIRST and the
     * LAST page of the contract. The whole body of the lease is missing, and nothing
     * flagged it: the reading returned plausible values, the item was green, and
     * the mandate would have gone out on a truncated document.
     *
     * ⚠ AND A HANDWRITTEN LEASE GETS CHECKED. Decision of the same day, on my
     * question about a reading by a more expensive model: "no, a handwritten
     * lease will be checked by the manager, write in the lease item: bail
     * manuscrit". The item SAYS so, in full.
     */
    if (a.cle === "bail") {
      const leaseReading = usable.find((p) => {
        const lease = valueAtPath(p.champs, "bail");
        return !!lease && typeof lease === "object";
      });
      const leaseFields: { bail?: ExtractedLease | null } | undefined = leaseReading?.champs;
      const findings = leaseFindings(leaseFields?.bail ?? null);
      const toRequest = findings.filter((c) => c.aReclamer);
      const remarks = findings.filter((c) => !c.aReclamer);

      if (toRequest.length > 0) {
        return {
          cle: a.cle,
          libelle: a.libelle,
          famille: a.famille,
          // ⚠ The document IS there: its content is not enough. Orange, hence "to
          // re-upload", and the email will request the complete lease.
          etat: "illisible" as const,
          motif: toRequest.map((c) => c.texte).join(" "),
          pieces: usable.map((p) => ({ documentId: p.documentId, nomFichier: p.nomFichier })),
          exige: required,
        };
      }
      if (remarks.length > 0) {
        return {
          cle: a.cle,
          libelle: a.libelle,
          famille: a.famille,
          // ⚠ Green WITH a remark: the lease is usable, it needs a human re-read.
          // Holding it orange would block the mandate for a document the business
          // accepts.
          etat: "annote" as const,
          motif: `Bail présent et lu. ${remarks.map((c) => c.texte).join(" ")}`,
          pieces: usable.map((p) => ({ documentId: p.documentId, nomFichier: p.nomFichier })),
          exige: required,
        };
      }
    }

    return {
      cle: a.cle,
      libelle: a.libelle,
      famille: a.famille,
      etat: "complet" as const,
      motif: "Document présent et lu.",
      pieces: usable.map((p) => ({ documentId: p.documentId, nomFichier: p.nomFichier })),
      exige: required,
    };
  })();
}

/**
 * Is this document required FOR THIS FILE?
 *
 * ⚠ Requesting a Kbis from an individual, or a lease on a vacant property,
 * discredits the whole message: the landlord stops reading the list.
 */
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * WHY THIS DOCUMENT IS NOT REQUESTED HERE. IN PLAIN WORDS, IN THE ITEM.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ The agency's order, 04/09/2026, about the grey charges statement item: "on
 * the last statement put single ownership, that is why the document is not
 * required, AT LEAST WE KNOW WHY."
 *
 * ⚠ "Not required for this file" says nothing: the manager can neither check
 * nor contradict it. A co-owned file the module took for a detached house
 * would produce exactly the same text, and nobody would notice. Naming the
 * REASON makes the decision contestable, hence checkable: rule 22, setting
 * aside is a decision, and a decision is recorded.
 */
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * WHY THE READING RETURNED NOTHING, IN FRENCH. NEVER A TECHNICAL CODE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ WHAT THE AGENCY SAW ON 04/09/2026, in the title deed item, word for word:
 *
 *     What the reading answered: « [POST]
 *     "<address of the reading API>": 504 Gateway Time-out »
 *
 * An API address and an HTTP code, shown to a manager. Exactly what the "no
 * technical jargon" instruction forbids: she can do nothing with it, and the
 * message does not even say the most important part, that the reading was
 * INTERRUPTED and only needs to be restarted.
 *
 * ⚠ AND THE CAUSE MATTERS. The 6312 title is a very heavy scan in production:
 * its reading exceeds the allowed time. The document is not unreadable, our chain
 * gave up before the end. Saying "restart" rather than "unreadable" avoids
 * asking the landlord again for a perfectly valid document.
 */
function inFrench(statedReason: string | null) {
  const raw = (statedReason ?? "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();

  if (/504|gateway\s*time-?out|timeout|etimedout|delai/.test(lower)) {
    return (
      " La lecture a été INTERROMPUE parce qu'elle a duré trop longtemps, " +
      "souvent sur un document très lourd. Le document lui-même n'est pas en " +
      "cause : relancez la lecture."
    );
  }
  if (/413|too\s*large|trop\s*volumineux/.test(lower)) {
    return " Le document est trop volumineux pour être lu d'un seul tenant.";
  }
  if (/502|503|econnrefused|fetch failed|network/.test(lower)) {
    return " La lecture n'a pas abouti : le service n'a pas répondu. Relancez-la.";
  }
  if (/401|403|forbidden|unauthorized/.test(lower)) {
    return " Le document n'a pas pu être récupéré : accès refusé par GP1.";
  }
  if (/404|not\s*found/.test(lower)) {
    return " Le document n'a pas été trouvé dans GP1 sous cette référence.";
  }

  /**
   * ⚠ ANYTHING THAT LOOKS LIKE CODE IS KEPT QUIET. An API address, an HTTP
   * method, a brace: signs of a message written for a developer. We then say
   * what we know, without copying it.
   */
  if (/https?:\/\/|\/api\/|\[(post|get|put)\]|\{|\}|^\w+error/i.test(raw)) {
    return " La lecture n'a rien rendu d'exploitable. Ouvrez la pièce, ou relancez la lecture.";
  }
  return ` Ce que la lecture a répondu : « ${raw.slice(0, 200)} »`;
}

function whyNotRequired(
  a: ExpectedItem,
  context: {
    bienLoue?: boolean;
    societe?: boolean;
    enCopropriete?: boolean;
    /**
     * ═════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE DWELLING'S TAX NUMBER, WHEN GP1 ALREADY HOLDS IT.
     * ═════════════════════════════════════════════════════════════════════
     *
     * ⚠⚠ THE AGENCY'S NEW BUSINESS RULE, 09/09/2026: "the tax number is filled in GP1,
     * so the tax notice is not needed. The notice is not mandatory, what matters
     * is the NUMBER. If GP1 has it, that is enough. So the item is green, with no
     * tax document but 'numéro renseigné dans GP1'."
     *
     * ⚠ WHAT WE REQUESTED FOR NOTHING: on 6718 GP1 holds
     * `app_folder.identifiant_fiscal` = 100200300400 while the item was RED and
     * the email asked the landlord to look up the number on impots.gouv.fr. We
     * made them do the work twice.
     *
     * ⚠ It is DATA, not a document: the item uses a GP1 value rather than a
     * document, and SAYS so (rule 16, every value carries its origin). When
     * empty, everything works as before and the notice is requested.
     */
    identifiantFiscalGp1?: string | null;
    /**
     * ⚠⚠ HOW MANY MONTHS THE LEASE HAS BEEN RUNNING. The agency's rule of 09/09/2026:
     * beyond six months the proof of rent payment is requested, below it the
     * tenant's complete file. Null while unknown, and then neither is requested.
     */
    bailDepuisMois?: number | null;
    natureBien?: PropertyKind | null;
  }
) {
  if (a.cle === "decompteCharges") {
    return context.enCopropriete === false
      ? "le bien est en MONOPROPRIÉTÉ, il n'y a donc ni syndic ni décompte de charges."
      : "la copropriété n'est pas établie, l'acte ne l'a pas dit.";
  }
  if (a.cle === "kbis" || a.cle === "statuts") {
    const doc = a.cle === "kbis" ? "d'extrait Kbis" : "de statuts";
    return context.societe === false
      ? `le bien appartient à des PERSONNES PHYSIQUES, qui n'ont pas ${doc}.`
      : "aucune pièce ne dit encore si le bailleur est une société.";
  }
  if (a.cle === "bail" || a.cle === "etatDesLieux") {
    return context.bienLoue === false
      ? "le bien n'est PAS LOUÉ aujourd'hui : il n'y a ni bail ni état des lieux en cours."
      : "GP1 ne dit pas si le bien est loué.";
  }
  /**
   * ⚠⚠ THE TWIN OF THE REQUIREMENT CHECK, AND THEY ALWAYS GO TOGETHER.
   * An item set aside without a reason is one nobody can contest: it must SAY
   * whether the answer is "no" or not known yet.
   */
  if (a.cle === "preuvePaiementLoyers" || a.cle === "dossierLocataire") {
    if (context.bienLoue === false) {
      return "le bien n'est PAS LOUÉ aujourd'hui : il n'y a pas de locataire en place.";
    }
    const months = context.bailDepuisMois ?? null;
    if (months === null) {
      return (
        "l'ancienneté du bail n'est pas connue : ni le contrat ni GP1 ne donnent la date " +
        "d'entrée du locataire, et c'est elle qui décide de ce qu'il faut demander."
      );
    }
    const leaseCase = sittingTenantCase(months);
    if (a.cle === "preuvePaiementLoyers") {
      return (
        `le bail a ${months} mois, soit moins de ${RECENT_LEASE_THRESHOLD_MONTHS} : c'est le DOSSIER DU ` +
        `LOCATAIRE qui est demandé, pas la preuve de paiement.`
      );
    }
    return leaseCase === "preuve_de_paiement"
      ? `le bail a ${months} mois, soit plus de ${RECENT_LEASE_THRESHOLD_MONTHS} : le dossier d'origine du ` +
          `locataire n'est plus exigible, c'est la PREUVE DU PAIEMENT des loyers qui est ` +
          `demandée.`
      : "les conditions qui le rendraient obligatoire ne sont pas réunies.";
  }
  return "les conditions qui le rendraient obligatoire ne sont pas réunies.";
}

function isRequiredForThisFile(
  a: ExpectedItem,
  context: {
    bienLoue?: boolean;
    societe?: boolean;
    enCopropriete?: boolean;
    /**
     * ═════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE DWELLING'S TAX NUMBER, WHEN GP1 ALREADY HOLDS IT.
     * ═════════════════════════════════════════════════════════════════════
     *
     * ⚠⚠ THE AGENCY'S NEW BUSINESS RULE, 09/09/2026: "the tax number is filled in GP1,
     * so the tax notice is not needed. The notice is not mandatory, what matters
     * is the NUMBER. If GP1 has it, that is enough. So the item is green, with no
     * tax document but 'numéro renseigné dans GP1'."
     *
     * ⚠ WHAT WE REQUESTED FOR NOTHING: on 6718 GP1 holds
     * `app_folder.identifiant_fiscal` = 100200300400 while the item was RED and
     * the email asked the landlord to look up the number on impots.gouv.fr. We
     * made them do the work twice.
     *
     * ⚠ It is DATA, not a document: the item uses a GP1 value rather than a
     * document, and SAYS so (rule 16, every value carries its origin). When
     * empty, everything works as before and the notice is requested.
     */
    identifiantFiscalGp1?: string | null;
    /**
     * ⚠⚠ HOW MANY MONTHS THE LEASE HAS BEEN RUNNING. The agency's rule of 09/09/2026:
     * beyond six months the proof of rent payment is requested, below it the
     * tenant's complete file. Null while unknown, and then neither is requested.
     */
    bailDepuisMois?: number | null;
    natureBien?: PropertyKind | null;
  }
) {
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE TAX ID IS DUE FOR EVERY PROPERTY, PARKING INCLUDED.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * ⚠⚠ I HAD SET THIS DOCUMENT ASIDE FOR A PARKING SPACE, AND IT WAS WRONG.
   * The agency's correction, 08/09/2026: "every property needs the tax id, here you
   * do not request it."
   *
   * ⚠ MY REASONING MISTAKE, AND IT IS INSTRUCTIVE: I saw the sheet is called
   * "information about a property" and carries a living area and a room count,
   * and concluded it only targeted dwellings. No: EVERY registered premises has
   * a tax id, a garage as well as a flat, and MyNotary expects it. The GP1
   * sheet even shows "Identifiant fiscal : Non défini" on this parking - so GP1
   * expects it too.
   *
   * ⚠⚠ EXACTLY THE RISK I HAD WRITTEN TWO HOURS EARLIER: "lightening is easy;
   * lightening too much sends out an incomplete mandate, and nobody sees it
   * before signing". I wrote it, then did it. Setting a document aside is a
   * DECISION, and a decision is asked for.
   *
   * ⚠ WHAT STAYS LIGHTENED FOR A PARKING SPACE, and nothing more: the DPE, the
   * living area, the construction year and the dwelling equipment - all handled
   * with the diagnostics, all specific to housing.
   */

  // ⚠ The two company documents go together: the Kbis names the manager, the
  // articles say what they may do. Requiring one without the other would let
  // out a mandate signed by someone the articles do not allow.
  if (a.cle === "kbis" || a.cle === "statuts") return context.societe === true;
  if (a.cle === "bail" || a.cle === "etatDesLieux") return context.bienLoue === true;
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE TWO CASES OF A LET PROPERTY, AND THEY EXCLUDE EACH OTHER.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * ⚠⚠ THE AGENCY'S BUSINESS RULE, 09/09/2026: "for more than 6 months, proof of rent
   * payment, to send to the insurer so they take the file over; for less than 6
   * months, the tenant's complete file". Then, on measuring the six months:
   * "lease age".
   *
   * ⚠ WHILE THE LEASE DATE IS UNKNOWN, NEITHER IS REQUESTED. Picking a case at
   * random would ask the landlord for six months of bank statements for a
   * tenant who moved in last month, or the reverse. Measured on 6718: the
   * effective date is written nowhere on the contract, and we had to fall back
   * on the signing date.
   */
  if (a.cle === "preuvePaiementLoyers") {
    return context.bienLoue === true && sittingTenantCase(context.bailDepuisMois ?? null) === "preuve_de_paiement";
  }
  if (a.cle === "dossierLocataire") {
    return context.bienLoue === true && sittingTenantCase(context.bailDepuisMois ?? null) === "dossier_du_locataire";
  }
  // ⚠ The charges statement only makes sense in co-ownership: a detached house
  // has none (rule set on 31/08/2026).
  if (a.cle === "decompteCharges") return context.enCopropriete === true;
  return a.toujoursExige === true;
}

/**
 * THE AGE OF THE LEASE READ IN THE FILE, when there is one.
 *
 * ⚠ EFFECTIVE DATE FIRST, SIGNATURE NEXT. A stock form often leaves the
 * "effective date" blank empty: on 6718 the only date of the contract is the
 * signature line "Fait à …, le …". Falling back on the signature beats
 * knowing nothing, and the screen says so.
 */
function leaseAgeFromRegistry(registry: DocumentReadingRegistry) {
  for (const doc of Object.values(registry)) {
    const lease = doc.champs.bail as { dateEffet?: string | null; dateSignature?: string | null } | undefined;
    if (!lease) continue;
    const months = leaseAgeInMonths(lease.dateEffet ?? lease.dateSignature ?? null);
    if (months !== null) return months;
  }
  return null;
}

/**
 * THE COMPLETE LIST, DERIVED FROM THE DEED: this is the entry point to use.
 *
 * ⚠⚠ The agency's order, 01/09/2026: "the deed gives you most of the list of
 * documents to have". This function therefore reads the deed BEFORE drawing
 * up the list, instead of receiving a ready-made context.
 *
 * ⚠ WHAT GP1 ADDS, AND ONLY ADDS: whether the property is currently let, and
 * WHO SIGNS when the deed did not return the names. The deed does not say
 * today's occupancy: it describes a sale.
 */
export function computeOwnerFileCompletenessFromDeed(
  registry: DocumentReadingRegistry,
  readDone: boolean,
  fromGp1: {
    bienLoue?: boolean;
    /**
     * ⚠⚠ WHAT THE PROPERTY IS, ACCORDING TO GP1 (`location_type`), and GP1 says it
     * FIRST: the type is known before any paid reading.
     *
     * The agency's order of 08/09/2026: "also lighten the file documents, measurement
     * and property sheet."
     */
    natureBien?: PropertyKind | null;
    /**
     * ⚠⚠ THE DWELLING'S TAX NUMBER, HELD BY GP1 (`app_folder.identifiant_fiscal`).
     * The agency's rule of 09/09/2026: when present, the item is green and the tax
     * notice is not requested. See the completeness computation.
     */
    identifiantFiscalGp1?: string | null;
    /**
     * ⚠⚠ HOW MANY MONTHS THE LEASE HAS BEEN RUNNING. The agency's rule of 09/09/2026:
     * beyond six months the proof of rent payment is requested, below it the
     * tenant's complete file. Null while unknown, and then neither is requested.
     */
    bailDepuisMois?: number | null;
    mandantsConnus?: string[];
    /**
     * ═════════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE PRINCIPALS ALREADY ESTABLISHED BY THE SCREEN, when it computed them.
     * ═════════════════════════════════════════════════════════════════════════
     *
     * The GP screen calls `mandantsDuDossier`, which cross-checks the deed, GP1,
     * the spouse and the ID documents, then shows ONE BLOCK PER PRINCIPAL. The
     * identity items were built here from the deed names alone: two lists, two
     * possible lengths, and block 2 could end up facing item 1.
     *
     * ⚠ Passing the list already computed leaves only ONE (rule 13 bis). And it
     * carries what a name alone cannot say: that the principal is a COMPANY, and
     * under which name - the manager's - its ID document is searched.
     */
    mandants?: ExpectedPrincipal[];
    /**
     * ═════════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE DOCUMENTS THE FILE HOLDS THAT THE READING DID NOT RETURN.
     * ═════════════════════════════════════════════════════════════════════════
     *
     * The agency's question, 04/09/2026, in front of a red item "Titre de propriété -
     * ABSENT - aucune pièce du dossier ne porte ce document", on a screen showing
     * just below two other documents read without trouble: "why??"
     *
     * ⚠ BECAUSE THE REGISTRY ONLY RECEIVES SUCCESSFUL READINGS. A document whose
     * reading FAILS, or that GP1 announces without delivering, never enters it:
     * the computation then sees no document of that type and concludes "absent",
     * which is WRONG. The landlord is asked for a document already sent, the worst
     * outcome: it discredits every other request on the list.
     *
     * ⚠ WHAT WE DO WITH THEM: ORANGE, never red. "We have the document, we could
     * not read it" and "send us this document" are two different sentences, and
     * only one is true here.
     */
    piecesNonLues?: Array<{
      documentId: string;
      nomFichier: string;
      libelleGed: string;
      raison?: string | null;
    }>;
  } = {}
) {
  const context = ownerFileContextFromDeed(registry);

  /**
   * ⚠⚠ WHO SIGNS: THE DEED FIRST, GP1 ONLY AS A FALLBACK.
   *
   * The deed is authoritative, and when it names the owners they are the ones
   * who count. But when it does not return them, stopping there opens ONE
   * generic identity item - which turns GREEN with the first card found.
   *
   * ⚠ MEASURED ON 6312 ON 01/09/2026: two principals in the file, a single item,
   * shown "complet", while the screen said two blocks below "no ID document
   * attached to this person". The mandate would have gone out without one
   * signatory's card, and NOTHING in the table would have flagged it.
   *
   * Names from GP1 are not worth the deed's, but are infinitely better than
   * nothing: they say HOW MANY cards are expected.
   */
  /**
   * ⚠ THE LIST ALREADY ESTABLISHED COMES FIRST: it is the one the screen shows,
   * and two lists would end up no longer matching item to block.
   */
  /**
   * ⚠⚠ AND WHEN THE SCREEN PASSED NOTHING, THE DEED'S DETAILED LIST IS USED,
   * never the list of names.
   *
   * ⚠ MY 6094 BENCH CAUGHT IT: the birth name rule was written, tested and
   * green in its own bench, YET it did not run here - this path only passed
   * strings ("Xavier FERRAGUT-CARBONELL"), where the first name is glued to the
   * surname. Matching fell back on the old one, and the card stayed orphaned. A
   * correct rule wired to impoverished data does nothing at all.
   */
  const principals: Array<string | ExpectedPrincipal> = fromGp1.mandants?.length
    ? fromGp1.mandants
    : context.mandantsDetailles.length
      ? context.mandantsDetailles
      : context.mandants.length
        ? context.mandants
        : (fromGp1.mandantsConnus ?? []);

  /**
   * ⚠⚠ A KBIS OR ARTICLES IN THE FILE ESTABLISH THE COMPANY, EVEN WITHOUT A
   * READ DEED.
   *
   * The context only looked at the deed: until it was read, the landlord passed
   * for an individual, and both company items were declared "not required
   * here" - while the documents filling them were already there, read and paid
   * for. Nobody uploads a Kbis extract for an individual.
   */
  const isCompany =
    context.societe || readingsOfKind(registry, "kbis").length > 0 || readingsOfKind(registry, "statuts").length > 0;

  const base = computeOwnerFileCompleteness(registry, readDone, {
    bienLoue: fromGp1.bienLoue,
    societe: isCompany,
    enCopropriete: context.enCopropriete,
    // ⚠⚠ WITHOUT THIS LINE, THE TYPE WOULD BE READ THEN DROPPED HERE: the
    // parameter would exist, the rule would be written, and nothing would change
    // on screen. The "computed, never stored" defect, which compiles silently.
    natureBien: fromGp1.natureBien,
    // ⚠ SAME TRAP, SAME LINE NOT TO FORGET: without it, the GP1 tax number would
    // be received here then dropped, and the item would stay red.
    identifiantFiscalGp1: fromGp1.identifiantFiscalGp1,
    /**
     * ⚠⚠ THE LEASE AGE, DERIVED FROM THE DOCUMENT WHEN WE HAVE IT.
     *
     * It comes first from what the screen computed; otherwise from the read
     * lease. The lease carries its effective date when written, and its signing
     * date otherwise - on 6718 the effective date is nowhere.
     */
    bailDepuisMois: fromGp1.bailDepuisMois ?? leaseAgeFromRegistry(registry),
    mandants: principals,
    piecesNonLues: fromGp1.piecesNonLues,
  });

  /**
   * ⚠⚠ WITHOUT A READ DEED, THE FILE IS NEVER "COMPLET".
   *
   * Even if every known item is green: we do not yet know how many owners sign
   * nor what the property requires. Announcing "all complete" to a landlord on
   * that basis would be the worst message - we would have to call back to
   * request what we said we did not expect.
   */
  /**
   * ⚠⚠ THE CONSTRUCTION YEAR CAVEAT IS MOOT OUTSIDE HOUSING.
   *
   * The agency's finding of 08/09/2026: the 6094 screen showed, at the very top,
   * "L'acte ne donne pas l'année de construction : le constat plomb (avant
   * 1949) et le repérage amiante (avant 1997) ne peuvent pas être tranchés, ils
   * sont donc réclamés par prudence." For a parking space, where neither is
   * due: the alert alarmed for no reason, and blocked the file since a caveat
   * prevents declaring it complete.
   *
   * ⚠ ONLY THAT ONE IS REMOVED. The other caveat - "no owner kept from the
   * deed" - stays due whatever the property: it says we do not know how many
   * people sign, which holds for a parking space as for a house.
   */
  const nonResidential = !!fromGp1.natureBien && fromGp1.natureBien !== "logement" && fromGp1.natureBien !== "inconnue";
  const caveat = nonResidential && context.reserve?.includes("année de construction") ? null : context.reserve;

  return {
    ...base,
    complet: base.complet && context.acteLu && caveat === null,
    // ⚠ The returned context carries the SAME answer as the one used for the
    // computation: two values for "is it a company" would end up contradicting
    // each other on screen.
    contexte: { ...context, societe: isCompany, reserve: caveat },
  };
}
