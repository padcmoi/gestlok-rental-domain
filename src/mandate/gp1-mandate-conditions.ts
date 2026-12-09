/**
 * THE MANDATE CONDITIONS, FILLED FROM GP1: the « Dossier GP » module.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS FILE (audit of 16/08/2026, two blocking findings)
 *
 * `splitManagementFees` and `parseGp1LettingFeeBasis` existed, tested,
 * and were called NOWHERE: every mandate went out with the agency's default
 * management rate and the blind default letting fee calculation, whatever
 * GP1 said about the file: including « Offert ».
 *
 * Here, both functions feed the conditions of screen 3: the management
 * rate SPLIT from `management_fees`, and the letting fees
 * PARSED from the GP1 label. The manager sees where each
 * number comes from and can correct it; what goes out is what they validated.
 *
 * ⚠ FILE SEPARATE FROM mandate-conditions.ts, AND IT MUST BE: the split
 * imports the group contracts from mandate-conditions; putting these functions
 * there would create an import cycle.
 */

import {
  CONFIRMED_MARITAL_LABELS,
  POWER_OF_ATTORNEY_ANSWER_NONE,
  POWER_OF_ATTORNEY_ANSWER_UNDECLARED,
  translateMandateConditions,
  type MandateCondition,
  type MandateConditionTranslation,
} from "./mandate-conditions";
import type { Gp1InventoryInclusion, Gp1LeaseDraftingTerms } from "../gp1/gp1-file-import";
import { parseGp1LettingFeeBasis, computeLettingFeeAmount } from "../fees/gp1-letting-fee-terms";
import { feeCapZoneLabel, lettingFeeCapsForZone, type FeeCapZone } from "../fees/letting-fee-legal-caps";
import { worksSpendingCap } from "./agency-mandate-terms";
import type { AgencyTerms } from "../agencies/agency-terms";
import { splitManagementFees } from "../fees/management-fee-split";

/** What the GP1 import provides to the conditions. */
export type Gp1ConditionsContext = {
  copropriete: boolean;
  /** `management_fees`: the TOTAL, GLI included. */
  honorairesGestionTotalTtc: number | null;
  /** `vacance_locative`: the option is taken. */
  vacanceLocative: boolean;
  /** `taux_gli` when GP1 provides it (very rare, but then it prevails). */
  tauxGliDuDossier: number | null;
  /** `owner_rental_fees`, the label spelled out. */
  libelleHonorairesLocation: string | null;
  /**
   * `state_of_play_owner` read: is the inventory included in these
   * fees?
   *
   * ⚠ AN AMOUNT ALONE DOES NOT SAY WHAT IT COVERS. The same amount may be all
   * included or the amount plus the inventory: two different mandates, written
   * with the same figure. The mention is therefore shown NEXT TO the amount, and
   * « non renseigné » is stated instead of falling back on the agency rule.
   */
  etatDesLieux: Gp1InventoryInclusion;
  /**
   * `bail_price` read, or null when GP1 is silent (file older than the option).
   * Carries the « rédaction du bail » condition of screen 3.
   */
  redactionBail: Gp1LeaseDraftingTerms | null;
  /** What is needed to compute the label. */
  loyerMensuel: number | null;
  chargesMensuelles: number | null;
  surfaceHabitable: number | null;
  /** `is_bee` / `is_gest`, when GP1 carries them. */
  estBee: boolean | null;
  /**
   * THE MUNICIPALITY'S ZONE, to compute the legal maximum next to the
   * file's condition.
   *
   * ⚠ OPTIONAL, AND ITS ABSENCE SHOWS: without a zone, no cap is
   * displayed. Better say nothing than announce a maximum computed on an
   * assumed zone, which would bill the tenant more than the law allows.
   * It is computed by `feeCapZoneFromTightMarketCategory(categorieZoneTendue)`.
   */
  zone?: FeeCapZone | null;
  /**
   * The date that selects the scale (the lease's). Absent, it is today's
   * scale: a mandate signed today falls under today's caps.
   */
  dateBaremeISO?: string;
  /**
   * THE FILE'S PRINCIPALS, for each one's « Capacité juridique » line.
   *
   * `nom` as the deed writes it (it is how the submission finds the record),
   * `protection` = the measure read in the deed (guardianship, curatorship, family
   * authorization, with the judgment reference) or null, `societe` true for a
   * legal entity (it has no legal capacity to declare: its
   * representative signs).
   *
   * Absent, no per-principal line is offered.
   */
  mandants?: Array<{
    nom: string;
    protection: string | null;
    societe: boolean;
    /**
     * Where this principal comes from: the deed, or GP1 alone (a co-owner
     * the deed does not name, decision 15). For a principal only GP1
     * names, « Non » is offered and the help says so (sixteenth round): the deed does not
     * name them, we do not declare capable a signatory whose identity
     * must be settled with the documents open.
     */
    origine?: "acte" | "gp1";
    /**
     * The marital status the deed states for this principal, as written, or null when it says nothing. A
     * natural person the deed is silent about, outside a couple, gets a « Situation maritale » line: without
     * an answer, the field stays empty at MyNotary (decisions 15 and 16 a).
     */
    situationActe?: string | null;
    /** What GP1 says of this principal's status, shown as a hint on that line, never sent on its own. */
    situationGp1?: string | null;
    /** The principal is one of the file's married couple: the couple sends « Marié(e) », no line is asked. */
    enCouple?: boolean;
  }>;
  /**
   * Whether the file holds the landlord's own PNO certificate. False: the agency offers its PNO, and the
   * « Acceptation par le Mandant de la PNO » answer is asked. Absent: no line is asked.
   */
  pnoAuDossier?: boolean;
};

/* ────────────────────── each principal's marital status ──────────── */

/** The placeholder of a status not answered yet: nothing goes out while it stays. */
export const MARITAL_STATUS_TO_CONFIRM = "À confirmer";

/**
 * THE « SITUATION MARITALE » LINE OF A PRINCIPAL THE DEED SAYS NOTHING ABOUT.
 *
 * GP1 alone never sends a status (decisions 15 and 16 a: « Célibataire » is its default value). The field
 * then stayed empty at MyNotary, the one orange question left on the landlord's record. The manager now answers
 * it on the screen: their answer goes out, GP1's word is only shown as a hint.
 */
function maritalStatusCondition(principal: { nom: string; situationGp1?: string | null }) {
  const gp1 = principal.situationGp1?.trim() || null;
  return {
    cle: `situationMaritale:${principal.nom}`,
    question: `Situation maritale de ${principal.nom}`,
    reponse: MARITAL_STATUS_TO_CONFIRM,
    choix: [...Object.values(CONFIRMED_MARITAL_LABELS), MARITAL_STATUS_TO_CONFIRM],
    origine: "bailleur",
    precision:
      "L'acte ne dit rien de sa situation. " +
      (gp1 ? `GP1 dit « ${gp1} », sans que rien ne le confirme (« Célibataire » est sa valeur par défaut). ` : "") +
      "Votre réponse part sur sa fiche chez MyNotary ; sans réponse, la case y reste vide.",
    traduction: { canal: "decision", champ: "situationMaritale", mandant: principal.nom },
  } satisfies MandateCondition;
}

/** The placeholder of the PNO answer not asked yet: nothing goes out while it stays. */
export const PNO_TO_ASK = "À demander au bailleur";

/** THE « ACCEPTATION PAR LE MANDANT DE LA PNO » LINE, when the file holds no PNO certificate of the landlord. */
function pnoAcceptanceCondition() {
  return {
    cle: "pnoAcceptee",
    question: "Le bailleur accepte-t-il l’assurance propriétaire non occupant (PNO) proposée par l’agence ?",
    reponse: PNO_TO_ASK,
    choix: ["Oui", "Non", PNO_TO_ASK],
    origine: "bailleur",
    precision:
      "Le dossier ne contient pas d’attestation PNO du bailleur : le mandat propose celle de l’agence. Sa réponse " +
      "part chez MyNotary (« Acceptation par le Mandant de la PNO ») ; sans réponse, la case y reste vide.",
    traduction: { canal: "decision", champ: "pno" },
  } satisfies MandateCondition;
}

/* ────────────────────── each principal's legal capacity ──────────── */

/**
 * THE « CAPACITÉ JURIDIQUE » LINE OF A PRINCIPAL, editable before submission.
 *
 * Since 15/09/2026, « aucun régime de protection » (« Capable » at
 * MyNotary) is a LINK declared on the principal's record, the one the
 * manager clicked by hand in their interface. The agency rule
 * (the agency, 26/08/2026): capable, unless stated otherwise. So « Oui » offered
 * when the deed mentions no measure, and the manager unchecks it if she
 * knows otherwise.
 *
 * ⚠ WHEN THE DEED MENTIONS A MEASURE, NOTHING IS DECLARED: the answer is
 * « Non », the detail quotes the measure as the deed writes it, and the
 * judgment must be attached at MyNotary. A guardianship or curatorship is
 * declared with the guardian's or curator's record, which the file does not carry.
 */
function legalCapacityCondition(principal: { nom: string; protection: string | null; origine?: "acte" | "gp1" }) {
  const measure = principal.protection?.trim() || null;
  // A principal only GP1 names (the deed does not name them, decision 15):
  // « Non » offered, and the help says why (sixteenth round; until then the help
  // claimed « l'acte n'en mentionne aucun » of a person the deed does not
  // mention at all, and « Oui » declared capable a signatory still to be settled).
  const gp1NamedOnly = !measure && principal.origine === "gp1";
  return {
    cle: `capaciteJuridique:${principal.nom}`,
    question: `Capacité juridique de ${principal.nom}`,
    reponse: measure || gp1NamedOnly ? "Non" : "Oui",
    choix: ["Oui", "Non"],
    origine: "calcul",
    precision: measure
      ? `L'acte mentionne une mesure de protection : « ${measure} ». Rien ne sera déclaré ; le jugement est à joindre chez MyNotary.`
      : gp1NamedOnly
        ? "L'acte ne nomme pas ce mandant : il vient de GP1 seul. Son identité est à trancher pièces ouvertes avant de le déclarer capable ; répondez « Oui » seulement si vous savez qu'il signe et qu'aucune mesure de protection ne le concerne."
        : "Aucun régime de protection (l'acte n'en mentionne aucun). « Oui » déclare le mandant capable chez MyNotary ; répondez « Non » si vous savez le contraire.",
    traduction: { canal: "lien", lien: "AUCUN_REGIME_PROTECTION", mandant: principal.nom },
  } satisfies MandateCondition;
}

/* ────────────────────── each principal's power of attorney ────────────────── */

/**
 * THE « PROCURATION » LINE OF A PRINCIPAL, editable before submission (decision 17
 * of 21/09/2026).
 *
 * Since 21/09/2026, « aucune procuration » is a LINK declared on the
 * principal's record FOR THE CONTRACT of the mandate (`AUCUN_PROCURATION` +
 * `contractId`), the one the manager clicked by hand in their
 * interface (`LINK__PROCURATION__AUCUN`, screenshot of 26/08/2026). The
 * agency rule: the principal signs personally, electronically, power of attorney
 * is the exception. So « Aucune (le mandant signe lui-même) » offered, and the
 * manager switches to « Ne rien déclarer » if she knows otherwise (a
 * power of attorney to an agent is declared at MyNotary: no document in the
 * file names the agent).
 *
 * ⚠ A principal COMPANY has its line too: it is the lessor on the
 * mandate, and the power of attorney is declared on its record (legal entity).
 * ⚠ A principal only GP1 names (the deed does not name them): « Ne rien
 * déclarer » offered, as for capacity: nothing is declared for a
 * signatory whose identity must be settled with the documents open.
 */
function powerOfAttorneyCondition(principal: { nom: string; societe: boolean; origine?: "acte" | "gp1" }) {
  const gp1NamedOnly = principal.origine === "gp1";
  return {
    cle: `procuration:${principal.nom}`,
    question: `Procuration de ${principal.nom}`,
    reponse: gp1NamedOnly ? POWER_OF_ATTORNEY_ANSWER_UNDECLARED : POWER_OF_ATTORNEY_ANSWER_NONE,
    choix: [POWER_OF_ATTORNEY_ANSWER_NONE, POWER_OF_ATTORNEY_ANSWER_UNDECLARED],
    origine: "calcul",
    precision: gp1NamedOnly
      ? "L'acte ne nomme pas ce mandant : il vient de GP1 seul. Son identité est à trancher pièces ouvertes avant de déclarer quoi que ce soit pour lui ; choisissez « Aucune (le mandant signe lui-même) » seulement si vous savez qu'il signe lui-même."
      : `${principal.societe ? "La société signe par son représentant légal" : "Le mandant signe lui-même"}, par voie électronique : la procuration est l'exception. « Aucune (le mandant signe lui-même) » déclare « aucune procuration » chez MyNotary pour ce mandat ; choisissez « Ne rien déclarer » si une procuration est donnée (elle se déclare alors chez MyNotary, avec la fiche du mandataire).`,
    traduction: { canal: "lien", lien: "AUCUN_PROCURATION", mandant: principal.nom },
  } satisfies MandateCondition;
}

/* --------------------------------- the legal maximum, written next to the file */

const cents = (n: number) =>
  n
    .toFixed(2)
    .replace(".", ",")
    // Spaced thousands: « 1 234,56 € » reads at a glance.
    .replace(/\B(?=(\d{3})+(?!\d))/, " ");

/**
 * THE LEGAL CAP, COMPUTED, NEXT TO THE GP1 CONDITION.
 *
 * ⚠ THE AGENCY'S REQUEST: the file's condition is NOT the legal maximum, and
 * the screen said so nowhere. GP1 may announce a surface times a rate per m²
 * below the 13.12 €/m² the law allows: the manager must see both
 * numbers to know what they validate.
 *
 * ⚠⚠ NOTHING RATHER THAN A WRONG FIGURE. Without zone or surface, the function
 * returns `null` and the detail stays silent: a cap computed on an assumed
 * zone would suggest a right that does not exist, in one direction or
 * the other.
 *
 * ⚠ A CAP IS NOT AN AMOUNT DUE (article 5 I of the law of 6 July 1989):
 * when the agency announces less, its amount applies. The sentence
 * NOTES the gap, it never suggests aligning.
 */
export function legalLettingFeeCapSentence(entries: {
  zone: FeeCapZone | null | undefined;
  surfaceHabitable: number | null;
  /** The amount computed from GP1, when it could be. */
  montantGp1: number | null;
  dateBaremeISO?: string;
}) {
  const { zone, surfaceHabitable: surface } = entries;
  if (!zone) return null;
  if (surface === null || !Number.isFinite(surface) || surface <= 0) return null;

  const p = lettingFeeCapsForZone(zone, entries.dateBaremeISO);
  const perSquareMetre = Math.round((p.redaction + p.etatDesLieux) * 100) / 100;
  const total = Math.round(perSquareMetre * surface * 100) / 100;
  const readSurface = String(surface).replace(".", ",");

  const cap =
    `Plafond légal en ${feeCapZoneLabel(zone)} : ${cents(perSquareMetre)} €/m² ` +
    `(${cents(p.redaction)} rédaction + ${cents(p.etatDesLieux)} état des lieux), ` +
    `soit ${cents(total)} € pour ${readSurface} m².`;

  const amount = entries.montantGp1;
  if (amount === null || !Number.isFinite(amount)) return cap;

  const gap = Math.round((total - amount) * 100) / 100;
  if (gap === 0) return `${cap} La condition GP1 est exactement au plafond.`;
  if (gap > 0) {
    return `${cap} La condition GP1 est en dessous de ${cents(gap)} € : c'est elle qui s'applique, un plafond n'est pas un dû.`;
  }
  return `${cap} ⚠ La condition GP1 dépasse ce maximum de ${cents(-gap)} € : au-delà, le locataire peut en demander restitution.`;
}

/* ────────────── the inventory: the box, the label, and their gap ────── */

/** What the file's « état des lieux » box makes the condition say. */
const INVENTORY_MENTION: Record<Gp1InventoryInclusion, string> = {
  inclus: "état des lieux inclus",
  nonInclus: "état des lieux NON inclus, facturé en sus",
  nonRenseigne: "état des lieux : GP1 ne dit pas s'il est compris",
};

/** The justification sentence, under the amount. */
const INVENTORY_REASON: Record<Gp1InventoryInclusion, string> = {
  inclus: "L'état des lieux est COMPRIS dans ce montant : c'est la case « état des lieux » du dossier GP1 qui le dit.",
  nonInclus:
    "L'état des lieux n'est PAS compris dans ce montant, il se facture en sus : c'est la case « état des lieux » du dossier GP1 qui le dit.",
  nonRenseigne:
    "⚠ La case « état des lieux » du dossier GP1 est vide : personne n'a dit si l'état des lieux est compris dans ce montant. La question reste ouverte, elle ne se répond pas par la règle d'agence.",
};

/**
 * WHAT THE GP1 LABEL ITSELF SAYS ABOUT THE INVENTORY.
 *
 * ⚠ WHY READ THE SAME THING TWICE: because the two do not
 * always agree. The manager types the amount in the « Autre » field and
 * forgets to change the button, so « N EDL inclus » ends up in a
 * file whose box says NOT included, and « N€ + N€m2 EDL » (inventory
 * extra) in a file whose box says included.
 *
 * Returns null as soon as the sentence does not mention the inventory: silence is
 * not disagreement. Without this guard, « N% TTC du loyer annuel charges
 * incluses » would be read as « état des lieux inclus » because of the sole word
 * « incluses », and a contradiction would be announced on a sound file.
 */
export function inventoryInclusionFromFeeLabel(label: string | null | undefined) {
  if (!label) return null;
  const t = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (!/(edl|etat des lieux)/.test(t)) return null;
  // « EDL inclus », « état des lieux compris », and the reverse order.
  if (/(edl|etat des lieux)[^,;.]{0,15}(inclus|compris)|(inclus|compris)[^,;.]{0,15}(edl|etat des lieux)/.test(t)) {
    return "inclus";
  }
  // « Offert (sauf EDL) », « hors EDL », « EDL en sus », and the
  // most common form: an amount ADDED for the inventory (« N€ + N€m2 EDL »).
  if (/(sauf|hors)\s+(l')?(edl|etat des lieux)|(edl|etat des lieux)[^,;.]{0,15}en sus|\+[^+]*(edl|etat des lieux)/.test(t)) {
    return "enSus";
  }
  return null;
}

/**
 * THE GAP BETWEEN THE BOX AND THE LABEL, STATED WITHOUT BEING SETTLED.
 *
 * ⚠ WE DO NOT CHOOSE IN THE MANAGER'S PLACE. Trusting the box would
 * bill an inventory announced as included; trusting the label would
 * give up a service that was sold. Both errors are about money,
 * and only one person knows what was negotiated.
 */
export function inventoryContradictionSentence(label: string | null | undefined, inventory: Gp1InventoryInclusion) {
  if (inventory === "nonRenseigne") return null;
  const fromLabel = inventoryInclusionFromFeeLabel(label);
  if (fromLabel === null) return null;
  const includedFlag = inventory === "inclus";
  if (includedFlag === (fromLabel === "inclus")) return null;
  return (
    `⚠ CONTRADICTION DANS GP1 : le libellé « ${String(label).trim()} » annonce l’état des ` +
    `lieux ${fromLabel === "inclus" ? "INCLUS" : "EN SUS"}, la case « état des lieux » du ` +
    `dossier dit ${includedFlag ? "INCLUS" : "EN SUS"}. Le montant est souvent tapé dans le champ ` +
    `« Autre » sans que le bouton soit changé. Le module ne tranche pas : seul le gestionnaire ` +
    `sait lequel des deux a été négocié.`
  );
}

/* ─────────────────────── lease drafting (bail_price) ───────────────── */

/**
 * WHERE THE « RÉDACTION DU BAIL » CONDITION GOES: NOWHERE, AND IT IS VERIFIED.
 *
 * The 1,335 questions of the MyNotary schema captured on 28/07 were
 * screened for « redaction », « bail », « honoraires » and « etat_des_lieux ».
 * What exists on the lessor side is an AMOUNT, not a status:
 * `honoraires_prestation_redaction_bailleur` (« Honoraires de visite,
 * constitution de dossier, rédaction du bail »), and it is ALREADY set at submission
 * by the agency rule, to `HONORAIRES_BAILLEUR_REDACTION_TTC`.
 *
 * ⚠⚠ WRITING THE STATUS THERE WOULD DESTROY THE AMOUNT. « Incluse » or « Offerte »
 * carry no number: the answer would go out empty, or worse as 0, erasing an
 * amount nobody decided to erase. It is the same choice as for the
 * `agencyLettingFees` condition, internal for the same reason.
 *
 * ⚠ AND A DEFECT THAT REMAINS OPEN, NOTED WITHOUT BEING FIXED HERE: the mandate
 * sets the agency's drafting fee WHATEVER `bail_price`. On a file where
 * GP1 says « inclus » or « offert », the mandate thus bills a drafting that
 * the agency announced as included or free. The condition tells the
 * manager; fixing it requires a ruling that has not been made.
 */
const LEASE_DRAFTING_TRANSLATION: MandateConditionTranslation = {
  canal: "interne",
  pourquoi:
    "aucune question MyNotary ne reçoit le STATUT de la rédaction ; la seule voisine, " +
    "« honoraires_prestation_redaction_bailleur », est un MONTANT déjà posé à l’envoi par la " +
    "règle d’agence, qu’un statut sans nombre effacerait",
};

/**
 * LEASE DRAFTING: WHAT GP1 SAYS ABOUT IT, AND NOTHING MORE.
 *
 * ⚠ THE RATE IS NOT IN GP1. The drafting fee is an agency rule; GP1 only
 * says WHO pays. Writing an amount where GP1 says « inclus » would invent a
 * charge.
 */
function leaseDraftingCondition(terms: AgencyTerms, leaseDrafting: Gp1LeaseDraftingTerms | null) {
  const draftingRate = String(terms.leaseDraftingFeeInclTax).replace(".", ",");
  const extraDraftingAnswer = `Facturée en sus : ${draftingRate} € TTC`;
  const common = {
    cle: "redactionBail",
    question: "Rédaction du bail : incluse dans les honoraires ou facturée en sus ?",
    // The possible answers, in the order the manager meets them.
    choix: [
      "Incluse dans les honoraires de location",
      extraDraftingAnswer,
      "Offerte",
      "Reprise de gestion",
      "À demander au gestionnaire",
    ],
    traduction: LEASE_DRAFTING_TRANSLATION,
  };

  // ⚠ GP1 SILENT: THE QUESTION IS ASKED, NOT ASSUMED. And emptiness is not
  // the manager's oversight: the `bail_price` option is about a year old,
  // an empty file is a file older than it.
  if (leaseDrafting === null) {
    return {
      ...common,
      reponse: "À demander au gestionnaire",
      origine: "bailleur",
      precision:
        "La case « rédaction du bail » du dossier GP1 est vide. ⚠ CE N’EST PAS UN OUBLI DE " +
        "SAISIE : l’option a été mise en place il y a un an environ, et un dossier vide est un " +
        `dossier plus ancien qu’elle. Tarif d’agence si la rédaction se facture : ${draftingRate} € TTC.`,
    } satisfies MandateCondition;
  }

  if (leaseDrafting.forme === "inconnu") {
    return {
      ...common,
      reponse: "À demander au gestionnaire",
      origine: "bailleur",
      precision:
        `GP1 porte « ${leaseDrafting.brut} » dans la case « rédaction du bail », valeur absente ` +
        "des quatre relevées (non_inclus, inclus, offert, reprise_gestion) : le module ne " +
        "l’interprète pas plutôt que de l’interpréter de travers.",
    } satisfies MandateCondition;
  }

  // ⚠ A MANAGEMENT TAKEOVER IS NOT AN ANSWER ABOUT FEES. GP1 files
  // the case, it does not say what is billed: inferring it would write into the mandate
  // a free service, or a charge, that nobody stated.
  if (leaseDrafting.forme === "repriseGestion") {
    return {
      ...common,
      reponse: "Reprise de gestion",
      origine: "gp1",
      precision:
        "GP1 range ce dossier en « reprise de gestion ». Ce que cela implique sur les honoraires " +
        "de rédaction n’est écrit nulle part dans GP1 : à confirmer par le gestionnaire, jamais " +
        "à déduire du classement.",
    } satisfies MandateCondition;
  }

  const fromGp1 =
    "La condition vient de GP1 (case « rédaction du bail »), saisie avant nous : on la lit, on ne " +
    "la remplace pas par la règle d’agence.";
  // ⚠ NOTE, NOT FIX: the mandate sets the agency's drafting fee whatever
  // `bail_price`. When GP1 announces drafting included or free, the
  // manager must know BEFORE signing, not after.
  const presetAmountWarning =
    ` ⚠ Le mandat pose malgré tout ${draftingRate} € TTC de rédaction au bailleur (règle ` +
    "d’agence appliquée à l’envoi) : à retirer chez MyNotary si la rédaction ne se facture pas.";

  if (leaseDrafting.forme === "nonInclus") {
    return {
      ...common,
      reponse: extraDraftingAnswer,
      origine: "gp1",
      precision:
        `${fromGp1} GP1 dit la rédaction NON comprise dans les honoraires de location ; les ` +
        `${draftingRate} € TTC sont le tarif de l’agence, GP1 ne porte aucun montant.`,
    } satisfies MandateCondition;
  }

  if (leaseDrafting.forme === "offert") {
    return {
      ...common,
      reponse: "Offerte",
      origine: "gp1",
      precision: `${fromGp1}${presetAmountWarning}`,
    } satisfies MandateCondition;
  }

  return {
    ...common,
    reponse: "Incluse dans les honoraires de location",
    origine: "gp1",
    precision: `${fromGp1} Elle est donc déjà payée par le montant ci-dessus.${presetAmountWarning}`,
  } satisfies MandateCondition;
}

/**
 * The conditions of screen 3, GP1 first.
 *
 * Starts from the agency's default conditions and replaces what GP1 knows better than the agency
 * rule: the FILE's management rate, the FILE's letting
 * condition, the company carrying the mandate, the group contract per vacancy.
 */
export function gp1MandateConditions(terms: AgencyTerms, ctx: Gp1ConditionsContext) {
  const conditions = terms.defaultMandateConditions.filter((c) => !c.siCopropriete || ctx.copropriete).map((c) => ({ ...c }));

  const replace = (key: string, updates: Partial<MandateCondition>) => {
    const i = conditions.findIndex((c) => c.cle === key);
    if (i >= 0) conditions[i] = { ...conditions[i], ...updates };
  };

  // ── MANAGEMENT fees: the split of the GP1 rate, never the agency's fixed rate.
  const split = splitManagementFees(terms, {
    totalTtc: ctx.honorairesGestionTotalTtc,
    vacanceLocative: ctx.vacanceLocative,
    tauxGliDuDossier: ctx.tauxGliDuDossier,
  });
  const managementCondition: MandateCondition =
    "manque" in split
      ? {
          cle: "honorairesGestion",
          question: "Honoraires de gestion courante",
          reponse: "À demander au gestionnaire",
          origine: "bailleur",
          bloquant: true,
          precision: `${split.manque} Sans taux, le mandat partirait avec la valeur d'agence sans que personne l'ait décidé.`,
          traduction: {
            canal: "parametre",
            id: "mandat_gestion_honoraires_pourcentage",
            forme: "nombre",
          },
        }
      : {
          cle: "honorairesGestion",
          question: "Honoraires de gestion courante",
          reponse: `${String(split.gestion).replace(".", ",")} % TTC`,
          origine: "gp1",
          // The calculation shown, never a bare rate: the zero
          // wrong figure rule.
          precision: split.calcul,
          traduction: {
            canal: "parametre",
            id: "mandat_gestion_honoraires_pourcentage",
            forme: "nombre",
          },
        };
  conditions.push(managementCondition);

  // ── LETTING fees: the GP1 label is READ, never ignored.
  const base = parseGp1LettingFeeBasis(ctx.libelleHonorairesLocation);
  const costing = computeLettingFeeAmount(base, {
    loyerHorsCharges: ctx.loyerMensuel,
    charges: ctx.chargesMensuelles,
    surface: ctx.surfaceHabitable,
  });
  const figure = "montant" in costing;
  // ⚠ THE LEGAL MAXIMUM IS WRITTEN NEXT TO THE FILE'S CONDITION (the agency): the
  // two numbers are unrelated, and the screen suggested the GP1
  // figure was the cap. Silent if the zone or the surface is missing.
  const cap = legalLettingFeeCapSentence({
    zone: ctx.zone,
    surfaceHabitable: ctx.surfaceHabitable,
    montantGp1: figure ? (costing.montant ?? null) : null,
    dateBaremeISO: ctx.dateBaremeISO,
  });
  const withCap = (text: string) => (cap ? `${text} ${cap}` : text);
  // ── THE INVENTORY IS WRITTEN NEXT TO THE AMOUNT, NOWHERE ELSE. An amount alone
  // does not say what it covers: an amount all included and the same amount plus
  // the inventory are two different mandates written with the same figure. The
  // mention therefore follows the GP1 label in the answer itself.
  // ⚠ EXCEPT WHEN THE ANSWER IS A PENDING ONE: « À demander au gestionnaire »
  // stays intact, otherwise the pending value is no longer recognized (it is what
  // stops an unsettled answer from going out). The mention then goes through the
  // detail, where it is just as readable.
  const rawWithInventory = `${base.brut} (${INVENTORY_MENTION[ctx.etatDesLieux]})`;
  const contradiction = inventoryContradictionSentence(ctx.libelleHonorairesLocation, ctx.etatDesLieux);
  const withInventory = (text: string) =>
    [text, INVENTORY_REASON[ctx.etatDesLieux], contradiction].filter((p) => Boolean(p)).join(" ");
  replace("honorairesLocation", {
    reponse:
      base.forme === "aPreciser"
        ? "À demander au gestionnaire"
        : figure
          ? `${rawWithInventory} : ${costing.calcul}`
          : rawWithInventory,
    origine: base.forme === "aPreciser" ? "bailleur" : "gp1",
    precision: withInventory(
      withCap(
        base.forme === "aPreciser"
          ? `GP1 porte « ${ctx.libelleHonorairesLocation ?? ""} » et le module ne sait pas l'interpréter : ${"raison" in base ? base.raison : ""} C'est la condition du DOSSIER qui fait foi, pas la règle d'agence.`
          : figure
            ? "La condition vient de GP1, saisie avant nous : on la lit, on ne la remplace pas par la règle d’agence."
            : `Condition GP1 comprise (« ${base.brut} ») mais impossible à chiffrer : ${"manque" in costing ? costing.manque : "donnée manquante"}`
      )
    ),
  });

  // ── LEASE DRAFTING, the second thing the amount does not say.
  conditions.push(leaseDraftingCondition(terms, ctx.redactionBail));

  // ── LEGAL CAPACITY, one line per individual principal.
  //
  // ⚠ The generic line « Capacité juridique du mandant » (DEFAULT_MANDATE_CONDITIONS,
  // internal channel, « à saisir dans MyNotary ») is REPLACED by these lines as soon
  // as a principal is known: since 15/09/2026 the answer GOES OUT, as a
  // link, and a line still saying « ne part pas » would make someone re-enter by
  // hand what is already declared (lesson of 28/08/2026). Without a known principal,
  // the generic line stays, as before.
  const naturalPersonPrincipals = (ctx.mandants ?? []).filter((m) => !m.societe && m.nom.trim());
  if (naturalPersonPrincipals.length) {
    const i = conditions.findIndex((c) => c.cle === "capaciteJuridique");
    if (i >= 0) conditions.splice(i, 1);
    for (const m of naturalPersonPrincipals) conditions.push(legalCapacityCondition(m));
  }

  // ── POWER OF ATTORNEY, one line per principal, principal company included
  // (decision 17 of 21/09/2026). The generic line « Le mandant donne-t-il
  // procuration ? » (internal channel, « reste à cocher dans leur interface ») is
  // REPLACED as soon as a principal is known: the answer now GOES OUT, as a
  // link for the mandate's contract. Without a known principal, the line
  // stays generic, as before.
  const namedPrincipals = (ctx.mandants ?? []).filter((m) => m.nom.trim());
  if (namedPrincipals.length) {
    const i = conditions.findIndex((c) => c.cle === "procurationMandant");
    if (i >= 0) conditions.splice(i, 1);
    for (const m of namedPrincipals) conditions.push(powerOfAttorneyCondition(m));
  }

  // ── MARITAL STATUS, one line per natural person the deed says nothing about, outside a couple.
  for (const m of naturalPersonPrincipals) {
    if (m.enCouple || (m.situationActe ?? "").trim()) continue;
    conditions.push(maritalStatusCondition(m));
  }

  // ── THE PNO OFFER, when the landlord has no certificate of their own in the file.
  if (ctx.pnoAuDossier === false) conditions.push(pnoAcceptanceCondition());

  // ── The company carrying the mandate, per is_bee / is_gest.
  if (ctx.estBee !== null) {
    replace("mandataire", { reponse: terms.mandateHolders[ctx.estBee ? "BEE" : "GEST"] });
  }

  // ── The group contract follows the file's vacancy option.
  if (ctx.vacanceLocative) {
    const contract = terms.groupInsuranceContracts.gliVacance;
    replace("contratGroupe", {
      reponse: `${contract.libelle} - n° ${contract.numero}`,
      origine: "gp1",
    });
    replace("primeGli", {
      reponse: `${String(contract.primeAuMandat).replace(".", ",")} %`,
      origine: "gp1",
    });
    replace("honorairesContratAssurance", {
      reponse: `${String(contract.honorairesContratTtc).replace(".", ",")} % TTC`,
      origine: "gp1",
    });
  }

  return conditions;
}

/**
 * The MyNotary overrides of the GP module: translated conditions + calculations.
 *
 * The works cap keeps its rule spelled out as long as nobody
 * enters an amount: it is HERE that it is computed, from the rent, as the
 * validation screen of the autonomous flow does.
 */
export function gp1MyNotaryOverrides(terms: AgencyTerms, conditions: MandateCondition[], monthlyRent: number | null) {
  const translated = translateMandateConditions(terms, conditions);
  if (translated.parametres["mandat_gestion_travaux_plafond"] === undefined) {
    translated.parametres["mandat_gestion_travaux_plafond"] = worksSpendingCap(terms, monthlyRent).montant;
  }
  return translated;
}
