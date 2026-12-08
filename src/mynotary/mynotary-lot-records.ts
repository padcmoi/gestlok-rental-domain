/**
 * MAIN LOT, ANNEX LOTS AND CONDOMINIUM.
 *
 * Fix requested by the agency on 2026-07-29, after seeing a mandate where the
 * flat and the storeroom had been MERGED into a single record:
 * "Numéro du lot : 23, 61" and a designation where both followed each other.
 *
 * "You must create the flat as the main lot and the storeroom as an annex lot,
 *  always proceed like that. You must also create the condominium."
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS SPLIT IS NOT COSMETIC
 *
 * A dwelling lot and a cellar do not follow the same rules: living area,
 * energy performance diagnosis and reference rent only concern the dwelling.
 * Merging them produces a mandate where the cellar inherits the flat's
 * characteristics, and where the flat's living area is supposed to cover both.
 *
 * MyNotary has three distinct record types, read from GET /records/types:
 *   RECORD__BIEN__LOT_HABITATION       the dwelling
 *   RECORD__BIEN__LOT_HORS_HABITATION  cellar, storeroom, parking, garage...
 *   RECORD__STRUCTURE__COPROPRIETE     the building itself
 */

import type { Lot } from "../owner-file/owner-file-types";
import { parseShareFractions } from "../title-deed/co-ownership-shares-check";

export const MYNOTARY_ANNEX_LOT_RECORD_TYPE = "RECORD__BIEN__LOT_HORS_HABITATION";

/** Answers of a record, as MyNotary expects them. */
type RecordAnswers = Record<string, unknown>;

function setAnswer(target: RecordAnswers, id: string, value: unknown) {
  if (value === null || value === undefined) return;
  if (typeof value === "string" && !value.trim()) return;
  if (typeof value === "number" && !Number.isFinite(value)) return;
  target[id] = value;
}

function withoutAccents(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Kinds that make a lot a DWELLING.
 *
 * No reasoning by exclusion ("anything that is not a cellar is a dwelling"):
 * a deed can describe a shop, a garden, a terrace; none of them is the let
 * dwelling, and one of them would take the flat's place.
 */
const DWELLING_KINDS = ["appartement", "maison", "studio", "logement", "villa", "duplex", "triplex", "loft", "habitation"];

/** MyNotary kind of an annex lot, from what the deed says about it. */
export function annexLotKind(lot: Lot) {
  const text = withoutAccents(`${lot.nature ?? ""} ${lot.description ?? ""}`);
  if (/\bcellier\b/.test(text)) return "nature_bien_cellier";
  if (/\bcave\b|\bcaves\b/.test(text)) return "nature_bien_cave";
  if (/\bgarage\b|\bbox\b/.test(text)) return "nature_bien_garage";
  if (/parking|stationnement|emplacement/.test(text)) return "nature_bien_parking";
  if (/\blocal\b|commerce|commercial|bureau/.test(text)) return "nature_bien_local";
  return "nature_bien_autre";
}

export type DwellingAndAnnexLots = {
  /** The dwelling the lease is about. Null when the deed names none. */
  principal: Lot | null;
  /** Cellars, storerooms, parking spaces... attached to the same mandate. */
  annexes: Lot[];
};

/**
 * STABLE key of a lot, used to remember that it is left out of the mandate.
 *
 * The lot number is used when present: it is the identifier the condominium
 * rules give the lot, and it does not move from one reading to the next.
 * Without a number, the rank in the deed is used instead: weaker, but the rank
 * does not change either as long as the deed is the same.
 */
export function lotKey(lot: Lot, index: number) {
  const lotNumber = (lot.num ?? "").toString().trim();
  return lotNumber ? `num:${lotNumber}` : `rang:${index}`;
}

/**
 * The key of a lot IN THE DEED: `lotKey` with its original rank in the deed's
 * lot list (the lot is found by identity, it is the same object that
 * `splitDwellingAndAnnexLots` returns).
 *
 * ⚠⚠ THE SENDING STEP REMEMBERS THE MYNOTARY RECORD OF EACH ANNEX LOT BY THIS
 * KEY, NEVER BY THE RANK AMONG THE KEPT LOTS (15/09/2026, third round). Until
 * then the annex records were aligned by INDEX on the kept annexes: once the
 * first annex was unticked on the next send, the old storeroom record received
 * the parking's number and kind by PUT, stayed linked LOT_ANNEXE to the
 * dwelling, and the mandate left with a lot the manager had removed.
 */
export function lotKeyInDeed(deedLots: Lot[] | null | undefined, lot: Lot) {
  const list = deedLots ?? [];
  const byIdentity = list.indexOf(lot);
  if (byIdentity >= 0) return lotKey(lot, byIdentity);
  // The same lot copied (a reading assembled twice): by its number, otherwise
  // by the first position with the same kind and the same description.
  const byContent = list.findIndex(
    (l) =>
      (l.num ?? "").toString().trim() === (lot.num ?? "").toString().trim() &&
      (l.nature ?? "") === (lot.nature ?? "") &&
      (l.description ?? "") === (lot.description ?? "")
  );
  return lotKey(lot, byContent >= 0 ? byContent : list.length);
}

/**
 * Splits the dwelling from its annexes.
 *
 * `excluded` holds the lots the landlord UNTICKED: the flat is let but not the
 * garage, for instance (the agency's request, 2026-07-31). An excluded lot simply
 * leaves the mandate: it appears neither as main lot nor as annex. Any lot not
 * listed stays kept: the box is ticked by default, and a re-read deed must
 * never make a lot disappear by accident.
 *
 * ⚠ DELIBERATE FALLBACK: when no kind looks like a dwelling, the FIRST lot is
 * kept as the main lot. A deed that only writes "lot n° 23" without its kind
 * must not produce a mandate without a let property. The manager will see the
 * designation and fix it.
 */
export function splitDwellingAndAnnexLots(lots: Lot[] | null | undefined, excluded?: string[] | null) {
  const excludedKeys = new Set(excluded ?? []);
  // ⚠ The key is computed on the ORIGINAL rank in the deed. Chaining two
  // filters renumbers the list on the way and would shift the "rang" keys,
  // excluding one lot instead of another.
  const list = (lots ?? [])
    .map((lot, i) => ({ lot, key: lotKey(lot, i) }))
    .filter(({ lot }) => lot && (lot.num || lot.nature || lot.description))
    .filter(({ key }) => !excludedKeys.has(key))
    .map(({ lot }) => lot);
  let result: DwellingAndAnnexLots = { principal: null, annexes: [] };
  if (!list.length) return result;

  const isDwelling = (l: Lot) => {
    const text = withoutAccents(`${l.nature ?? ""} ${l.description ?? ""}`);
    return DWELLING_KINDS.some((n) => text.includes(n));
  };

  const dwellings = list.filter(isDwelling);
  if (dwellings.length) {
    const principal = dwellings[0];
    result = { principal, annexes: list.filter((l) => l !== principal) };
    return result;
  }
  result = { principal: list[0], annexes: list.slice(1) };
  return result;
}

/**
 * Number of main rooms, inferred from the lot's DESIGNATION.
 *
 * The deed writes "Appartement T3", "type F4", "appartement de trois pièces":
 * the number is there, in words or in digits. Having the engine read it gave
 * an unstable result (3 on one upload, nothing on the next, for the same deed,
 * seen on 2026-07-31). So it is inferred in code: same deed, same answer, at
 * no reading cost.
 *
 * null when the designation says nothing: a room count is never invented, it
 * decides the lease type and the decency of the dwelling.
 */
export function mainRoomCountFromDesignation(lot: Lot | null | undefined) {
  if (!lot) return null;
  const text = withoutAccents(`${lot.nature ?? ""} ${lot.description ?? ""}`);

  // "T3", "F4", "type 2": the most common form.
  const shortForm = text.match(/\b[tf]\s?(\d)\b/) ?? text.match(/\btype\s+(\d)\b/);
  if (shortForm?.[1]) {
    const n = Number(shortForm[1]);
    if (n >= 1 && n <= 12) return n;
  }

  // "de trois pièces", "4 pieces principales".
  const NUMBER_WORDS: Record<string, number> = {
    une: 1,
    un: 1,
    deux: 2,
    trois: 3,
    quatre: 4,
    cinq: 5,
    six: 6,
    sept: 7,
    huit: 8,
    neuf: 9,
    dix: 10,
  };
  const inWords = text.match(/\b(une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\s+piece/);
  if (inWords?.[1] && NUMBER_WORDS[inWords[1]]) return NUMBER_WORDS[inWords[1]];

  const inDigits = text.match(/\b(\d{1,2})\s+piece/);
  if (inDigits?.[1]) {
    const n = Number(inDigits[1]);
    if (n >= 1 && n <= 12) return n;
  }

  // ⚠ A studio is ONE main room, never zero.
  if (/\bstudio\b/.test(text)) return 1;

  return null;
}

/**
 * THE COMMON PART SHARES OF THIS LOT, AND OF THIS LOT ONLY.
 *
 * ⚠ The agency's request of 16/08/2026 on file 6273: "you give the flat's, not the
 * garage's, both are needed". Each lot carries its own share (one for the flat,
 * another for the garage) and each one goes on ITS record.
 *
 * Reading order: the `tantiemes` field extracted from the deed (readings after
 * 16/08); otherwise the lot designation, which writes the fraction in words and
 * in digits. ⚠ The designation's fraction is kept ONLY when it is ALONE:
 * several fractions (general + special) cannot be told apart without reading
 * the deed, and guessing is forbidden.
 */
export function lotCommonPartShares(lot: Lot) {
  const field = typeof lot.tantiemes === "string" ? lot.tantiemes.trim() : "";
  if (field) return field;
  const fractions = parseShareFractions(lot.description ?? "");
  if (fractions.length === 1) {
    const f = fractions[0];
    return `${f.numerateur}/${f.denominateur}`;
  }
  return null;
}

/**
 * Readable designation of a lot, as it will appear in the mandate:
 * "Lot n° 14 (appartement) : Dans le Bâtiment C ..." (never an em dash in a
 * printed value, rule 27, fifteenth round).
 */
export function lotDesignation(lot: Lot) {
  const nature = (lot.nature ?? "").trim();
  const head = [lot.num ? `Lot n° ${lot.num}` : null, nature ? (lot.num ? `(${nature})` : nature) : null]
    .filter(Boolean)
    .join(" ");
  return [head || null, lot.description].filter(Boolean).join(" : ");
}

/**
 * THE DESIGNATION OF THE ENTRUSTED PROPERTY: the dwelling, then each of its
 * annexes.
 *
 * ⚠⚠ DEFECT SEEN BY THE AGENCY ON 17/08/2026, on the screen of file 6273: under
 * the need "Désignation du logement et des annexes", the module showed
 * "Bâtiment C - escalier 1". That is `acte.complement`, the ADDRESS complement,
 * not the designation. The designation is the description the deed gives of
 * EACH lot: "Lot n° 14 - appartement - Dans le Bâtiment C - escalier 1, un
 * appartement de deux pièces avec cuisine, portant le numéro 8 au plan,
 * comprenant : un hall d'entrée...", then "Lot n° 37 - garage - ...au second
 * sous-sol un garage portant le numéro 5 au plan...".
 *
 * ⚠ THE DWELLING COMES FIRST: it is what the lease is about, the annexes
 * attach to it. `splitDwellingAndAnnexLots` already holds this rule, it is not
 * rewritten here.
 *
 * ⚠ UNTICKED LOTS ARE LEFT OUT: a garage the owner does not entrust to the
 * agency must not appear in the mandate's designation, or the agency would
 * commit to a property it does not manage.
 *
 * Returns null when the deed details no lot: a designation is never made up
 * from nothing.
 */
export function entrustedPropertyDesignation(lots: Lot[] | null | undefined, excluded?: string[] | null) {
  const { principal, annexes } = splitDwellingAndAnnexLots(lots, excluded);
  const parts = [principal, ...annexes]
    .flatMap((l) => (l === null || l === undefined ? [] : [lotDesignation(l)]))
    .filter((t) => t.trim().length > 0);
  // ⚠ THE SEMICOLON SEPARATES, ON PURPOSE: designations already hold plenty of
  // commas ("un hall d'entrée, une cuisine, un séjour"), and one more "," would
  // make the boundary between two lots invisible.
  return parts.length ? parts.join(" ; ") : null;
}

/* --------------------------------------------------------- ANNEX lot */

/**
 * Record of an annex lot.
 *
 * NO living area and NO diagnosis go into it: a cellar has none, and giving it
 * the dwelling's ones would falsify the lease.
 */
export function buildAnnexLotRecord(
  lot: Lot,
  address: { numero?: string; rue?: string; codePostal?: string; ville?: string; pays?: string } | null
) {
  const r: RecordAnswers = {};
  setAnswer(r, "adresse", address);
  setAnswer(r, "numero_lot", lot.num);
  setAnswer(r, "nature_bien", annexLotKind(lot));
  setAnswer(r, "designation", lotDesignation(lot));
  // The share of THIS annex lot (schema lot-annexe.json, question
  // parties_communes_generales): the garage left without its shares although
  // the field exists at MyNotary (the agency's finding of 16/08).
  setAnswer(r, "parties_communes_generales", lotCommonPartShares(lot));
  return r;
}

/* ------------------------------------------------------- CONDOMINIUM */

/**
 * "Condominium" record type at MyNotary (read from GET /records/types on
 * 25/08/2026: it does exist, and its description answers with 397 questions).
 */
export const MYNOTARY_CONDOMINIUM_RECORD_TYPE = "RECORD__STRUCTURE__COPROPRIETE";

/**
 * THE CONDOMINIUM RECORD: what we know how to fill in.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * IT IS CREATED AND LINKED TO THE LOT (since 15/09/2026)
 *
 * The MyNotary screen asks for "Ajouter une copropriété (obligatoire)" on the
 * property record, on EVERY condominium file. No role of the letting operation
 * accepts this record type (tested on 29/07/2026): it is the COPROPRIETE LINK,
 * declared from the dwelling and from each annex lot
 * (`POST /records/{lot}/record-associations`, opened by MyNotary on 14/09),
 * that attaches it to the file. A lot lists its condominium; the condominium
 * does not list its lots.
 *
 * ⚠ The property record keeps its own condominium fields (property record
 * builder: residence_nom, numero_copropriete, shares): the two do not
 * conflict, the property describes its lot, this record describes the building
 * and its managing agent.
 *
 * ⚠ Every identifier below is read from `schemas-mynotary/copro.json`, never
 * guessed. Only what the file CARRIES is filled in: the condominium name and
 * the managing agent come from the service charge statement, which is
 * authoritative on both (it is yearly, the deed may be twenty years old);
 * GP1 (`app_foldersyndic`) fills in the managing agent when the statement is
 * missing.
 */
export function buildCondominiumRecord(input: {
  /** Name, e.g. "LE BELVÉDÈRE". */
  nom?: string | null;
  /** Registration number of the owners' association, if it was read. */
  immatriculation?: string | null;
  adresse?: {
    numero?: string;
    rue?: string;
    codePostal?: string;
    ville?: string;
    pays?: string;
  } | null;
  syndic?: {
    nom?: string | null;
    adresse?: {
      numero?: string;
      rue?: string;
      codePostal?: string;
      ville?: string;
      pays?: string;
    } | null;
    telephone?: string | null;
  } | null;
}) {
  const r: RecordAnswers = {};

  if (input.nom?.trim()) {
    // At MyNotary the residence name is gated by its own checkbox.
    setAnswer(r, "residence_nom_ajout", "oui");
    setAnswer(r, "denomination", input.nom.trim());
  }
  setAnswer(r, "adresse", input.adresse ?? null);

  // Registration in the national register: the "registered" box is ticked
  // ONLY when the number was read. Answering "oui" without the number, or
  // "non" without checking, would be a groundless statement.
  if (input.immatriculation?.trim()) {
    setAnswer(r, "immatriculation_statut", "oui");
    setAnswer(r, "numero_immatriculation", input.immatriculation.trim());
  }

  // The managing agent, as the service charge statement names it.
  if (input.syndic?.nom?.trim()) {
    setAnswer(r, "syndic_presence", "oui");
    setAnswer(r, "syndic_nom_libre", input.syndic.nom.trim());
    setAnswer(r, "syndic_nom_libre_adresse", input.syndic.adresse ?? null);
    setAnswer(r, "syndic_nom_telephone", condominiumPhone(input.syndic.telephone));
  }

  return r;
}

/**
 * Phone number in international format, like the rest of the module.
 * ⚠ An unrecognised format is NOT sent: MyNotary silently drops what it cannot
 * read (lesson from the nationality field, 28/07).
 */
function condominiumPhone(v: string | null | undefined) {
  if (!v) return null;
  const digits = String(v).replace(/[^\d+]/g, "");
  if (/^0\d{9}$/.test(digits)) return "+33" + digits.slice(1);
  if (/^\+\d{10,15}$/.test(digits)) return digits;
  return null;
}
