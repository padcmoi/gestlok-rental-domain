import type { DocumentReadingRegistry } from "../documents/document-reading-registry";

/**
 * CORRECT AN IDENTITY READING, AND CLEAR AN ALERT THAT IS NOT ONE.
 *
 * Request of 31/08/2026: the manager can open and reread a flagged document but
 * cannot change the reading, and the end user will not have that interface. So
 * a screen (ideally a floating panel) shows the problems and lets the manager
 * fix them, with a "validate anyway" button for a misread MRZ (a missing "<")
 * or any other reading error the manager can re-enter.
 *
 * WHY THIS IS THE RIGHT ANSWER, AND NOT MORE TOLERANCE
 *
 * The alerts left on 31/08 on already read files all came from a single copy
 * error in the optical band:
 *
 *   PELLAN    birth date read "57091O": an O instead of a 0
 *   HADDOUCHE document number check digit read "<" instead of a digit
 *   XU        "XUU<LAN" instead of "XU<<LAN": one U too many
 *
 * These documents are all genuine. Being lenient on check digits was refused on
 * 27/08 ("I want reliable, not lenient"): an invented band would pass too. The
 * way out is not to relax the check but to hand control back to the manager,
 * document open: they see, they correct, they decide.
 *
 * THREE RULES THIS MODULE KEEPS
 *
 * 1. THE ORIGINAL READING IS NEVER LOST. It is kept next to the correction: the
 *    screen can show the difference, and the change can be undone.
 * 2. A CORRECTED VALUE CARRIES ITS ORIGIN, like every value of the module. The
 *    report must say "the manager stated", never "the file says".
 * 3. "VALIDATE ANYWAY" CHANGES NOTHING. It only states that the person opened
 *    the document and that the reading matches: a manager's finding, not a
 *    rewrite of the document.
 */

/** The identity document fields the manager can correct. */
export const CORRECTABLE_IDENTITY_FIELDS = [
  { cle: "nom", libelle: "Nom de famille" },
  { cle: "nomNaissance", libelle: "Nom de naissance, s'il diffère" },
  { cle: "prenoms", libelle: "Prénoms" },
  { cle: "dateNaissance", libelle: "Date de naissance", exemple: "1980-01-15" },
  { cle: "lieuNaissance", libelle: "Ville de naissance" },
  { cle: "nationalite", libelle: "Nationalité" },
  { cle: "sexe", libelle: "Sexe", exemple: "M ou F" },
  { cle: "numeroDocument", libelle: "Numéro du document" },
  { cle: "dateDelivrance", libelle: "Date de délivrance", exemple: "2020-06-01" },
  { cle: "dateExpiration", libelle: "Date d'expiration", exemple: "2030-05-31" },
  { cle: "autoriteDelivrance", libelle: "Autorité de délivrance" },
] as const;

export type IdentityCorrection = {
  documentId: string;
  /** The fields REPLACED by the manager. The others stay as read. */
  champs: Record<string, string>;
  /**
   * The manager opened the document and confirms the reading matches, even
   * though the band does not verify.
   *
   * ⚠ THIS IS NOT PROOF OF AUTHENTICITY, and the report must never present it
   * as such: it is a dated, attributed human finding.
   */
  valideQuandMeme: boolean;
  /** When. An undated correction cannot be checked. */
  quand: string;
  /** The reason the manager wrote, if any. */
  motif?: string;
};

/** True when this correction actually changes something. */
export function isMeaningfulIdentityCorrection(c: IdentityCorrection | undefined) {
  if (!c) return false;
  return c.valideQuandMeme || Object.values(c.champs).some((v) => v.trim().length > 0);
}

/**
 * Applies the corrections to the registry, never losing the original reading.
 *
 * Returns a NEW registry: corrected documents carry the manager's values, the
 * original reading under `cniLue`, and two flags the screen and checks read.
 */
export function applyIdentityCorrections(registry: DocumentReadingRegistry, corrections: Record<string, IdentityCorrection>) {
  const output: DocumentReadingRegistry = {};
  for (const [id, document] of Object.entries(registry)) {
    const c = corrections[id];
    if (!isMeaningfulIdentityCorrection(c) || document.nature !== "cni") {
      output[id] = document;
      continue;
    }
    const fields = document.champs;
    const idCard = fields.cni as Record<string, unknown> | undefined;
    if (!idCard) {
      output[id] = document;
      continue;
    }
    const corrected: Record<string, unknown> = { ...idCard };
    const changedKeys: string[] = [];
    for (const [key, value] of Object.entries(c.champs)) {
      const trimmed = value.trim();
      if (!trimmed) continue;
      // ⚠ Only what CHANGES is rewritten: an entry identical to the reading is
      // not a correction, and presenting it as one would suggest an
      // intervention that never happened.
      const read = idCard[key];
      const readText =
        typeof read === "string" ? read : typeof read === "number" || typeof read === "boolean" ? String(read) : "";
      if (readText.trim() === trimmed) continue;
      corrected[key] = trimmed;
      changedKeys.push(key);
    }
    output[id] = {
      ...document,
      champs: {
        ...fields,
        cni: corrected,
        /** The reading as the engine returned it. Never lost. */
        cniLue: idCard,
        /** The fields the manager changed, for display and the log. */
        identiteChampsCorriges: changedKeys,
        /**
         * ⚠ READ BY `piecesAuMauvaisNom`: a document the manager opened and
         * validated no longer raises alerts. They saw what the module could
         * not prove.
         */
        identiteValideeParLeGestionnaire: c.valideQuandMeme === true,
        identiteCorrigeeLe: c.quand,
        identiteMotifCorrection: c.motif ?? null,
      },
    };
  }
  return output;
}
