/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE GÉORISQUES REPORT IS NOT THE RISK STATEMENT.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S FINDING, 06/09/2026: "are you sure the Géorisques statement
 * matches what we expect? I don't think so."
 *
 * ⚠ THE DOCUMENT WAS OPENED (rule 0 ter), and it says so itself, on its first
 * page:
 *
 *     « Ce rapport de risques est délivré À TITRE INFORMATIF. Il a pour but de
 *      vous montrer une VISION SIMPLIFIÉE des risques naturels et
 *      technologiques situés près de chez vous. »
 *
 * Across all the pages of the 6312 document, there is no trace of the title
 * "État des risques et pollutions", of articles L.125-5 to L.125-7 of the
 * environment code, of a "seller / landlord" mention, of an issue date, or of
 * a signature. It is the lookup report you get by typing an address on
 * georisques.gouv.fr: it is not attached to the lease.
 *
 * The regulatory risk statement is produced on errial.georisques.gouv.fr.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS CHECK IS FREE
 *
 * ⚠⚠ THE READING HAD ALREADY SAID EVERYTHING, and that is the lesson of the
 * day. It classified the document as "other" and described it this way:
 *
 *     « Rapport Géorisques (georisques.gouv.fr) délivré à titre informatif,
 *      présentant une vision simplifiée des risques naturels et technologiques
 *      situés à l'adresse [adresse du logement]. »
 *
 * It is all there. Nothing is re-read, nothing is paid: we read what is written
 * in a reading already paid for. That is the rule "prefer display over
 * reading", and the whole fleet benefits immediately.
 *
 * ⚠ WE DECIDE ON THE CONTENT, NEVER ON THE UPLOAD BOX nor on the file name:
 * the description returned by the engine says what the document IS. A document
 * uploaded under "État des risques" that is the real form will not be flagged;
 * an informational report uploaded elsewhere will be.
 */

import { readingsOfKind, type DocumentReadingRegistry } from "../documents/document-reading-registry";

export type InformationalGeorisquesReport = {
  documentId: string;
  nomFichier: string;
  /** What the reading understood of the document, word for word. */
  description: string;
};

/** Does the document name Géorisques? */
const NAMES_GEORISQUES = /g[ée]orisques/i;

/**
 * ⚠ THE DOCUMENT'S TWO ADMISSIONS. It calls itself informational, and
 * announces a simplified view. Either one is enough: the lookup report always
 * carries at least one, the regulatory form never does.
 */
const CALLS_ITSELF_INFORMATIONAL = /[àa] titre informatif|vision simplifi|ne (constitue|remplace|vaut) pas/i;

/**
 * Does the file hold an informational Géorisques report where the risk
 * statement is expected?
 *
 * ⚠ Returns the document found, so it can be NAMED to the landlord, sparing
 * them a search for what they believe they already sent. Returns `null` when
 * nothing of the kind is in the file.
 */
export function findInformationalGeorisquesReport(registry: DocumentReadingRegistry) {
  for (const reading of Object.values(registry)) {
    const fields = reading.champs;
    // ⚠ The description the engine returned for the document when it could
    // not file it under a known type. That is where the admission lives.
    const description = fields.descriptionSiAutre;
    if (typeof description !== "string" || !description.trim()) continue;
    if (!NAMES_GEORISQUES.test(description)) continue;
    if (!CALLS_ITSELF_INFORMATIONAL.test(description)) continue;
    return {
      documentId: reading.documentId,
      nomFichier: reading.nomFichier,
      description: description.trim(),
    } satisfies InformationalGeorisquesReport;
  }
  return null;
}

/**
 * The sentence for the LANDLORD, written for them.
 *
 * ⚠⚠ WE NAME IT, AND THAT IS THE WHOLE POINT. Asking for "the risk statement"
 * from someone who just sent one makes them think we made a mistake: they will
 * send nothing, or the same document again. Telling them which one they sent
 * and why it does not fit is the only way to get the right one first time.
 * Wording approved by the agency on 06/09/2026.
 */
export const INFORMATIONAL_GEORISQUES_LANDLORD_NOTICE =
  "Le rapport Géorisques que vous nous avez adressé est un document " +
  "d’information : il ne remplace pas l’état des risques réglementaire, qui " +
  "seul s’annexe au bail. Celui-ci s’établit gratuitement sur " +
  "errial.georisques.gouv.fr, en quelques minutes, avec l’adresse du logement.";

/**
 * What we write to the MANAGER, under the box of the missing diagnostic.
 *
 * ⚠ "Missing from the file" is wrong when a document was uploaded: it is there,
 * it just does not fit. Saying otherwise casts doubt on the whole screen, which
 * is exactly the complaint of 01/09/2026 ("the risk statement is in the
 * documents, why do you show it in yellow?").
 */
export function informationalGeorisquesManagerNote(report: InformationalGeorisquesReport) {
  return (
    `Un document a bien été déposé (${report.nomFichier}), mais ce n’est pas l’état ` +
    `des risques : c’est le rapport de consultation de georisques.gouv.fr, qui se ` +
    `dit lui-même informatif. Le formulaire réglementaire s’établit sur ` +
    `errial.georisques.gouv.fr.`
  );
}
