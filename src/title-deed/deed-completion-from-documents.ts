/**
 * COMPLETE THE TITLE DEED FROM ANOTHER DOCUMENT OF THE UPLOAD.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY (the agency's request, 2026-08-05)
 *
 * "You must fill in the information you do not have, as with the DPE, and
 * show that it comes from a document other than the deed. The manager will see
 * it and understand that he must check."
 *
 * Seen for real on file 6381: the sale certificate was split into ONE-page
 * files. The file kept as the deed stopped in the middle of the first lot's
 * description, on a colon, and the page carrying the dwelling type, a second
 * lot (parking space) and the shares was never used, although it had been
 * read and recognised as a deed.
 * The screen therefore showed a property with no area, no room count and no
 * description.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THREE RULES, AND THEY ARE NOT NEGOTIABLE
 *
 * 1. ONLY EMPTY FIELDS ARE FILLED. Never overwrite: the retained deed is
 *    authoritative wherever it speaks. A complementary document does not
 *    correct the deed, it fills its silences.
 * 2. EVERY COMPLETED FIELD IS DECLARED, with the name of its source document.
 *    A value of unknown origin cannot be checked, and that is how an invented
 *    value crosses a screen unseen.
 * 3. LOTS ARE MATCHED BY THEIR NUMBER, never by their position. The lot number
 *    is an identity; the position in a list is not.
 */

import type { TitleDeedExtraction, Lot } from "../owner-file/owner-file-types";

/** A field filled from another document, and the document it comes from. */
export type CompletedDeedField = {
  /** Technical key of the field ("surface", "lots.42.nature"...). */
  champ: string;
  /** Displayable label ("la surface", "la nature du lot 42"). */
  libelle: string;
  /** Name of the file the value is taken from. */
  depuis: string;
};

export type DeedCompletionResult = {
  extraction: TitleDeedExtraction;
  completes: CompletedDeedField[];
};

/** True when the field brings nothing: no value, no useful text. */
function isEmpty(value: unknown) {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * The deed fields another document may legitimately complete.
 *
 * ⚠ NEITHER THE ADDRESS, NOR THE HOLDERS, NOR THE NATURE OF HOLDING. These are
 * the statements that COMMIT: who owns, and what. They are read on the retained
 * deed or corrected by hand, never copied from another document that could
 * describe another property or another sale. The address has its own path,
 * based on the AGREEMENT of several documents (see property-address-cross-check.ts): at
 * least two documents, all agreeing.
 */
const COMPLETABLE_FIELDS: Array<{ cle: keyof TitleDeedExtraction; libelle: string }> = [
  { cle: "surface", libelle: "la surface" },
  { cle: "surfaceCarrez", libelle: "la surface Carrez" },
  { cle: "pieces", libelle: "le nombre de pièces" },
  { cle: "anneeConstruction", libelle: "l'année de construction" },
  { cle: "coproprieteNom", libelle: "le nom de la copropriété" },
  { cle: "coproprieteImmatriculation", libelle: "l'immatriculation de la copropriété" },
  { cle: "notaire", libelle: "le notaire" },
  { cle: "complement", libelle: "le complément d'adresse" },
];

/** Completes a lot from its counterpart, one empty field at a time. */
function completeLot(base: Lot, other: Lot, source: string, completed: CompletedDeedField[]) {
  const merged: Lot = { ...base };
  if (isEmpty(base.nature) && !isEmpty(other.nature)) {
    merged.nature = other.nature;
    completed.push({
      champ: `lots.${base.num}.nature`,
      libelle: `la nature du lot ${base.num}`,
      depuis: source,
    });
  }
  // The most complete description wins when the deed's one is TRUNCATED. A
  // page ending with ":" has not finished its sentence: it is not a short
  // description, it is a cut one.
  const baseIsCut = typeof base.description === "string" && /[:,;]\s*$/.test(base.description.trim());
  if ((isEmpty(base.description) || baseIsCut) && !isEmpty(other.description)) {
    merged.description = other.description;
    completed.push({
      champ: `lots.${base.num}.description`,
      libelle: `la désignation du lot ${base.num}`,
      depuis: source,
    });
  }
  return merged;
}

/**
 * Completes `base` with what `other` knows, and reports what was completed.
 *
 * `base` is the extraction of the retained deed; `other` that of a document of
 * the same upload also recognised as a deed (next page, second copy,
 * complementary certificate).
 */
export function completeDeedFromDocument(base: TitleDeedExtraction, other: TitleDeedExtraction, documentName: string) {
  const completed: CompletedDeedField[] = [];
  const merged: TitleDeedExtraction = { ...base };

  for (const { cle: key, libelle: label } of COMPLETABLE_FIELDS) {
    if (isEmpty(base[key]) && !isEmpty(other[key])) {
      // Deliberate dynamic write: the field list is declared above, an extra
      // key there would be visible at once.
      (merged as Record<string, unknown>)[key] = other[key];
      completed.push({ champ: String(key), libelle: label, depuis: documentName });
    }
  }

  // ---- Lots: matched BY NUMBER, never by position ----
  const baseLots = base.lots ?? [];
  const otherLots = other.lots ?? [];
  const byNumber = new Map(otherLots.map((lot) => [lot.num.trim(), lot]));

  const lots: Lot[] = baseLots.map((lot) => {
    const counterpart = byNumber.get(lot.num.trim());
    return counterpart ? completeLot(lot, counterpart, documentName, completed) : lot;
  });

  // Lots the retained deed does not mention at all are ADDED, otherwise a
  // mandate would leave forgetting a parking space or a cellar sold in the
  // same deed. The manager sees them arrive with their origin and can untick
  // them.
  const baseNumbers = new Set(baseLots.map((lot) => lot.num.trim()));
  for (const lot of otherLots) {
    if (baseNumbers.has(lot.num.trim())) continue;
    lots.push(lot);
    completed.push({
      champ: `lots.${lot.num}`,
      libelle: `le lot ${lot.num}${lot.nature ? ` (${lot.nature})` : ""}`,
      depuis: documentName,
    });
  }

  if (completed.some((field) => field.champ.startsWith("lots"))) {
    merged.lots = lots;
  }

  // Co-ownership is INFERRED from several lots and shares; it only flips from
  // false to true, never the reverse: a deed asserting co-ownership is taken
  // at its word.
  if (!base.copropriete && other.copropriete) {
    merged.copropriete = true;
    completed.push({
      champ: "copropriete",
      libelle: "l'appartenance à une copropriété",
      depuis: documentName,
    });
  }

  const result: DeedCompletionResult = { extraction: merged, completes: completed };
  return result;
}

/**
 * Applies several complementary documents in turn.
 *
 * The order hardly matters since only empty fields are filled: the first
 * document able to answer wins, the next ones can no longer overwrite it.
 */
export function completeDeedFromDocuments(
  base: TitleDeedExtraction,
  documents: Array<{ nom: string; extraction: TitleDeedExtraction }>
) {
  let current = base;
  const completed: CompletedDeedField[] = [];
  for (const doc of documents) {
    const step = completeDeedFromDocument(current, doc.extraction, doc.nom);
    current = step.extraction;
    completed.push(...step.completes);
  }
  const result: DeedCompletionResult = { extraction: current, completes: completed };
  return result;
}
