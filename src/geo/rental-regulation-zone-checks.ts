/**
 * Geographic cross-check (see specification § 8).
 * Three checks based on the commune (the agency's decision 2026-07-15:
 * asbestos/lead/electricity/gas belong to the Diagnostics section, not here).
 *
 * Sources, researched and double-checked on 15-16/07/2026:
 * - TIGHT MARKET ZONE: the full official list is embedded
 *   (tight-market-zone-communes.ts, generated from the ministry CSV on
 *   data.gouv.fr, decree 2013-392 as consolidated by decree 2025-1267).
 *   Reliability: exhaustive list.
 * - RENT CONTROL: the 69 communes of the 9 territories in force (decrees
 *   2019-315, 2020-41, 2020-1619, 2021-688, 2021-1143, 2021-1144, 2021-1145,
 *   2023-981, 2023-1046, checked on Légifrance and service-public.gouv.fr
 *   F1314). Experimental scheme until 25/11/2026: check again at the end of
 *   2026 (bill to make it permanent in the Senate).
 * - RENTAL PERMIT: NO national register exists (checked on data.gouv, ANIL,
 *   service-public F34210). Perimeters are below commune level (addresses,
 *   streets or cadastral sections), so we can never assert that a given
 *   address is subject without the council decision: hence a 3rd "to check"
 *   state for communes where a scheme is known.
 */

import type { TitleDeedExtraction, GeoVerifications } from "../owner-file/owner-file-types";
import { TIGHT_MARKET_ZONE_BY_COMMUNE } from "./tight-market-zone-communes";

/** Same normalisation as the tight market zone dataset generator. */
function normalizeName(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[-'’]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Candidate departments from the postcode (a postcode is not a commune, but
 * its prefix identifies the department, except Corsica and overseas).
 */
function candidateDepartments(postcode: string) {
  if (postcode.startsWith("97")) return [postcode.slice(0, 3)];
  if (postcode.startsWith("20")) return ["2A", "2B"];
  return [postcode.slice(0, 2)];
}

/** 1 = full tight market zone; 2 = tourist (tax only); 0 = not tight. */
export function tightMarketZoneCategory(city: string, postcode: string) {
  const name = normalizeName(city);
  for (const department of candidateDepartments(postcode)) {
    const category = TIGHT_MARKET_ZONE_BY_COMMUNE[`${department}|${name}`];
    if (category) return category;
  }
  return 0;
}

/**
 * Rent control (ELAN cap, art. 140): the 69 communes in force in July 2026,
 * by territory. Normalised names.
 */
const RENT_CONTROL_COMMUNES = new Set(
  [
    // Paris (decree 2019-315, since 01/07/2019)
    "PARIS",
    // Lille and its associated communes (decree 2020-41, since 01/03/2020)
    "LILLE",
    "HELLEMMES",
    "LOMME",
    // EPT Plaine Commune, 9 communes (decree 2020-1619, since 01/06/2021)
    "AUBERVILLIERS",
    "EPINAY SUR SEINE",
    "L ILE SAINT DENIS",
    "LA COURNEUVE",
    "PIERREFITTE SUR SEINE",
    "SAINT DENIS",
    "SAINT OUEN SUR SEINE",
    "STAINS",
    "VILLETANEUSE",
    // Lyon / Villeurbanne (decree 2021-1143, since 01/11/2021)
    "LYON",
    "VILLEURBANNE",
    // EPT Est Ensemble, 9 communes (decree 2021-688, since 01/12/2021)
    "BAGNOLET",
    "BOBIGNY",
    "BONDY",
    "LE PRE SAINT GERVAIS",
    "LES LILAS",
    "MONTREUIL",
    "NOISY LE SEC",
    "PANTIN",
    "ROMAINVILLE",
    // Montpellier (decree 2021-1144, since 01/07/2022)
    "MONTPELLIER",
    // Bordeaux (decree 2021-1145, since 15/07/2022)
    "BORDEAUX",
    // CA Pays Basque, 24 communes (decree 2023-981, since 25/11/2024)
    "AHETZE",
    "ANGLET",
    "ARBONNE",
    "ARCANGUES",
    "ASCAIN",
    "BASSUSSARRY",
    "BAYONNE",
    "BIARRITZ",
    "BIDART",
    "BIRIATOU",
    "BOUCAU",
    "CIBOURE",
    "GUETHARY",
    "HENDAYE",
    "JATXOU",
    "LAHONCE",
    "LARRESSORE",
    "MOUGUERRE",
    "SAINT JEAN DE LUZ",
    "SAINT PIERRE D IRUBE",
    "URCUIT",
    "URRUGNE",
    "USTARITZ",
    "VILLEFRANQUE",
    // Grenoble-Alpes Métropole, 13 communes in full (decree 2023-1046,
    // since 20/01/2025)
    "BRESSON",
    "CLAIX",
    "DOMENE",
    "EYBENS",
    "LE FONTANIL CORNILLON",
    "GIERES",
    "LA TRONCHE",
    "MEYLAN",
    "MURIANETTE",
    "POISAT",
    "SEYSSINS",
    "VARCES ALLIERES ET RISSET",
    "VENON",
  ].map(normalizeName)
);

/** Grenoble-Alpes Métropole: 8 communes covered only IN PART. */
const PARTIAL_RENT_CONTROL_COMMUNES = new Set(
  [
    "ECHIROLLES",
    "FONTAINE",
    "GRENOBLE",
    "LE PONT DE CLAIX",
    "SAINT EGREVE",
    "SAINT MARTIN D HERES",
    "SASSENAGE",
    "SEYSSINET PARISET",
  ].map(normalizeName)
);

/**
 * Rental permit (rule approved by the agency 2026-07-16):
 * - commune FULLY covered → "required" (document to provide);
 * - commune PARTLY covered → "part of the commune is concerned, to check"
 *   (the property manager decides on the address);
 * - commune in neither list → "not concerned" (no known scheme, there is no
 *   national register).
 * Entry criterion for a list: council decision checked on the town hall or
 * EPCI website. Grows with each new commune met in a real file.
 */
const FULL_RENTAL_PERMIT_COMMUNES = new Set(
  [
    // No commune checked as "whole territory" so far: each commune stays
    // "partial" until its council decision proves full coverage.
  ].map(normalizeName)
);

const PARTIAL_RENTAL_PERMIT_COMMUNES = new Set(
  [
    // Checked on official municipal sources (research 07/2026):
    // Asnières = named addresses, Gennevilliers = cadastral sectors,
    // Clichy = listed buildings, Villeneuve-la-Garenne = sectors.
    "ASNIERES SUR SEINE",
    "GENNEVILLIERS",
    "CLICHY",
    "VILLENEUVE LA GARENNE",
    // Scheme known from a rental permit notice (perimeter to confirm)
    "LE MUY",
    // Long-known schemes (perimeters to confirm)
    "MARSEILLE",
    "AUBERVILLIERS",
    "SAINT-DENIS",
    "AUBAGNE",
    "LILLE",
    "ROUBAIX",
    "TOURCOING",
    "TROYES",
    "MULHOUSE",
    "AVIGNON",
    "BEZIERS",
    "MARTIGUES",
    "LA CIOTAT",
  ].map(normalizeName)
);

export function geoChecks(extraction: TitleDeedExtraction) {
  const rawCity = (extraction.ville || "").toUpperCase().trim();
  const city = normalizeName(rawCity);
  const postcode = (extraction.cp || "").trim();

  const tightCategory = tightMarketZoneCategory(rawCity, postcode);
  const rentControl = RENT_CONTROL_COMMUNES.has(city);
  const partialRentControl = PARTIAL_RENT_CONTROL_COMMUNES.has(city);
  const fullPermit = FULL_RENTAL_PERMIT_COMMUNES.has(city);
  const partialPermit = !fullPermit && PARTIAL_RENTAL_PERMIT_COMMUNES.has(city);

  const verifications: GeoVerifications = {
    permisLouer: {
      applies: fullPermit,
      aVerifier: partialPermit,
      label: "Permis de louer",
      kind: "doc",
      detail: fullPermit
        ? `${rawCity} impose le permis de louer sur tout son territoire : l'autorisation municipale sera à joindre au dossier.`
        : partialPermit
          ? `${rawCity} a instauré un permis de louer sur une partie de son territoire (secteurs ou adresses) - votre gestionnaire vérifie si votre bien est concerné.`
          : `Aucun permis de louer connu à ${rawCity || "cette adresse"} - confirmation finale par votre gestionnaire (il n'existe pas de registre national).`,
    },
    encadrementLoyer: {
      applies: rentControl || partialRentControl,
      aVerifier: partialRentControl,
      label: "Encadrement des loyers",
      kind: "info",
      detail: rentControl
        ? `${rawCity} applique l'encadrement des loyers : le loyer est plafonné au loyer de référence majoré.`
        : partialRentControl
          ? `${rawCity} applique l'encadrement des loyers sur UNE PARTIE de son territoire - vérification selon l'adresse.`
          : `Pas d'encadrement des loyers à ${rawCity || "cette adresse"} à ce jour.`,
    },
    zoneTendue: {
      applies: tightCategory === 1,
      label: "Zone tendue",
      kind: "info",
      detail:
        tightCategory === 1
          ? `${rawCity} est en zone tendue : préavis locataire réduit à 1 mois, loyer de relocation encadré.`
          : tightCategory === 2
            ? `${rawCity} est en zone « touristique et tendue » (effets fiscaux uniquement : ni préavis réduit, ni encadrement du loyer).`
            : `${rawCity || "Cette commune"} n'est pas en zone tendue (liste officielle, décret 2013-392 consolidé).`,
    },
  };
  return verifications;
}
