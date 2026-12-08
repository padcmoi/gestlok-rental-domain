import { EQUIPMENT_META } from "../owner-file/owner-file-metadata";
import type { EquipmentKey } from "../owner-file/owner-file-types";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE CERTIFICATES A PIECE OF EQUIPMENT CALLS FOR, SENT TO THE LANDLORD.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S REQUEST, 09/09/2026, on the 6th box of block 02: put back here
 * the table of possible equipment that had disappeared, ticked with what was
 * found in GP1, the DPE or the deed, together with the requested
 * certificates. THESE CERTIFICATES MAY BE PART OF THE REQUESTS LISTED IN THE
 * FINAL EMAIL.
 *
 * ⚠ WHAT THEY ARE: each piece of equipment in the dwelling carries a
 * maintenance obligation the landlord must be able to prove. A gas boiler
 * calls for a maintenance contract, a fireplace for chimney sweeping, a
 * septic tank for an emptying invoice. The text of each is already written
 * in `EQUIPMENT_META.hint`: we reference it, we do not copy it.
 *
 * ⚠⚠ A SINGLE LINE FOR ALL OF THEM, ON PURPOSE. Ten certificate lines in an
 * email that already has four would make the rest look like detail, and a
 * landlord who sees fourteen requests handles none. We group them, name each
 * piece of equipment, and the request stays readable.
 */

/** A request ready for the landlord's email. */
export type MaintenanceCertificateRequest = {
  libelle: string;
  motif: string;
};

/**
 * THE GROUPED REQUEST FOR MAINTENANCE CERTIFICATES.
 *
 * @param checked the equipment kept for this dwelling, ticked on screen
 * @returns one line for the email, or nothing when there is no equipment
 */
export function buildMaintenanceCertificatesRequest(checked: EquipmentKey[] | null | undefined) {
  const kept = (checked ?? []).filter((key) => EQUIPMENT_META[key]);
  if (kept.length === 0) return [];

  /**
   * ⚠ EACH PIECE OF EQUIPMENT CARRIES ITS OWN CERTIFICATE, and they differ:
   * chimney sweeping is not tank emptying. Naming them one by one spares the
   * landlord from guessing what is expected, and that is precisely what makes
   * him send the right document the first time.
   */
  const details = kept.map((key) => `${EQUIPMENT_META[key].label} : ${EQUIPMENT_META[key].hint.toLowerCase()}`).join(" ; ");

  return [
    {
      libelle:
        kept.length === 1 ? "L'attestation d'entretien de votre équipement" : "Les attestations d'entretien de vos équipements",
      motif:
        `Votre logement comporte ${kept.length === 1 ? "un équipement" : `${kept.length} équipements`} ` +
        `dont l'entretien doit pouvoir être justifié pendant la location. ${details}. ` +
        `Si l'un d'eux n'est plus en service, dites-le nous simplement : nous le retirerons ` +
        `de la description du bien.`,
    } satisfies MaintenanceCertificateRequest,
  ];
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE EQUIPMENT CONFIRMATION, ASKED OF THE LANDLORD IN THE FINAL MESSAGE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S REQUEST, 11/09/2026, with the empty grid of 6587 in front of
 * it: the final request should also ask for confirmation of the dwelling's
 * private equipment; the manager will decide on the final message.
 *
 * ⚠ IT IS NOT A DOCUMENT TO UPLOAD, it is an answer to give: so it does not
 * count among the "missing documents" of the email, which must stay exact to
 * the unit. It comes after them, on its own.
 *
 * ⚠ WE SAY WHAT WE FOUND AND WHERE, then ask for the rest: a landlord told
 * "your DPE names a gas boiler" confirms in one word; one asked "what is your
 * equipment?" answers beside the point, or not at all.
 *
 * ⚠ THE MANAGER KEEPS CONTROL: the message is reread and corrected before it
 * leaves. The request is written to be kept as is, or removed in one move.
 */

/** The origin of a piece of equipment, as written to the landlord: « le DPE », without the file name. */
function readableOrigin(origin: string | null | undefined) {
  const raw = (origin ?? "").split(" · ")[0]?.trim() ?? "";
  return raw ? raw : null;
}

/**
 * ⚠⚠ THE EMAIL CHECKBOXES. An email carries no real checkbox (an `<input>`
 * is ignored by most mail clients, and the landlord could not tick anything
 * in it): the box is written out, with the character that draws it
 * everywhere. Ticked when a document or the manager asserts it, empty
 * otherwise. The landlord answers by copying or naming.
 */
export const EMAIL_EMPTY_CHECKBOX = "☐";
export const EMAIL_CHECKED_CHECKBOX = "☑";

/** A request whose body is a LIST, one line per piece of equipment. */
export type EquipmentConfirmationRequest = MaintenanceCertificateRequest & {
  /** The lines of the list, one per piece of equipment, box drawn first. */
  lignes: string[];
  /** The sentence that follows the list. */
  apres: string;
};

/**
 * THE CONFIRMATION REQUEST FOR PRIVATE EQUIPMENT.
 *
 * ⚠ The agency, 11/09/2026, looking at the first version (ten pieces of
 * equipment in a row in one sentence): hard to read, put the equipment one
 * under the other as a list, as checkboxes. Hence the list, one line per
 * piece of equipment, with its box.
 *
 * @param checked the equipment kept for this dwelling (documents or manager)
 * @param origins for each one, the document asserting it, when a document says so
 */
export function buildEquipmentConfirmationRequest(
  checked: EquipmentKey[] | null | undefined,
  origins: Partial<Record<EquipmentKey, string | null>> = {}
) {
  const keys = Object.keys(EQUIPMENT_META) as EquipmentKey[];
  const kept = new Set(keys.filter((key) => (checked ?? []).includes(key)));

  const lines = keys.map((key) => {
    const origin = kept.has(key) ? readableOrigin(origins[key]) : null;
    const name = origin ? `${EQUIPMENT_META[key].label} (d'après ${origin})` : EQUIPMENT_META[key].label;
    return `${kept.has(key) ? EMAIL_CHECKED_CHECKBOX : EMAIL_EMPTY_CHECKBOX} ${name}`;
  });

  const reason =
    kept.size > 0
      ? `Les pièces de votre dossier nomment ${kept.size === 1 ? "un équipement" : `${kept.size} équipements`}, ` +
        `${kept.size === 1 ? "il est coché" : "ils sont cochés"} ci-dessous. ` +
        `Merci de confirmer cette liste et de cocher ce qui manque :`
      : `Aucune pièce de votre dossier ne décrit les équipements du logement. ` + `Merci de cocher ceux qu'il comporte :`;

  const closing =
    `Si votre logement n'en comporte aucun, dites-le nous simplement. ` +
    `Le mandat décrit le bien tel que vous nous le confirmez.`;

  return {
    libelle: "La confirmation des équipements de votre logement",
    motif: reason,
    lignes: lines,
    apres: closing,
  } satisfies EquipmentConfirmationRequest;
}
