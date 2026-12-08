import { DPE_VISIT_TO_ISSUE_TOLERANCE_DAYS, signedDaysBetween, formatFrenchDay } from "./diagnostic-requirements-and-validity";
import { DIAG_META } from "../owner-file/owner-file-metadata";
import type { DiagKey } from "../owner-file/owner-file-types";
import {
  missingZoneLabel,
  type OutOfOrderNumbering,
  type ReportPageNumbering,
  type MissingPageZone,
} from "../documents/printed-page-numbering";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE ONLY JUDGE OF A DIAGNOSTIC REPORT'S COMPLETENESS.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER, 14/09/2026, in front of the DPE card of file 6587 which
 * pointed at the first pages (the summary) of a grouped file whose real DPE sits
 * much further on: « attention, ici le DPE n'est pas complet. Il y a juste la
 * synthèse, mais pas l'analyse. Tu dois absolument vérifier la complétude de
 * tous les diags et créer une alerte en cas de diag incomplet. »
 *
 * ⚠ THE VERDICT IS COMPUTED HERE, AT DISPLAY TIME, NEVER AT SPLIT TIME NOR AT
 * THE PAID READING. The (free) split records FACTS per report and stores them
 * in the segment index: printed numbering and pages certainly missing,
 * regulatory sections seen, field names of an unfilled template, announced
 * pages, truncated file, scan. This module READS them and returns a status; a
 * fix here immediately benefits everything already read (the agency's rule of
 * 31/08/2026: « ce qui se calcule à l'AFFICHAGE profite tout de suite à ce
 * qui est déjà lu »).
 *
 * ⚠⚠ THREE DISTINCT ANGLES BEFORE SAYING « INCOMPLETE » (rule zero):
 *   A  the printed numbering (« Page k/N ») and the physical shortfall;
 *   B  the type's regulatory sections (technical sheet, conclusion...);
 *   C  what the document says about itself (« constitué de N pages »).
 * « Incomplete » requires A and B to agree and C not to contradict. A single
 * failing angle gives « to check », never « incomplete ». No available angle
 * gives « not checked ». A never-filled template (field names read instead of
 * values) is judged apart: « empty » (step 7 of the decision table below).
 *
 * ⚠ OBSERVE, NEVER DECIDE. An « incomplete » report is requested from the
 * owner like a missing one (the agency's rule of 08/09/2026, extended on 14/09),
 * but the manager has the last word: « Le rapport est complet, je l'ai
 * vérifié », document open, and the line goes away.
 *
 * ⚠ TEXTS FOR THE MANAGER AND THE OWNER: in plain French. Never the words
 * « morceau », « segment », « cartographe », « index »; never an em dash.
 * Each text names the file and the pages, so one can open and check. A test
 * bench enforces it.
 */

/* ═══════════════════════════════════════════════════════════════════════════
 * 1. What the judge receives: the split facts, as the document carries them
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * The facts recorded at split time on a report (written by the API into the
 * segment index, read here by the page). Everything is optional: an index from
 * before 14/09/2026 carries none, and the judge then says « not checked yet ».
 */
export type ReportSegmentFacts = {
  /** Angle A: the printed numbering and the physical shortfall; null without a readable series. */
  numerotation?: ReportPageNumbering | null;
  /** True when the only readable numbering is not in page order. */
  ordreCasse?: boolean;
  /** When the order is broken: the total, the form and the numbers read anyway. */
  numerosDansLeDesordre?: OutOfOrderNumbering | null;
  /** Angle B: the type's regulatory sections, seen and missing (labels of `LIBELLES_RUBRIQUES`). */
  rubriques?: { profil?: string; vues?: string[]; absentes?: string[] } | null;
  /** Angle C: the number of pages the report says it has. */
  pagesAnnoncees?: number | null;
  /** The field names read instead of values (unfilled template), or null. */
  gabaritVide?: string[] | null;
  datesImprimees?: { etabliLe: string | null; valableJusquAu: string | null; page?: number } | null;
  identifiant?: string | null;
  pageTitre?: number;
  imbrique?: boolean;
  serieHeritee?: boolean;
  /** The report stops at the reading cap while the file goes on. */
  tronque?: boolean;
  nombrePages?: number;
  /** The number of the report's pages that carry text (120 characters or more). */
  pagesAvecTexte?: number;
  caracteresParPage?: number;
  scanne?: boolean;
  /** DPE: the ADEME number printed on the title page, to recognise the same report as the reading. */
  numeroAdeme?: string | null;
  /** A DPE titled without the word « logement » (building DPE, commercial, short title): the card says so. */
  titreSansLogement?: boolean;
  /** Without a retained series: the isolated number read on the title page (« 1 /N »), so as not to say « does not number its pages ». */
  numeroIsole?: { numero: number; total: number; forme: string } | null;
  /**
   * Without a retained series: the « k/N » candidate with the largest total
   * read on the report's pages (a « k/N » printed on an OCR electrical report
   * reduced to part of its pages). When N exceeds the number of physical pages, the
   * report itself announces more pages than it has: to check, never requested
   * on this angle alone.
   */
  plusGrandTotalLu?: { numero: number; total: number; forme: string; page: number } | null;
};

/** A report split out of the file, as the segment index describes it. */
export type ReportSegmentForCompleteness = {
  type: string;
  /** Pages of the original file, 1-based, inclusive. */
  debut?: number;
  fin?: number;
  nombrePages?: number;
  /** The page carrying the report's title (differs from `debut` when cover pages come first). */
  pageTitre?: number;
  /** The file to open for this report alone. */
  nomFichier: string;
  fichierEntier?: boolean;
  imbrique?: boolean;
  serieHeritee?: boolean;
  faits?: ReportSegmentFacts | null;
};

/** Why the split returned what it returned (see the API's `RaisonDecoupe`). */
export type ReportSplitReason = "decoupe" | "un-seul-diagnostic" | "scanne" | "aucun-marqueur" | "synthese-seule" | "echec";

/**
 * What the split says about the WHOLE document (`champs.decoupe`, stored by the
 * page next to the segments): version, reason, pages, cover pages.
 */
export type DocumentReportSplit = {
  version?: number | null;
  raison?: ReportSplitReason | string | null;
  /** The split message; for a failure, what prevented writing (disk full...). */
  message?: string | null;
  pagesTotal?: number | null;
  pagesLues?: number | null;
  enveloppe?: {
    pages?: Array<{ page: number; nature: string }>;
    typesCites?: string[];
    missionsAnnoncees?: string[];
  } | null;
};

/**
 * ⚠⚠ THE SPLIT VERSION, DEFINED ONCE (rule 13 bis): the API imports it and
 * writes it into the segment index (`VERSION_CARTOGRAPHE`), the judge only
 * reads facts from that version on. An older split is redone for free at the
 * next opening of the file; until then, the judge says « not checked yet »,
 * never « scan » nor « incomplete ».
 *
 * ⚠ 4 since the seventh review round (15/09/2026, decision 20 of the scope):
 * the shape of the facts changed during the six previous rounds (missing zones
 * with their bounds, `dernierePageCreditee`, `numeroAdeme`, `pagesAvecTexte`,
 * `sansCandidat`...) without the version moving, because nothing was deployed.
 * Any version 3 index from an intermediate state of the work is thus
 * outdated and split again without paying anything again.
 */
/**
 * Version 5 (15/09/2026, file 6774 arrived after the corpus): « Ordre de
 * mission », the results cover letter and the personal data consent form are
 * envelope pages; they opened a fake asbestos report and a fake one-page DPE.
 * Version 4 indexes already written on the server are split again at the
 * next opening, without paying again.
 */
export const VERIFIABLE_REPORT_SPLIT_VERSION = 5;

/** « Le rapport est complet, je l'ai vérifié »: the manager said it, document open. */
export type ReportCompletenessValidation = {
  /** The validation timestamp (ISO), for display. */
  quand: string | null;
  /** Where it comes from (« vérifié par la gestionnaire, pièce ouverte »). */
  origine: string | null;
};

/**
 * ⚠ VALIDATION GOES THROUGH THE MANAGER'S INPUTS, like any other answer (the
 * page's `saisir()`; standing order of 14/09/2026: nothing on the server's
 * disk). Key `diagCompletude#<code>#<documentId>`, value `verifie`; any other
 * value (« annule ») or a missing key means « not validated ».
 *
 * ⚠⚠ A VALIDATION HOLDS FOR ONE DOCUMENT, NEVER FOR A TYPE (review of
 * 14/09/2026, second round): « Le rapport est complet, je l'ai vérifié » is
 * said DOCUMENT OPEN. A key by code alone applied to every future document: a
 * new incomplete DPE sent back by the owner after the validation would have
 * passed as « verified by the manager », never requested. The document (its
 * `documentId`) is therefore part of the key, and a document unknown to the
 * validation is judged on its facts.
 */
export const REPORT_COMPLETENESS_VALIDATION_KEY_PREFIX = "diagCompletude#";
export const REPORT_COMPLETENESS_VALIDATION_VALUE = "verifie";
export const REPORT_COMPLETENESS_VALIDATION_ORIGIN = "vérifié par la gestionnaire, pièce ouverte";

export function reportCompletenessValidationKey(code: string, documentId: string) {
  return `${REPORT_COMPLETENESS_VALIDATION_KEY_PREFIX}${code}#${documentId}`;
}

/** What the page holds from its inputs: the key, the value, the time, the provenance. */
export type ReportCompletenessManagerInputs = Readonly<
  Record<string, { cle?: string; valeur?: string | null; quand?: string | null; reprisDe?: string | null } | null | undefined>
>;

/** The validation of this diagnostic FOR THIS DOCUMENT in the inputs, or null when the manager said nothing. */
export function reportCompletenessValidationFromInputs(
  inputs: ReportCompletenessManagerInputs | null | undefined,
  code: string,
  documentId: string
) {
  const s = inputs?.[reportCompletenessValidationKey(code, documentId)];
  if (!s || (s.valeur ?? "").trim() !== REPORT_COMPLETENESS_VALIDATION_VALUE)
    return null satisfies ReportCompletenessValidation | null;
  return {
    quand: s.quand ?? null,
    origine: s.reprisDe ?? REPORT_COMPLETENESS_VALIDATION_ORIGIN,
  } satisfies ReportCompletenessValidation | null;
}

export type ReportCompletenessInput = {
  code: string;
  /** The diagnostic label as the manager reads it (« DPE »). */
  libelle: string;
  /** The name of the submitted document: it is the one opened to check. */
  nomFichier: string;
  /** The report of this type in this document, or null when the split recognised none. */
  morceau: ReportSegmentForCompleteness | null;
  /** What the split says about the whole document; absent = document read before 14/09/2026. */
  decoupe?: DocumentReportSplit | null;
  /**
   * The nature under which the reading filed the document (« diagnostic »,
   * « autre »...). Only a document filed as a diagnostic is split: for another
   * one, « sera examiné à la prochaine ouverture » would be false.
   */
  natureDeLaPiece?: string | null;
  validation?: ReportCompletenessValidation | null;
};

/* ═══════════════════════════════════════════════════════════════════════════
 * 2. What the judge returns
 * ═══════════════════════════════════════════════════════════════════════════ */

export type ReportCompletenessStatus =
  /** A and B agree: nothing to say, no badge. */
  | "complet"
  /** No readable numbering, but all the expected sections are there. */
  | "complet_par_rubriques"
  /** A and B agree that pages are missing, C does not contradict: requested. */
  | "incomplet"
  /** An unfilled template (field names instead of values): requested. */
  | "vide"
  /** The file carries only the file's summary page: requested. */
  | "synthese_seule"
  /** A single failing angle: to open, nothing is requested. */
  | "a_verifier"
  /** No available angle (scan, truncated file, not split yet...). */
  | "non_verifie"
  /** The manager validated, document open. */
  | "verifie_par_la_gestionnaire";

export type ReportCompletenessSeverity = "aucune" | "alerte" | "surveillance";

/** Where the verdict comes from: the file, the pages, the numbering read. */
export type ReportCompletenessOrigin = {
  nomFichier: string;
  pageDebut: number | null;
  pageFin: number | null;
  pageTitre: number | null;
  numerotation: {
    total: number;
    forme: string;
    premier: number;
    dernier: number;
    nbVues: number;
    /** The unread numbers whose page is nevertheless there. */
    illisibles: number[];
  } | null;
  /**
   * The pages line, ready to display: « pages x à y de F (numérotées
   * Page k/N, 1 à N) », « pages x à y de F (...) ; le rapport lui-même
   * occupe les pages z à y ». Null when no report was recognised.
   */
  lignePages: string | null;
};

export type ReportCompleteness = {
  etat: ReportCompletenessStatus;
  gravite: ReportCompletenessSeverity;
  /** The text for the manager (the finding followed by the action); null when the report is complete. */
  texte: string | null;
  /**
   * The FINDING alone, without the action that follows (« Ouvrez ..., puis réclamez ... »):
   * the line copies it when this document is not the retained one, so as not
   * to order requesting a report that another document carries complete.
   */
  constat: string | null;
  /** The action following the finding, when the document is the one retained for the line. */
  geste: string | null;
  /**
   * What goes with the verdict without changing it, as a watch note: a DPE
   * titled without the word « logement », to check document open.
   */
  mentions: string[];
  /** What we write to the owner when the report is requested; null otherwise. */
  texteBailleur: string | null;
  /** The list lines under the owner's text (« Pages reçues : x à y sur N »). */
  lignesBailleur: string[];
  origine: ReportCompletenessOrigin;
  /**
   * A note that is not a problem: the report is complete by its numbering, but
   * an expected section was not recognised.
   */
  note: string | null;
};

/* ═══════════════════════════════════════════════════════════════════════════
 * 3. Labels
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ ANGLE B: THE REGULATORY SECTIONS OF EACH TYPE, ONE SINGLE LIST.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The patterns apply to the NORMALISED text (upper case, no accents, folded
 * apostrophes) of the report's pages, by the split (API); the labels below
 * (`LIBELLES_RUBRIQUES`) are those the manager reads. Both live here, side by
 * side, and a test bench checks that each section has its label (rule 13 bis:
 * one list, never two that diverge; the agency's rule of 05/09/2026: a new field
 * propagates EVERYWHERE by itself).
 *
 * Only the sections every complete report of the type carries, OCR text and
 * the old 6.B DPE template included: a section a complete report may lack
 * would flag it wrongly. What the regulation requires but cannot yet be
 * required without false positives (to add when a real case shows up, never
 * in advance): the two pages of the official risk statement form (DGPR
 * template of April 2023) and sections A to I of the electrical installation
 * report (order of 28 September 2017).
 */
export const REGULATORY_SECTION_PATTERNS: Record<string, Record<string, RegExp>> = {
  dpe: {
    "page de titre (Etabli le, Valable jusqu'au)": /ETABLI LE|VALABLE JUSQU'AU/,
    "schéma des déperditions ou descriptif du logement": /DEPERDITIONS|DESCRIPTIF DU LOGEMENT|CARACTERISTIQUES/,
    "vue d'ensemble des équipements": /VUE D'ENSEMBLE DES EQUIPEMENTS|EQUIPEMENTS/,
    recommandations: /RECOMMANDATIONS/,
    // Required only when the title carries « (LOGEMENT) » (2021 template): the
    // 6.B template from before July 2021 has no technical sheet (the API skips it).
    "fiche technique du logement": /FICHE TECHNIQUE/,
    "références réglementaires ou numéro ADEME": /REFERENCES REGLEMENTAIRES|ADEME/,
  },
  amiante: {
    conclusion: /CONCLUSION/,
    "locaux non visités": /N'ONT PU ETRE VISITE|NON VISITE|N'A PU ETRE VISITE|PAS ETE VISITE/,
    "résultats ou liste des matériaux": /RESULTAT|LISTE DES MATERIAUX|MATERIAUX ET PRODUITS/,
    "signature ou date": /SIGNATURE|FAIT A|CACHET|DATE D'EMISSION|RAPPORT DU/,
  },
  elec: {
    "phrase de conclusion (comporte ou ne comporte aucune anomalie)": /COMPORTE (UNE OU DES|AUCUNE) ANOMALIE/,
    "parties non visitées": /N'AYANT PU ETRE VISITE|NON VISITE|PU ETRE VISITE/,
    "date de visite ou d'établissement": /ETAT REDIGE|VISITE EFFECTUEE|DATE DU RAPPORT|RAPPORT DU|DATE DU REPERAGE/,
  },
  plomb: {
    conclusion: /CONCLUSION/,
    "notice d'information": /NOTICE D'INFORMATION/,
    "unités de diagnostic": /UNITE.? DE DIAGNOSTIC/,
    "classement (classe 0 à 3)": /CLASSE ?[0-3]|CLASSEMENT/,
  },
  gaz: { conclusion: /CONCLUSION/, anomalies: /ANOMALIE/, appareils: /APPAREIL/ },
  erp: {
    "date d'établissement": /ETABLI LE|DATE DE REALISATION|EDITION EN LIGNE DU|DATE DE COMMANDE/,
    "déclaration de sinistres indemnisés": /SINISTRES? INDEMNISE|SINISTRES QUE LE BIEN A SUBIS|CATASTROPHE/,
    "bloc vendeur ou bailleur": /VENDEUR|BAILLEUR/,
  },
  ensa: { "formulaire du plan d'exposition au bruit": /PLAN.? D'EXPOSITION AU BRUIT|\bPEB\b/ },
  surface: {
    "surface en m²": /M²|M2\b/,
    "surface habitable ou superficie": /SURFACE HABITABLE|SUPERFICIE|LOI CARREZ|SURFACE PRIVATIVE/,
    "date, signature ou attestation": /FAIT A|SIGNATURE|ATTESTE|RAPPORT DU|LE \d{2}\/\d{2}\/\d{4}/,
  },
  termites: { conclusion: /CONCLUSION/, termites: /TERMITES/ },
};

/**
 * ⚠⚠ THE REGULATORY SECTIONS, AS THE MANAGER READS THEM.
 *
 * The key is the label the split writes into `faits.rubriques` (the keys of
 * `RUBRIQUES_REGLEMENTAIRES` above); the value is the form with its article,
 * for sentences (« la fiche technique du logement n'y figure pas »). An
 * unknown key breaks nothing: it is rendered « la rubrique « ... » ».
 */
export const REGULATORY_SECTION_LABELS: Record<string, { texte: string; pluriel: boolean }> = {
  // DPE
  "page de titre (Etabli le, Valable jusqu'au)": {
    texte: "la page de titre (Etabli le, Valable jusqu'au)",
    pluriel: false,
  },
  "schéma des déperditions ou descriptif du logement": {
    texte: "le schéma des déperditions ou le descriptif du logement",
    pluriel: false,
  },
  "vue d'ensemble des équipements": { texte: "la vue d'ensemble des équipements", pluriel: false },
  recommandations: { texte: "les recommandations", pluriel: true },
  "fiche technique du logement": { texte: "la fiche technique du logement", pluriel: false },
  "références réglementaires ou numéro ADEME": {
    texte: "les références réglementaires ou le numéro ADEME",
    pluriel: true,
  },
  // Asbestos, lead, gas, termites
  conclusion: { texte: "la conclusion", pluriel: false },
  "locaux non visités": { texte: "la liste des locaux non visités", pluriel: false },
  "résultats ou liste des matériaux": {
    texte: "les résultats ou la liste des matériaux",
    pluriel: true,
  },
  "signature ou date": { texte: "la signature ou la date", pluriel: false },
  "notice d'information": { texte: "la notice d'information", pluriel: false },
  "unités de diagnostic": { texte: "les unités de diagnostic", pluriel: true },
  "classement (classe 0 à 3)": { texte: "le classement (classe 0 à 3)", pluriel: false },
  anomalies: { texte: "la liste des anomalies", pluriel: false },
  appareils: { texte: "la liste des appareils", pluriel: false },
  termites: { texte: "la mention des termites", pluriel: false },
  // Electricity
  "phrase de conclusion (comporte ou ne comporte aucune anomalie)": {
    texte: "la phrase de conclusion (comporte ou ne comporte aucune anomalie)",
    pluriel: false,
  },
  "parties non visitées": { texte: "la liste des parties non visitées", pluriel: false },
  "date de visite ou d'établissement": {
    texte: "la date de visite ou d'établissement",
    pluriel: false,
  },
  // Risk statement
  "date d'établissement": { texte: "la date d'établissement", pluriel: false },
  "déclaration de sinistres indemnisés": {
    texte: "la déclaration de sinistres indemnisés",
    pluriel: false,
  },
  "bloc vendeur ou bailleur": { texte: "le bloc vendeur ou bailleur", pluriel: false },
  // ENSA
  "formulaire du plan d'exposition au bruit": {
    texte: "le formulaire du plan d'exposition au bruit",
    pluriel: false,
  },
  // Surface area
  "surface en m²": { texte: "la surface en m²", pluriel: false },
  "surface habitable ou superficie": {
    texte: "la mention de surface habitable ou de superficie",
    pluriel: false,
  },
  "date, signature ou attestation": {
    texte: "la date, la signature ou l'attestation",
    pluriel: false,
  },
};

/** The label of a diagnostic type, as the manager reads it (the only place that says it: the screen calls it). */
export function diagnosticTypeLabel(type: string) {
  return DIAG_META[type as DiagKey]?.label ?? type;
}

/**
 * The nature under which the reading filed a document, spelled out for the
 * manager (review of 14/09/2026, third round: the internal code « autre » was
 * shown as is). An unknown nature is rendered as is.
 */
const NATURE_LABELS: Record<string, string> = {
  acte: "un acte de propriété",
  cni: "une pièce d'identité",
  rib: "un RIB",
  kbis: "un extrait Kbis",
  statuts: "des statuts de société",
  taxe: "un avis de taxe foncière",
  charges: "un décompte de charges",
  pno: "une assurance propriétaire non occupant",
  bail: "un bail",
  edl: "un état des lieux",
  ficheBien: "une fiche du bien",
  autre: "un document d'une autre nature",
};

function natureLabel(nature: string) {
  return NATURE_LABELS[nature] ?? `« ${nature} »`;
}

/** « 7 à 9 », « 1 à 3, 5 à 7, 9 à 10 », « 12 »: numbers grouped into ranges. */
export function formatPageNumberRanges(numbers: ReadonlyArray<number>) {
  const sorted = [...new Set(numbers.filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    const start = sorted[i];
    let end = start;
    while (i + 1 < sorted.length && sorted[i + 1] === end + 1) {
      i += 1;
      end = sorted[i]!;
    }
    parts.push(start === end ? String(start) : `${start} à ${end}`);
    i += 1;
  }
  return parts.join(", ");
}

/** « a », « a et b », « a, b et c ». */
function joinList(items: ReadonlyArray<string>) {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} et ${items[items.length - 1]}`;
}

/** « 1 page », « 6 pages ». */
function formatPageCount(n: number) {
  return `${n} page${n > 1 ? "s" : ""}`;
}

/** « pages x à y de F », « page x de F » (the only wording of a report's pages: the screen calls it too). */
export function formatReportPageSpan(start: number | null, end: number | null, fileName: string) {
  if (start === null) return fileName;
  if (end === null || end <= start) return `page ${start} de ${fileName}`;
  return `pages ${start} à ${end} de ${fileName}`;
}

/** « Page k/N » with its figures: « Page 1/9 ». */
function formWith(form: string, number: number, total: number) {
  return form.replace("k", String(number)).replace("N", String(total));
}

/** « la fiche technique du logement n'y figure pas », « les recommandations et la conclusion n'y figurent pas ». */
function missingSectionsText(missingSections: ReadonlyArray<string>) {
  const forms = missingSections.map((a) => REGULATORY_SECTION_LABELS[a] ?? { texte: `la rubrique « ${a} »`, pluriel: false });
  const plural = forms.length > 1 || forms.some((f) => f.pluriel);
  return `${joinList(forms.map((f) => f.texte))} n'y figure${plural ? "nt" : ""} pas`;
}

/** The missing sections, without a verb: « la fiche technique du logement ». */
function sectionsText(sections: ReadonlyArray<string>) {
  return joinList(sections.map((a) => (REGULATORY_SECTION_LABELS[a] ?? { texte: `la rubrique « ${a} »` }).texte));
}

/** The verb agreed with the missing sections: « n'a pas été lue » / « n'ont pas été lues ». */
function unreadSectionsText(missingSections: ReadonlyArray<string>) {
  const plural = missingSections.length > 1 || missingSections.some((a) => REGULATORY_SECTION_LABELS[a]?.pluriel === true);
  return `${sectionsText(missingSections)} n'${plural ? "ont" : "a"} pas été lue${plural ? "s" : ""}`;
}

/**
 * ⚠ Missing zones are read IN CODE (`numerotation.zones`), never by re-reading
 * the sentences. An index that carries none (an intermediate state of the
 * work, outdated since version 4) is judged without a zone: neither « split
 * at fault » nor « last page only », and the sentence says how many pages are
 * missing without saying where.
 */
function zonesOf(pageNumbering: ReportPageNumbering) {
  return Array.isArray(pageNumbering.zones) ? pageNumbering.zones : ([] satisfies ReadonlyArray<MissingPageZone>);
}

/**
 * ⚠⚠ WHERE PAGES ARE MISSING, IN WORDS, BUILT HERE FROM THE ZONES IN CODE
 * (sixth review round, 14/09/2026: computed, never stored). The sentence
 * « après la page k sur N » used to be built at split time, stored in the
 * index (`ou`) and copied as is into the manager's text and the owner's lines:
 * a wording fix would never have reached indexes already written. The judge
 * reads the bounds (`de`, `a`, `total`) and the only function that puts a zone
 * into words (`libelleDeLaZone`, in the shared reader) speaks for all. A zone
 * without bounds is said « dans le rapport », once (decision 20); without any
 * zone, the string is empty.
 */
function whereMissing(pageNumbering: ReportPageNumbering) {
  return joinList([...new Set(zonesOf(pageNumbering).map(missingZoneLabel))]);
}

/** « il manque au moins n pages après la page k sur N », or without the « where » when no zone can be named. */
function missingText(head: string, pageNumbering: ReportPageNumbering) {
  const zones = whereMissing(pageNumbering);
  return zones ? `${head} ${formatPageCount(pageNumbering.manque)} ${zones}` : `${head} ${formatPageCount(pageNumbering.manque)}`;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. The verdict for one report, in one document
 * ═══════════════════════════════════════════════════════════════════════════ */

function originOf(input: ReportCompletenessInput, status: ReportCompletenessStatus) {
  const m = input.morceau;
  const facts = m?.faits ?? null;
  const pageNumbering = facts?.numerotation ?? null;
  const startPage = m?.debut ?? null;
  const endPage = m?.fin ?? null;
  const titlePage = m?.pageTitre ?? facts?.pageTitre ?? null;
  const first = pageNumbering?.vus[0]?.numero ?? null;
  const last = pageNumbering?.vus[pageNumbering.vus.length - 1]?.numero ?? null;
  const numbering =
    pageNumbering && first !== null && last !== null
      ? {
          total: pageNumbering.total,
          forme: pageNumbering.forme,
          premier: first,
          dernier: last,
          nbVues: pageNumbering.vus.length,
          illisibles: [...pageNumbering.illisibles],
        }
      : null;

  let pagesLine: string | null = null;
  if (m && startPage !== null) {
    pagesLine = formatReportPageSpan(startPage, endPage, input.nomFichier);
    const outOfOrder = facts?.ordreCasse ? (facts.numerosDansLeDesordre ?? null) : null;
    if (numbering && pageNumbering) {
      /**
       * ⚠ ZERO WRONG FIGURE (rule 15): when a noise exposure form at the end
       * CONTINUES the numbering of the risk statement, the last numbers are on
       * its pages, not on the report's (as on 6029). The line gives the last
       * number carried by the report's pages, and says the numbering goes on.
       */
      const seenInReport = endPage !== null ? pageNumbering.vus.filter((v) => v.page <= endPage) : pageNumbering.vus;
      const lastSeenInReport = seenInReport[seenInReport.length - 1] ?? null;
      const lastInReport = lastSeenInReport?.numero ?? numbering.dernier;
      pagesLine += ` (numérotées ${numbering.forme}, ${numbering.premier} à ${lastInReport}`;
      if (lastInReport !== numbering.dernier) {
        pagesLine += ` ; la numérotation se poursuit jusqu'à ${numbering.dernier} sur les pages qui suivent`;
      }
      /**
       * ⚠ ZERO WRONG FIGURE (fifth round): the unread numbers that CANNOT fit
       * on the report's pages are on the following ones (6718: on the OCR risk
       * statement, the first unread numbers after the last one read fit on its
       * remaining pages, the next ones are on the pages of the noise exposure
       * form that follows). The line does not count them among the report's
       * « present pages ».
       */
      const remainingRoom = lastSeenInReport && endPage !== null ? endPage - lastSeenInReport.page : Number.POSITIVE_INFINITY;
      const beyond = lastSeenInReport ? numbering.illisibles.filter((n) => n > lastSeenInReport.numero + remainingRoom) : [];
      const withinPages = numbering.illisibles.filter((n) => !beyond.includes(n));
      if (withinPages.length) {
        pagesLine += ` ; pages présentes dont le numéro n'a pas été lu : ${formatPageNumberRanges(withinPages)}`;
      }
      if (beyond.length) {
        pagesLine += ` ; ${beyond.length > 1 ? "les numéros" : "le numéro"} ${formatPageNumberRanges(beyond)} ${beyond.length > 1 ? "sont" : "est"} sur les pages qui suivent`;
      }
      pagesLine += ")";
    } else if (facts?.ordreCasse) {
      /**
       * ⚠ ZERO WRONG FIGURE: the numbers WERE read, out of order; saying
       * « numérotation non lisible » about numbers that had been read was false
       * (review of 14/09/2026, third round).
       */
      pagesLine += outOfOrder
        ? ` (numérotation lue mais pas dans l'ordre des pages : ${outOfOrder.forme}, ${formatPageNumberRanges(outOfOrder.numeros)} sur ${outOfOrder.total})`
        : ` (numérotation lue mais pas dans l'ordre des pages)`;
    } else if (status === "complet_par_rubriques") {
      const seen = facts?.rubriques?.vues ?? [];
      /**
       * ⚠ ZERO WRONG FIGURE (rule 15; review of 14/09/2026, fourth round): a
       * noise exposure form at the end of a risk statement (6963) or nested
       * inside it (6587) has no numbering of its own, but its pages ARE
       * numbered: it is the risk statement's numbering, shared. Saying « non
       * lisible » was false.
       */
      const shared = !!(facts?.serieHeritee || facts?.imbrique || m.serieHeritee || m.imbrique);
      const numbering = shared
        ? `numérotation partagée avec ${m.type === "ensa" ? "l'état des risques" : "le rapport qui précède"}`
        : "numérotation non lisible";
      pagesLine += ` (${numbering}, rubriques attendues présentes : ${sectionsText(seen)})`;
    }
    if (titlePage !== null && endPage !== null) {
      /**
       * ⚠ THE LAST PAGE OF THE REPORT ITSELF is the page of its last number
       * when the numbering is complete: on the DPE of 6141, the page of its
       * last « Page k/N » is followed by a list of insurance appendices, and
       * counting that page in « occupe les pages ... » overflowed by one page.
       * And TRAILING pages that are not part of the report are stated too
       * (review of 14/09/2026, third round): the lead report of the 6141
       * bundle is followed, within its segment, by the next building's cover;
       * the line says so, even when no cover page precedes the report. Never
       * beyond the report's last page (the ENSA at the end
       * carries the last numbers of the risk statement, outside its pages).
       *
       * ⚠ AND WHEN THE LAST NUMBERS ARE CREDITED TO PAGES WITHOUT A NUMBER
       * (fifth round): a risk statement of the 6141 bundle reads its first
       * « Page k/N » numbers, then image maps, and is followed by the many
       * pages of a global technical diagnostic; the line ran to the end of the
       * file without a bound. The shared reader gives the last page that
       * counted (`dernierePageCreditee`); an index from before this rule does
       * not carry it, and the previous bound stays (the last number read, when
       * it is the total).
       */
      const lastCreditedPage = pageNumbering?.dernierePageCreditee ?? null;
      const reportLastPage =
        pageNumbering && pageNumbering.manque === 0
          ? Math.min(
              lastCreditedPage ??
                (last === pageNumbering.total ? (pageNumbering.vus[pageNumbering.vus.length - 1]?.page ?? endPage) : endPage),
              endPage
            )
          : endPage;
      const lastPage = Math.max(titlePage, reportLastPage);
      if (titlePage > startPage || lastPage < endPage) {
        pagesLine +=
          lastPage > titlePage
            ? ` ; le rapport lui-même occupe les pages ${titlePage} à ${lastPage}`
            : ` ; le rapport lui-même occupe la page ${titlePage}`;
      }
    }
  }
  return {
    nomFichier: input.nomFichier,
    pageDebut: startPage,
    pageFin: endPage,
    pageTitre: titlePage,
    numerotation: numbering,
    lignePages: pagesLine,
  } satisfies ReportCompletenessOrigin;
}

/** What goes with the verdict without changing it (watch note). */
function mentionsOf(input: ReportCompletenessInput) {
  const m = input.morceau;
  if (!m?.faits?.titreSansLogement) return [];
  const page = m.pageTitre ?? m.faits.pageTitre ?? m.debut ?? null;
  return [
    `Ce rapport est titré « Diagnostic de performance énergétique » sans le mot « logement »` +
      `${page ? ` (page ${page} de ${input.nomFichier})` : ` (${input.nomFichier})`} : ` +
      `ouvrez-le pour vérifier qu'il s'agit bien du DPE du logement loué, et non d'un DPE d'immeuble ou de local professionnel.`,
  ];
}

function render(
  input: ReportCompletenessInput,
  status: ReportCompletenessStatus,
  severity: ReportCompletenessSeverity,
  text: string | { constat: string; geste: string } | null,
  ownerText: { texte: string; lignes?: string[] } | null = null,
  note: string | null = null
) {
  const finding = text === null ? null : typeof text === "string" ? text : text.constat;
  const action = text !== null && typeof text !== "string" ? text.geste : null;
  return {
    etat: status,
    gravite: severity,
    texte: text === null ? null : typeof text === "string" ? text : `${text.constat} ${text.geste}`,
    constat: finding,
    geste: action,
    mentions: mentionsOf(input),
    texteBailleur: ownerText?.texte ?? null,
    lignesBailleur: ownerText?.lignes ?? [],
    origine: originOf(input, status),
    note,
  } satisfies ReportCompleteness;
}

/**
 * Does the split carry readable facts (current version, not failed)?
 * Exported since the ninth review round: the card uses it to recognise a slot
 * of the same file whose index is not up to date (rule 13 bis: a single
 * reader).
 */
export function isReportSplitVerifiable(split: DocumentReportSplit | null | undefined) {
  if (!split) return false;
  const version = split.version;
  if (typeof version !== "number" || !Number.isFinite(version) || version < VERIFIABLE_REPORT_SPLIT_VERSION) {
    return false;
  }
  if (!split.raison || split.raison === "echec") return false;
  return true;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE VERDICT FOR ONE REPORT, decision table in order (design of
 * 14/09/2026, section 5.1). Pure function: no reading, no call.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *   1. manager's validation, FOR THIS DOCUMENT  → verified by the manager
 *   2. « scan » split (the whole file)          → not checked (scan)
 *   3. « summary only » split                   → summary only (requested,
 *      unless another document carries the report: see `agregerCompletude`)
 *   4. no up-to-date split, or a failed one     → not checked (not yet, or
 *      what prevented the split)
 *   5. no report of this type recognised        → not checked (to open; or
 *      « this type is not recognised by the split » for a type without a rule)
 *   6. file truncated at the reading cap        → not checked (truncated)
 *   6 bis. this report alone is images          → not checked (its pages, not the file)
 *   7. unfilled template, corroborated (neither file number nor date printed)
 *                                               → empty (requested); otherwise to check
 *   8. A complete and B complete                → complete
 *   9. A complete thanks to images, B failing   → to check
 *  10. A complete, B failing                    → complete, with a note
 *  11. A failing, B failing, C does not say « complete », and the neighbouring
 *      page does not carry the rest of the numbering (the split is not at
 *      fault: third angle)                      → incomplete (requested)
 *  11 bis. A and B failing but the neighbouring page carries the rest of the
 *      numbering                                → to check (split at fault)
 *  12. A failing, B complete (or C complete)    → to check
 *  12 bis. the numbers are read but not in page order → to check
 *      (always said, even when the sections are there)
 *  13. A unavailable, the report announces more pages than it has → to check
 *  13 bis. A unavailable, a page prints « k/N » with N beyond the physical
 *      pages                                    → to check
 *  13 ter. A unavailable, a single page of text (except surface and ENSA)
 *                                               → to check
 *  14. A unavailable, B complete                → complete by sections
 *  15. A unavailable, B failing                 → not checked
 */
export function assessReportCompleteness(input: ReportCompletenessInput) {
  const { nomFichier: fileName, morceau: segment, decoupe: split, validation } = input;
  /**
   * ⚠ NEVER AN EMPTY LABEL IN A TEXT (review of 14/09/2026, third round: an
   * old-format reading without a code made the manager read « un rapport
   * « undefined » »). The label comes from the caller, otherwise from the
   * types table, otherwise from the word « rapport ».
   */
  const label = (input.libelle ?? "").trim() || diagnosticTypeLabel(input.code ?? "") || "rapport";

  // 1. The manager decided, document open.
  if (validation) {
    const day = formatFrenchDay(validation.quand);
    return render(
      input,
      "verifie_par_la_gestionnaire",
      "aucune",
      day
        ? `Rapport vérifié complet par la gestionnaire le ${day}, pièce ouverte.`
        : "Rapport vérifié complet par la gestionnaire, pièce ouverte."
    ) satisfies ReportCompleteness;
  }

  const totalPages = split?.pagesTotal ?? segment?.faits?.nombrePages ?? null;

  // 2. A scan: no text layer, nothing can be checked; we say what to look at.
  //    ⚠ It is the FILE that is a scan (the split said so); a single report in
  //    images within a text file is handled further down, on its own pages.
  if (split?.raison === "scanne") {
    return render(
      input,
      "non_verifie",
      "surveillance",
      `Complétude non vérifiée : ${fileName} est un scan sans texte lisible` +
        `${totalPages ? ` (${formatPageCount(totalPages)})` : ""}, la numérotation et les rubriques n'ont pas pu être ` +
        `contrôlées. Ouvrez la pièce et vérifiez que toutes les pages numérotées sont là (par exemple ` +
        `« Page 1 sur 11 » à « Page 11 sur 11 »), puis confirmez ou réclamez le rapport entier.`
    ) satisfies ReportCompleteness;
  }

  // 3. The summary page filed alone: it cites the reports, it is none of them.
  if (split?.raison === "synthese-seule") {
    const citedTypes = (split.enveloppe?.typesCites ?? []).map(diagnosticTypeLabel);
    const citation = citedTypes.length
      ? `elle cite ${joinList(citedTypes)}, mais aucun de ces rapports n'y est`
      : `aucun rapport n'y est`;
    /**
     * ⚠ « Aucune autre pièce du dossier ne porte ce rapport » is not written
     * here: only the line, which sees all documents, can say it (see
     * `agregerCompletude`). Writing it in advance made it false when the
     * complete file was filed under another slot.
     */
    return render(
      input,
      "synthese_seule",
      "alerte",
      {
        constat:
          `Le fichier ${fileName} ne contient que la page de synthèse du dossier de diagnostics (avec sa ` +
          `couverture et l'attestation du diagnostiqueur) : ${citation}, et la synthèse dit elle-même ` +
          `qu'elle ne peut pas être utilisée sans le rapport complet.`,
        geste: `Ouvrez le fichier pour vérifier, puis réclamez le dossier complet au propriétaire.`,
      },
      {
        texte:
          `Vous nous avez transmis la page de synthèse de votre dossier de diagnostics` +
          `${citedTypes.length ? `, qui cite ${joinList(citedTypes)}` : ""}. Cette synthèse ne remplace pas les ` +
          `rapports : il nous faut chaque rapport complet, tel que remis par le diagnostiqueur.`,
      }
    ) satisfies ReportCompleteness;
  }

  // 4. No up-to-date split: the document will be examined at its next opening, at no cost.
  //    A FAILED split (disk full, unreadable PDF) says so with its cause: it is retried at
  //    each opening, and the manager must know this is not « not yet ».
  if (!isReportSplitVerifiable(split)) {
    const failed = split?.raison === "echec" || (!split?.raison && !!split?.message);
    if (failed) {
      return render(
        input,
        "non_verifie",
        "surveillance",
        `Complétude non vérifiée : le découpage de ${fileName} n'a pas abouti` +
          `${split?.message ? ` (${split.message})` : ""} ; il sera retenté à la prochaine ouverture du ` +
          `dossier, sans dépense. Ouvrez la pièce pour vérifier.`
      ) satisfies ReportCompleteness;
    }
    // A document the reading did not file as a diagnostics file is never split:
    // what the reading drew from it is checked document open, no future examination must be promised.
    const nature = input.natureDeLaPiece ?? null;
    if (nature && nature !== "diagnostic") {
      return render(
        input,
        "non_verifie",
        "surveillance",
        `Complétude non vérifiée : ${fileName} n'est pas rangé comme un dossier de diagnostics (la lecture l'a ` +
          `classé comme ${natureLabel(nature)}), il ne sera donc pas examiné. Ouvrez la pièce pour vérifier ce qu'elle porte.`
      ) satisfies ReportCompleteness;
    }
    return render(
      input,
      "non_verifie",
      "surveillance",
      `Complétude pas encore vérifiée : ${fileName} sera examiné à la prochaine ouverture du dossier, sans dépense.`
    ) satisfies ReportCompleteness;
  }

  // 5. The split is up to date but recognised no report of this type in the document:
  //    what the reading drew from it may come from a page that cites it (6455, electrical
  //    report whose references page named the DPE).
  if (!segment || !segment.faits) {
    // ⚠ A type the split cannot recognise (dry rot...) will NEVER be
    //   found: saying « no titled report » forever would be false, we say
    //   this type is not checked.
    if (!(input.code in REGULATORY_SECTION_PATTERNS)) {
      return render(
        input,
        "non_verifie",
        "surveillance",
        `Complétude non vérifiée : le découpage ne sait pas encore reconnaître un rapport « ${label} » ` +
          `(${fileName}) ; ce que la lecture en a tiré se vérifie pièce ouverte.`
      ) satisfies ReportCompleteness;
    }
    return render(
      input,
      "non_verifie",
      "surveillance",
      `Complétude non vérifiée : aucun rapport titré « ${label} » n'a été reconnu dans ${fileName}` +
        `${totalPages ? ` (${formatPageCount(totalPages)})` : ""}. Ouvrez la pièce pour vérifier de quoi il s'agit ` +
        `(une page qui cite ce rapport, une attestation, un document d'une autre forme).`
    ) satisfies ReportCompleteness;
  }

  const facts = segment.faits;
  const startPage = segment.debut ?? null;
  const endPage = segment.fin ?? null;
  /** « pages x à y de dpe_file_....pdf »: each text says where to look. */
  const location = formatReportPageSpan(startPage, endPage, fileName);
  const pageCount = facts.nombrePages ?? (startPage !== null && endPage !== null ? endPage - startPage + 1 : null);

  // 6. The file exceeds the reading cap: this report could not be seen in full.
  //    (`tronque` is only set when the file has more pages than the reading
  //    examined: the truncated segment ends at the last page read.)
  if (facts.tronque) {
    const pagesRead = split?.pagesLues ?? endPage ?? 0;
    const total = totalPages ?? pagesRead;
    return render(
      input,
      "non_verifie",
      "surveillance",
      `Ce dossier (${fileName}) fait ${formatPageCount(total)} ; seules les ${pagesRead} premières ont été examinées. Le ${label} ` +
        `qui commence page ${startPage ?? pagesRead} n'a pas pu être vérifié en entier, et ce qui suit la page ` +
        `${pagesRead} n'a pas été lu.`
    ) satisfies ReportCompleteness;
  }

  // 6 bis. This report alone is images within a text file (under 120 characters
  //    per page on ITS pages): nothing can be checked for it, and we say so on its pages,
  //    not on the whole file (review of 14/09/2026: « F est un scan », with the whole
  //    file's page count, for a few image pages in a text file was a wrong figure).
  if (facts.scanne) {
    const singlePage = startPage === null || endPage === null || endPage <= startPage;
    return render(
      input,
      "non_verifie",
      "surveillance",
      `Complétude non vérifiée : ${singlePage ? "la" : "les"} ${location}, où ce rapport devrait se trouver, ` +
        `${singlePage ? "est une image" : "sont des images"} sans texte lisible${pageCount && !singlePage ? ` (${formatPageCount(pageCount)})` : ""} ; ` +
        `la numérotation et les rubriques n'ont pas pu être contrôlées. Ouvrez la pièce et vérifiez que toutes les ` +
        `pages numérotées du rapport sont là, puis confirmez ou réclamez le rapport entier.`
    ) satisfies ReportCompleteness;
  }

  // 7. Field names instead of values: the diagnostician's template, never filled.
  if (facts.gabaritVide && facts.gabaritVide.length > 0) {
    const names = facts.gabaritVide.slice(0, 3).join(", ");
    /**
     * ⚠⚠ NEVER « EMPTY » ON A SINGLE ANGLE (rule zero, review of 14/09/2026).
     * The field names on the title page are one angle; the other two are what
     * the text says is not there: no file number read, no printed date read.
     * On 6520, all three agree (neither number nor date): empty, requested. A
     * report carrying field names AND a date or a number is to open, not to
     * request.
     */
    const dates = facts.datesImprimees ?? null;
    const hasDate = !!(dates?.etabliLe || dates?.valableJusquAu);
    const hasNumber = !!facts.identifiant;
    if (hasDate || hasNumber) {
      const yetPresent = [hasNumber ? "un numéro de dossier" : null, hasDate ? "une date" : null]
        .filter((x) => x !== null)
        .join(" et ");
      return render(
        input,
        "a_verifier",
        "surveillance",
        `Ce document a la forme d'un ${label} et sa page de titre imprime des noms de champs (${names}), ` +
          `comme un modèle non rempli, mais le rapport porte ${yetPresent} (${location}). Ouvrez-le pour vérifier ` +
          `s'il est rempli ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé.`
      ) satisfies ReportCompleteness;
    }
    return render(
      input,
      "vide",
      "alerte",
      {
        constat:
          `Ce document a la forme d'un ${label}, mais ses champs ne sont pas remplis : on y lit des noms de ` +
          `champs (${names}) à la place du numéro de dossier, de la date et du nom du diagnostiqueur (${location}). ` +
          `Le résumé du dossier annonce pourtant un résultat : ne pas s'y fier. Il ne vaut pas comme rapport.`,
        geste: `Ouvrez-le, puis réclamez le rapport établi et signé au propriétaire.`,
      },
      {
        texte:
          `Vous nous avez transmis un ${label} dont les champs ne sont pas remplis (c'est le modèle ` +
          `vierge du diagnostiqueur, sans numéro de dossier, sans date ni signature). Pourriez-vous nous ` +
          `envoyer le rapport établi et signé ?`,
      }
    ) satisfies ReportCompleteness;
  }

  const pageNumbering = facts.numerotation ?? null;
  const missingSections = facts.rubriques?.absentes ?? [];
  const angleA: "complet" | "incomplet" | "indisponible" = pageNumbering
    ? pageNumbering.manque === 0
      ? "complet"
      : "incomplet"
    : "indisponible";
  const angleB: "complet" | "incomplet" = missingSections.length === 0 ? "complet" : "incomplet";
  const announcedPages = facts.pagesAnnoncees ?? null;
  const angleC: "complet" | "incomplet" | "indisponible" =
    announcedPages !== null && pageNumbering
      ? announcedPages <= pageNumbering.vus.length + pageNumbering.illisibles.length
        ? "complet"
        : "incomplet"
      : "indisponible";

  if (angleA === "complet" && pageNumbering) {
    // 8. The two angles agree: nothing to say.
    if (angleB === "complet") return render(input, "complet", "aucune", null) satisfies ReportCompleteness;
    // 9. Complete by position only: pages without text counted for unread numbers.
    if (pageNumbering.imagesCreditees > 0) {
      return render(
        input,
        "a_verifier",
        "surveillance",
        `${formatPageCount(pageNumbering.imagesCreditees)} de ce rapport ${pageNumbering.imagesCreditees > 1 ? "sont des images" : "est une image"} ` +
          `sans texte, et ${unreadSectionsText(missingSections)} (${location}). Ouvrez le rapport pour vérifier que ` +
          `ces pages sont bien celles du rapport ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé.`
      ) satisfies ReportCompleteness;
    }
    // 10. Complete by numbering; an expected section was not recognised: a note, not a problem.
    return render(
      input,
      "complet",
      "aucune",
      null,
      null,
      `Rubriques attendues non reconnues dans le texte : ${sectionsText(missingSections)}.`
    ) satisfies ReportCompleteness;
  }

  if (angleA === "incomplet" && pageNumbering) {
    const last = pageNumbering.vus[pageNumbering.vus.length - 1].numero;
    const seenCount = pageNumbering.vus.length;
    /**
     * ⚠⚠ THE THIRD ANGLE, DISTINCT FROM THE OTHER TWO (rule zero, review of
     * 14/09/2026): A (numbers missing) and B (sections missing) often have the
     * SAME cause, a title page attached to the neighbouring report by the
     * split. Before saying « incomplete », we therefore check whether the page
     * just before the report, or just after, carries the rest of its
     * numbering: if so, it is not the report that lacks pages, it is the split
     * that misfiled them, and we say « to check ».
     */
    /** ⚠ ZONES ARE READ IN CODE, never from the sentence (computed, never stored). */
    const missingZones = zonesOf(pageNumbering);
    const missingBefore = missingZones.some((z) => z.position === "avant");
    const missingAfter = missingZones.some((z) => z.position === "apres");
    const splitAtFault =
      (missingBefore && pageNumbering.serieAvantLeDebut === true) || (missingAfter && pageNumbering.serieApresLaFin === true);
    if (angleB === "incomplet" && angleC !== "complet" && splitAtFault) {
      const neighbour = missingBefore && pageNumbering.serieAvantLeDebut ? "la page qui précède" : "la page qui suit";
      return render(
        input,
        "a_verifier",
        "surveillance",
        `${missingText("Il manque au moins", pageNumbering)} à ce rapport tel qu'il a été délimité (${location}), ` +
          `mais ${neighbour} porte la suite de sa numérotation : les pages manquantes sont sans doute rattachées ` +
          `au rapport voisin, et ${missingSectionsText(missingSections)} pour la même raison. Ouvrez le dossier ` +
          `complet pour vérifier ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé.`
      ) satisfies ReportCompleteness;
    }
    // 11. A and B agree, C does not contradict, the split is not at fault: pages are missing, we say so and request it.
    if (angleB === "incomplet" && angleC !== "complet") {
      return render(
        input,
        "incomplet",
        "alerte",
        {
          constat:
            `Ce rapport n'est pas complet dans le dossier : il annonce ${formatPageCount(pageNumbering.total)} ` +
            `(${formWith(pageNumbering.forme, 1, pageNumbering.total)} à ${formWith(pageNumbering.forme, pageNumbering.total, pageNumbering.total)}), nous en ` +
            `trouvons ${seenCount} (${location}) ; ${missingText("il manque au moins", pageNumbering)}, et ` +
            `${missingSectionsText(missingSections)}.`,
          geste: `Ouvrez le dossier complet pour vérifier, puis réclamez le rapport entier au propriétaire ou confirmez qu'il est complet.`,
        },
        {
          texte:
            `Vous nous avez bien transmis votre ${label}, mais le document déposé n'en contient qu'une ` +
            `partie : ${formatPageCount(seenCount)} sur les ${pageNumbering.total} que compte le rapport. Il nous faut le rapport ` +
            `complet, tel que votre diagnostiqueur vous l'a remis, toutes pages comprises.`,
          /**
           * ⚠ ZERO WRONG FIGURE (rule 15): « Pages reçues : 1 à N sur N »
           * for a report with a gap in the middle told the owner everything
           * was received. The received pages are the numbers READ, as ranges:
           * « 1 à a, b à N sur N ».
           */
          lignes: [
            `Pages reçues : ${formatPageNumberRanges(pageNumbering.vus.map((v) => v.numero))} sur ${pageNumbering.total}`,
            missingText("Il manque au moins", pageNumbering),
          ],
        }
      ) satisfies ReportCompleteness;
    }
    // 12. A single failing angle: to check, nothing is requested.
    /**
     * ⚠ WHAT CONTRADICTS THE SHORTFALL IS NAMED. Usually it is the sections,
     * all present; when they are missing too and it is the document itself
     * that announces the count found (« constitué de N pages », angle C),
     * saying « the sections are all there » would be false.
     */
    const contradicted =
      angleB === "complet"
        ? "Les rubriques attendues sont toutes là"
        : `Le rapport annonce lui-même ${formatPageCount(announcedPages ?? 0)} et nous en trouvons autant, mais ` +
          `${missingSectionsText(missingSections)}`;
    const onlyLastPage = pageNumbering.manque === 1 && missingZones.length === 1 && missingZones[0].position === "apres";
    if (onlyLastPage) {
      return render(
        input,
        "a_verifier",
        "surveillance",
        `La numérotation imprimée s'arrête à la page ${last} sur ${pageNumbering.total} (${location}) alors que ` +
          `${angleB === "complet" ? "les rubriques attendues sont toutes là" : `le rapport annonce lui-même ${formatPageCount(announcedPages ?? 0)}`}` +
          ` : il manque peut-être la dernière page. Ouvrez le rapport ` +
          `pour vérifier ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé.`
      ) satisfies ReportCompleteness;
    }
    return render(
      input,
      "a_verifier",
      "surveillance",
      `La numérotation imprimée de ce rapport a des trous : ${formWith(pageNumbering.forme, 1, pageNumbering.total)} à ` +
        `${formWith(pageNumbering.forme, pageNumbering.total, pageNumbering.total)} annonce ${formatPageCount(pageNumbering.total)}, nous en trouvons ` +
        `${seenCount} (${location}), ${missingText("il manque au moins", pageNumbering)}. ${contradicted} : ` +
        `ouvrez le rapport pour vérifier s'il s'agit d'annexes. Rien n'est réclamé au ` +
        `propriétaire tant que ce n'est pas confirmé.`
    ) satisfies ReportCompleteness;
  }

  /**
   * 12 bis. THE NUMBERS ARE THERE, OUT OF ORDER (decision of the main session
   * of 14/09/2026, after the second round: the text « les numéros de page
   * imprimés ne sont pas dans l'ordre » is ALWAYS shown when that is the case,
   * even if the sections are there). Before this round, « complete by
   * sections » came first and this text was never rendered once the sections
   * were there; and a shuffled AND truncated report came out « le reste de sa
   * numérotation n'a pas pu être lu », false (everything was read). To check,
   * as a watch note: the pages may have been shuffled at binding, and some may
   * be missing; nothing is requested on this angle alone.
   */
  if (facts.ordreCasse) {
    const outOfOrder = facts.numerosDansLeDesordre ?? null;
    const readNumbers = outOfOrder
      ? ` ; numéros lus : ${formatPageNumberRanges(outOfOrder.numeros)} sur ${outOfOrder.total}`
      : "";
    const maybeMissing = outOfOrder && outOfOrder.numeros.length < outOfOrder.total ? ", et il en manque peut-être" : "";
    return render(
      input,
      "a_verifier",
      "surveillance",
      `Les numéros de page imprimés de ce rapport ne sont pas dans l'ordre (${location}${readNumbers}) : les pages ont ` +
        `peut-être été mélangées${maybeMissing}. Ouvrez la pièce pour vérifier ; rien n'est réclamé au propriétaire ` +
        `tant que ce n'est pas confirmé.`
    ) satisfies ReportCompleteness;
  }

  /**
   * 13. No readable numbering, but the report itself announces more pages
   * than it physically has (review of 14/09/2026: an OCR report cut in half
   * came out « complete by sections »). Angle C against the physical pages: to
   * check, never requested on this angle alone. A nested report or one that
   * inherits the numbering is never judged this way.
   */
  if (!facts.imbrique && !facts.serieHeritee && announcedPages !== null && pageCount !== null && announcedPages > pageCount) {
    return render(
      input,
      "a_verifier",
      "surveillance",
      `Ce rapport annonce lui-même ${formatPageCount(announcedPages)}, nous n'en trouvons que ${pageCount} (${location}) ` +
        `et sa numérotation n'a pas pu être lue. Ouvrez le rapport pour vérifier ; rien n'est réclamé au ` +
        `propriétaire tant que ce n'est pas confirmé.`
    ) satisfies ReportCompleteness;
  }

  /**
   * 13 bis. No series, but a page prints « k/N » with N beyond the number of
   * physical pages (review of 14/09/2026, second round: the OCR electrical
   * report of 6718, reduced to part of its pages, came out « complete by
   * sections », while one of its pages prints a « k/N » whose N exceeds them).
   * The report itself says it has more pages: to check, never requested on
   * this angle alone.
   */
  const readTotal = facts.plusGrandTotalLu ?? null;
  if (!facts.imbrique && !facts.serieHeritee && readTotal && pageCount !== null && readTotal.total > pageCount) {
    // « que 1 page (page 1 de F) » repeated the location and mangled the French: a single page is said this way.
    const found =
      pageCount === 1
        ? `alors que c'est la seule page trouvée`
        : `alors que nous n'en trouvons que ${formatPageCount(pageCount)} (${location})`;
    return render(
      input,
      "a_verifier",
      "surveillance",
      `Une page de ce rapport imprime « ${formWith(readTotal.forme, readTotal.numero, readTotal.total)} » ` +
        `(page ${readTotal.page} de ${fileName}) ${found} ; ` +
        `le reste de sa numérotation n'a pas pu être lu. Ouvrez le rapport pour vérifier ; rien n'est réclamé au ` +
        `propriétaire tant que ce n'est pas confirmé.`
    ) satisfies ReportCompleteness;
  }

  /**
   * 13 ter. A SINGLE PAGE OF TEXT, WITHOUT READABLE NUMBERING (decision of the
   * main session of 14/09/2026, after the second round). A diagnostician's
   * risk statement numbers from « Page 2/N »: its title page filed ALONE
   * carries the three expected sections (date, claims, owner) and came out
   * « complete by sections », without a badge, nothing to the owner, for a
   * report of several pages reduced to one. A report with only one page of text
   * (the others, if any, being images) cannot come out complete without a
   * mention: to check. A surface certificate and a noise exposure form
   * legitimately fit on one page: they are not judged this way.
   */
  const pagesWithText = facts.pagesAvecTexte ?? pageCount;
  if (
    !facts.imbrique &&
    !facts.serieHeritee &&
    input.code !== "surface" &&
    input.code !== "ensa" &&
    pagesWithText !== null &&
    pagesWithText <= 1
  ) {
    const images =
      pageCount !== null && pageCount > 2
        ? `, les ${pageCount - 1} autres étant des images sans texte`
        : pageCount === 2
          ? `, l'autre étant une image sans texte`
          : "";
    const titlePageNumber = segment.pageTitre ?? facts.pageTitre ?? startPage;
    const where = startPage !== null ? `page ${titlePageNumber} de ${fileName}` : fileName;
    return render(
      input,
      "a_verifier",
      "surveillance",
      `Ce rapport tient en une seule page de texte (${where}${images}) et sa numérotation n'a pas pu être lue : ` +
        `un ${label} en compte d'ordinaire plusieurs. Ouvrez la pièce pour vérifier ; rien n'est réclamé au ` +
        `propriétaire tant que ce n'est pas confirmé.`
    ) satisfies ReportCompleteness;
  }

  // 14. No readable numbering, but all the expected sections are there.
  if (angleB === "complet") return render(input, "complet_par_rubriques", "aucune", null) satisfies ReportCompleteness;

  // 15. Nothing to judge on: we say so, and we say what to open.
  const isolated = facts.numeroIsole ?? null;
  const readNumbering = isolated
    ? `ce rapport n'a qu'une page dont le numéro se lit (« ${formWith(isolated.forme, isolated.numero, isolated.total)} » sur sa page de titre)`
    : `ce rapport ne numérote pas ses pages de façon lisible`;
  return render(
    input,
    "non_verifie",
    "surveillance",
    `Complétude non vérifiée : ${readNumbering} et ` +
      `${unreadSectionsText(missingSections)} (${location}). Ouvrez la pièce pour vérifier.`
  ) satisfies ReportCompleteness;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 5. Several reports of the same type in one document: which one to open
 * ═══════════════════════════════════════════════════════════════════════════ */

/** The rank of a status, from most to least complete (used to break ties, never to decide). */
const STATUS_RANK: Record<ReportCompletenessStatus, number> = {
  verifie_par_la_gestionnaire: 0,
  complet: 1,
  complet_par_rubriques: 2,
  a_verifier: 3,
  non_verifie: 4,
  incomplet: 5,
  vide: 6,
  synthese_seule: 7,
};

/**
 * ⚠ WHEN A DOCUMENT CARRIES TWO REPORTS OF THE SAME TYPE (file 6029 binds an
 * old DPE and a recent one), the MOST RECENT one is opened and judged: the one
 * whose date printed on the title page is the latest (the agency's rule of
 * 01/09/2026: « retenir la valeur du rapport le plus récent »). On an equal or
 * unknown date, the most complete verdict; on a tie, the first in the file.
 */
export function pickRetainedReportSegment<M extends ReportSegmentForCompleteness>(
  segments: ReadonlyArray<M>,
  context: Pick<ReportCompletenessInput, "code" | "libelle" | "nomFichier" | "decoupe">
) {
  if (segments.length === 0) return null satisfies M | null;
  /**
   * ⚠ WE COMPARE DATES OF THE SAME KIND. The old 6.B DPE of 6029 only prints
   * its « valable jusqu'au » date, the recent DPE prints its « établi le »
   * date: comparing one with the other would retain the old report. Two
   * reports of the same type have the same lifetime: their ends compare like
   * their starts. Without a common date, the date does not decide.
   */
  const compareDates = (a: M, b: M) => {
    const da = a.faits?.datesImprimees ?? null;
    const db = b.faits?.datesImprimees ?? null;
    if (da?.valableJusquAu && db?.valableJusquAu) return da.valableJusquAu.localeCompare(db.valableJusquAu);
    if (da?.etabliLe && db?.etabliLe) return da.etabliLe.localeCompare(db.etabliLe);
    return 0;
  };
  const rankOf = (m: M) => STATUS_RANK[assessReportCompleteness({ ...context, morceau: m, validation: null }).etat];
  let best = segments[0];
  let bestRank = rankOf(best);
  for (const m of segments.slice(1)) {
    const byDate = compareDates(m, best);
    if (byDate > 0) {
      best = m;
      bestRank = rankOf(m);
      continue;
    }
    if (byDate < 0) continue;
    const rank = rankOf(m);
    if (rank < bestRank) {
      best = m;
      bestRank = rank;
    }
  }
  return best satisfies M | null;
}

/** A report of the file more recent than the paid reading, which the reading did not read. */
export type NewerUnreadReport = {
  /** The submitted document (the file to open). */
  nomFichier: string;
  /** The file of this report alone, for « Ouvrir ce rapport seul ». */
  morceau: string;
  page: number | null;
  etabliLe: string;
  valableJusquAu: string | null;
  /**
   * ⚠⚠ WHAT THIS MORE RECENT REPORT IS WORTH, judged on its own facts (review
   * of 14/09/2026, second round). An expired report is only removed from the
   * requests if the most recent one is complete: if it is itself incomplete
   * or empty, IT is the one requested, with its text for the owner; otherwise
   * we would call it supplied while it lacks pages (false silence, and the
   * code would have dropped an item).
   */
  completude: ReportCompletenessStatus;
  /** The judge's finding on this report (null when it is complete). */
  constat: string | null;
  texteBailleur: string | null;
  lignesBailleur: string[];
  /**
   * ⚠⚠ IS THIS MORE RECENT REPORT STILL VALID (review of 14/09/2026, third
   * round)? A risk statement is valid six months: a more recent statement that
   * has itself expired does not cancel the request for the older statement
   * read by the engine. Set by the line (only it knows today's date): true,
   * false, or null when the type has no lifetime.
   */
  valide?: boolean | null;
  /** The validity reason of this more recent report, when the line judged it. */
  motifValidite?: string | null;
  /** The same reason, short, for the owner (without the origin of the date, decision 11). */
  motifValiditeBailleur?: string | null;
};

/** What the paid reading says about itself, to recognise ITS report among several. */
export type ReadingReportIdentity = {
  dateRealisation?: string | null;
  /** The end date the reading recorded (`validiteAffichee`): if the report prints the same, it is the one. */
  validiteAffichee?: string | null;
  /** DPE: the ADEME number read by the engine; if the report's title page carries it, it is the one. */
  numeroAdeme?: string | null;
};

const TOLERANCE_DAYS = 3;
/**
 * For a DPE, the completion date read is often the visit date: the tolerance
 * is the shared constant of the diagnostics rules
 * (`JOURS_VISITE_AVANT_ETABLISSEMENT_DPE`, a single one for the judge and for
 * validity, sixth round).
 */
const DPE_TOLERANCE_DAYS = DPE_VISIT_TO_ISSUE_TOLERANCE_DAYS;

/**
 * A readable ISO date, or null. (`diagnostics-rules.ts` has the same one,
 * private, and `personne-nom-naissance-et-date.ts` exports a third one under
 * the same name: merging them requires a rename outside this work.)
 */
function parseDate(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

const normalizeAdemeNumber = (n: string | null | undefined) => (n ?? "").replace(/\s+/g, "").toUpperCase();

/**
 * ⚠⚠ ARE THE READING AND THIS REPORT THE SAME (second angle, review of
 * 14/09/2026, third round)? Two ways to recognise it without the completion
 * date: the end date the reading recorded is the one the report prints (as on
 * 6141, the same date on both sides), or the ADEME number read by the engine
 * is on the report's title page.
 */
function isSameReportAsReading(m: ReportSegmentForCompleteness, identity: ReadingReportIdentity) {
  const dates = m.faits?.datesImprimees ?? null;
  if (identity.validiteAffichee && dates?.valableJusquAu && identity.validiteAffichee === dates.valableJusquAu) return true;
  const ademeNumber = normalizeAdemeNumber(identity.numeroAdeme);
  if (ademeNumber && m.faits?.numeroAdeme && normalizeAdemeNumber(m.faits.numeroAdeme) === ademeNumber) return true;
  return false;
}

/**
 * ⚠⚠ THE SEGMENT MATCHING THE DISPLAYED READING, NEVER ANOTHER (review of
 * 14/09/2026, file 6029). The DPE card said « réalisé le ..., caduc » (the
 * paid reading, an old DPE) while « Ouvrir ce rapport seul » opened the recent
 * DPE bound further on and the pages line described it: two reports mixed on
 * one card. So, among the reports of the type, we retain the one that is not
 * more recent than the reading (printed issue date more than three days after
 * the completion date read, forty-five for a DPE whose reading often gives the
 * visit date); then the usual rule (`morceauRetenu`). The most recent of the
 * discarded reports is returned separately: the card will say the file
 * carries a more recent report the reading did not read, and nothing will be
 * requested from the owner for a report already supplied (observe, never
 * decide: the manager opens or re-reads).
 *
 * ⚠⚠ « ANOTHER, MORE RECENT REPORT » IS ONLY SAID IF THERE REALLY ARE TWO
 * (decision of the main session of 14/09/2026, after the second round, in
 * front of the DPE of 6141: a single DPE in the file, read by the engine with
 * its VISIT date, and the card said the file « also carries a more recent
 * DPE » the reading had not read: it was the same one). With a single report
 * of the type, it is the reading's one, whatever the dates say. With several,
 * a report recognised as the reading's one by a second angle
 * (`memeRapportQueLaLecture`) is never « more recent »; and if no report
 * relates to the reading, nothing is said about « another » report: the usual
 * rule retains one, without a mention.
 *
 * ⚠⚠ SEVERAL REPORTS CAN BE RECOGNISED AS THE READING'S ONE (ninth review
 * round, 15/09/2026, false positive built on the real texts of 6587): a
 * TRUNCATED copy of a report bound BEFORE the whole report carries the same
 * printed end date and the same ADEME number. Taking the FIRST recognised in
 * page order retained the truncated copy, declared it « Rapport incomplet »
 * and REQUESTED it from the owner while the whole report was in the file; and
 * this is the normal path of a DPE reading (a DPE prints its ADEME number on
 * its title page, and the reading usually returns it). All recognised reports
 * therefore go through the usual rule (`morceauRetenu`: the latest printed
 * date, then the most complete verdict, then the first in the file), and none
 * of them is « more recent ».
 */
export function pickSegmentMatchingReading<M extends ReportSegmentForCompleteness>(
  segments: ReadonlyArray<M>,
  reading: string | null | undefined | ReadingReportIdentity,
  context: Pick<ReportCompletenessInput, "code" | "libelle" | "nomFichier" | "decoupe">
) {
  const identity: ReadingReportIdentity =
    typeof reading === "string" || reading == null ? { dateRealisation: reading ?? null } : reading;
  if (segments.length < 2)
    return { morceau: pickRetainedReportSegment(segments, context), plusRecent: null } satisfies {
      morceau: M | null;
      plusRecent: NewerUnreadReport | null;
    };

  const readingDate = parseDate(identity.dateRealisation);
  const tolerance = context.code === "dpe" ? DPE_TOLERANCE_DAYS : TOLERANCE_DAYS;
  const newer: M[] = [];
  const compatible: M[] = [];
  // All the reports recognised as the reading's one (a truncated copy and the whole report both are).
  const identified = segments.filter((m) => isSameReportAsReading(m, identity));
  for (const m of segments) {
    const issuedDate = parseDate(m.faits?.datesImprimees?.etabliLe ?? null);
    if (identified.includes(m)) {
      compatible.push(m);
    } else if (readingDate !== null && issuedDate !== null && signedDaysBetween(readingDate, issuedDate) > tolerance) {
      newer.push(m);
    } else {
      compatible.push(m);
    }
  }
  // No report relates to the reading: nothing allows saying another one is « more recent ».
  if (compatible.length === 0)
    return { morceau: pickRetainedReportSegment(segments, context), plusRecent: null } satisfies {
      morceau: M | null;
      plusRecent: NewerUnreadReport | null;
    };
  // Among the recognised ones (otherwise among the compatible ones): the latest date, then the most complete, then the first.
  const segment = identified.length
    ? pickRetainedReportSegment(identified, context)
    : pickRetainedReportSegment(compatible, context);
  const mostRecent = [...newer].sort((a, b) =>
    (b.faits?.datesImprimees?.etabliLe ?? "").localeCompare(a.faits?.datesImprimees?.etabliLe ?? "")
  )[0];
  let newerReport: NewerUnreadReport | null = null;
  if (mostRecent && mostRecent !== segment) {
    // The more recent report is judged on its own facts: if it is incomplete, it is requested.
    const verdict = assessReportCompleteness({ ...context, morceau: mostRecent, validation: null });
    newerReport = {
      nomFichier: context.nomFichier,
      morceau: mostRecent.nomFichier,
      page: mostRecent.pageTitre ?? mostRecent.faits?.pageTitre ?? mostRecent.debut ?? null,
      etabliLe: mostRecent.faits!.datesImprimees!.etabliLe!,
      valableJusquAu: mostRecent.faits?.datesImprimees?.valableJusquAu ?? null,
      completude: verdict.etat,
      constat: verdict.constat,
      texteBailleur: verdict.texteBailleur,
      lignesBailleur: verdict.lignesBailleur,
    };
  }
  return { morceau: segment, plusRecent: newerReport } satisfies { morceau: M | null; plusRecent: NewerUnreadReport | null };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 6. Several documents carry the same report: the line's verdict
 * ═══════════════════════════════════════════════════════════════════════════ */

export type DocumentReportCompleteness = {
  documentId: string;
  nomFichier: string;
  /**
   * The fingerprint of the document's CONTENT (computed by the API on the
   * bytes, returned with the reading): two documents with the same
   * fingerprint are the same file, whatever their slots and names. Absent on
   * an older reading: nothing is then deduplicated.
   */
  empreinte?: string | null;
  completude: ReportCompleteness;
};

export type AggregatedReportCompleteness = {
  /** The line's verdict, and the document it comes from. */
  completude: ReportCompleteness;
  documentId: string;
  nomFichier: string;
  /** The other documents carrying this report, and what each is worth. */
  autresPieces: Array<{
    documentId: string;
    nomFichier: string;
    completude: ReportCompletenessStatus;
    motifCompletude: string | null;
  }>;
  /** One watch note per other document that is incomplete, empty or reduced to a summary. */
  surveillances: string[];
};

const COMPLETE_STATUSES: ReadonlySet<ReportCompletenessStatus> = new Set([
  "complet",
  "complet_par_rubriques",
  "verifie_par_la_gestionnaire",
]);
const REQUESTED_STATUSES: ReadonlySet<ReportCompletenessStatus> = new Set(["incomplet", "vide", "synthese_seule"]);

/** True for a status that is requested from the owner. */
export function mustRequestReportFromOwner(status: ReportCompletenessStatus | null | undefined) {
  return status ? REQUESTED_STATUSES.has(status) : false;
}

/**
 * ⚠⚠ THE VERDICT OF A LINE WHEN SEVERAL DOCUMENTS CARRY THE SAME REPORT
 * (design of 14/09/2026, section 5.2).
 *
 * If at least one document carries the complete report (or verified by the
 * manager), the line is complete, its origin is that document, and each other
 * document that is incomplete, empty or reduced to a summary gives a WATCH
 * note. The line is « incomplete », « empty » or « summary only » only if ALL
 * the documents carrying this report are: this prevents requesting from the
 * owner a complete report filed under another slot while a summary is filed
 * under this one. In between (a document to check or not checked next to an
 * incomplete one), nothing is requested: we do not know.
 *
 * ⚠⚠ ON EQUAL RANK, THE PREFERRED DOCUMENT WINS (decision 23 of the scope,
 * eighth review round): `preferee` is the document of the most serious
 * reading, the one whose card carries the finding, « Ouvrir ce rapport seul »
 * and « Ouvrir le dossier complet ». Without this tie-break, two different
 * files both complete (6312: amiante.pdf and dpe_file.pdf) gave a card that
 * opened one and said « pages x à y de l'autre »; the pages line, the
 * document validated by the manager and the printed date came from the first
 * in the registry, the finding from the other (rule 16: every displayed value
 * carries ITS origin). Rank always comes first: a validated or complete
 * document under another slot still beats an incomplete one, preferred or not.
 */
export function aggregateReportCompleteness(
  byDocument: ReadonlyArray<DocumentReportCompleteness>,
  preferred: string | null = null
) {
  /** A document's rank, then the preferred one first; the sort is stable: registry order breaks remaining ties. */
  const byRank = (a: DocumentReportCompleteness, b: DocumentReportCompleteness) =>
    STATUS_RANK[a.completude.etat] - STATUS_RANK[b.completude.etat] ||
    Number(b.documentId === preferred) - Number(a.documentId === preferred);
  /**
   * ⚠ THE SAME FILE FILED UNDER SEVERAL SLOTS IS ONE DOCUMENT (6520: several
   * slots, one file; 6029: the same file under several slots, under as many
   * different NAMES). Judging it once per slot made one attention item per
   * slot for a single unfilled template.
   *
   * ⚠⚠ THE SAME FILE IS RECOGNISED BY ITS CONTENT, NEVER BY ITS NAME (the agency's
   * rules 20 and 21: a file name is not information, never a substitution
   * criterion). Deduplicating on the name, as in the first round, ignored the
   * second of two different documents with the same name: a short DPE
   * extract under « dpe » and the complete file under « amiante », both
   * « diagnostics.pdf », made the owner be asked for a DPE they had supplied
   * complete. The content fingerprint (computed by the API on the bytes) is
   * authoritative; without a fingerprint (older reading), nothing is
   * deduplicated: several attention items are better than a complete report
   * requested.
   */
  /**
   * ⚠ ON EQUAL FINGERPRINT, THE DOCUMENT VALIDATED BY THE MANAGER IS THE ONE
   * KEPT (review of 14/09/2026, third round): the validation holds for one
   * document (`diagCompletude#<code>#<documentId>`), and « Oublier et
   * relire » on a slot changes the registry order; keeping the first one
   * brought back « empty » and the request on a report the manager had
   * checked under another slot of the same file.
   */
  const byFingerprint = new Map<string, DocumentReportCompleteness>();
  const documents: DocumentReportCompleteness[] = [];
  for (const p of byDocument) {
    if (!p.empreinte) {
      documents.push(p);
      continue;
    }
    const existing = byFingerprint.get(p.empreinte);
    if (!existing) {
      byFingerprint.set(p.empreinte, p);
      documents.push(p);
    } else if (byRank(p, existing) < 0) {
      documents[documents.indexOf(existing)] = p;
      byFingerprint.set(p.empreinte, p);
    }
  }
  if (documents.length === 0) return null satisfies AggregatedReportCompleteness | null;
  const completeOnes = documents.filter((p) => COMPLETE_STATUSES.has(p.completude.etat));
  const requested = documents.filter((p) => REQUESTED_STATUSES.has(p.completude.etat));
  let retained: DocumentReportCompleteness;
  if (completeOnes.length) {
    retained = [...completeOnes].sort(byRank)[0]!;
  } else if (requested.length === documents.length) {
    retained = [...documents].sort(byRank)[0]!;
  } else {
    // Mixed: a document to check or not checked may carry the whole report.
    retained = [...documents].filter((p) => !REQUESTED_STATUSES.has(p.completude.etat)).sort(byRank)[0]!;
  }
  const others = documents.filter((p) => p !== retained);
  const retainedComplete = COMPLETE_STATUSES.has(retained.completude.etat);
  const retainedRequested = REQUESTED_STATUSES.has(retained.completude.etat);

  /**
   * ⚠ THE LINE'S TEXT IS COMPLETED HERE, where all documents are visible:
   * « Aucune autre pièce du dossier ne porte ce rapport » is only written for
   * a summary alone when it is true (no other document, or only other
   * summaries).
   */
  let completeness = retained.completude;
  if (retained.completude.etat === "synthese_seule" && retained.completude.constat) {
    const onlySummaries = others.every((p) => p.completude.etat === "synthese_seule");
    if (onlySummaries) {
      const finding = `${retained.completude.constat} Aucune autre pièce du dossier ne porte ce rapport.`;
      completeness = {
        ...retained.completude,
        constat: finding,
        texte: retained.completude.geste ? `${finding} ${retained.completude.geste}` : finding,
      };
    }
  }

  /**
   * ⚠ THE OTHER REQUESTABLE DOCUMENTS ARE FLAGGED WITHOUT ORDERING A REQUEST:
   * their finding alone, never the action, followed by what holds for the
   * line. When the retained document is complete, it is said: « le rapport
   * complet est dans X, rien n'est réclamé » (the old text said the opposite
   * of the line's verdict). When the line itself is requested, the finding is
   * enough: the action is the line's.
   */
  const nextStep = retainedComplete
    ? ` Le rapport complet est dans ${retained.nomFichier} : rien n'est réclamé.`
    : retainedRequested
      ? ""
      : ` Rien n'est réclamé tant que ${retained.nomFichier} n'a pas été vérifié.`;
  const watchNotes = others
    .filter((p) => REQUESTED_STATUSES.has(p.completude.etat) && (p.completude.constat || p.completude.texte))
    .map(
      (p) => `Une autre pièce du dossier porte ce rapport incomplet : ${p.completude.constat ?? p.completude.texte}${nextStep}`
    );

  return {
    completude: completeness,
    documentId: retained.documentId,
    nomFichier: retained.nomFichier,
    autresPieces: others.map((p) => ({
      documentId: p.documentId,
      nomFichier: p.nomFichier,
      completude: p.completude.etat,
      motifCompletude: p.completude.texte,
    })),
    surveillances: watchNotes,
  } satisfies AggregatedReportCompleteness | null;
}
