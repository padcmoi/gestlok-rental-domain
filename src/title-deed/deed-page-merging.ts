/**
 * Uploading the deed PAGE BY PAGE (the agency's request, 2026-07-17).
 * A deed may arrive as several pages/photos, uploaded one by one, in any
 * order. Each page is read in the background (never blocking), and the
 * results are MERGED: the page holding the owners, the one holding the lots,
 * etc. complete each other.
 *
 * A FULL PDF (several pages in a single file -> read at once, flow kept) is
 * told apart from a single PAGE (photo or one-page PDF -> accumulation mode).
 */

import { PDFDocument } from "pdf-lib";
import type { TitleDeedExtraction } from "../owner-file/owner-file-types";

/** Is an uploaded file a FULL DEED (PDF with 2 or more pages)? */
export async function isFullDeedFile(file: File) {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return false;
  try {
    const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    return doc.getPageCount() >= 2;
  } catch {
    return false; // unreadable here -> treated as a single page
  }
}

const isRealValue = (s?: string | null) => !!s && s.trim().length > 0 && !/unknown|inconnu/i.test(s);

/** Does the page read bring deed material (otherwise: another document)? */
export function isUsefulDeedPage(e: TitleDeedExtraction) {
  const hasHolder = e.detenteurs.some((d) => isRealValue(d.nom) || isRealValue(d.raisonSociale));
  return hasHolder || isRealValue(e.adresse) || (e.lots?.length ?? 0) > 0 || isRealValue(e.notaire);
}

/** Do we have the ESSENTIALS to go on (owners + property description)? */
export function hasDeedEssentials(e: TitleDeedExtraction | null) {
  if (!e) return false;
  const hasHolder = e.detenteurs.some((d) => isRealValue(d.nom) || isRealValue(d.raisonSociale));
  const hasProperty = isRealValue(e.adresse) || (e.lots?.length ?? 0) > 0;
  return hasHolder && hasProperty;
}

/**
 * Merges a newly read page into the accumulated result. Each field is taken
 * from the first page that really fills it; lots are combined without
 * duplicates.
 */
export function mergeDeedPage(acc: TitleDeedExtraction | null, page: TitleDeedExtraction) {
  if (!acc) return page;

  // Holders: keep the list that has REAL names; never overwrite a real list
  // with a page that has none.
  const accHasReal = acc.detenteurs.some((d) => isRealValue(d.nom) || isRealValue(d.raisonSociale));
  const pageHasReal = page.detenteurs.some((d) => isRealValue(d.nom) || isRealValue(d.raisonSociale));
  let holders = acc.detenteurs;
  if (pageHasReal && (!accHasReal || page.detenteurs.length > acc.detenteurs.length)) {
    holders = page.detenteurs;
  }

  const pick = <T>(a: T, b: T, isEmpty: (v: T) => boolean) => (isEmpty(a) ? b : a);
  const isEmptyText = (v: string | null | undefined) => !isRealValue(v ?? undefined);
  const isEmptyNumber = (v: number | null) => v == null;

  // Lots combined by number.
  const lotsByNumber = new Map<string, TitleDeedExtraction["lots"][number]>();
  for (const l of [...acc.lots, ...page.lots]) if (!lotsByNumber.has(l.num)) lotsByNumber.set(l.num, l);

  const merged: TitleDeedExtraction = {
    ...acc,
    detenteurs: holders,
    natureDetention: accHasReal ? acc.natureDetention : page.natureDetention,
    adresse: pick(acc.adresse, page.adresse, isEmptyText),
    complement: pick(acc.complement, page.complement, isEmptyText),
    cp: pick(acc.cp, page.cp, isEmptyText),
    ville: pick(acc.ville, page.ville, isEmptyText),
    surface: pick(acc.surface, page.surface, isEmptyNumber),
    surfaceCarrez: pick(acc.surfaceCarrez, page.surfaceCarrez, isEmptyNumber),
    pieces: pick(acc.pieces, page.pieces, isEmptyNumber),
    anneeConstruction: pick(acc.anneeConstruction, page.anneeConstruction, isEmptyNumber),
    copropriete: acc.copropriete || page.copropriete,
    lots: [...lotsByNumber.values()],
    cadastre: acc.cadastre ?? page.cadastre,
    dateAcquisition: pick(acc.dateAcquisition, page.dateAcquisition, isEmptyText),
    origineProp: acc.origineProp !== "autre" ? acc.origineProp : page.origineProp,
    notaire: pick(acc.notaire, page.notaire, isEmptyText),
    equipementsDetectes:
      acc.equipementsDetectes || page.equipementsDetectes
        ? Array.from(new Set([...(acc.equipementsDetectes ?? []), ...(page.equipementsDetectes ?? [])]))
        : undefined,
  };
  return merged;
}
