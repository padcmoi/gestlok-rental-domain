/**
 * SPLIT THE GP1 RATE INTO MANAGEMENT FEES AND AN INSURANCE SHARE.
 *
 * -------------------------------------------------------------------------
 * RULE CHECKED ON THE MANDATES ACTUALLY ISSUED (2026-08-15)
 *
 * The GP1 form itself names the field "Montant des honoraires de gestion
 * TTC (GLI incluse)". The agency's ruling: that is the reference, we start there.
 *
 * Gap between `management_fees` and the rate written on the mandate, over the
 * readable mandates of the database:
 *
 *   almost all   gap = the GLI share             -> GLI alone
 *   a few        gap = GLI + vacancy cover share -> vacance_locative = 1
 *   one          no gap                          -> 6209, input error
 *
 * So all of them exact but one, and that one explained. The split is no
 * longer a hypothesis.
 *
 * THE MANDATE IS THE REFERENCE, BUT IT IS WRITTEN BY HAND. 6209 carries the
 * total where it should carry the management rate alone: the writer copied
 * the total. That is exactly what automation removes, one more reason to
 * compute the split rather than read it back from a previous mandate.
 */

import type { AgencyTerms } from "../agencies/agency-terms";

/** What GP1 carries for a file, and what drives the split. */
export type Gp1ManagementRate = {
  /** `management_fees`: the TOTAL, GLI included. */
  totalTtc: number | null;
  /** `vacance_locative`: 1 when the option is taken. */
  vacanceLocative: boolean;
  /**
   * `taux_gli` when GP1 fills it in.
   * ALMOST ALWAYS EMPTY: the exception, not the rule. But when it is
   * there, IT wins: the file overrides the agency setting.
   */
  tauxGliDuDossier?: number | null;
};

export type ManagementFeeSplit =
  | {
      gestion: number;
      partAssurance: number;
      total: number;
      /** The working, to display. A bare rate cannot be checked. */
      calcul: string;
      /** True when the insurance share comes from GP1 and not from the group contract. */
      selonLeDossier: boolean;
    }
  | { manque: string };

/**
 * What the rental vacancy cover adds to the total, per the GP1 form: the gap
 * between what the landlord pays with and without it.
 */
export function vacancyCoverSurcharge(terms: AgencyTerms) {
  const { gli, gliVacance } = terms.groupInsuranceContracts;
  return Math.round((gliVacance.coutTotalBailleur - gli.coutTotalBailleur) * 100) / 100;
}

/**
 * Separates management from insurance.
 *
 * NOTHING IS INVENTED WHEN THE TOTAL IS MISSING. A 0 % management rate would
 * reach the mandate as a granted free service, and nobody would catch it.
 */
export function splitManagementFees(terms: AgencyTerms, gp1: Gp1ManagementRate) {
  if (gp1.totalTtc === null || !Number.isFinite(gp1.totalTtc)) {
    return { manque: "GP1 ne porte aucun taux d’honoraires pour ce dossier." } satisfies ManagementFeeSplit;
  }

  const gliShare = gp1.tauxGliDuDossier ?? terms.groupInsuranceContracts.gli.coutTotalBailleur;
  const vacancyShare = gp1.vacanceLocative ? vacancyCoverSurcharge(terms) : 0;
  const insuranceShare = gliShare + vacancyShare;
  const management = Math.round((gp1.totalTtc - insuranceShare) * 100) / 100;

  // A NEGATIVE OR ZERO MANAGEMENT RATE IS NOT A RESULT, IT IS A WARNING.
  // It flags a total mistyped in GP1, like 6209, whose total column already
  // held the management rate alone.
  if (management <= 0) {
    return {
      manque:
        `Le taux de GP1 (${formatNumber(gp1.totalTtc)} %) ne couvre pas la part d’assurance ` +
        `(${formatNumber(insuranceShare)} %) : il ne comprend probablement pas la GLI. ` +
        "À vérifier avant tout envoi.",
    } satisfies ManagementFeeSplit;
  }

  const computation = gp1.vacanceLocative
    ? `${formatNumber(gp1.totalTtc)} % − ${formatNumber(gliShare)} % de GLI − ${formatNumber(vacancyShare)} % de vacance locative`
    : `${formatNumber(gp1.totalTtc)} % − ${formatNumber(gliShare)} % de GLI`;

  return {
    gestion: management,
    partAssurance: insuranceShare,
    total: gp1.totalTtc,
    calcul: `${computation} = ${formatNumber(management)} % TTC de gestion`,
    selonLeDossier: gp1.tauxGliDuDossier != null,
  } satisfies ManagementFeeSplit;
}

function formatNumber(n: number) {
  return String(n).replace(".", ",");
}
