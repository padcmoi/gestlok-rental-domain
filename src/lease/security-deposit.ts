/**
 * THE SECURITY DEPOSIT OF THE MANDATE.
 *
 * Audit of 25/08/2026 (file 6273): the mandate printed a BLANK security
 * deposit. No path sent it, and the MyNotary template defaults ("automatic
 * calculation") showed without ever computing, for lack of the number of
 * months.
 *
 * Two sources, in this order:
 * 1. GP1: the `type_of_lease_choice` column spells the rule out ("2 mois de
 *    loyer hors charges"). It is the file's condition, entered before us: we
 *    READ it, we do not replace it.
 * 2. The law (article 22 of the law of 6 July 1989): 1 month of rent
 *    excluding charges for an unfurnished let, 2 months furnished. The
 *    mobility lease FORBIDS any security deposit: zero is not an omission,
 *    it is the rule.
 *
 * ⚠ The returned amount always carries its PROOF: a bare number cannot be
 * checked (zero wrong figures rule).
 */

import type { LeaseType } from "../owner-file/owner-file-types";

export type ComputedSecurityDeposit = {
  montant: number;
  /** "2 × 1 160,00 € = 2 320,00 €", the proof of the figure. */
  calcul: string;
  /** Where the applied rule comes from. */
  origine: "gp1" | "regle";
};

function formatEuros(n: number) {
  return (
    n
      .toFixed(2)
      .replace(".", ",")
      .replace(/\B(?=(\d{3})+(?!\d))/, " ") + " €"
  );
}

/**
 * The number of months written in `type_of_lease_choice`, or null.
 *
 * ⚠ Only the wordings seen so far are recognised ("1 mois", "2 mois de loyer
 * hors charges", "un mois", "deux mois"): an unknown sentence returns null
 * rather than a guessed value.
 */
export function securityDepositMonthsFromGp1(raw: string | null | undefined) {
  if (!raw || !String(raw).trim()) return null;
  const t = String(raw).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const m = t.match(/(\d+(?:[.,]\d+)?|un|deux)\s*mois\s+de\s+loyer/);
  if (!m) return null;
  const rawMonths = m[1];
  const n = rawMonths === "un" ? 1 : rawMonths === "deux" ? 2 : Number(rawMonths.replace(",", "."));
  if (!Number.isFinite(n) || n <= 0 || n > 2) return null;
  return n;
}

/**
 * The security deposit amount, with its proof.
 *
 * Returns null when the rent is missing, or when neither GP1 nor the lease
 * type gives the rule: an invented deposit has no place in a deed.
 */
export function mandateSecurityDeposit(input: {
  typeBail: LeaseType | null | undefined;
  loyerMensuelHorsCharges: number | null;
  /** GP1's `type_of_lease_choice`, as is. */
  choixGp1?: string | null;
}) {
  const rent = input.loyerMensuelHorsCharges;
  if (rent === null || !Number.isFinite(rent) || rent <= 0) return null;

  // The mobility lease forbids a security deposit (ELAN law): the answer
  // exists, and it is zero.
  if (input.typeBail === "mobilite") {
    return {
      montant: 0,
      calcul: "bail mobilité : la loi interdit tout dépôt de garantie",
      origine: "regle",
    } satisfies ComputedSecurityDeposit;
  }

  const gp1Months = securityDepositMonthsFromGp1(input.choixGp1);
  if (gp1Months !== null) {
    const amount = Math.round(gp1Months * rent * 100) / 100;
    return {
      montant: amount,
      calcul: `GP1 : « ${String(input.choixGp1).trim()} » : ${gp1Months} × ${formatEuros(rent)} = ${formatEuros(amount)}`,
      origine: "gp1",
    } satisfies ComputedSecurityDeposit;
  }

  const months = input.typeBail === "nu" ? 1 : input.typeBail === "meuble" || input.typeBail === "etudiant" ? 2 : null;
  if (months === null) return null;
  const amount = Math.round(months * rent * 100) / 100;
  return {
    montant: amount,
    calcul: `règle légale (${input.typeBail === "nu" ? "location nue : 1 mois" : "meublé : 2 mois"} de loyer hors charges) : ${months} × ${formatEuros(rent)} = ${formatEuros(amount)}`,
    origine: "regle",
  } satisfies ComputedSecurityDeposit;
}
