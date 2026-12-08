/**
 * Reads letting fees as GP1 writes them.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHAT THE REAL FILES SAY (survey of 2026-08-14)
 *
 * `owner_rental_fees` is never empty and is rarely a number: most files carry
 * a hand-written sentence. The shapes met, with fictitious figures:
 *
 *   « Un mois de loyer charges comprises »
 *   « 8% TTC du loyer annuel charges incluses »
 *   « Offert (EDL à 3€/m2 en sus) »
 *   « UN MOIS DE LOYER POUR LE PROPRIETAIRE, UN MOIS POUR LE LOCATAIRE »
 *   « 6% du loyer annuel hors charges »
 *   then per-m² prices in every spelling
 *
 * There is no agency rule, there is one negotiation per file, as the agency
 * confirms: the owner fees are set freely, file by file.
 * Computing one month of rent for everyone would overwrite a "free" granted
 * to the landlord, or a negotiated percentage, in both directions, and on money.
 *
 * So this module decides nothing: it READS the sentence, recognizes it when
 * it can, and SAYS so when it cannot. An unrecognized wording is not an
 * error, it is a question for the property manager.
 *
 * The raw value is always kept. Even when recognized, the original sentence
 * travels with the computation: it is what was negotiated, not our reading.
 */

export type LettingFeeBasis =
  /** « Un mois de loyer charges comprises », « Un mois de loyer hors charges » (one month of rent, with or without charges). */
  | { forme: "moisDeLoyer"; mois: number; charges: "incluses" | "exclues"; brut: string }
  /** « 8 % TTC du loyer annuel charges incluses », « 6 % du loyer annuel hors charges » (a percentage of the annual rent). */
  | { forme: "pourcentageAnnuel"; taux: number; charges: "incluses" | "exclues"; brut: string }
  /** « 12 €/m² », « 14 €/m² + 90 € », « 14,26 €/m² + 90 € ». */
  | { forme: "auMetreCarre"; euros: number; supplement: number; brut: string }
  /** A flat amount, already settled for this file. */
  | { forme: "montantFixe"; euros: number; brut: string }
  /** « Offert (EDL à 3 €/m2 en sus) »: nothing for the letting service, the inventory charged separately. */
  | { forme: "offert"; edlAuMetreCarre: number | null; brut: string }
  /**
   * Nothing recognized, AND THAT IS A VALID ANSWER.
   * Never fall back to "one month of rent": it is the most frequent case,
   * hence the tempting assumption, and assuming here means billing a month to
   * someone who was promised it for free.
   */
  | { forme: "aPreciser"; brut: string; raison: string };

/** Reduces a GP1 value to its comparable form, HTML entities included. */
function normalize(v: string) {
  return v
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function parseFrenchNumber(v: string) {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * What GP1 wrote, as we understand it.
 *
 * The order of the matchers matters. « 14 €/m² + 90 € » contains a flat
 * amount; tested after the flat-amount rule, it would be read as plain
 * « 90 € ».
 */
export function parseGp1LettingFeeBasis(raw: string | number | null | undefined) {
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return { forme: "aPreciser", brut: "", raison: "GP1 ne porte aucune valeur." } satisfies LettingFeeBasis;
  }

  const text = String(raw).trim();
  const t = normalize(text);

  // ── « Offert » (free), possibly with the inventory reserved ────────────
  if (/^offert\b|^gratuit\b/.test(t)) {
    const inventoryMatch = t.match(/(\d+(?:[.,]\d+)?)\s*(?:€|euros?)?\s*\/?\s*m\s*(?:²|2)/);
    return {
      forme: "offert",
      edlAuMetreCarre: inventoryMatch ? parseFrenchNumber(inventoryMatch[1]) : null,
      brut: text,
    } satisfies LettingFeeBasis;
  }

  // ── Two distinct shares: no decision made ───────────────────────────
  if (/proprietaire/.test(t) && /locataire/.test(t)) {
    return {
      forme: "aPreciser",
      brut: text,
      raison:
        "La phrase fixe à la fois la part du propriétaire et celle du locataire : " +
        "à ventiler par le gestionnaire, jamais à deviner.",
    } satisfies LettingFeeBasis;
  }

  // ── One or more months of rent ───────────────────────────────────────
  const monthsMatch = t.match(/(un|1|deux|2|demi|0[.,]5)\s*(?:\/2)?\s*mois\s+de\s+loyer/);
  if (monthsMatch) {
    const months =
      monthsMatch[1] === "un" || monthsMatch[1] === "1" ? 1 : monthsMatch[1] === "deux" || monthsMatch[1] === "2" ? 2 : 0.5;
    return {
      forme: "moisDeLoyer",
      mois: months,
      // « chargé » / « charges comprises » → charges included. Without a
      // mention nothing is assumed: « hors charges » is explicit in GP1 when it
      // applies, and silence leans towards rent with charges, the dominant
      // wording.
      charges: /hors\s+charges?/.test(t) ? "exclues" : "incluses",
      brut: text,
    } satisfies LettingFeeBasis;
  }

  // ── Percentage of the annual rent ─────────────────────────────────────────
  const percentMatch = t.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (percentMatch && /loyer\s+annuel|annuel|encaisse/.test(t)) {
    const rate = parseFrenchNumber(percentMatch[1]);
    if (rate !== null) {
      return {
        forme: "pourcentageAnnuel",
        taux: rate,
        charges: /hors\s+charges?/.test(t) ? "exclues" : "incluses",
        brut: text,
      } satisfies LettingFeeBasis;
    }
  }

  // ── Per square metre, with an optional surcharge ────────────────────────────
  // No `\b` after « m² ». The « ² » character is not a word character: no
  // boundary can follow it, and « 12€/m² » was not recognized while
  // « 14€/m2 » was. Both spellings coexist in GP1, a few files apart.
  const PER_SQM_PATTERN = /(\d+(?:[.,]\d+)?)\s*(?:€|euros?)?\s*\/?\s*m\s*(?:²|2)(?![0-9a-z])/;
  const perSqmMatch = t.match(PER_SQM_PATTERN);
  if (perSqmMatch) {
    // Several scales in one sentence (« 8 €/m2 zone non tendue ;
    // 10 €/m2 zone tendue ; 12 €/m2 zone très tendue »): the module does not
    // pick the zone in the property manager's place.
    const allMatches = [...t.matchAll(new RegExp(PER_SQM_PATTERN.source, "g"))];
    if (allMatches.length > 1) {
      return {
        forme: "aPreciser",
        brut: text,
        raison: "La phrase énonce plusieurs barèmes au m² selon la zone : le gestionnaire " + "désigne celui qui s’applique.",
      } satisfies LettingFeeBasis;
    }
    const euros = parseFrenchNumber(perSqmMatch[1]);
    const surchargeMatch = t.match(/\+\s*(\d+(?:[.,]\d+)?)\s*(?:€|euros?)/);
    if (euros !== null) {
      return {
        forme: "auMetreCarre",
        euros,
        supplement: surchargeMatch ? (parseFrenchNumber(surchargeMatch[1]) ?? 0) : 0,
        brut: text,
      } satisfies LettingFeeBasis;
    }
  }

  // ── A flat amount ──────────────────────────────────────────────────────
  if (/^-?\d+(?:[.,]\d+)?\s*(?:€|euros?)?$/.test(t)) {
    const euros = parseFrenchNumber(t.replace(/[^\d.,-]/g, ""));
    if (euros !== null) return { forme: "montantFixe", euros, brut: text } satisfies LettingFeeBasis;
  }

  return {
    forme: "aPreciser",
    brut: text,
    raison: "Formulation non reconnue : à convertir en montant par le gestionnaire.",
  } satisfies LettingFeeBasis;
}

export type LettingFeeInputs = {
  loyerHorsCharges: number | null;
  charges: number | null;
  surface: number | null;
};

export type LettingFeeAmount = { montant: number; calcul: string; brut: string } | { manque: string; brut: string };

/**
 * The amount, and THE SENTENCE THAT PROVES IT.
 *
 * Never a bare number. « 498,00 € » cannot be checked; « 41,50 m² ×
 * 12,00 €/m² » can be at a glance. See the zero-wrong-figure rule.
 *
 * A missing input stops the computation. A missing surface is not zero: it
 * means "unknown", and a 0 € fee sent with the mandate is lost revenue that
 * nobody will notice.
 */
export function computeLettingFeeAmount(base: LettingFeeBasis, d: LettingFeeInputs) {
  // Spaced thousands: « 8 460,00 € » reads at a glance, « 8460,00 € » must be
  // counted digit by digit. The computation is meant to be checked.
  const formatEuros = (n: number) =>
    n
      .toFixed(2)
      .replace(".", ",")
      .replace(/\B(?=(\d{3})+(?!\d))/, " ") + " €";
  // Every return goes through it, so the function keeps returning a LettingFeeAmount.
  const result = (amount: LettingFeeAmount) => amount;

  if (base.forme === "aPreciser") {
    return result({ manque: base.raison, brut: base.brut });
  }

  if (base.forme === "offert") {
    if (base.edlAuMetreCarre === null) {
      return result({ montant: 0, calcul: "offert au bailleur", brut: base.brut });
    }
    if (d.surface === null) {
      return result({
        manque: "La surface manque : l’état des lieux réservé ne peut pas être chiffré.",
        brut: base.brut,
      });
    }
    const m = d.surface * base.edlAuMetreCarre;
    return result({
      montant: m,
      calcul: `entremise offerte, état des lieux ${d.surface} m² × ${formatEuros(base.edlAuMetreCarre)}/m² = ${formatEuros(m)}`,
      brut: base.brut,
    });
  }

  if (base.forme === "montantFixe") {
    return result({ montant: base.euros, calcul: `montant arrêté au dossier`, brut: base.brut });
  }

  if (base.forme === "auMetreCarre") {
    if (d.surface === null) {
      return result({ manque: "La surface manque : le barème au m² ne peut pas être appliqué.", brut: base.brut });
    }
    const m = d.surface * base.euros + base.supplement;
    const breakdown =
      base.supplement > 0
        ? `${d.surface} m² × ${formatEuros(base.euros)}/m² + ${formatEuros(base.supplement)} = ${formatEuros(m)}`
        : `${d.surface} m² × ${formatEuros(base.euros)}/m² = ${formatEuros(m)}`;
    return result({ montant: m, calcul: breakdown, brut: base.brut });
  }

  // The two forms based on the rent.
  if (d.loyerHorsCharges === null) {
    return result({ manque: "Le loyer manque : les honoraires ne peuvent pas être chiffrés.", brut: base.brut });
  }
  if (base.charges === "incluses" && d.charges === null) {
    // Unknown charges are NOT replaced by zero: the rent with charges would be
    // underestimated, and the fees with it.
    return result({
      manque: "Les charges manquent, alors que la base les inclut.",
      brut: base.brut,
    });
  }
  const baseRent = base.charges === "incluses" ? d.loyerHorsCharges + (d.charges ?? 0) : d.loyerHorsCharges;
  const baseRentLabel = base.charges === "incluses" ? "loyer chargé" : "loyer hors charges";

  if (base.forme === "moisDeLoyer") {
    const m = baseRent * base.mois;
    const months = base.mois === 1 ? "un mois" : `${String(base.mois).replace(".", ",")} mois`;
    return result({
      montant: m,
      calcul: `${months} de ${baseRentLabel} (${formatEuros(baseRent)}) = ${formatEuros(m)}`,
      brut: base.brut,
    });
  }

  const annualRent = baseRent * 12;
  const m = (annualRent * base.taux) / 100;
  return result({
    montant: m,
    calcul:
      `${String(base.taux).replace(".", ",")} % du ${baseRentLabel} annuel ` +
      `(${formatEuros(baseRent)} × 12 = ${formatEuros(annualRent)}) = ${formatEuros(m)}`,
    brut: base.brut,
  });
}
