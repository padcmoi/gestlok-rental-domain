/**
 * RENTAL INVESTMENT TAX SCHEMES.
 *
 * The agency's request, 2026-07-27, for the MyNotary API, which expects
 * `mandat_gestion_dispositif_fiscal` + `mandat_gestion_dispositif_description`.
 *
 * ⚠ THE QUESTION IS ABOUT THE PURCHASE, NOT ABOUT WHAT CAN BE SUBSCRIBED TODAY.
 * That changes everything: a Pinel signed in 2020 binds the landlord for 6, 9
 * or 12 years, so it still runs in 2026, and until 2036 at the latest. The
 * list therefore holds TWO families:
 *   - schemes still open to subscription;
 *   - schemes closed BUT whose commitments are still running.
 * Never remove a closed scheme from this list while its commitments may last:
 * the property could no longer be declared.
 *
 * Why it matters: these schemes impose rent CAPS and tenant income caps.
 * Ignoring them makes the landlord lose the tax advantage, sometimes
 * retroactively.
 *
 * Sources checked on 2026-07-27 (web search):
 *  - Jeanbrun: purchases from 21/02/2026 to 31/12/2028, depreciation,
 *    9-year commitment, no zoning (replaces Pinel).
 *  - Denormandie: older property with works, extended until 31/12/2027.
 *  - Loc'Avantages: suspended on 01/01/2025 then RESTORED and extended until
 *    31/12/2027 by the 2025 finance act; Anah agreement, 6 years minimum,
 *    dwelling excluded if EPC rating F or G.
 *  - Pinel / Pinel+: closed to new investments on 31/12/2024.
 *  - Cosse "Louer abordable": replaced by Loc'Avantages in 2022.
 *  - Censi-Bouvard: closed end of 2022 (9-year commitments → until ~2031).
 *
 * REVIEW every year: finance acts open and close these schemes. Check at least
 * the "still open" list in January.
 */

export type RentalTaxScheme = {
  /** Stable identifier: never rename it, it is sent with the mandate. */
  cle: string;
  /** Label shown to the landlord. */
  libelle: string;
  /** One help line, so the landlord recognises it without being a tax expert. */
  aide: string;
  /** Still open to subscription today, or only running a commitment. */
  ouvert: boolean;
};

export const RENTAL_TAX_SCHEMES: RentalTaxScheme[] = [
  // ---- Still open to subscription ----
  {
    cle: "jeanbrun",
    libelle: "Jeanbrun",
    aide: "Logement neuf acquis à partir du 21 février 2026 - amortissement, engagement de 9 ans",
    ouvert: true,
  },
  {
    cle: "denormandie",
    libelle: "Denormandie",
    aide: "Logement ancien avec travaux, dans une commune éligible",
    ouvert: true,
  },
  {
    cle: "loc_avantages",
    libelle: "Loc'Avantages (convention Anah)",
    aide: "Loyer volontairement sous le marché, en échange d'une réduction d'impôt",
    ouvert: true,
  },
  {
    cle: "malraux",
    libelle: "Malraux",
    aide: "Restauration d'un immeuble en secteur sauvegardé ou site patrimonial",
    ouvert: true,
  },
  {
    cle: "monuments_historiques",
    libelle: "Monuments historiques",
    aide: "Bien classé ou inscrit à l'inventaire",
    ouvert: true,
  },
  {
    cle: "deficit_foncier",
    libelle: "Déficit foncier",
    aide: "Travaux déduits des revenus fonciers puis du revenu global",
    ouvert: true,
  },

  // ---- Closed, but with commitments still running ----
  {
    cle: "pinel",
    libelle: "Pinel ou Pinel+",
    aide: "Achat jusqu'au 31 décembre 2024 - engagement de 6, 9 ou 12 ans, souvent encore en cours",
    ouvert: false,
  },
  {
    cle: "duflot",
    libelle: "Duflot",
    aide: "Achat en 2013-2014 - engagement de 9 ans, prorogeable",
    ouvert: false,
  },
  {
    cle: "scellier",
    libelle: "Scellier",
    aide: "Achat entre 2009 et 2012 - engagement de 9 à 15 ans",
    ouvert: false,
  },
  {
    cle: "robien_borloo",
    libelle: "Robien ou Borloo ancien",
    aide: "Achat entre 2003 et 2009 - engagement pouvant aller jusqu'à 15 ans",
    ouvert: false,
  },
  {
    cle: "cosse",
    libelle: "Cosse « Louer abordable »",
    aide: "Convention Anah signée entre 2017 et 2022 - remplacé depuis par Loc'Avantages",
    ouvert: false,
  },
  {
    cle: "censi_bouvard",
    libelle: "Censi-Bouvard",
    aide: "Résidence avec services (étudiante, seniors, tourisme) - achat jusqu'à fin 2022",
    ouvert: false,
  },
  {
    cle: "girardin",
    libelle: "Girardin / Pinel Outre-mer",
    aide: "Investissement locatif en Outre-mer",
    ouvert: false,
  },

  // ---- Fallback ----
  {
    cle: "autre",
    libelle: "Un autre dispositif",
    aide: "Précisez lequel - votre gestionnaire vérifiera les obligations",
    ouvert: true,
  },
];

/** Label of a scheme from its key (for the mandate). */
export function rentalTaxSchemeLabel(key: string | null | undefined) {
  if (!key) return null;
  return RENTAL_TAX_SCHEMES.find((d) => d.cle === key)?.libelle ?? null;
}

/**
 * Text sent to MyNotary to describe the scheme.
 *
 * ⚠ CROSS-CHECKED ON 2026-07-27 AGAINST BOTH MyNotary SPECIFICATIONS
 * (`external-filtered.yaml` AND `external.yaml`, 8,715 lines): **MyNotary
 * imposes NO list**. The words "Pinel", "Denormandie", "Malraux", "Anah"…
 * appear nowhere. The three description fields are plain free strings:
 *   - `mandat_gestion_dispositif_description`  → on the MANAGEMENT MANDATE
 *   - `avantage_fiscal_dispositif`             → on the PROPERTY
 *   - `loyer_defiscalisation_liste`            → on the LEASE (rent)
 * Each one is preceded by a yes/no (`mandat_gestion_dispositif_fiscal`,
 * `avantage_fiscal_statut`, `loyer_defiscalisation`).
 *
 * Consequence: our list hits no constraint, and WE guarantee the consistency
 * of the label sent. Hence this single function: one text, built one way, for
 * the three fields, rather than three free inputs that would diverge.
 */
export function rentalTaxSchemeDescriptionForMyNotary(key: string | null | undefined, detail?: string | null) {
  const trimmedDetail = (detail ?? "").trim();
  if (key === "autre") return trimmedDetail || null;
  const label = rentalTaxSchemeLabel(key);
  if (!label) return null;
  return trimmedDetail ? `${label} - ${trimmedDetail}` : label;
}
