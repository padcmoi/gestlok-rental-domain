/**
 * MAPPING of the owner file -> MyNotary.
 *
 * Request from the agency, 2026-07-28: keep the other fields in memory so that every
 * mandate field gets filled without uploading the file again.
 *
 * WHY THIS MODULE EXISTS
 *
 * The first attempt sent eight fields guessed from their labels. Six did not
 * exist, and MyNotary accepted them SILENTLY: its API ignores an unknown id
 * instead of rejecting it. A "successful" send may have filled nothing.
 *
 * Every id below was therefore read on 2026-07-28 from the official descriptions:
 *   GET /records/description?type=RECORD__BIEN__LOT_HABITATION
 *   GET /records/description?type=RECORD__PERSONNE__PHYSIQUE
 *   GET /operations/description?type=OPERATION__IMMOBILIER__LOCATION
 *
 * None is invented, and the spec checks them all against the recorded schemas:
 * if MyNotary renames a field, the test fails instead of letting a silently
 * empty mandate go out.
 *
 * RULE KEPT EVERYWHERE HERE: only what was READ is sent.
 *
 * A field missing from the file is not sent, above all not with a default
 * value. An invented "no" on a mandate box is worse than an empty one: the
 * empty one shows in their UI and gets fixed, the "no" gets signed.
 */

import type {
  TitleDeedExtraction,
  RecoverableCharges,
  Decisions,
  TitleHolder,
  PropertyTaxSummary,
} from "../owner-file/owner-file-types";
import type { ExtractedIdentityDocument, ExtractedBankDetails } from "../documents/extracted-document-types";
import { rentalTaxSchemeDescriptionForMyNotary } from "../property/rental-tax-schemes";
import { CONFIRMED_MARITAL_LABELS, groupInsuranceContractFor } from "../mandate/mandate-conditions";
import { agencyLettingFees, agencyLettingFeesFromGp1, worksSpendingCap } from "../mandate/agency-mandate-terms";
import type { AgencyTerms } from "../agencies/agency-terms";
import { mandateSecurityDeposit } from "../lease/security-deposit";
import { compareRentToCap } from "../rent/rent-cap-comparison";
import { indexMatchedByName, nameWords, usageNameFromNameLabel } from "../identity/person-name-matching";
import {
  lotDesignation,
  mainRoomCountFromDesignation,
  splitDwellingAndAnnexLots,
  lotCommonPartShares,
} from "./mynotary-lot-records";
import { feeCapZoneFromTightMarketCategory } from "../fees/letting-fee-legal-caps";
import { tightMarketZoneCategory } from "../geo/rental-regulation-zone-checks";

/** MyNotary types used by the owner journey. */
export const MYNOTARY_LETTING_OPERATION_TYPE = "OPERATION__IMMOBILIER__LOCATION";
export const MYNOTARY_DWELLING_RECORD_TYPE = "RECORD__BIEN__LOT_HABITATION";
export const MYNOTARY_NATURAL_PERSON_RECORD_TYPE = "RECORD__PERSONNE__PHYSIQUE";
export const MYNOTARY_MANAGEMENT_MANDATE_TEMPLATE = "IMMOBILIER_LOCATION_MANDAT_LOCATION";

/** Answers of a record or a contract, as MyNotary expects them. */
export type MynotaryAnswers = Record<string, unknown>;

/** Value expected by ADDRESS questions (AdresseValue schema). */
export type MynotaryAddress = {
  numero?: string;
  rue?: string;
  codePostal?: string;
  ville?: string;
  pays?: string;
};

/* ------------------------------------------------------------------ helpers */

/** Sets a value only if it really exists. */
function setAnswer(target: MynotaryAnswers, id: string, value: unknown) {
  if (value === null || value === undefined) return;
  if (typeof value === "string" && !value.trim()) return;
  if (typeof value === "number" && !Number.isFinite(value)) return;
  target[id] = value;
}

/**
 * The same rule, exported since 2026-09-15: the legal entity record
 * (`mynotary-morale`) sets its answers through it instead of copying it
 * (rule 13 bis). Different name because `provenance.ts` already exports a
 * `setFieldWithOrigin`, and the index re-exports both modules.
 */
export const setAnswerIfPresent = setAnswer;

/**
 * THE BIRTH NAME, WHEN IT REALLY IS ONE.
 *
 * Measured on file 6312 on 2026-09-04, replaying the real stored reading of
 * Mrs KEO when building her record. The card was read as:
 *
 *     nom ............ KEO      (right: the card's "NOM" line)
 *     nomNaissance ... <place>  (wrong: a PROVINCE of her country of birth)
 *     lieuNaissance .. (empty)  (yet that province IS her birthplace)
 *
 * The mandate would have reached the notary as "Sophea" followed by a place
 * name, while the correctly read value was dropped.
 *
 * The existing warning was not enough: the "birth name is a place" rule fires
 * here but is only "to check" and does not block the send.
 *
 * THE SIGNAL: an ID card ALWAYS carries a birthplace. A birth name found
 * nowhere else, next to an empty birthplace, is a place that slipped one line.
 * When in doubt we do not guess: the field is dropped and we fall back on the
 * "NOM" line, which is right.
 *
 * NOTHING ELSE IS REJECTED: a married woman whose card reads "DURAND" and
 * "nee PETIT" with a birthplace keeps PETIT; a notarial deed names her by her
 * birth name.
 */
function usableBirthName(cni?: { nom?: string | null; nomNaissance?: string | null; lieuNaissance?: string | null } | null) {
  const birthName = (cni?.nomNaissance ?? "").trim();
  if (!birthName) return null;
  const place = (cni?.lieuNaissance ?? "").trim();
  const surname = (cni?.nom ?? "").trim();
  const bare = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
  // The birthplace is empty AND the birth name appears nowhere else on the
  // document: the signature of a line slip.
  if (!place && surname && bare(birthName) !== bare(surname)) return null;
  return birthName;
}

/** MyNotary SELECT-BINARY questions expect the string "oui" / "non". */
function yesNo(v: boolean | null | undefined) {
  if (v === true) return "oui";
  if (v === false) return "non";
  return null;
}

/**
 * "1 234,50 €" or "1234.50" -> 1234.5. Null when nothing usable.
 *
 * Same caution as `parseEnteredNumber`: `Number("")` is ZERO. Without the remaining
 * digit test, a field holding only "€" would reach MyNotary as a 0 € rent,
 * accepted and signed.
 */
function amount(v: string | number | null | undefined) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (!v) return null;
  const cleaned = String(v)
    .replace(/[^\d,.-]/g, "")
    .replace(",", ".");
  if (!/\d/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * AN ARBITRATED VALUE ARRIVES AS A STRING, AND A TYPE CHECK DROPPED IT.
 *
 * The agency, 2026-08-17, on the real mandate of file 6273: the living area was
 * missing. The manager picks the area on screen; the arbitration writes that
 * CHOICE, a string, into `acte.surface`. Fields guarded by
 * `typeof v === "number"` silently rejected it and the mandate went out
 * without a living area, a blocking MyNotary field that drives the per-m² fee cap.
 *
 * Same conversion as `amount`, for numbers that are not money: a WRITTEN number,
 * whatever its form.
 */
const writtenNumber = amount;

/**
 * Splits "12 bis rue des Lilas" into number + street and, when the line
 * carries them, postcode + city.
 *
 * AUDIT 2026-08-25 (file 6273): the landlord record went out with NULL city and
 * postcode. "48 Rue des Lilas 99123 Villeneuve-les-Essais" was split into number + street
 * only, the rest left in the street. The cause was this split, not missing
 * data: it now extracts postcode and city from the line itself. The `postcode`
 * and `city` arguments, when given, ALWAYS win over what is inferred.
 *
 * Two real-world forms:
 *  - "48 Rue des Lilas 99123 Villeneuve-les-Essais" (postcode + city at the END);
 *  - "BOURG-ESSAI (99120) 9 rue du Lieutenant Paul Durand" (the deed states the
 *    city first, postcode in parentheses).
 *
 * "7 B Rue des Saules": the B is a number letter (like bis), not the first
 * word of the street. A single letter followed by a space joins the number;
 * "3 RUE" does not trigger (RUE is not a single letter).
 *
 * If the line does not start with a number, everything goes into `rue`: a
 * complete street beats a guessed number.
 */
export function splitAddressLine(line: string | null | undefined, postcode?: string | null, city?: string | null) {
  let l = (line ?? "").trim();
  if (!l && !postcode && !city) return null;
  const a: MynotaryAddress = { pays: "France" };

  let inferredPostcode: string | null = null;
  let inferredCity: string | null = null;

  // "CITY (99120) rest of the address": the notarial deed form.
  const atStart = l.match(/^([A-ZÀ-Ý][A-Za-zÀ-ÿ' -]*)\s*\((\d{5})\)\s*(.*)$/);
  if (atStart) {
    inferredCity = atStart[1].trim();
    inferredPostcode = atStart[2]!;
    l = atStart[3].trim();
  } else {
    // "street ... 99123 Villeneuve-les-Essais": postcode + city at the end. A trailing
    // FRANCE, common on ID documents, is not part of the city.
    const atEnd = l.match(/^(.*?)[,\s]+(\d{5})\s+([A-Za-zÀ-ÿ' -]+?)(?:\s+FRANCE)?\s*$/i);
    if (atEnd && atEnd[1].trim()) {
      l = atEnd[1].trim().replace(/,$/, "");
      inferredPostcode = atEnd[2]!;
      inferredCity = atEnd[3].trim();
    }
  }

  const m = l.match(/^(\d+\s*(?:bis|ter|quater|[A-Za-z](?=\s))?)\s+(.+)$/i);
  if (m) {
    a.numero = m[1].trim();
    a.rue = m[2].trim();
  } else if (l) {
    a.rue = l;
  }
  const finalPostcode = postcode ? String(postcode).trim() : inferredPostcode;
  const finalCity = city ? String(city).trim() : inferredCity;
  if (finalPostcode) a.codePostal = finalPostcode;
  if (finalCity) a.ville = finalCity;
  return a;
}

/**
 * The lot floor, as the CHARGE STATEMENT writes it in its lot label
 * ("Lot n° 0014 appartement T2 Etage: 3ème étage").
 *
 * Audit 2026-08-25: the floor is written NEITHER in the deed NOR in the DPE;
 * only this statement column has it. Matched by lot NUMBER (leading zeros
 * ignored), never by position: the first line could give the garage's floor
 * to the dwelling.
 */
export function lotFloorFromChargeStatement(
  charges: RecoverableCharges | null | undefined,
  lotNumber: string | number | null | undefined
) {
  if (!charges?.lignes?.length || lotNumber === null || lotNumber === undefined) return null;
  const targeted = String(lotNumber).replace(/^0+/, "").trim();
  if (!targeted) return null;
  for (const line of charges.lignes) {
    const lot = (line as { lot?: string | null }).lot;
    if (!lot) continue;
    const m = lot.match(/lot\s*n?\s*[°o]?\s*0*(\d+)/i);
    if (!m || m[1] !== targeted) continue;
    const e = lot.match(/[ée]tage\s*:\s*(.+?)\s*$/i);
    if (e && e[1].trim()) return e[1].trim();
  }
  return null;
}

/**
 * Nationality -> two-letter country code (ISO 3166-1 alpha-2, UPPERCASE).
 *
 * Checked in preproduction on 2026-07-28: MyNotary accepts ONLY this format.
 * "FRA", "France" and "fr" are accepted by the API, then silently dropped.
 * ID documents write "française" or "FRA".
 *
 * Only what we really meet is covered, and nothing is guessed: an unknown
 * nationality is NOT sent; the manager will enter it rather than see a wrong
 * code in a signed mandate.
 */
const COUNTRY_CODES: Record<string, string> = {
  francaise: "FR",
  france: "FR",
  fra: "FR",
  belge: "BE",
  belgique: "BE",
  bel: "BE",
  suisse: "CH",
  che: "CH",
  italienne: "IT",
  italie: "IT",
  ita: "IT",
  espagnole: "ES",
  espagne: "ES",
  esp: "ES",
  portugaise: "PT",
  portugal: "PT",
  prt: "PT",
  allemande: "DE",
  allemagne: "DE",
  deu: "DE",
  britannique: "GB",
  gbr: "GB",
  // ADDED 2026-08-28, found in deeds: the notary writes the COUNTRY where the
  // marriage took place, not the nationality (a town followed by
  // "(ROYAUME-UNI)"). The table used to cover only ID document nationalities.
  "royaume-uni": "GB",
  "royaume uni": "GB",
  angleterre: "GB",
  ecosse: "GB",
  "grande-bretagne": "GB",
  marocaine: "MA",
  maroc: "MA",
  mar: "MA",
  algerienne: "DZ",
  algerie: "DZ",
  dza: "DZ",
  tunisienne: "TN",
  tunisie: "TN",
  tun: "TN",
  // ADDED 2026-08-28: the nationality of the owner of file 6836 stayed EMPTY at
  // MyNotary although her passport has it. Its MRZ says "CHN" and the table
  // stopped at the Mediterranean, so the ICAO three-letter code found nothing.
  //
  // These are the nationalities and codes OUR files meet, not an atlas: a
  // missing country still sets nothing rather than a wrong code.
  chinoise: "CN",
  chine: "CN",
  chn: "CN",
  // IN ENGLISH TOO: a foreign passport writes the nationality in its own working
  // language. The 6836 one reads "CHINESE", not "chinoise" (2026-08-28).
  chinese: "CN",
  french: "FR",
  swiss: "CH",
  belgian: "BE",
  german: "DE",
  italian: "IT",
  spanish: "ES",
  portuguese: "PT",
  british: "GB",
  american: "US",
  canadian: "CA",
  brazilian: "BR",
  russian: "RU",
  ukrainian: "UA",
  polish: "PL",
  romanian: "RO",
  turkish: "TR",
  moroccan: "MA",
  algerian: "DZ",
  tunisian: "TN",
  suissesse: "CH",
  turque: "TR",
  turquie: "TR",
  tur: "TR",
  portugais: "PT",
  espagnol: "ES",
  italien: "IT",
  allemand: "DE",
  americaine: "US",
  "etats-unis": "US",
  usa: "US",
  canadienne: "CA",
  canada: "CA",
  can: "CA",
  bresilienne: "BR",
  bresil: "BR",
  bra: "BR",
  russe: "RU",
  russie: "RU",
  rus: "RU",
  ukrainienne: "UA",
  ukraine: "UA",
  ukr: "UA",
  polonaise: "PL",
  pologne: "PL",
  pol: "PL",
  roumaine: "RO",
  roumanie: "RO",
  rou: "RO",
  senegalaise: "SN",
  senegal: "SN",
  sen: "SN",
  ivoirienne: "CI",
  "cote d'ivoire": "CI",
  civ: "CI",
  camerounaise: "CM",
  cameroun: "CM",
  cmr: "CM",
  malgache: "MG",
  madagascar: "MG",
  mdg: "MG",
  mexicaine: "MX",
  mexique: "MX",
  mex: "MX",
  angolaise: "AO",
  angola: "AO",
  ago: "AO",
  luxembourgeoise: "LU",
  luxembourg: "LU",
  lux: "LU",
  neerlandaise: "NL",
  "pays-bas": "NL",
  nld: "NL",
  irlandaise: "IE",
  irlande: "IE",
  irl: "IE",
  // ADDED 2026-09-15: Monaco is a foreign state (code MC) whose postcodes
  // (98000 to 98099) look like French overseas ones. "MONACO (98000)" went out as
  // "FR" on the marriage data record. Monte-Carlo is a district of Monaco.
  monaco: "MC",
  monegasque: "MC",
  mco: "MC",
  "monte-carlo": "MC",
  "monte carlo": "MC",
};

/**
 * The sex, as MyNotary expects it, inferred from the title GP1 writes.
 *
 * GP1 enters "M", "Mme", "Mr", "Monsieur"... It is the only source when no ID
 * document was read for this owner, e.g. the co-owner whose document is on
 * THEIR GP1 record, not on the file.
 *
 * An unrecognized title sets nothing: "Madame" on a mandate signed by a man
 * is a visible mistake.
 */
export function sexFromTitle(value: string | null | undefined) {
  if (!value) return null;
  const t = value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ.]/g, "");
  if (/^(mme|madame|mlle|mademoiselle|mrs|ms|miss)$/.test(t)) return "femme";
  if (/^(m|mr|monsieur|mister)$/.test(t)) return "homme";
  return null;
}

/**
 * A country (or nationality) -> its two-letter ISO code.
 *
 * `codeBrut` (true by default): a two-letter value is taken as an already
 * formatted code ("FR" read on an ID document). A caller that splits a LABEL
 * into pieces must pass false (`marriageCountryCode`, 2026-09-15): a two-letter French
 * commune (Eu, Us, Ay, Gy) is not a country, and "US (95450)" turned a marriage
 * into one celebrated in the United States on the link data record.
 */
export function countryIsoAlpha2(value: string | null | undefined, options?: { codeBrut?: boolean }) {
  if (!value) return null;
  const raw = value.trim();
  // Already in the right format?
  if ((options?.codeBrut ?? true) && /^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();
  const key = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, ""); // diacritics
  return COUNTRY_CODES[key] ?? null;
}

/**
 * The date of a marriage (or another deed fact), as ISO.
 * "17 mai 1979", "1er mars 2019", "05/10/2012", "2012-10-05"; null for anything
 * not precise to the day ("en 1979", "mai 1979").
 *
 * It lives here (not in `lien-mariage.ts`, which calls it) because the
 * matrimonial regime needs it: "communauté légale" is only coded with the
 * marriage date (see `matrimonialRegimeCode`), and `lien-mariage.ts` already
 * imports this module.
 */
export function deedDateToIso(raw: string | null | undefined) {
  if (!raw) return null;
  const t = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const dmy = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const MONTHS: Record<string, string> = {
    JANVIER: "01",
    FEVRIER: "02",
    MARS: "03",
    AVRIL: "04",
    MAI: "05",
    JUIN: "06",
    JUILLET: "07",
    AOUT: "08",
    SEPTEMBRE: "09",
    OCTOBRE: "10",
    NOVEMBRE: "11",
    DECEMBRE: "12",
  };
  const letters = t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .trim()
    .match(/^(\d{1,2})\s*(?:ER)?\s+([A-Z]+)\s+(\d{4})$/);
  if (letters && MONTHS[letters[2]]) {
    return `${letters[3]}-${MONTHS[letters[2]]}-${letters[1].padStart(2, "0")}`;
  }
  return null;
}

/** What we keep from the energy performance diagnosis. */
export type DpeReading = {
  classeEnergie?: string | null;
  classeGes?: string | null;
  consommationEnergie?: number | null;
  emissionsGes?: number | null;
  /**
   * Is the DPE still VALID on the sending day? Computed by the caller from the
   * report date or its validity date (verdictValidite).
   *
   * AUDIT 2026-08-16 (blocking): the mandate declared "dpe_statut = a_jour" as
   * soon as a DPE was READ, ignoring validity: an old DPE that the project's own
   * screen calls expired went out "up to date". Null = validity unknown, and the
   * field is left to the manager: we never assert what we have not established.
   */
  valide?: boolean | null;
};

/**
 * Phone number in international format, the only one an e-signature service
 * can call.
 *
 * TESTED in preproduction on 2026-07-28 with five formats sent and read back:
 * all came out as "+33 6 12 34 56 78". Unlike nationality, MyNotary
 * normalizes numbers itself.
 *
 * We still normalize what we recognize, but pass through AS IS what we do not,
 * instead of dropping it: losing the signing number would be far worse than
 * sending an approximate form.
 */
export function internationalPhoneNumber(raw: string | null | undefined) {
  const t = (raw ?? "").trim();
  if (!t) return null;

  // Letters that only comment ("06... (portable)") are removed first: letters
  // STUCK TO THE NUMBER are what reveal a typo.
  let clean = t.replace(/\([^)]*\)/g, " ");

  // "OO 41 78 12 34 56 7": TWO CAPITAL O INSTEAD OF THE 00 PREFIX (GP1, co-owner
  // of file 6836, 2026-08-28). The function returned the string as is and
  // MyNotary got an impossible number.
  //
  // Two leading O followed by a country code can only be a double zero: that is
  // reading, not guessing. The fix stops at the prefix; an O in the MIDDLE stays
  // unknown, since a wrongly rebuilt number only fails on signing day.
  clean = clean.replace(/^\s*[Oo]{2}(?=\s*\d)/, "00");

  if (/[A-Za-z]/.test(clean)) return null;

  const digits = clean.replace(/[^\d+]/g, "");
  if (!/\d/.test(digits)) return null;

  // THE INTERNATIONAL PREFIX IS READ FIRST.
  //
  // The agency, 2026-08-28: the 6836 owner record showed "+33 04 12 23 34 4" while
  // GP1 has "00 41 22 33 44", a SWISS number. OUR code made it: without
  // punctuation, "0041223344" is ten digits starting with zero, so the French rule
  // caught it first and prefixed "+33".
  //
  // The leading double zero IS the international prefix: it is tested BEFORE
  // everything else, otherwise any short foreign number passes as French.
  if (/^00\d{6,14}$/.test(digits)) return `+${digits.slice(2)}`;
  if (/^\+\d{6,15}$/.test(digits)) return digits;
  // 0612345678 → +33612345678
  if (/^0\d{9}$/.test(digits)) return `+33${digits.slice(1)}`;
  // 33612345678 (prefix already there, without the +)
  if (/^33\d{9}$/.test(digits)) return `+${digits}`;
  return clean.replace(/\s+/g, " ").trim();
}

/**
 * Does this number look INCOMPLETE?
 *
 * It is FLAGGED, not fixed. Found on 2026-08-28 on file 6836: GP1 has
 * "00 41 22 33 44", a Swiss code followed by six digits where Swiss numbers
 * have nine. Nobody would notice before signing day: this phone gets the code.
 *
 * The threshold is low on purpose (eight digits after the country code): the
 * goal is spotting obvious truncation, not validating each numbering plan.
 */
export function phoneNumberLooksIncomplete(raw: string | null | undefined) {
  const normalized = internationalPhoneNumber(raw);
  if (!normalized) return false;
  const digits = normalized.replace(/\D/g, "");
  return digits.length > 0 && digits.length < 10;
}

/* ------------------------------------------------------------- PROPERTY record */

/** Lease types the file knows (`LeaseType`), to check a received value. */
export const KNOWN_LEASE_TYPES = ["nu", "meuble", "etudiant", "mobilite"] as const;

/**
 * "FURNISHED LETTING" IS ONLY INFERRED FROM A KNOWN LEASE TYPE (2026-09-16).
 * Until then `typeBail === "nu" ? "non" : "oui"` set `meublee_statut = oui`
 * (a FURNISHED mandate) for ANY unknown value. "nu" gives "non"; "meuble",
 * "etudiant" and "mobilite" give "oui"; any other value sets nothing (the send
 * reports it, see `unknownLeaseTypeValue`).
 */
export function furnishedStatusOfLeaseType(leaseType: unknown) {
  if (leaseType === "nu") return "non";
  if (leaseType === "meuble" || leaseType === "etudiant" || leaseType === "mobilite") return "oui";
  return null;
}

/** The received `typeBail` value when it is not a known lease type, else null. */
export function unknownLeaseTypeValue(leaseType: unknown) {
  if (leaseType === null || leaseType === undefined || leaseType === "") return null;
  // The received value is rendered like any untyped value of the module
  // (`answerValueAsText`): a string as is, an object as JSON. The manager reads what
  // arrived, not "[object Object]".
  const read = answerValueAsText(leaseType);
  const knownValues: ReadonlyArray<string> = KNOWN_LEASE_TYPES;
  return knownValues.includes(read) ? null : read;
}

/**
 * Property record. Diagnostics have hundreds of MyNotary fields; only what the
 * deed and the property tax reliably give is filled here.
 */
export function buildMynotaryPropertyRecord(
  deed: TitleDeedExtraction | null,
  tax?: PropertyTaxSummary | null,
  decisions?: Decisions | null,
  /** Energy performance diagnosis read, if uploaded. */
  dpe?: DpeReading | null,
  /** General common-part shares, as written in the deed. */
  deedShares?: string | null,
  /**
   * What the file holds OUTSIDE the deed (audit 2026-08-25): the tax number lives
   * on the tax "property information" sheet or in GP1, never on the property tax
   * notice; the floor is only in the charge statement lot label.
   */
  supplements?: {
    numeroFiscal?: string | null;
    etage?: string | null;
  } | null
) {
  const r: MynotaryAnswers = {};
  if (!deed) return r;

  setAnswer(r, "adresse", splitAddressLine(deed.adresse, deed.cp, deed.ville));

  // Tense zone: OUR table knows it. The field used to go out empty and the
  // MyNotary template then printed "not in a tense zone" by default (audit
  // 2026-08-25: the property's commune is tense, and fee caps were computed on the wrong
  // basis). Category 2 (tourist zone, tax effects only) and a commune missing
  // from the table answer "non": the official table lists ALL tense communes.
  // Without city or postcode, nothing is sent.
  if (deed.ville?.trim() && deed.cp?.trim()) {
    setAnswer(r, "zone_tendue", tightMarketZoneCategory(deed.ville, deed.cp) === 1 ? "oui" : "non");
  }

  // The dwelling floor, as the charge statement writes it.
  setAnswer(r, "etage", supplements?.etage ?? null);

  // Surface: MyNotary first requires declaring that it is known.
  //
  // PLAUSIBILITY BOUNDS (audit 2026-08-16): a surface under one m² (misread
  // decimal) or in the thousands of m² went out as is, and the surface is also
  // the basis of per-m² capped fees.
  // Out of bounds, NOTHING is sent; the manager sees the gap. 8 m² is the
  // decency threshold; 1000 m² does not exist for a managed dwelling lot.
  // `writtenNumber`, NOT `typeof === "number"`: the surface chosen in the
  // journey is the DIAGNOSIS one and arrives as a string (see `writtenNumber`).
  const surfaceRead = writtenNumber(deed.surface);
  const plausibleSurface = surfaceRead !== null && surfaceRead >= 8 && surfaceRead <= 1000;
  if (plausibleSurface) {
    setAnswer(r, "surface_habitable_connue", "oui");
    setAnswer(r, "surface_habitable", surfaceRead);
  }
  // NO SECOND SURFACE (the agency, 2026-08-16: the diagnosis one is enough). Carrez
  // measurement is not required for a letting: mesurage_carrez_superficie is no
  // longer sent.
  // The room count comes from the deed, else from the lot designation
  // ("Appartement T3"): the engine reading is unstable on this field, and it
  // drives lease type and decency, so it must not go out empty by chance.
  setAnswer(
    r,
    "nombre_piece",
    deed.pieces ?? mainRoomCountFromDesignation(splitDwellingAndAnnexLots(deed.lots, decisions?.lotsExclus).principal)
  );

  // THE CONDOMINIUM, carried by the property record AND by a linked record.
  //
  // The fields below describe the condominium ON THE PROPERTY, where the mandate
  // reads it. Since 2026-09-15 the send ALSO creates a
  // `RECORD__STRUCTURE__COPROPRIETE` record (see `buildCondominiumRecord`)
  // linked to the lot through the COPROPRIETE link.
  //
  // They do not conflict: the property record keeps its fields, the condominium
  // record carries the building and its managing agent. No role of the letting
  // operation accepts a condominium (tested 2026-07-29): the LINK from the lot
  // attaches it.
  // The main lot serves two blocks: its shares (below) and its designation
  // (further down). One lot sort for both.
  const { principal: primary } = splitDwellingAndAnnexLots(deed.lots, decisions?.lotsExclus);
  if (deed.copropriete) {
    setAnswer(r, "residence_statut", deed.coproprieteNom ? "oui" : "non");
    setAnswer(r, "residence_nom", deed.coproprieteNom ?? null);
    setAnswer(r, "numero_copropriete", deed.coproprieteImmatriculation ?? null);
    // The MAIN LOT shares first: the property record describes the dwelling, not
    // the sum of lots (each lot goes with ITS share, the garage on its own annex
    // record). The arbitrated scalar is only a fallback.
    setAnswer(r, "parties_communes_generales", (primary ? lotCommonPartShares(primary) : null) ?? deedShares ?? null);
  }

  // THE MAIN LOT, and only it.
  //
  // Fix of 2026-07-29: all lots used to be joined here ("lot number: 23, 61"),
  // merging the flat and the storage room in one record. Wrong: living area,
  // DPE and reference rent only apply to the dwelling. Annex lots have their own
  // record (see `buildAnnexLotRecord`).
  //
  // Lots UNCHECKED by the landlord are dropped up front (the agency, 2026-07-31).
  if (primary) {
    setAnswer(r, "numero_lot", primary.num);
    setAnswer(r, "designation", lotDesignation(primary));
  }

  // The energy performance diagnosis.
  if (dpe) {
    setAnswer(r, "dpe_details_statut", "oui");
    // Both labels are TEXT fields on their side: a readable line is built rather
    // than a bare number, meaningless on a printed mandate. (Comma-separated: never
    // an em dash in a value printed on the mandate, rule 27.)
    if (dpe.classeEnergie || dpe.consommationEnergie != null) {
      setAnswer(
        r,
        "dpe_consommation_energetique",
        [dpe.classeEnergie, dpe.consommationEnergie != null ? `${dpe.consommationEnergie} kWh/m²/an` : null]
          .filter(Boolean)
          .join(", ")
      );
    }
    if (dpe.classeGes || dpe.emissionsGes != null) {
      setAnswer(
        r,
        "dpe_emission_gaz",
        [dpe.classeGes, dpe.emissionsGes != null ? `${dpe.emissionsGes} kg CO2/m²/an` : null].filter(Boolean).join(", ")
      );
    }
    // "Is the dwelling 40 m² or less" IS ONLY ANSWERED WITH A READ SURFACE.
    // Audit 2026-08-16: without a surface, `undefined <= 40` was false and the
    // mandate asserted "non" without proof, the invented "no" this module forbids,
    // which changes the applicable DPE regime. Without a surface, the field stays empty.
    if (plausibleSurface) {
      // `surfaceRead`, never the raw `acte.surface`: the arbitrated surface is a
      // string and comparing it directly only works by conversion accident.
      setAnswer(r, "dpe_40_m2_statut", surfaceRead <= 40 ? "oui" : "non");
    }
  }

  // "Furnished letting", requested by their screen and left empty. We know it:
  // it is the lease type chosen by the landlord.
  {
    const furnished = furnishedStatusOfLeaseType(decisions?.typeBail);
    if (furnished) setAnswer(r, "meublee_statut", furnished);
  }

  // THE TAX NUMBER DOES NOT COME FROM THE PROPERTY TAX (audit 2026-08-25): the
  // notice only prints the TAXPAYER number, and the reading schema no longer
  // fills `taxe.identifiantFiscal`: that path was DEAD. The real PREMISES id
  // lives on the tax "property information" sheet (ficheBien.numeroFiscalLocal)
  // and in GP1 (identifiant_fiscal): it arrives through `complements`, the tax
  // being only a legacy fallback.
  setAnswer(r, "numero_fiscal", supplements?.numeroFiscal ?? tax?.identifiantFiscal ?? null);

  // Capped rent and letting permit (the agency, 2026-07-28).
  //
  // Both constraints DESCRIBE THE DWELLING, not the mandate, hence set here on
  // the property record. No document gives them; only the landlord or the town
  // hall knows, hence the declaration at upload then the manager's validation.
  if (decisions) {
    if (decisions.encadrementLoyerDeclare) {
      setAnswer(r, "zone_plafond_loyer", "oui");
      const cap = amount(decisions.encadrementLoyerPlafondM2);
      if (cap !== null && cap > 0) {
        setAnswer(r, "zone_loyer_reference", "oui");
        setAnswer(r, "zone_loyer_reference_montant", cap);
      }
    } else if (decisions.encadrementLoyerDeclare === false) {
      setAnswer(r, "zone_plafond_loyer", "non");
    }

    // "Zone d'habitat indigne (permis de louer)" is MyNotary's exact label for the
    // prior letting authorization.
    if (decisions.permisLouerDeclare) setAnswer(r, "indigne", "oui");
  }

  // The tax scheme is declared in TWO places at MyNotary: on the property record
  // (it describes the dwelling) and on the mandate (it binds the agent to caps).
  // Both come from the same landlord answer; leaving one empty would create a
  // contradiction in their file.
  if (decisions?.dispositifFiscal !== null && decisions?.dispositifFiscal !== undefined) {
    setAnswer(r, "avantage_fiscal_statut", decisions.dispositifFiscal ? "oui" : "non");
    if (decisions.dispositifFiscal) {
      setAnswer(
        r,
        "avantage_fiscal_dispositif",
        rentalTaxSchemeDescriptionForMyNotary(decisions.dispositifFiscalCle, decisions.dispositifFiscalLequel)
      );
    }
  }

  return r;
}

/* --------------------------------------------------- PERSON record (landlord) */

/**
 * Landlord record.
 *
 * The deed gives the "legal" civil status (birth name, profession, regime);
 * the ID card the verified identity data; the RIB sometimes the real postal
 * address. They are crossed in that order of trust: for identity, the ID
 * document wins over the deed, which may be twenty years old.
 */
/**
 * "Marié(e)", "Mariée sous le régime de la séparation de biens..." -> the code
 * of MyNotary's `situation_maritale` list. Null if the statement is not
 * recognized: a closed list SILENTLY drops an unknown value (trap no. 1 of
 * 07-28), so better send nothing and see it.
 *
 * AUDIT 2026-08-25: this field was mapped NOWHERE although the deed, GP1 and
 * the passport all answered it. Empty at MyNotary, the template printed
 * "Célibataire": the mandate contradicted all three sources.
 */
export function mynotaryMaritalStatusCode(statement: string | null | undefined) {
  if (!statement || !statement.trim()) return null;
  const t = statement.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // A CONTRADICTORY BLOCK ("Célibataire. Mariée à ...") SETS NOTHING (decision 14,
  // 2026-09-15). The "married" pattern used to be tested before "single" and the
  // record went out married. The regime reader (`readMatrimonialRegime`) reports
  // the contradiction; here, no status.
  const married = /\bmarie/.test(t) || /\bepou(x|se)\b/.test(t);
  if (married && /celibataire/.test(t)) return null;
  // A STATED REMARRIAGE IS A MARRIAGE (2026-09-16). The usual notarial wording
  // "Veuve en premières noces de Monsieur A, épouse en secondes noces de
  // Monsieur B" (or "Divorcée ..., remariée ...") was read widowed / divorced
  // because those patterns were tested before "married": the couple with B was
  // dropped and the record went out widowed. Widowhood or divorce "en premières
  // noces" followed by a stated remarriage = married. "Non remariée" means what it says.
  const remarried = /\bremari/.test(t) && !/\bnon\s+remari/.test(t);
  const secondMarriage =
    /(?:epou(?:x|se)|marie\S*)\s+en\s+(?:secondes?|deuxiemes?|troisiemes?|nouvelles?|\d+(?:e|emes?))\s+noces/.test(t);
  if (remarried || secondMarriage) return "marie";
  if (/instance\s+de\s+divorce/.test(t)) return "divorce_instance";
  if (/divorc/.test(t)) return "divorce";
  // A NEGATED PACS IS NOT A PACS (2026-09-16). The usual wording "Célibataire,
  // non lié(e) par un PACS" ("non pacsé(e)", "sans PACS", ...) was read as pacsed:
  // the record went out `situation_maritale = pacse` and `regime_matrimonial =
  // pacs`, against the deed. The NEGATED mention is removed from the statement
  // before reading the rest; "pacsed" is only returned on what remains.
  // (Plural and feminine in parentheses are written as is by notaries; `\S*`
  // covers them.)
  const withoutPacsNegation = t
    .replace(/\bnon\s+li\S*\s+par\s+(?:un\s+)?(?:pacs\S*|pacte\s+civil\s+de\s+solidarite)/g, " ")
    .replace(/\bnon\s+pacs\S*/g, " ")
    .replace(/\bsans\s+(?:pacs\S*|pacte\s+civil\s+de\s+solidarite)/g, " ")
    .replace(
      /\b(?:n['’]?\s*ayant|n['’]?\s*a)\s+(?:pas\s+)?conclu\s+(?:de\s+|aucun\s+)?(?:pacs\S*|pacte\s+civil\s+de\s+solidarite)/g,
      " "
    );
  if (/\bpacs|pacte\s+civil\s+de\s+solidarite/.test(withoutPacsNegation)) return "pacse";
  if (/veu(f|ve)/.test(t)) return "veuf";
  if (married) return "marie";
  if (/celibataire/.test(t)) return "celibataire";
  return null;
}

/**
 * DOES THE DEED STATE THIS HOLDER AS SOMETHING OTHER THAN MARRIED? ONE SINGLE
 * GUARD (2026-09-15).
 *
 * Single, widowed, divorced, divorcing, pacsed: a status STATED by the deed
 * that differs from married. Such a holder joins no couple (screen, GP1,
 * names), gets no used name inferred from another holder (rule 32), and no
 * spouse from GP1. A silent deed says nothing: false.
 *
 * Until the evening of 2026-09-15 the guard only knew "single". Replayed on
 * the real reader: a mother "Veuve de Monsieur Jean MARTIN, non remariée" in
 * joint ownership with her son Paul MARTIN was paired by names, her record
 * went out "married to Paul MARTIN" and a MARRIAGE link mother -> son reached
 * the notary. Same hole for a divorced mother and her daughter of the same name.
 */
export function notMarriedPerDeed(maritalStatus: string | null | undefined) {
  const code = mynotaryMaritalStatusCode(maritalStatus);
  return code !== null && code !== "marie";
}

/**
 * THE MATRIMONIAL REGIME: ONE SINGLE READER (rule 13 bis), DECISION 14 OF
 * 2026-09-15 (note `scratchpad/regime/note-decision-regime-matrimonial.md`,
 * sections 2 and 5).
 *
 * Grounds: Civil Code art. 1400 (the same regime arises "failing a contract or
 * by simple declaration"), art. 1497 (a contract may adjust it under the same
 * name), law 65-570 art. 9 and 10 (pivot of 1 February 1966: before it, the
 * legal regime without contract was community of MOVABLES and acquests),
 * art. 1397 (regime change), art. 76 8° (the MARRIAGE CERTIFICATE says whether
 * there is a contract). A WRONG regime is worse than a missing one.
 *
 * Three states for the contract: yes / no / unstated; "no" and "yes" only on
 * an EXPRESS mention of the deed, never inferred from the regime name. The
 * pivot date is 1966-02-01 and the marriage date comes from the deed
 * (`mariageDate`), never elsewhere.
 *
 * The output serves BOTH records: the person record code (`regime_matrimonial`,
 * and `regime_matrimonial_autre` for foreign law) and the marriage link data
 * record questions (`lien-mariage.ts`).
 *
 * "COMMUNAUTÉ RÉDUITE AUX ACQUÊTS" IS NOT NECESSARILY A CONTRACT (measured
 * 2026-09-15 on file 6141): it is ALSO the LEGAL regime since 1 February 1966.
 * The 6141 deed only states the regime; both spouses went out with
 * `contrat_reduite_acquets`, a claim no document makes. "Communauté d'acquêts"
 * is the usual shorthand of the same regime.
 *
 * A FOREIGN-LAW REGIME NEVER GOES OUT UNDER A FRENCH CODE (2026-09-15): "régime
 * légal suisse de la participation aux acquêts" (6836) went out
 * `participation_acquets`. A Swiss regime is not the French one: `autre` + the
 * wording as written, and `regime_matrimonial_etranger` as text on the link.
 *
 * THE SECOND ANGLE: the whole appearance sentence. Files 6141, 6312 and 6029
 * spell the full legal regime sentence while the engine kept only the short
 * form. When `citationAcquereur` carries the marriage sentence, it is read
 * (computed on display, no new spend): it is the document, the status is only
 * its summary. For 6094, the summary word "communauté" is NOT in the document:
 * it is no longer sent.
 */
const FIRST_DAY_OF_1966_LEGAL_REGIME = "1966-02-01";

/** The appearance describes several marriages and none can be attributed to this principal. */
const AMBIGUOUS_APPEARANCE_RESERVATION = (n: number) =>
  `la comparution de l'acte nomme plusieurs mariages (${n} phrases) sans que celui de ce mandant s'y distingue : à lire sur la pièce`;

/** The family of a matrimonial regime, as the deed names it. */
export type MatrimonialRegimeFamily =
  /** "communauté (de biens) réduite aux acquêts", "communauté d'acquêts". */
  | "reduite-acquets"
  /** "communauté de meubles et acquêts" (the pre-1966 legal regime). */
  | "meubles-acquets"
  /** "communauté légale" alone: the marriage date says which one. */
  | "communaute-legale"
  /** "communauté" alone. */
  | "communaute"
  | "universelle"
  | "separation"
  | "participation"
  | "societe-acquets"
  | "pacs";

/** What the deed says about a notarial agreement (marriage contract, regime change). */
export type NotarialAgreement = {
  notaire: string | null;
  ville: string | null;
  /** ISO format. */
  date: string | null;
};

/** What the single matrimonial regime reader returns. */
export type MatrimonialRegimeReading = {
  /** The retained statement: the deed status, or the whole appearance sentence (second angle). */
  enonce: string;
  origine: "statut" | "citation";
  famille: MatrimonialRegimeFamily | null;
  /** The foreign law named by the deed ("suisse", "catalan"), null for French law. */
  droitEtranger: string | null;
  /** "régime légal" / "communauté légale" is written. */
  legal: boolean;
  /** The marriage contract: on EXPRESS mention only, never inferred from the regime name. */
  contrat: "oui" | "non" | null;
  /** The named contract ("reçu par Maître X, notaire à Y, le D"): what the deed says of it. */
  contratNomme: NotarialAgreement | null;
  /** The "change" part: "sans modification depuis" -> no; a named change deed -> yes; nothing -> null. */
  changement: "oui" | "non" | null;
  changementNomme: NotarialAgreement | null;
  /** The appearance contradicts itself ("Célibataire. Mariée à ..."). */
  contradiction: boolean;
  /** The marriage date (ISO) used, or null. */
  dateMariage: string | null;
  /** The code of the person record `regime_matrimonial` list, or null (nothing set). */
  code: string | null;
  /** The `regime_matrimonial_autre` text when the code is "autre" (foreign law). */
  codeAutre: string | null;
  /** Why nothing is set on the record although the deed states a regime (null when the code is set, or without regime). */
  reserve: string | null;
  /** What is added when the code is set (unknown date, unstated change, foreign law, regime origin). */
  precision: string | null;
};

/** Accent-free, lower case: the form the patterns read. */
function normalizeStatement(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * The same string, accent-free and lower case, KEEPING ITS LENGTH: an index
 * found in the copy holds in the original (a character whose simple form does
 * not fit in one character becomes "?").
 */
function alignedCopy(t: string) {
  let r = "";
  for (const c of t) {
    const s = c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    r += s.length === 1 ? s : "?".repeat(c.length);
  }
  return r;
}

/**
 * Words naming a foreign law when they follow "régime", "régime légal",
 * "de droit", "loi": nationalities and countries of the country table (except
 * France), and regions whose civil law has its own regimes (Catalonia, the
 * Balearic Islands: "régime légal catalan"). Three-letter codes ("che", "ita")
 * are left out: they are not written in an appearance.
 */
const FOREIGN_LAW_WORDS: string[] = [
  ...Object.keys(COUNTRY_CODES).filter((key) => COUNTRY_CODES[key] !== "FR" && key.length > 3),
  "etranger",
  "etrangere",
  "baleares",
  "catalan",
  "catalane",
  "catalogne",
];
const FOREIGN_LAW_PATTERN = new RegExp(
  `(?:\\bregime\\s+(?:matrimonial\\s+)?(?:legal\\s+)?(?:de\\s+droit\\s+|du\\s+droit\\s+|de\\s+la\\s+loi\\s+|selon\\s+(?:le\\s+droit|la\\s+loi)\\s+)?(?:des\\s+|du\\s+|de\\s+la\\s+|de\\s+l['’]|d['’])?|\\b(?:droit|loi)\\s+)(${FOREIGN_LAW_WORDS.map((m) => m.replace(/[-\s]/g, "[\\s-]")).join("|")})\\b`
);

/** A person whose marriage the appearance may state: the principal, their spouse. */
export type NamedSpouse = { prenom?: string | null; nom?: string | null; nomUsage?: string | null };

/** Words preceding a surname without being a given name: titles, mentions, links. */
const WORDS_BEFORE_A_NAME = new Set([
  "MONSIEUR",
  "MADAME",
  "MADEMOISELLE",
  "MR",
  "MME",
  "MLLE",
  "M",
  "ET",
  "DE",
  "DAME",
  "SIEUR",
  "LADITE",
  "LEDIT",
  "NEE",
  "NE",
  "EPOUSE",
  "EPOUX",
  "VEUVE",
  "VEUF",
  "DIVORCEE",
  "DIVORCE",
]);

/**
 * Does this appearance segment NAME this spouse? Their surname (or used name)
 * appears whole, word for word, and the preceding word is one of their given
 * names, a title or a mention ("Madame Anne MARTIN" does not name Paul
 * MARTIN). Without a known given name, the surname is enough.
 */
function segmentNamesSpouse(segment: string, e: NamedSpouse) {
  return statementNamesPerson(segment, e);
}

/**
 * Does this STATEMENT (an appearance sentence, a holder's marital status)
 * name this person? The `segmentNamesSpouse` rule, exported on 2026-09-16 for
 * the couple: when GP1 names ANOTHER spouse than the co-principal paired by
 * names, only a deed naming the spouse itself keeps the declaration.
 */
export function statementNamesPerson(statement: string | null | undefined, e: NamedSpouse) {
  const segment = (statement ?? "").trim();
  if (!segment) return false;
  const words = nameWords(segment);
  const givenNames = new Set(nameWords(e.prenom));
  for (const raw of [e.nom, e.nomUsage]) {
    const surnameWords = nameWords(raw);
    if (!surnameWords.length) continue;
    for (let i = 0; i + surnameWords.length <= words.length; i++) {
      if (!surnameWords.every((m, k) => words[i + k] === m)) continue;
      const before = i > 0 ? words[i - 1] : null;
      if (before === null || WORDS_BEFORE_A_NAME.has(before) || givenNames.size === 0 || givenNames.has(before)) return true;
    }
  }
  return false;
}

/**
 * Does this statement NAME someone as spouse? A title followed by a name
 * ("Mariée à Monsieur Jean MARTIN"), or "épou(x|se) de X" / "conjoint(e) de X"
 * without title. It does not say WHO: `statementNamesPerson` does for a given
 * person.
 *
 * Written on 2026-09-16 for the "by names" couple: a mother "Mariée à
 * Monsieur Jean MARTIN" co-owning with her son Paul MARTIN was married to him.
 * "Marié(e) à défaut de contrat", "mariés à PARIS" name nobody: only the title
 * and "époux de" count (an uppercase city is not a spouse).
 */
export function statementNamesASpouse(statement: string | null | undefined) {
  return spouseNamedInStatement(statement) !== null;
}

/**
 * THE SPOUSE THIS STATEMENT NAMES, as written ("Mariée à Monsieur Jean MARTIN,
 * en secondes noces" -> "Monsieur Jean MARTIN"), or null when it names nobody
 * (the `statementNamesASpouse` rule derives from it).
 *
 * Written on 2026-09-16 (rule 0 ter: whatever a document carries is taken):
 * the record went out `situation_maritale = marie` with an EMPTY `nom_conjoint`
 * and the mandate printed "mariée à ______". The name stops at punctuation or
 * a conjunction, title included: what a source says is not cut.
 */
export function spouseNamedInStatement(statement: string | null | undefined) {
  const raw = (statement ?? "").trim();
  if (!raw) return null;
  const t = alignedCopy(raw);
  const byTitle = /(?:^|[\s,;(])((?:monsieur|madame|mademoiselle|mr|mme|mlle|m)\.?\s+[a-z][^,;.()]*)/.exec(t);
  const bySpouseOf =
    /\b(?:epou(?:x|se|ses)|conjointe?)\s+(?:de|d['’])\s*(?!(?:nationalite|droit|loi|la|le|les|ce|cette|son|sa|ses|leur|leurs|feue?)\b)([a-z][^,;.()]*)/.exec(
      t
    );
  const m = byTitle ?? bySpouseOf;
  if (!m || m.index < 0) return null;
  const start = m.index + m[0].length - m[1].length;
  const surname = raw
    .slice(start, start + m[1].length)
    // The word opening the rest of the statement ("et Madame ...", "sous le
    // régime ...", "née ...", "demeurant ...") is not the name.
    .replace(/\s+(?:et|sous|selon|suivant|sans|en|ne|nee|né|née|a|à|demeurant|domicilie|domicilié)\s.*$/i, "")
    .trim();
  return surname || null;
}

/**
 * The BROAD family of a read regime, to compare two regimes: "communauté
 * légale", "communauté réduite aux acquêts" and "communauté" alone name the
 * same regime (art. 1400); a foreign law compares by the named law. Null when
 * the reader found neither family nor foreign law. ONE place (rule 13 bis):
 * the mandate regime against GP1, and the couple.
 */
export function regimeBroadFamily(read: Pick<MatrimonialRegimeReading, "famille" | "droitEtranger">) {
  if (read.droitEtranger) return `etranger:${alignedCopy(read.droitEtranger)}`;
  const family = read.famille;
  if (family === "communaute-legale" || family === "reduite-acquets" || family === "communaute") return "communaute";
  return family;
}

/**
 * The regime wording as the statement writes it, from its opening word
 * ("régime de la séparation de biens pure et simple"); the whole statement
 * when no word opens it.
 */
export function regimeWordingFromStatement(statement: string | null | undefined) {
  const raw = (statement ?? "").trim();
  if (!raw) return null;
  const aligned = alignedCopy(raw);
  const since = aligned.search(
    /\bregime\b|\bcommunaute\b|\bseparation\s+de\s+biens?\b|\bparticipation\s+aux\s+acquets\b|\bsociete\s+d['’]?\s*acquets\b|\bpacs\b/
  );
  const value = (since >= 0 ? raw.slice(since) : raw).trim();
  return value || null;
}

/** Does this segment NAME a matrimonial regime: a regime family spelled out? */
function namesRegimeFamily(normalizedSegment: string) {
  return /reduite\s+aux\s+acquets|communaute\s+d['’]?\s*acquets|separation\s+de\s+biens?|participation\s+aux\s+acquets|societe\s+d['’]?\s*acquets|communaute\s+universelle|communaute\s+legale|meubles\s+et\s+(?:d['’]?\s*)?acquets/.test(
    normalizedSegment
  );
}

/**
 * Does this segment EXPRESSLY name a matrimonial regime? A family spelled out,
 * a "régime matrimonial" / "régime légal", a named foreign law, or a PACS.
 *
 * NEVER "communauté" or "régime" ALONE (2026-09-16): "pour le compte de leur
 * communauté" (6718) is an ACQUISITION clause, and "régime de la copropriété",
 * "régime de la TVA immobilière" are about something else than marriage.
 */
// (Renamed `segmentNamesRegime` at the 2026-09-21 review: it shared its name
// with the exported `namesMatrimonialRegime` of besoins-mandat.ts, which says
// what the send would keep; here, whether this normalized segment names a
// regime. Same result.)
function segmentNamesRegime(normalizedSegment: string) {
  if (namesRegimeFamily(normalizedSegment)) return true;
  if (/\bpacs\b/.test(normalizedSegment)) return true;
  if (!/\bregime\b/.test(normalizedSegment)) return false;
  if (/regime\s+(?:matrimonial|legal)\b/.test(normalizedSegment)) return true;
  return FOREIGN_LAW_PATTERN.test(normalizedSegment);
}

/**
 * Does this segment talk about someone's marriage: a named regime, or a
 * marriage contract ("sans avoir fait précéder leur union d'un contrat de
 * mariage", 6094)? "Marié." alone teaches nothing.
 */
function mentionsMarriage(normalizedSegment: string) {
  if (segmentNamesRegime(normalizedSegment)) return true;
  return /\bcontrat\b/.test(normalizedSegment) && /\bmari|\bepou|\bunion\b/.test(normalizedSegment);
}

/** An acquisition clause "pour le compte de leur communauté": it does not name the regime, but says there is one. */
function acquiresForCommunity(normalizedSegment: string) {
  return /pour\s+le\s+compte\s+de\s+(?:leur|la)\s+communaute/.test(normalizedSegment);
}

/**
 * The appearance segments: sentences, themselves cut BEFORE each title that
 * opens another person's appearance ("..., célibataire, et Madame Anne MARTIN,
 * ..."), unless the title names the spouse within the person's block
 * ("époux de Madame Elena ...", 6094).
 */
function appearanceSegments(citation: string) {
  const sentences = citation
    .split(/(?<=[.;])\s+(?![a-zàâäçéèêëîïôöûùüÿ])/)
    .map((p) => p.trim())
    .filter(Boolean);
  const segments: string[] = [];
  for (const sentence of sentences) {
    const aligned = alignedCopy(sentence);
    const cuts: number[] = [];
    const pattern = /(^|\s)(monsieur|madame|mademoiselle|mr\.?|mme\.?|mlle\.?)\s+(?=[a-z])/g;
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(aligned)) !== null) {
      const start = m.index + m[1].length;
      if (start === 0) continue;
      const before = aligned.slice(0, start).trimEnd();
      if (/(?:epoux|epouse|veuve|veuf|conjointe?|mariee?s?)\s+(?:de|d['’]|avec)$|\bavec$/.test(before)) continue;
      cuts.push(start);
    }
    let since = 0;
    for (const c of cuts) {
      const seg = sentence.slice(since, c).trim();
      if (seg) segments.push(seg);
      since = c;
    }
    const last = sentence.slice(since).trim();
    if (last) segments.push(last);
  }
  return segments;
}

/**
 * THE MARITAL STATUS THE DEED'S APPEARANCE CLAUSE STATES FOR THIS HOLDER, as a screen label (« Célibataire »,
 * « Marié(e) », « Pacsé(e) », « Divorcé(e) », « Veuf ou veuve »), or null.
 *
 * File 3313 (10/12/2026): the clause reads « Madame Mélanie Marie Simone GODIN, [...] Née à TOULON [...].
 * Célibataire. » while the reading left the holder's `statutMatrimonial` empty, and the record went out without a
 * marital status although the deed states one.
 *
 * The clause is cut into appearance segments (`appearanceSegments`). A segment belongs to this holder when it names
 * them, or follows one that does with no title opening someone else's appearance in between. The holder's own names
 * are taken out before the status is read: « Marie », a first name, is not « mariée ». The segments of this holder
 * that state a status must all give the same one: none, or two different ones, give null.
 */
export function maritalStatusInDeedQuote(citation: string | null | undefined, holder: NamedSpouse) {
  if (!citation?.trim() || !(nameWords(holder.nom).length || nameWords(holder.nomUsage).length)) return null;
  const OPENS = /(?:^|\s)(?:monsieur|madame|mademoiselle|mr\.?|mme\.?|mlle\.?)\s+[a-z]/;
  const ownNames = new Set([holder.prenom, holder.nom, holder.nomUsage].flatMap((n) => nameWords(n)));
  const withoutOwnNames = (seg: string) =>
    normalizeStatement(seg)
      .split(/([^a-z0-9]+)/)
      .map((w) => (ownNames.has(w.toUpperCase()) ? " " : w))
      .join("");
  let mine = false;
  const codes = new Set<string>();
  for (const seg of appearanceSegments(citation)) {
    if (statementNamesPerson(seg, holder)) mine = true;
    else if (OPENS.test(alignedCopy(seg))) mine = false;
    const code = mine ? mynotaryMaritalStatusCode(withoutOwnNames(seg)) : null;
    if (code) codes.add(code);
  }
  const [code] = codes;
  return codes.size === 1 && code ? (CONFIRMED_MARITAL_LABELS[code] ?? null) : null;
}

/**
 * The appearance sentence about THIS principal's marriage (second angle),
 * when `citation` carries it.
 *
 * IT MUST NAME THEM (2026-09-15). The first sentence about a regime or a
 * contract used to be taken regardless of whom it described: a holder with a
 * bare "Marié(e)" status got another buyer's regime and contract (siblings each
 * married on their own side, very common).
 *
 * A segment (see `appearanceSegments`) is attributed to this principal if it
 * names them or their spouse (`spouse`), or follows a segment that does without
 * another title opening someone else's appearance in between. Among attributed
 * segments about marriage: the one of the same regime family as the status,
 * else the single candidate. Without a known name, nothing is attributed.
 */
function marriageSentenceInQuote(
  citation: string,
  statusFamily: MatrimonialRegimeFamily | null,
  spouse: NamedSpouse[],
  /**
   * The principal's status is SILENT: only a sentence expressly naming a
   * matrimonial regime counts; a marriage contract alone is not enough.
   */
  requiresRegime = false
) {
  const segments = appearanceSegments(citation);
  const named = spouse.filter((e) => nameWords(e.nom).length || nameWords(e.nomUsage).length);
  const OPENS = /(?:^|\s)(?:monsieur|madame|mademoiselle|mr\.?|mme\.?|mlle\.?)\s+[a-z]/;
  let current: "moi" | "autre" | null = null;
  const attributed: string[] = [];
  let unattributed = 0;
  let communityAcquisition = false;
  for (const seg of segments) {
    const n = normalizeStatement(seg);
    const me = named.some((e) => segmentNamesSpouse(seg, e));
    if (me) current = "moi";
    else if (OPENS.test(alignedCopy(seg))) current = "autre";
    // An acquisition clause "pour le compte de leur communauté" in this
    // principal's block: it does not name the regime (reported separately).
    if (current === "moi" && acquiresForCommunity(n)) communityAcquisition = true;
    if (!(requiresRegime ? segmentNamesRegime(n) : mentionsMarriage(n))) continue;
    if (current === "moi") attributed.push(seg);
    else unattributed++;
  }
  const key: Partial<Record<MatrimonialRegimeFamily, RegExp>> = {
    "reduite-acquets": /reduite\s+aux\s+acquets|communaute\s+d['’]?\s*acquets/,
    "meubles-acquets": /meubles\s+et\s+(?:d['’]?\s*)?acquets/,
    "communaute-legale": /communaute\s+legale/,
    communaute: /communaute/,
    universelle: /communaute\s+universelle/,
    separation: /separation\s+de\s+biens?/,
    participation: /participation\s+aux\s+acquets/,
    "societe-acquets": /societe\s+d['’]?\s*acquets/,
    pacs: /\bpacs\b/,
  };
  const pattern = statusFamily ? key[statusFamily] : undefined;
  if (pattern) {
    const candidate = attributed.find((p) => pattern.test(normalizeStatement(p)));
    if (candidate)
      return { phrase: candidate, mariagesNonAttribues: unattributed, acquisitionPourLaCommunaute: communityAcquisition };
  }
  return {
    phrase: attributed.length === 1 ? attributed[0] : null,
    mariagesNonAttribues: unattributed,
    acquisitionPourLaCommunaute: communityAcquisition,
  };
}

/** A named notarial agreement: "reçu par Maître X, notaire à Y, le D". */
function namedAgreement(fragment: string) {
  const m = fragment.match(
    /re[cç]u\s+par\s+(?:ma[iî]tre|me\.?)\s+([^,]+?)\s*,?\s*notaire\s+(?:a|à)\s+([^,]+?)\s*,\s*le\s+(\d{1,2}(?:er)?\s+[^\s,;.]+\s+\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/i
  );
  if (!m) return null;
  return {
    notaire: m[1].trim() || null,
    ville: m[2].trim() || null,
    date: deedDateToIso(m[3].trim()),
  };
}

/**
 * The matrimonial regime as the deed states it, read once: family, law,
 * contract, change, person record code, and what we tell the manager.
 * `dateMariageISO` is the deed date (ISO or as written: `deedDateToIso` reads it);
 * `citation` is the deed appearance, second angle when the status is the short form.
 */
export function readMatrimonialRegime(
  statusStatement: string | null | undefined,
  options?: {
    dateMariageISO?: string | null;
    citation?: string | null;
    /**
     * People whose marriage the appearance may state: the principal and, in a
     * couple, their spouse. Without them the appearance is not read (a marriage
     * sentence is only attributed to whom it names).
     */
    epoux?: Array<NamedSpouse | null | undefined> | null;
  }
) {
  const empty: MatrimonialRegimeReading = {
    enonce: "",
    origine: "statut",
    famille: null,
    droitEtranger: null,
    legal: false,
    contrat: null,
    contratNomme: null,
    changement: null,
    changementNomme: null,
    contradiction: false,
    dateMariage: deedDateToIso(options?.dateMariageISO),
    code: null,
    codeAutre: null,
    reserve: null,
    precision: null,
  };
  const status = (statusStatement ?? "").trim();
  const citation = (options?.citation ?? "").trim();
  if (!status && !citation) return empty;

  const familyOf = (t: string) => {
    if (/separation\s+de\s+biens?/.test(t)) return "separation";
    if (/communaute\s+universelle/.test(t)) return "universelle";
    if (/participation\s+aux\s+acquets/.test(t)) return "participation";
    if (/societe\s+d['’]?\s*acquets/.test(t)) return "societe-acquets";
    if (/reduite\s+aux\s+acquets|communaute\s+d['’]?\s*acquets/.test(t)) return "reduite-acquets";
    if (/meubles\s+et\s+(?:d['’]?\s*)?acquets/.test(t)) return "meubles-acquets";
    if (/communaute\s+legale/.test(t)) return "communaute-legale";
    if (/\bcommunaute\b/.test(t)) return "communaute";
    // PACS is only read by the status reader (never on the word alone:
    // "Célibataire, non lié(e) par un PACS" is not a PACS, 2026-09-16).
    if (/\bpacs\b/.test(t) && mynotaryMaritalStatusCode(t) === "pacse") return "pacs";
    return null;
  };

  // The retained statement: the status, or the appearance sentence (second
  // angle) when the status is married or names a regime and the appearance
  // carries the marriage sentence.
  //
  // ON A SILENT STATUS, ONLY A SENTENCE EXPRESSLY NAMING A REGIME COUNTS
  // (2026-09-16): "pour le compte de leur communauté" (an acquisition clause,
  // 6718) used to become the regime statement.
  let statement = status;
  let origin: MatrimonialRegimeReading["origine"] = "statut";
  const statusFamily = familyOf(normalizeStatement(status));
  const statusMentionsMarriage = statusFamily !== null || mynotaryMaritalStatusCode(status) === "marie";
  /** Marriage sentences in the appearance that could not be attributed to this principal. */
  let unattributedMarriages = 0;
  /** This principal's appearance says they acquire "pour le compte de leur communauté", without naming the regime. */
  let communityAcquisition = false;
  const spouse = (options?.epoux ?? []).filter((e) => !!e);
  if (citation && (statusMentionsMarriage || !status)) {
    const read = marriageSentenceInQuote(citation, statusFamily, spouse, !status);
    unattributedMarriages = read.mariagesNonAttribues;
    communityAcquisition = read.acquisitionPourLaCommunaute;
    if (read.phrase) {
      const sentence = read.phrase;
      // From the word opening the marriage civil status, so as not to keep the
      // start of a sentence about something else (the lot, the profession).
      const aligned = alignedCopy(sentence);
      const departure = aligned.search(/\bmari(?:e|es|ee|ees)?\b|\bepou(?:x|se|ses)\b|\bsoumis(?:e|es)?\b|\bregime\b/);
      statement = departure > 0 ? sentence.slice(departure).trim() : sentence;
      origin = "citation";
    }
  }
  const COMMUNITY_ACQUISITION_RESERVATION =
    "une acquisition « pour le compte de leur communauté » sans nommer le régime (communauté légale, réduite aux acquêts ou universelle : la copie intégrale de l'acte de mariage ou le livret de famille le dit)";
  if (!statement) {
    if (unattributedMarriages >= 2) {
      return { ...empty, reserve: AMBIGUOUS_APPEARANCE_RESERVATION(unattributedMarriages) };
    }
    if (communityAcquisition) {
      return { ...empty, reserve: COMMUNITY_ACQUISITION_RESERVATION };
    }
    return empty;
  }

  // The aligned copy serves patterns AND indexes: an index found in the copy
  // holds in the original statement.
  const t = alignedCopy(statement);
  const family = familyOf(t);
  const foreignLaw = t.match(FOREIGN_LAW_PATTERN)?.[1]?.replace(/\s+/g, " ") ?? null;
  const legal = /\blegal(?:e)?\b/.test(t);
  // THE CONTRACT: "NO" ON ANY NEGATION, "YES" ON A POSITIVE PATTERN ONLY, NEVER
  // ON THE WORD "CONTRAT" ALONE (2026-09-15). The mere word used to count as an
  // express mention: any wording NEGATING the contract without "à défaut de
  // contrat" or "sans contrat" went out `contrat_reduite_acquets` on the record
  // and `contrat_mariage = oui` on the link, against the deed (decision 14: "no"
  // and "yes" only on EXPRESS mention, never inferred).
  const withoutContract =
    /(?:a|à)\s+defaut\s+de\s+contrat|sans\s+contrat|sans\s+avoir\s+fait\s+preceder\s+leur\s+union|n['’]?\s*ayant\s+pas\s+fait\s+preceder|(?:en\s+)?l['’]?\s*absence\s+de\s+contrat|aucun\s+contrat|n['’]?\s*ayant\s+(?:pas\s+)?(?:conclu|signe|passe|etabli)\s+(?:de\s+|aucun\s+)?contrat|faute\s+de\s+contrat|pas\s+de\s+contrat|sans\s+que\s+ce\s+regime\s+(?:n['’]?\s*)?ait\s+fait\s+l['’]?\s*objet\s+d['’]?\s*un\s+contrat|non\s+precede[es]?\s+d['’]?\s*un\s+contrat/.test(
      t
    );
  const withContract =
    !withoutContract &&
    /aux\s+termes\s+(?:de\s+leur|du|d['’]?\s*un|d['’]?\s*une|de\s+son|de\s+ce)\s+contrat|par\s+contrat\s+de\s+mariage|suivant\s+(?:leur\s+)?contrat|selon\s+(?:leur\s+)?contrat|en\s+vertu\s+d['’]?\s*(?:un|e)?\s*(?:leur\s+)?contrat|contrat\s+de\s+mariage\s+(?:recu|passe|etabli|dresse)\s+(?:par|devant)|apres\s+contrat\s+de\s+mariage|avec\s+contrat\s+de\s+mariage|precede[es]?\s+d['’]?\s*un\s+contrat/.test(
      t
    );
  const contractRead: MatrimonialRegimeReading["contrat"] = withoutContract ? "non" : withContract ? "oui" : null;
  // The "change" part: never "no" unless the deed writes it ("sans
  // modification depuis", "n'a subi aucune modification ...", ...).
  const changeNo =
    /sans\s+modification|sans\s+(?:aucun\s+)?changement|aucune\s+modification|pas\s+fait\s+l['’]?\s*objet\s+d(?:e|['’]\s*une)\s+modification|sans\s+que\s+ce\s+regime\s+(?:matrimonial\s+)?ait\s+ete\s+modifie|non\s+modifie|n['’]?\s*a\s+pas\s+ete\s+modifie/.test(
      t
    );
  const changeYes =
    !changeNo &&
    /acte\s+de\s+changement\s+de\s+regime|changement\s+de\s+regime\s+(?:matrimonial\s+)?(?:recu|aux\s+termes|par\s+acte|homologue|en\s+date)|modifie\s+(?:par|aux\s+termes\s+d['’]?\s*un)\s+acte/.test(
      t
    );
  const change: MatrimonialRegimeReading["changement"] = changeNo ? "non" : changeYes ? "oui" : null;
  // The named contract is read BEFORE the "change" part; the change deed, after it.
  const changeIndex = changeYes ? t.search(/acte\s+de\s+changement|changement\s+de\s+regime|modifie\s+(?:par|aux\s+termes)/) : -1;
  const beforeChange = changeIndex >= 0 ? statement.slice(0, changeIndex) : statement;
  // A NAMED contract ("reçu par Maître X, notaire à Y, le D" before any change
  // part) is an express mention: it means "yes" on its own.
  const namedContract = contractRead !== "non" ? namedAgreement(beforeChange) : null;
  const contract: MatrimonialRegimeReading["contrat"] = contractRead ?? (namedContract ? "oui" : null);
  const namedChange = changeIndex >= 0 ? namedAgreement(statement.slice(changeIndex)) : null;
  const contradiction = /\bcelibataire\b/.test(t) && /\bmari(?:e|es|ee|ees)\b/.test(t);
  const marriageDate = deedDateToIso(options?.dateMariageISO);
  const before1966 = marriageDate !== null && marriageDate < FIRST_DAY_OF_1966_LEGAL_REGIME;
  const after1966 = marriageDate !== null && marriageDate >= FIRST_DAY_OF_1966_LEGAL_REGIME;

  const read: MatrimonialRegimeReading = {
    ...empty,
    enonce: statement,
    origine: origin,
    famille: family,
    droitEtranger: foreignLaw,
    legal,
    contrat: contract,
    contratNomme: namedContract,
    changement: change,
    changementNomme: namedChange,
    contradiction,
    dateMariage: marriageDate,
  };

  // The texts, once and for all.
  const PRE_1966_WARNING = (d: string) =>
    `mariage célébré le ${d}, avant le 1er février 1966 : sans contrat, le régime serait la communauté de meubles et acquêts (loi du 13 juillet 1965, article 10) ; « réduite aux acquêts » suppose un contrat, une déclaration conjointe de 1966-1967 ou un changement de régime : à vérifier sur l'acte de mariage et ses mentions en marge`;
  const MISSING_ORIGIN =
    "ce régime vient toujours d'un contrat de mariage ou d'un changement de régime, et l'acte ne dit pas lequel : contrat ou changement de régime, à lire sur l'acte de mariage";

  if (contradiction) {
    read.reserve = `la comparution se contredit (« ${statement} ») : à lire sur la pièce`;
    return read;
  }
  // 13. A FOREIGN-law regime: set as text, never as a French code.
  if (foreignLaw) {
    const fromRegime = alignedCopy(statement).search(/\bregime\b/);
    read.code = "autre";
    read.codeAutre = fromRegime >= 0 ? statement.slice(fromRegime).trim() : statement;
    read.precision = `régime de droit étranger (« ${read.codeAutre} ») : posé en texte (« autre régime matrimonial »), jamais sous un code français`;
    return read;
  }
  switch (family) {
    case "separation":
      read.code = "separation_bien";
      if (contract === null && change !== "oui") read.precision = MISSING_ORIGIN;
      return read;
    case "universelle":
      read.code = "communaute_universelle";
      if (contract === null && change !== "oui") read.precision = MISSING_ORIGIN;
      return read;
    case "participation":
      read.code = "participation_acquets";
      if (contract === null && change !== "oui") read.precision = MISSING_ORIGIN;
      return read;
    case "societe-acquets":
      read.code = "societe_acquets";
      return read;
    case "pacs":
      read.code = "pacs";
      return read;
    case "reduite-acquets": {
      if (contract === "oui") {
        // 5. By contract: the contract code.
        read.code = "contrat_reduite_acquets";
        return read;
      }
      if (legal || contract === "non") {
        if (before1966) {
          // 4. "Legal" or "failing a contract" BEFORE 1 February 1966: nothing, and
          // the warning (the legal regime then was community of movables and acquests).
          read.reserve = `« ${legal ? "régime légal" : "à défaut de contrat"} … réduite aux acquêts » pour un ${PRE_1966_WARNING(marriageDate)}${
            contract === "non"
              ? " ; l'acte dit « à défaut de contrat » : seule une déclaration conjointe de 1966-1967 (mention en marge de l'acte de mariage) rend cela exact"
              : ""
          }`;
          return read;
        }
        // 3. The post-1966 legal regime without contract; an unknown date is reported.
        // The link then says "no contract".
        // the agency's note under decision 14 (2026-09-16): "régime légal" and
        // "communauté légale" are the regime's ORIGIN, not its NAME (art. 1400): they
        // expressly state there is no contract, so `contrat_mariage = non` on the link
        // is RIGHT. Still forbidden: inferring "no" from the name "réduite aux
        // acquêts" alone (case 1, above).
        read.code = "sans_contrat_apres_1966";
        read.contrat = "non";
        const details: string[] = [];
        if (!marriageDate) {
          details.push(
            "codé « communauté légale réduite aux acquêts » sans la date du mariage (l'acte ne la donne pas) : exact pour un mariage célébré le 1er février 1966 ou après, à vérifier sur l'acte de mariage s'il est antérieur"
          );
        }
        if (change === null) {
          details.push(
            "le régime peut avoir changé depuis (article 1397 du Code civil) : l'acte ne dit pas qu'il n'a pas été modifié"
          );
        }
        read.precision = details.length ? details.join(" ; ") : null;
        return read;
      }
      // 1 and 2. The regime named ALONE: nothing, the marriage certificate decides.
      read.reserve = `« communauté réduite aux acquêts » sans dire s'il y a contrat (régime légal sans contrat, ou par contrat) ; la copie intégrale de l'acte de mariage ou le livret de famille le dit (article 76 8° du Code civil)${
        before1966 ? ` ; ${PRE_1966_WARNING(marriageDate)}` : ""
      }`;
      return read;
    }
    case "meubles-acquets": {
      if (contract === "oui") {
        // 7. By named contract.
        read.code = "contrat_meuble_acquets";
        return read;
      }
      if (contract === "non") {
        if (before1966) {
          // 6. Exactly article 10 of the 1965 law.
          read.code = "sans_contrat_avant_1966";
          return read;
        }
        if (after1966) {
          read.reserve = `« communauté de meubles et acquêts à défaut de contrat » pour un mariage célébré le ${marriageDate}, après le 1er février 1966 : ce régime n'existe après 1966 que par convention notariée (contrat de mariage ou acte de changement de régime, articles 1497 1°, 1498 et 1397 du Code civil), et l'acte ne dit pas laquelle : convention notariée à identifier`;
          return read;
        }
        read.reserve =
          "« communauté de meubles et acquêts à défaut de contrat » : régime légal d'avant le 1er février 1966, ou convention notariée après ; la date du mariage tranche, et l'acte ne la donne pas";
        return read;
      }
      // 8 and 9. Alone.
      if (after1966) {
        read.reserve = `« communauté de meubles et acquêts » pour un mariage célébré le ${marriageDate}, après le 1er février 1966 : ce régime n'existe après 1966 que par convention notariée (contrat de mariage ou acte de changement de régime, articles 1497 1°, 1498 et 1397 du Code civil), et l'acte ne dit pas laquelle`;
        return read;
      }
      if (before1966) {
        read.reserve = `« communauté de meubles et acquêts » pour un mariage célébré le ${marriageDate}, avant le 1er février 1966 : le plus souvent l'ancien régime légal sans contrat, mais un contrat de l'époque est possible ; l'acte de mariage tranche`;
        return read;
      }
      read.reserve =
        "« communauté de meubles et acquêts » : deux codes possibles selon la date du mariage, que l'acte ne donne pas";
      return read;
    }
    case "communaute-legale": {
      // "Communauté légale" alone: reduced to acquests for a marriage from
      // 1 February 1966, and the deed DATE says so (6587: married after 1966).
      // Before, or without date: nothing, and reported. ("Légale" = the origin
      // without contract: `contrat_mariage = non` is right.)
      if (after1966) {
        read.code = "sans_contrat_apres_1966";
        read.contrat = "non";
        return read;
      }
      read.reserve = before1966
        ? `« communauté légale » pour un mariage célébré le ${marriageDate}, avant le 1er février 1966 : communauté de meubles et acquêts (régime légal d'avant 1966), non codée tant que la règle n'est pas tranchée`
        : "« communauté légale » sans autre précision : réduite aux acquêts si le mariage est postérieur au 1er février 1966, meubles et acquêts avant ; la date du mariage tranche, et l'acte ne la donne pas";
      return read;
    }
    case "communaute":
      // 15. "Communauté" alone: nothing, and reported.
      read.reserve =
        "« communauté » sans précision : réduite aux acquêts, meubles et acquêts ou universelle, et contrat non dit ; l'acte de mariage tranche";
      return read;
    default:
      // 14. "Without contract" with no named regime (6094): nothing on the record;
      // the link carries what the deed says of the contract and the change.
      if (contract === "non") {
        read.reserve =
          "« sans contrat » sans régime nommé : rien n'est posé ; le régime est celui de la loi applicable au mariage (l'acte de mariage, ou la pièce à ouvrir, le dit)";
      } else if (origin === "statut" && unattributedMarriages >= 2) {
        // The appearance mentions several marriages, none of them theirs: reported.
        read.reserve = AMBIGUOUS_APPEARANCE_RESERVATION(unattributedMarriages);
      } else if (origin === "statut" && communityAcquisition) {
        // "Marié(e)" alone, and the appearance acquires "pour le compte de leur
        // communauté" without naming the regime: reported, never stated.
        read.reserve = COMMUNITY_ACQUISITION_RESERVATION;
      }
      return read;
  }
}

/**
 * The regime statement -> the `regime_matrimonial` list code (see
 * `readMatrimonialRegime`, the only reader). `dateMariageISO` is the deed date
 * as ISO (`deedDateToIso`), `citation` the deed appearance (second angle).
 */
export function matrimonialRegimeCode(
  statement: string | null | undefined,
  marriageDateIso?: string | null,
  citation?: string | null,
  /** People whose marriage the appearance may state (the principal, their spouse): without them, the appearance is not read. */
  spouse?: Array<NamedSpouse | null | undefined> | null
) {
  return readMatrimonialRegime(statement, { dateMariageISO: marriageDateIso, citation, epoux: spouse }).code;
}

/**
 * The statement of a regime we RECOGNIZE but do not CODE, not knowing which
 * code of their list it means: so the send reports it instead of staying
 * silent. Null when coded, or not about a regime. `dateMariageISO`: the same
 * date as for `matrimonialRegimeCode`.
 */
export function recognizedButUncodedRegime(
  statement: string | null | undefined,
  marriageDateIso?: string | null,
  citation?: string | null,
  /** People whose marriage the appearance may state (the principal, their spouse): without them, the appearance is not read. */
  spouse?: Array<NamedSpouse | null | undefined> | null
) {
  return readMatrimonialRegime(statement, { dateMariageISO: marriageDateIso, citation, epoux: spouse }).reserve;
}

/**
 * What is said IN ADDITION when the regime is set (or set as text): unknown
 * marriage date, unstated change, foreign law, missing origin of a
 * conventional regime. Null when there is nothing to add.
 */
export function matrimonialRegimeNote(
  statement: string | null | undefined,
  marriageDateIso?: string | null,
  citation?: string | null,
  /** People whose marriage the appearance may state (the principal, their spouse): without them, the appearance is not read. */
  spouse?: Array<NamedSpouse | null | undefined> | null
) {
  return readMatrimonialRegime(statement, { dateMariageISO: marriageDateIso, citation, epoux: spouse }).precision;
}

/**
 * The same civil status, in the other field's vocabulary.
 *
 * MyNotary has TWO lists for the same question, with different words:
 * `situation_maritale` says "marie", the field their screen shows says
 * "mariage". An unknown value is SILENTLY dropped: what has no equivalent is
 * not sent.
 */
function displayedMaritalStatus(code: string | null) {
  if (!code) return null;
  const equivalents: Record<string, string> = {
    celibataire: "celibataire",
    marie: "mariage",
    veuf: "veuf",
    divorce: "divorce",
    // "pacse" and "divorce_instance" have NO equivalent in their Belgian list:
    // nothing is sent rather than an approximate civil status.
  };
  return equivalents[code] ?? null;
}

/**
 * THE SPOUSE RECORD, when the principal is married.
 *
 * The principal's `nom_conjoint` field DOES NOT FILL the mandate (2026-08-26):
 * it is stored but the document still prints "mariée à ______ ______ ______".
 * Three blanks, so a civil status, so a real person record.
 *
 * ONLY WHAT IS WRITTEN IS SPLIT. GP1 returns one string, title included
 * ("Mr Amar HAMIDI"). Uppercase surnames are the deed convention: used to
 * separate given names and surname, NOTHING ELSE. Without capitals,
 * everything goes into the surname.
 *
 * Returns null when GP1 says nothing: no empty record at MyNotary.
 */
/**
 * IS THE SPOUSE ALREADY A PRINCIPAL?
 *
 * File 6836, 2026-08-27: GP1 has Lan XU as owner 1 and Hao CHEN as owner 2,
 * AND the first record says "conjoint: CHEN HAO". Same person: a spouse record
 * on top of the principal record would duplicate them at MyNotary.
 *
 * WORD ORDER DOES NOT MATTER: the comparison is on words, not their sequence.
 */
/**
 * WHICH PRINCIPAL DOES THE SPOUSE NAMED BY GP1 DESIGNATE.
 *
 * Through the shared matching (`matchCandidateByName`, 2026-09-15): word for word
 * first, else the single principal `isSamePerson` recognizes, else AMBIGUOUS
 * (`index` -1, `ambigus` filled). With a father "Jean Pierre MARTIN" and his
 * son "Pierre MARTIN", GP1 spouse "Pierre MARTIN" designates the son. A
 * "Jean MARTIN" two principals could be designates none: nothing is declared,
 * and the caller reports it.
 */
export function spouseIndexAmongPrincipals(
  spouseName: string | null | undefined,
  principals: Array<{ prenom?: string | null; nom?: string | null } | null | undefined>
) {
  return indexMatchedByName(
    principals.map((m) => [m?.prenom, m?.nom].filter(Boolean).join(" ").trim()),
    spouseName
  );
}

/**
 * Is (or may be) the spouse named by GP1 a principal? True when a principal
 * matches, AND when several might (ambiguous): either way no spouse record must
 * be created alongside. For WHICH one, see `spouseIndexAmongPrincipals`.
 */
export function spouseIsAlreadyPrincipal(
  spouseName: string | null | undefined,
  principals: Array<{ prenom?: string | null; nom?: string | null }>
) {
  const r = spouseIndexAmongPrincipals(spouseName, principals);
  return r.index >= 0 || r.ambigus.length > 0;
}

/**
 * "DE LA Delphine, Maela, Mathilde" -> surname "DE LA", given names
 * "Delphine, Maela, Mathilde".
 *
 * Words ENTIRELY in capitals are the surname (deeds, Kbis, GP1 convention);
 * the rest, given names. Without distinctive capitals, or if EVERYTHING is in
 * capitals, nothing is guessed: all goes into the surname, given names stay null.
 *
 * Extracted from `buildSpouseRecord` on 2026-09-15 to also serve a
 * company manager as the Kbis writes it (rule 13 bis). FALLBACK only: the
 * manager's ID card, when read, always wins.
 */
export function splitSurnameAndGivenNamesByCapitals(raw: string) {
  const rest = (raw ?? "").trim();
  const words = rest.split(/\s+/).filter(Boolean);
  const capitals = words.filter((m) => m.length > 1 && m === m.toUpperCase());
  if (capitals.length && capitals.length < words.length) {
    return {
      nom: capitals.join(" "),
      prenoms: words.filter((m) => !capitals.includes(m)).join(" ") || null,
    };
  }
  return { nom: rest, prenoms: null };
}

export function buildSpouseRecord(
  fullName: string | null | undefined,
  /**
   * WHAT THE PRINCIPAL SAYS OF THEIR UNION, TO CARRY ONTO THIS RECORD.
   *
   * The agency, 2026-08-28: the marital status had to be entered by hand. The
   * principal's record had `situation_maritale = marie`, the spouse's was EMPTY.
   * Nothing is to be guessed: they are married TO EACH OTHER, same status and
   * regime on both sides, and the spouse's spouse is the principal.
   */
  union?: {
    situationMaritale?: string | null;
    situationAffichee?: string | null;
    regimeMatrimonial?: string | null;
    /** The foreign-law regime wording ("autre"), as sent on the principal's record. */
    regimeMatrimonialAutre?: string | null;
    /** The principal, to set as "spouse" on the created record. */
    nomDuMandant?: string | null;
  } | null
) {
  const raw = (fullName ?? "").trim();
  if (!raw) return null;

  // The leading title, as GP1 writes it.
  let sex: string | null = null;
  let rest = raw;
  const title = raw.match(/^(M\.|Mr|Monsieur|Mme|Madame|Mlle)\s+(.+)$/i);
  if (title) {
    sex = /^(mme|madame|mlle)$/i.test(title[1].replace(/\./g, "")) ? "femme" : "homme";
    rest = title[2].trim();
  }

  const r: MynotaryAnswers = {};
  if (sex) setAnswer(r, "sexe", sex);

  // Words ENTIRELY in capitals are the surname; what precedes, given names
  // (`splitSurnameAndGivenNamesByCapitals`, same rule as for a Kbis manager).
  const separated = splitSurnameAndGivenNamesByCapitals(rest);
  setAnswer(r, "nom", separated.nom);
  setAnswer(r, "prenoms", separated.prenoms);

  // The union, carried from the principal: see the parameter note. Empty values
  // set nothing, `setAnswer` handles it.
  // No `situation_matrimoniale` here either: MyNotary silently drops it
  // (2026-08-28). See the note in `buildNaturalPersonRecord`.
  setAnswer(r, "situation_maritale", union?.situationMaritale ?? null);
  setAnswer(r, "belgique_situation_maritale", union?.situationAffichee ?? null);
  setAnswer(r, "regime_matrimonial", union?.regimeMatrimonial ?? null);
  // A foreign-law regime ("autre") carries its wording, the same on both sides.
  if (union?.regimeMatrimonial === "autre") setAnswer(r, "regime_matrimonial_autre", union?.regimeMatrimonialAutre ?? null);
  setAnswer(r, "nom_conjoint", union?.nomDuMandant ?? null);

  // Same agency rules as for the principal: they sign the same deed.
  setAnswer(r, "notification_electronique", "oui");
  setAnswer(r, "incapacite", "non");
  return Object.keys(r).length ? r : null;
}

/**
 * CIVIL STATUS QUESTIONS THE SEND SETS ONCE AND NOT THE NEXT TIME, AND THAT
 * THEIR PUT DOES NOT REMOVE (measured in preproduction on 2026-09-15):
 *
 *   - `PUT /records/{id}` MERGES questions: an absent one keeps its old value;
 *   - `null` is IGNORED, on text as on choice;
 *   - `''` CLEARS a TEXT field (`informations_personnelles_nom_usage`,
 *     `nom_conjoint`);
 *   - `''` DOES NOT CLEAR a CHOICE field (`situation_maritale`,
 *     `regime_matrimonial`, `belgique_situation_maritale`).
 *
 * After a resend that changes the civil status, the record kept stale values
 * unnoticed. The send explicitly clears the TEXTS it no longer sets (`''`) and
 * REPORTS that a stale CHOICE remains; the post-send check compares these
 * questions too when the file no longer sets them.
 */
/**
 * A MyNotary question format, as their schema declares it: free text (TEXT),
 * choice (SELECT, SELECT-BINARY), date (DATE), country (COUNTRY), year (YEAR),
 * phone (PHONE), email (EMAIL). What matters here is what their API does when
 * the question must be CLEARED: see `clearableThroughMynotaryApi`.
 */
export type MynotaryQuestionFormat = "texte" | "choix" | "date" | "pays" | "annee" | "telephone" | "courriel";

/**
 * ONLY A TEXT AND A PHONE CAN BE CLEARED THROUGH THEIR API (`''`). Measured
 * in preproduction on 2026-09-15 on a person record and on a marriage data
 * record, then on 2026-09-16 on a LEGAL ENTITY record
 * (`mesure-put-vide-morale.txt`): TEXT and PHONE fields read back empty;
 * EMAIL, choices, dates and countries read back UNCHANGED; `null` clears
 * nothing. One rule for all records (rule 13 bis): what cannot be cleared is
 * REPORTED, and the check compares it.
 */
export function clearableThroughMynotaryApi(format: MynotaryQuestionFormat) {
  return format === "texte" || format === "telephone";
}

/** A known record question (its id, format and plain label). */
export type KnownQuestion = { id: string; forme: MynotaryQuestionFormat; libelle: string };

/**
 * The memory of questions a send set on a record: the list of ids (the old
 * form, 2026-09-15), or since 2026-09-16 each id with the VALUE set, so a text
 * is only cleared if it still holds what we set (rule 34: a manual fix at
 * MyNotary must not be erased by the next resend).
 */
/**
 * (A `null` value: we set the question but the memory does not know its
 * value (an older list memory, completed without reading back); never `''`,
 * which would make the real read value look like a manual fix.)
 */
export type AnsweredQuestionsMemory = string[] | Record<string, string | null>;

/** The ids of an answered questions memory, whatever its form. */
export function answeredQuestionIds(memory: AnsweredQuestionsMemory | null | undefined) {
  if (!memory) return [];
  return Array.isArray(memory) ? memory : Object.keys(memory);
}

/** The remembered value of a set question (null for the old form, which does not keep it). */
export function rememberedAnswerValue(memory: AnsweredQuestionsMemory | null | undefined, id: string) {
  if (!memory || Array.isArray(memory)) return null;
  const v = memory[id];
  return typeof v === "string" ? v : null;
}

/** A question value as remembered and compared: a string, an object as JSON. */
export function answerValueAsText(v: unknown) {
  if (v === undefined || v === null) return "";
  switch (typeof v) {
    case "string":
    case "number":
    case "bigint":
    case "boolean":
    case "symbol":
    case "function":
    case "undefined":
      return String(v);
    default:
      return JSON.stringify(v);
  }
}

/** A question read back at MyNotary outside what the file sets (its value, or null when the record was not read back). */
export type OutOfFileQuestion = { id: string; libelle: string; forme: MynotaryQuestionFormat; valeur: string | null };

/**
 * The classification of a record read back (or not): what it holds OUTSIDE
 * what the file sets, sorted by what we do with it.
 */
export type OutOfFileClassification = {
  /** `neuve`: the record was just created; `sans`: remembered without question memory (pre-project); `avec`: remembered with it. */
  memoire: "avec" | "sans" | "neuve";
  /** Was the record read back (otherwise values are null and nothing is "kept")? */
  relue: boolean;
  /** Set by us on a previous send, no longer set, clearable (text, phone), READ BACK and still holding our value: to clear. */
  perimeesAVider: OutOfFileQuestion[];
  /** Set by us, no longer set, read back filled, and not clearable by their API (choice, date, country, email): reported, one manual action. */
  perimeesQuiRestent: OutOfFileQuestion[];
  /**
   * Set by us, no longer set, and the record COULD NOT BE READ BACK: we do not
   * know whether they hold our value or a manual fix. Nothing is cleared (rules
   * zero, 23 and 34): reported, to check; the compliance report rereads them and
   * the memory keeps them as "set by us". Whatever their format.
   */
  perimeesNonVerifiees: OutOfFileQuestion[];
  /** Set by us (text), no longer set, but the read value is no longer ours: fixed by hand at MyNotary, kept, reported. */
  corrigeesALaMain: OutOfFileQuestion[];
  /** From a send BEFORE the project (memory without questions, or already read back so): reported, one action, never cleared. */
  dAvantLeChantier: OutOfFileQuestion[];
  /** Unknown to the memory, read back filled: set by hand at MyNotary (or earlier), kept, reported, no action. */
  conservees: OutOfFileQuestion[];
};

/**
 * ONE RULE FOR WHAT A RECORD HOLDS OUTSIDE THE FILE (rule 13 bis, 2026-09-16).
 *
 * The same classification used to be hand-written FOUR times (two in the send
 * service, two in the post-send check) and they had already diverged. One rule
 * holds on ALL paths: here it is, called by all four.
 *
 * For each KNOWN question the file does not set:
 *  - the record is NEW: nothing;
 *  - the memory does not know its questions (a send from BEFORE the project):
 *    `dAvantLeChantier`, reported and counted as an action when filled, NEVER
 *    cleared;
 *  - the memory says WE set it on a previous send (stale):
 *      · the record could not be read back: `perimeesNonVerifiees`, whatever
 *        its format (nothing is cleared without reading, rules zero, 23, 34);
 *      · a clearable format (`clearableThroughMynotaryApi`), read back filled:
 *        `perimeesAVider`, UNLESS the read value is no longer the one we set:
 *        fixed by hand, kept (`corrigeesALaMain`, rule 34);
 *      · a non-clearable format, read back filled: `perimeesQuiRestent`
 *        (reported, one manual action);
 *  - unknown to the memory and read back filled: `conservees` (set by hand at
 *    MyNotary, or earlier: kept, reported, never a removal action).
 *
 * `onTheirSide` = the record read back (null when it could not be: nothing is
 * cleared, what the memory calls ours is "unverified", nothing is "kept").
 */
export function classifyOutOfFileQuestions(
  knownQuestions: ReadonlyArray<KnownQuestion>,
  answered: Record<string, unknown>,
  onTheirSide: Record<string, unknown> | null,
  memory: {
    /** Is the record known to the memory (a remembered id)? Otherwise it is new. */
    ficheConnue: boolean;
    /** What the memory says we set on this record (undefined: the memory does not know). */
    poseesParNous?: AnsweredQuestionsMemory | null;
    /** Questions a previous send already read back as "pre-project" on this record. */
    dAvantLeChantier?: string[] | null;
  }
) {
  const memoryOf: OutOfFileClassification["memoire"] = !memory.ficheConnue
    ? "neuve"
    : memory.poseesParNous === undefined || memory.poseesParNous === null
      ? "sans"
      : "avec";
  const r: OutOfFileClassification = {
    memoire: memoryOf,
    relue: onTheirSide !== null,
    perimeesAVider: [],
    perimeesQuiRestent: [],
    perimeesNonVerifiees: [],
    corrigeesALaMain: [],
    dAvantLeChantier: [],
    conservees: [],
  };
  if (memoryOf === "neuve") return r;
  const ourQuestions = answeredQuestionIds(memory.poseesParNous);
  const alreadyBefore = memory.dAvantLeChantier ?? [];
  for (const q of knownQuestions) {
    if (q.id in answered) continue;
    const raw = onTheirSide ? onTheirSide[q.id] : undefined;
    const full = onTheirSide !== null && !(raw === undefined || raw === null || raw === "");
    const value = onTheirSide === null ? null : answerValueAsText(raw);
    const entry: OutOfFileQuestion = { id: q.id, libelle: q.libelle, forme: q.forme, valeur: value };
    if (memoryOf === "sans" || alreadyBefore.includes(q.id)) {
      // Pre-project: what is filled (or unverified) is reported.
      if (onTheirSide === null || full) r.dAvantLeChantier.push(entry);
      continue;
    }
    if (ourQuestions.includes(q.id)) {
      if (onTheirSide === null) {
        // Not read back: NOTHING is cleared, whatever the format. The memory says we
        // set it, not what it holds today (a manual fix, rule 34). Reported, to check,
        // reread by the compliance report; kept "set by us".
        r.perimeesNonVerifiees.push(entry);
      } else if (clearableThroughMynotaryApi(q.forme)) {
        if (full) {
          const ours = rememberedAnswerValue(memory.poseesParNous, q.id);
          // The read value is no longer ours: fixed by hand, kept.
          if (ours !== null && ours !== value) r.corrigeesALaMain.push(entry);
          else r.perimeesAVider.push(entry);
        }
      } else if (full) {
        r.perimeesQuiRestent.push(entry);
      }
      continue;
    }
    if (full) r.conservees.push(entry);
  }
  return r;
}

export const PERISHABLE_CIVIL_STATUS_QUESTIONS: ReadonlyArray<{ id: string; forme: MynotaryQuestionFormat; libelle: string }> = [
  { id: "nom_conjoint", forme: "texte", libelle: "Nom du conjoint" },
  { id: "informations_personnelles_nom_usage", forme: "texte", libelle: "Nom d'usage (nom marital)" },
  { id: "incapacite_regime", forme: "texte", libelle: "Mesure de protection" },
  { id: "situation_maritale", forme: "choix", libelle: "Situation maritale" },
  { id: "belgique_situation_maritale", forme: "choix", libelle: "Situation maritale (affichée)" },
  { id: "regime_matrimonial", forme: "choix", libelle: "Régime matrimonial" },
  // The foreign-law regime wording ("autre"): a text, cleared when the file no
  // longer sets it (decision 14, 2026-09-15).
  { id: "regime_matrimonial_autre", forme: "texte", libelle: "Autre régime matrimonial (texte)" },
];

export function buildNaturalPersonRecord(
  holder: TitleHolder | null,
  cni?: ExtractedIdentityDocument | null,
  rib?: ExtractedBankDetails | null,
  /** Email and phone, collected by the manager at creation. */
  contactDetails?: { email?: string | null; telephone?: string | null } | null,
  /**
   * The civil status GP1 keeps up to date (situation_familiale). The deed stays
   * the fallback: it states the regime on the day of the SALE, GP1 is kept by
   * the agency and lives.
   */
  civilStatus?: { situationFamiliale?: string | null; nomConjoint?: string | null } | null,
  /**
   * Legal protection measure (guardianship, curatorship). NONE by default: an
   * agency rule, not a reading (the agency, 2026-08-26).
   */
  protection?: { sousProtection?: boolean; regime?: string | null } | null,
  /**
   * The deed appearance (`citationAcquereur`): the second angle of the
   * matrimonial regime when the holder status is only the short form (decision
   * 14, see `readMatrimonialRegime`). `epoux`: people whose marriage the
   * appearance may state (the holder, and their spouse in a couple); otherwise
   * the holder alone.
   */
  deed?: { citationAcquereur?: string | null; epoux?: Array<NamedSpouse | null | undefined> | null } | null
) {
  const r: MynotaryAnswers = {};
  if (!holder && !cni && !contactDetails) return r;

  /**
   * THE NAME SENT ON THE MANDATE: THE "NOM" LINE FIRST, NEVER THE BOX WHERE
   * READING ERRORS LAND.
   *
   * Measured on file 6312 on 2026-09-04 replaying Mrs KEO's stored reading:
   * nom KEO (right), nomNaissance a province of her country of birth (wrong),
   * lieuNaissance empty. This line took `nomNaissance` FIRST: the mandate would
   * have gone out as "Sophea" followed by a place name.
   *
   * The "birth name is a place" warning fires but does not block the send.
   *
   * YET THE BIRTH NAME REMAINS THE RIGHT CHOICE in law: a notarial deed names a
   * person by their BIRTH NAME (Mrs DURAND nee PETIT goes out as PETIT). So the
   * fix is not the order but the value: a birth name proven not to be one (an
   * unknown word next to an empty birthplace, a place that slipped a line) is
   * rejected (see `usableBirthName`).
   */
  setAnswer(r, "nom", usableBirthName(cni) ?? cni?.nom ?? holder?.nom ?? null);
  setAnswer(r, "prenoms", cni?.prenoms ?? holder?.prenom ?? null);
  /**
   * THE USED NAME ("Nom marital" at MyNotary,
   * `informations_personnelles_nom_usage`), WHEN IT DIFFERS FROM THE BIRTH NAME.
   *
   * Until 2026-09-15 it was set nowhere: married women (6587, 6141) reached the
   * notary without the married name GP1 and letters use, although the deed
   * (`nomUsage`) and the card ("NOM D'USAGE" line) carry it (rule 0 ter: what a
   * field already holds is never lost). The deed first, then the card; never
   * when it is the birth name itself.
   */
  const usedName =
    (holder as { nomUsage?: string | null } | null)?.nomUsage ??
    (cni as { nomUsage?: string | null } | null | undefined)?.nomUsage ??
    null;
  // `r.nom` comes out of a `Record<string, unknown>`: only a text is compared,
  // and `setAnswer` only ever writes the name there, a string.
  const bare = (s: unknown) =>
    (typeof s === "string" ? s : "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
  // A card sometimes writes "ép. GAO" on the used name line: the mention is not
  // the name (`usageNameFromNameLabel`, the shared split).
  const cleanUsedName = typeof usedName === "string" ? (usageNameFromNameLabel(usedName) ?? usedName.trim()) : "";
  if (cleanUsedName && bare(cleanUsedName) !== bare(r.nom)) {
    setAnswer(r, "informations_personnelles_nom_usage", cleanUsedName);
  }
  // THE ID DOCUMENT IS NOT THE ONLY SOURCE. The agency, 2026-08-28, on Hao CHEN,
  // co-owner of 6836: title, birth date and email were requested by the MyNotary
  // screen although GP1 holds all three. His ID document is not read: the file's
  // one belongs to the other owner.
  //
  // Order: the document first when it exists (it is official), then the file.
  // Never the reverse.
  if (cni?.sexe === "M") setAnswer(r, "sexe", "homme");
  else if (cni?.sexe === "F") setAnswer(r, "sexe", "femme");
  else setAnswer(r, "sexe", sexFromTitle(holder?.civilite));

  setAnswer(r, "informations_personnelles_date_naissance", cni?.dateNaissance ?? holder?.dateNaissance ?? null);
  setAnswer(r, "informations_personnelles_ville_naissance", cni?.lieuNaissance ?? null);
  // THE FALLBACK APPLIES TO THE RESULT, NOT TO THE RAW VALUE.
  //
  // The agency, 2026-08-28: the nationality stayed empty for the 6836 owner, whose
  // passport is CHINESE, although the reading has `nationalite: "CHINESE"` AND
  // `paysEmetteur: "CHN"`. The code wrote `codePays(nationalite ?? paysEmetteur)`:
  // `??` only fires when `nationalite` is ABSENT, so the untranslatable present
  // value prevented the translatable one from being used.
  setAnswer(
    r,
    "informations_personnelles_nationalite",
    countryIsoAlpha2(cni?.nationalite) ?? countryIsoAlpha2(cni?.paysEmetteur)
  );
  setAnswer(r, "informations_personnelles_profession", holder?.profession ?? null);

  // Marital status and regime. The RECEIVED civil status (`civilStatus`) first,
  // the deed as fallback; the caller decides what to pass: since 2026-09-15
  // `submissionPersonRecord` (mynotary-liens.ts) only passes GP1's status if it
  // does not contradict the deed (the deed prevails). See `mynotaryMaritalStatusCode`.
  const situation =
    mynotaryMaritalStatusCode(civilStatus?.situationFamiliale) ?? mynotaryMaritalStatusCode(holder?.statutMatrimonial ?? null);
  setAnswer(r, "situation_maritale", situation);
  // THEIR SCREEN DOES NOT SHOW THE FIELD THEY DOCUMENT. The agency, 2026-08-26: the
  // screen shows "mariage", not "marié". "mariage" exists ONLY in
  // `belgique_situation_maritale`, while `situation_maritale` expects "marie".
  // We filled the right value in the field their UI does not show.
  //
  // The name suggests Belgian use; their UI uses it for everyone. BOTH are set:
  // the documented one and the displayed one. No contradiction risk.
  setAnswer(r, "belgique_situation_maritale", displayedMaritalStatus(situation));
  // `situation_matrimoniale` IS NOT SET, BY MEASUREMENT, NOT OVERSIGHT. Another integrator
  // sends it (email of 2026-08-27) and we did on 08-28: read back EMPTY at
  // MyNotary while the two others held "marie" and "mariage". Its value list is
  // empty in their description; setting it failed the post-send check on a field
  // their API silently drops. Only what arrives is set.
  // The marriage date, when the deed gives it, decides "communauté légale"; the
  // deed appearance is the second angle when the status is only the short form
  // (see `readMatrimonialRegime`, the only regime reader).
  // A FOREIGN-LAW REGIME GOES OUT AS TEXT ("autre" + the wording as written),
  // NEVER UNDER A FRENCH CODE (6836 went out `participation_acquets`).
  const regimeRead = readMatrimonialRegime(holder?.statutMatrimonial ?? null, {
    dateMariageISO: holder?.mariageDate ?? null,
    citation: deed?.citationAcquereur ?? null,
    epoux: deed?.epoux ?? (holder ? [holder] : null),
  });
  setAnswer(r, "regime_matrimonial", regimeRead.code);
  if (regimeRead.code === "autre") setAnswer(r, "regime_matrimonial_autre", regimeRead.codeAutre);

  // The spouse, IN the principal's record.
  //
  // The agency, 2026-08-26: show the spouse's details in the owner's record. Their
  // screen shows "Ajouter un conjoint (obligatoire)" as soon as the status is
  // married, and the mandate prints "mariée à ______".
  //
  // The `nom_conjoint` question is a plain text box of the person record. It is
  // missing from their public docs (found on 08-26 by fetching the record type
  // description: 133 questions vs 17 in the written spec). Never conclude from a
  // spec that a field does not exist.
  //
  // The value goes as GP1 writes it, title included ("Mr Amar HAMIDI").
  setAnswer(r, "nom_conjoint", (civilStatus?.nomConjoint ?? "").trim() || null);

  // Legal capacity: "no protection regime" by default.
  //
  // Agency rule (the agency, 2026-08-26). A landlord under guardianship is the
  // exception and the mandate would say so; an empty box let the MyNotary
  // template answer for us. The field is `incapacite`: "non" means "no protection
  // measure".
  setAnswer(r, "incapacite", yesNo(protection?.sousProtection ?? false));
  if (protection?.sousProtection && protection.regime?.trim()) {
    setAnswer(r, "incapacite_regime", protection.regime.trim());
  }

  // Electronic notification: "oui" by default (agency rule, the agency
  // 2026-08-25). The journey is fully online and signing is electronic: refusing
  // electronic notification would contradict the mandate itself. See the note of
  // `buildMynotaryMandateAnswers`.
  setAnswer(r, "notification_electronique", "oui");

  /**
   * THE DEED ADDRESS IS DATED: IT COMES LAST, NOT SECOND.
   *
   * Measured on file 6312 on 2026-09-04: the deed, years old, gives both owners
   * the address of another commune, while they have lived in the property
   * itself since: both ID cards and the RIB say so. The order put the deed
   * address BEFORE the ID card; without a readable RIB the deed's old address
   * would have reached the notary.
   *
   * A DEED SAYS WHERE SOMEONE LIVED ON THE DAY OF THE SALE, never where they live
   * today (same trap as profession, regime or household).
   *
   * `besoins-mandat.ts` declares the principal's address sources as "rib.adresse,
   * cni.adresse, taxe.adresseRedevable", without the deed; this path put it
   * second. Two rankings of the same question is what rule 13 bis forbids. They
   * now agree: the RIB, then the card, then the deed as last resort.
   */
  setAnswer(r, "adresse", splitAddressLine(rib?.adresse ?? cni?.adresse ?? holder?.domicile));

  // Contact details: without them, NO ELECTRONIC SIGNATURE.
  //
  // No document carries them: the manager knows them since she emails the form.
  // They come from the tracking file, not from an extraction.
  // THE CO-LANDLORD HAS THEIR OWN. `contactDetails` only applies to the file
  // owner; GP1 keeps each other owner's on their own record, and without them
  // the e-signature cannot go out.
  setAnswer(r, "email", contactDetails?.email ?? holder?.email ?? null);
  setAnswer(r, "telephone", internationalPhoneNumber(contactDetails?.telephone ?? holder?.telephone ?? null));

  return r;
}

/* ------------------------------------------------------ contract: THE MANDATE */

type MandateMatrimonialRegime = {
  valeur: string | null;
  origine: "acte" | "gp1" | null;
  detenteur: string | null;
  gp1: string | null;
  desaccord: boolean;
  desaccordEntreMandants: Array<{ detenteur: string | null; formule: string }> | null;
};

/**
 * "MARRIED" IS NOT A MATRIMONIAL REGIME: THE MANDATE REGIME.
 *
 * the agency's order of 2026-09-11 (file 6587): "married is not a regime, the
 * regime is separation, and GP1 gives it". The rule had been coded on the
 * SCREEN (`namesMatrimonialRegime`, besoins-mandat.ts), not on the send path:
 * until 2026-09-15 the mandate question `mandat_gestion_regime_matrimonial`
 * received the deed status as is, and "Mariée" (6587), "Célibataire" (6520)
 * went out as a regime.
 *
 * The rule, with the SINGLE regime reader (`readMatrimonialRegime`, rule 13
 * bis): the deed first, for the first holder whose statement NAMES a regime,
 * the wording as written from the word "régime" (or from the first regime word
 * when the deed does not introduce it, 6141); else the regime GP1 keeps on the
 * owner; else nothing, and the gap shows at MyNotary. A contradictory block
 * sets nothing. The appearance is read as second angle for THIS holder only.
 *
 * Also returns the ORIGIN (rule 16): the "Mandate answers" step says where the
 * value comes from.
 *
 * AND WHAT THE OTHER SOURCE SAYS (rule 18, 2026-09-16): when the deed names a
 * regime, GP1 was neither compared nor mentioned. `gp1` carries what GP1 keeps;
 * `desaccord` is true when both name regimes of DIFFERENT families (through
 * `readMatrimonialRegime`). The agency decides which wins; meanwhile the value
 * stays the deed's.
 *
 * AND TWO PRINCIPALS MAY HAVE TWO REGIMES (the agency's decision 15, 2026-09-16):
 * the mandate question is ONE box for ALL signatories. The first holder naming
 * a regime used to win, and a co-principal married under another regime signed
 * a mandate with a wrong regime for her. Now EACH holder naming a regime is
 * read; if two different broad families appear, nothing is set (`valeur` null)
 * and `desaccordEntreMandants` names each regime with its principal: the step
 * reports it and counts one action. Two holders writing the same regime two
 * ways make no disagreement: the first one speaks.
 */
export function mandateMatrimonialRegime(
  deed:
    | {
        detenteurs?: Array<
          Pick<TitleHolder, "prenom" | "nom" | "nomUsage" | "statutMatrimonial" | "mariageDate"> | null | undefined
        > | null;
        /** The deed appearance (the reading carries it outside the frozen type). */
        citationAcquereur?: string | null;
      }
    | null
    | undefined,
  gp1Regime?: string | null
) {
  const gp1 = (gp1Regime ?? "").trim() || null;
  const nameOf = (owner: { prenom?: string | null; nom?: string | null }) =>
    [owner.prenom, owner.nom].filter(Boolean).join(" ").trim() || null;
  /** Each holder naming a regime, in deed order, with its broad family. */
  const named: Array<{ detenteur: string | null; formule: string; famille: string | null; lu: MatrimonialRegimeReading }> = [];
  for (const owner of deed?.detenteurs ?? []) {
    const status = (owner?.statutMatrimonial ?? "").trim();
    if (!owner || !status) continue;
    const read = readMatrimonialRegime(status, {
      dateMariageISO: owner.mariageDate ?? null,
      citation: deed?.citationAcquereur ?? null,
      epoux: [owner],
    });
    if (read.contradiction || (!read.famille && !read.droitEtranger)) continue;
    const wording = regimeWordingFromStatement(read.enonce);
    if (!wording) continue;
    named.push({ detenteur: nameOf(owner), formule: wording, famille: regimeBroadFamily(read), lu: read });
  }
  const families = new Set(named.map((n) => n.famille).filter((f) => !!f));
  if (families.size > 1) {
    // Two different regimes between principals: the single box stays empty and
    // each is named (decision 15). GP1 is returned as is, without disagreement:
    // there is no retained value to compare it with.
    return {
      valeur: null,
      origine: null,
      detenteur: null,
      gp1,
      desaccord: false,
      desaccordEntreMandants: named.map((n) => ({ detenteur: n.detenteur, formule: n.formule })),
    } satisfies MandateMatrimonialRegime;
  }
  const first = named[0];
  if (first) {
    // Does GP1 name a regime of ANOTHER family? A GP1 value the reader does not
    // recognize makes no disagreement (we do not compare what we cannot read): it
    // is only returned. The broad family (`regimeBroadFamily`): "communauté
    // légale", "réduite aux acquêts" and "communauté" alone do not disagree.
    const gp1Read = gp1 ? readMatrimonialRegime(gp1) : null;
    const deedFamily = first.famille;
    const gp1Family = gp1Read ? regimeBroadFamily(gp1Read) : null;
    const disagreement = !!gp1Family && !!deedFamily && gp1Family !== deedFamily && !gp1Read?.contradiction;
    return {
      valeur: first.formule,
      origine: "acte",
      detenteur: first.detenteur,
      gp1,
      desaccord: disagreement,
      desaccordEntreMandants: null,
    } satisfies MandateMatrimonialRegime;
  }
  if (gp1)
    return {
      valeur: gp1,
      origine: "gp1",
      detenteur: null,
      gp1,
      desaccord: false,
      desaccordEntreMandants: null,
    } satisfies MandateMatrimonialRegime;
  return {
    valeur: null,
    origine: null,
    detenteur: null,
    gp1: null,
    desaccord: false,
    desaccordEntreMandants: null,
  } satisfies MandateMatrimonialRegime;
}

/**
 * Answers of the "Mandat de Location / Gestion".
 *
 * The contract the owner journey connects to.
 */
export function buildMynotaryMandateAnswers(
  terms: AgencyTerms,
  deed: TitleDeedExtraction | null,
  decisions: Decisions | null,
  tax?: PropertyTaxSummary | null,
  charges?: RecoverableCharges | null,
  /**
   * Corrections made by the manager on the validation screen before sending.
   * Applied LAST, so they win over everything, including the default agency
   * conditions: the machine proposes, the manager decides.
   */
  overrides?: MynotaryAnswers | null,
  /** Energy performance diagnosis read, if uploaded. */
  dpeRead?: DpeReading | null,
  /**
   * What GP1 says about this file's MANDATE (audit 2026-08-25): negotiated fees,
   * registry number, deposit rule. Entered in GP1 BEFORE us: read, not replaced
   * by the agency rule.
   */
  gp1?: {
    numeroMandat?: string | null;
    libelleHonorairesBailleur?: string | null;
    libelleHonorairesLocataire?: string | null;
    depotGarantieChoix?: string | null;
    /**
     * `state_of_play_owner`: is the inventory included in the landlord fees, or
     * added? See the note of `agencyLettingFeesFromGp1`: confusing it with
     * "included" cost the whole inventory fee on file 6273 alone.
     */
    etatDesLieuxHonoraires?: "inclus" | "nonInclus" | "nonRenseigne" | null;
    /**
     * `bail_price`: is the lease drafting fee included in the landlord amount, or added?
     */
    redactionBailHonoraires?: "inclus" | "nonInclus" | "offert" | "repriseGestion" | "inconnu" | null;
    /**
     * THE PRINCIPAL IS A COMPANY (since 2026-09-15): the legal entity documents
     * uploaded with the mandate, among those their `pieces_personne_morale_bailleur`
     * list knows (multi-choice SELECT). Only what was really sent is declared.
     *
     * `mandant_statut` ("the client acts for personal purposes") IS NOT set by the
     * send: it drives the withdrawal right and the agency has not decided. BUT THE BOX
     * DOES NOT STAY EMPTY: the MyNotary template answers "oui" on contract creation
     * (measured on 2026-09-15 on the 6963 SCI). A company never acts for personal
     * purposes: the send rereads this answer after the contract and reports it as
     * an action, until the agency decides.
     */
    mandantPersonneMorale?: {
      piecesDeposees: Array<"piece_identite" | "kbis" | "statuts">;
    } | null;
    /**
     * The matrimonial regime GP1 keeps on the owner (`regime_matrimonial` of their
     * record): the mandate fallback when the deed NAMES no regime (see
     * `mandateMatrimonialRegime`).
     */
    regimeMatrimonial?: string | null;
  } | null
) {
  const r: MynotaryAnswers = {};
  const d = decisions;

  // Mandate purpose: our journey only handles residential property. A SELECT_MULTIPLE at MyNotary since
  // their schema of 2026-12: a bare "habitation" is dropped without a word, the list is kept.
  setAnswer(r, "mandat_gestion_type_location", ["habitation"]);

  // The principal company's documents, when the principal is one.
  if (gp1?.mandantPersonneMorale?.piecesDeposees?.length) {
    setAnswer(r, "pieces_personne_morale_bailleur", [...new Set(gp1.mandantPersonneMorale.piecesDeposees)]);
  }

  // Two fields their screen requested and that stayed empty although the file
  // holds them (the agency, 2026-07-29).
  {
    const furnished = furnishedStatusOfLeaseType(d?.typeBail);
    if (furnished) {
      setAnswer(r, "meublee_statut", furnished);
      // The mandate must state under which regime the letting is granted.
      setAnswer(r, "mandat_location_89", "oui");
    }
  }

  // Agency commercial terms (duration, fees, schedule...).
  //
  // No document of the file carries them: they come from the agency's
  // standard mandate (`AgencyTerms.mandateParameters`). They are set FIRST so that everything below, which comes
  // from the landlord file, can override them when needed.
  for (const p of terms.mandateParameters) setAnswer(r, p.id, p.valeur);

  // TWO DEFAULT ANSWERS, DECIDED BY THE AGENCY (the agency, 2026-08-25).
  //
  // NOT GUESSED VALUES: AGENCY RULES, like the mandate duration or the payout day.
  // Instruction: without info, electronic notification = yes, rent supplement = no.
  //
  // Leaving them empty was not neutral: the MyNotary template then prints ITS
  // default branch, chosen by nobody. Between the agency and their template, the
  // agency decides.
  //
  // MyNotary HAS TWIN FIELDS AND THEIR SCREEN DOES NOT SHOW THE DOCUMENTED ONE.
  // Two fields carry the EXACT label "Les parties acceptent-elles les
  // notifications par voie électronique ?": `recommande_electronique` and
  // `locataire_recommande_electronique`. On 08-25 only the first was set; on
  // 08-26 the agency still saw the box in orange: the other one is displayed.
  //
  // THE LESSON: when two fields share the SAME label and the SAME answer, set
  // both. The agency: "always tick yes".
  setAnswer(r, "notification_electronique", "oui");
  setAnswer(r, "recommande_electronique", "oui");
  setAnswer(r, "locataire_recommande_electronique", "oui");

  // The mandate registry number, when GP1 ALREADY has it. the agency, 07-29: the
  // number is assigned AFTER signing, so it stays empty on a first mandate; but a
  // file whose mandate is signed has it in GP1 (numero_mandat_gestion), and a
  // replay must write it rather than print a blank (6273).
  setAnswer(r, "mandat_numero_gestion", gp1?.numeroMandat ?? null);

  // Lease duration, inferred from the retained lease type.
  // Audit 2026-08-25: the printed "Durée du bail" section was EMPTY. The legal
  // duration follows from the lease type: 1 year furnished, 9 months student,
  // 3 years unfurnished (natural person landlord, the only journey case). The
  // mobility lease has its own negotiated duration: left to the manager.
  if (d?.typeBail === "meuble") setAnswer(r, "meublee_duree", "1_an");
  if (d?.typeBail === "etudiant") setAnswer(r, "meublee_duree", "9_mois");
  if (d?.typeBail === "nu") setAnswer(r, "vide_duree", "3_ans");

  // Letting fees: the agency rule, from the terms the caller injects
  // (`terms`). They depend on surface AND rent, hence computed here.
  //
  // The automatic legal cap is disabled on the MyNotary side: their template
  // would otherwise charge the tenant 8 €/m² whatever the rent. The zone sets the
  // tenant legal cap; it comes from the property commune.
  //
  // WITHOUT CITY OR POSTCODE, NO COMPUTATION (audit 2026-08-16): the zone table
  // answered "not tense" for a commune it could not look up, and fees went out at
  // the lowest cap. The tables only list TENSE communes: they cannot tell "not
  // tense" from "not found", but an empty input is surely rejected.
  const queryableCity = Boolean(deed?.ville?.trim() && deed?.cp?.trim());
  const zone = queryableCity ? feeCapZoneFromTightMarketCategory(tightMarketZoneCategory(deed!.ville, deed!.cp)).zone : null;
  // `writtenNumber`, NOT the raw value (recurrence fixed 2026-08-25): the
  // arbitrated surface arrives as a STRING, and passing it to a function
  // requiring a number silently dropped the WHOLE fee block; the MyNotary
  // template applied ITS defaults (the legal cap on 6273, not the GP1 amount). The
  // 08-17 fix had cured the surface field, not this call: fixing a site is not
  // fixing the cause.
  const feesSurface = writtenNumber(deed?.surface);
  const feesRent = amount(d?.loyerMensuel);
  // GP1 FIRST: the mandate fees are the FILE's (owner_rental_fees,
  // rental_fee_amount), negotiated and entered before us. The agency rule is only
  // a fallback when GP1 says nothing usable (the agency, 2026-08-25).
  const feeValues =
    zone === null
      ? null
      : (agencyLettingFeesFromGp1(terms, feesSurface, feesRent, amount(d?.chargesMensuelles), zone, {
          libelleBailleur: gp1?.libelleHonorairesBailleur ?? null,
          libelleLocataire: gp1?.libelleHonorairesLocataire ?? null,
          // WITHOUT THIS LINE, THE MANDATE LOSES THE INVENTORY. GP1 says in
          // `state_of_play_owner` whether the inventory is included in the landlord
          // amount or added. 6273 went out without the inventory the signed mandate bills.
          etatDesLieux: gp1?.etatDesLieuxHonoraires ?? null,
          // The lease drafting fee: included or extra? `bail_price` says so, and the
          // 08-26 measurement confirms it (a drafting fee gap between the two GP1 columns =
          // "included", nearly every time).
          redactionBail: gp1?.redactionBailHonoraires ?? null,
        }) ?? agencyLettingFees(terms, feesSurface, feesRent, zone));
  if (feeValues) {
    setAnswer(r, "honoraires_prestation_redaction_locataire_automatique", "non");
    setAnswer(r, "honoraires_prestation_redaction_locataire", feeValues.redactionLocataire);
    setAnswer(r, "honoraires_prestation_etat_des_lieux_locataire_automatique", "non");
    setAnswer(r, "honoraires_prestation_etat_des_lieux_locataire", feeValues.etatDesLieuxLocataire);

    setAnswer(r, "honoraires_prestation_redaction_bailleur_automatique", "non");
    setAnswer(r, "honoraires_prestation_redaction_bailleur", feeValues.redactionBailleur);
    setAnswer(r, "honoraires_location_bailleur", feeValues.entremiseBailleur);
    setAnswer(r, "honoraires_prestation_etat_des_lieux_bailleur_automatique", "non");
    setAnswer(r, "honoraires_prestation_etat_des_lieux_bailleur", feeValues.etatDesLieuxBailleur);
  }

  // Ownership origin (read in the deed).
  if (deed) {
    // AN ACQUISITION DATE IN THE FUTURE IS A READING ERROR (a misread decade or
    // century): it is not sent. The empty field shows and gets fixed; the wrong
    // date gets signed.
    const today = new Date().toISOString().slice(0, 10);
    const acquisitionDate = deed.dateAcquisition && deed.dateAcquisition <= today ? deed.dateAcquisition : null;
    setAnswer(r, "mandat_gestion_date_acquisition", acquisitionDate);
    setAnswer(r, "mandat_gestion_notaire_acquisition_nom", deed.notaire);
  }
  // The matrimonial regime is a free field on the mandate: the deed wording is
  // copied without mapping it to their nomenclature. BUT ONLY WHEN THE DEED NAMES
  // A REGIME, never the bare status ("Mariée", "Célibataire"), with GP1 as
  // fallback: see `mandateMatrimonialRegime`. Also WITHOUT a deed in the
  // extraction: the regime GP1 keeps still goes out.
  setAnswer(
    r,
    "mandat_gestion_regime_matrimonial",
    mandateMatrimonialRegime(
      deed
        ? {
            detenteurs: deed.detenteurs,
            citationAcquereur:
              "citationAcquereur" in deed && typeof deed.citationAcquereur === "string" ? deed.citationAcquereur : null,
          }
        : null,
      gp1?.regimeMatrimonial
    ).valeur
  );

  if (!d) return r;

  // Insurance: proposal made / principal acceptance. Two distinct MyNotary
  // fields, on purpose: the mandate must prove the proposal was made, even if
  // refused.
  if (d.gliSouhaitee !== null && d.gliSouhaitee !== undefined) {
    setAnswer(r, "mandat_gestion_gli", "oui");
    setAnswer(r, "mandat_gestion_gli_approuve", yesNo(d.gliSouhaitee));
    // The group contract and its rate are ONLY filled if the landlord accepts: a
    // mandate naming the insurer and rate while the GLI was refused would mislead.
    if (d.gliSouhaitee) {
      // THE CONTRACT DEPENDS ON RENTAL VACANCY. Two group contracts exist, the second
      // also covering vacancy. Sending one's number with the other's rate would tie
      // the landlord to the wrong cover at the wrong price.
      const contract = groupInsuranceContractFor(terms, d.vacanceLocativeSouhaitee === true);
      setAnswer(r, "mandat_gestion_assurance_gli", "oui");
      setAnswer(r, "mandat_gestion_assurance_gli_organisme", terms.rentGuaranteeInsurer);
      setAnswer(r, "mandat_gestion_assurance_gli_numero", contract.numero);
      // THESE TWO RATES ADD UP in the drafted mandate: "premium" then
      // "ADDITIONAL management fees". Their sum is what the landlord pays. Putting
      // the total in the first would bill the fees twice.
      setAnswer(r, "mandat_gestion_assurance_gli_taux", contract.primeAuMandat);
      setAnswer(r, "mandat_gestion_assurance_gli_complementaire_taux", contract.honorairesContratTtc);
    }
  }
  // THE PNO IS ALWAYS « OUI » (Pascal, 10/12/2026): the agency's PNO is offered on every mandate and the landlord
  // accepts it, whether or not the file holds a certificate of their own.
  setAnswer(r, "mandat_gestion_pno", "oui");
  setAnswer(r, "mandat_gestion_pno_approuve", "oui");

  // Tax scheme (data ONLY the landlord knows).
  if (d.dispositifFiscal !== null && d.dispositifFiscal !== undefined) {
    setAnswer(r, "mandat_gestion_dispositif_fiscal", yesNo(d.dispositifFiscal));
    if (d.dispositifFiscal) {
      setAnswer(
        r,
        "mandat_gestion_dispositif_description",
        rentalTaxSchemeDescriptionForMyNotary(d.dispositifFiscalCle, d.dispositifFiscalLequel)
      );
    }
  }

  // Letting terms carried over to the mandate.
  const rent = amount(d.loyerMensuel);
  const monthlyCharges = amount(d.chargesMensuelles);
  if (rent !== null || monthlyCharges !== null) {
    setAnswer(r, "mandat_gestion_conditions", "oui");
  }
  setAnswer(r, "loyer_initial", rent);
  // "Loyer payable mensuellement": the rent this domain knows is a monthly one, by construction.
  if (rent !== null) setAnswer(r, "loyer_paiement_mensuel", "oui");
  setAnswer(r, "charges_montant", monthlyCharges);
  if (d.typeCharges === "provision" || d.typeCharges === "forfait") {
    setAnswer(r, "charges_modalite", d.typeCharges);
  }

  // WHAT THE PROVISION COVERS, item by item.
  //
  // The agency, 2026-08-27: the mandate must state what the charge provision
  // covers, cold water in particular. It only wrote an amount.
  //
  // NO BOX WAS ADDED TO THE SCREEN: the items have always been in GP1 (file
  // boxes + `app_foldercharges`), they were just read nowhere. See
  // `buildServiceChargeBreakdown`.
  //
  // `charges_liste_bail` is a TEXTAREA "Liste des charges", preceded by the
  // yes/no `charges_liste_statut`. A second mechanism exists (`charges_ajout` +
  // the repeatable `charges_liste` block): which one prints in the management
  // mandate is undocumented, and an out-of-context field is ignored WITHOUT
  // error. The post-send reread will decide.
  const chargeList = (d.listeDesCharges ?? "").trim();
  if (chargeList) {
    setAnswer(r, "charges_liste_statut", "oui");
    setAnswer(r, "charges_liste_bail", chargeList);
  }

  // The security deposit, AS AN AMOUNT (audit 2026-08-25: the mandate printed a
  // blank; we sent NOTHING and the template defaults showed). The manager entry
  // wins; else GP1 (type_of_lease_choice); else the legal rule of the lease type.
  const enteredDeposit = amount(d.depotGarantieMandat);
  const computedDeposit =
    enteredDeposit !== null
      ? { montant: enteredDeposit }
      : mandateSecurityDeposit({
          typeBail: d.typeBail ?? null,
          loyerMensuelHorsCharges: rent,
          choixGp1: gp1?.depotGarantieChoix ?? null,
        });
  if (computedDeposit) {
    setAnswer(r, "depot_garantie", computedDeposit.montant > 0 ? "oui" : "non");
    if (computedDeposit.montant > 0) {
      // "non": OUR amount is authoritative, not their internal computation.
      setAnswer(r, "depot_garantie_automatique", "non");
      setAnswer(r, "depot_garantie_montant", computedDeposit.montant);
    }
  }

  // "Concernant le DPE", on the mandate side.
  //
  // A DISTINCT field from the property record one: it states the diagnosis
  // status at mandate time. "Up to date" only if a DPE was really read AND its
  // validity is ESTABLISHED (audit 2026-08-16). Unknown or expired validity: the
  // field is left to the manager.
  if (dpeRead && dpeRead.valide === true) setAnswer(r, "dpe_statut", "a_jour");

  // Works cap without prior consent: a share of the rent, with a floor. Set HERE,
  // not only by the standalone validation screen: the GP module went through
  // this path without the cap ever being sent.
  if (rent !== null) {
    setAnswer(r, "mandat_gestion_travaux_plafond", worksSpendingCap(terms, rent).montant);
  }

  // Rent cap overrun assumed by the landlord.
  //
  // A rent above the cap is only lawful as a RENT SUPPLEMENT justified by
  // exceptional features. It is declared as such, with its amount: letting it
  // pass as ordinary rent would make the lease challengeable.
  const cmp = compareRentToCap(d.encadrementLoyerPlafondM2, deed?.surface ?? null, d.loyerMensuel);
  if (d.encadrementLoyerDeclare && cmp?.depasse) {
    setAnswer(r, "loyer_complement", "oui");
    setAnswer(r, "loyer_complement_montant", cmp.ecartEuros);
  } else {
    // "NON" BY DEFAULT, AN AGENCY DECISION (the agency, 2026-08-25). A rent supplement
    // is the exception (rent control zones only, exceptional features). Without an
    // observed overrun the answer is "non", and setting it beats letting the
    // MyNotary template choose.
    setAnswer(r, "loyer_complement", "non");
  }

  // Household waste tax, read on the property tax. The most delicate amount to
  // read (next to the GEMAPI column): only sent if read.
  // Same trap as the surface (2026-08-17): the TEOM may be arbitrated or entered
  // by hand, hence arrive as a string; a type check silently dropped it.
  const teomRead = writtenNumber(tax?.teom);
  if (teomRead !== null && teomRead > 0) {
    setAnswer(r, "charges_teom", "oui");
    setAnswer(r, "charges_teom_montant", teomRead);
  }

  // Property already let: the sitting tenant and their lease.
  setAnswer(r, "loue_actuellement", yesNo(d.bienActuellementLoue));
  if (d.bienActuellementLoue) {
    const l0 = d.locataires?.[0];
    const tenantName = [l0?.prenom, l0?.nom].filter(Boolean).join(" ").trim();
    setAnswer(r, "loue_actuellement_nom_locataire", tenantName || null);
    setAnswer(r, "loue_actuellement_loyer", rent);
    setAnswer(r, "loue_actuellement_depot_garantie_montant", amount(d.depotGarantie));
    setAnswer(r, "loue_actuellement_bail_duree", d.dureeBailMois ? `${d.dureeBailMois} mois` : null);
    const leaseType =
      d.typeBail === "nu"
        ? "habitation_nue"
        : d.typeBail === "meuble" || d.typeBail === "etudiant" || d.typeBail === "mobilite"
          ? "habitation_meublee"
          : null;
    setAnswer(r, "loue_actuellement_type_bail", leaseType);
  }

  // Common parts management, if the charge statement reveals some.
  if (charges?.lignes?.length) {
    setAnswer(r, "mandat_gestion_partie_commune", "oui");
    // DEDUPLICATED (audit 2026-08-25): an item split over two lots ("CHARGES
    // ASCENSEURS" of the dwelling AND the garage) printed the same label twice.
    setAnswer(
      r,
      "mandat_gestion_partie_commune_liste",
      Array.from(new Set(charges.lignes.map((x) => (x.label ?? "").trim()).filter(Boolean))).join(", ")
    );
  }

  // The last word goes to the manager.
  //
  // A value cleared on the validation screen must STAY cleared: the field is
  // removed instead of restoring the default proposal.
  if (overrides) {
    for (const [id, v] of Object.entries(overrides)) {
      if (v === null || v === undefined || (typeof v === "string" && !v.trim())) {
        delete r[id];
      } else {
        r[id] = v;
      }
    }
  }

  return r;
}

/* ------------------------------------------------------------ what is MISSING */

/**
 * Mandate fields MyNotary offers that the journey DOES NOT COLLECT.
 *
 * This list is honest about progress: it says exactly what remains to enter in
 * the MyNotary UI after our send. Almost all of it is the commercial
 * relationship between agency and landlord (fees, mandate duration): agency
 * decisions, not data readable in a file.
 */
export const UNCOLLECTED_MANDATE_FIELDS: Array<{ id: string; libelle: string; motif: string }> = [
  {
    id: "mandat_gestion_duree",
    libelle: "Durée du mandat de gestion",
    motif: "décision d'agence",
  },
  {
    id: "mandat_gestion_honoraires_pourcentage",
    libelle: "Pourcentage des honoraires de gestion",
    motif: "décision d'agence",
  },
  {
    id: "mandat_gestion_honoraires_versement",
    libelle: "Modalités de versement des honoraires",
    motif: "décision d'agence",
  },
  {
    id: "mandat_gestion_rapport",
    libelle: "Périodicité du rapport de gestion",
    motif: "décision d'agence",
  },
  {
    id: "mandat_gestion_depot_conservation",
    libelle: "Conservation des dépôts de garantie par le mandataire",
    motif: "décision d'agence",
  },
  {
    id: "mandat_gestion_travaux",
    libelle: "Plafond de travaux autorisé sans accord",
    motif: "à demander au bailleur - candidat pour le parcours",
  },
  {
    id: "mandat_gestion_reversement_jour",
    libelle: "Jour de reversement des loyers au mandant",
    motif: "décision d'agence",
  },
  {
    id: "mandat_gestion_indice_revision_liste",
    libelle: "Indice de révision des honoraires",
    motif: "décision d'agence",
  },
];
