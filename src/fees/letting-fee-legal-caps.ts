/**
 * LEGAL CAPS ON LETTING FEES - REFERENCE TABLE.
 *
 * The agency's request 2026-07-28: "the tenant pays the fees at the legal rate
 * based on floor area and the non-tight, tight or very tight zone, do the
 * research and extract a table of these legal rates to point to, and update
 * that table every day".
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THIS FILE IS THE SINGLE SOURCE OF TRUTH FOR THE CAPS.
 *
 * No other module may hold an amount in €/m²: everything goes through
 * `lettingFeeCapsForZone()`. That is what lets a yearly revision apply
 * everywhere at once, without missing a screen.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THESE AMOUNTS ARE NO LONGER 12 / 10 / 8 / 3
 *
 * These caps, set in 2014, had never moved. The order of 17 July 2025
 * (NOR ATDL2515648A, OJ of 24 July 2025) indexed them on the rent reference
 * index: the change from Q3 2024 to Q3 2025, i.e. **+0.87 %**, applies since
 * 1 January 2026.
 *
 * The four amounts below match to the cent with this rate:
 *   12 × 1.0087 = 12.1044 → 12.10      10 × 1.0087 = 10.087 → 10.09
 *    8 × 1.0087 =  8.0696 →  8.07       3 × 1.0087 =  3.0261 →  3.03
 *
 * This match is a CHECK, not the source: the amounts come from the cited
 * sources, the computation only confirms them.
 *
 * ⚠ THREE SOURCING TRAPS, found while checking:
 *
 * 1. DO NOT read the amounts in decree 2014-890: its consolidated version on
 *    Légifrance still shows 12 / 10 / 8 / 3 €. The decree was never
 *    rewritten; the revision goes through an order.
 * 2. The order of 17 July 2025 contains NO figure: it only sets the
 *    principle. The amounts exist only in the ANNEX of the order of
 *    13 November 2025, which amends it.
 * 3. Many sites publish "10.10" and "8.10". That is WRONG: the amounts are
 *    10.09 and 8.07. Using 10.10 would expose to a refund claim.
 *
 * ⚠ NEVER RECOMPUTE THESE AMOUNTS FROM THE RENT INDEX. The yearly revision is
 * not automatic: it requires an order. Without a new order, the 2026 amounts
 * stay in force beyond 1 January 2027. Hence the daily check, which goes and
 * LOOKS FOR the order instead of assuming it.
 *
 * ⚠ APPLICATION OVER TIME: these caps apply to leases signed from 1 January
 * 2026. An earlier lease falls under the previous scale: the LEASE DATE
 * counts, not the invoice date. Hence keeping expired scales and the
 * `dateISO` parameter.
 *
 * ⚠ THE CAP IS NOT AN ENTITLEMENT: article 5 I of the law of 6 July 1989
 * also requires that the tenant's share never exceeds the landlord's. The
 * billable amount is therefore the SMALLER of the two. See
 * `honorairesLocation` in `mynotary-agence.ts`.
 */

/** Zone in the sense of letting fee caps (decree no. 2014-890). */
export type FeeCapZone = "tres_tendue" | "tendue" | "reste";

export type LettingFeeCaps = {
  /** Viewing, file preparation, lease drafting - €/m² incl. VAT. */
  redaction: number;
  /** Move-in inventory - €/m² incl. VAT, the same nationwide. */
  etatDesLieux: number;
};

export type LettingFeeCapScale = {
  /** Date from which this scale applies (YYYY-MM-DD). */
  enVigueurDepuis: string;
  /** The text that sets it. */
  texte: string;
  plafonds: Record<FeeCapZone, LettingFeeCaps>;
  /** URLs consulted, so the check can be redone. */
  sources: string[];
  /** Last successful automatic check (YYYY-MM-DD), set by the script. */
  dernierControle?: string;
};

/**
 * Successive scales, oldest first.
 *
 * Expired scales are KEPT: a mandate signed in 2025 was billed on the 2025
 * scale, and having to justify it two years later without knowing which cap
 * applied then would make any audit impossible.
 */
export const LETTING_FEE_CAP_SCALES: LettingFeeCapScale[] = [
  {
    enVigueurDepuis: "2014-09-15",
    texte: "décret n° 2014-890 du 1er août 2014",
    plafonds: {
      tres_tendue: { redaction: 12, etatDesLieux: 3 },
      tendue: { redaction: 10, etatDesLieux: 3 },
      reste: { redaction: 8, etatDesLieux: 3 },
    },
    sources: ["https://www.legifrance.gouv.fr/loda/id/JORFTEXT000029337625"],
  },
  {
    enVigueurDepuis: "2026-01-01",
    texte: "arrêté du 13 novembre 2025 (NOR VLOL2530987A), annexe - modifie l'arrêté du 17 juillet 2025 ; indexation IRL +0,87 %",
    plafonds: {
      tres_tendue: { redaction: 12.1, etatDesLieux: 3.03 },
      tendue: { redaction: 10.09, etatDesLieux: 3.03 },
      reste: { redaction: 8.07, etatDesLieux: 3.03 },
    },
    sources: [
      // The text that actually carries the amounts: its ANNEX.
      "https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000052611411",
      // The one that only sets the principle of the revision, without figures.
      "https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000051949607",
      "https://www.service-public.gouv.fr/particuliers/actualites/A18576",
      "https://www.insee.fr/fr/statistiques/8655863",
    ],
    dernierControle: "2026-09-15",
  },
];

/**
 * The scale applicable on a given date (today by default).
 *
 * The date is a parameter rather than reading the clock internally: that is
 * what lets a computation be replayed "as it was" on the day a mandate was
 * signed, and lets tests cover the switch from one scale to the next.
 */
export function applicableLettingFeeCapScale(dateISO?: string) {
  const day = dateISO ?? new Date().toISOString().slice(0, 10);
  return LETTING_FEE_CAP_SCALES.reduce((selected, scale) => (scale.enVigueurDepuis <= day ? scale : selected));
}

/** Caps in €/m² for a zone, on a given date. */
export function lettingFeeCapsForZone(zone: FeeCapZone, dateISO?: string) {
  return applicableLettingFeeCapScale(dateISO).plafonds[zone];
}

/** Human-readable label of a zone, for the manager's screen. */
export function feeCapZoneLabel(zone: FeeCapZone) {
  return zone === "tres_tendue" ? "zone très tendue" : zone === "tendue" ? "zone tendue" : "hors zone tendue";
}

/*
 * ⚠ plafondLocataire was REMOVED (audit of 16/08/2026): a duplicate of the
 * production computation, never called, with a contradictory rounding.
 * The only computation of the tenant's fees is honorairesLocation in
 * mynotary-agence.ts: do not recreate a second path.
 */

/* --------------------------------------- what GP1 announces, compared */

export type Gp1LettingFeeCapComparison = {
  /** The raw label, as GP1 holds it. */
  libelle: string;
  /** The €/m² value read from it. Null if the label carries none. */
  valeurGp1: number | null;
  /** The zone announced by the label, if present. */
  zoneAnnoncee: FeeCapZone | null;
  /** The TOTAL cap of that zone on that date (drafting + inventory). */
  plafondTotal: number | null;
  /** Cap minus GP1 value. Positive = GP1 is below the cap. */
  ecart: number | null;
  /** What will actually apply: the smaller of the two. */
  applicable: number | null;
  /** Does the label match, to the cent, an earlier scale? */
  baremeAnterieur: string | null;
  /** The sentence to display, which proves itself. */
  phrase: string;
};

/** The €/m² value written in a GP1 label ("Zone tendue (13€/m2)"). */
function valuePerSquareMetre(label: string) {
  const match = /(\d{1,3}(?:[.,]\d{1,2})?)\s*€?\s*\/?\s*m(?:²|2)\b/i.exec(label);
  if (!match?.[1]) return null;
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

/** The zone named in a GP1 label. */
function zoneFromLabel(label: string) {
  const normalized = label.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // ⚠ "TRÈS TENDUE" CONTAINS "TENDUE": the order of the tests decides the result.
  if (/tres\s*tendue/.test(normalized)) return "tres_tendue" satisfies FeeCapZone;
  if (/tendue/.test(normalized)) return "tendue" satisfies FeeCapZone;
  if (/hors\s*zone|non\s*tendue|reste/.test(normalized)) return "reste" satisfies FeeCapZone;
  return null;
}

const formatCents = (n: number) => n.toFixed(2).replace(".", ",");

/**
 * CONFRONTS WHAT GP1 ANNOUNCES WITH THE LEGAL TABLE, WITHOUT DECIDING.
 *
 * ⚠⚠ THIS IS NOT A RESERVATION: GP1 DID PROVIDE IT (the agency's correction,
 * 2026-08-16). The screen said "what GP1 could not provide" and called the
 * value "a label, not a rate". Both were wrong: GP1 does carry a value in
 * €/m², and it is an expected value, not a rate.
 *
 * ⚠ THE CAP IS NOT AN ENTITLEMENT. If the agency announces less than the legal
 * maximum, its amount applies: using the cap would bill the tenant more than
 * the agency's price. So `applicable` is the smaller of the two, and we only
 * REPORT the gap.
 */
export function compareGp1LettingFeesToCaps(label: string, dateISO?: string) {
  const gp1Value = valuePerSquareMetre(label);
  const announcedZone = zoneFromLabel(label);
  const scale = applicableLettingFeeCapScale(dateISO);
  const totalCap =
    announcedZone === null
      ? null
      : Math.round((scale.plafonds[announcedZone].redaction + scale.plafonds[announcedZone].etatDesLieux) * 100) / 100;

  // Does the label match an older scale? The answer explains the gap instead
  // of just noting it: an agency did not "make a 12-cent mistake", it kept a
  // value that indexation has moved.
  let earlierScale: string | null = null;
  if (gp1Value !== null && announcedZone !== null) {
    for (const olderScale of LETTING_FEE_CAP_SCALES) {
      if (olderScale.enVigueurDepuis >= scale.enVigueurDepuis) continue;
      const total =
        Math.round((olderScale.plafonds[announcedZone].redaction + olderScale.plafonds[announcedZone].etatDesLieux) * 100) / 100;
      if (total === gp1Value) earlierScale = olderScale.texte;
    }
  }

  const gap = gp1Value === null || totalCap === null ? null : Math.round((totalCap - gp1Value) * 100) / 100;
  const applicable = gp1Value === null || totalCap === null ? (gp1Value ?? totalCap) : Math.min(gp1Value, totalCap);

  let phrase: string;
  if (gp1Value === null) {
    phrase = `GP1 indique « ${label} » pour les honoraires du locataire, sans valeur en €/m². Le montant se calcule sur la table des plafonds légaux.`;
  } else if (totalCap === null) {
    phrase = `GP1 donne ${formatCents(gp1Value)} €/m² pour les honoraires du locataire, sans nommer la zone. La zone se déduit de la commune, et le plafond légal s'y applique.`;
  } else if (gap === 0) {
    phrase = `GP1 donne ${formatCents(gp1Value)} €/m² pour les honoraires du locataire (${feeCapZoneLabel(announcedZone!)}), exactement le plafond légal en vigueur. Rien à corriger.`;
  } else if (gap! > 0) {
    phrase =
      `GP1 donne ${formatCents(gp1Value)} €/m² pour les honoraires du locataire (${feeCapZoneLabel(announcedZone!)}). ` +
      `Le plafond légal est de ${formatCents(totalCap)} €/m² depuis le ${scale.enVigueurDepuis.split("-").reverse().join("/")} ` +
      `(${formatCents(scale.plafonds[announcedZone!].redaction)} rédaction + ${formatCents(scale.plafonds[announcedZone!].etatDesLieux)} état des lieux). ` +
      `GP1 est donc ${formatCents(gap!)} €/m² EN DESSOUS` +
      (earlierScale ? `, ce qui correspond au barème précédent (${earlierScale})` : "") +
      `. C'est le tarif de l'agence qui s'applique, soit ${formatCents(applicable!)} €/m² : un plafond n'est pas un dû.`;
  } else {
    phrase =
      `⚠ GP1 donne ${formatCents(gp1Value)} €/m² pour les honoraires du locataire (${feeCapZoneLabel(announcedZone!)}), ` +
      `soit ${formatCents(-gap!)} €/m² AU-DESSUS du plafond légal de ${formatCents(totalCap)} €/m². ` +
      `Le montant facturable est plafonné à ${formatCents(applicable!)} €/m² - au-delà, le locataire peut en demander restitution.`;
  }

  return {
    libelle: label,
    valeurGp1: gp1Value,
    zoneAnnoncee: announcedZone,
    plafondTotal: totalCap,
    ecart: gap,
    applicable,
    baremeAnterieur: earlierScale,
    phrase,
  } satisfies Gp1LettingFeeCapComparison;
}

/* ------------------------------------------------- zone of a municipality */

/** The zone retained for a municipality, with why. */
type FeeCapZoneResolution = {
  zone: FeeCapZone;
  /** True when the classification deserves a human check. */
  aVerifier: boolean;
  explication: string;
};

/**
 * Zone applicable to a municipality, in the sense of decree no. 2014-890.
 *
 * ⚠ THE ZONING IS NOT THE SAME FOR EVERY SUBJECT, and that is the trap:
 * France has several zonings with similar names (vacant housing tax,
 * A/Abis/B1/B2/C of tax schemes, ELAN rent control). The decree points
 * precisely to:
 *   - "very tight zone" → ZONE A BIS (art. D. 304-1 of the construction code,
 *     order of 1 August 2014, annex I);
 *   - "tight zone"      → the annex of decree no. 2013-392 of 10 May 2013
 *     (vacant housing tax), MINUS the A bis municipalities.
 *
 * TWO ACCEPTED RESERVATIONS, to lift before going live:
 *
 * 1. The list of A bis municipalities is NOT embedded. It covers Paris and
 *    part of the inner suburbs, outside the area this module was written for.
 *    An A bis municipality would thus be classified
 *    "tight" and billed 10.09 instead of 12.10 €/m²: the agency would bill
 *    LESS than its entitlement, never more. That is the direction of error we
 *    accept.
 *
 * 2. Our table distinguishes "tight" municipalities (category 1) from
 *    "tourist" municipalities (category 2). Whether the latter belong to the
 *    annex of the 2013 decree is not established with certainty. So they are
 *    classified as "rest of the territory": again, under-billing is legal,
 *    over-billing exposes to a refund claim.
 *
 * In both cases the manager sees the retained zone on the validation screen
 * and can correct the amount.
 */
export function feeCapZoneFromTightMarketCategory(tightMarketCategory: 0 | 1 | 2) {
  if (tightMarketCategory === 1) {
    return {
      zone: "tendue",
      aVerifier: false,
      explication:
        "commune de l'annexe du décret du 10 mai 2013 (zone tendue). Les communes de la zone A bis, plafonnées plus haut, ne sont pas distinguées ici.",
    } satisfies FeeCapZoneResolution;
  }
  if (tightMarketCategory === 2) {
    return {
      zone: "reste",
      aVerifier: true,
      explication:
        "commune classée « touristique » : son appartenance à la zone tendue au sens des honoraires n'est pas établie. Le plafond le plus bas est retenu par prudence - à vérifier.",
    } satisfies FeeCapZoneResolution;
  }
  return {
    zone: "reste",
    aVerifier: false,
    explication: "commune hors zone tendue.",
  } satisfies FeeCapZoneResolution;
}
