/**
 * RENT CAP (rent control): comparison and excess.
 *
 * The agency's request, 2026-07-28: at submission, the submitter can declare the
 * property in a rent-capped zone and enter the cap in EUR/m2. The maximum rent
 * follows from it, and any excess must be flagged: to the submitter first, then
 * to the manager on the transition screen.
 *
 * WHY A MODULE RATHER THAN A CALCULATION IN THE SCREEN: the same comparison is
 * used in three places (submission box, transition screen, MyNotary sending).
 * Three copies would end up diverging, and that is exactly the kind of gap that
 * produces a wrong figure somewhere without anyone knowing which one is right.
 *
 * AN EXCESS IS NOT ALWAYS A FAULT: the law allows a rent supplement justified by
 * exceptional features of the dwelling. So we do not block: we warn, ask for
 * confirmation, and keep a record.
 */

/**
 * "12,80" or "12.8 €" -> 12.8. Null when nothing usable.
 *
 * ⚠ The remaining-digit test is not a detail: `Number("")` is ZERO, not NaN.
 * Without it, an input such as "abc" (or a field where only the unit was typed)
 * would give a cap of 0 EUR/m2, hence a zero maximum rent, hence an excess alert
 * on every single file.
 */
export function parseEnteredNumber(value: string | number | null | undefined) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (!value) return null;
  const cleaned = String(value)
    .replace(/[^\d,.-]/g, "")
    .replace(",", ".");
  if (!/\d/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export type RentCapComparison = {
  /** Entered cap, in EUR/m2. */
  plafondM2: number;
  /** Area used for the calculation, in m2. */
  surface: number;
  /** Maximum allowed rent = cap x area, rounded to the cent. */
  loyerMaximum: number;
  /** Rent actually requested, when known. */
  loyerDemande: number | null;
  /** Does the requested rent exceed the maximum? */
  depasse: boolean;
  /** Excess in euros (0 when compliant). */
  ecartEuros: number;
  /** Excess as a percentage of the maximum (0 when compliant). */
  ecartPourcent: number;
};

/**
 * Compares the requested rent with the cap.
 *
 * Returns null when the cap or the area is missing: without both there is no
 * maximum rent, and showing "0 €" would be worse than showing nothing, since the
 * submitter would believe their rent is forbidden.
 */
export function compareRentToCap(
  capPerSquareMetre: string | number | null | undefined,
  /**
   * ⚠⚠ ACCEPTS A STRING, AND IT IS NOT A CONVENIENCE (25/08/2026, THIRD
   * occurrence of the same trap). This signature required `number` for the
   * area alone, while the cap and the rent already went through
   * `parseEnteredNumber`. But the area used in the flow is ARBITRATED by the
   * manager (the diagnostic's one prevails): it therefore arrives as a STRING,
   * "52.40". The type test rejected it, the function returned null, and the cap
   * comparison NEVER ran from the GP module: a legitimate rent supplement would
   * never have reached the mandate, and the excess box would never have lit up,
   * silently.
   *
   * Same family as the living area (17/08) and the fees block (25/08): the
   * lesson is not "convert at the call site", it is that EVERY input that can be
   * arbitrated gets converted, never tested by its type.
   */
  livingArea: string | number | null | undefined,
  requestedRent: string | number | null | undefined
) {
  const cap = parseEnteredNumber(capPerSquareMetre);
  const area = parseEnteredNumber(livingArea);
  if (cap === null || cap <= 0) return null;
  if (area === null || !Number.isFinite(area) || area <= 0) return null;

  const maxRent = Math.round(cap * area * 100) / 100;
  const rent = parseEnteredNumber(requestedRent);

  // Unknown rent: still return the maximum, it pre-fills the rent box at
  // submission time.
  if (rent === null || rent <= 0) {
    const withoutRent: RentCapComparison = {
      plafondM2: cap,
      surface: area,
      loyerMaximum: maxRent,
      loyerDemande: null,
      depasse: false,
      ecartEuros: 0,
      ecartPourcent: 0,
    };
    return withoutRent;
  }

  const excess = Math.round((rent - maxRent) * 100) / 100;
  const exceeds = excess > 0;
  const result: RentCapComparison = {
    plafondM2: cap,
    surface: area,
    loyerMaximum: maxRent,
    loyerDemande: rent,
    depasse: exceeds,
    ecartEuros: exceeds ? excess : 0,
    // Relative to the maximum: "8 % above the cap" is understood at once,
    // whereas a percentage of the requested rent says nothing.
    ecartPourcent: exceeds ? Math.round((excess / maxRent) * 1000) / 10 : 0,
  };
  return result;
}

/** Warning shown to the submitter before confirmation. */
export const RENT_CAP_EXCEEDED_WARNING =
  "Attention, ce montant est supérieur au montant du loyer plafonné. Ce n'est possible que dans certaines conditions. Confirmez-vous ce montant ?";

/** Flag sentence for the manager, with the excess in figures. */
export function rentCapExcessMessage(comparison: RentCapComparison) {
  return `Loyer supérieur au plafond de ${comparison.ecartEuros.toFixed(2)} € (+${comparison.ecartPourcent} %) - maximum autorisé ${comparison.loyerMaximum.toFixed(2)} € pour ${comparison.surface} m² à ${comparison.plafondM2} €/m².`;
}
