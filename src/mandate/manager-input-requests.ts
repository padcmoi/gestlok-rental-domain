/**
 * WHAT THE MANAGER IS ASKED FOR, AND WHY.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THE INSTRUCTION (the agency, 2026-08-14)
 *
 * "This deed is hard to read. But you must still extract as much as you can;
 * what you cannot extract reliably, you will create a screen where you ask the
 * manager to give you the values."
 *
 * ⚠⚠ ASKING IS NOT FAILING. File 6381 gave three proofs in the same day: the
 * "Titre propriete" slot holds page 1 twice, so the lot description is not
 * there; the DPE is a skewed photo whose engine invents the ADEME number; and
 * other files carry fees written in a sentence nobody can convert
 * without knowing what was negotiated. In all three cases, a module that
 * "manages on its own" produces a wrong mandate. A module that asks produces a
 * right mandate, one minute later.
 *
 * ⚠ EVERY REQUEST SAYS WHAT HAS ALREADY BEEN SEEN. A bare question forces the
 * manager to reopen the document himself. So we show what the reading
 * returned, where it comes from, and why we dare not settle for it.
 */

import type { MandateRequirement } from "./mandate-requirements";

/** Why the value is requested rather than taken over. */
export type InputRequestReason =
  /** No document of the file carries it. */
  | "absente"
  /** A document carries it, but the engine could extract nothing. */
  | "illisible"
  /** The engine returned something, but it does not hold up. */
  | "douteuse"
  /** Two documents answer differently: it is a choice, not a reading. */
  | "contradictoire"
  /** Nothing can produce this field, even reading the document perfectly. */
  | "horsPortee";

/** What was seen, and where it comes from. Gives the question its context. */
export type InputRequestHint = {
  valeur: string;
  /** The document it comes from, as the manager will recognise it. */
  provenance: string;
  /** Document identifier, to open it next to the question. */
  documentId?: string;
};

/**
 * HOW THE QUESTION IS ASKED ON SCREEN.
 *
 * ⚠⚠ PARITY INVENTORY OF 2026-08-17: everything was asked as FREE TEXT, with
 * the same "Votre réponse" placeholder for all thirty requirements. Two kinds
 * of damage, found file by file:
 *
 *  - the principal's identity was answered with "LECLERC", and the blocking
 *    requirement turned green: the mandate left without birth date, birth city
 *    or nationality, which MyNotary's identity checks expect;
 *  - "étudiant" and "mobilité" simply COULD NOT be expressed, although the
 *    rest of the domain handles them.
 *
 * So the shape travels with the request: the screen does not guess which
 * control to show, and the domain alone decides what an answer must contain.
 */
export type ManagerAnswerShape =
  /** A free field: the general case. */
  | "texte"
  /** A closed question, with two answers. */
  | "ouiNon"
  /** A closed list of typed values (see `options`). */
  | "liste"
  /** Several named items that make ONE answer (see `sousChamps`). */
  | "sousChamps";

/** One possible answer of a closed question or a list. */
export type ManagerAnswerOption = {
  /** What is STORED. For a list, the typed domain value. */
  valeur: string;
  /** What is DISPLAYED. */
  libelle: string;
};

/**
 * An item expected inside an answer.
 *
 * ⚠ `obligatoire` MIRRORS THE REQUIRED-FIELD COUNT OF mandate-requirements.ts:
 * five items for the identity, three for the company. That count only applied
 * to READ documents; it now applies to manual input too.
 */
export type ManagerAnswerSubfield = {
  cle: string;
  libelle: string;
  obligatoire: boolean;
  /** A format example, to avoid unusable input. */
  exemple?: string;
};

export type ManagerInputRequest = {
  cle: string;
  /** The question, asked plainly. */
  question: string;
  motif: InputRequestReason;
  /** What makes it necessary, said plainly. */
  explication: string;
  /** True when the mandate cannot leave without it. */
  bloquant: boolean;
  /** How the screen must ask the question. */
  forme?: ManagerAnswerShape;
  /** The possible answers, for 'liste' and 'ouiNon'. */
  options?: ManagerAnswerOption[];
  /** The expected items, for 'sousChamps'. */
  sousChamps?: ManagerAnswerSubfield[];
  /**
   * What the reading returned, when it returned something.
   * ⚠ SEVERAL WHEN THE DOCUMENTS CONTRADICT EACH OTHER: everything is shown,
   * nothing is chosen. The agency's instruction on the landlord's address.
   */
  indices: InputRequestHint[];
  /** A prefilled value, when a single reading is plausible. */
  proposition?: string;
  /** Expected unit or format, to avoid unusable input. */
  attendu?: string;
};

/* ═══════════════ The expected shape, requirement by requirement ═════════ */

/**
 * The two answers of a closed question.
 *
 * ⚠ "Oui" AND "Non" ARE STORED IN FULL, not as a boolean: the input is a
 * string everywhere else (screen memory, reread arbitrations), and
 * `parseYesNoAnswer` recognises them unambiguously.
 */
export const MANAGER_YES_NO_OPTIONS: ManagerAnswerOption[] = [
  { valeur: "Oui", libelle: "Oui" },
  { valeur: "Non", libelle: "Non" },
];

/**
 * The four lease types, as the domain names them.
 *
 * ⚠ THE STORED VALUE IS THE TYPED KEY (`nu`, `meuble`, `etudiant`,
 * `mobilite`), that of `LeaseType`: it survives rereading without loss,
 * whereas a sentence to re-guess let mandates leave without
 * `meublee_statut`. The same four values as the standalone flow.
 */
export const MANAGER_LEASE_TYPE_OPTIONS: ManagerAnswerOption[] = [
  { valeur: "nu", libelle: "Nu" },
  { valeur: "meuble", libelle: "Meublé" },
  { valeur: "etudiant", libelle: "Étudiant" },
  { valeur: "mobilite", libelle: "Mobilité" },
];

/**
 * The requirements answered with YES or NO.
 *
 * ⚠ THIS LIST IS CLOSED ON PURPOSE. "Assurance propriétaire non occupant en
 * cours" is NOT in it: MyNotary does not ask whether a policy exists, but
 * whether a PNO was OFFERED and whether the landlord joined it (see its
 * `siIntrouvable`). Two Yes/No buttons would miss the point.
 */
const YES_NO_REQUIREMENTS = new Set([
  "bienActuellementLoue",
  "permisLouer",
  "encadrementLoyer",
  "dispositifFiscal",
  "proceduresEnCours",
]);

/**
 * THE EXPECTED ITEMS, ONE PER SUBFIELD.
 *
 * ⚠⚠ THE ORDER MAKES THE STORED ANSWER: it is composed and split position by
 * position. Inserting an item in the middle would make the answers already
 * entered unreadable: a new item goes AT THE END.
 *
 * The required items are exactly those the required-field count of
 * mandate-requirements.ts expects (5 for the
 * identity, 3 for the company). The others complete the mandate without
 * stopping it from leaving.
 */
export const ANSWER_SUBFIELDS_BY_REQUIREMENT: Record<string, ManagerAnswerSubfield[]> = {
  identiteMandant: [
    { cle: "nom", libelle: "Nom de famille", obligatoire: true, exemple: "HADDOUCHE" },
    { cle: "prenoms", libelle: "Prénoms", obligatoire: true, exemple: "Samira Karima" },
    {
      cle: "dateNaissance",
      libelle: "Date de naissance",
      obligatoire: true,
      exemple: "1980-01-15",
    },
    {
      cle: "lieuNaissance",
      libelle: "Ville de naissance",
      obligatoire: true,
      exemple: "Angers",
    },
    {
      cle: "nationalite",
      libelle: "Nationalité",
      obligatoire: true,
      // ⚠ MyNotary accepts ONLY the two-letter code on this field and silently
      // ignores "France". The example shows both spellings, the conversion
      // happens on send.
      exemple: "française (code FR)",
    },
    {
      cle: "nomNaissance",
      libelle: "Nom de naissance, s’il diffère",
      obligatoire: false,
      exemple: "LECLERC",
    },
  ],
  societeMandante: [
    { cle: "denomination", libelle: "Raison sociale", obligatoire: true, exemple: "MIRABEL" },
    { cle: "formeJuridique", libelle: "Forme juridique", obligatoire: true, exemple: "SCI" },
    { cle: "siren", libelle: "SIREN", obligatoire: true, exemple: "876 543 216" },
    { cle: "capital", libelle: "Capital social", obligatoire: false, exemple: "2 000 €" },
    {
      cle: "siege",
      libelle: "Siège social",
      obligatoire: false,
      exemple: "12 rue de l'Exemple, 21000 Dijon",
    },
    {
      cle: "representant",
      libelle: "Représentant légal et sa qualité",
      obligatoire: false,
      exemple: "Monsieur MOKRANI Yann, Gérant",
    },
  ],
};

/** The shape of a request, and what it offers. */
export function answerShapeForRequirement(requirementKey: string) {
  const subfields = ANSWER_SUBFIELDS_BY_REQUIREMENT[requirementKey];
  const shape: {
    forme: ManagerAnswerShape;
    options?: ManagerAnswerOption[];
    sousChamps?: ManagerAnswerSubfield[];
  } = subfields
    ? { forme: "sousChamps", sousChamps: subfields }
    : requirementKey === "meubleEtTypeBail"
      ? { forme: "liste", options: MANAGER_LEASE_TYPE_OPTIONS }
      : YES_NO_REQUIREMENTS.has(requirementKey)
        ? { forme: "ouiNon", options: MANAGER_YES_NO_OPTIONS }
        : { forme: "texte" };
  return shape;
}

/* ─────────── A multi-item answer fits in one string ─────────────────────── */

/**
 * What separates two items in the stored answer.
 *
 * ⚠ ONE STRING, AND A READABLE ONE. The input travels everywhere as text
 * (screen memory, arbitration log, report): slipping an object in would have
 * forced each of these paths to know how to read it back. "HADDOUCHE | Samira
 * Karima | 1980-01-15 | Angers | française" reads without a tool.
 */
export const ANSWER_SUBFIELD_SEPARATOR = " | ";

/**
 * The entered items, joined in the declared order.
 *
 * ⚠ POSITIONS ARE KEPT, including for an item left empty in the middle:
 * otherwise splitting would shift everything after it, and the birth city
 * would become the nationality. Only TRAILING empty items are removed, because
 * they shift nothing.
 */
export function composeSubfieldAnswer(subfields: ManagerAnswerSubfield[], values: Record<string, string | null | undefined>) {
  const parts = subfields.map((subfield) =>
    // ⚠ The vertical bar separates: letting it into a value would break the
    // rereading. It becomes a slash, which separates nothing.
    String(values[subfield.cle] ?? "")
      .replace(/\|/g, "/")
      .replace(/\s+/g, " ")
      .trim()
  );
  while (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  return parts.join(ANSWER_SUBFIELD_SEPARATOR);
}

/** The items read back from the stored answer, by their key. */
export function splitSubfieldAnswer(subfields: ManagerAnswerSubfield[], answer: string | null | undefined) {
  const parts = String(answer ?? "")
    .split("|")
    .map((part) => part.trim());
  const out: Record<string, string> = {};
  subfields.forEach((subfield, i) => {
    out[subfield.cle] = parts[i] ?? "";
  });
  return out;
}

/**
 * The required items still empty.
 *
 * ⚠⚠ THIS IS THE HEART OF THE FIXED DEFECT: the required-field count counted five items
 * for the identity, but that count only applied to READ documents. A one-word
 * input turned the blocking requirement green, and the mandate left without a
 * birth date.
 */
export function missingRequiredSubfields(subfields: ManagerAnswerSubfield[], answer: string | null | undefined) {
  const values = splitSubfieldAnswer(subfields, answer);
  return subfields.filter((subfield) => subfield.obligatoire && (values[subfield.cle] ?? "") === "");
}

/**
 * The requests raised by the state of a file.
 *
 * ⚠ THE ORDER IS THAT OF URGENCY, not that of the table: blocking ones first.
 * A manager who gives up halfway through the list must have answered what
 * prevents sending.
 */
export function managerInputRequests(inputs: {
  /** The uncovered requirements, with what is known of each. */
  besoins: Array<{
    besoin: MandateRequirement;
    indices: InputRequestHint[];
    /** True when a document was read without giving anything for this requirement. */
    pieceLueSansResultat: boolean;
  }>;
}) {
  const requests = inputs.besoins.map(({ besoin: requirement, indices: hints, pieceLueSansResultat: readWithoutResult }) => {
    const reason: InputRequestReason = !requirement.moteurSaitLire
      ? "horsPortee"
      : hints.length > 1
        ? "contradictoire"
        : hints.length === 1
          ? "douteuse"
          : readWithoutResult
            ? "illisible"
            : "absente";

    return {
      cle: requirement.cle,
      question: requirement.libelle,
      motif: reason,
      explication: explanationFor(reason, requirement),
      bloquant: requirement.bloquant,
      ...answerShapeForRequirement(requirement.cle),
      indices: hints,
      // ⚠ PREFILL ONLY ON A SINGLE READING. Offering one of two contradicting
      // values would amount to deciding on the sly, while giving the manager
      // the impression of having confirmed.
      proposition: hints.length === 1 ? hints[0]?.valeur : undefined,
    } satisfies ManagerInputRequest;
  });

  const sorted: ManagerInputRequest[] = [...requests].sort((a, b) => Number(b.bloquant) - Number(a.bloquant));
  return sorted;
}

function explanationFor(reason: InputRequestReason, requirement: MandateRequirement) {
  if (reason === "horsPortee") {
    return (
      "La pièce est bien là, mais rien ne sait en tirer cette donnée : elle se " +
      "relève à la main. " +
      (requirement.gp1?.reserve ?? "")
    ).trim();
  }
  if (reason === "contradictoire") {
    return (
      "Deux pièces répondent différemment. Ce n’est pas une lecture à refaire, " + "c’est un choix : indiquez laquelle fait foi."
    );
  }
  if (reason === "douteuse") {
    return "Une seule pièce le porte, et rien ne vient la recouper. Confirmez ou corrigez.";
  }
  if (reason === "illisible") {
    return "La pièce a été ouverte, la donnée n’en est pas ressortie. " + requirement.siIntrouvable;
  }
  return requirement.siIntrouvable;
}

/** Displayable label of a reason. */
export const INPUT_REQUEST_REASON_LABELS: Record<InputRequestReason, string> = {
  absente: "aucune pièce ne le porte",
  illisible: "lu sans résultat",
  douteuse: "une seule source, non recoupée",
  contradictoire: "les pièces se contredisent",
  horsPortee: "à relever à la main",
};

/**
 * A manager input, as it is kept.
 *
 * ⚠ IT CARRIES ITS AUTHOR AND ITS TIME. An entered value does not weigh the
 * same as a read value: the report must be able to say "the manager stated"
 * rather than "the file shows".
 */
export type ManagerInput = {
  cle: string;
  valeur: string;
  quand: string;
  /** When the value comes from an offered hint rather than from typing. */
  reprisDe?: string;
};

/**
 * The requests still unanswered. What remains to be done, plainly.
 *
 * ⚠⚠ A MULTI-ITEM ANSWER IS ONLY COMPLETE WHEN ALL ITS REQUIRED ITEMS ARE. A
 * single non-empty character used to be enough: "LECLERC" closed the
 * principal's identity, and the mandate left without birth date, birth city or
 * nationality, which MyNotary expects for its identity checks.
 */
export function unansweredInputRequests(requests: ManagerInputRequest[], inputs: Record<string, ManagerInput>) {
  return requests.filter((request) => {
    const input = inputs[request.cle];
    if (!input || input.valeur.trim() === "") return true;
    if (request.forme === "sousChamps" && request.sousChamps) {
      return missingRequiredSubfields(request.sousChamps, input.valeur).length > 0;
    }
    return false;
  });
}

/** Can the mandate be sent? Not while a blocking request is unanswered. */
export function canSendGivenInputRequests(requests: ManagerInputRequest[], inputs: Record<string, ManagerInput>) {
  const missing = unansweredInputRequests(requests, inputs).filter((request) => request.bloquant);
  return { possible: missing.length === 0, manquants: missing };
}
