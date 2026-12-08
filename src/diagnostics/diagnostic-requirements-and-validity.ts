/**
 * Rules engine for RENTAL diagnostics (residential leases under law 89-462,
 * unfurnished and furnished, main residence).
 *
 * Matrix from in-depth research on official sources (July 2026):
 * service-public.fr, Légifrance, ANIL, cross-checked by 3 independent searches
 * then a legal synthesis. Key points:
 *  - TERMITES and DRY ROT: never required for a let (sale only).
 *  - ASBESTOS (DAPP): MULTI-UNIT buildings with a permit before 01/07/1997
 *    only, kept AVAILABLE to the tenant (the annexing decree never came out);
 *    a let detached house is not concerned.
 *  - LEAD (CREP): dwelling BUILT before 1949; negative = unlimited.
 *  - ELECTRICITY / GAS: two separate reports, installations over 15 years,
 *    valid 6 YEARS for a let (3 years for a sale, do not confuse);
 *    Consuel / Qualigaz / sale report under 6 years accepted as equivalents.
 *  - DPE: always; any DPE from before 01/07/2021 has lapsed; class G = indecent
 *    dwelling since 01/01/2025 (F on 01/01/2028); F and G = rent freeze since 2022.
 *  - ERP: under 6 months at signature AND handed over from the first visit.
 *  - ENSA (airport noise zones): no regulatory duration, regenerated for each lease.
 *  - Validity is assessed at the lease SIGNATURE DATE (here: today,
 *    reassessed at signature).
 */

import type { PropertyKind } from "../property/property-kind";

export type DiagnosticCode = "dpe" | "plomb" | "amiante" | "elec" | "gaz" | "erp" | "ensa" | "surface" | "termites" | "merule";

export type DiagnosticRequirement = {
  code: DiagnosticCode;
  /** The document must be collected for this file. */
  requis: boolean;
  /** Regulatory position (annexed to the lease / kept available). */
  statut: "obligatoire_bail" | "a_disposition" | "non_requis";
  /** Explanation shown to the landlord / manager. */
  motif: string;
  /** A piece of data is missing (construction year...): ask for confirmation. */
  aConfirmer?: boolean;
};

/**
 * Municipalities partly covered by an airport noise exposure plan (PEB):
 * local MVP table, to be completed (source: Géorisques / town halls). ENSA is
 * checked at the exact address, hence the "to confirm" status.
 */
const AIRPORT_NOISE_PLAN_TOWNS = new Set([
  "NICE",
  "MANDELIEU-LA-NAPOULE",
  "CANNES",
  "MARIGNANE",
  "VITROLLES",
  "SAINT-VICTORET",
  "BLAGNAC",
  "TOULOUSE",
  "ORLY",
  "ATHIS-MONS",
  "VILLENEUVE-LE-ROI",
  "GONESSE",
  "ROISSY-EN-FRANCE",
  "HYERES",
]);

export type DiagnosticPropertyContext = {
  anneeConstruction: number | null;
  /** Proxy for "multi-unit building" (co-ownership). */
  copropriete: boolean;
  /** Fixed gas installation in the dwelling (boiler, connected kitchen...). */
  gazFixe: boolean;
  /** Property bought new (VEFA): reliable construction year. */
  vefa: boolean;
  ville: string;
  /**
   * ⚠⚠ WHAT THE PROPERTY IS, as GP1 states it (`location_type`).
   *
   * Order of 08/09/2026: "this file is a parking space to let, so far fewer
   * documents are required, and you missed it although it is in GP", then "adapt
   * the list of required documents to the type".
   *
   * ⚠ OPTIONAL AND NON-BLOCKING: when it is missing, or cannot be classified, the
   * DWELLING rules apply. The cautious choice: asking for one diagnostic too many
   * is fixed in a word, forgetting one makes the lease challengeable.
   */
  natureBien?: PropertyKind | null;
};

export function diagnosticRequirements(property: DiagnosticPropertyContext) {
  const year = property.anneeConstruction;
  const currentYear = new Date().getFullYear();
  const upperCity = (property.ville || "").toUpperCase().trim();
  const requirements: DiagnosticRequirement[] = [];

  /**
   * ⚠⚠ A PROPERTY THAT IS NOT A DWELLING DOES NOT NEED A DWELLING'S DIAGNOSTICS.
   *
   * ⚠ TRIGGER: file 6094 is a parking space. The screen asked the
   * landlord for a DPE, a living area survey, an electricity report and a lead
   * report for a car space, while GP1 said "Stationnement" in three columns and
   * "dpe : Non Applicable".
   *
   * ⚠⚠ WHAT REMAINS, AND ONLY THAT: THE RISK REPORT. It depends on the property's
   * LOCATION, not its use: it is due for any real estate, built or not, including
   * bare land or a parking space. Dropping it would be this fix's serious fault.
   *
   * ⚠ WHAT GOES, AND WHY:
   *
   *   DPE           buildings for residential or tertiary use; a parking space is
   *                 neither.
   *   surface       living area (Boutin law) is a mention of a RESIDENTIAL lease;
   *                 a parking space let alone falls under common law.
   *   lead          report required for RESIDENTIAL buildings before 1949.
   *   asbestos      the private areas asbestos file targets private areas of a
   *                 residential building.
   *   electricity   report on the indoor installation OF A DWELLING.
   *   gas           same, and a parking space has no fixed installation.
   *   ENSA          the aircraft noise report targets residential buildings.
   *   termites      the parasite report targets built residential buildings in a
   *                 declared zone.
   *
   * ⚠⚠ DECIDE ONLY ON WHAT GP1 STATES. An unknown or missing kind keeps the
   * dwelling rules fully applied: a diagnostic never disappears on a doubt.
   */
  if (property.natureBien && property.natureBien !== "logement" && property.natureBien !== "inconnue") {
    const NATURE_LABELS: Record<string, string> = {
      stationnement: "un emplacement de stationnement",
      local: "un local qui n'est pas un logement",
      terrain: "un terrain",
      annexe: "un local annexe",
    };
    const natureLabel = NATURE_LABELS[property.natureBien] ?? "un bien qui n'est pas un logement";

    requirements.push({
      code: "erp",
      requis: true,
      statut: "obligatoire_bail",
      motif:
        `État des risques : à établir gratuitement sur errial.georisques.gouv.fr - moins de ` +
        `6 mois à la signature. ⚠ Il reste dû même ici : il vise la SITUATION du bien, pas son ` +
        `usage, et s'applique à tout bien immobilier, bâti ou non.`,
    });

    /**
     * ⚠ ALL OTHER CODES, AND THE LIST DERIVES FROM THE TYPE: hand-written codes
     * here would mean a diagnostic added one day to `DiagnosticCode` would not
     * show at all for a parking space: neither required nor excluded, just
     * absent, hence invisible.
     */
    const ALL_OTHER_CODES: DiagnosticCode[] = ["dpe", "plomb", "amiante", "elec", "gaz", "ensa", "surface", "termites", "merule"];
    for (const code of ALL_OTHER_CODES) {
      requirements.push({
        code,
        requis: false,
        statut: "non_requis",
        motif: `GP1 annonce ${natureLabel} : ce diagnostic vise les logements, il est sans objet ici.`,
      });
    }
    return requirements;
  }

  // DPE: always, for every residential lease
  requirements.push({
    code: "dpe",
    requis: true,
    statut: "obligatoire_bail",
    motif: property.vefa
      ? "Obligatoire pour tout bail - bien neuf : le DPE de construction (remis à la livraison) convient, valable 10 ans."
      : "Obligatoire pour tout bail, annexé à la signature. Attention : seuls les DPE réalisés depuis le 01/07/2021 sont encore valables.",
  });

  // Living area (Boutin law): mandatory lease mention
  requirements.push({
    code: "surface",
    requis: true,
    statut: "obligatoire_bail",
    motif:
      "La surface habitable (loi Boutin) doit figurer au bail - jamais la surface Carrez de l'acte, qui ne vaut que pour la vente.",
  });

  // ERP: cautious stance, almost every municipality meets at least one
  // criterion (seismicity 2-5, radon 3, risk prevention plan, brush clearing...)
  requirements.push({
    code: "erp",
    requis: true,
    statut: "obligatoire_bail",
    motif:
      "État des risques : à établir gratuitement sur errial.georisques.gouv.fr - moins de 6 mois à la signature, et remis dès la première visite.",
  });

  // Lead (CREP): dwelling BUILT before 1 January 1949
  if (year !== null && year < 1949) {
    requirements.push({
      code: "plomb",
      requis: true,
      statut: "obligatoire_bail",
      motif: `Bien construit en ${year} (avant 1949) : constat plomb obligatoire. Un constat négatif (< 1 mg/cm²) est valable sans limite.`,
    });
  } else if (year === null) {
    requirements.push({
      code: "plomb",
      requis: false,
      statut: "non_requis",
      aConfirmer: true,
      motif:
        "Année de construction inconnue : le constat plomb n'est exigé que pour les logements construits avant 1949 - à confirmer.",
    });
  } else {
    requirements.push({
      code: "plomb",
      requis: false,
      statut: "non_requis",
      motif: `Bien construit en ${year} (après 1949) : pas de constat plomb.`,
    });
  }

  // Asbestos (DAPP): MULTI-UNIT buildings with a permit before 01/07/1997,
  // kept available to the tenant (not annexed to the lease)
  if (!property.copropriete) {
    requirements.push({
      code: "amiante",
      requis: false,
      statut: "non_requis",
      motif: "Maison individuelle : le dossier amiante n'est pas exigé pour une location (uniquement en vente).",
    });
  } else if (year !== null && year >= 1997) {
    requirements.push({
      code: "amiante",
      requis: false,
      statut: "non_requis",
      motif: `Permis postérieur au 01/07/1997 (construit en ${year}) : pas de dossier amiante.`,
    });
  } else {
    requirements.push({
      code: "amiante",
      requis: true,
      statut: "a_disposition",
      aConfirmer: year === null,
      motif:
        year === null
          ? "Immeuble collectif, année inconnue : si le permis est antérieur au 01/07/1997, le dossier amiante (DAPP) doit être tenu à disposition du locataire - à confirmer."
          : `Immeuble collectif de ${year} (permis avant le 01/07/1997) : le dossier amiante parties privatives (DAPP) doit exister et être tenu à disposition du locataire (il n'est pas annexé au bail).`,
    });
  }

  // Electricity: installation over 15 years old
  const electricityLikelyRequired = year === null || currentYear - year > 15;
  requirements.push({
    code: "elec",
    requis: electricityLikelyRequired,
    statut: electricityLikelyRequired ? "obligatoire_bail" : "non_requis",
    aConfirmer: year === null,
    motif: electricityLikelyRequired
      ? year === null
        ? "Année inconnue : l'état de l'installation électrique est exigé si elle a plus de 15 ans - probable, à confirmer. Valable 6 ans en location (Consuel ou état « vente » < 6 ans acceptés)."
        : `Installation électrique vraisemblablement de plus de 15 ans (bien de ${year}) : état obligatoire, valable 6 ans en location. Une rénovation totale avec Consuel < 6 ans en dispense.`
      : `Bien de ${year} : installation de moins de 15 ans, pas d'état électricité (le Consuel d'origine fait foi).`,
  });

  // Gas: FIXED installation over 15 years old
  if (!property.gazFixe) {
    requirements.push({
      code: "gaz",
      requis: false,
      statut: "non_requis",
      motif: "Aucune installation fixe de gaz déclarée (l'état gaz ne concerne pas une simple bouteille sans installation fixe).",
    });
  } else {
    const gasLikelyRequired = year === null || currentYear - year > 15;
    requirements.push({
      code: "gaz",
      requis: gasLikelyRequired,
      statut: gasLikelyRequired ? "obligatoire_bail" : "non_requis",
      aConfirmer: year === null,
      motif: gasLikelyRequired
        ? "Installation fixe de gaz de plus de 15 ans : état gaz obligatoire, valable 6 ans en location (certificat Qualigaz < 6 ans accepté)."
        : "Installation gaz récente (moins de 15 ans) : pas d'état gaz.",
    });
  }

  // ENSA: airport noise zones (PEB)
  if (AIRPORT_NOISE_PLAN_TOWNS.has(upperCity)) {
    requirements.push({
      code: "ensa",
      requis: true,
      statut: "obligatoire_bail",
      aConfirmer: true,
      motif: `${property.ville} est concernée par un plan d'exposition au bruit d'aérodrome : état des nuisances sonores aériennes à joindre si l'adresse est en zone A, B, C ou D - vérification à l'adresse exacte (formulaire gratuit).`,
    });
  } else {
    requirements.push({
      code: "ensa",
      requis: false,
      statut: "non_requis",
      motif: `${property.ville || "La commune"} n'est pas dans notre table des communes à plan d'exposition au bruit (à confirmer pour les biens proches d'un aérodrome).`,
    });
  }

  // Termites and dry rot: NEVER required for a LET, whatever the address
  // (legal research checked 07/2026): both only concern a SALE, in zones set
  // by prefectoral order. If they are in the uploaded file anyway, they are
  // read and shown like the others.
  requirements.push({
    code: "termites",
    requis: false,
    statut: "non_requis",
    motif:
      "Zone non concernée pour la location : l'état termites n'est jamais exigé pour un bail (il ne l'est que pour une vente, dans les zones sous arrêté préfectoral).",
  });
  requirements.push({
    code: "merule",
    requis: false,
    statut: "non_requis",
    motif:
      "Zone non concernée pour la location : l'information mérule n'est jamais exigée pour un bail (vente uniquement, dans les zones délimitées par arrêté).",
  });

  return requirements;
}

/* ============================================================
   Validity of a received diagnostic report: assessed as of today,
   assessed again on the day the lease is signed.
   ============================================================ */

export type DiagnosticValidityVerdict = {
  /** true = good; false = expired / to redo; null = date not read, to check. */
  valide: boolean | null;
  motif: string;
  /**
   * ⚠⚠ THE CHOSEN END DATE (YYYY-MM-DD), ONE PER REPORT, with its origin. Order
   * of 14/09/2026: report 6587 prints its "valable jusqu'au" date and the screen
   * showed the computed one, a day later. When the date is printed on the report (text
   * layer, free), it wins; the computation is only a fallback. Absent when no date
   * can be computed (negative lead, living area, ENSA...).
   */
  fin?: string;
  /**
   * Where the chosen date comes from: printed on the report (text layer), read
   * on the report by the paid reading and confirmed by the computation
   * (decision 10 of 14/09/2026), or computed from the survey date.
   */
  origineFin?: ValidityEndOrigin;
  /**
   * ⚠ THE PAID READING FOUND ANOTHER, ABERRANT END DATE: reported as a watch
   * point, never kept. Checked on 14/09/2026: file 6587 carried, for the DPE, the
   * asbestos and the electricity reports, dates that are the inspector's
   * certification expiries read on their certificate, not the reports'
   * validity. A read date that AGREES with the computation is kept (see
   * `origineFin`), never reported.
   */
  ecartLecture?: string;
  /**
   * ⚠⚠ THE SHORT REASON FOR THE OWNER (decision 11 of 14/09/2026): the same
   * verdict without the date origin or the computation mention ("ERP périmé depuis
   * le 17/08/2021 (6 mois) : à refaire (gratuit sur errial.georisques.gouv.fr).").
   * The origin is written for the manager (where each value comes from); for the
   * landlord it is jargon that suggests their document was not read. Always present
   * when `motif` is; equal to it when it carries no origin.
   *
   * ⚠ AND IT KEEPS THE REASON (decision 17): for lead and asbestos, the reason is
   * written after the instruction in the card reason ("à refaire (présence de plomb
   * : 6 ans)"); the short reason is written separately, the reason in plain words,
   * never by a blind cut.
   */
  motifBailleur: string;
};

export type ValidityEndOrigin = "imprimee" | "lue" | "calculee";

/**
 * The validity end date as the report PRINTS it on its title page ("Valable
 * jusqu'au", "Valide jusqu'au"), read from the text layer at split time. Never
 * a certification or insurance expiry.
 */
export type PrintedValidityEnd = {
  /** YYYY-MM-DD, or null when nothing is printed (or unreadable: OCR). */
  date: string | null;
  /** The file page it was read on, so the manager can open it. */
  page: number | null;
};

const NEGATIVE_FINDING =
  /absen|n[ée]gatif|aucun|inf[ée]rieur|conforme|sans (plomb|amiante|anomalie)|n['’ ]?a pas [ée]t[ée] (rep[ée]r|d[ée]tect|mis en [ée]vidence)|non d[ée]tect|n[ée]ant/i;

/**
 * IS THE SUBSTANCE PRESENT? ONE SHARED READING OF THE MEANING.
 *
 * ⚠⚠ This function exists because two places read the same thing differently and
 * contradicted each other on screen (seen on 01/09/2026 on file 6312): the finding
 * line showed "Absence de plomb" while the validity line said "Constat AVEC
 * PRÉSENCE de plomb, valable 6 ans".
 *
 * The cause: lead validity looked ONLY at the conclusion text, never at the
 * `presence` boolean, while asbestos did. And the cross-check between two
 * documents looked ONLY at the boolean. On that file, one document carried
 * `presence: false` without a conclusion, the other a negative conclusion without
 * a boolean: both said the same thing and the screen showed them as conflicting.
 *
 * ⚠ THE ORDER MATTERS, and is not negotiable: the BOOLEAN first (it comes from a
 * dedicated extraction), the TEXT only when it is missing. Never the reverse.
 *
 * ⚠ And the text only says "absence" when it says so EXPLICITLY. When in doubt,
 * return `null`: "I don't know" can be corrected, a wrongly announced "no lead"
 * can never be undone.
 */
export function observedSubstancePresence(presence: boolean | null | undefined, ...texts: Array<string | null | undefined>) {
  if (presence === true || presence === false) return presence;
  for (const t of texts) {
    if (!t || !t.trim()) continue;
    if (NEGATIVE_FINDING.test(t)) return false;
  }
  return null;
}

/**
 * ⚠⚠ A DPE CLASS IS RECOMPUTED, NOT TAKEN AT ITS WORD.
 *
 * Seen on file 6312 on 01/09/2026: the same document, with the SAME ADEME number,
 * date, consumption and emissions, was read twice: class B in one grouped
 * report, class C in the other. Not two documents contradicting each other: ONE
 * wrong reading.
 *
 * Its consumption, above 110 kWh/m²/an, CANNOT be class B: the B threshold stops
 * at 110. The figure betrays the letter, counting was enough.
 *
 * ⚠ THE DPE HAS TWO SCALES, AND THE WORSE ONE SETS THE CLASS: energy and
 * greenhouse gas emissions. A low-consumption but high-emission dwelling is
 * rated on its emissions.
 *
 * ⚠⚠ THRESHOLDS OF THE ORDER OF 31 MARCH 2021 (dwellings, "3CL-2021" DPE).
 * CONFIRMED on 01/09/2026, which allowed the computation to DECIDE, not only to
 * alert.
 *
 * ⚠ THESE ARE REGULATORY THRESHOLDS: they already changed once. When they
 * change, fix them HERE; the recomputed DPE class spec pins every bound so the
 * change shows.
 */
const ENERGY_THRESHOLDS: Array<[max: number, rating: string]> = [
  [70, "A"],
  [110, "B"],
  [180, "C"],
  [250, "D"],
  [330, "E"],
  [420, "F"],
];
const GHG_THRESHOLDS: Array<[max: number, rating: string]> = [
  [6, "A"],
  [11, "B"],
  [30, "C"],
  [50, "D"],
  [70, "E"],
  [100, "F"],
];

function ratingFromThresholds(value: number, thresholds: typeof ENERGY_THRESHOLDS) {
  for (const [max, rating] of thresholds) if (value <= max) return rating;
  return "G";
}

/**
 * ⚠⚠ A CLASS IS A LETTER FROM A TO G, NOTHING ELSE.
 *
 * Seen on 14/09/2026 on file 6587: the DPE card showed "GES …". The reading
 * took a figure from the file summary for the emissions class, and the screen
 * showed it as a fact. An impossible value is not shown as a class: it is
 * dropped from display, and a watch point says so, with the page and file to
 * open. The value stays in the kept reading until a decided reread.
 */
export function isValidDpeClass(rating: unknown) {
  return typeof rating === "string" && /^[A-G]$/.test(rating.trim().toUpperCase());
}

/**
 * The class the DPE figures impose, or null if one of them is missing.
 *
 * ⚠ Nothing is returned when only one of the two scales is known: the class is
 * the worse of the two, and deciding on one alone could announce a better
 * class than the real one.
 */
export function computeDpeClass(energyConsumption: number | null | undefined, ghgEmissions: number | null | undefined) {
  if (typeof energyConsumption !== "number" || typeof ghgEmissions !== "number") return null;
  if (!Number.isFinite(energyConsumption) || !Number.isFinite(ghgEmissions)) return null;
  const energyRating = ratingFromThresholds(energyConsumption, ENERGY_THRESHOLDS);
  const ghgRating = ratingFromThresholds(ghgEmissions, GHG_THRESHOLDS);
  // The worse of the two, that is the letter furthest in the alphabet.
  return energyRating >= ghgRating ? energyRating : ghgRating;
}

/**
 * ⚠⚠ DOES THE EMISSIONS SCALE CONTRADICT ITSELF?
 *
 * ⚠ MEASURED ON 05/09/2026 ON THE DPE OF FILE 6273, WHERE THE SCREEN SAID TWO
 * OPPOSITE THINGS AT ONCE. The card showed a class D DPE with "GES B" next to an
 * emissions figure of class E and, just below, an alert "Classe E : location
 * interdite à partir du 01/01/2034". Feedback: "this is contradictory, the DPE is
 * D, so no alert".
 *
 * ⚠ RIGHT, AND THE CAUSE WAS NOT THE ALERT. The report was opened: its pages
 * carry text, and that emissions figure appears NOT ONCE. The label gives a class
 * B figure, and page 1 confirms it: the yearly emissions it prints, divided by the
 * living area, give the same figure. The reading had invented the class E figure.
 *
 * The recomputation worked perfectly: that figure falls in class E, the worse
 * scale sets the class, and the dwelling was DOWNGRADED from D to E. Silently, on
 * a figure that does not exist.
 *
 * ⚠⚠ THIS CHECK IS FREE AND WAS RIGHT THERE: the reading returned "classeGes: B"
 * next to an "emissionsGes" of class E. Class B stops at 11. Both values came from
 * the same report and contradicted each other by three classes. The check existed
 * for energy, never for GHG.
 *
 * ⚠ WHAT IS DONE: a self-contradicting scale no longer downgrades. Which value is
 * wrong is NOT decided (rule zero: no error is declared without proof); the scale
 * is just left out of the computation and reported. The dwelling keeps the class
 * its other, consistent scale gives.
 *
 * ⚠ AND THIS DOES NOT AFFECT CASE 6312, which motivated the recomputation: there
 * the ENERGY scale was at fault (over 110 kWh against a stated class B), GHG was
 * sound, and the B to C correction still happens exactly as before.
 */
export function isGhgScaleContradictory(ghgClass: string | null | undefined, ghgEmissions: number | null | undefined) {
  const statedRating = (ghgClass ?? "").trim().toUpperCase();
  if (!statedRating) return false;
  if (typeof ghgEmissions !== "number" || !Number.isFinite(ghgEmissions)) return false;
  return ratingFromThresholds(ghgEmissions, GHG_THRESHOLDS) !== statedRating;
}

/**
 * What to tell the manager when the emissions scale contradicts itself, or null
 * when everything agrees.
 *
 * ⚠ SHORT, AND IT OFFERS THE ACTION. A four-line block explaining a successful
 * correction was removed on 04/09. This one is different, hence kept: nothing is
 * settled, one report value is wrong, and nobody knows which without opening the
 * document.
 */
export function ghgEmissionsContradictionMessage(ghgClass: string | null | undefined, ghgEmissions: number | null | undefined) {
  if (!isGhgScaleContradictory(ghgClass, ghgEmissions)) return null;
  const statedRating = (ghgClass ?? "").trim().toUpperCase();
  const computedRating = ratingFromThresholds(Number(ghgEmissions), GHG_THRESHOLDS);
  return (
    `Le rapport annonce des émissions de classe ${statedRating}, mais la valeur lue ` +
    `(${ghgEmissions} kg CO₂/m²/an) correspond à la classe ${computedRating}. Une des deux ` +
    `a été mal lue : les émissions ne servent donc pas à classer le logement, et sa ` +
    `classe reste celle de sa consommation. Ouvrez le rapport pour trancher.`
  );
}

/**
 * Is the STATED class consistent with the figures of the same report?
 *
 * Returns the message to display, or null when everything agrees. ⚠ Nothing
 * is corrected: both are shown and the manager opens the report.
 */
export function dpeClassMismatchMessage(
  statedClass: string | null | undefined,
  energyConsumption: number | null | undefined,
  ghgEmissions: number | null | undefined
) {
  const statedRating = (statedClass ?? "").trim().toUpperCase();
  if (!statedRating) return null;
  const computedRating = computeDpeClass(energyConsumption, ghgEmissions);
  if (!computedRating || computedRating === statedRating) return null;

  /**
   * ⚠⚠ NAME THE SCALE THAT DECIDES AND THE THRESHOLD CROSSED, not both figures
   * in bulk.
   *
   * The old message quoted both figures, "... kWh/m²/an and ... kg CO₂/m²/an, the
   * worse of the two scales setting the class": correct but unreadable. On file 6312,
   * GHG gives A and energy gives C: quoting both suggested the emissions weighed on
   * the result.
   *
   * ⚠ It also concluded "one of the two VALUES was misread": wrong. On 6312 both
   * documents carry the SAME figures; the stated CLASS is at fault, not the
   * measure. Blaming the measure sends the manager to check what is right.
   */
  const energyRating = ratingFromThresholds(Number(energyConsumption), ENERGY_THRESHOLDS);
  const ghgRating = ratingFromThresholds(Number(ghgEmissions), GHG_THRESHOLDS);
  const drivenByEnergy = energyRating >= ghgRating;
  const value = drivenByEnergy ? energyConsumption : ghgEmissions;
  const unit = drivenByEnergy ? "kWh/m²/an" : "kg CO₂/m²/an";
  const thresholds = drivenByEnergy ? ENERGY_THRESHOLDS : GHG_THRESHOLDS;
  // The upper bound of the STATED class: the one the measure exceeds.
  const upperBound = thresholds.find(([, c]) => c === statedRating)?.[0] ?? null;

  const explanation =
    upperBound !== null
      ? `${value} ${unit} dépasse le seuil de la classe ${statedRating}, qui s'arrête à ${upperBound}`
      : `${value} ${unit} ne correspond pas à la classe ${statedRating}`;

  /**
   * ⚠⚠ NEVER BLAME THE REPORT, BLAME THE READING.
   *
   * Order of 02/09/2026: "I have never seen a B in the diagnostics, I think you
   * misread". The document carries the right class; our reading returned something
   * else. Writing "the report states B" sends the manager to open a document that
   * never said B, and casts doubt on a perfectly valid diagnostic.
   *
   * Same rule as for an identity document's optical band: "a band that fails its
   * checks blames the reading, not the document".
   */
  return (
    `Classe ${computedRating} retenue. Une lecture a rendu la classe ${statedRating}, mais les chiffres ` +
    `du rapport donnent ${computedRating} : ${explanation}. C'est donc une erreur de lecture, ` +
    `pas ce que dit le document. Ouvrez le rapport si vous voulez le vérifier.`
  );
}

function addYears(d: Date, n: number) {
  const r = new Date(d);
  r.setFullYear(r.getFullYear() + n);
  return r;
}
function addMonths(d: Date, n: number) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r;
}
function toFrenchDate(d: Date) {
  return d.toLocaleDateString("fr-FR");
}
/**
 * "YYYY-MM-DD" becomes "DD/MM/YYYY"; null when the date is unreadable.
 * ⚠ THE ONLY DATE FORMATTER of the diagnostics screens (rule 13 bis): the
 * completeness judge and the screen summary call it instead of each keeping
 * a copy.
 */
export function formatFrenchDay(iso: string | null | undefined) {
  const d = parseReadableDate(iso);
  return d ? toFrenchDate(d) : null;
}
/**
 * "YYYY-MM-DD" of the LOCAL day of the date, the same one `toFrenchDate()`
 * writes in the reason. ⚠ ZERO WRONG DIGIT (review of 14/09/2026): `toISOString`
 * returns the UTC day, and six months added in local time to a risk report dated
 * in winter fell at 1 am on a summer day, i.e. the day before in UTC: the reason
 * said "périmé depuis le" that day while the returned end date said the day
 * before. One date only, the local calendar one.
 */
function toIsoDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseReadableDate(iso: string | null | undefined) {
  if (typeof iso !== "string" || !iso.trim()) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
/**
 * The SIGNED gap in days between two dates (positive when `to` is after
 * `from`). The only day-gap computation of the diagnostics rules (rule 13
 * bis): the completeness judge uses it to recognise a reading's report, the
 * validity check for the agreement of a read date.
 */
export function signedDaysBetween(from: Date, to: Date) {
  return (to.getTime() - from.getTime()) / 86_400_000;
}
function absoluteDaysBetween(to: Date, b: Date) {
  return Math.abs(signedDaysBetween(to, b));
}

/**
 * ⚠ FOR A DPE, THE SURVEY DATE READ BY THE ENGINE IS OFTEN THE VISIT DATE
 * (on 6141 and on 6520 the report was issued after its "Réalisé le" date). A
 * gap of a few weeks between visit and issue is neither another report nor an
 * aberrant end date: the same constant recognises a reading's report
 * (completeness judge) and sets the agreement window of a read end date
 * (decision 10). In days.
 */
export const DPE_VISIT_TO_ISSUE_TOLERANCE_DAYS = 45;

/**
 * ⚠⚠ THE END DATE: READ, NEVER COMPUTED WHEN IT IS PRINTED.
 *
 * Seen on 14/09/2026 on the DPE of file 6587: the report prints its "Valable
 * jusqu'au" date and the screen said the next day, computed by the 10 year
 * rule. The report's text layer is free and authoritative; the computation is
 * only a fallback, and the reason says which one speaks.
 *
 * ⚠ WHAT THE PAID READING FOUND (`validiteAffichee`) IS NOT AUTHORITATIVE ALONE:
 * on 6587 it had taken the inspector's certification expiries from their
 * certificate, and on 6141 the date of the Consuel certificate. Trusting it
 * would make the 6587 DPE valid only until a certification expiry and the 6141
 * electricity report expired and requested.
 *
 * ⚠⚠ BUT A READ DATE THAT AGREES WITH THE COMPUTATION IS KEPT (decision 10 of
 * 14/09/2026). When no printed date is readable (document read before 14/09 and
 * not reopened, or a scan), the ten year rule applied to the survey date (often
 * the VISIT date) replaced a date the reading had read CORRECTLY: 6141 prints
 * its end date, the reading found it, the screen said ten years after the visit
 * and blamed the reading; 6836, in photos, would have said it forever. Two agreeing
 * angles (reading and computation, within a few days) beat a computation alone.
 * An aberrant date (years away from the computation, like the 6587 certification
 * expiries) is dropped: the computation is used, with a watch point naming the
 * file.
 *
 * @param toleranceDays the gap beyond which the read date is aberrant: 45 days
 *   for a DPE (the read date is often the visit date), 7 days for a six year
 *   report and for a risk report.
 */
function resolveValidityEnd(
  computedEnd: Date,
  ruleLabel: string,
  reportDate: Date,
  printedEnd: PrintedValidityEnd | null | undefined,
  engineReadEnd: string | null | undefined,
  toleranceDays: number,
  fileName: string | null | undefined
) {
  const printed = parseReadableDate(printedEnd?.date);
  const engineRead = parseReadableDate(engineReadEnd);
  const matchingRead =
    !printed && engineRead && absoluteDaysBetween(engineRead, computedEnd) <= toleranceDays ? engineRead : null;
  const end = printed ?? matchingRead ?? computedEnd;
  const endOrigin: ValidityEndOrigin = printed ? "imprimee" : matchingRead ? "lue" : "calculee";
  /**
   * What goes in parentheses in the reason: where the date comes from. Empty when
   * the caller did not look for a printed date (`printedEnd` not given) and the
   * reading found none: do not say "the printed date was not read" where nobody
   * tried to read it (standalone owner journey, tenant diagnostics area); the reason
   * then stays as before.
   */
  let origin: string;
  if (printed) {
    origin = `date imprimée sur le rapport${printedEnd?.page ? `, page ${printedEnd.page}` : ""}`;
    // ⚠ When the report and the rule disagree, say so, and the report wins:
    // the rule does not know its exceptions.
    if (absoluteDaysBetween(printed, computedEnd) > 1) {
      origin += ` ; la règle des ${ruleLabel} donnerait le ${toFrenchDate(computedEnd)} : c'est la date imprimée qui est retenue`;
    }
  } else if (matchingRead) {
    origin = "date lue sur le rapport par la lecture";
  } else if (printedEnd === undefined) {
    origin = "";
  } else {
    origin = `date calculée : ${ruleLabel} après le rapport du ${toFrenchDate(reportDate)}, la date imprimée n'a pas été lue`;
  }
  const readingGap =
    engineRead && !matchingRead && absoluteDaysBetween(engineRead, end) > 2
      ? `La lecture${fileName ? ` de ${fileName}` : ""} avait relevé une autre date de fin (${toFrenchDate(engineRead)})` +
        `${printed ? "" : `, qui ne concorde pas avec la règle des ${ruleLabel}`} ; c'est la date ` +
        `${printed ? "imprimée sur le rapport" : "calculée d'après le rapport"} (${toFrenchDate(end)}) qui est retenue.`
      : undefined;
  return readingGap
    ? { fin: end, origineFin: endOrigin, origine: origin, ecartLecture: readingGap }
    : { fin: end, origineFin: endOrigin, origine: origin };
}

/** "(origin)" or "; origin" in a reason, nothing when the origin is empty. */
function inParentheses(origin: string) {
  return origin ? ` (${origin})` : "";
}
function afterSemicolon(origin: string) {
  return origin ? ` ; ${origin}` : "";
}

/** Agreement windows between the date read and the computed one (decision 10), in days. */
const DPE_READ_TOLERANCE_DAYS = DPE_VISIT_TO_ISSUE_TOLERANCE_DAYS;
const INSPECTION_READ_TOLERANCE_DAYS = 7;
const ERP_READ_TOLERANCE_DAYS = 7;

/** What `assessDiagnosticValidity` builds before adding the landlord's short reason. */
type RawVerdict = Omit<DiagnosticValidityVerdict, "motifBailleur"> & { motifBailleur?: string };

export function assessDiagnosticValidity(
  code: DiagnosticCode,
  performedOn: string | null,
  conclusion: string | null,
  reference: Date = new Date(),
  /**
   * EXPLICIT presence of the substance (asbestos...), extracted as a boolean
   * by the engine. When given, it PREVAILS over the analysis of the conclusion
   * text: this fixes the inconsistency seen on 2026-07-21 (a title "Absence
   * d'amiante" with a "Présence relevée" alert, because title and verdict read
   * two different text fields). A single boolean cannot contradict itself.
   */
  presence?: boolean | null,
  /**
   * The end date PRINTED on the report's title page (text layer, read at split
   * time, free): it is authoritative for the DPE, electricity, gas and risk
   * reports. See `resolveValidityEnd`.
   */
  printedEnd?: PrintedValidityEnd | null,
  /**
   * The end date the paid reading found (`validiteAffichee`). It is not
   * authoritative alone: kept when it agrees with the computation (without a
   * printed date), otherwise dropped and reported as a watch point.
   */
  engineReadEnd?: string | null,
  /** The document file, so a gap watch point can name it (rule 16). */
  fileName?: string | null
) {
  const raw = buildRawVerdict(code, performedOn, conclusion, reference, presence, printedEnd, engineReadEnd, fileName);
  return { ...raw, motifBailleur: raw.motifBailleur ?? raw.motif };
}

function buildRawVerdict(
  code: DiagnosticCode,
  performedOn: string | null,
  conclusion: string | null,
  reference: Date,
  presence: boolean | null | undefined,
  printedEnd: PrintedValidityEnd | null | undefined,
  engineReadEnd: string | null | undefined,
  fileName: string | null | undefined
) {
  const date = performedOn ? new Date(performedOn) : null;
  const hasValidDate = date && !Number.isNaN(date.getTime());

  switch (code) {
    case "dpe": {
      if (!hasValidDate) return { valide: null, motif: "Date de réalisation non lue - à vérifier par le gestionnaire" };
      // ⚠ Statutory lapse comes FIRST: a DPE from before 01/07/2021 has lapsed
      // even if its title page prints a later end date.
      if (date < new Date("2021-07-01"))
        return {
          valide: false,
          motif: `DPE du ${toFrenchDate(date)} (ancienne méthode) : caduc - tous les DPE d'avant le 01/07/2021 ont expiré. À refaire.`,
        };
      const f = resolveValidityEnd(
        addYears(date, 10),
        "10 ans",
        date,
        printedEnd,
        engineReadEnd,
        DPE_READ_TOLERANCE_DAYS,
        fileName
      );
      const shared = {
        fin: toIsoDay(f.fin),
        origineFin: f.origineFin,
        ...(f.ecartLecture ? { ecartLecture: f.ecartLecture } : {}),
      };
      // The card reason carries the origin; the landlord's short reason (decision 11) never does.
      const dpeReason = (origin: string) =>
        f.fin > reference
          ? `DPE valable jusqu'au ${toFrenchDate(f.fin)}${inParentheses(origin)}.`
          : `DPE périmé depuis le ${toFrenchDate(f.fin)}${inParentheses(origin)} : à refaire.`;
      return { valide: f.fin > reference, motif: dpeReason(f.origine), motifBailleur: dpeReason(""), ...shared };
    }
    case "plomb": {
      // ⚠ THE BOOLEAN FIRST, THE TEXT SECOND. A document of file 6312 carried
      // `presence: false` without a word of conclusion: the text alone could
      // not judge it, and the report flipped to "lead present".
      const leadPresent = observedSubstancePresence(presence, conclusion);
      if (leadPresent === false)
        return {
          valide: true,
          motif: "Constat plomb négatif : validité illimitée.",
        };
      if (!hasValidDate)
        return {
          valide: null,
          motif: "Conclusion ou date non lues - un constat négatif est illimité, sinon 6 ans : à vérifier.",
        };
      const end = addYears(date, 6);
      const verdict: RawVerdict =
        end > reference
          ? { valide: true, motif: `Constat avec présence de plomb : valable jusqu'au ${toFrenchDate(end)} (6 ans).` }
          : {
              valide: false,
              motif: `Constat plomb périmé depuis le ${toFrenchDate(end)} - à refaire (présence de plomb : 6 ans).`,
            };
      /**
       * ⚠ THE OWNER'S SHORT REASON KEEPS THE REASON (decision 17): here the reason is
       * written AFTER the instruction ("à refaire (présence de plomb : 6 ans)"), and a
       * blind cut from "à refaire" removed it. The short reason is written separately,
       * the reason in plain words, without instruction (the email sentence carries it).
       */
      return verdict.valide
        ? verdict
        : { ...verdict, motifBailleur: `Constat plomb périmé depuis le ${toFrenchDate(end)} (présence de plomb : 6 ans).` };
    }
    case "amiante": {
      if (!hasValidDate)
        return { valide: null, motif: "Date du repérage non lue - à vérifier (repérages d'avant le 01/04/2013 à refaire)." };
      if (date < new Date("2013-04-01")) {
        // ⚠ The reason (incomplete material lists) stays in the owner's short
        //   reason (decision 17): "even if negative" explains why a negative
        //   survey is redone anyway.
        const reason = `Repérage amiante du ${toFrenchDate(date)} : antérieur au 01/04/2013, à refaire même si négatif (listes de matériaux incomplètes).`;
        return { valide: false, motif: reason, motifBailleur: reason };
      }
      // The explicit boolean prevails over the text (never a contradiction).
      const asbestosPresent = observedSubstancePresence(presence, conclusion);
      if (asbestosPresent === false)
        return { valide: true, motif: "Absence d'amiante : repérage postérieur à 2013, validité illimitée." };
      if (asbestosPresent === true || (conclusion && !NEGATIVE_FINDING.test(conclusion))) {
        /**
         * ⚠⚠ COMPUTE, DO NOT ASK FOR A CHECK ANYMORE.
         *
         * Order of 01/09/2026: "why do you say validity to check? you have the diagnostic
         * date and you know its duration". Asking to check what can be computed hands the
         * manager work already billed.
         *
         * The SURVEY itself stays unlimited after 2013. What has a duration is the
         * PERIODIC ASSESSMENT of the condition, required every 3 years while asbestos
         * remains in place. It is dated from the survey, lacking a more recent
         * assessment in the file.
         */
        const nextAssessment = addYears(date, 3);
        return nextAssessment > reference
          ? {
              valide: true,
              motif: `Amiante en place : repérage illimité, prochaine évaluation périodique de l'état de conservation attendue avant le ${toFrenchDate(nextAssessment)} (3 ans).`,
            }
          : {
              valide: false,
              motif: `Amiante en place : l'évaluation périodique de l'état de conservation devait être refaite avant le ${toFrenchDate(nextAssessment)} (3 ans depuis le repérage) - à faire établir.`,
              // The owner's short reason: the plain reason, without the instruction (decision 17).
              motifBailleur: `Amiante en place : l'évaluation périodique de l'état de conservation devait être refaite avant le ${toFrenchDate(nextAssessment)} (3 ans depuis le repérage).`,
            };
      }
      return { valide: true, motif: "Repérage amiante négatif postérieur à 2013 : validité illimitée." };
    }
    case "elec":
    case "gaz": {
      if (!hasValidDate) return { valide: null, motif: "Date non lue - l'état est valable 6 ans en location : à vérifier." };
      const f = resolveValidityEnd(
        addYears(date, 6),
        "6 ans",
        date,
        printedEnd,
        engineReadEnd,
        INSPECTION_READ_TOLERANCE_DAYS,
        fileName
      );
      const shared = {
        fin: toIsoDay(f.fin),
        origineFin: f.origineFin,
        ...(f.ecartLecture ? { ecartLecture: f.ecartLecture } : {}),
      };
      const inspectionReason = (origin: string) =>
        f.fin > reference
          ? `État valable jusqu'au ${toFrenchDate(f.fin)} (6 ans en location${afterSemicolon(origin)}).`
          : `État périmé depuis le ${toFrenchDate(f.fin)} (6 ans en location${afterSemicolon(origin)}) : à refaire.`;
      return { valide: f.fin > reference, motif: inspectionReason(f.origine), motifBailleur: inspectionReason(""), ...shared };
    }
    case "erp": {
      if (!hasValidDate)
        return { valide: null, motif: "Date non lue - l'état des risques doit avoir moins de 6 mois à la signature." };
      // "Valide jusqu'au" printed by the inspector (as on 6587), otherwise 6 computed months.
      const f = resolveValidityEnd(
        addMonths(date, 6),
        "6 mois",
        date,
        printedEnd,
        engineReadEnd,
        ERP_READ_TOLERANCE_DAYS,
        fileName
      );
      const shared = {
        fin: toIsoDay(f.fin),
        origineFin: f.origineFin,
        ...(f.ecartLecture ? { ecartLecture: f.ecartLecture } : {}),
      };
      const erpReason = (origin: string) =>
        f.fin > reference
          ? `ERP valable jusqu'au ${toFrenchDate(f.fin)} (6 mois${afterSemicolon(origin)}) ; devra avoir moins de 6 mois à la signature du bail.`
          : `ERP périmé depuis le ${toFrenchDate(f.fin)} (6 mois${afterSemicolon(origin)}) : à refaire (gratuit sur errial.georisques.gouv.fr).`;
      return { valide: f.fin > reference, motif: erpReason(f.origine), motifBailleur: erpReason(""), ...shared };
    }
    case "ensa":
      return {
        valide: true,
        motif: "Aucune durée réglementaire - sera régénéré à chaque nouveau bail (gratuit).",
      };
    case "surface":
      return {
        valide: true,
        motif: "Pas de durée : la mesure vaut tant que le logement n'est pas modifié par des travaux.",
      };
    case "termites":
      return {
        valide: null,
        motif: "Non exigé pour une location - lu pour information (à la vente : 6 mois de validité).",
      };
    case "merule":
      return {
        valide: null,
        motif: "Non exigé pour une location - lu pour information.",
      };
  }
}

/**
 * Alerts tied to the DPE class (Climate and Resilience law): blocking or
 * informational signals for the manager.
 */
export function dpeClassRentalAlerts(rating: string | null | undefined) {
  const c = (rating ?? "").trim().toUpperCase();
  if (c === "G")
    return [
      "Classe G : logement non décent depuis le 01/01/2025 - location interdite en l'état (bail conclu, renouvelé ou tacitement reconduit). Travaux nécessaires avant mise en location.",
    ];
  if (c === "F")
    return [
      "Classe F : gel des loyers (pas de révision, majoration ni augmentation à la relocation) - et location interdite à partir du 01/01/2028.",
    ];
  if (c === "E") return ["Classe E : location interdite à partir du 01/01/2034 - à anticiper avec le propriétaire."];
  return [];
}
