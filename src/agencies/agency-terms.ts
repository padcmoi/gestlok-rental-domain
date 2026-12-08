/**
 * The agency's own terms: its group insurance contracts, its fees, the defaults of its mandates and the texts it shows.
 *
 * They are data of the application, passed to `createRentalDomain({ agencyTerms })`: the library holds the rules that
 * use them, never their values. Two agencies running the same rules pass two different sets of terms.
 */

import type { Gp1AgencyStructure } from "../gp1/gp1-file-import";
import type { AgencyMandateParameter } from "../mandate/agency-mandate-terms";
import type { MandateCondition } from "../mandate/mandate-conditions";

/** A group rent guarantee insurance contract of the agency, as its mandates write it. */
export type GroupInsuranceContract = {
  /** Contract number written in the mandate. */
  numero: string;
  /** Label proposed on the validation screen. */
  libelle: string;
  /** Premium rate written in the mandate, in % of the rent and charges: what the insurer charges. */
  primeAuMandat: number;
  /** The agency's fees on this contract, in % incl. tax, written on their own line of the mandate. */
  honorairesContratTtc: number;
  /** The same fees excl. tax, when the mandate writes them: a rate nobody signed is never computed. */
  honorairesContratHt?: number;
  /**
   * What the landlord pays all in, in %. Never written in the mandate: it is subtracted from GP1's overall rate
   * (`management_fees`, insurance included) to get the management fees alone.
   */
  coutTotalBailleur: number;
};

export type AgencyTerms = {
  /** Insurer of the group rent guarantee contracts, written in the mandate. */
  rentGuaranteeInsurer: string;
  /**
   * The two group contracts: rent guarantee alone, and rent guarantee with rental vacancy. The number depends on the
   * cover the landlord takes: proposing the wrong one attaches them to a cover they did not accept.
   */
  groupInsuranceContracts: { gli: GroupInsuranceContract; gliVacance: GroupInsuranceContract };
  /** Lease drafting billed to the landlord, in € incl. tax, added to the month of rent. */
  leaseDraftingFeeInclTax: number;
  /** Works the agent may order without the owner's consent: a share of the monthly rent, never below the floor. */
  worksSpendingCap: { rentShare: number; floorInclTax: number };
  /** The mandate parameters that do not depend on the dwelling: MyNotary question ids and their values. */
  mandateParameters: AgencyMandateParameter[];
  /** The conditions proposed in the validation window, with the agency's default answers. */
  defaultMandateConditions: MandateCondition[];
  /** The company that carries the mandate, by agency structure of the GP1 file. */
  mandateHolders: Record<Gp1AgencyStructure, string>;
  /** The contract clauses no submission carries yet: listed on screen, to be copied by hand into MyNotary. */
  mandateTextsToCopyManually: Array<{ cle: string; titre: string }>;
  /** The information texts shown to the owner next to the insurance choices. */
  infoTexts: {
    locarecours: string;
    pno: string;
    gli: string;
    rentalVacancy: string;
    sittingTenantGli: string;
  };
};
