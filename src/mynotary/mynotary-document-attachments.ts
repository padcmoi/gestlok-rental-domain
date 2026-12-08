/**
 * WHICH FILE DOCUMENTS TO ATTACH TO THE MANDATE, AND UNDER WHICH SLOT.
 *
 * The agency's finding of 26/08/2026: the MyNotary drafting screen asks for
 * « Bailleur > Carte d'identité : Non-annexé, 0 fichier », and the contract
 * completeness caps at 95 % as long as nothing is uploaded. Instruction: « pousse tout
 * ce que tu peux pousser et qui a un champ ».
 *
 * ⚠⚠ THE NATURE READ DECIDES, NOT THE LABEL NOR THE FILE NAME.
 * Every slot below was taken from the descriptions MyNotary
 * publishes (70 slots on the person record, 123 on the property, 103 on
 * the operation), never guessed.
 *
 * ⚠⚠ AND WE ONLY FILE WHAT HAS A CERTAIN SLOT. A document filed
 * at random is worth less than an unfiled one: it would be signed as an annex
 * of a mandate under a nature that is not its own.
 */
import type { DocumentReadingRegistry, RegisteredDocumentReading } from "../documents/document-reading-registry";
import { splitCommaSeparatedName } from "../identity/person-name-matching";
import { isSamePerson } from "../owner-file/owner-identity-cross-check";

/**
 * Which MyNotary object the slot sits on.
 *
 * `societe` = the legal-entity record of the principal company (since
 * 15/09/2026): the Kbis, the articles, the representative's ID card and the RIB have
 * their slots there (`personne_morale_KBIS`, `personne_morale_statuts`,
 * `cni_representant`, `rib_client`, taken from its description).
 */
export type MynotaryAttachmentTarget = "personne" | "bien" | "operation" | "societe";

export type MynotaryAttachment = {
  /** The GED identifier, the only key that does not lie. */
  documentId: string;
  /** The MyNotary object that will carry the document. */
  objet: MynotaryAttachmentTarget;
  /** The identifier of the slot on their side. */
  emplacement: string;
  /** What the document IS, in plain words, for the on-screen report. */
  quoi: string;
  nomFichier: string;
  libelleGed: string;
  /**
   * ⚠⚠ THE NAME READ ON THE DOCUMENT, when it carries one.
   *
   * The agency's finding of 28/08/2026: at MyNotary, « Hao CHEN · Carte d'identité
   * · 0 fichier » although his passport is read and kept. Annexes of type
   * « personne » knew only ONE target record: all of them landed
   * on the same principal, and the second one was left empty-handed.
   *
   * An identity document belongs to the person it NAMES. It is the same rule
   * as for civil status and bank account, fixed the same day.
   */
  pourQui?: string | null;
};

/**
 * The identity document: three natures, three distinct slots.
 *
 * ⚠ The agency's rule of 26/08: « c'est un passeport, je dirai sous passeport...
 * et si c'était une CNI sous carte d'identité ». Their screen only names
 * « Carte d'identité » because it is the common case; uploading a passport there
 * would file the document under a nature it does not have.
 */
export const IDENTITY_DOCUMENT_SLOTS: Record<string, { emplacement: string; quoi: string }> = {
  cni: { emplacement: "carte_identite", quoi: "Carte nationale d'identité" },
  passeport: { emplacement: "passport", quoi: "Passeport" },
  titre_sejour: { emplacement: "titre_sejour", quoi: "Titre de séjour" },
};

/** One diagnostic per slot: their property record keeps them all apart. */
export const DIAGNOSTIC_DOCUMENT_SLOTS: Record<string, { emplacement: string; quoi: string }> = {
  dpe: { emplacement: "dpe", quoi: "Diagnostic de performance énergétique" },
  erp: { emplacement: "erp", quoi: "État des risques" },
  amiante: { emplacement: "diagnostic_amiante", quoi: "Diagnostic amiante" },
  plomb: { emplacement: "diagnostic_plomb", quoi: "Diagnostic plomb" },
  elec: { emplacement: "diagnostic_electrique", quoi: "Diagnostic électricité" },
  gaz: { emplacement: "diagnostic_gaz", quoi: "Diagnostic gaz" },
  termites: { emplacement: "diagnostic_termites", quoi: "Diagnostic termites" },
  merule: { emplacement: "diagnostic_merule", quoi: "Diagnostic mérule" },
  surface: { emplacement: "attestation_surface", quoi: "Attestation de mesurage" },
};

/**
 * A file carrying SEVERAL diagnostics is a technical diagnostics file:
 * it has its own slot, and splitting it would be wrong.
 */
const TECHNICAL_DIAGNOSTICS_FILE_SLOT = { emplacement: "ddt_libre_doc", quoi: "Dossier de diagnostics techniques" };

/**
 * The natures whose slot is beyond doubt.
 *
 * ⚠ `taxe` exists TWICE on their side: on the person (« Dernier avis de taxe
 * foncière ») and on the property (« Dernière taxe foncière »). Deliberate choice: the
 * PROPERTY, because the property tax is about the premises, not the person.
 * Uploading to both places would create a duplicate in the signed mandate.
 */
const SIMPLE_SLOTS: Record<string, { objet: MynotaryAttachmentTarget; emplacement: string; quoi: string }> = {
  rib: { objet: "personne", emplacement: "rib_bailleur", quoi: "RIB du bailleur" },
  acte: { objet: "bien", emplacement: "titre_propriete_libre", quoi: "Titre de propriété" },
  taxe: { objet: "bien", emplacement: "taxe_fonciere", quoi: "Dernier avis de taxe foncière" },
  charges: {
    objet: "bien",
    emplacement: "dernier_decompte_charges",
    quoi: "Dernier décompte de charges",
  },
  pno: {
    objet: "bien",
    emplacement: "assurance_pno",
    quoi: "Assurance propriétaire non occupant",
  },
  bail: { objet: "operation", emplacement: "contrat_bail_document", quoi: "Contrat de bail" },
  edl: { objet: "operation", emplacement: "etat_lieux_document", quoi: "État des lieux" },
  /**
   * Documents of the principal COMPANY go on its legal-entity record
   * (created since 15/09/2026). Without a company in the file, they have nothing
   * to attach to, and the upload report says so document by document.
   */
  kbis: { objet: "societe", emplacement: "personne_morale_KBIS", quoi: "Extrait Kbis" },
  statuts: { objet: "societe", emplacement: "personne_morale_statuts", quoi: "Statuts" },
};

/**
 * ALL THE SLOTS THIS MODULE CAN FILL, object by object, so that
 * the test bench checks them against the frozen schemas (`schemas-mynotary/*.json`,
 * `documents` section). Their API accepts an unknown slot without refusing it
 * (pitfalls no. 1 to 5): a rename at MyNotary would only show up here.
 *
 * It also lists the slots set outside the table: the passport
 * duplicated under `carte_identite`, the manager's ID card under `cni_representant` and
 * the RIB under `rib_client` (company record, `companyRecordAttachments`).
 */
export const DECLARED_ATTACHMENT_SLOTS: Array<{ objet: MynotaryAttachmentTarget; emplacement: string }> = [
  ...Object.values(IDENTITY_DOCUMENT_SLOTS).map((e) => ({ objet: "personne" as const, emplacement: e.emplacement })),
  { objet: "personne", emplacement: "carte_identite" },
  ...Object.values(DIAGNOSTIC_DOCUMENT_SLOTS).map((e) => ({ objet: "bien" as const, emplacement: e.emplacement })),
  { objet: "bien", emplacement: TECHNICAL_DIAGNOSTICS_FILE_SLOT.emplacement },
  ...Object.values(SIMPLE_SLOTS).map((e) => ({ objet: e.objet, emplacement: e.emplacement })),
  { objet: "societe", emplacement: "cni_representant" },
  { objet: "societe", emplacement: "rib_client" },
];

/**
 * The natures our reading recognises but that we do NOT file, and
 * why. This list is displayed: silence would suggest an oversight.
 */
export const DOCUMENT_KINDS_WITHOUT_SLOT: Record<string, string> = {
  ficheBien:
    "la fiche descriptive du bien n’a pas d’emplacement dédié : ses valeurs " + "partent en champs, pas en pièce jointe.",
  autre: "nature non reconnue par la lecture : ranger au hasard serait pire que ne rien ranger.",
};

/**
 * The « diagnostics » boxes of a read document, as the engine returns them.
 *
 * The base forbids type assertions: the shape is therefore recognised here, and
 * anything that is not an object is worth nothing.
 */
type DiagnosticFlags = { diagnosticsPresents?: Array<{ type?: string }> };
const isDiagnosticFlags = (v: unknown) => typeof v === "object" && v !== null;

/** The « cni » boxes of a read document, as the engine returns them. */
const isIdentityFields = (v: unknown) => typeof v === "object" && v !== null;

/** The diagnostic type(s) this document carries. */
function diagnosticTypes(doc: RegisteredDocumentReading) {
  const raw = doc.champs.diagnostics;
  const d: DiagnosticFlags | undefined = isDiagnosticFlags(raw) ? raw : undefined;
  const list = Array.isArray(d?.diagnosticsPresents) ? d.diagnosticsPresents : [];
  const types = list.map((x) => (typeof x?.type === "string" ? x.type : null)).flatMap((t) => (t && t !== "autre" ? [t] : []));
  return Array.from(new Set(types));
}

/**
 * All documents to attach, in registry order.
 *
 * ⚠⚠ A DISCARDED DOCUMENT NEVER GOES OUT. In case 6273, the file
 * `piece_identite_SamiraHADDOUCHE_7f3a1.pdf` contains the passport of Agathe
 * LECLERC: attaching it would join a stranger's identity to a signed deed.
 * `documentsEcartes` carries what the screen has already refused.
 *
 * ⚠ A given slot is filled ONLY ONCE: two service charge statements
 * in the file must not produce two contradictory annexes. The first
 * document read wins, the next ones are returned in `ignorees` to be reported.
 */
export function attachmentsToSend(registry: DocumentReadingRegistry, excludedDocumentIds: string[] = []) {
  const excluded = new Set(excludedDocumentIds);
  const attachments: MynotaryAttachment[] = [];
  const skipped: Array<{ documentId: string; pourquoi: string }> = [];
  const taken = new Set<string>();

  const place = (doc: RegisteredDocumentReading, a: Omit<MynotaryAttachment, "documentId" | "nomFichier" | "libelleGed">) => {
    // ⚠⚠ ONE SLOT PER PERSON, NOT ONE SLOT FOR EVERYONE.
    //
    // The agency's finding of 28/08/2026: at MyNotary, « Hao CHEN · Carte
    // d'identité · 0 fichier », although his passport is read and kept. His
    // document was DISCARDED right here, with the reason « l'emplacement est déjà
    // rempli par une autre pièce du dossier » - the slot in question being
    // his wife's.
    //
    // Two principals each have an ID card, and that is not a
    // duplicate. The uniqueness rule therefore applies per PERSON; it stays whole
    // for everything else (two property tax notices remain a duplicate).
    const key = a.objet + "." + a.emplacement + "." + (a.pourQui ?? "");
    if (taken.has(key)) {
      skipped.push({
        documentId: doc.documentId,
        pourquoi: `l’emplacement « ${a.quoi} » est déjà rempli par une autre pièce du dossier.`,
      });
      return;
    }
    taken.add(key);
    attachments.push({
      ...a,
      documentId: doc.documentId,
      nomFichier: doc.nomFichier,
      libelleGed: doc.libelleGed,
    });
  };

  for (const doc of Object.values(registry)) {
    if (excluded.has(doc.documentId)) {
      skipped.push({
        documentId: doc.documentId,
        pourquoi: "pièce écartée à la lecture : elle ne part pas avec le mandat.",
      });
      continue;
    }

    if (doc.nature === "cni") {
      const raw = doc.champs.cni;
      const idCard: { typeDocument?: unknown } | undefined = isIdentityFields(raw) ? raw : undefined;
      const type = typeof idCard?.typeDocument === "string" ? idCard.typeDocument : null;
      const target = type ? IDENTITY_DOCUMENT_SLOTS[type] : undefined;
      if (!target) {
        skipped.push({
          documentId: doc.documentId,
          pourquoi: "pièce d’identité dont la nature n’a pas été reconnue : elle n’a pas d’emplacement sûr.",
        });
        continue;
      }
      // The name read ON the document: it tells which principal it belongs to.
      //
      // ⚠⚠ SPLIT FIRST. A Chinese passport writes « CHEN, HAO »: without the
      // comma being read, `pourQui` was « HAO CHEN, HAO » and matched
      // no principal - the co-owner's document in 6836 stayed orphaned,
      // « 0 fichier » under his name (the agency's finding of 28/08/2026).
      //
      // We work on a COPY: this function files documents, it has no
      // business rewriting the reading along the way.
      const identity: Record<string, unknown> = { ...(idCard ?? {}) };
      splitCommaSeparatedName(identity);
      const holderName =
        [identity.prenoms, identity.nomNaissance ?? identity.nom]
          .filter((x) => typeof x === "string" && x.trim())
          .join(" ")
          .trim() || null;
      place(doc, { objet: "personne", ...target, pourQui: holderName });
      // ⚠⚠ AND UNDER « CARTE D'IDENTITÉ », WHATEVER THE DOCUMENT TYPE.
      //
      // The agency's finding of 28/08/2026: « les passeports ne sont pas partis
      // non plus ? ». They had indeed gone out - under `passport`, the slot
      // matching their nature. But the CONTRACT annex screen only
      // asks for one thing under each landlord: « Carte d'identité ». Under
      // `passport`, the document is on the record and the contract still counts it
      // as missing - « Non-annexé, 0 fichier », and completeness
      // caps.
      //
      // The file is uploaded only ONCE: the same identifier is filed under
      // two slots, checked on their side on 28/08. No extra call,
      // no duplicate content - two ways of designating the same document.
      if (target.emplacement !== "carte_identite") {
        place(doc, {
          objet: "personne",
          emplacement: "carte_identite",
          quoi: `${target.quoi} (à l'emplacement « carte d'identité », que le contrat réclame)`,
          pourQui: holderName,
        });
      }
      continue;
    }

    if (doc.nature === "diagnostic") {
      const types = diagnosticTypes(doc);
      if (types.length === 0) {
        skipped.push({
          documentId: doc.documentId,
          pourquoi: "diagnostic dont le type n’a pas été reconnu : pas d’emplacement sûr.",
        });
        continue;
      }
      // Several diagnostics in one file: it is a DDT.
      if (types.length > 1) {
        place(doc, { objet: "bien", ...TECHNICAL_DIAGNOSTICS_FILE_SLOT });
        continue;
      }
      const target = DIAGNOSTIC_DOCUMENT_SLOTS[types[0]];
      if (!target) {
        skipped.push({
          documentId: doc.documentId,
          pourquoi: `aucun emplacement MyNotary relevé pour un diagnostic « ${types[0]} ».`,
        });
        continue;
      }
      place(doc, { objet: "bien", ...target });
      continue;
    }

    const simpleSlot = SIMPLE_SLOTS[doc.nature];
    if (simpleSlot) {
      place(doc, simpleSlot);
      continue;
    }

    const reason = DOCUMENT_KINDS_WITHOUT_SLOT[doc.nature];
    if (reason) skipped.push({ documentId: doc.documentId, pourquoi: reason });
  }

  return { annexes: attachments, ignorees: skipped };
}

/**
 * THE DOCUMENTS THAT ALSO GO ON THE COMPANY RECORD, when the principal is
 * a company (since 15/09/2026).
 *
 * Two documents already filed on a PERSON record are filed IN ADDITION on the
 * legal-entity record, under the slot it reserves for them:
 *  - the MANAGER's ID card (the one `pourQui` names as him): it
 *    stays on his natural-person record, like a principal's, AND goes under
 *    `cni_representant` ;
 *  - the RIB (`rib_bailleur`): it also goes under `rib_client`.
 *
 * ⚠ SAME FILE, TWO SLOTS: it is the `Annexe` that is duplicated, not
 * the upload. The sending uploads each `documentId` only once and sets the same
 * file identifier in both places (like the passport of 28/08/2026,
 * filed under `passport` and under `carte_identite`).
 *
 * The Kbis and the articles need no duplication: they go ONLY on the
 * company (`SIMPLE_SLOTS`).
 */
export function companyRecordAttachments(attachments: MynotaryAttachment[], manager: { nom: string } | null | undefined) {
  const copies: MynotaryAttachment[] = [];
  for (const a of attachments) {
    if (a.objet !== "personne") continue;
    if (a.emplacement === "rib_bailleur") {
      copies.push({ ...a, objet: "societe", emplacement: "rib_client", quoi: "RIB (sur la fiche de la société)" });
      continue;
    }
    // The identity document is always (also) filed under `carte_identite`:
    // that is the entry we duplicate, once per document.
    if (a.emplacement === "carte_identite" && a.pourQui && manager?.nom && isSamePerson(a.pourQui, manager.nom)) {
      copies.push({
        ...a,
        objet: "societe",
        emplacement: "cni_representant",
        quoi: "Pièce d'identité du représentant légal",
      });
    }
  }
  return copies;
}

/**
 * ⚠ NO FORMAT WARNING ON SCREEN, AND THAT IS A CHOICE.
 *
 * A « format incompatible » warning had been requested for screen 1, then
 * withdrawn the same day (the agency, 26/08/2026: « finalement non, si tu peux
 * convertir en PDF »). MyNotary only accepts PDFs, but the sending wraps
 * photos in a page of their exact size: the format no longer blocks
 * anything, and a permanent warning about a solved problem would send people looking where
 * there is nothing.
 *
 * What really cannot be converted (a TIFF, a Word file) is reported at
 * sending time, with its reason, in the step report. Nothing is lost
 * silently.
 */
