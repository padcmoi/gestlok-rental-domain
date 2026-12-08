import type { ExtractedLease } from "../documents/extracted-document-types";
import { pageNumberingGaps } from "../documents/printed-page-numbering";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * WHAT TO KNOW ABOUT A LEASE BEFORE USING IT.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER, 09/09/2026, after replaying file 6718: "you must ask for
 * the complete lease, and note the inconsistencies for the manager."
 *
 * ⚠ WHY THIS FILE EXISTS. The lease of 6718 was read, and the reading returned
 * a rent lower than the one the contract spells out in words, a 9-month term
 * taken from the printed heading of an option not chosen, and
 * a start date that appears NOWHERE. None of it was visible: the reading was
 * consistent with itself, and nobody could notice without opening the document.
 *
 * ⚠⚠ ALL THESE CHECKS ARE FREE. They run on what has already been read and
 * paid for, so existing files benefit immediately. None calls the engine.
 *
 * ⚠ WE REPORT, WE DO NOT DECIDE (rule 22). No finding corrects a value or
 * discards a document: they are shown to the manager, who opens the document
 * and decides.
 */

/** The severity of a finding. It drives the colour, never the reverse. */
export type LeaseFindingSeverity =
  /** An action is expected: request, check, decide. */
  | "alerte"
  /** Worth knowing before using the value, no immediate action. */
  | "surveillance";

export type LeaseFinding = {
  gravite: LeaseFindingSeverity;
  /** The finding, written for the manager. */
  texte: string;
  /**
   * ⚠ True when the document must be requested again from the landlord. This is
   * what turns the lease box to "to re-upload" and adds the request to the email.
   */
  aReclamer?: boolean;
};

/** A usable number, or null. */
function finiteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** "655 €" without useless decimals. */
function formatEuros(value: number) {
  return `${value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €`;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WAS THE WHOLE LEASE UPLOADED?
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠ WE DO NOT COUNT SHEETS, WE READ THE PRINTED PAGE NUMBERS. Counting the
 * file's pages says nothing: our reading cap also cuts pages, and an eight-page
 * lease of which we read only six would wrongly look truncated. A GAP in the
 * printed numbers can only come from the document.
 *
 * Measured on 6718: the PDF carries the first printed page and the last one
 * only. The pages in between are missing, including the whole body of the
 * contract.
 *
 * ⚠ THE COMPUTATION LIVES IN `printed-page-numbering.ts` (rule 13 bis, a
 * single reader): since the agency's order of 14/09/2026 on diagnostics
 * completeness, reports read the same numbering as the lease. Here we only
 * keep the usable numbers and delegate.
 */
export function missingLeasePages(lease: ExtractedLease | null | undefined) {
  const printedPages = Array.isArray(lease?.pagesImprimees)
    ? lease.pagesImprimees.filter((n) => typeof n === "number").filter((n) => n >= 1)
    : [];
  return pageNumberingGaps(printedPages);
}

/**
 * EVERYTHING TO TELL THE MANAGER ABOUT THIS LEASE.
 *
 * @param lease        the lease reading, as paid for
 * @param otherSources what the OTHER sources say about the same property, to cross-check
 */
export function leaseFindings(
  lease: ExtractedLease | null | undefined,
  otherSources: {
    /** The rent excluding charges that GP1 holds today. */
    loyerGp1?: number | null;
    /** The monthly charges that GP1 holds today. */
    chargesGp1?: number | null;
    /**
     * ⚠ The equipment found by the DIAGNOSTICS, which TAKES PRECEDENCE over the
     * lease. The agency's ruling of 09/09/2026: "keep the diagnostics before the
     * lease". An energy report measures the dwelling, a lease copies a box
     * ticked by hand, sometimes years earlier.
     */
    equipementsDesDiagnostics?: string[] | null;
  } = {}
) {
  const findings: LeaseFinding[] = [];
  if (!lease) return findings;

  /* ── 1. Is the document complete? ─────────────────────────────────────── */
  const missingPages = missingLeasePages(lease);
  if (missingPages.length > 0) {
    findings.push({
      gravite: "alerte",
      aReclamer: true,
      texte:
        `Le bail a été déposé INCOMPLET : le document porte les pages ` +
        `${(lease.pagesImprimees ?? []).join(" et ")}, il manque ` +
        `${missingPages.length === 1 ? "la page" : "les pages"} ${missingPages.join(", ")}. ` +
        `Le corps du contrat (durée, obligations, clauses particulières) n'est pas au ` +
        `dossier : il faut demander le bail complet au bailleur.`,
    });
  }

  /* ── 2. Is it handwritten? ────────────────────────────────────────────── */
  /**
   * ⚠⚠ THE AGENCY'S RULING, 09/09/2026: "a handwritten lease will be checked by
   * the manager, write in the lease box: handwritten lease". We do not pay a
   * second reading by a more expensive model; we name the risk where it is
   * handled, in front of the person who decides.
   */
  if (lease.manuscrit === true) {
    findings.push({
      gravite: "alerte",
      texte:
        `BAIL MANUSCRIT : les montants et les dates sont écrits à la main. Une écriture ` +
        `manuscrite se lit mal, et les valeurs reprises ci-dessous doivent être VÉRIFIÉES ` +
        `sur la pièce avant d'être retenues. Sur le dossier 6718, un loyer de 655 € avait ` +
        `été lu 605 €.`,
    });
  }

  /* ── 3. Are the amounts consistent with each other? ──────────────────── */
  const rent = finiteNumber(lease.loyerMensuel);
  const charges = finiteNumber(lease.chargesMensuelles);
  const deposit = finiteNumber(lease.depotGarantie);

  /**
   * ⚠⚠ THE CHECK THAT WOULD HAVE CAUGHT THE MISREAD RENT ON ITS OWN. The
   * security deposit is capped by law: TWO months of rent excluding charges
   * when furnished, ONE month when unfurnished. On 6718, the deposit is exactly
   * twice the rent written in the contract, not twice the rent that was read.
   *
   * ⚠ We still do not correct the rent: we say the two figures disagree, and
   * give the one the deposit suggests.
   */
  if (rent !== null && deposit !== null && rent > 0) {
    const capInMonths = lease.meuble === true ? 2 : 1;
    const cap = rent * capInMonths;
    if (deposit > cap + 0.5) {
      const suggestedRent = deposit / capInMonths;
      findings.push({
        gravite: "alerte",
        texte:
          `Le dépôt de garantie (${formatEuros(deposit)}) dépasse le maximum légal de ` +
          `${capInMonths} mois de loyer hors charges (${formatEuros(cap)}) pour ` +
          `${lease.meuble === true ? "un meublé" : "une location nue"}. ` +
          `Soit le loyer a été mal lu - le dépôt correspondrait à un loyer de ` +
          `${formatEuros(suggestedRent)} - soit le bail dépasse le plafond. Ouvrez la pièce.`,
      });
    }
  }

  /* ── 4. What the other sources say about the same property ───────────── */
  const gp1Rent = finiteNumber(otherSources.loyerGp1);
  if (rent !== null && gp1Rent !== null && Math.abs(rent - gp1Rent) >= 1) {
    findings.push({
      gravite: "surveillance",
      texte:
        `Le loyer du bail (${formatEuros(rent)}) et celui de GP1 (${formatEuros(gp1Rent)}) ne sont pas ` +
        `les mêmes. Un écart est normal quand le loyer a été révisé depuis la signature ; ` +
        `un écart important peut aussi venir d'une lecture fautive du bail.`,
    });
  }
  const gp1Charges = finiteNumber(otherSources.chargesGp1);
  if (charges !== null && gp1Charges !== null && Math.abs(charges - gp1Charges) >= 1) {
    findings.push({
      gravite: "surveillance",
      texte:
        `Les charges du bail (${formatEuros(charges)}) et celles de GP1 (${formatEuros(gp1Charges)}) ne ` +
        `sont pas les mêmes. C'est la provision à demander au locataire : vérifiez laquelle ` +
        `fait foi avant de rédiger le mandat.`,
    });
  }

  /* ── 5. Does the lease contradict the diagnostics? ────────────────────── */
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE DIAGNOSTICS COME BEFORE THE LEASE. THE AGENCY'S RULING, 09/09/2026:
   * "keep the diagnostics before the lease".
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ THE REAL CASE: the lease of 6718 ticks "shared heating" while the energy
   * report describes an individual gas boiler. The charges statement leans
   * toward the lease (it has a shared heating line). Three documents, two
   * versions.
   *
   * ⚠ WHAT IT CHANGES: an INDIVIDUAL gas boiler requires the indoor gas
   * installation diagnostic, a SHARED boiler does not. So the question is not
   * cosmetic, it decides a document to request.
   *
   * ⚠ WE DO NOT DECIDE HERE, WE REPORT. The energy report remains the source of
   * equipment, and the contradiction shows in the lease box.
   */
  const leaseSharedEquipment = (lease.equipementsCollectifs ?? []).map((x) => String(x).toLowerCase());
  const diagnosticEquipment = (otherSources.equipementsDesDiagnostics ?? []).map((x) => String(x).toLowerCase());
  const leaseStatesSharedHeating = leaseSharedEquipment.some((x) => x.includes("chauffage"));
  const diagnosticsDescribePrivateBoiler = diagnosticEquipment.some((x) => x.includes("chaudiere") || x.includes("chaudière"));
  if (leaseStatesSharedHeating && diagnosticsDescribePrivateBoiler) {
    findings.push({
      gravite: "alerte",
      texte:
        `Le bail déclare un CHAUFFAGE COLLECTIF, alors que les diagnostics décrivent une ` +
        `chaudière propre au logement. Les deux ne peuvent pas être vrais. Ce sont les ` +
        `DIAGNOSTICS qui font foi ici, et c'est donc la chaudière individuelle qui est ` +
        `retenue : elle rend le diagnostic de l'installation intérieure de gaz obligatoire. ` +
        `Ouvrez le bail et le DPE pour confirmer avant d'envoyer le mandat.`,
    });
  }

  return findings;
}
