import { DIAG_META, EQUIPMENT_META } from "../owner-file/owner-file-metadata";
import {
  dpeClassRentalAlerts,
  computeDpeClass,
  isValidDpeClass,
  ghgEmissionsContradictionMessage,
  diagnosticRequirements,
  isGhgScaleContradictory,
  dpeClassMismatchMessage,
  formatFrenchDay,
  observedSubstancePresence,
  assessDiagnosticValidity,
  type DiagnosticPropertyContext,
  type DiagnosticCode,
  type DiagnosticRequirement,
  type PrintedValidityEnd,
  type ValidityEndOrigin,
  type DiagnosticValidityVerdict,
} from "./diagnostic-requirements-and-validity";
import {
  aggregateReportCompleteness,
  assessReportCompleteness,
  mustRequestReportFromOwner,
  isReportSplitVerifiable,
  diagnosticTypeLabel,
  pickSegmentMatchingReading,
  pickRetainedReportSegment,
  formatReportPageSpan,
  reportCompletenessValidationFromInputs,
  type DocumentReportSplit,
  type ReportCompletenessStatus,
  type ReportCompletenessSeverity,
  type ReportSegmentForCompleteness,
  type ReportCompletenessOrigin,
  type NewerUnreadReport,
  type ReportCompletenessManagerInputs,
  VERIFIABLE_REPORT_SPLIT_VERSION,
} from "./diagnostic-report-completeness";
import type { DetectedDiagnostic, ExtractedDiagnostics } from "../documents/extracted-document-types";
import type { EquipmentKey } from "../owner-file/owner-file-types";
import { findEquipmentInDocuments } from "../equipment/equipment-from-documents";
import { readingsOfKind, type DocumentReadingRegistry } from "../documents/document-reading-registry";

/**
 * THE DIAGNOSTICS SCREEN: what each report FINDS, and what it flags.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS FILE (the agency's request of 31/08/2026)
 *
 * « Tu dois highlighter plus fort les points problématiques, notamment les DPE
 * périmés. Je propose d'établir un écran intermédiaire dédié aux diagnostics, de
 * même que tu dois t'en servir pour remplir les équipements du bien. » Puis :
 * « pas que les périmés, aussi les constats de chaque diag, avec les pb
 * signalés ».
 *
 * Until now, the GP module knew all this but did not show it: the
 * validity verdicts went into the general alert list, drowned
 * between a RIB and an address, and the findings themselves (degraded asbestos,
 * lead found, electrical anomalies) appeared NOWHERE. A report
 * read whose content is not displayed is as good as not read.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THREE CORE RULES
 *
 * ⚠ WE STATE, WE DO NOT DECIDE. An expired diagnostic, degraded asbestos or
 * a class G make nothing disappear: they are shown, with their reason, and
 * the property manager decides.
 *
 * ⚠ A MISSING DIAGNOSTIC IS STATED TOO. The silence of a missing report
 * looks too much like a report that is fine.
 *
 * ⚠ EACH LINE CARRIES ITS ORIGIN: the document the finding comes from is
 * named, so it can be opened and checked.
 */

/** The severity of a flagged point. It drives the colour, never the reverse. */
export type DiagnosticSeverity =
  /** Forbidden or impossible as is: the letting cannot go ahead like this. */
  | "bloquant"
  /** An action is expected: redo the diagnostic, treat, measure. */
  | "alerte"
  /** To know and to monitor, with no immediate action. */
  | "surveillance";

export type DiagnosticIssue = {
  gravite: DiagnosticSeverity;
  texte: string;
  /**
   * What the point is about: the completeness verdict (and what comes with it),
   * what the REPORT finds, or the end date. The screen uses it to attach the
   * disagreement between two readings to the report's first point, never to
   * the completeness box (the agency's order of 02/09/2026: the disagreement is
   * attached TO the problem it comments on). Absent on points older than this
   * rule: they belong to the report.
   */
  sujet?: "completude" | "rapport" | "date";
};

export type DiagnosticValidityStatus = "valide" | "perime" | "inconnue";

export type DiagnosticRow = {
  code: DiagnosticCode;
  libelle: string;
  /** Required for THIS letting, according to the rules. */
  exige: boolean;
  statut: DiagnosticRequirement["statut"];
  /** Why it is required, or why it is not. */
  motifExigence: string;
  /** A piece of data is missing to settle the requirement (construction year...). */
  aConfirmer: boolean;
  /** Is the report in the file? */
  present: boolean;
  dateRealisation: string | null;
  validite: DiagnosticValidityStatus | null;
  motifValidite: string | null;
  /**
   * ⚠⚠ THE VALIDITY REASON FOR THE OWNER (decision 11 of 14/09/2026): the
   * same verdict, without the origin of the date or the calculation note,
   * which are written for the property manager. It is what the expired rail
   * copies into the email. Null when `motifValidite` is.
   */
  motifValiditeBailleur: string | null;
  /**
   * ⚠⚠ THE KEPT END DATE (YYYY-MM-DD), ONLY ONE PER CARD, with its origin:
   * printed on the report (text layer, authoritative), read on the report by
   * the reading and confirmed by the calculation (decision 10), or computed
   * from the completion date (fallback). The agency's go-ahead of 14/09/2026: the
   * 6587 prints its end date and the screen said the next day. Null when no date
   * can be computed (negative lead, surface, ENSA) or when the report is void
   * by law.
   */
  finValidite: string | null;
  origineFinValidite: ValidityEndOrigin | null;
  /**
   * True when the printed date was SEARCHED for on the split report (even
   * without finding it); false when nothing was searched (document read
   * before 14/09/2026, not yet examined). The screen only says "the printed
   * date was not read" if someone tried to read it.
   */
  dateImprimeeCherchee: boolean;
  /**
   * THE FINDING, in plain words: "Absence de plomb", "DPE D, GES B"...
   * It is what the agency wants to see first, before any verdict.
   */
  constat: string | null;
  /** What the report flags, from most to least severe. */
  problemes: DiagnosticIssue[];
  /** Where what is displayed comes from. */
  documentId: string | null;
  nomFichier: string | null;
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE PAGES OF THIS DIAGNOSTIC IN THE GROUPED FILE.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The agency's order, 04/09/2026, repeated: "take every diag you have, read
   * them, and SPLIT THEM DIAG BY DIAG."
   *
   * ⚠ The split already happened at reading time, and was lost before the
   * screen: the DPE and the living area both showed "open
   * amiante_….pdf", that is the whole batch. A property manager
   * checking an energy class must land ON the DPE page, not on the first
   * page of the batch.
   *
   * ⚠ Null when the report was uploaded alone: there is nothing to split.
   */
  pageDebut: number | null;
  pageFin: number | null;
  /**
   * ⚠⚠ THE SPLIT CHUNK OF THIS DIAGNOSTIC, when the file was grouped.
   *
   * The agency's finding, 04/09/2026: "you always open the same one (asbestos)
   * except in asbestos, where you open the DPE!" Each report pointed to the
   * whole file, and the one whose most severe reading came from the other
   * file pointed to that other file. Yet the split already wrote one file per
   * report on the server disk, which nothing opened.
   *
   * Null when the document was not split: the document is then opened as
   * uploaded.
   */
  morceau: { type: string; nomFichier: string } | null;
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ IS THE REPORT COMPLETE? (the agency's order of 14/09/2026)
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * On the 6587, the DPE card pointed to the file's summary (its first pages)
   * and not to the report (much further on): "you absolutely must check the
   * completeness of every diag and raise an alert when a diag is incomplete".
   * The verdict is computed at display time, per document then for the row
   * (`diagnostics-completude.ts`), from the facts the split recorded: it
   * costs nothing and benefits everything already read.
   *
   * Null when the report is not in the file.
   */
  completude: ReportCompletenessStatus | null;
  /** The verdict severity (the domain computes it; the screen only colours it). Null without a report. */
  graviteCompletude: ReportCompletenessSeverity | null;
  /**
   * The DOCUMENT the row's verdict comes from (the one "The report is
   * complete, I checked it" validates). It is the card's (`documentId`) as
   * soon as ranks are equal (decision 23: the card comes from a single
   * document); it only differs when ANOTHER document carries the report in
   * better shape (complete under one box, incomplete under the finding's
   * box): the card's monitoring then names that other document.
   */
  pieceCompletude: { documentId: string; nomFichier: string } | null;
  /** The verdict text for the property manager; null when the report is complete. */
  motifCompletude: string | null;
  /**
   * What is written to the landlord when the report is requested
   * (incomplete, unfilled template, summary only); null otherwise. It becomes
   * the row's `motifExigence` in `manquants`.
   */
  motifBailleur: string | null;
  /** The list lines under the landlord reason ("Pages reçues : x à y sur N"). */
  lignesBailleur: string[];
  /** Where the verdict comes from: the file, the pages, the numbering read, the pages line. */
  origineCompletude: ReportCompletenessOrigin | null;
  /** The other documents of the file that carry this report, and what each is worth. */
  autresPieces: Array<{
    documentId: string;
    nomFichier: string;
    completude: ReportCompletenessStatus;
    motifCompletude: string | null;
  }>;
  /**
   * ⚠ ONE SINGLE LINE TO THE LANDLORD FOR A WHOLE SUMMARY. When the uploaded
   * file is only the summary page, each report it cites is requested (and
   * counted) in `manquants`, but the email writes the request only once: the
   * following rows of the same group carry this flag and are not copied into
   * the message.
   */
  dejaReclameParLaSynthese: boolean;
  /**
   * ⚠ THE FILE CARRIES A REPORT OF THIS TYPE NEWER THAN THE READING (6029: the
   * paid reading describes an old DPE, the file also carries a recent DPE
   * further on, never read). The card says so as monitoring, and an expired
   * report is not requested from the owner as long as this newer one has not
   * been opened or reread: they already provided it.
   */
  rapportPlusRecentNonLu: NewerUnreadReport | null;
  /**
   * ⚠⚠ EXPIRED, BUT A NEWER REPORT IS IN THE FILE (review of 14/09/2026,
   * fourth round). True when the reading describes an expired report AND the
   * file carries a newer report, not requested (complete, or not yet
   * checked) and still valid, that the reading did not read: nothing is
   * requested from the owner (they provided it), and EVERYTHING must say so
   * the same way: the badge ("Périmé, rapport plus récent au dossier" instead
   * of "Périmé, à refaire"), the validity reason (without its instruction),
   * the attention point (monitoring, never "À refaire") and the file check.
   * Before this round, the report sent to the agency ordered to redo what the
   * screen said not to request.
   */
  perimeMaisPlusRecentAuDossier: boolean;
  /**
   * ⚠⚠ WHEN TWO DOCUMENTS OF THE FILE DO NOT SAY THE SAME THING.
   *
   * Seen for real on the 6312: the file carries TWO grouped reports, and they
   * contradict each other. One reads the asbestos as "non dégradé", the other
   * as "dégradé"; one announces a class B DPE, the other class C. Degraded or
   * not degraded means works or mere monitoring.
   *
   * ⚠ WE DO NOT DECIDE. Taking the last stored reading would decide at random
   * from the ordering. Both are shown, with the name of the document each
   * comes from, and the property manager opens the documents.
   *
   * ⚠⚠ THE SAME FILE UNDER TWO BOXES IS ONE DOCUMENT (decision 15 of
   * 14/09/2026, fifth round): two readings carrying the SAME content
   * fingerprint (6963: the same risk statement under two boxes, read twice
   * a few minutes apart with two different summaries) do not contradict each
   * other, they say the same document in other words. The more complete of
   * the two readings is kept, only one document is counted, and nothing is
   * said.
   */
  contradictions: Array<{ constat: string; nomFichier: string }>;
};

export type DiagnosticsSummary = {
  /** All rows, required first, then present, then the rest. */
  lignes: DiagnosticRow[];
  /** The required ones missing from the file. */
  manquants: DiagnosticRow[];
  /** All flagged points, across all diagnostics, worst first. */
  pointsDAttention: Array<DiagnosticIssue & { diagnostic: string; code: DiagnosticCode }>;
  dpe: ExtractedDiagnostics["dpe"];
  /** The dwelling's equipment found in the DPE, with its label. */
  equipements: Array<{ cle: EquipmentKey; libelle: string }>;
  /** How many required ones are in the file. The banner figure. */
  presents: number;
  exiges: number;
  /** True when no report was read: the screen must say so, not stay empty. */
  aucunRapportLu: boolean;
  /**
   * ⚠⚠ THE DOCUMENTS THAT WERE READ AND RETURNED NOTHING.
   *
   * Found by the agency on 01/09/2026: "the ERP is among the documents, why do
   * you show it in yellow?". The risk statement was uploaded and read - the
   * reading returned `{ typeReel: "autre" }` and nothing else. The screen
   * therefore declared it "missing from the file", which is wrong: the
   * document is there, it was paid for, and it is the READING that gave
   * nothing.
   *
   * ⚠ WE DO NOT SAY WHICH ONE IS THE ERP. The file name is not information:
   * only its content would say what it is, and that is exactly what we lack.
   * We say what we know - "these documents returned nothing" - and the
   * property manager opens them.
   *
   * ⚠ A report silent about what it could not read is worse than a failing
   * report: it sends people looking elsewhere for a document already there.
   */
  piecesSansRien: Array<{
    documentId: string;
    nomFichier: string;
    /**
     * ⚠ WHAT THE DOCUMENT IS, as stated by the reading itself, when it could
     * say. The agency's order of 01/09/2026: "say that the document is a
     * Géorisques report and not the usual ERP, the manager will decide".
     */
    description: string | null;
  }>;
};

const SEVERITY_ORDER: Record<DiagnosticSeverity, number> = {
  bloquant: 0,
  alerte: 1,
  surveillance: 2,
};

/** "Material (location)", without empty parentheses. */
function materialLabel(m: { materiau: string; localisation: string | null }) {
  return m.localisation ? `${m.materiau} (${m.localisation})` : m.materiau;
}

/**
 * What a report FLAGS, beyond its validity date.
 *
 * ⚠⚠ THIS IS THE PART THAT DID NOT EXIST. The module read asbestos materials,
 * lead locations and installation conclusions, and displayed none of them:
 * only the expiry date surfaced. A perfectly valid asbestos diagnostic could
 * carry "degraded floor tiles" without anyone seeing it.
 */
/**
 * DOES AN INSTALLATION REPORT'S CONCLUSION ANNOUNCE ANOMALIES?
 *
 * ⚠⚠ WE LOOK FOR THE PHRASING, NEVER THE WORD ALONE. "L'installation NE
 * comporte AUCUNE anomalie" contains the word "anomalie": a plain `includes`
 * would have flagged a defect on perfectly healthy reports, the exact
 * opposite of the need.
 *
 * The two normative sentences are fixed, which is what makes the test safe:
 *  - healthy : "L'installation ne comporte aucune anomalie"
 *  - to act  : "comporte une ou des anomalies pour laquelle ou lesquelles il
 *               est vivement recommandé d'agir"
 */
export function installationConclusionReportsAnomaly(conclusion: string | null | undefined) {
  if (typeof conclusion !== "string" || !conclusion.trim()) return false;
  const t = conclusion.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // Negation wins: a report stating absence announces nothing.
  if (/\b(ne\s+comporte|sans)\s+(aucune?\s+)?anomalie/.test(t)) return false;
  if (/\baucune\s+anomalie/.test(t)) return false;
  return /\banomalies?\b/.test(t) || /\bnon\s+conformites?\b/.test(t);
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE DETAILED DEFECTS, ATTACHED TO THE REPORT THAT FINDS THEM.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 05/09/2026: "here you had to list the defects, all the
 * more since the document does not open on the relevant diag".
 *
 * ⚠ THESE DEFECTS ARE ALREADY READ AND PAID FOR. The 6029 reading carries, at
 * the root of the diagnostics block, an `alertes` array: one line per detailed
 * defect, each naming the installation or the substance it concerns.
 *
 * The screen only showed "Anomalies détectées". Attaching them is a pure
 * calculation: free, and it immediately benefits everything already read.
 *
 * ⚠⚠ ONLY WHAT NAMES ITSELF IS ATTACHED, NEVER BY DEFAULT. `alertes` is
 * GLOBAL to the document, and a grouped document carries several reports:
 * distributing at random would put a plumbing defect under electricity. An
 * alert naming no diagnostic is therefore attached to NONE - it stays at the
 * file level, where it was.
 *
 * ⚠ AND AN ALERT MAY NAME TWO DIAGNOSTICS. We do not try to decide: it
 * appears under both, which is the truth of what the report says.
 */
const DIAGNOSTIC_WORDS: Partial<Record<string, RegExp>> = {
  elec: /electr|prise de terre|mise a la terre|differentiel|conducteur|disjoncteur|tableau|equipotentiel|sous tension/,
  gaz: /\bgaz\b|chaudiere|robinet|combustion|ventilation/,
  plomb: /\bplomb\b|crep/,
  amiante: /amiante|fibrociment|flocage/,
  termites: /termite/,
  merule: /merule/,
};

export function alertsConcerningDiagnostic(type: string, alerts: unknown) {
  const reason = DIAGNOSTIC_WORDS[type];
  if (!reason || !Array.isArray(alerts)) return [];
  return alerts
    .filter((a) => typeof a === "string")
    .filter((a) => a.trim().length > 0)
    .filter((a) => reason.test(a.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()));
}

export function collectDiagnosticIssues(d: DetectedDiagnostic) {
  const out: DiagnosticIssue[] = [];

  // ── Asbestos: the state of conservation drives, not mere presence.
  for (const m of d.materiaux ?? []) {
    if (m.etat === "degrade") {
      out.push({
        gravite: "alerte",
        texte: `Amiante dégradé : ${materialLabel(m)}. Travaux ou mesure d'empoussièrement attendus.`,
      });
    } else if (m.etat === "non_degrade") {
      out.push({
        gravite: "surveillance",
        texte: `Amiante non dégradé : ${materialLabel(m)}. Surveillance périodique.`,
      });
    } else {
      out.push({
        gravite: "surveillance",
        texte: `Amiante, état de conservation non précisé : ${materialLabel(m)}.`,
      });
    }
  }

  // ── Lead: the location is what makes action possible.
  if (d.type === "plomb" && d.presence === true) {
    const where = (d.localisations ?? []).filter(Boolean);
    out.push({
      gravite: "alerte",
      texte: where.length
        ? `Plomb au-dessus du seuil relevé sur : ${where.join(", ")}.`
        : `Plomb au-dessus du seuil relevé, sans localisation précisée dans le rapport.`,
    });
  }

  /**
   * ── Electrical and gas installations: an anomaly is stated, even on a
   * report still within its validity.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ AND THE CONCLUSION MATTERS AS MUCH AS THE BOOLEAN, because the boolean
   * is often EMPTY on these two diagnostics.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The agency's finding, 05/09/2026, in front of the 6029 electrical card: "here
   * you had to list the defects". The card showed "Anomalies détectées" and
   * nothing else.
   *
   * ⚠ MEASURED ON THE KEPT READING: the electrical diagnostic carried
   * `presence: null` and the conclusion "L'installation intérieure
   * d'électricité comporte une ou des anomalies pour laquelle ou lesquelles il
   * est vivement recommandé d'agir afin d'éliminer les dangers qu'elle(s)
   * présente(nt)". The condition only looked at `presence === true`: it never
   * fired, and the most severe report of the file showed no point.
   *
   * `presence` has a clear meaning for asbestos or lead (a material is there
   * or not); for an installation, what is authoritative is the report's
   * NORMATIVE SENTENCE, and it is very recognisable.
   *
   * ⚠ THE TRAP TO AVOID: "ne comporte aucune anomalie" contains the word
   * "anomalie". We therefore look for the affirmative phrasing, never the word
   * alone.
   */
  if ((d.type === "elec" || d.type === "gaz") && (d.presence === true || installationConclusionReportsAnomaly(d.conclusion))) {
    const what = d.type === "elec" ? "électrique" : "gaz";
    out.push({
      gravite: "alerte",
      texte: `Anomalies signalées sur l'installation ${what}${d.conclusion ? ` : ${d.conclusion}` : "."}`,
    });
  }

  // ── Termites and dry rot: never required for a letting, but a found
  // presence is information the landlord must have.
  if ((d.type === "termites" || d.type === "merule") && d.presence === true) {
    out.push({
      gravite: "surveillance",
      texte: `Présence de ${d.type === "termites" ? "termites" : "mérule"} constatée${d.conclusion ? ` : ${d.conclusion}` : "."}`,
    });
  }

  return out.sort((a, b) => SEVERITY_ORDER[a.gravite] - SEVERITY_ORDER[b.gravite]);
}

/**
 * The date verdict, translated into three readable states.
 *
 * ⚠⚠ THE END DATE PRINTED ON THE REPORT IS AUTHORITATIVE (the agency, 14/09/2026),
 * and it comes from the chunk's FACTS (text layer, free), never from the paid
 * reading: `d.validiteAffichee` is passed to flag a gap, not to decide (on the
 * 6587 it carried the diagnostician's certification expiry).
 */
function validityOf(
  d: DetectedDiagnostic,
  today: Date,
  /** null = searched on the report and not read; undefined = no split report, nothing was searched. */
  printedEnd: PrintedValidityEnd | null | undefined,
  /** The document's file, so that the reading gap names it (rule 16). */
  fileName: string | null = null
) {
  const v = assessDiagnosticValidity(
    d.type as DiagnosticCode,
    d.dateRealisation,
    d.conclusion,
    today,
    d.presence ?? null,
    printedEnd,
    d.validiteAffichee ?? null,
    fileName
  );
  return v ? inThreeStates(v) : null;
}

type RowValidity = {
  validite: DiagnosticValidityStatus;
  motif: string | null;
  motifBailleur: string | null;
  fin: string | null;
  origineFin: ValidityEndOrigin | null;
  ecartLecture: string | null;
};

/**
 * The date verdict, translated into three readable states: one single place,
 * for the paid reading (`validiteDe`) as for a report only the split
 * recognised (`ligneDepuisLeDecoupage`), rule 13 bis.
 */
function inThreeStates(v: DiagnosticValidityVerdict) {
  const shared = {
    motif: v.motif ?? null,
    motifBailleur: v.motifBailleur ?? v.motif ?? null,
    fin: v.fin ?? null,
    origineFin: v.origineFin ?? null,
    ecartLecture: v.ecartLecture ?? null,
  };
  if (v.valide === false) return { validite: "perime", ...shared } satisfies RowValidity;
  if (v.valide === null) return { validite: "inconnue", ...shared } satisfies RowValidity;
  return { validite: "valide", ...shared } satisfies RowValidity;
}

/**
 * The printed end date the chunk carries, ready for `verdictValidite`.
 * `undefined` when there is no split report AND nothing was searched
 * (document read before 14/09/2026, not yet examined): the validity reason
 * then stays the former one, without claiming the printed date was
 * searched. `null` when it was searched without being found: no date on the
 * title page, but also on a scan, a summary uploaded alone or a file without
 * markers (the up-to-date split DID search; design, section 6: "the end date
 * of a scan stays computed and the reason says so").
 */
function printedEndOf(chunk: ReportSegmentForCompleteness | null | undefined, split: DocumentReportSplit | null | undefined) {
  if (!chunk?.faits) {
    const version = split?.version;
    const searchedType =
      typeof version === "number" &&
      version >= VERIFIABLE_REPORT_SPLIT_VERSION &&
      (split?.raison === "scanne" || split?.raison === "aucun-marqueur" || split?.raison === "synthese-seule");
    return searchedType ? null : undefined;
  }
  const dateList = chunk.faits.datesImprimees ?? null;
  if (!dateList || !dateList.valableJusquAu) return null;
  return { date: dateList.valableJusquAu, page: dateList.page ?? chunk.pageTitre ?? null } satisfies
    PrintedValidityEnd | null | undefined;
}

/**
 * What is used to compare two readings of the same report.
 *
 * ⚠⚠ TWO DOCUMENTS SAYING THE SAME THING DO NOT CONTRADICT EACH OTHER, even
 * when they word it differently.
 *
 * On the 6312, one document carried `presence: false` without a word of
 * conclusion, the other "il n'a pas été repéré de revêtements contenant du
 * plomb au-delà des seuils" without a boolean. Both stated the absence of
 * lead. By looking only at the boolean, this fingerprint made them
 * different, and the screen asked the property manager to open two reports
 * to decide between two identical findings (found by the agency on 01/09/2026).
 *
 * ⚠ An extra alert is not free: it costs the time of opening two documents,
 * and it teaches people to stop looking at the next ones.
 *
 * The meaning is therefore read by the SAME function as validity
 * (`presenceConstatee`), never by a second rule that would diverge.
 */
function findingFingerprint(d: DetectedDiagnostic) {
  const materials = (d.materiaux ?? [])
    .map((m) => `${m.materiau}|${m.localisation ?? ""}|${m.etat}`)
    .sort()
    .join(";");
  const presence = observedSubstancePresence(d.presence, d.conclusion, d.resume);
  return [
    d.dateRealisation ?? "",
    presence === true ? "presence" : presence === false ? "absence" : "",
    materials,
    (d.localisations ?? []).slice().sort().join(","),
  ].join(" // ");
}

/** The types whose validity depends on dates alone (an unread report can therefore be judged expired). */
const TYPES_WITH_DURATION: ReadonlySet<DiagnosticCode> = new Set<DiagnosticCode>(["dpe", "elec", "gaz", "erp"]);

/**
 * The types whose label does not read as "un {label}": "un Nuisances sonores
 * aériennes (ENSA) plus récent", "un Surface habitable (loi Boutin)" (minor
 * of the eighth round, seen on the real 6029, 6587 and 6718). For them, the
 * sentence says "un rapport « {label} »".
 */
const LABELS_WITHOUT_INDEFINITE_ARTICLE: ReadonlySet<DiagnosticCode> = new Set<DiagnosticCode>(["ensa", "surface", "merule"]);

/** "DPE", "État des risques (ERP)", or "rapport « Nuisances sonores aériennes (ENSA) »": what follows "un". */
function reportName(code: DiagnosticCode, label: string) {
  return LABELS_WITHOUT_INDEFINITE_ARTICLE.has(code) ? `rapport « ${label} »` : label;
}

/**
 * ⚠ A newer report, not read by the reading, only clears the request for the
 * expired one if it is not itself requested (complete, or to check and not
 * checked: we do not know) AND still valid (review of 14/09/2026, third
 * round: the newer 6029 risk statement is complete but itself expired, and
 * the older statement was no longer requested).
 */
function newestCleared(recent: NewerUnreadReport | null) {
  return !!recent && !mustRequestReportFromOwner(recent.completude) && recent.valide !== false;
}

/**
 * The validity reason without its FINAL instruction ("À refaire.", ": à
 * refaire (gratuit sur ...)", "; à faire établir"): when a newer report is in
 * the file, nothing has to be redone, and the reason must not contradict the
 * row; and the email to the owner already carries its own instruction.
 *
 * ⚠⚠ ONLY THE INSTRUCTION ITSELF IS REMOVED, NEVER WHAT FOLLOWS IT (scope
 * decision 17, seventh review round). Cutting "from à refaire to the end"
 * took away the REASON when it is written after the instruction: "Constat
 * plomb périmé depuis le 11/04/2024, à refaire (présence de plomb : 6 ans)"
 * became "Constat plomb périmé depuis le 11/04/2024" in the email, whereas
 * the reason was there before the work. Only the sentence-final instruction
 * goes, with its errial instruction in parentheses; a parenthesis that is
 * not an instruction stays ("à refaire (présence de plomb : 6 ans)" becomes
 * "(présence de plomb : 6 ans)", and "à refaire même si négatif (...)" stays
 * whole).
 */
const FINAL_INSTRUCTION = /\s*(?:[:;,]|\p{Pd})?\s*[àÀ] (?:refaire(?: \(gratuit sur [^)]*\))?|faire établir)\s*\.?\s*$/u;
/** ", à refaire (présence de plomb : 6 ans).": only the instruction goes, the reason in parentheses stays. */
const INSTRUCTION_BEFORE_REASON = /\s*(?:[:;,]|\p{Pd})?\s*[àÀ] refaire(?= \((?!gratuit sur)[^)]*\)\s*\.?\s*$)/u;
function withoutInstruction(reason: string) {
  const cut = reason.replace(FINAL_INSTRUCTION, "").replace(INSTRUCTION_BEFORE_REASON, "");
  return cut.replace(/[\s:;,.\p{Pd}]+$/u, "").trim();
}

/**
 * What a reading brings: the number of filled fields, then the length of
 * what it says. Used to keep "the most complete" of two readings of the
 * same file (decision 15), never to decide between two documents.
 */
function readingRichness(d: DetectedDiagnostic) {
  let fields = 0;
  for (const v of Object.values(d as Record<string, unknown>)) {
    if (v === null || v === undefined || v === "") continue;
    if (Array.isArray(v) && v.length === 0) continue;
    fields += 1;
  }
  return fields * 10_000 + (d.resume ?? "").length + (d.conclusion ?? "").length;
}

/** The problems a reading brings: the normative finding, then the detailed defects (`alertes`). */
function readingIssues(t: { info: DetectedDiagnostic; alertes?: string[] }) {
  return [
    ...collectDiagnosticIssues(t.info).map((p) => ({ ...p, sujet: "rapport" as const })),
    ...(t.alertes ?? []).map((text) => ({ gravite: "alerte" as const, texte: text, sujet: "rapport" as const })),
  ];
}

/**
 * The severity of a reading: that of its FIRST problem, the normative
 * finding (0 = blocking, 1 = alert, 2 = monitoring), 9 without problem. The
 * former rule, unchanged: on the 6312, "Amiante dégradé" (the finding) wins
 * over "Amiante non dégradé" followed by a detailed defect.
 */
function readingSeverity(issues: ReadonlyArray<DiagnosticIssue>) {
  return SEVERITY_ORDER[issues[0]?.gravite ?? "surveillance"] ?? 9;
}

/** The same text only once (the same defects read twice say the same thing). */
function deduplicated(issues: ReadonlyArray<DiagnosticIssue>) {
  const seen = new Set<string>();
  const out: DiagnosticIssue[] = [];
  for (const p of issues) {
    const key = p.texte.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/**
 * ⚠⚠ ONE READING PER FILE (decision 15 of 14/09/2026): readings carrying the
 * same content fingerprint are those of one file uploaded under several
 * boxes; only one is kept for the card. A reading without fingerprint (from
 * before 14/09) is never merged with another.
 *
 * ⚠⚠ BUT NOTHING PAID FOR IS SILENCED (sixth review round, 14/09/2026): the
 * same 6029 file, read under several boxes, carried under the DPE box an
 * alert the other readings did not carry; by keeping the "most complete"
 * reading (the one filling the most fields, under the electrical box), this
 * alert vanished from the card and the attention points without anything
 * saying what had been discarded (report, never decide). Two rules, in this
 * order:
 *   - the kept reading is first the most SEVERE (the former rule: the
 *     finding, the date and the presence come from it, and its problems go
 *     with its finding), at equal severity the most complete, at a tie the
 *     first of the registry;
 *   - the problems of the discarded readings of the same file (normative
 *     finding and detailed defects) are JOINED to the kept reading, without
 *     duplicate text: what several readings read and paid for is seen once
 *     per different wording, never zero.
 * Returns, with each kept reading, the full list of its problems.
 */
function oneReadingPerFile<T extends { info: DetectedDiagnostic; empreinte?: string | null; alertes?: string[] }>(
  found: ReadonlyArray<T>
) {
  const byFingerprint = new Map<string, number>();
  const keptItems: Array<T & { problemes: DiagnosticIssue[] }> = [];
  for (const t of found) {
    const issues = readingIssues(t);
    if (!t.empreinte) {
      keptItems.push({ ...t, problemes: issues });
      continue;
    }
    const index = byFingerprint.get(t.empreinte);
    if (index === undefined) {
      byFingerprint.set(t.empreinte, keptItems.length);
      keptItems.push({ ...t, problemes: issues });
      continue;
    }
    const already = keptItems[index];
    const mostSevere = readingSeverity(issues) - readingSeverity(already.problemes);
    const replaced = mostSevere < 0 || (mostSevere === 0 && readingRichness(t.info) > readingRichness(already.info));
    // The kept reading keeps its problems first; the other's follow, without duplicates.
    keptItems[index] = replaced
      ? { ...t, problemes: deduplicated([...issues, ...already.problemes]) }
      : { ...already, problemes: deduplicated([...already.problemes, ...issues]) };
  }
  return keptItems;
}

/** A screen row, built from ALL readings of the same diagnostic. */
function rowOf(
  code: DiagnosticCode,
  found: Array<{
    info: DetectedDiagnostic;
    documentId: string;
    nomFichier: string;
    /** The document's content fingerprint (returned by the API); absent on an older reading. */
    empreinte?: string | null;
    morceau?: ReportSegmentForCompleteness | null;
    /** What the split says about the whole document (`champs.decoupe`); absent = not yet checked. */
    decoupe?: DocumentReportSplit | null;
    /** The nature under which the reading filed the document: only a "diagnostic" document is split. */
    nature?: string | null;
    /** A report of this type, in the same document, newer than this reading and never read. */
    plusRecent?: NewerUnreadReport | null;
    /** The report's detailed defects, already attached to THIS diagnostic. */
    alertes?: string[];
  }>,
  today: Date,
  requirement: {
    exige: boolean;
    statut: DiagnosticRequirement["statut"];
    motifExigence: string;
    aConfirmer: boolean;
  },
  /**
   * The property manager's entries: "Le rapport est complet, je l'ai vérifié"
   * is read PER DOCUMENT (key `diagCompletude#<code>#<documentId>`), never for
   * the whole type.
   */
  entries: ReportCompletenessManagerInputs | null = null
) {
  const base: DiagnosticRow = {
    code,
    libelle: diagnosticTypeLabel(code),
    exige: requirement.exige,
    statut: requirement.statut,
    motifExigence: requirement.motifExigence,
    aConfirmer: requirement.aConfirmer,
    present: found.length > 0,
    dateRealisation: null,
    validite: null,
    motifValidite: null,
    motifValiditeBailleur: null,
    finValidite: null,
    origineFinValidite: null,
    dateImprimeeCherchee: false,
    constat: null,
    problemes: [],
    documentId: null,
    nomFichier: null,
    pageDebut: null,
    pageFin: null,
    morceau: null,
    completude: null,
    graviteCompletude: null,
    pieceCompletude: null,
    motifCompletude: null,
    motifBailleur: null,
    lignesBailleur: [],
    origineCompletude: null,
    autresPieces: [],
    dejaReclameParLaSynthese: false,
    rapportPlusRecentNonLu: null,
    perimeMaisPlusRecentAuDossier: false,
    contradictions: [],
  };
  /**
   * ⚠⚠ THE SAME FILE UNDER TWO BOXES IS ONE DOCUMENT (decision 15 of
   * 14/09/2026): the 6963 carries the same risk statement under "crep" and
   * "état des risques", read twice by the engine with two summaries saying
   * the same thing in other words, and the screen alerted "two readings of
   * the file do not say the same thing". At equal fingerprint, only the most
   * complete reading is kept; completeness verdicts are still computed per
   * box (`parPiece`), so that a validation made under one holds for all.
   */
  const readings = oneReadingPerFile(found);
  if (readings.length === 0) return base;

  // ⚠⚠ THE MOST SEVERE READING IS AUTHORITATIVE FOR DISPLAY, never the last
  // stored one. On the 6312, one report says the asbestos is "non dégradé"
  // and the other "dégradé": showing the reassuring one and hiding the other
  // would decide there are no works. The most severe is shown, AND the
  // contradiction.
  /**
   * The problems of each reading are already joined by `uneLectureParFichier`
   * (including those of discarded readings of the same file); here the files
   * are sorted among themselves, from most to least severe (stable sort).
   *
   * ⚠⚠ THE CARD COMES FROM A SINGLE DOCUMENT (scope decision 23, eighth review
   * round). The finding, "Ouvrir ce rapport seul", "Ouvrir le dossier
   * complet", the date, the validity, the pages line and the document that
   * "Le rapport est complet, je l'ai vérifié" validates come from the SAME
   * document: the one of the most severe reading. Before, the pages line and
   * the printed date came from the registry's first document while the
   * finding and the buttons opened the other file (6312: "pages x à y de
   * amiante_...pdf" on a card opening dpe_file_...pdf). Two steps:
   *   1. the most severe first (at equal severity, the registry's first);
   *   2. the completeness verdict keeps its document at equal rank (see
   *      `agregerCompletude`); and if the verdict comes from another document
   *      (the only complete one), then, at EQUAL severity only, that
   *      document's reading makes the card. A more severe reading in an
   *      incomplete document keeps the card: report, never decide; the
   *      monitoring then names the document carrying the complete report.
   */
  const bySeverity = [...readings].sort((a, b) => readingSeverity(a.problemes) - readingSeverity(b.problemes));
  const mostSevere = bySeverity[0];

  /**
   * ⚠⚠ THE COMPLETENESS VERDICT, PER DOCUMENT THEN FOR THE ROW. One document =
   * one verdict, whatever the number of readings it carries for this type;
   * then the rule of section 5.2: one complete document is enough for the
   * row, and the others are flagged. This prevents requesting from the
   * landlord a complete report uploaded under another box while a summary is
   * uploaded under this one (6587: several reports in one file, a summary
   * citing them all).
   */
  const byDocument = new Map<
    string,
    {
      documentId: string;
      nomFichier: string;
      empreinte: string | null;
      morceau: ReportSegmentForCompleteness | null;
      decoupe: DocumentReportSplit | null;
      nature: string | null;
    }
  >();
  for (const t of found) {
    if (!byDocument.has(t.documentId)) {
      byDocument.set(t.documentId, {
        documentId: t.documentId,
        nomFichier: t.nomFichier,
        empreinte: t.empreinte ?? null,
        morceau: t.morceau ?? null,
        decoupe: t.decoupe ?? null,
        nature: t.nature ?? null,
      });
    }
  }
  const aggregated = aggregateReportCompleteness(
    [...byDocument.values()].map((p) => ({
      documentId: p.documentId,
      nomFichier: p.nomFichier,
      empreinte: p.empreinte,
      completude: assessReportCompleteness({
        code,
        libelle: base.libelle,
        nomFichier: p.nomFichier,
        morceau: p.morceau,
        decoupe: p.decoupe,
        natureDeLaPiece: p.nature,
        // ⚠ The validation holds for THIS document: a document uploaded later is judged on its facts.
        validation: reportCompletenessValidationFromInputs(entries, code, p.documentId),
      }),
    })),
    mostSevere.documentId
  );
  const completeness = aggregated?.completude ?? null;
  const completenessDocument = aggregated ? (byDocument.get(aggregated.documentId) ?? null) : null;
  /**
   * The reading that makes the card (see above): the most severe; at equal
   * severity, the one of the document the verdict comes from.
   */
  const sameSeverity = (t: (typeof readings)[number]) => readingSeverity(t.problemes) === readingSeverity(mostSevere.problemes);
  const kept =
    bySeverity.find(
      (t) =>
        sameSeverity(t) &&
        (t.documentId === aggregated?.documentId || (!!t.empreinte && t.empreinte === completenessDocument?.empreinte))
    ) ?? mostSevere;
  /**
   * ⚠⚠ THE KEPT READING COMES FROM A BOX OF THE SAME FILE WHOSE INDEX IS NOT
   * UP TO DATE (ninth review round, 15/09/2026, real 6963: the same risk
   * statement under "crep" and "état des risques", same fingerprint, split
   * under the first box only). The reading kept by fingerprint was the one of
   * the box WITHOUT index: the card named and opened
   * etat_risques_pollutions_...pdf, did not offer "Ouvrir ce rapport seul" (no
   * chunk on that side) and its pages line said "pages 1 à N de
   * crep_...pdf": two file names on one card, the gesture of opening the
   * report alone lost (gap with decision 23). This state occurs at every
   * opening, between the already split box and its twin not yet returned,
   * and lastingly when writing the index copied from the twin fails (disk
   * full on 13/09).
   *
   * It is the SAME file: the finding, the completion date and the problems
   * stay those of the kept reading; but the chunk, the pages, the name and
   * the box of the card come from the box whose index is up to date (the
   * verdict's), so that only one name is on the card and the report alone
   * opens. Never across two different files (different fingerprints): the
   * card borrows nothing from another file.
   */
  const twinWithoutIndex =
    !!completenessDocument &&
    kept.documentId !== completenessDocument.documentId &&
    !!kept.empreinte &&
    kept.empreinte === completenessDocument.empreinte &&
    (!kept.morceau || !isReportSplitVerifiable(kept.decoupe));
  /** The document the card's name, box, chunk and pages come from. */
  const map = twinWithoutIndex
    ? {
        documentId: completenessDocument.documentId,
        nomFichier: completenessDocument.nomFichier,
        morceau: completenessDocument.morceau,
        decoupe: completenessDocument.decoupe,
      }
    : { documentId: kept.documentId, nomFichier: kept.nomFichier, morceau: kept.morceau ?? null, decoupe: kept.decoupe ?? null };
  /**
   * ⚠ THE VERDICT COMES BEFORE WHAT THE REPORT SAYS: an incomplete report is
   * not a report, and its findings are read with that reservation. The text
   * goes first among the problems OF ITS SEVERITY (an "incomplete report"
   * alert comes before the report's findings; a "not yet checked" monitoring
   * does not go ahead of degraded asbestos), followed by the other documents
   * carrying the same report in worse shape.
   */
  const completenessIssues: DiagnosticIssue[] = [];
  if (completeness && completeness.gravite !== "aucune" && completeness.texte) {
    completenessIssues.push({ gravite: completeness.gravite, texte: completeness.texte, sujet: "completude" });
  }
  for (const text of aggregated?.surveillances ?? []) {
    completenessIssues.push({ gravite: "surveillance", texte: text, sujet: "completude" });
  }
  // What accompanies the verdict without changing it (a DPE titled without "logement").
  for (const text of completeness?.mentions ?? []) {
    completenessIssues.push({ gravite: "surveillance", texte: text, sujet: "completude" });
  }
  /**
   * ⚠ THE NOTE OF A COMPLETE REPORT (whole numbering, an unrecognised
   * section) DOES NOT GO INTO THE PROBLEMS (scope decision 18, seventh review
   * round; design, section 5.3: "COMPLETE: no badge, no mention in the
   * problems"). The fifth round pushed it there as monitoring, without file
   * or pages (rule 16: every displayed value carries its origin), all the way
   * into the report sent to the agency. It stays in the fact
   * (`Completude.note`), readable by a test bench, not by the property
   * manager.
   */
  /**
   * ⚠ THE FILE CARRIES A NEWER REPORT THAT THE READING DID NOT READ (6029,
   * a recent DPE further in the file behind a reading of an old DPE): the card says so,
   * with the page to open, and does not display that report's pages as if it
   * were the one it describes.
   *
   * ⚠⚠ AND THIS NEWER REPORT IS JUDGED ON ITS FACTS (second round): if it is
   * itself incomplete or empty, the card says so and it is the one requested;
   * if it is complete, nothing is requested; if it could not be checked,
   * nothing is requested until confirmed.
   */
  /**
   * ⚠⚠ THE END DATE COMES FROM THE REPORT WHEN IT PRINTS IT (the agency,
   * 14/09/2026). The card document's chunk carries, in its facts, the date
   * read on the title page; the paid reading only brings `validiteAffichee`,
   * which is never authoritative and whose gap is flagged. The date and the
   * validity are computed on the reading that makes the card (decision 23:
   * the same document as the finding, the displayed completion date and the
   * buttons), never again on the registry's first. The chunk is the card's
   * (the same file, under the box whose index is up to date, see
   * `jumelleSansIndex`).
   */
  const printedEnd = printedEndOf(map.morceau, map.decoupe);
  /**
   * ⚠⚠ AN "EMPTY" REPORT OR ONE REDUCED TO A SUMMARY HAS NO VALIDITY
   * (decision 14 of 14/09/2026): on the 6520, the electrical card said
   * "Modèle non rempli" and, right next to it, "En cours de validité" with an
   * end date computed from a date read on the file's summary. There is no
   * report to date; no badge, no end date.
   */
  const withoutReportToDate = completeness?.etat === "vide" || completeness?.etat === "synthese_seule";
  const v = withoutReportToDate ? null : validityOf(kept.info, today, printedEnd, map.nomFichier);
  const dateIssues: DiagnosticIssue[] = v?.ecartLecture
    ? [{ gravite: "surveillance", texte: v.ecartLecture, sujet: "date" }]
    : [];

  const readingWithNewer = readings.find((t) => t.plusRecent) ?? null;
  /**
   * ⚠ THE SAME FILE UNDER SEVERAL BOXES CARRIES SEVERAL NAMES (6029: several
   * boxes, as many names for a single PDF, sixth round). The pages line names
   * the document kept for completeness; the mention "also carries a newer
   * report" came from the kept reading, under another box: two names for the
   * same file on one card. At equal fingerprint, the name of the pages
   * line's document speaks.
   */
  const sameFileAsCompleteness =
    !!readingWithNewer?.empreinte &&
    !!completenessDocument?.empreinte &&
    readingWithNewer.empreinte === completenessDocument.empreinte;
  const findNewer: NewerUnreadReport | null = readingWithNewer?.plusRecent
    ? sameFileAsCompleteness && completenessDocument
      ? { ...readingWithNewer.plusRecent, nomFichier: completenessDocument.nomFichier }
      : readingWithNewer.plusRecent
    : null;
  let newest: NewerUnreadReport | null = null;
  /** "le fichier F porte un DPE plus récent (page P, établi le ...) que la lecture n'a pas lu : ... rien n'est réclamé". */
  let newerMention: string | null = null;
  if (findNewer) {
    /**
     * ⚠⚠ THE NEWER REPORT IS JUDGED ON ITS VALIDITY TOO (review of
     * 14/09/2026, third round, file 6029): the newer risk statement is
     * complete, but a risk statement lasts six months and that one had expired
     * too. It therefore does not clear the request for the older statement
     * read by the engine: an expired report is not a
     * report. The same judge as for the row (`verdictValidite`), with the end
     * date this report prints. Only types whose duration depends on dates
     * alone are judged (DPE, electrical and gas statements, risk statement):
     * for a lead report or an asbestos survey, the duration depends on the
     * found presence, which this unread report does not state; its validity
     * stays unknown.
     */
    const newerValidity = TYPES_WITH_DURATION.has(code)
      ? assessDiagnosticValidity(code, findNewer.etabliLe, null, today, null, {
          date: findNewer.valableJusquAu,
          page: findNewer.page,
        })
      : null;
    newest = {
      ...findNewer,
      valide: newerValidity?.valide ?? null,
      motifValidite: newerValidity?.motif ?? null,
      motifValiditeBailleur: newerValidity?.motifBailleur ?? null,
    };
    const open =
      `${newest.page ? ` (page ${newest.page}, ` : " ("}établi le ${formatFrenchDay(newest.etabliLe) ?? newest.etabliLe}` +
      `${newest.valableJusquAu ? `, valable jusqu'au ${formatFrenchDay(newest.valableJusquAu) ?? newest.valableJusquAu}` : ""})`;
    const head = `Le fichier ${newest.nomFichier} porte aussi un ${reportName(code, base.libelle)} plus récent${open} que la lecture n'a pas lu`;
    const requested = mustRequestReportFromOwner(newest.completude);
    const complete = newest.completude === "complet" || newest.completude === "complet_par_rubriques";
    const expired = newest.valide === false;
    // The newer incomplete or expired report is only requested if the one the reading describes is
    // expired: as long as a valid report is in the file, nothing is requested, but the card says so.
    const requestedFromLandlord = (requested || expired) && v?.validite === "perime";
    if (newestCleared(newest)) {
      newerMention =
        `le fichier ${newest.nomFichier} porte un ${reportName(code, base.libelle)} plus récent${open} que la lecture n'a pas lu : ` +
        `ouvrez-le ou relisez la pièce ; rien n'est réclamé au propriétaire` +
        `${complete ? "" : " tant que ce n'est pas confirmé"}.`;
    }
    completenessIssues.push({
      gravite: requestedFromLandlord ? "alerte" : "surveillance",
      sujet: "completude",
      texte: requested
        ? `${head}, et il n'est pas complet non plus : ${newest.constat ?? ""} Ouvrez-le, ou relisez la pièce` +
          (requestedFromLandlord
            ? ` ; c'est ce rapport qui est réclamé au propriétaire.`
            : ` ; rien n'est réclamé au propriétaire tant que le rapport lu reste valable.`)
        : expired
          ? // ⚠ The short reason, without its instruction or nested parenthesis (decision 11): the sentence already says what is requested.
            `${head}, mais il est lui aussi périmé : ${withoutInstruction(newest.motifValiditeBailleur ?? newest.motifValidite ?? "plus valable")}. ` +
            `Ouvrez-le, ou relisez la pièce` +
            (requestedFromLandlord
              ? ` ; c'est un nouveau rapport qui est réclamé au propriétaire.`
              : ` ; rien n'est réclamé au propriétaire tant que le rapport lu reste valable.`)
          : complete
            ? `${head} : ouvrez-le, ou relisez la pièce. Rien n'est réclamé au propriétaire pour ce rapport.`
            : `${head}, et il n'a pas pu être vérifié en entier${newest.constat ? ` : ${newest.constat}` : "."} ` +
              `Ouvrez-le, ou relisez la pièce ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé.`,
    });
  }
  /**
   * ⚠⚠ THE NORMATIVE FINDING, THEN THE DEFECTS ONE BY ONE.
   *
   * `problemesDuDiagnostic` returns the conclusion sentence ("comporte une ou
   * des anomalies…"); the attached `alertes` say WHICH. Without them, the
   * screen showed "Anomalies détectées" and stopped there, whereas the
   * defects had been read and paid for since 28/08.
   *
   * ⚠ The defects are set as ALERT, like the conclusion announcing them: a
   * point requiring action is not filed as "monitoring". They are those of
   * the kept reading (`retenu`, chosen above).
   */
  // The readings saying something else, each with its document (one reading per file, decision 15).
  const reference = findingFingerprint(kept.info);
  const contradictions = readings
    .filter((t) => findingFingerprint(t.info) !== reference)
    .map((t) => ({
      constat: t.info.resume || t.info.conclusion || "constat différent, sans résumé",
      nomFichier: t.nomFichier,
    }));

  /**
   * ⚠⚠ EXPIRED, BUT THE FILE CARRIES A NEWER, NOT REQUESTED AND VALID
   * REPORT: the validity reason loses its instruction ("À refaire") and says
   * what the card and the email say, so that the report sent to the agency
   * does not contradict the screen (see `perimeMaisPlusRecentAuDossier`).
   */
  const expiredButNewer = v?.validite === "perime" && newerMention !== null;
  const validityReason =
    expiredButNewer && newerMention
      ? `${v?.motif ? `${withoutInstruction(v.motif)} ; ` : ""}${newerMention}`
      : (v?.motif ?? null);
  // The short reason for the owner (decision 11): never the date's origin nor the calculation note.
  const landlordValidityReason = v?.motifBailleur ?? null;

  /**
   * ⚠ THE PROBLEMS, FROM MOST TO LEAST SEVERE, and at equal severity the
   * completeness verdict first, then what the report finds, then the date
   * gap. The sort is stable: writing order breaks ties.
   */
  const issues = [...completenessIssues, ...kept.problemes, ...dateIssues].sort(
    (a, b) => SEVERITY_ORDER[a.gravite] - SEVERITY_ORDER[b.gravite]
  );

  return {
    ...base,
    dateRealisation: kept.info.dateRealisation,
    validite: v?.validite ?? null,
    motifValidite: validityReason,
    motifValiditeBailleur: landlordValidityReason,
    finValidite: v?.fin ?? null,
    origineFinValidite: v?.origineFin ?? null,
    dateImprimeeCherchee: printedEnd !== undefined,
    constat: kept.info.resume || kept.info.conclusion || null,
    problemes: issues,
    // The card's box and name: those of the kept reading, or of the up-to-date box of the same file (`carte`).
    documentId: map.documentId,
    nomFichier: map.nomFichier,
    /**
     * ⚠ THIS DIAGNOSTIC'S PAGES, when it comes from a grouped file. They are
     * set at reading time, segment by segment: this is what makes the split
     * visible on screen rather than pointing to the whole batch.
     */
    /**
     * ⚠ THE PAGES COME FROM THE CHUNK FIRST, and from the reading otherwise.
     * The chunk holds them from the file's actual split; the reading only
     * carries them if the segment set them. On files read before this fix,
     * only the chunk knows them.
     */
    pageDebut: numberOrNull(map.morceau?.debut) ?? numberOrNull((kept.info as Record<string, unknown>).pageDebut),
    pageFin: numberOrNull(map.morceau?.fin) ?? numberOrNull((kept.info as Record<string, unknown>).pageFin),
    /**
     * ⚠⚠ THE FILE TO OPEN IS THIS REPORT'S, not the grouped file. This is what
     * fixes the agency's "you always open the same one".
     */
    morceau: map.morceau ? { type: map.morceau.type, nomFichier: map.morceau.nomFichier } : null,
    completude: completeness?.etat ?? null,
    graviteCompletude: completeness?.gravite ?? null,
    pieceCompletude: aggregated ? { documentId: aggregated.documentId, nomFichier: aggregated.nomFichier } : null,
    motifCompletude: completeness?.texte ?? null,
    motifBailleur: completeness?.texteBailleur ?? null,
    lignesBailleur: completeness?.lignesBailleur ?? [],
    origineCompletude: completeness?.origine ?? null,
    autresPieces: aggregated?.autresPieces ?? [],
    rapportPlusRecentNonLu: newest,
    perimeMaisPlusRecentAuDossier: expiredButNewer,
    contradictions,
  } satisfies DiagnosticRow;
}

/**
 * ⚠⚠ THE CARD OF A REPORT THE SPLIT RECOGNISED AND THE READING NEVER RETURNED
 * (scope decision 21). The row becomes present: the same judge
 * (`completudeDuRapport`, then `agregerCompletude` across documents) gives
 * its verdict on the split's facts, the property manager's validation holds
 * per document as elsewhere, and a monitoring point says the reading has not
 * read it yet, with the file and pages. No finding: nothing was read; the
 * gesture is to reread the document or open the report.
 *
 * ⚠⚠ BUT ITS VALIDITY IS JUDGED ON THE PRINTED DATE (ninth review round,
 * 15/09/2026, false silence): a required risk statement, issued years
 * before and long expired, never read by the reading, became PRESENT
 * without its validity being judged, whereas its facts carry the printed
 * dates and the same judge (`verdictValidite`) already reads them for the
 * "newer unread report"; before the work it was requested as missing. For
 * types whose duration depends on dates alone (DPE, electrical and gas
 * statements, risk statement), the printed issue date gives the validity;
 * the expired rail and the "expired" attention point do the rest, and the
 * request tells the owner it was received. Without a printed date, the
 * validity stays unknown, as before.
 *
 * ⚠⚠ AND THE ROW ONLY BECOMES "PRESENT" IF AT LEAST ONE ANGLE WAS READ (same
 * round, second facet): a report recognised by the split without numbering,
 * section or date ("not checked" verdict) proves nothing; counting it present
 * credited it in "present / required" and silenced its request. The row then
 * stays absent, with a single monitoring point saying the split recognised a
 * report of this type, and where.
 */
function rowFromSplit(
  row: DiagnosticRow,
  documents: ReadonlyArray<{
    documentId: string;
    nomFichier: string;
    empreinte: string | null;
    morceaux: ReportSegmentForCompleteness[];
    decoupe: DocumentReportSplit | null;
    nature: string | null;
  }>,
  entries: ReportCompletenessManagerInputs | null,
  today: Date
) {
  const code = row.code;
  const byDocument = documents.map((p) => {
    const context = { code, libelle: row.libelle, nomFichier: p.nomFichier, decoupe: p.decoupe };
    const chunk = pickRetainedReportSegment(
      p.morceaux.filter((m) => m.type === code),
      context
    );
    return {
      documentId: p.documentId,
      nomFichier: p.nomFichier,
      empreinte: p.empreinte,
      morceau: chunk,
      decoupe: p.decoupe,
      completude: assessReportCompleteness({
        ...context,
        morceau: chunk,
        natureDeLaPiece: p.nature,
        validation: reportCompletenessValidationFromInputs(entries, code, p.documentId),
      }),
    };
  });
  const aggregated = aggregateReportCompleteness(byDocument);
  if (!aggregated) return;
  const keptValue = byDocument.find((p) => p.documentId === aggregated.documentId) ?? byDocument[0];
  const chunk = keptValue.morceau;
  const completeness = aggregated.completude;
  const start = numberOrNull(chunk?.debut);
  const end = numberOrNull(chunk?.fin);
  // "page x de F", "pages x à y de F": the judge's wording (rule 13 bis: a single copy).
  const where = formatReportPageSpan(start, end, keptValue.nomFichier);
  const subject = reportName(code, row.libelle);
  if (completeness.etat === "non_verifie") {
    // Nothing could be checked: the row stays absent (requested if required, as before the work).
    const recognized: DiagnosticIssue = {
      gravite: "surveillance",
      texte:
        `Un ${subject} a été reconnu par le découpage (${where}), mais rien n'a pu y être vérifié : ` +
        `relisez la pièce ou ouvrez le rapport.`,
      sujet: "completude",
    };
    row.problemes = [...row.problemes, recognized].sort((a, b) => SEVERITY_ORDER[a.gravite] - SEVERITY_ORDER[b.gravite]);
    return;
  }
  const issues: DiagnosticIssue[] = [
    {
      gravite: "surveillance",
      texte:
        `${subject.charAt(0).toUpperCase()}${subject.slice(1)} présent dans le fichier (${where}), pas encore lu par la lecture : ` +
        `relisez la pièce ou ouvrez le rapport.`,
      sujet: "completude",
    },
  ];
  if (completeness.gravite !== "aucune" && completeness.texte) {
    issues.push({ gravite: completeness.gravite, texte: completeness.texte, sujet: "completude" });
  }
  for (const text of aggregated.surveillances) issues.push({ gravite: "surveillance", texte: text, sujet: "completude" });
  for (const text of completeness.mentions) issues.push({ gravite: "surveillance", texte: text, sujet: "completude" });
  row.present = true;
  row.documentId = keptValue.documentId;
  row.nomFichier = keptValue.nomFichier;
  row.pageDebut = start;
  row.pageFin = end;
  row.morceau = chunk ? { type: chunk.type, nomFichier: chunk.nomFichier } : null;
  row.completude = completeness.etat;
  row.graviteCompletude = completeness.gravite;
  row.pieceCompletude = { documentId: aggregated.documentId, nomFichier: aggregated.nomFichier };
  row.motifCompletude = completeness.texte;
  row.motifBailleur = completeness.texteBailleur;
  row.lignesBailleur = completeness.lignesBailleur;
  row.origineCompletude = completeness.origine;
  row.autresPieces = aggregated.autresPieces;
  row.problemes = issues.sort((a, b) => SEVERITY_ORDER[a.gravite] - SEVERITY_ORDER[b.gravite]);
  /**
   * The validity, from the printed issue date (see above). Only types whose
   * duration depends on dates alone are judged: for a lead report or an
   * asbestos survey, it depends on the found presence, which this unread
   * report does not state. An "empty" report or one reduced to a summary has
   * no validity (decision 14), as on a read card.
   */
  const issuedOn = chunk?.faits?.datesImprimees?.etabliLe ?? null;
  const withoutReportToDate = completeness.etat === "vide" || completeness.etat === "synthese_seule";
  if (TYPES_WITH_DURATION.has(code) && issuedOn && !withoutReportToDate) {
    const v = inThreeStates(
      assessDiagnosticValidity(
        code,
        issuedOn,
        null,
        today,
        null,
        printedEndOf(chunk, keptValue.decoupe) ?? null,
        null,
        keptValue.nomFichier
      )
    );
    row.validite = v.validite;
    row.motifValidite = v.motif;
    row.motifValiditeBailleur = v.motifBailleur;
    row.finValidite = v.fin;
    row.origineFinValidite = v.origineFin;
    row.dateImprimeeCherchee = true;
  }
}

/** A positive integer, or null. A page is at least 1. */
function numberOrNull(v: unknown) {
  return typeof v === "number" && Number.isFinite(v) && v >= 1 ? Math.trunc(v) : null;
}

/**
 * THE FULL SUMMARY, ready to display.
 *
 * @param registry The file's read documents.
 * @param context What is known about the property: the requirement depends on it.
 * @param today Passed explicitly so that tests are stable.
 * @param validatedCompleteness The property manager's entries (key
 *   `diagCompletude#<code>`, value `verifie`): "Le rapport est complet, je
 *   l'ai vérifié", document opened. They remove the report from the requests.
 */
export function summarizeDiagnostics(
  registry: DocumentReadingRegistry,
  context: DiagnosticPropertyContext,
  today: Date = new Date(),
  validatedCompleteness: ReportCompletenessManagerInputs | null = null
) {
  const diagnosticDocuments = readingsOfKind(registry, "diagnostic");
  // ⚠ A REPORT MAY BE IN ANY DOCUMENT. The 6836 DPE was filed under
  // "dpe_file", another file's inside a grouped file: everything carrying
  // diagnostics is collected, whatever the box.
  const all = Object.values(registry);
  /**
   * ⚠⚠ SPLIT CHUNKS TRAVEL WITH THEIR DOCUMENT. A grouped file writes one file
   * per report ("6312-dpe.pdf", "6312-plomb.pdf"...): that is the one to
   * open, not the whole batch.
   *
   * ⚠ Since 14/09/2026, each chunk also carries its FACTS (printed numbering,
   * sections, printed dates...) and the document carries `champs.decoupe`
   * (version, reason, cover pages): this is what the completeness verdict
   * reads. A document read before that date has neither: "not yet checked",
   * never "scan" nor "incomplete".
   */
  type Chunk = ReportSegmentForCompleteness;
  const excerpts: Array<{
    d: ExtractedDiagnostics;
    documentId: string;
    nomFichier: string;
    /** The content fingerprint (`champs.empreinte`, returned by the API): the same file under several boxes is recognised by it. */
    empreinte: string | null;
    morceaux: Chunk[];
    decoupe: DocumentReportSplit | null;
    /** The nature under which the reading filed the document (`typeReel`): only a "diagnostic" document is split. */
    nature: string | null;
  }> = [];
  for (const p of all) {
    const fields = p.champs;
    const block = fields.diagnostics as ExtractedDiagnostics | undefined;
    if (block && typeof block === "object") {
      const rawValues = fields.morceauxDecoupes;
      const split = fields.decoupe;
      const actualType = fields.typeReel;
      const fingerprint = fields.empreinte;
      excerpts.push({
        d: block,
        documentId: p.documentId,
        nomFichier: p.nomFichier,
        empreinte: typeof fingerprint === "string" && fingerprint ? fingerprint : null,
        morceaux: Array.isArray(rawValues) ? (rawValues as Chunk[]) : [],
        decoupe: split && typeof split === "object" && !Array.isArray(split) ? split : null,
        nature: typeof actualType === "string" && actualType ? actualType : (p.nature ?? null),
      });
    }
  }

  // ⚠⚠ ALL READINGS OF THE SAME DIAGNOSTIC ARE KEPT, not the last one. The
  // 6312 file carries two grouped reports that contradict each other: keeping
  // only one would decide at random from the filing order.
  const byType = new Map<
    string,
    Array<{
      info: DetectedDiagnostic;
      documentId: string;
      nomFichier: string;
      empreinte: string | null;
      morceau: Chunk | null;
      decoupe: DocumentReportSplit | null;
      nature: string | null;
      plusRecent: NewerUnreadReport | null;
      /** See `alertesQuiConcernent`: the report's detailed defects. */
      alertes: string[];
    }>
  >();
  for (const e of excerpts) {
    /**
     * ⚠⚠ THE BLOCK TYPE, FOR OLD-FORMAT READINGS (review of 14/09/2026, third
     * round). Two kept server readings (6094 and 6718, of 07/09) carry
     * `diagnostics.type = "erp"` at block level and an entry WITHOUT `type`:
     * the loop built a card with code and label "undefined", the risk
     * statement was requested as missing although provided, and the work
     * added a text with the word "undefined" for the property manager. The
     * entry's type, otherwise the block's; and never a row whose code is not
     * a known diagnostic.
     */
    const blockType = (e.d as unknown as { type?: unknown }).type;
    for (const raw of e.d.diagnosticsPresents ?? []) {
      // ⚠ ONLY WHAT HAS SUBSTANCE COUNTS. A diagnostic merely cited in a
      // table of contents has neither date nor conclusion: counting it as
      // present would suggest it is in the file.
      if (!raw.dateRealisation && !raw.resume && !raw.conclusion) continue;
      const type = (raw.type ?? (typeof blockType === "string" ? blockType : null)) as DiagnosticCode | "autre" | null;
      if (!type || type === "autre" || !(type in DIAG_META)) continue;
      const d: DetectedDiagnostic = raw.type ? raw : { ...raw, type };
      const list = byType.get(d.type) ?? [];
      /**
       * ⚠ EACH REPORT FINDS ITS OWN FILE, by its type. Without this matching,
       * all pointed to the grouped file, and the one whose most severe
       * reading came from the other document pointed to the other document:
       * this is what the agency saw, asbestos opening the DPE.
       *
       * ⚠ AND WHEN THE DOCUMENT CARRIES TWO REPORTS OF THE SAME TYPE (the 6029
       * binds an old DPE and a recent one), the one MATCHING THE READING is
       * opened and judged (never a report newer than the completion date
       * read: the card would mix two reports), then the newest by its
       * printed date, then the most complete, then the file's first
       * (`morceauDeLaLecture`, `morceauRetenu`). A newer report not read by
       * the reading is flagged separately.
       */
      const { morceau: own, plusRecent: newest } = pickSegmentMatchingReading(
        e.morceaux.filter((m) => m.type === d.type),
        // ⚠ What the reading says about itself, to recognise ITS report among several (second angle).
        {
          dateRealisation: d.dateRealisation,
          validiteAffichee: d.validiteAffichee,
          numeroAdeme: d.type === "dpe" ? (e.d.dpe?.numeroAdeme ?? null) : null,
        },
        {
          code: d.type,
          libelle: diagnosticTypeLabel(d.type),
          nomFichier: e.nomFichier,
          decoupe: e.decoupe,
        }
      );
      list.push({
        info: d,
        documentId: e.documentId,
        nomFichier: e.nomFichier,
        empreinte: e.empreinte,
        morceau: own,
        decoupe: e.decoupe,
        nature: e.nature,
        plusRecent: newest,
        // ⚠ The report's detailed defects, attached to THIS diagnostic.
        alertes: alertsConcerningDiagnostic(d.type, e.d.alertes),
      });
      byType.set(d.type, list);
    }
  }

  /**
   * ⚠⚠ THE KEPT DPE IS THE NEWEST, NOT THE FIRST FILED.
   *
   * The agency's order, 01/09/2026: "put a message and keep the value of the
   * newest report".
   *
   * The screen took the FIRST document found - at random from the GED
   * ordering. Two reports from different years are separated by their date:
   * the newest describes the property as it is today, and it drives the
   * letting rules.
   *
   * ⚠ AT EQUAL DATE, WE DO NOT DECIDE: the first is kept and the gap is
   * flagged below. Separating two same-day reports at random from the filing
   * would be exactly the fault just fixed.
   */
  const withDpe = excerpts.filter((e) => !!e.d.dpe);
  const dpeDate = (e: (typeof withDpe)[number]) =>
    (e.d.diagnosticsPresents ?? []).find((d) => d.type === "dpe")?.dateRealisation ?? "";
  const byDate = [...withDpe].sort((a, b) => dpeDate(b).localeCompare(dpeDate(a)));

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ TWO READINGS OF THE SAME REPORT COMPLEMENT EACH OTHER, THEY DO NOT
   * OVERWRITE.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ MEASURED ON THE 6312 ON 04/09/2026, AND THE CONSEQUENCE IS LEGAL. The file
   * carries two readings of the SAME DPE (same ADEME number, same date, same
   * figures). One carries the construction year, a year before 1949, the
   * other `null`. The DPE was kept AS A WHOLE, and at equal date the first
   * filed won - the one from the asbestos file, without the year.
   *
   * Result: the year vanished, the "Construit en" block disappeared from
   * the screen, and above all the LEAD REPORT went from "required, mandatory
   * for the lease" to "not required, year unknown". Yet a house built before
   * 1949 is exactly the case where the lead exposure risk report is
   * MANDATORY: the threshold is 1949.
   *
   * ⚠⚠ THIS IS THE TWO-SIDES-OF-A-CARD RULE, applied to diagnostics. The agency
   * set it for identity documents (rule 30): "the sides are MERGED, the full
   * civil status is the sum of both, without ever overwriting a field already
   * filled". It did not exist here, on another path, for exactly the same
   * defect.
   *
   * ⚠ WE FILL IN, WE NEVER OVERWRITE: the newest reading keeps priority over
   * everything it filled; the others only bring what it lacks. No read value
   * is replaced by another.
   */
  type DpeBlock = NonNullable<ExtractedDiagnostics["dpe"]>;
  const keptDpe: DpeBlock | null = byDate.reduce<DpeBlock | null>((merged, e) => {
    const block = e.d.dpe;
    if (!block) return merged;
    if (!merged) return { ...block };
    const target = merged as Record<string, unknown>;
    for (const [key, value] of Object.entries(block as Record<string, unknown>)) {
      const alreadyPresent = target[key];
      const empty =
        alreadyPresent === null ||
        alreadyPresent === undefined ||
        (typeof alreadyPresent === "string" && alreadyPresent.trim() === "") ||
        (Array.isArray(alreadyPresent) && alreadyPresent.length === 0);
      if (empty && value !== null && value !== undefined) target[key] = value;
    }
    return merged;
  }, null);

  /**
   * ⚠⚠ WHEN THE FIGURES CONTRADICT THE LETTER, THE FIGURES WIN.
   *
   * The agency confirmed the thresholds on 01/09/2026 and allowed the calculation
   * to decide. On the 6312, the read class "B" was wrong: the consumption
   * exceeds the B threshold. The corrected class becomes C, and it goes out
   * corrected everywhere - including the Climate law alerts, where a wrong
   * class would change everything (F frozen, G forbidden for letting).
   *
   * ⚠ We correct ONLY if both figures are there: without them, the
   * calculation stays silent and the read value stays.
   *
   * ⚠ AND WE SAY SO. A silently corrected value is worse than a wrong value:
   * nobody can check it any more. The attention point added below names the
   * document, the announced class and the kept class.
   */
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ BUT A FIGURE THAT CONTRADICTS ITS OWN LETTER NO LONGER WINS ANYTHING.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * ⚠ MEASURED ON 05/09/2026 ON THE 6273. The reading returned "classeGes: B"
   * and an "emissionsGes" of class E: class B stops at 11, both values came
   * from the same report and contradicted each other by three classes. The
   * report, once opened, gives a class B figure, and the class E one does not
   * appear once in its pages. The reading had invented it.
   *
   * The recalculation did its job: that figure falls in E, the worse of the two scales
   * makes the class, and the dwelling went from D to E. The screen therefore
   * showed "DPE D" and, below, "Classe E : location interdite à partir du
   * 01/01/2034". The agency: "that is contradictory."
   *
   * ⚠ WE DISCARD THE SCALE, WE DO NOT DECIDE. Which of the two values is
   * wrong? We cannot know without opening the document, and rule zero forbids
   * declaring it. Emissions therefore no longer take part in the
   * calculation, and the class stays the one the consistent consumption
   * gives: D.
   *
   * ⚠ `classeDpeCalculee` returns `null` as soon as one of the two scales is
   * missing, which is exactly what we want here: no correction, no
   * downgrade, no Climate law alert on an invented value.
   */
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ A CLASS IS A LETTER FROM A TO G: "GES …" IS NOT A CLASS.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * Found by the agency on 14/09/2026 on the 6587: the DPE card showed "GES …".
   * The reading had taken a figure from the file's summary for the emissions
   * class, and the screen showed it as a fact. An impossible value is
   * discarded BEFORE any calculation (otherwise the figure would contradict the
   * emissions scale and prevent the recalculation), and a monitoring point
   * says so, with the page and the file to open. The value stays in the kept
   * reading until a reread decided by the agency.
   */
  const discardedClasses: Array<{ champ: "classeEnergie" | "classeGes"; valeur: string }> = [];
  const sanitizedDpe: DpeBlock | null = keptDpe ? { ...keptDpe } : null;
  if (sanitizedDpe) {
    for (const field of ["classeEnergie", "classeGes"] as const) {
      const rawValue = sanitizedDpe[field];
      if (typeof rawValue === "string" && rawValue.trim() !== "" && !isValidDpeClass(rawValue)) {
        discardedClasses.push({ champ: field, valeur: rawValue.trim() });
        sanitizedDpe[field] = null;
      }
    }
  }

  const doubtfulEmissions = isGhgScaleContradictory(sanitizedDpe?.classeGes ?? null, sanitizedDpe?.emissionsGes ?? null);
  const computedClass = computeDpeClass(
    sanitizedDpe?.consommationEnergie ?? null,
    doubtfulEmissions ? null : (sanitizedDpe?.emissionsGes ?? null)
  );
  const correctedClass =
    sanitizedDpe && computedClass && computedClass !== (sanitizedDpe.classeEnergie ?? "").trim().toUpperCase()
      ? computedClass
      : null;
  const dpe = sanitizedDpe ? (correctedClass ? { ...sanitizedDpe, classeEnergie: correctedClass } : sanitizedDpe) : null;

  const requirements = diagnosticRequirements(context);
  const rows: DiagnosticRow[] = requirements.map((ex) =>
    rowOf(
      ex.code,
      byType.get(ex.code) ?? [],
      today,
      {
        exige: ex.requis,
        statut: ex.statut,
        motifExigence: ex.motif,
        aConfirmer: ex.aConfirmer === true,
      },
      validatedCompleteness
    )
  );

  /**
   * ⚠⚠ THE LIVING AREA HAS NO REPORT OF ITS OWN, AND DOES NOT NEED ONE.
   *
   * The agency's order, 01/09/2026: "here you are in a single ownership, no
   * mandatory measurement, so the measurement is taken from the DPE, take it
   * as an indication, and show it in green instead of what you wrote in
   * yellow."
   *
   * The agency is legally right: the Boutin law requires the living area to APPEAR
   * IN THE LEASE, it requires no professional measurement - it is the Carrez
   * law, in co-ownership and for sales, that does. The DPE carries the living
   * area and does the job perfectly.
   *
   * Requesting a document that does not exist sent the property manager
   * searching for nothing, while the figure was already there, read and paid
   * for.
   *
   * ⚠ THE ORIGIN IS STATED: it comes from the DPE, not from a measurement.
   * The rule holds here as everywhere - a displayed value carries where it
   * comes from.
   */
  const surfaceRow = rows.find((l) => l.code === "surface");
  if (surfaceRow && !surfaceRow.present && dpe?.surfaceHabitable) {
    const source = excerpts.find((e) => e.d.dpe?.surfaceHabitable);
    surfaceRow.present = true;
    surfaceRow.validite = "valide";
    surfaceRow.constat = `${dpe.surfaceHabitable} m² habitables`;
    surfaceRow.motifValidite =
      "Surface habitable relevée dans le DPE. Aucun mesurage par un professionnel n'est exigé en location : la loi Boutin demande que la surface figure au bail, pas qu'elle soit mesurée par un tiers. Le mesurage Carrez, lui, ne vaut que pour la vente en copropriété.";
    surfaceRow.motifValiditeBailleur = surfaceRow.motifValidite;
    surfaceRow.documentId = source?.documentId ?? null;
    surfaceRow.nomFichier = source?.nomFichier ?? null;
  }

  // ⚠ A REPORT FOUND OUTSIDE THE REQUIREMENTS LIST STILL EXISTS. Termites
  // and dry rot are never required for a letting: silencing them would make
  // a found presence disappear.
  for (const [type, found] of byType) {
    if (rows.some((l) => l.code === type)) continue;
    rows.push(
      rowOf(
        type as DiagnosticCode,
        found,
        today,
        {
          exige: false,
          statut: "non_requis",
          motifExigence: "Trouvé au dossier, sans être exigé pour cette location.",
          aConfirmer: false,
        },
        validatedCompleteness
      )
    );
  }

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ A REPORT RECOGNISED BY THE SPLIT BUT NEVER RETURNED BY THE PAID READING
   * HAS A CARD (scope decision 21, seventh review round).
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The free split of the 6587 recognises the noise nuisance form (inside
   * the risk statement) and judges it on its facts; the paid reading
   * from before 14/09 never returned it. The row said "absent", and a report
   * required in this case would have been REQUESTED from the owner while it
   * is in the file, complete (false silence, then false positive). The row is
   * therefore present, judged by the same judge on the document, and says as
   * monitoring that it has not been read yet: the gesture is "reread the
   * document" (existing) or "open the report". Nothing is requested as
   * missing. Only an up-to-date split counts (never an outdated index,
   * redone at the next opening).
   */
  const upToDateSplits = all
    .map((p) => {
      const fields = p.champs ?? {};
      const split = fields.decoupe;
      const rawValues = fields.morceauxDecoupes;
      const actualType = fields.typeReel;
      const fingerprint = fields.empreinte;
      const d = split && typeof split === "object" && !Array.isArray(split) ? (split as DocumentReportSplit) : null;
      const version = d?.version;
      const upToDate =
        !!d &&
        typeof version === "number" &&
        Number.isFinite(version) &&
        version >= VERIFIABLE_REPORT_SPLIT_VERSION &&
        d.raison !== "echec";
      return {
        documentId: p.documentId,
        nomFichier: p.nomFichier,
        empreinte: typeof fingerprint === "string" && fingerprint ? fingerprint : null,
        morceaux:
          upToDate && Array.isArray(rawValues)
            ? (rawValues as Chunk[]).filter((m) => m && typeof m === "object" && !!m.faits)
            : [],
        decoupe: d,
        nature: typeof actualType === "string" && actualType ? actualType : (p.nature ?? null),
      };
    })
    .filter((p) => p.morceaux.length > 0);
  const splitTypes = [...new Set(upToDateSplits.flatMap((p) => p.morceaux.map((m) => m.type)))];
  for (const type of splitTypes) {
    if (!(type in DIAG_META)) continue;
    let row = rows.find((l) => l.code === type) ?? null;
    if (row?.present) continue;
    if (!row) {
      row = rowOf(
        type as DiagnosticCode,
        [],
        today,
        {
          exige: false,
          statut: "non_requis",
          motifExigence: "Trouvé au dossier, sans être exigé pour cette location.",
          aConfirmer: false,
        },
        validatedCompleteness
      );
      rows.push(row);
    }
    rowFromSplit(
      row,
      upToDateSplits.filter((p) => p.morceaux.some((m) => m.type === type)),
      validatedCompleteness,
      today
    );
  }

  /**
   * ⚠ A REPORT THE SUMMARY ANNOUNCES AND NO FILE CARRIES. The 6587 summary
   * page cites the file's reports; when one of them is in no uploaded
   * document, the missing diagnostic's reason says so, with the page to
   * open: the owner had it issued, but did not upload it (design of
   * 14/09/2026, section 5.4).
   */
  for (const l of rows) {
    // Only a REQUIRED and missing report is requested: the mention only makes sense there.
    if (l.present || !l.exige) continue;
    for (const e of excerpts) {
      const env = e.decoupe?.enveloppe;
      if (!env) continue;
      const bySummary = (env.typesCites ?? []).includes(l.code);
      const byCoverage = (env.missionsAnnoncees ?? []).includes(l.code);
      if (!bySummary && !byCoverage) continue;
      const page = (env.pages ?? []).find((p) => p.nature === (bySummary ? "resume" : "couverture"))?.page;
      const mention =
        `La synthèse du dossier (${e.nomFichier}${page ? `, page ${page}` : ""}) ` +
        `annonce ce rapport, mais il n'est dans aucun fichier déposé.`;
      l.motifExigence = `${l.motifExigence} ${mention}`.trim();
      break;
    }
  }

  // Required first, present before absent, then the rest. At equal rank, the
  // rules' order is kept: it goes from the most common to the rarest.
  const rank = (l: DiagnosticRow) => (l.exige ? 0 : 4) + (l.present ? 0 : 1) + (l.problemes.length ? -1 : 0);
  rows.sort((a, b) => rank(a) - rank(b));

  const attentionPoints: DiagnosticsSummary["pointsDAttention"] = [];
  for (const l of rows) {
    for (const p of l.problemes) {
      attentionPoints.push({ ...p, diagnostic: l.libelle, code: l.code });
    }
    // ⚠ AN EXPIRED DIAGNOSTIC IS AN ATTENTION POINT IN ITS OWN RIGHT, and it
    // is the first one the agency asked to highlight.
    if (l.present && l.validite === "perime") {
      /**
       * ⚠⚠ EXCEPT WHEN THE FILE CARRIES A NEWER, NOT REQUESTED AND VALID REPORT
       * (review of 14/09/2026, fourth round): the card and the email say
       * nothing is requested, so this point cannot order "À refaire". It says
       * so as monitoring, with the same reason as the card (the read report
       * is expired, a newer one is there, to open or reread).
       */
      if (l.perimeMaisPlusRecentAuDossier) {
        attentionPoints.push({
          gravite: "surveillance",
          texte: `${l.libelle} lu périmé${l.motifValidite ? ` : ${l.motifValidite}` : "."}`,
          diagnostic: l.libelle,
          code: l.code,
        });
      } else {
        attentionPoints.push({
          gravite: "alerte",
          texte: `${l.libelle} périmé${l.motifValidite ? ` : ${l.motifValidite}` : "."} À refaire avant la mise en location.`,
          diagnostic: l.libelle,
          code: l.code,
        });
      }
    }
    if (l.exige && !l.present) {
      attentionPoints.push({
        gravite: "alerte",
        texte: `${l.libelle} exigé pour cette location et absent du dossier.`,
        diagnostic: l.libelle,
        code: l.code,
      });
    }
    // ⚠⚠ TWO DOCUMENTS CONTRADICTING EACH OTHER ARE A POINT TO DECIDE, not a
    // presentation detail. Seen for real on the 6312: asbestos "dégradé" in
    // one report, "non dégradé" in the other.
    // (The same file read twice under two boxes never gets here: one reading per file, decision 15.)
    for (const c of l.contradictions) {
      attentionPoints.push({
        gravite: "alerte",
        texte:
          `${l.libelle} : deux pièces du dossier ne disent pas la même chose. ` +
          `« ${c.constat} » dans ${c.nomFichier}. Ouvrez les deux et tranchez.`,
        diagnostic: l.libelle,
        code: l.code,
      });
    }
  }
  // ⚠ THE DPE TOO MAY CONTRADICT ITSELF from one document to another: on the
  // 6312, one report announces class B and the other class C. The class
  // drives the letting rules: it is not chosen at random from the filing.
  const energyClasses = [
    ...new Set(
      excerpts
        .map((e) => e.d.dpe?.classeEnergie)
        // ⚠ An impossible value (a figure) is not a class read differently: it is discarded above.
        .filter((c) => typeof c === "string")
        .filter((c) => isValidDpeClass(c))
        .map((c) => c.trim().toUpperCase())
    ),
  ];
  /**
   * ⚠⚠ A "CONTRADICTION BETWEEN DOCUMENTS" IS ONLY FLAGGED IF THE CALCULATION
   * DOES NOT SETTLE IT.
   *
   * The agency's order of 02/09/2026: "on the DPE you are talking nonsense". On
   * the 6312, the screen showed THREE messages for a single fact, two of
   * which said "to decide" while the third had already decided.
   *
   * Yet there was nothing to decide: both documents carry the SAME report
   * (same ADEME number, same validity, same consumption and emissions
   * figures). Only the read CLASS differs, and the consumption exceeds the
   * class B threshold. So it is not a disagreement between two documents: it is a
   * faulty reading, which the calculation unmasks on its own.
   *
   * A contradiction is mentioned ONLY when the figures do not allow a
   * conclusion. Otherwise, the `incoherenceClasseDpe` message is enough, and
   * it says both what is kept and why.
   */
  if (energyClasses.length > 1 && !correctedClass) {
    attentionPoints.push({
      gravite: "alerte",
      texte:
        `Classe énergie lue différemment selon les pièces : ${energyClasses.join(" et ")}, ` +
        `et les chiffres des rapports ne permettent pas de trancher. ` +
        `La classe commande les règles de location : ouvrez les rapports.`,
      diagnostic: "DPE",
      code: "dpe",
    });
  }
  /**
   * ⚠⚠ DO THE DPE FIGURES CONTRADICT ITS OWN CLASS?
   *
   * This is the check that would have caught the 6312 error on its own: the
   * same document read twice, class B on one side, C on the other, whereas
   * its consumption, above 110 kWh/m²/year, excludes class B, whose threshold
   * stops at 110. The agency confirmed: "in the asbestos document your reading
   * is wrong, the DPE is C".
   *
   * ⚠ EACH reading is checked separately, not only the kept one: a discarded
   * wrong reading is still a wrong reading, and it is the one telling where
   * the gap comes from.
   */
  /**
   * ⚠⚠ ONE SINGLE MESSAGE FOR ONE SINGLE FACT.
   *
   * There were TWO rules here talking about the same thing: this one, which
   * flagged the inconsistency document by document, and a second one
   * announcing the correction. On the 6312, they produced two boxes, one
   * saying "open the report before sending" and the other "C is kept".
   *
   * `incoherenceClasseDpe` now says both at once: the kept class, the
   * crossed threshold, and that the read class is at fault, not the
   * measurement. It is therefore published only ONCE.
   */
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THIS ALERT IS NO LONGER DISPLAYED. THE AGENCY'S ORDER OF 04/09/2026.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * In front of the block "Classe C retenue. Une lecture a rendu la classe B,
   * mais les chiffres du rapport donnent C : ... kWh/m²/an dépasse le seuil
   * de la classe B, qui s'arrête à 110": "remove this error, WE ALREADY
   * TALKED ABOUT IT, it is a reading defect".
   *
   * ⚠ WHAT WE KEEP, AND IT IS THE ESSENTIAL PART: the recalculation still
   * DECIDES. The displayed class stays the one the report's figures impose,
   * never the one a faulty reading returned. The agency allowed this calculation
   * on 01/09 precisely for that.
   *
   * ⚠ WHAT WE REMOVE: the block explaining the correction at every display.
   * The defect is known, settled, and repeated from one file to the next:
   * telling it in four lines every time makes a successful correction look
   * like an incident, and drowns the alerts that do require action.
   *
   * ⚠ The `incoherenceClasseDpe` function stays in place and tested: it
   * serves the test bench, and the day this choice is revisited, these few
   * lines just need to be plugged back in.
   */

  // The Climate law: class G forbidden for letting, F frozen. It is blocking.
  for (const text of dpeClassRentalAlerts(dpe?.classeEnergie ?? null)) {
    attentionPoints.push({ gravite: "bloquant", texte: text, diagnostic: "DPE", code: "dpe" });
  }

  /**
   * ⚠ THE DISCARDED CLASS IS STATED, with the page and the file to open: a
   * value discarded silently would suggest the DPE was checked (section 9 of
   * the design of 14/09/2026, "GES …" on the 6587).
   */
  if (discardedClasses.length) {
    // The newest document is the one whose values take priority in the merge.
    const carrier = byDate[0] ?? null;
    const dpeChunk = carrier
      ? pickRetainedReportSegment(
          carrier.morceaux.filter((m) => m.type === "dpe"),
          {
            code: "dpe",
            libelle: "DPE",
            nomFichier: carrier.nomFichier,
            decoupe: carrier.decoupe,
          }
        )
      : null;
    const page = dpeChunk?.pageTitre ?? dpeChunk?.debut ?? null;
    const where = carrier ? `(${page ? `page ${page} de ` : ""}${carrier.nomFichier})` : "(rapport non identifié)";
    for (const c of discardedClasses) {
      const what = c.champ === "classeGes" ? "la classe GES" : "la classe énergie";
      attentionPoints.push({
        gravite: "surveillance",
        texte:
          `La lecture a rendu « ${c.valeur} » pour ${what}, qui n'est pas une classe (A à G) : ` +
          `valeur écartée, à vérifier sur le rapport ${where}.`,
        diagnostic: "DPE",
        code: "dpe",
      });
    }
    /**
     * ⚠ AND THE FINDING AT THE TOP OF THE CARD DOES NOT REPEAT IT (review of
     * 14/09/2026): "DPE …, GES …" asserted the value three lines above the
     * point discarding it. The discarded value becomes "non lue" in the
     * finding (it is the same fact as the monitoring, nothing is invented);
     * if it is not there in that form, the finding carries the mention.
     */
    const dpeFindingRow = rows.find((l) => l.code === "dpe" && l.present);
    if (dpeFindingRow?.constat) {
      let finding = dpeFindingRow.constat;
      for (const c of discardedClasses) {
        const value = c.valeur.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const reason =
          c.champ === "classeGes"
            ? new RegExp(`(\\bGES\\b\\s*:?\\s*)${value}(?![\\w/])`, "i")
            : new RegExp(`(\\b(?:DPE|CLASSE(?:\\s+[EÉ]NERG[IE]\\S*)?)\\b\\s*:?\\s*)${value}(?![\\w/])`, "i");
        if (reason.test(finding)) {
          finding = finding.replace(reason, `$1non lue (« ${c.valeur} » écarté)`);
        } else {
          const what = c.champ === "classeGes" ? "classe GES" : "classe énergie";
          finding = `${finding} (${what} lue « ${c.valeur} » : valeur écartée, voir ci-dessous)`;
        }
      }
      dpeFindingRow.constat = finding;
    }
  }

  /**
   * ⚠⚠ AND IF THE EMISSIONS CONTRADICT EACH OTHER, WE SAY SO, WITHOUT DECIDING.
   *
   * A silently discarded value is as serious as a wrong value: the manager
   * would believe the DPE was checked. This point names the two incompatible
   * values, says what was kept and why, and points to the report.
   *
   * ⚠ AS ALERT, NOT BLOCKING: an action is expected (open the report and
   * decide), but nothing proves the dwelling is misclassified. Blocking a
   * mandate on a doubtful value would be exactly the opposite fault of the
   * one being fixed.
   */
  const contradictoryEmissions = ghgEmissionsContradictionMessage(dpe?.classeGes ?? null, dpe?.emissionsGes ?? null);
  if (contradictoryEmissions) {
    attentionPoints.push({
      gravite: "alerte",
      texte: contradictoryEmissions,
      diagnostic: "DPE",
      code: "dpe",
    });
  }

  /**
   * ⚠⚠ EACH POINT JOINS ITS DIAGNOSTIC'S CARD.
   *
   * The agency's order of 02/09/2026: "show the different problems at the level
   * of the relevant diagnostic, not above all the diags". The summary banner
   * was removed from the screen; without this carry-over, points born outside
   * the rows loop (the DPE ones, all produced above) would have nothing to
   * carry them and would disappear.
   *
   * ⚠ ONLY those just added outside the loop are copied: the others are
   * already in `l.problemes`, adding them again would display them twice.
   */
  const addedDpeRow = rows.find((l) => l.code === "dpe");
  let resortedDpe = false;
  for (const p of attentionPoints) {
    if (p.code !== "dpe") continue;
    if (!addedDpeRow) continue;
    if (addedDpeRow.problemes.some((q) => q.texte === p.texte)) continue;
    addedDpeRow.problemes.push({ gravite: p.gravite, texte: p.texte, sujet: "rapport" });
    resortedDpe = true;
  }
  /**
   * ⚠ AND THE DPE CARD STAYS SORTED BY SEVERITY (review of 14/09/2026, third
   * round): the points added here came last, and a monitoring point ("also
   * carries a newer DPE") came before the report's red alerts (expired DPE,
   * contradictory emissions). Stable sort: writing order breaks ties at
   * equal severity.
   */
  if (addedDpeRow && resortedDpe) {
    addedDpeRow.problemes.sort((a, b) => SEVERITY_ORDER[a.gravite] - SEVERITY_ORDER[b.gravite]);
  }
  attentionPoints.sort((a, b) => SEVERITY_ORDER[a.gravite] - SEVERITY_ORDER[b.gravite]);

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ WHAT IS PROPOSED IS NOT DISPLAYED AS PRESENT, HERE EITHER.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, screen in hand: "there is still the
   * thermodynamic water heater, which is a replacement suggestion. How can
   * you keep making these errors when we fixed everything?"
   *
   * ⚠ ONLY ONE OF THE TWO PATHS HAD BEEN FIXED. The property's boxes went
   * through `equipementsDesPieces`, which discarded the tank; this screen
   * displayed `dpe.equipements` RAW, without the filter. The same data,
   * computed twice, fixed once: rule 13 broken the day after it was written.
   *
   * The filter is now UNIQUE and lives in `equipements-pieces.ts`; this
   * screen calls it like the other.
   */
  /**
   * ⚠⚠ AND ON 12/09/2026, THE SAME DEFECT A THIRD TIME: the filter was unique,
   * but the EXCEPTION was not. `equipementsDesPieces` learned (6520) that the
   * description of the installed system prevails over recommendations; this
   * screen applied the bare filter and unticked the heat pump while the grid
   * ticked it. Two paths, one rule, two results. This screen now ASKS the
   * shared reader what the DPE asserts: it no longer has a rule of its own.
   */
  const assertedByDpe = findEquipmentInDocuments(registry).affirmes.filter((s) => /\bDPE\b/.test(s.origine));
  const equipment = [...new Set(assertedByDpe.map((s) => s.cle))].map((key) => ({
    cle: key,
    libelle: EQUIPMENT_META[key]?.label ?? String(key),
  }));

  /**
   * ⚠⚠ A READ DOCUMENT THAT RETURNED NOTHING IS NOT A MISSING DOCUMENT.
   *
   * They are collected here so that the screen can say so when a required
   * document is missing: maybe it is there, in one of them. On the 6312, the
   * risk statement was exactly in this case - uploaded, read, and returned
   * as `{ typeReel: "autre" }`, without a field.
   *
   * ⚠ The criterion is the RETURNED CONTENT, never the file name: a document
   * whose reading produced no usable field, whatever its name.
   *
   * ⚠ What the page stores on EVERY document read since 14/09/2026 (its
   * fingerprint, and for a diagnostic its split) is not content drawn from
   * the document (minor of the eighth round: with the fingerprint counted, no
   * document was "without anything" any more, silently).
   */
  const documentsWithNothing = all
    .filter((p) => {
      const fields = p.champs ?? {};
      const useful = Object.entries(fields).filter(
        ([key, v]) =>
          key !== "typeReel" &&
          key !== "typeDocument" &&
          key !== "empreinte" &&
          key !== "decoupe" &&
          key !== "morceauxDecoupes" &&
          // ⚠ The description does not count as usable content: it SAYS what
          // the document is, it draws no data from it. A document with only
          // its description stays a document nothing was drawn from.
          key !== "descriptionSiAutre" &&
          v !== null &&
          v !== undefined &&
          !(typeof v === "object" && Object.keys(v).length === 0)
      );
      return useful.length === 0;
    })
    .map((p) => {
      const fields = p.champs ?? {};
      const description = fields.descriptionSiAutre;
      return {
        documentId: p.documentId,
        nomFichier: p.nomFichier,
        description: typeof description === "string" && description.trim() !== "" ? description.trim() : null,
      };
    });

  const requiredList = rows.filter((l) => l.exige);

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ AN EXPIRED DIAGNOSTIC IS REQUESTED, NOT ONLY FLAGGED.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠⚠ THE AGENCY'S ORDER, 08/09/2026, AND IT ASKS FOR A SYSTEMATIC RULE: "you
   * request the missing documents, but you must also request the expired
   * documents, so the new DPE and the new ERP. Engrave that in your code, as a
   * systematic rule!"
   *
   * ⚠ WHAT HAPPENED: an expired diagnostic became an "attention point" for
   * the property manager, and nothing more. `manquants` only kept what was
   * MISSING. The landlord was therefore never asked for the new document,
   * and the file went out with a void DPE - or waited for a human to notice.
   *
   * ⚠ AN EXPIRED DOCUMENT IS NOT A DOCUMENT. A DPE from before 01/07/2021 is
   * void, a risk statement older than six months no longer holds at signing:
   * in both cases it must be REDONE, exactly as if it had never been
   * provided. The only difference is what we tell the landlord, and it
   * matters: asking for "your DPE" when they just sent it would make them
   * send the same one again.
   *
   * ⚠ THE UNKNOWN IS NOT INCLUDED. A validity that cannot be settled stays an
   * attention point: requesting a possibly valid document would make someone
   * pay for a diagnostic for nothing.
   */
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ AN INCOMPLETE REPORT IS REQUESTED LIKE A MISSING ONE (the agency, 14/09/2026).
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * "You absolutely must check the completeness of every diag and raise an
   * alert when a diag is incomplete." A required report with missing pages,
   * a template never filled in, a summary page uploaded alone: the owner
   * must send the whole report again, as for an expired one. The reason is
   * the one written for the landlord (`motifBailleur`), which says it was
   * RECEIVED, and its list lines ("Pages reçues : x à y sur N") follow.
   *
   * ⚠ "To check" and "not checked" NEVER request anything: a single failing
   * angle is not proof (rule zero), and a scan is not judged. The property
   * manager opens the document and validates; the validation removes the
   * row (it gives the state "checked by the property manager").
   *
   * ⚠ ONE SINGLE REQUEST TO THE LANDLORD FOR A WHOLE SUMMARY: each report it
   * cites counts as missing, but the email writes the request only once
   * (`dejaReclameParLaSynthese` on the following ones of the same DOCUMENT: a
   * file name is never information, two different summaries uploaded under
   * the same name are two requests; sixth round).
   */
  const summariesAlreadyRequested = new Set<string>();
  const incomplete = requiredList
    .filter((l) => l.present && mustRequestReportFromOwner(l.completude))
    .map((l) => {
      const document = l.pieceCompletude?.documentId ?? l.documentId ?? "";
      const alreadyRequested = l.completude === "synthese_seule" && summariesAlreadyRequested.has(document);
      if (l.completude === "synthese_seule") summariesAlreadyRequested.add(document);
      return {
        ...l,
        motifExigence: l.motifBailleur ?? l.motifExigence,
        dejaReclameParLaSynthese: alreadyRequested,
      };
    });
  const incompleteCodes = new Set(incomplete.map((l) => l.code));

  /**
   * ⚠ A newer report, not read by the reading, only clears the request for
   * the expired one if it is not requested AND STILL VALID (`plusRecentEteint`,
   * the same rule as the row). Expired too: the row stays requested, with the
   * newer one's validity reason (it is the one the owner believes they
   * provided).
   */
  const expiredOnes = requiredList
    // ⚠ No double request: a report already requested as incomplete is not also requested as expired.
    // ⚠ And no request for a report the file already carries, newer, without the reading having
    //   read it (6029): the card says so, the property manager opens or rereads (report, never decide).
    //   UNLESS this newer report is itself incomplete or empty (judged on its facts): it is then
    //   THAT one which is requested, with its text for the landlord (second round of 14/09/2026); or
    //   expired too (third round).
    .filter(
      (l) => l.present && l.validite === "perime" && !incompleteCodes.has(l.code) && !newestCleared(l.rapportPlusRecentNonLu)
    )
    .map((l) => {
      const recent = l.rapportPlusRecentNonLu;
      if (recent && mustRequestReportFromOwner(recent.completude) && recent.texteBailleur) {
        return { ...l, motifExigence: recent.texteBailleur, lignesBailleur: recent.lignesBailleur };
      }
      /**
       * ⚠⚠ THE SHORT REASON, FOR THE OWNER (decision 11 of 14/09/2026): never
       * the origin of the date nor the calculation note ("date calculée : 6
       * mois après le rapport du ..., la date imprimée n'a pas été lue"),
       * written for the property manager and which would make the landlord
       * believe their document was not read; and without the reason's
       * instruction ("à refaire (gratuit sur errial...)"), which the next
       * sentence and the requirement reason already carry: one instruction,
       * not two.
       */
      const shortReason =
        recent && recent.valide === false
          ? (recent.motifValiditeBailleur ?? recent.motifValidite ?? l.motifValiditeBailleur)
          : l.motifValiditeBailleur;
      const why = shortReason ? withoutInstruction(shortReason) : null;
      return {
        ...l,
        /** ⚠ The reason says it was RECEIVED, so they do not send the same one. */
        motifExigence:
          `Vous nous l'avez bien transmis, mais il n'est plus valable` +
          `${why ? ` : ${why}.` : "."} ` +
          `Il faut en faire établir un nouveau avant la mise en location. ` +
          `${l.motifExigence ?? ""}`.trim(),
      };
    });

  /**
   * ⚠ ONE SINGLE END DATE FOR THE DPE, the one the row kept (printed on the
   * report; otherwise read by the reading when the calculation confirms it,
   * decision 10 of 14/09/2026; otherwise computed): the "Valide jusqu'au"
   * block and the card's reason show the same value. The date the paid
   * reading noted is not authoritative on its own.
   */
  const dpeRow = rows.find((l) => l.code === "dpe" && l.present) ?? null;
  const displayedDpe = dpe && dpeRow ? { ...dpe, validite: dpeRow.finValidite } : dpe;

  return {
    lignes: rows,
    /**
     * ⚠ THE MISSING, THE EXPIRED AND THE INCOMPLETE, in the same basket: they
     * are the three ways of not having a valid diagnostic on signing day.
     */
    manquants: [...requiredList.filter((l) => !l.present), ...expiredOnes, ...incomplete],
    pointsDAttention: attentionPoints,
    dpe: displayedDpe,
    equipements: equipment,
    presents: requiredList.filter((l) => l.present).length,
    exiges: requiredList.length,
    aucunRapportLu: byType.size === 0 && diagnosticDocuments.length === 0,
    piecesSansRien: documentsWithNothing,
  } satisfies DiagnosticsSummary;
}
