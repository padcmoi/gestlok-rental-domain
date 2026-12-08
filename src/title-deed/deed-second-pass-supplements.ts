/**
 * Supplements brought by the full reading pass of the title deed, and their
 * careful merge into the extraction shown to the landlord.
 *
 * Used to straddle the server engine and the browser client. It is pure
 * domain logic: it belongs here, shared by both sides.
 */

import type { TitleDeedExtraction } from "../owner-file/owner-file-types";

export type DeedSecondPassSupplements = {
  anneeConstruction: number | null;
  indiceAnnee?: string;
  syndic: string | null;
  servitudes: string | null;
  surface: number | null;
  surfaceCarrez: number | null;
  pieces: number | null;
  mentionsParticulieres: string | null;
  /** Dwelling equipment stated in the detailed part of the deed. */
  equipements: string[];
  /** Statements contradicting the description (e.g. parking no longer covered). */
  divergences: string[];
  contradictions: string[];
};

const EQUIPMENT_KEYS = [
  "climatisation",
  "cheminee",
  "chaudiereGaz",
  "chaudiereFioul",
  "chaudierePAC",
  "chaudiereBois",
  "ballonThermo",
  "vmc",
  "fosseSeptique",
  "bacGraisse",
] as const;

export function filterDeedEquipment(rawValues: string[] | undefined | null) {
  const valid = (rawValues ?? []).flatMap((e) => EQUIPMENT_KEYS.filter((key) => key === e));
  return valid.length > 0 ? valid : undefined;
}

/**
 * Careful merge of the second-pass supplements: only fields still empty.
 * Divergences (statements contradicting the description, e.g. parking
 * declared uncovered) and contradictions are kept in the extraction for
 * display: the lease must reflect the declared reality.
 */
export function mergeDeedSupplements(extraction: TitleDeedExtraction, supplements: DeedSecondPassSupplements) {
  const signals = [...(supplements.divergences ?? []), ...(supplements.contradictions ?? [])];
  if (signals.length > 0) {
    // NEVER log the content of the signals: they are verbatim excerpts of the
    // deed (personal data). A plain count is enough.
    console.warn(`[passe 2] ${signals.length} point(s) de vigilance relevé(s)`);
  }
  // Equipment: union of what both passes found in the deed
  const equipment = filterDeedEquipment([...(extraction.equipementsDetectes ?? []), ...(supplements.equipements ?? [])]);
  return {
    ...extraction,
    anneeConstruction: extraction.anneeConstruction ?? supplements.anneeConstruction,
    surface: extraction.surface ?? supplements.surface,
    surfaceCarrez: extraction.surfaceCarrez ?? supplements.surfaceCarrez,
    pieces: extraction.pieces ?? supplements.pieces,
    signauxGestionnaire: signals.length > 0 ? signals : extraction.signauxGestionnaire,
    equipementsDetectes: equipment,
  };
}
