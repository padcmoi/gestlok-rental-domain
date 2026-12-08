/**
 * The letting agencies a file can belong to, and their public details (legal notices and contact).
 *
 * The details are data of the applications: each one passes its own to `createRentalDomain({ agencies })`,
 * the library only knows their shape.
 */

/** The key the application gives an agency, the one its files refer to it by. */
export type AgencyKey = string;

export type AgencyInfo = {
  name: string;

  /** Professional card of the real estate agent (CPI reference) */
  professionalCard: string | null;

  /** Body that provides the financial guarantee */
  financialGuarantor: string | null;
  /** Amount of the financial guarantee, formatted for display */
  financialGuaranteeAmount: string | null;

  /** Insurer of the professional liability */
  liabilityInsurer: string | null;

  /** Postal address of the head office */
  address: string;
  postalCode: string;
  city: string;

  /** Public contact phone number */
  phone: string | null;

  /** Public website */
  website: string | null;
};

/** A configured agency: its details and the key files refer to it by. */
export type Agency = Readonly<AgencyInfo & { key: AgencyKey }>;

/**
 * The agencies service of the domain, built from the details the application passes, in the order it passes them
 * (the display order). An agency the application did not configure is unknown: get() answers null for it.
 */
export function createAgencyDirectory(agencies: Partial<Record<AgencyKey, AgencyInfo>> = {}) {
  const configured: Agency[] = [];
  for (const [key, info] of Object.entries(agencies)) {
    if (info) {
      configured.push(Object.freeze({ ...info, key }));
    }
  }
  const list = Object.freeze(configured);

  return Object.freeze({
    /** The details of one agency, or null when the application did not configure it. */
    get: (key: AgencyKey) => list.find((agency) => agency.key === key) ?? null,
    /** Every configured agency, in display order. */
    all: () => list,
  });
}
