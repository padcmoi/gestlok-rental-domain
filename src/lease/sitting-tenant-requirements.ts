import {
  EMPLOYMENT_SITUATIONS,
  tenantDocumentBlocksForSituations,
  type EmploymentSituationKey,
} from "./sitting-tenant-documents-by-employment-status";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * WHEN THE PROPERTY COMES ALREADY LET: WHAT WE ASK FOR, AND WHY.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S BUSINESS RULE, 09/09/2026:
 *
 *   « À rajouter aussi comme règle métier quand le bien est loué :
 *     - depuis PLUS DE 6 MOIS, la preuve du paiement des loyers, pour envoyer à
 *       l'assurance afin qu'ils prennent le dossier en reprise ;
 *     - depuis MOINS DE 6 MOIS, le dossier complet du locataire, et tu vas
 *       lister les pièces nécessaires en fonction du statut du locataire. »
 *
 * Clarified the same day:
 *   « les 6 derniers, et c'est la PREUVE DE PAIEMENT qui est demandée » ;
 *   « ça c'est au cas où il était dans une agence, si il était géré en direct
 *     par le propriétaire, c'est les RELEVÉS BANCAIRES qui attesteront des
 *     encaissements » ;
 *   « pour l'instant tu ne fais que DEMANDER les justificatifs, tu ne les
 *     ANALYSES pas » ;
 *   « ancienneté DU BAIL » (not of the lack of insurance).
 *
 * ⚠ "FOR NOW": the rule is written so that it can later be refined towards the
 * insurer's three takeover cases (previously insured, uninsured for more or less
 * than six months) without being rewritten.
 *
 * ⚠⚠ WE ANALYSE NOTHING. No balance check, no tolerance threshold, no verdict
 * on unpaid rent: we ask for the documents, the manager and the insurer
 * decide.
 *
 * ⚠⚠ AND THE LIST OF DOCUMENTS PER STATUS IS NOT REWRITTEN: it lives in
 * `sitting-tenant-documents-by-employment-status.ts`
 * (`tenantDocumentBlocksForSituations`), and two copies would diverge without
 * anyone noticing (rule 13 bis). We CALL it.
 */

/** The threshold, in months, that separates the two cases. */
export const RECENT_LEASE_THRESHOLD_MONTHS = 6;

/** How many months of payment the insurer asks for to take over the file. */
export const PAYMENT_PROOF_MONTHS = 6;

/**
 * THE AGE OF THE LEASE, IN MONTHS.
 *
 * ⚠ THE REFERENCE DATE IS THE LEASE'S, never the file's. It comes from
 * `bail.dateEffet` when the contract bears it, and from `bail.dateSignature`
 * otherwise: measured on 6718, the start date is written NOWHERE in the
 * contract, and the only date in the document is the one of the signature
 * formula (« Fait à ... le ... »).
 *
 * ⚠ Returns `null` when no date is known: we do not guess, and the screen must
 * then ask the question rather than pick a case at random.
 */
export function leaseAgeInMonths(leaseDate: string | null | undefined, today: Date = new Date()) {
  const raw = (leaseDate ?? "").trim();
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  const months =
    (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth()) - (today.getDate() < d.getDate() ? 1 : 0);
  return months;
}

export type SittingTenantCase =
  /** The lease is old: we prove the rent comes in. */
  | "preuve_de_paiement"
  /** The lease is recent: we want the tenant's file. */
  | "dossier_du_locataire"
  /** Not known yet: neither one is requested. */
  | "inconnu";

/**
 * WHICH OF THE TWO CASES APPLIES.
 *
 * ⚠ BEYOND SIX MONTHS, the tenant's original file can no longer be obtained:
 * it was put together by someone else, often before us. What matters to the
 * insurer then is that the rent comes in.
 *
 * ⚠ EXACTLY SIX MONTHS stays on the full file side: the lease is still recent,
 * the documents exist, and it is better to ask for them while they are within
 * reach.
 */
export function sittingTenantCase(leaseAgeMonths: number | null) {
  if (leaseAgeMonths === null) return "inconnu";
  return leaseAgeMonths > RECENT_LEASE_THRESHOLD_MONTHS ? "preuve_de_paiement" : "dossier_du_locataire";
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE TENANT FILE DOCUMENTS, STATUS BY STATUS.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ TAKEN FROM `sitting-tenant-documents-by-employment-status.ts`, never
 * copied. The day a document is added for a status, it shows up here on its
 * own.
 *
 * ⚠ THE BASE IS SEPARATE: the identity document and the tax notice are
 * requested whatever the status. They are in no block, so an enumeration that
 * read only the blocks would miss them.
 */
export const TENANT_BASE_DOCUMENTS: string[] = [
  "sa pièce d'identité en cours de validité",
  "son dernier avis d'imposition",
  "un justificatif de domicile",
];

export function tenantDocumentsByEmploymentStatus() {
  return EMPLOYMENT_SITUATIONS.map((s) => {
    const blocks = tenantDocumentBlocksForSituations([s.v], 0);
    const documents = blocks.flatMap((b) => b.slots.map((slot) => slot.label));
    return { cle: s.v, libelle: s.l, pieces: documents };
  }).filter((x) => x.pieces.length > 0);
}

/**
 * THE TEXT WRITTEN FOR THE LANDLORD, when the lease is less than six months old.
 *
 * ⚠ IT LISTS BY STATUS because the landlord does not know what is expected:
 * "the tenant's file" means nothing to them, and they would send a random
 * document. The list is long, but it is the request.
 */
/**
 * ⚠⚠ THE STATUS AS GP1 WRITES IT, MAPPED TO ITS KEY (`EmploymentSituationKey`).
 *
 * GP1 stores `status_pro` in plain text (« Salarié », « Retraité »…) in its
 * tenants table: checked on 11/09/2026 on 6718, where Céline VERNET is
 * « Salarié ». We do not guess: an unknown label returns `null`, and the text
 * then lists every status.
 */
export function employmentStatusFromGp1(label: string | null | undefined) {
  const normalized = (label ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  if (!normalized) return null;
  if (/etudiant|apprenti|alternan/.test(normalized)) return "etudiant";
  if (/retrait/.test(normalized)) return "retraite";
  if (/fonctionnaire|titulaire|contractuel/.test(normalized)) return "fonctionnaire";
  if (/dirigeant|gerant|president/.test(normalized)) return "dirigeant";
  if (/independant|liberal|artisan|auto-?entrepreneur|commercant/.test(normalized)) return "independant";
  if (/intermittent/.test(normalized)) return "intermittent";
  if (/demandeur|chomage|sans emploi/.test(normalized)) return "demandeur";
  if (/salari|cdi|cdd|interim/.test(normalized)) return "salarie";
  return null;
}

/**
 * @param knownStatus the tenant's status when GP1 provides it: the list then
 *                    holds only THEIR documents. Unknown, we list everything.
 */
export function tenantFileRequestText(knownStatus: EmploymentSituationKey | null = null) {
  const allStatuses = tenantDocumentsByEmploymentStatus();
  const selected = knownStatus ? allStatuses.filter((s) => s.cle === knownStatus) : allStatuses;
  const byStatus = (selected.length ? selected : allStatuses)
    .map((s) => `${s.libelle} : ${s.pieces.join(", ").toLowerCase()}`)
    .join(" ; ");
  const statusSentence =
    knownStatus && selected.length
      ? `Votre locataire est ${selected[0].libelle.toLowerCase()} : il nous faut donc, en plus, ${byStatus.replace(/^[^:]+:\s*/, "")}.`
      : `S'y ajoutent les justificatifs de ses revenus, selon sa situation. ${byStatus}.`;
  return (
    `Votre locataire est entré dans les lieux il y a moins de six mois : nous devons ` +
    `constituer son dossier pour que l'assurance loyers impayés puisse le prendre en ` +
    `charge. Il nous faut, dans tous les cas, ${TENANT_BASE_DOCUMENTS.join(", ")}. ${statusSentence}`
  );
}

/**
 * THE TEXT WRITTEN FOR THE LANDLORD, when the lease is more than six months old.
 *
 * ⚠⚠ TWO FORMS DEPENDING ON WHO MANAGED BEFORE, and both must be named: « ça
 * c'est au cas où il était dans une agence, si il était géré en direct par le
 * propriétaire, c'est les relevés bancaires qui attesteront des encaissements »
 * (the agency, 09/09/2026). A landlord who managed alone has no tenant statement,
 * and would be asked for a document that does not exist.
 */
export function paymentProofRequestText() {
  return (
    `Votre locataire est en place depuis plus de six mois : pour que l'assurance loyers ` +
    `impayés reprenne le dossier, elle demande la PREUVE DU PAIEMENT des ` +
    `${PAYMENT_PROOF_MONTHS} derniers loyers. Si votre bien était géré par une ` +
    `agence, c'est le décompte du locataire qu'elle vous remettra ; si vous le gériez ` +
    `vous-même, ce sont vos relevés bancaires faisant apparaître les encaissements. ` +
    `Une attestation de votre part ne suffit pas : c'est le paiement effectif qui doit ` +
    `se voir.`
  );
}
