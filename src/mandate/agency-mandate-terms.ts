/**
 * AGENCY MANDATE TERMS: the rules that turn the agency's terms into the fees,
 * the works ceiling and the validation screen of a management mandate.
 *
 * The agency's values (lease drafting fee, works ceiling, mandate parameters,
 * group insurance contracts) come from the application, in `AgencyTerms`:
 * another agency will have other fees. What stays here is how they apply.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * LETTING FEES ARE NOT FIXED AMOUNTS.
 *
 * A signed mandate shows three amounts in euros, to the cent. They look like
 * flat fees. They were in fact derived from the area (the area times three
 * rates per square metre): freezing them in euros would have given wrong fees
 * on any other dwelling.
 *
 * The fallback calculation, for folders where GP1 holds no letting fee
 * condition, DIFFERS by party:
 *   - the OWNER side is built on the monthly rent (inventory, then brokerage
 *     for the balance), PLUS the lease drafting fee taken from `AgencyTerms`;
 *   - the TENANT pays the legal rate of their zone (12.10 / 10.09 / 8.07 €/m²
 *     + 3.03 €/m² for the inventory), never exceeding the owner's share.
 * See `agencyLettingFees`.
 */

import { feeCapZoneLabel, lettingFeeCapsForZone, type LettingFeeCaps, type FeeCapZone } from "../fees/letting-fee-legal-caps";
import type { AgencyTerms } from "../agencies/agency-terms";
import { parseGp1LettingFeeBasis, computeLettingFeeAmount } from "../fees/gp1-letting-fee-terms";

/** An agency parameter, with the clause that justifies it. */
export type AgencyMandateParameter = {
  /** MyNotary question id. */
  id: string;
  valeur: string | number;
  /** Mandate clause the value is taken from. */
  source: string;
  /** French label for the manager's screen. */
  libelle?: string;
  groupe?: string;
  unite?: string;
  type?: "nombre" | "texte" | "choix";
  choix?: Array<{ valeur: string; libelle: string }>;
  /**
   * Internal MyNotary setting (« la durée est exprimée en mois »,
   * « les honoraires sont calculés en pourcentage »…). It goes with the
   * mandate but has nothing to do in front of a manager: these are switches
   * of their form, not business decisions.
   */
  masque?: boolean;
};

/** A row of the validation screen, ready to display and edit. */
export type MandateValidationField = {
  id: string;
  libelle: string;
  valeur: string | number;
  groupe: string;
  type: "nombre" | "texte" | "choix";
  unite?: string;
  choix?: Array<{ valeur: string; libelle: string }>;
  /**
   * Short version shown in the field, when the transmitted value is too long
   * to read (the agency's request of 2026-07-28 on the fee basis). The
   * TRANSMITTED value remains `valeur`, and the full wording is shown below
   * the field: this screen exists so that one sees what one validates, not to
   * hide a sentence behind a shortcut.
   */
  valeurAffichee?: string;
  /** Where the proposed value comes from. */
  aide?: string;
  /** Warning to display prominently (legal cap reached…). */
  alerte?: string;
};

/* ------------------------------------------------- per square metre rates */

/** Rounded to the cent: fees are invoiced amounts. */
function roundToCents(n: number) {
  return Math.round(n * 100) / 100;
}

/**
 * Rounded DOWN to the cent, for an amount subject to a legal cap.
 *
 * Rounding to the nearest can EXCEED the cap: when the area times 3.03 €/m²
 * ends in half a cent or more, rounding it up bills slightly more than
 * 3.03 €/m², above the maximum allowed.
 */
function floorToCents(n: number) {
  return Math.floor(n * 100) / 100;
}

/**
 * Rounded to the nearest cent, half a cent going UP.
 *
 * Requested by the agency (2026-07-28) for the tenant's « visite, dossier,
 * rédaction du bail » line only, to avoid totals like 491.99 €:
 * 10.09 × 37.5 = 378.375 becomes 378.38 and the total lands on 492.00 €.
 *
 * ⚠ WHAT THIS IMPLIES, AND IT IS ACCEPTED: the amount may exceed the legal
 * cap by at most HALF A CENT (378.38 € for 37.5 m² is 10.0901 €/m² instead
 * of 10.09). It is an ordinary commercial rounding, nothing like a real
 * overrun, but it is no longer the strictly cautious truncation of before,
 * and it must be known.
 */
function roundHalfUpToCents(n: number) {
  return Math.round(n * 100) / 100;
}

export type AgencyLettingFees = {
  redactionLocataire: number;
  etatDesLieuxLocataire: number;
  totalLocataire: number;
  redactionBailleur: number;
  entremiseBailleur: number;
  etatDesLieuxBailleur: number;
  totalBailleur: number;
  /** Zone used for the tenant's cap. */
  zone: FeeCapZone;
  /** Legal rates applied, in €/m². */
  tarifs: LettingFeeCaps;
  /** What the law would have allowed the tenant, before the landlord limit. */
  plafondLegalLocataire: number;
  /**
   * True when the LANDLORD's share, and not the legal cap, limits what can be
   * billed to the tenant.
   *
   * To report: the manager could think of an error when seeing an amount
   * below the zone cap, while it is the law that imposes it (the tenant's
   * share cannot exceed the landlord's).
   */
  limiteParBailleur: boolean;
  /** The monthly rent the owner side is computed from. */
  cibleUnMoisDeLoyer: number;
};

/**
 * Letting fees, fallback calculation for folders without a written condition
 * in GP1 (see `agencyLettingFeesFromGp1`).
 *
 * THE TWO PARTIES DO NOT FOLLOW THE SAME RULE:
 *
 *   OWNER - the monthly rent covers the inventory (at the legal rate) and the
 *   brokerage (the balance); the lease drafting fee of `AgencyTerms` is ADDED
 *   on top, not included. It is a free commercial price: the law does NOT cap
 *   what the agency bills the landlord.
 *
 *   TENANT - legal caps of decree no. 2014-890, which depend on the ZONE:
 *   12.10 / 10.09 / 8.07 €/m² for viewing + file + lease, and 3.03 €/m² for
 *   the inventory (2026 schedule). These rates come from
 *   `letting-fee-legal-caps.ts`, never from a number written here.
 *
 * ⚠ ABOVE ALL: THE TENANT'S SHARE CAN NEVER EXCEED THE LANDLORD'S (article 5
 * I of the law of 6 July 1989). The per m² cap is thus not owed: the billable
 * amount is the SMALLER of the two. On a modest rent and a large area, the
 * landlord's share is the limit: billing the cap in that case would expose
 * to a refund. The limit is thus applied service by service, and REPORTED
 * (`limiteParBailleur`).
 *
 * Returns null if the area or the rent is missing: better a mandate where
 * the manager types the fees than fees computed on a guessed value.
 */
export function agencyLettingFees(
  terms: AgencyTerms,
  livingArea: number | null | undefined,
  monthlyRent: number | null | undefined,
  zone: FeeCapZone = "reste",
  leaseDateIso?: string
) {
  const s = typeof livingArea === "number" ? livingArea : NaN;
  const rent = typeof monthlyRent === "number" ? monthlyRent : NaN;
  if (!Number.isFinite(s) || s <= 0) return null;
  if (!Number.isFinite(rent) || rent <= 0) return null;

  const rates = lettingFeeCapsForZone(zone, leaseDateIso);

  /* ---- OWNER side: the month of rent covers the inventory and the
   * brokerage; the lease drafting fee is billed on top, not included in it. */
  const landlordInventoryFee = floorToCents(s * rates.etatDesLieux);
  // The brokerage absorbs what remains of the month of rent after the inventory.
  // Never negative: on a rent so low that the legal inventory rate exceeds it,
  // it stops at zero rather than billing in reverse.
  const landlordBrokerageFee = Math.max(0, roundToCents(rent - landlordInventoryFee));
  const landlordDraftingFee = terms.leaseDraftingFeeInclTax;

  /* ---- TENANT side: legal cap of the zone, bounded by the landlord's share
   * for the SAME letting (drafting + brokerage). */
  const landlordLettingFee = roundToCents(landlordBrokerageFee + landlordDraftingFee);
  // The only line rounded to the nearest cent (the agency's choice): the others
  // stay truncated down.
  const draftingCap = roundHalfUpToCents(s * rates.redaction);
  const tenantDraftingFee = Math.min(draftingCap, landlordLettingFee);
  const tenantInventoryFee = Math.min(floorToCents(s * rates.etatDesLieux), landlordInventoryFee);

  return {
    redactionLocataire: tenantDraftingFee,
    etatDesLieuxLocataire: tenantInventoryFee,
    totalLocataire: roundToCents(tenantDraftingFee + tenantInventoryFee),
    redactionBailleur: landlordDraftingFee,
    entremiseBailleur: landlordBrokerageFee,
    etatDesLieuxBailleur: landlordInventoryFee,
    totalBailleur: roundToCents(landlordDraftingFee + landlordBrokerageFee + landlordInventoryFee),
    zone,
    tarifs: rates,
    plafondLegalLocataire: roundToCents(draftingCap + landlordInventoryFee),
    limiteParBailleur: draftingCap > landlordLettingFee,
    cibleUnMoisDeLoyer: roundToCents(rent),
  } satisfies AgencyLettingFees;
}

/**
 * LETTING FEES ACCORDING TO GP1, when GP1 holds them.
 *
 * ⚠⚠ THE AGENCY'S INSTRUCTION (25/08/2026, audit of 6273): "here it is the
 * owner, you state the fees you found in GP1."
 * The condition is negotiated folder by folder and entered in GP1 BEFORE
 * we step in (`owner_rental_fees` for the landlord, `rental_fee_amount` for
 * the tenant): we READ it, we never replace it with the agency rule.
 * On 6273, the agency rule would have billed the legal cap, well below the
 * amount GP1 holds.
 *
 * Split into the MyNotary boxes: the inventory at the legal rate
 * (3.03 €/m², truncated down), the REMAINDER in viewings / file / drafting,
 * the brokerage at zero. Tenant side: the GP1 amount, bounded by the zone's
 * legal cap AND by the landlord's total (the comparison is made on the
 * TOTAL, the agency's decision of 28/07).
 *
 * Returns null when GP1 says nothing usable on the landlord side: the caller
 * then falls back on `agencyLettingFees` (the agency rule), which remains the
 * fallback for folders without a written condition.
 */
export function agencyLettingFeesFromGp1(
  terms: AgencyTerms,
  livingArea: number | null | undefined,
  monthlyRent: number | null | undefined,
  monthlyCharges: number | null | undefined,
  zone: FeeCapZone,
  gp1: {
    libelleBailleur?: string | null;
    libelleLocataire?: string | null;
    /**
     * `state_of_play_owner`: is the inventory INCLUDED in the landlord's
     * amount?
     *
     * ⚠⚠ DEFECT MEASURED ON 26/08/2026, AGAINST A SIGNED MANDATE. On folder
     * 6273, GP1 holds `owner_rental_fees` AND `state_of_play_owner = 0`,
     * i.e. inventory ON TOP. We took the GP1 amount as a total and fitted the
     * inventory into it: the mandate went out at the GP1 amount while the
     * signed mandate bills that amount plus the inventory. The whole inventory
     * fee was lost income for the agency, on a field GP1 filled in correctly.
     *
     * « nonInclus » = on top: the inventory is ADDED.
     * « inclus »    = included: previous behaviour.
     * « nonRenseigne » = GP1 silent: nothing is assumed, the cautious
     *   behaviour (included) is kept, and the screen asks the question.
     */
    etatDesLieux?: "inclus" | "nonInclus" | "nonRenseigne" | null;
    /**
     * `bail_price`: what happens to the LEASE DRAFTING fee.
     *
     * ⚠ Rule given by the agency on 26/08/2026: "the drafting fee is the amount billed to the
     * owner for drafting the lease. Sometimes on top of the fees, sometimes
     * included in them."
     *
     * ⚠⚠ AND THE MEASUREMENT CONFIRMS IT. Cross-check over the most recent
     * folders, keeping only those holding `owner_rental_fees` AND
     * `owner_rental_fees_with_edl`: the drafting fee gap between these two columns
     * goes with `bail_price = "inclus"` in the vast majority of them. In other
     * words, when the drafting is included, it is already in the amount; when
     * it is not, it is added.
     *
     * This is why `owner_rental_fees_with_edl` is NOT used: two columns of
     * established meaning (`state_of_play_owner`, `bail_price`) and a known
     * agency rate are enough, and can be proven.
     */
    redactionBail?: "inclus" | "nonInclus" | "offert" | "repriseGestion" | "inconnu" | null;
  },
  leaseDateIso?: string
) {
  const s = typeof livingArea === "number" && Number.isFinite(livingArea) ? livingArea : NaN;
  const rent = typeof monthlyRent === "number" && Number.isFinite(monthlyRent) ? monthlyRent : NaN;
  if (!Number.isFinite(s) || s <= 0) return null;
  if (!Number.isFinite(rent) || rent <= 0) return null;

  const landlordFeeBasis = parseGp1LettingFeeBasis(gp1.libelleBailleur ?? null);
  const landlordFeeAmount = computeLettingFeeAmount(landlordFeeBasis, {
    loyerHorsCharges: rent,
    charges: typeof monthlyCharges === "number" && Number.isFinite(monthlyCharges) ? monthlyCharges : null,
    surface: s,
  });
  // GP1 silent or unintelligible: no invented figure, the caller falls back.
  if (!("montant" in landlordFeeAmount)) return null;

  const rates = lettingFeeCapsForZone(zone, leaseDateIso);
  const legalInventoryFee = floorToCents(s * rates.etatDesLieux);

  // ⚠⚠ THE INVENTORY IS ADDED WHEN GP1 SAYS IT IS ON TOP. Without this line,
  // the GP1 amount was treated as a total and the inventory fitted inside it:
  // the 6273 mandate went out without its inventory fee.
  const inventoryOnTop = gp1.etatDesLieux === "nonInclus";

  // ⚠ THE LEASE DRAFTING IS A LINE, NOT A REMAINDER. The signed mandate
  // of 6273 bills it on its own line and puts the remainder in brokerage; we did the
  // opposite (0 € of brokerage, the whole remainder in drafting). It is ADDED
  // to the GP1 amount when `bail_price` says « non inclus ».
  // « offert » and « reprise gestion » are not billed; a silence is not
  // invented, it bills nothing either.
  const billedDraftingFee =
    gp1.redactionBail === "inclus" || gp1.redactionBail === "nonInclus" ? terms.leaseDraftingFeeInclTax : 0;
  const draftingOnTop = gp1.redactionBail === "nonInclus";

  const landlordTotal = roundToCents(
    landlordFeeAmount.montant + (inventoryOnTop ? legalInventoryFee : 0) + (draftingOnTop ? billedDraftingFee : 0)
  );

  // Inventory at the legal rate, never more than the folder total.
  const landlordInventoryFee = Math.min(legalInventoryFee, landlordTotal);
  const landlordDraftingFee = Math.min(billedDraftingFee, roundToCents(landlordTotal - landlordInventoryFee));
  // The brokerage carries what remains: it is the letting itself, and the line
  // the signed mandate prices the highest. Never negative.
  const landlordBrokerageFee = Math.max(0, roundToCents(landlordTotal - landlordInventoryFee - landlordDraftingFee));

  // Tenant side: the GP1 label if any, otherwise the legal cap.
  const draftingCap = roundHalfUpToCents(s * rates.redaction);
  const inventoryCap = floorToCents(s * rates.etatDesLieux);
  const tenantLegalCap = roundToCents(draftingCap + inventoryCap);
  let tenantTotal: number | null = null;
  if (gp1.libelleLocataire) {
    const tenantFeeBasis = parseGp1LettingFeeBasis(gp1.libelleLocataire);
    const tenantFeeAmount = computeLettingFeeAmount(tenantFeeBasis, {
      loyerHorsCharges: rent,
      charges: typeof monthlyCharges === "number" && Number.isFinite(monthlyCharges) ? monthlyCharges : null,
      surface: s,
    });
    if ("montant" in tenantFeeAmount) tenantTotal = roundToCents(tenantFeeAmount.montant);
  }
  if (tenantTotal === null) tenantTotal = tenantLegalCap;
  // Two bounds: the law (zone cap), and the landlord's share (compared on the
  // TOTAL, never line by line).
  tenantTotal = Math.min(tenantTotal, tenantLegalCap, landlordTotal);
  const tenantInventoryFee = Math.min(inventoryCap, landlordInventoryFee, tenantTotal);
  const tenantDraftingFee = Math.min(roundToCents(tenantTotal - tenantInventoryFee), draftingCap);

  return {
    redactionLocataire: tenantDraftingFee,
    etatDesLieuxLocataire: tenantInventoryFee,
    totalLocataire: roundToCents(tenantDraftingFee + tenantInventoryFee),
    redactionBailleur: landlordDraftingFee,
    entremiseBailleur: landlordBrokerageFee,
    etatDesLieuxBailleur: landlordInventoryFee,
    totalBailleur: landlordTotal,
    zone,
    tarifs: rates,
    plafondLegalLocataire: tenantLegalCap,
    limiteParBailleur: tenantLegalCap > landlordTotal,
    cibleUnMoisDeLoyer: roundToCents(rent),
  } satisfies AgencyLettingFees;
}

/**
/**
 * Cap on works the agent may commit WITHOUT the owner's consent: a share of
 * the monthly rent, with a floor (`AgencyTerms.worksSpendingCap`), "and the
 * manager will correct if needed".
 *
 * The flat amount thus acts as a MINIMUM, not a maximum: on a small rent,
 * the agency keeps the floor as leeway; above it, the percentage takes over.
 *
 * Without a known rent, the floor applies: it is the only value that can be
 * stated without guessing.
 */
export function worksSpendingCap(terms: AgencyTerms, monthlyRent: number | null | undefined) {
  const { rentShare, floorInclTax } = terms.worksSpendingCap;
  const rent = typeof monthlyRent === "number" && Number.isFinite(monthlyRent) ? monthlyRent : 0;
  const share = roundToCents(rent * rentShare);
  // `auPlancher` is true when the floor applies, not the percentage.
  return share > floorInclTax ? { montant: share, auPlancher: false } : { montant: floorInclTax, auPlancher: true };
}

/**
 * What the mandate does NOT say, and is therefore not invented.
 *
 * The mandate provides no revision index for the agent's FEES
 * (`mandat_gestion_indice_revision_liste`). The IRL it mentions revises the
 * RENT, which is unrelated: using it as the fee revision index would make the
 * mandate say something the parties did not sign. This field thus stays
 * empty.
 */
export const FIELDS_WITHOUT_MANDATE_VALUE = ["mandat_gestion_indice_revision_liste"] as const;

/** "<rate> % HT, soit <rate> % TTC" when the mandate writes the excl. tax rate, "<rate> % TTC" otherwise. */
function contractFeesLabel(contract: AgencyTerms["groupInsuranceContracts"]["gli"]) {
  const percent = (rate: number) => rate.toFixed(2).replace(".", ",");
  const inclTax = `${percent(contract.honorairesContratTtc)} % TTC`;
  return contract.honorairesContratHt === undefined ? inclTax : `${percent(contract.honorairesContratHt)} % HT, soit ${inclTax}`;
}

/* ------------------------------------------- manager validation screen */

/**
 * The id of the « Mariage entre les mandants » row of the validation screen:
 * a LINK, never a MyNotary question (the screen files it under
 * `liens.couple`).
 */
export const SCREEN_MARRIAGE_LINK_ID = "lien:mariage";

/** Where the couple is known from, in plain words for the manager. */
const COUPLE_ORIGIN_LABELS = {
  ecran: "établi sur le registre des pièces",
  gp1: "le conjoint nommé sur la fiche GP1 du propriétaire est un autre mandant",
  acte: "par les noms : l'un porte pour nom d'usage le nom de famille de l'autre, et l'acte, GP1 ou une pièce d'identité dit le mariage",
} as const;

/**
 * The fields MyNotary expects that the OWNER's folder does not contain, hence
 * those the manager must see and be able to correct before sending (the agency's
 * request of 2026-07-28).
 *
 * They are exactly the agency's business terms. The rest of the mandate
 * (address, area, rent, landlord, sitting tenant…) comes from the folder and
 * has nothing to do here: the manager does not have to revalidate what the
 * documents have already proven.
 *
 * The proposed values are PROPOSALS. Each carries its origin (`aide`) so the
 * manager knows what they change, and a warning (`alerte`) when the law
 * constrained the computation.
 */
export function fieldsForManagerValidation(
  terms: AgencyTerms,
  livingArea: number | null | undefined,
  monthlyRent: number | null | undefined,
  rentGuaranteeAccepted?: boolean | null,
  zone: FeeCapZone = "reste",
  leaseDateIso?: string,
  /**
   * THE NATURAL PERSON PRINCIPALS, for each one's « Capacité juridique » row
   * (since 15/09/2026, a LINK declared on the principal's record at MyNotary,
   * the one the manager used to click by hand). `nom` = first and last name as
   * the deed writes them, `protection` = the measure read in the deed
   * (guardianship, curatorship, family authorisation, judgment reference) or
   * null. When absent, no row is proposed.
   */
  principals?: Array<{ nom: string; protection: string | null }>,
  /**
   * ⚠⚠ THE COUPLE AMONG THE PRINCIPALS, as `submissionCouple` establishes it
   * (the same computation as the GP screen, the submission and the check),
   * for the « Mariage entre les mandants » row (thirteenth round of
   * 16/09/2026). A marriage is an irrevocable LINK declared at the notary:
   * the manager must SEE it before sending and be able to say « ne rien
   * déclarer ». Until then the standalone screen carried no couple: the
   * service chained its paths and declared a marriage nobody had seen.
   * `null` = no couple established (a row says so, without a choice);
   * absent = no row.
   */
  couple?: { premier: string; second: string; origine: "ecran" | "gp1" | "acte" } | null,
  /**
   * THE PRINCIPALS FOR EACH ONE'S « PROCURATION » ROW (decision 17 of
   * 21/09/2026): natural persons AND the principal company (it is the
   * landlord on the mandate). `nom` as the deed writes it (or the company
   * name): the submission finds the record by it. « Aucune (le mandant signe
   * lui-même) » declares `AUCUN_PROCURATION` for the mandate contract;
   * « Ne rien déclarer » declares nothing. When absent, no row.
   */
  principalsForProxy?: Array<{ nom: string; societe?: boolean }>
) {
  const fields: MandateValidationField[] = [];

  // ---- The marriage between two principals: proposed when the folder
  // establishes it. ⚠ « lien: » ID, never a MyNotary question (filed by the
  // screen under `liens.couple`, never under `parametres`).
  if (couple !== undefined) {
    if (couple) {
      fields.push({
        id: SCREEN_MARRIAGE_LINK_ID,
        libelle: `Mariage entre ${couple.premier} et ${couple.second}`,
        groupe: "Le mandant",
        type: "choix",
        choix: [
          { valeur: "oui", libelle: "Déclarer le mariage entre eux" },
          { valeur: "non", libelle: "Ne rien déclarer" },
        ],
        valeur: "oui",
        aide: `Le dossier les établit mariés l'un à l'autre (${COUPLE_ORIGIN_LABELS[couple.origine]}). « Déclarer le mariage » relie leurs deux fiches chez MyNotary et y écrit l'état civil du mariage que l'acte donne ; choisissez « Ne rien déclarer » si vous savez le contraire (un lien déclaré ne se retire pas par l'application).`,
      });
    } else {
      fields.push({
        id: SCREEN_MARRIAGE_LINK_ID,
        libelle: "Mariage entre les mandants",
        groupe: "Le mandant",
        type: "choix",
        choix: [{ valeur: "non", libelle: "Aucun mariage entre les mandants ne sera déclaré" }],
        valeur: "non",
        aide: "Le dossier n'établit aucun couple parmi les mandants (l'acte, les noms d'usage, les pièces d'identité) : rien n'est déclaré entre eux. Si deux mandants sont mariés l'un à l'autre, le lien se déclare chez MyNotary après l'envoi.",
      });
    }
  }

  // ---- Each principal's legal capacity: « capable » unless a measure is
  // read in the deed (agency rule, 26/08/2026). ⚠ THESE IDS ARE NOT
  // MYNOTARY QUESTIONS: they start with « lien: » and the submission screen
  // files them under `decisions.capaciteJuridique`, never under `parametres`
  // (an unknown id would be silently dropped on their side).
  (principals ?? []).forEach((m, i) => {
    const measurement = m.protection?.trim() || null;
    fields.push({
      id: `lien:capacite:${i}`,
      libelle: `Capacité juridique de ${m.nom}`,
      groupe: "Le mandant",
      type: "choix",
      choix: [
        { valeur: "oui", libelle: "Aucun régime de protection (capable)" },
        { valeur: "non", libelle: "Ne rien déclarer" },
      ],
      valeur: measurement ? "non" : "oui",
      aide: measurement
        ? `L'acte mentionne une mesure de protection : « ${measurement} ». Rien ne sera déclaré ; le jugement est à joindre chez MyNotary.`
        : "Aucun régime de protection (l'acte n'en mentionne aucun). « Aucun régime de protection (capable) » déclare le mandant capable chez MyNotary ; choisissez « Ne rien déclarer » si vous savez le contraire.",
      alerte: measurement ? `L'acte mentionne : « ${measurement} ». Le jugement est à joindre chez MyNotary.` : undefined,
    });
  });

  // ---- Each principal's proxy, company included: « aucune » unless the
  // manager says otherwise (decision 17 of 21/09/2026). ⚠ THESE IDS ARE NOT
  // MYNOTARY QUESTIONS: « lien: », filed by the submission screen under
  // `decisions.procuration`, never under `parametres`. The link is declared
  // AFTER the contract is created (it carries its number).
  (principalsForProxy ?? []).forEach((m, i) => {
    fields.push({
      id: `lien:procuration:${i}`,
      libelle: `Procuration de ${m.nom}`,
      groupe: "Le mandant",
      type: "choix",
      choix: [
        { valeur: "aucune", libelle: "Aucune (le mandant signe lui-même)" },
        { valeur: "non", libelle: "Ne rien déclarer" },
      ],
      valeur: "aucune",
      aide: `${
        m.societe ? "La société signe par son représentant légal" : "Le mandant signe lui-même"
      }, par voie électronique : la procuration est l'exception. « Aucune (le mandant signe lui-même) » déclare « aucune procuration » chez MyNotary pour ce mandat ; choisissez « Ne rien déclarer » si une procuration est donnée (elle se déclare alors chez MyNotary, avec la fiche du mandataire).`,
    });
  });

  for (const p of terms.mandateParameters) {
    if (p.masque || !p.libelle) continue;
    fields.push({
      id: p.id,
      libelle: p.libelle,
      valeur: p.valeur,
      groupe: p.groupe ?? "Autres conditions",
      type: p.type ?? "texte",
      unite: p.unite,
      choix: p.choix,
      aide: p.source,
    });
  }

  // ---- Works allowed without consent: a share of the rent, with a floor.
  const worksCap = worksSpendingCap(terms, monthlyRent);
  const worksRentPercent = String(roundToCents(terms.worksSpendingCap.rentShare * 100)).replace(".", ",");
  fields.push({
    id: "mandat_gestion_travaux_plafond",
    libelle: "Travaux réalisables sans accord du propriétaire",
    valeur: worksCap.montant,
    groupe: "Travaux",
    type: "nombre",
    unite: "€ TTC",
    aide: worksCap.auPlancher
      ? `plancher de ${terms.worksSpendingCap.floorInclTax} € (${worksRentPercent} % du loyer ne ferait que ${roundToCents((monthlyRent ?? 0) * terms.worksSpendingCap.rentShare)} €)`
      : `${worksRentPercent} % du loyer de ${monthlyRent} €`,
  });

  // ---- Letting fees: computed, hence shown with their computation.
  const h = agencyLettingFees(terms, livingArea, monthlyRent, zone, leaseDateIso);
  if (h) {
    const capWarning = h.limiteParBailleur
      ? `La part du locataire est ramenée à ${h.totalLocataire} € : la loi interdit qu'elle dépasse celle du propriétaire (${h.totalBailleur} €), alors que le plafond de la ${feeCapZoneLabel(h.zone)} aurait autorisé ${h.plafondLegalLocataire} €.`
      : undefined;
    const base = `surface ${livingArea} m² · loyer ${h.cibleUnMoisDeLoyer} € · ${feeCapZoneLabel(h.zone)}`;

    fields.push(
      {
        id: "honoraires_prestation_etat_des_lieux_locataire",
        libelle: "État des lieux d'entrée - part locataire",
        valeur: h.etatDesLieuxLocataire,
        groupe: "Honoraires de location",
        type: "nombre",
        unite: "€ TTC",
        aide: `tarif légal ${h.tarifs.etatDesLieux} €/m² (${base})`,
      },
      {
        id: "honoraires_prestation_redaction_locataire",
        libelle: "Visite, dossier et rédaction du bail - part locataire",
        valeur: h.redactionLocataire,
        groupe: "Honoraires de location",
        type: "nombre",
        unite: "€ TTC",
        aide: `plafond légal ${h.tarifs.redaction} €/m² en ${feeCapZoneLabel(h.zone)} (${base})`,
        alerte: capWarning,
      },
      {
        id: "honoraires_prestation_etat_des_lieux_bailleur",
        libelle: "État des lieux d'entrée - part propriétaire",
        valeur: h.etatDesLieuxBailleur,
        groupe: "Honoraires de location",
        type: "nombre",
        unite: "€ TTC",
        aide: `tarif légal ${h.tarifs.etatDesLieux} €/m²`,
      },
      {
        id: "honoraires_prestation_redaction_bailleur",
        libelle: "Visite, dossier et rédaction du bail - part propriétaire",
        valeur: h.redactionBailleur,
        groupe: "Honoraires de location",
        type: "nombre",
        unite: "€ TTC",
        aide: "forfait, en sus du mois de loyer",
      },
      {
        id: "honoraires_location_bailleur",
        libelle: "Entremise et négociation - part propriétaire",
        valeur: h.entremiseBailleur,
        groupe: "Honoraires de location",
        type: "nombre",
        unite: "€ TTC",
        aide: `solde du mois de loyer après l'état des lieux (${base})`,
      }
    );
  }

  // ---- Rent guarantee insurance: only if the landlord accepted it.
  if (rentGuaranteeAccepted) {
    const contract = terms.groupInsuranceContracts.gli;
    const totalRate = String(contract.coutTotalBailleur).replace(".", ",");
    fields.push(
      {
        id: "mandat_gestion_assurance_gli_organisme",
        libelle: "Organisme d'assurance",
        valeur: terms.rentGuaranteeInsurer,
        groupe: "Assurance loyers impayés",
        type: "texte",
        aide: "contrat groupe de l'agence",
      },
      {
        id: "mandat_gestion_assurance_gli_numero",
        libelle: "Numéro du contrat groupe",
        valeur: contract.numero,
        groupe: "Assurance loyers impayés",
        type: "texte",
        aide: "contrat groupe de l'agence",
      },
      {
        id: "mandat_gestion_assurance_gli_taux",
        libelle: "Taux de la prime",
        valeur: contract.primeAuMandat,
        groupe: "Assurance loyers impayés",
        type: "nombre",
        unite: "% du loyer charges comprises",
        // ⚠ THE HELP TEXT STATES THE TOTAL, because that is what binds the
        // landlord. Each line alone looks right; their sum is what can be wrong,
        // and nothing on screen showed it.
        aide: `ce qui va à l'assureur - s'AJOUTE aux honoraires ci-dessous (total ${totalRate} % à la charge du bailleur)`,
      },
      {
        id: "mandat_gestion_assurance_gli_complementaire_taux",
        libelle: "Honoraires de gestion du contrat d'assurance",
        valeur: contract.honorairesContratTtc,
        groupe: "Assurance loyers impayés",
        type: "nombre",
        unite: "% TTC",
        aide: `${contractFeesLabel(contract)} - s'AJOUTE à la prime ci-dessus (total ${totalRate} %)`,
      }
    );
  }

  return fields;
}

/** Display order of the sections on the validation screen. */
export const MANDATE_SECTION_ORDER = [
  "Le mandant",
  "Durée du mandat",
  "Rythme de la gestion",
  "Honoraires de gestion",
  "Honoraires de location",
  "Travaux",
  "Assurance loyers impayés",
  "Autres conditions",
] as const;
