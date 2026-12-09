/**
 * THE MANDATE CONDITIONS: what no document says.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * The conditions the agency proposes for every mandate (term, letting fees,
 * works ceiling, group insurance contract, condominium use, plus the
 * landlord's answers) are the agency's own: they come from the application,
 * in `AgencyTerms.defaultMandateConditions`. This module holds what is done
 * with them: which ones apply to a file, which ones are still unanswered,
 * and how each answer reaches MyNotary.
 *
 * ⚠ EVERY ANSWER IS PROPOSED, NEVER IMPOSED. "As a rule there will be nothing
 * to change, but the property manager can change it if needed."
 */

import type { AgencyTerms } from "../agencies/agency-terms";

/** Where the proposed value comes from: the screen shows it, nothing comes from nowhere. */
export type MandateConditionSource =
  | "agence" // agency rule, the same for every mandate
  | "gp1" // taken from the partner's record
  | "calcul" // derived from other values of the file
  | "bailleur" // answer expected from the owner
  | "mynotary"; // internal setting of the mandate template

/**
 * WHERE A CONDITION'S ANSWER ACTUALLY GOES.
 *
 * ⚠⚠ WITHOUT THIS TABLE, THE CONDITIONS WENT OUT UNDER THEIR INTERNAL NAMES
 * (audit finding of 16/08/2026, blocking): MyNotary ignores an identifier it
 * does not know, the property manager's corrections were dropped and the
 * agency defaults went out instead. The channels:
 *
 *  - 'parametre': the answer becomes a MyNotary question whose identifier is
 *    VERIFIED by a test against the schemas captured on 28/07;
 *  - 'decision': the answer drives a decision of the file (GLI, vacancy, tax
 *    scheme), which the `decisions` body carries when sending;
 *  - 'lien': the answer becomes a LINK declared on the named principal's
 *    record, since 15/09/2026 (the MyNotary API links records:
 *    `POST /records/{id}/record-associations`). "Oui" declares the link, "Non"
 *    declares nothing; the decision travels in `decisions.capaciteJuridique`;
 *    since 21/09/2026 the POWER OF ATTORNEY too (`AUCUN_PROCURATION`, declared
 *    for the mandate contract): "Aucune (le mandant signe lui-même)" declares,
 *    "Ne rien déclarer" declares nothing, in `decisions.procuration`;
 *  - 'interne': no known MyNotary question carries it. It stays useful to the
 *    agency but is NOT SENT, and the screen must say so: a condition that looks
 *    sent and is not is the worst case.
 */
export type MandateConditionTranslation =
  | { canal: "parametre"; id: string; forme: "nombre" | "texte" }
  | { canal: "decision"; champ: "dispositifFiscal" | "gli" | "vacance" | "pno" }
  | { canal: "decision"; champ: "situationMaritale"; mandant: string }
  | { canal: "lien"; lien: "AUCUN_REGIME_PROTECTION" | "AUCUN_PROCURATION"; mandant: string }
  | { canal: "interne"; pourquoi: string };

/**
 * The two answers of a principal's "Procuration" line (GP screen): the first
 * declares "no power of attorney" in MyNotary for the mandate contract, the
 * second declares nothing. The same words on the standalone screen.
 */
export const POWER_OF_ATTORNEY_ANSWER_NONE = "Aucune (le mandant signe lui-même)";
export const POWER_OF_ATTORNEY_ANSWER_UNDECLARED = "Ne rien déclarer";

/** The statuses a manager can confirm on the screen, by MyNotary code, as the screen and the record state them. */
export const CONFIRMED_MARITAL_LABELS: Record<string, string> = {
  celibataire: "Célibataire",
  marie: "Marié(e)",
  pacse: "Pacsé(e)",
  divorce: "Divorcé(e)",
  veuf: "Veuf ou veuve",
};

/** A status confirmed on the screen, as a MyNotary code (or its screen label), or null when it is not one of those. */
export function confirmedMaritalCode(value: string | null | undefined) {
  const v = typeof value === "string" ? value.trim() : "";
  if (Object.hasOwn(CONFIRMED_MARITAL_LABELS, v)) return v;
  return Object.keys(CONFIRMED_MARITAL_LABELS).find((code) => CONFIRMED_MARITAL_LABELS[code] === v) ?? null;
}

export type MandateCondition = {
  cle: string;
  /** The QUESTION, as the property manager reads it. */
  question: string;
  /** The proposed answer. */
  reponse: string;
  origine: MandateConditionSource;
  /**
   * ⚠⚠ TRUE WHEN THE PROPERTY MANAGER CORRECTED THIS ANSWER THEMSELVES.
   *
   * Without this flag, the screen could not tell an answer it had just
   * computed from one corrected by hand: it kept both in browser storage and
   * wrote them back on the next opening. An engine fix then became invisible on
   * any file already opened once (the agency's finding of 20/08/2026: the fees
   * still showed the tenant's value an hour after the fix went live). Only an
   * answer carrying this flag is remembered.
   *
   * ⚠ The source is NOT enough to tell: a manual correction takes the
   * "bailleur" source, which is also that of native conditions.
   */
  corrigeeALaMain?: boolean;
  /** What justifies this answer, or the risk of leaving it empty. */
  precision?: string;
  /**
   * True when the mandate cannot be sent without it. Used to prevent an
   * incomplete submission, not for decoration.
   */
  bloquant?: boolean;
  /** Proposed values when the answer is a closed choice. */
  choix?: string[];
  /**
   * ⚠ A QUESTION THAT ONLY MAKES SENSE IN A CONDOMINIUM. "We have many
   * single-owner buildings" (the agency): asking about the condominium rules' use
   * when there is no condominium has no sensible answer.
   */
  siCopropriete?: boolean;
  /**
   * Where the answer goes. ⚠ MANDATORY for every new condition: a test rejects
   * a condition without a translation, so that no answer can be silently lost
   * between the screen and MyNotary again.
   */
  traduction: MandateConditionTranslation;
};

/**
 * The group insurance contract to put in the mandate, depending on whether the
 * landlord takes rental vacancy cover.
 *
 * ⚠ ONE PLACE DECIDES. Picking the contract by hand on each screen would end up
 * sending one contract's number with the other's rate: the landlord would be
 * attached to a cover that is not theirs, at the wrong price.
 */
export function groupInsuranceContractFor(terms: AgencyTerms, withRentalVacancy: boolean) {
  return withRentalVacancy ? terms.groupInsuranceContracts.gliVacance : terms.groupInsuranceContracts.gli;
}

/**
 * ⚠ WHAT LOOKS STANDING AND IS NOT.
 *
 * Two answers ticked in the drafting software's screens depend on the PROPERTY, not on the
 * agency. Fixing them would write in every mandate that the property is not
 * in a condominium and that an energy performance certificate exists, even
 * where that is false: two statements no review would catch, since they read
 * like normal answers.
 */
export const PROPERTY_DEPENDENT_MANDATE_QUESTIONS = [
  "Le bien est-il situé dans une copropriété ?",
  "Un DPE a-t-il été établi ?",
] as const;

/**
 * The questions the drafting software asks and leaves UNANSWERED: they are decided file by
 * file. Listed so that MyNotary does not forget them.
 */
export const PER_FILE_MANDATE_QUESTIONS = [
  "Le bien peut-il bénéficier de l’attestation de changement de classe de DPE ?",
  "Le bien est-il à usage d’habitation ou destiné à cet usage ?",
  "Le bailleur a-t-il opté pour un régime fiscal spécifique ?",
  "Les biens font-ils l’objet d’un conventionnement ?",
  "Le bien a-t-il été financé avec un PTZ ou un prêt conventionné ?",
  "Le bien a-t-il été indemnisé au titre d’une catastrophe naturelle ou technologique ?",
] as const;

/**
 * Translates the validated conditions into MyNotary overrides and decisions.
 *
 * ⚠⚠ ONLY TRANSLATABLE ANSWERS GO OUT. An 'interne' condition never goes out,
 * and the `internes` list goes back to the screen to say so; an unreadable
 * number in an answer meant to carry one does not go out either, and is
 * reported in `nonTraduites` instead of going out as 0.
 *
 * The GLI-related overrides only go out when the landlord ACCEPTED it: setting
 * a premium rate on a mandate with no GLI block would write a price for an
 * insurance nobody took out.
 */
export function translateMandateConditions(terms: AgencyTerms, conditions: MandateCondition[]) {
  const parameters: Record<string, string | number> = {};
  const internalOnly: Array<{ cle: string; question: string; pourquoi: string }> = [];
  const untranslated: Array<{ cle: string; question: string; reponse: string }> = [];
  /** What the answers drive on the file's decisions side. */
  const decisions: {
    gliSouhaitee?: boolean | null;
    vacanceLocativeSouhaitee?: boolean;
    dispositifFiscal?: boolean;
    dispositifFiscalLequel?: string;
    /** "Acceptation par le Mandant de la PNO": the landlord's answer to the agency's PNO offer. */
    pnoGestlokAdhesion?: boolean;
  } = {};
  /**
   * What the answers drive on the LINKS between records (since 15/09/2026).
   * `capaciteJuridique`: per principal, "Oui" = declare the "no protection
   * regime" link on their record, "Non" = declare nothing. `procuration`
   * (21/09/2026): per principal, "Aucune (le mandant signe lui-même)" =
   * declare "no power of attorney" for the mandate contract, "Ne rien
   * déclarer" = nothing. A placeholder answer produces nothing.
   */
  const links: {
    capaciteJuridique: Array<{ mandant: string; declarer: boolean }>;
    procuration: Array<{ mandant: string; declarer: boolean }>;
    /** Per principal the deed says nothing about: the marital status the manager confirmed, as a MyNotary code. */
    situationMaritale: Array<{ mandant: string; situation: string }>;
  } = {
    capaciteJuridique: [],
    procuration: [],
    situationMaritale: [],
  };

  const gliAccepted = conditions.find((c) => c.cle === "gliAcceptee")?.reponse.trim();

  const firstNumber = (text: string) => {
    const m = text.replace(",", ".").match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    const n = Number(m[0]);
    return Number.isFinite(n) ? n : null;
  };

  for (const c of conditions) {
    const answer = c.reponse.trim();
    // A placeholder value is not an answer: nothing goes out.
    if (!answer || /^à (demander|confirmer|préciser|établir)/i.test(answer)) continue;

    const t = c.traduction;
    if (t.canal === "interne") {
      internalOnly.push({ cle: c.cle, question: c.question, pourquoi: t.pourquoi });
      continue;
    }

    if (t.canal === "lien") {
      // Legal capacity: "Oui" declares the principal capable in
      // MyNotary, any other choice declares nothing. Power of attorney (21/09/2026):
      // only the answer "Aucune (le mandant signe lui-même)" declares, any
      // other choice ("Ne rien déclarer") declares nothing.
      if (t.lien === "AUCUN_PROCURATION") {
        links.procuration.push({ mandant: t.mandant, declarer: answer === POWER_OF_ATTORNEY_ANSWER_NONE });
      } else {
        links.capaciteJuridique.push({ mandant: t.mandant, declarer: answer === "Oui" });
      }
      continue;
    }

    if (t.canal === "decision") {
      if (t.champ === "situationMaritale") {
        const situation = confirmedMaritalCode(answer);
        if (situation) links.situationMaritale.push({ mandant: t.mandant, situation });
      } else if (t.champ === "pno") {
        if (answer === "Oui") decisions.pnoGestlokAdhesion = true;
        else if (answer === "Non") decisions.pnoGestlokAdhesion = false;
      } else if (t.champ === "dispositifFiscal") {
        decisions.dispositifFiscal = answer !== "Non";
        if (answer !== "Non" && answer !== "Oui") decisions.dispositifFiscalLequel = answer;
      } else if (t.champ === "gli") {
        if (c.cle === "gliAcceptee") {
          decisions.gliSouhaitee = answer === "Oui" ? true : answer === "Non" ? false : null;
        }
        // gliProposee "Non": no offer, so no GLI block at all.
        if (c.cle === "gliProposee" && answer === "Non") decisions.gliSouhaitee = undefined;
      } else if (t.champ === "vacance") {
        decisions.vacanceLocativeSouhaitee = answer.includes(terms.groupInsuranceContracts.gliVacance.numero);
      }
      continue;
    }

    // 'parametre' channel
    const isGliParameter = t.id.includes("assurance_gli");
    if (isGliParameter && gliAccepted !== "Oui") continue;

    if (t.forme === "nombre") {
      // ⚠ THE RULE SPELLED OUT IS NOT AN AMOUNT. "N % du loyer,
      // plancher X €" contains N: taking it as the ceiling in euros
      // would send N € of authorised works. As long as the answer speaks in
      // percent, the sending COMPUTATION sets the figure (see
      // gp1MyNotaryOverrides); only a typed amount goes out as is.
      if (c.cle === "plafondTravaux" && /%/.test(answer)) continue;
      const n = firstNumber(answer);
      if (n === null) {
        // ⚠ The works ceiling keeps its spelled-out rule until the
        // property manager types an amount: the computation happens when sending,
        // it is not a lost answer.
        if (c.cle !== "plafondTravaux") {
          untranslated.push({ cle: c.cle, question: c.question, reponse: answer });
        }
        continue;
      }
      parameters[t.id] = n;
    } else {
      parameters[t.id] = answer;
    }
  }

  return { parametres: parameters, decisions, liens: links, internes: internalOnly, nonTraduites: untranslated };
}

/** Displayable label of a source. */
export const MANDATE_CONDITION_SOURCE_LABELS: Record<MandateConditionSource, string> = {
  agence: "Règle de l’agence",
  gp1: "Fiche GP1",
  calcul: "Calculé",
  bailleur: "À confirmer avec le bailleur",
  mynotary: "Réglage du modèle MyNotary",
};

/**
 * The conditions to ask for THIS file: the agency's defaults.
 *
 * ⚠ A single-owner building is not asked about the use of its condominium
 * rules: it has none.
 */
export function mandateConditionsForFile(terms: AgencyTerms, isCondominium: boolean) {
  const conditions: MandateCondition[] = terms.defaultMandateConditions
    .filter((c) => !c.siCopropriete || isCondominium)
    .map((c) => ({ ...c }));
  return conditions;
}

/**
 * The conditions that block sending until they are answered.
 *
 * ⚠ "À demander au bailleur" IS NOT AN ANSWER. A placeholder value left as
 * is would go out with the mandate as if it were one.
 */
export function unansweredMandateConditions(conditions: MandateCondition[]) {
  return conditions.filter((c) => !c.reponse.trim() || /^à (demander|confirmer|préciser|établir)/i.test(c.reponse.trim()));
}
