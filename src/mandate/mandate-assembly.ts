/**
 * WHAT GOES TO MYNOTARY, AND WHERE EACH VALUE COMES FROM.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * Four sources feed the same mandate, and they do not weigh the same:
 *
 *   1. the read documents  - what the document carries, checkable;
 *   2. GP1                 - the file record, entered by hand;
 *   3. the manager's choice on a divergence - he decided between the two
 *      previous ones, knowingly;
 *   4. his input           - he supplied what neither of the two carried.
 *
 * ⚠ THE ORDER ABOVE IS THE REVERSE OF THE PRIORITY. What the manager
 * arbitrated or entered wins over everything: he has just looked at it.
 * Below that, a document wins over GP1 ONLY where the manager had nothing to
 * decide - that is, where both agree, or where GP1 is silent. Nothing is ever
 * overwritten silently.
 *
 * ⚠⚠ EVERY VALUE COMES OUT WITH ITS ORIGIN. Standing instruction: nothing
 * comes from nowhere. `assembleMandate` returns the extraction AND the list of
 * origins; the validation window shows the latter, and the manager can see,
 * line by line, which document produced what.
 */

import { MANDATE_REQUIREMENTS, mandateRequirementPaths, type MandateRequirement } from "./mandate-requirements";
import type { DocumentReadingRegistry } from "../documents/document-reading-registry";
// ⚠ ANSWER PARSING LEFT THIS FILE (2026-08-17). It lived here as expressions
// written on the fly, one of them anchored at the start of the string, which
// made "Location nue" silent. It is now proven by tests, in
// `manager-answer-parsing.ts`: a single place to fix, and it checks itself.
import { parseServiceChargeModeAnswer, parseYesNoAnswer, parseLeaseTypeAnswer } from "./manager-answer-parsing";
import { ANSWER_SUBFIELDS_BY_REQUIREMENT, splitSubfieldAnswer } from "./manager-input-requests";

export type MandateValueSource =
  | { quoi: "piece"; documentId: string; libelleGed: string; nomFichier: string }
  /**
   * ⚠ THE GP1 COLUMNS, NOT JUST "GP1" (the agency, 08-16: "I would like to know
   * where this information comes from"). "Is the property currently let" came
   * from a logical OR over two columns, and the screen only said four
   * letters. The columns declared in the catalogue now travel with the value,
   * to be displayed.
   */
  | { quoi: "gp1"; colonnes?: string[] }
  | { quoi: "choix"; parmi: number }
  | { quoi: "saisie" };

export type RetainedMandateValue = {
  cle: string;
  libelle: string;
  valeur: string;
  origine: MandateValueSource;
  /** Where it will be written in the body sent to MyNotary. */
  chemin: string;
  /**
   * Which body the value travels in: 'extraction' (the document fields),
   * 'decisions' (the file's answers: rent, property let, permit...) or
   * 'gp1' (the block the screen attaches to the send: landlord's civil status,
   * co-principals, negotiated fees).
   * ⚠ ALL THREE are sent: a channel is not a rank.
   */
  canal: "extraction" | "decisions" | "gp1";
};

/**
 * The requirements carried by the `decisions` body on send, not by the
 * extraction.
 *
 * ⚠⚠ BLOCKING FINDING OF THE 2026-08-16 AUDIT: these requirements had no path,
 * the assembly SKIPPED them (`continue`), and the value, including a manager
 * INPUT, vanished without a line on screen. The rent GP1 held never left, and
 * nothing blocked. Each now has its Decisions field, and
 * `applyManagerArbitrationsToDecisions` carries the arbitrations over to it.
 */
const DECISION_FIELD_BY_REQUIREMENT: Record<string, string> = {
  bienActuellementLoue: "bienActuellementLoue",
  loyerMensuel: "loyerMensuel",
  chargesMensuelles: "chargesMensuelles",
  permisLouer: "permisLouerDeclare",
  encadrementLoyer: "encadrementLoyerDeclare",
  dispositifFiscal: "dispositifFiscal",
  proceduresEnCours: "proceduresEnCours",
  meubleEtTypeBail: "typeBail",
  // The mandate's security deposit slot (the agency's request of 2026-08-25):
  // entered or prefilled by the rule, it travels as an amount.
  depotGarantie: "depotGarantieMandat",
};

export type MandateAssembly = {
  /** The extraction body, in the shape MyNotary already expects. */
  extraction: Record<string, unknown>;
  /** What was retained, value by value, with its origin. */
  retenues: RetainedMandateValue[];
  /**
   * The requirements for which NOTHING could be retained.
   * ⚠ They are named instead of leaving a hole: an empty field without
   * explanation suggests something missing in the property, not a missing
   * reading.
   */
  sansValeur: MandateRequirement[];
  /**
   * What the manager arbitrated WITHOUT US KNOWING WHERE TO WRITE IT.
   *
   * ⚠⚠ THIS IS NOT A DETAIL, IT IS AN ADMISSION TO DISPLAY. The manager ticked
   * a value; if it does not leave, he must learn it BEFORE sending, not
   * discover a mandate that ignores it. This happens for notions that have no
   * known slot yet.
   */
  nonPlacees: RetainedMandateValue[];
};

/**
 * The requirements whose expected answer is YES or NO.
 *
 * ⚠ SEEN BY THE AGENCY ON 2026-08-16: the line "Assurance propriétaire non
 * occupant en cours" showed a piece of a policy number. A closed
 * question is not answered with a field excerpt: what matters is whether we
 * HAVE the document or not. The detail (insurer, due date) qualifies the
 * answer, it does not replace it.
 */
const YES_NO_ANSWER: Record<string, { oui: string; non: string }> = {
  pno: {
    oui: "Oui - attestation PNO au dossier",
    non: "Non - aucune attestation PNO",
  },
};

/**
 * Replaces a value EVERYWHERE it is already written, without creating
 * anything.
 *
 * ⚠⚠ A READ PATH IS NOT A WRITE DESTINATION. The area's path,
 * `diagnostics.diagnosticsPresents.surfaceMesuree`, goes through an ARRAY of
 * diagnostics: setting it naively would replace the whole list with a
 * one-field object, and the mandate would lose all the other diagnostics.
 * Here we walk into each element and only touch existing leaves. Returns the
 * number of places rewritten.
 */
function replaceEverywhere(target: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split(".");
  let level: unknown[] = [target];
  for (const key of keys.slice(0, -1)) {
    const next: unknown[] = [];
    for (const node of level) {
      if (Array.isArray(node)) {
        for (const element of node) if (element && typeof element === "object") next.push(element);
        continue;
      }
      if (!node || typeof node !== "object") continue;
      const child = (node as Record<string, unknown>)[key];
      if (child !== undefined && child !== null) next.push(child);
    }
    // An array met on the way is unfolded BEFORE the next key.
    level = next.flatMap((child) => {
      if (!Array.isArray(child)) return [child];
      const items: unknown[] = child;
      return items;
    });
  }
  const lastKey = keys[keys.length - 1];
  let written = 0;
  for (const node of level) {
    if (!node || typeof node !== "object" || Array.isArray(node)) continue;
    const leafParent = node as Record<string, unknown>;
    if (!(lastKey in leafParent)) continue;
    leafParent[lastKey] = value;
    written++;
  }
  return written;
}

/**
 * Creates the path and writes to it, when the value existed nowhere.
 *
 * Returns false if the path goes through an array: we do not guess which
 * element the value should go to, and picking one would be inventing.
 */
function createAndSet(target: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split(".");
  let level: Record<string, unknown> = target;
  for (const key of keys.slice(0, -1)) {
    const next = level[key];
    if (Array.isArray(next)) return false;
    if (next === null || next === undefined || typeof next !== "object") {
      level[key] = {};
    }
    level = level[key] as Record<string, unknown>;
  }
  level[keys[keys.length - 1]] = value;
  return true;
}

/**
 * WHERE THE ARBITRATION IS REALLY WRITTEN, when the read paths are not honest
 * destinations.
 *
 * ⚠⚠ TWO BLOCKING DEFECTS OF THE 2026-08-16 AUDIT lived here:
 *
 *  - the ticked AREA was written into the read paths (the diagnostics array),
 *    while the SEND reads `acte.surface`: the summary said "measurement
 *    retained", the record left with the deed's area, and the per-m² fees were
 *    computed on a figure the screen claimed to have replaced;
 *  - the ticked SHARES were rewritten through `acte.lots.description` into the
 *    description of ALL the lots: each lot left described by a fraction.
 *
 * This table gives, for those requirements, the slot or slots the send READS.
 * A requirement absent from here keeps the general behaviour (replace where
 * the value already exists).
 */
const ARBITRATION_DESTINATIONS: Record<string, string[]> = {
  // The send reads `acte.surface` (property record); the copied DPE keeps the
  // same value so that two areas do not contradict each other in the body.
  surfaceHabitable: ["acte.surface", "diagnostics.dpe.surfaceHabitable"],
  // The send reads `tantiemes` at the root of the body (see mynotary.service):
  // NEVER the lot descriptions, which each describe a real lot.
  tantiemes: ["tantiemes"],
  /**
   * ⚠⚠ NO DESTINATION, AND IT IS THE ONLY SAFE CHOICE (2026-08-18).
   *
   * The displayed description is COMPOSED from the lots (dwelling then
   * annexes): it is the copy of no field. The send builds the property
   * record's description from the main lot, and each annex's from its own
   * (`buildMynotaryPropertyRecord` / `buildAnnexLotRecord`). Writing an
   * arbitrated description into the READ paths would therefore overwrite each
   * lot's NUMBER with the whole sentence - the same kind of damage as the
   * shares above, which redescribed every lot with a fraction.
   *
   * An empty array means: nothing to write. The value then falls into
   * `nonPlacees`, and the screen announces it in red - an admission is better
   * than a mandate silently damaged.
   */
  designationLots: [],
};

/**
 * ⚠⚠ THESE REQUIREMENTS LEAVE THROUGH THE `gp1` BLOCK, AND THE SCREEN SAID
 * OTHERWISE.
 *
 * The agency's finding of 2026-08-28: the drafting screen showed in RED "ces
 * valeurs n'ont pas de case dans le mandat - Autres propriétaires du bien,
 * co-mandants : retenue, mais elle ne partira pas à MyNotary" and the same for
 * the spouse.
 *
 * It was true when that message was written. It no longer is since 08-27:
 * each co-owner gets his LANDLORD record at MyNotary, and the spouse has hers,
 * with the principal's marital status and regime.
 *
 * They simply go through neither `extraction` nor `decisions`: the screen
 * attaches them in a THIRD block, `gp1`, which the assembly did not know.
 * Lacking a declared destination, they fell into `nonPlacees` - and a false
 * admission is worse than silence: it makes people re-enter by hand what has
 * already left.
 */
const CARRIED_BY_GP1_BLOCK: Record<string, string> = {
  coMandants: "gp1.coBailleurs",
  conjointMandant: "gp1.nomConjoint",
  /**
   * ⚠⚠ THE SAME FALSE ADMISSION, A THIRD TIME. The agency, 2026-09-01, in front of
   * "Situation et régime matrimonial du mandant - retenue, mais elle ne
   * partira pas à MyNotary": "why do you put that??".
   *
   * Because it was false. The regime IS SENT, and already was: the spouse's
   * record at MyNotary carries `situation_maritale`, `regime_matrimonial` and
   * `nom_conjoint` (see `mynotary-mandate-records.ts`). The note above even
   * said so in full since 08-28 - "the spouse has hers, with the principal's
   * marital status and regime" - but the key had not been added to this
   * table.
   *
   * ⚠ A FALSE ADMISSION COSTS MORE THAN SILENCE: it makes people re-enter by
   * hand, in MyNotary, a value already sent there. And it wears down trust in
   * every other warning on the screen.
   */
  regimeMatrimonial: "gp1.regimeMatrimonial",
};

/**
 * WHERE EACH ITEM OF A COMPOSITE ANSWER IS WRITTEN.
 *
 * ⚠⚠ WITHOUT THIS TABLE, THE WHOLE ANSWER WENT INTO THE FIRST PATH. The
 * multi-item requirements (principal's identity, principal company) store
 * their five or six items in ONE string, and `setArbitration` would have
 * written it as is into `cni.nom`: the mandate would have carried "HADDOUCHE |
 * Samira Karima | 1980-01-15 | Angers | française" as the landlord's NAME.
 *
 * The paths below are those the send really READS (see
 * `mynotary-mandate-records.ts`, which takes `cni.nom`, `cni.prenoms`,
 * `cni.dateNaissance`, `cni.lieuNaissance`, `cni.nationalite`), and those the
 * requirement paths declare for the company.
 */
const PATH_BY_SUBFIELD: Record<string, Record<string, string>> = {
  identiteMandant: {
    nom: "cni.nom",
    prenoms: "cni.prenoms",
    dateNaissance: "cni.dateNaissance",
    lieuNaissance: "cni.lieuNaissance",
    nationalite: "cni.nationalite",
    nomNaissance: "cni.nomNaissance",
  },
  societeMandante: {
    denomination: "kbis.raisonSociale",
    formeJuridique: "kbis.formeJuridique",
    siren: "kbis.siren",
    capital: "kbis.capital",
    siege: "kbis.siege",
    representant: "kbis.representants",
  },
};

/**
 * Writes each item into its slot. Returns `null` if the requirement has none.
 *
 * ⚠ AN EMPTY ITEM IS NOT WRITTEN: it would erase what a document had read,
 * while the manager merely did not retype it.
 */
function setSubfields(extraction: Record<string, unknown>, requirementKey: string, value: unknown) {
  const pathBySubfield = PATH_BY_SUBFIELD[requirementKey];
  const subfields = ANSWER_SUBFIELDS_BY_REQUIREMENT[requirementKey];
  if (!pathBySubfield || !subfields) return null;

  const rawAnswer: unknown = value ?? "";
  const values = splitSubfieldAnswer(subfields, String(rawAnswer));
  let set = false;
  for (const subfield of subfields) {
    const subfieldValue = values[subfield.cle];
    if (!subfieldValue) continue;
    const path = pathBySubfield[subfield.cle];
    if (!path) continue;
    if (replaceEverywhere(extraction, path, subfieldValue) > 0 || createAndSet(extraction, path, subfieldValue)) {
      set = true;
    }
  }
  return set;
}

/**
 * Writes the arbitrated value where it must go, and says whether it got there.
 *
 * First everywhere the field already exists (the read value is what gets
 * replaced), otherwise into the first passable path.
 */
function setArbitration(extraction: Record<string, unknown>, requirementKey: string, readPaths: string[], value: unknown) {
  const paths = ARBITRATION_DESTINATIONS[requirementKey] ?? readPaths;
  if (ARBITRATION_DESTINATIONS[requirementKey]) {
    // A declared destination is written ENTIRELY: two slots for the same
    // notion diverging in the sent body would be worse than a single one.
    let set = false;
    for (const path of paths) {
      if (replaceEverywhere(extraction, path, value) > 0 || createAndSet(extraction, path, value)) {
        set = true;
      }
    }
    return set;
  }
  // ⚠⚠ WE ONLY WRITE INTO THE FIRST PATH THAT ALREADY CARRIES THE VALUE, NOT
  // INTO ALL OF THEM. Writing everywhere spread the chosen address over
  // `acte.adresse`, `acte.cp` AND `acte.ville`: the mandate's postcode became
  // the whole address. The other paths are places where the same information
  // can be READ, not slots to fill.
  for (const path of paths) {
    if (replaceEverywhere(extraction, path, value) > 0) return true;
  }
  for (const path of paths) if (createAndSet(extraction, path, value)) return true;
  return false;
}

/**
 * Merges the fields of two documents WITHOUT overwriting what is already
 * filled.
 *
 * ⚠ THE FIRST READING WINS, AND IT IS NOT ARBITRARY: documents arrive in
 * reading order, which puts the deed first. Where two documents TRULY
 * contradict each other, it is not settled here - the divergence goes up to
 * the manager and his choice is applied on top.
 */
/**
 * Deep copy. NOTHING that leaves here is shared with the registry.
 *
 * ⚠⚠ THE MOST SERIOUS DEFECT OF THE MODULE, FOUND ON 2026-08-16. Without this
 * copy, `extraction.acte` WAS the `champs.acte` object of the read document.
 * The manager's arbitration, written into the extraction, therefore rewrote
 * the DOCUMENT itself. Three symptoms, a single cause, all seen by the agency on
 * screen:
 *
 *   - the agency ticked an area, and the areas block VANISHED: all the documents had
 *     just received the same value, nothing diverged any more;
 *   - same for the matrimonial regime;
 *   - the address was shown FOUR TIMES in a row: an earlier choice had copied
 *     it into `acte.adresse`, `acte.complement`, `acte.cp` AND `acte.ville`,
 *     which the composition then joins end to end.
 *
 * A paid reading must NEVER be altered by a click. The registry is a record
 * of facts; the assembly is a working copy of it.
 */
function deepCopy<T>(value: T) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    const elements: unknown[] = value;
    const copyElement: (element: unknown) => unknown = deepCopy;
    return elements.map((element) => copyElement(element)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    out[key] = deepCopy(child);
  }
  return out as T;
}

function mergeWithoutOverwrite(base: Record<string, unknown>, addition: Record<string, unknown>) {
  for (const [key, value] of Object.entries(addition)) {
    if (value === null || value === undefined) continue;
    const existing = base[key];
    if (
      existing !== null &&
      existing !== undefined &&
      typeof existing === "object" &&
      !Array.isArray(existing) &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      mergeWithoutOverwrite(existing as Record<string, unknown>, value as Record<string, unknown>);
      continue;
    }
    // ⚠ `deepCopy(value)` and NOT `value`: see above. Sharing a reference here
    // made the registry editable from the screen.
    if (existing === null || existing === undefined || existing === "") base[key] = deepCopy(value);
  }
}

export function assembleMandate(input: {
  registre: DocumentReadingRegistry;
  /** What GP1 carries, by requirement. */
  valeursGp1: Record<string, string | null>;
  /** What the manager ticked on a divergence, by requirement. */
  choix: Record<string, string>;
  /** What he entered by hand, by requirement. */
  saisies: Record<string, string>;
  /** What the readings saw, by requirement - with the source document. */
  valeursLues: (requirementKey: string) => Array<{
    valeur: string;
    documentId: string;
  }>;
  /** The requirements that concern THIS principal (a person has no Kbis). */
  besoins?: MandateRequirement[];
}) {
  const extraction: Record<string, unknown> = {};

  // ── 1. The base: everything the documents returned ──────────────────────
  for (const document of Object.values(input.registre)) {
    mergeWithoutOverwrite(extraction, document.champs);
  }

  // ⚠⚠ TWO IDENTITY DOCUMENTS DO NOT MAKE ONE PERSON.
  //
  // The agency's finding of 2026-08-28: the co-owner's record on 6836 had no birth
  // city or nationality - "you have this information in the passport". His
  // passport IS read and kept (birth city, nationality, number), his wife's too.
  //
  // But `mergeWithoutOverwrite` squashes one into the other, field by field:
  // the first one in wins, and only ONE `cni` record remains in the sent body.
  // ⚠ The danger goes beyond the missing field: when one passport has a gap
  // the other fills, the identity sent is a MIX of the two people.
  //
  // So each identity document keeps its whole entry in `cnis`, in registry
  // order. The send then pairs them by NAME - which it already does with the
  // single `cni` it received.
  const identityRecords = Object.values(input.registre)
    .map((document) => (document.champs as { cni?: unknown } | undefined)?.cni)
    .filter((record) => !!record && typeof record === "object");
  if (identityRecords.length > 1) extraction.cnis = identityRecords.map((record) => deepCopy(record));

  // ── 2. On top, what was arbitrated or entered ───────────────────────────
  const retained: RetainedMandateValue[] = [];
  const withoutValue: MandateRequirement[] = [];
  const unplaced: RetainedMandateValue[] = [];

  for (const requirement of input.besoins ?? MANDATE_REQUIREMENTS) {
    const paths = mandateRequirementPaths(requirement.cle);
    const viaDecisions = DECISION_FIELD_BY_REQUIREMENT[requirement.cle] !== undefined;
    const viaGp1 = CARRIED_BY_GP1_BLOCK[requirement.cle];
    const path = viaGp1 ? viaGp1 : viaDecisions ? `decisions.${DECISION_FIELD_BY_REQUIREMENT[requirement.cle]}` : paths[0];
    const channel: RetainedMandateValue["canal"] = viaGp1 ? "gp1" : viaDecisions ? "decisions" : "extraction";
    // ⚠ A REQUIREMENT WITHOUT ANY DESTINATION IS NO LONGER SILENTLY SKIPPED.
    // Before the 08-16 audit, a silent `continue` made even the manager's
    // inputs vanish. If it carries a value, it falls into nonPlacees (the
    // screen shows it in red); otherwise it counts among the gaps.
    const place = (value: unknown) => {
      // The send's `gp1` block already carries these values: see
      // CARRIED_BY_GP1_BLOCK. Declaring them "unplaced" would make people
      // re-enter by hand what has already left.
      if (viaGp1) return true;
      if (viaDecisions) return true; // the decisions channel will carry it on send
      // Multi-item requirements are spread slot by slot, otherwise the whole
      // string would land in the first path (the landlord's NAME).
      const viaSubfields = setSubfields(extraction, requirement.cle, value);
      if (viaSubfields !== null) return viaSubfields;
      if (!paths.length && !ARBITRATION_DESTINATIONS[requirement.cle]) return false;
      return setArbitration(extraction, requirement.cle, paths, value);
    };

    const chosen = input.choix[requirement.cle];
    if (chosen !== undefined && chosen.trim()) {
      const readValues = input.valeursLues(requirement.cle);
      const line: RetainedMandateValue = {
        cle: requirement.cle,
        libelle: requirement.libelle,
        valeur: chosen,
        chemin: path ?? "(aucune case connue)",
        canal: channel,
        origine: { quoi: "choix", parmi: readValues.length + 1 },
      };
      retained.push(line);
      if (!place(chosen)) unplaced.push(line);
      continue;
    }

    const entered = input.saisies[requirement.cle];
    if (entered !== undefined && entered.trim()) {
      const line: RetainedMandateValue = {
        cle: requirement.cle,
        libelle: requirement.libelle,
        valeur: entered,
        chemin: path ?? "(aucune case connue)",
        canal: channel,
        origine: { quoi: "saisie" },
      };
      retained.push(line);
      if (!place(entered)) unplaced.push(line);
      continue;
    }

    const readValues = input.valeursLues(requirement.cle);

    // ── Closed questions are answered with yes or no ──────────────────────
    const yesNo = YES_NO_ANSWER[requirement.cle];
    if (yesNo) {
      const firstRead = readValues[0];
      const line: RetainedMandateValue = {
        cle: requirement.cle,
        libelle: requirement.libelle,
        valeur: firstRead ? yesNo.oui : yesNo.non,
        chemin: path ?? "(aucune case connue)",
        canal: channel,
        origine: firstRead
          ? {
              quoi: "piece",
              documentId: firstRead.documentId,
              libelleGed: input.registre[firstRead.documentId]?.libelleGed ?? "",
              nomFichier: input.registre[firstRead.documentId]?.nomFichier ?? "",
            }
          : { quoi: "saisie" },
      };
      retained.push(line);
      continue;
    }

    const first = readValues[0];
    if (first) {
      // The value is ALREADY in the extraction (it comes from there): it is not
      // rewritten, it is named so that the window can show it.
      const document = input.registre[first.documentId];
      retained.push({
        cle: requirement.cle,
        libelle: requirement.libelle,
        valeur: first.valeur,
        chemin: path ?? "(aucune case connue)",
        canal: channel,
        origine: {
          quoi: "piece",
          documentId: first.documentId,
          libelleGed: document?.libelleGed ?? "",
          nomFichier: document?.nomFichier ?? "",
        },
      });
      continue;
    }

    const fromGp1 = input.valeursGp1[requirement.cle];
    if (fromGp1 !== null && fromGp1 !== undefined && String(fromGp1).trim()) {
      const line: RetainedMandateValue = {
        cle: requirement.cle,
        libelle: requirement.libelle,
        valeur: String(fromGp1),
        chemin: path ?? "(aucune case connue)",
        canal: channel,
        origine: { quoi: "gp1", colonnes: requirement.gp1?.colonnes?.length ? requirement.gp1.colonnes : undefined },
      };
      retained.push(line);
      if (!place(fromGp1)) unplaced.push(line);
      continue;
    }

    withoutValue.push(requirement);
  }

  const assembly: MandateAssembly = { extraction, retenues: retained, sansValeur: withoutValue, nonPlacees: unplaced };
  return assembly;
}

/**
 * Carries the manager's arbitrations over to the file's decisions.
 *
 * ⚠ GP1'S TYPED VALUES STAY AS THEY ARE: only a HUMAN arbitration (ticked
 * choice, input) replaces, after being parsed here. The screen's texts become
 * types again: "Oui" a boolean, "45 € (provision)" an amount and a mode. An
 * unreadable text replaces NOTHING: the original GP1 value is better than a
 * risky conversion.
 */
export function applyManagerArbitrationsToDecisions(base: Record<string, unknown>, retained: RetainedMandateValue[]) {
  const decisions: Record<string, unknown> = { ...base };
  const amountOf = (text: string) => {
    const match = text
      .replace(/\s/g, "")
      .replace(",", ".")
      .match(/\d+(?:\.\d+)?/);
    if (!match) return null;
    const amount = Number(match[0]);
    return Number.isFinite(amount) ? amount : null;
  };

  for (const line of retained) {
    if (line.canal !== "decisions") continue;
    if (line.origine.quoi !== "choix" && line.origine.quoi !== "saisie") continue;
    const field = DECISION_FIELD_BY_REQUIREMENT[line.cle];
    if (!field) continue;
    const value = line.valeur.trim();

    if (
      field === "bienActuellementLoue" ||
      field === "permisLouerDeclare" ||
      field === "encadrementLoyerDeclare" ||
      field === "dispositifFiscal"
    ) {
      const answer = parseYesNoAnswer(value);
      if (answer !== null) decisions[field] = answer;
      continue;
    }
    if (field === "typeBail") {
      const leaseType = parseLeaseTypeAnswer(value);
      if (leaseType !== null) decisions[field] = leaseType;
      continue;
    }
    if (field === "loyerMensuel" || field === "depotGarantieMandat") {
      const amount = amountOf(value);
      if (amount !== null) decisions[field] = String(amount);
      continue;
    }
    if (field === "chargesMensuelles") {
      const amount = amountOf(value);
      if (amount !== null) decisions[field] = String(amount);
      const mode = parseServiceChargeModeAnswer(value);
      if (mode !== null) decisions["typeCharges"] = mode;
      continue;
    }
    decisions[field] = value;
  }
  return decisions;
}

/**
 * HOW THE SUMMARY READS: by topic, not in table order.
 *
 * ⚠ THE AGENCY'S REQUEST, 2026-08-16: "take the standalone version's screen as a
 * base, it is well made: it separates civil status, property, taxes, etc., and
 * it is complete." A flat list of twenty-four lines reads badly - you search
 * for information instead of seeing it. Grouped by topic, the same lines are
 * checked at a glance: everything about the principal together, everything
 * about the property together.
 *
 * ⚠ NO REQUIREMENT MAY FALL OUTSIDE THE BLOCKS, and a test guarantees it: a
 * forgotten field would be shown nowhere, and nobody would see it is missing.
 */
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ "DU MANDANT" AGREES IN NUMBER WHEN THERE ARE TWO OF THEM.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's request of 2026-09-06, on 6312: "here it is THE principals; can
 * you tell whether there is 1 or several? If so, adjust the spelling."
 *
 * ⚠ AN EXPLICIT TABLE, NOT A BLIND REPLACEMENT. Turning every "du mandant"
 * into "des mandants" would give "Nom du conjoint DES MANDANTS", which makes no
 * sense: the spouse belongs to one person, not to a couple. Only the labels
 * describing a property OF EACH principal agree, and they are named here one
 * by one.
 */
const PLURAL_LABEL: Record<string, string> = {
  identiteMandant: "Identité des mandants : nom, prénoms, naissance, nationalité",
  professionMandant: "Profession des mandants",
  regimeMatrimonial: "Situation et régime matrimonial des mandants",
  domicileMandant: "Adresse du DOMICILE des mandants",
};

/**
 * The label of a requirement, agreed with the number of principals.
 *
 * ⚠ Returns the original label as soon as there is a single principal, or the
 * requirement is not about them: only what has a written plural form agrees.
 */
export function pluralizedRequirementLabel(requirementKey: string, label: string, principalCount: number) {
  if (principalCount < 2) return label;
  return PLURAL_LABEL[requirementKey] ?? label;
}

export const MANDATE_SUMMARY_BLOCKS: Array<{
  num: string;
  titre: string;
  sous: string;
  cles: string[];
}> = [
  {
    num: "01",
    titre: "Le mandant",
    sous: "État civil, situation et coordonnées",
    cles: [
      "identiteMandant",
      "domicileMandant",
      "professionMandant",
      "regimeMatrimonial",
      // Under the matrimonial regime: it is the same topic, and screen 2 must
      // show the spouse before it goes into the mandate.
      // The other owners first: they are PRINCIPALS, they come before the
      // spouse's mention, who does not sign.
      "coMandants",
      "conjointMandant",
      "societeMandante",
      "coordonneesBancaires",
    ],
  },
  {
    num: "02",
    titre: "Le bien",
    sous: "Adresse, surfaces, désignation",
    cles: [
      "adresseBien",
      "surfaceHabitable",
      "designationLots",
      "anneeConstruction",
      "equipementsLogement",
      "referencesCadastrales",
    ],
  },
  {
    num: "03",
    titre: "La copropriété",
    // ⚠ The shared equipment joined this block on 2026-09-09: it belongs to
    // the building, not to the dwelling (the agency's request).
    sous: "Syndic, tantièmes, charges récupérables et équipements collectifs",
    cles: ["copropriete", "syndic", "tantiemes", "chargesRecuperables", "equipementsCollectifs"],
  },
  /**
   * ⚠⚠ TAXATION ONLY, WITHOUT THE DIAGNOSTICS. The agency's order of 2026-09-02:
   * "your block 4 must be taxation, no need to put diagnostics, they are
   * handled elsewhere, and you only put the tax number and the property tax,
   * and whether there was a tax-exempt purchase".
   *
   * ⚠ So the DPE leaves this block: it has its own screen, which says much
   * more (classes, consumption, validity, Climate law alerts). Repeating it
   * here in one line could only contradict it, and that is what happened on
   * 09-02: the diagnostics screen said one class, this block another.
   *
   * ⚠ The tax scheme joins the block: a tax-exempt purchase commits the
   * landlord on the letting period and the rent cap.
   */
  {
    num: "04",
    titre: "Fiscalité",
    sous: "Numéro fiscal du logement et taxe foncière",
    cles: ["numeroFiscal", "teom"],
  },
  {
    num: "05",
    titre: "Origine de propriété",
    sous: "Acquisition, notaire, servitudes",
    cles: ["acquisitionEtNotaire", "servitudes"],
  },
  {
    num: "06",
    titre: "La location",
    sous: "Bail en cours, type de location, loyer et charges",
    cles: [
      "bienActuellementLoue",
      "meubleEtTypeBail",
      "loyerMensuel",
      "chargesMensuelles",
      // Right after the rent and charges: the place the agency asked for
      // (2026-08-25) for the security deposit slot.
      "depotGarantie",
      "pno",
    ],
  },
  /**
   * ⚠ THE DPE CLASS IS A REGULATORY CONSTRAINT, and this is where it is read
   * now: class G forbidden to let, F frozen. It left the "Fiscalité" block on
   * 2026-09-02 with the other diagnostics.
   *
   * ⚠⚠ IT DOES NOT DISAPPEAR FOR ALL THAT: a value no block holds does not go
   * to the mandate. The "every requirement in a block" check exists exactly
   * for that, and it caught the omission.
   */
  {
    num: "07",
    titre: "Contraintes réglementaires",
    sous: "Permis de louer, encadrement des loyers, dispositif fiscal, classe énergie",
    cles: ["permisLouer", "encadrementLoyer", "dispositifFiscal", "proceduresEnCours", "dpe"],
  },
];

/**
 * What PREVENTS sending, in full.
 *
 * ⚠ A BLOCKING REQUIREMENT WITHOUT VALUE BLOCKS, EVEN IF EVERYTHING ELSE IS
 * READY. Letting a mandate leave without a required statement would have an
 * irregular deed drafted, which nobody would reread before signing.
 */
export function canSendAssembledMandate(assembly: MandateAssembly) {
  const blocking = assembly.sansValeur.filter((requirement) => requirement.bloquant);
  return {
    possible: blocking.length === 0,
    raisons: blocking.map((requirement) => `${requirement.libelle} - ${requirement.siIntrouvable}`),
  };
}
