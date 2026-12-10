/**
 * LINKS BETWEEN MYNOTARY RECORDS: WHAT THE FILE ALLOWS US TO DECLARE.
 *
 * Since 15/09/2026, the MyNotary API links two records
 * (`POST /records/{id}/record-associations`, body `[{ type, recordId? }]`).
 * From what the file CARRIES, this module says which link is declared and
 * between whom: it is the only place that decides (rule 13 bis), the
 * submission calls it and reports.
 *
 * ⚠⚠ GP1 NEVER ASSERTS A CIVIL STATUS ON ITS OWN. On 6587, GP1 says
 * "Célibataire" for Hugo BRUNET, married to Antoinette LAMBERT according to the
 * deed ("son épouse") and co-principal with him. CELIBATAIRE is declared on
 * what THE DEED states; the couple is recognised by the screen, by the GP1
 * spouse designating another principal, or by the names (married name of one =
 * family name of the other). Nothing else.
 */

import { isSamePerson } from "../owner-file/owner-identity-cross-check";
import { detectIdentityReadingAnomalies } from "../identity/identity-reading-anomalies";
import { assessDiagnosticValidity } from "../diagnostics/diagnostic-requirements-and-validity";
import type {
  TitleDeedExtraction,
  RecoverableCharges,
  Decisions,
  TitleHolder,
  Lot,
  PropertyTaxSummary,
} from "../owner-file/owner-file-types";
import { lotsEntrustedPerGp1, type DeedLotToMatch } from "../gp1/gp1-file-import";
import { CONFIRMED_MARITAL_LABELS, confirmedMaritalCode } from "../mandate/mandate-conditions";
import {
  matchCandidateByName,
  indexMatchedByName,
  sameNameWordForWord,
  usageNameMention,
  nameWords,
  eitherNameContainsOther,
  nameContainsWordForWord,
  splitCommaSeparatedName,
} from "../identity/person-name-matching";
import { identityReadingInconsistencies } from "../identity/three-angle-identity-readings";
import type { DeedMarriage } from "./mynotary-marriage-link";
import {
  matchGp1CoOwner,
  idCardMatchedWithinOneLetter,
  coupleAmongPrincipals,
  idCardReadingDiscrepancy,
  isCorporateDeedHolder,
  usageNameFromIdDocumentFields,
  idDocumentNameMatches,
  type IdDocumentNameReading,
} from "../mandate/mandate-principals";
import { mrzConfirmedBirthDate, readMrzExpiry, readMrzName, verifyMrz } from "../identity/mrz-reader";
import { splitDwellingAndAnnexLots } from "./mynotary-lot-records";
import {
  mynotaryMaritalStatusCode,
  maritalStatusInDeedQuote,
  spouseIsAlreadyPrincipal,
  buildMynotaryPropertyRecord,
  buildNaturalPersonRecord,
  buildMynotaryMandateAnswers,
  deedDateToIso,
  statementNamesPerson,
  statementNamesASpouse,
  spouseNamedInStatement,
  lotFloorFromChargeStatement,
  regimeWordingFromStatement,
  regimeBroadFamily,
  readMatrimonialRegime,
  notMarriedPerDeed,
  matrimonialRegimeNote,
  recognizedButUncodedRegime,
  splitSurnameAndGivenNamesByCapitals,
  type DpeReading,
  type NamedSpouse,
  type MynotaryAnswers,
} from "./mynotary-mandate-records";
import type { AgencyTerms } from "../agencies/agency-terms";
import { buildLegalEntityRecord } from "./mynotary-legal-entity-record";
import type { ExtractedIdentityDocument, ExtractedKbis, ExtractedBankDetails } from "../documents/extracted-document-types";
import { sameCompanyName, corporatePrincipalOfDeedHolder, type CorporatePrincipal } from "../mandate/corporate-principal";

/**
 * The link types recorded on 15/09/2026 on the agency's organisation
 * (`scratchpad/mynotary-associations.json`), the ones the submission uses. The
 * others (PACS, DIVORCE, VEUVAGE, TUTELLE, CURATELLE...) exist on their side but
 * are not declared: they need the record of another person the file does not
 * carry.
 *
 * ⚠⚠ SINCE 21/09/2026, THE POWER OF ATTORNEY IS DECLARED FOR A CONTRACT (survey
 * of that day, `schemas-mynotary/associations.json`, `contractRequired: true`):
 * `AUCUN_PROCURATION` (the principal signs himself) and `PROCURATION` (to a
 * natural-person proxy, one per contract) are declared with the mandate's
 * `contractId`, on the principal's record, natural or legal person. The
 * submission only declares AUCUN_PROCURATION (decision 17: no source gives a
 * proxy); PROCURATION is known to the fake and to the check, never set.
 */
export const MYNOTARY_LINK_TYPE = {
  MARIAGE: "MARIAGE",
  CELIBATAIRE: "CELIBATAIRE",
  CAPABLE: "AUCUN_REGIME_PROTECTION",
  LOT_ANNEXE: "LOT_ANNEXE",
  AUCUN_LOT_ANNEXE: "AUCUN_LOT_ANNEXE",
  COPROPRIETE: "COPROPRIETE",
  REPRESENTATION: "REPRESENTATION",
  AUCUN_PROCURATION: "AUCUN_PROCURATION",
  PROCURATION: "PROCURATION",
} as const;

export type MynotaryLinkType = (typeof MYNOTARY_LINK_TYPE)[keyof typeof MYNOTARY_LINK_TYPE];

/**
 * The link types declared FOR A CONTRACT (`contractId` required by MyNotary,
 * refused for any other type): a single reader for the submission, the test
 * benches' fake MyNotary and the post-submission check (rule 13 bis).
 */
export const CONTRACT_SCOPED_LINK_TYPES: ReadonlySet<string> = new Set([
  MYNOTARY_LINK_TYPE.AUCUN_PROCURATION,
  MYNOTARY_LINK_TYPE.PROCURATION,
]);

/** True when this link type is declared for a contract (`contractId` required). */
export function isContractScopedLink(type: string) {
  return CONTRACT_SCOPED_LINK_TYPES.has(type);
}

/**
 * A couple among the submitted holders, resolved by INDEX in that list: the
 * submission finds each one's MyNotary record through the index.
 *
 * `origine` says where the couple is known from: the screen (the GP module's
 * computation on the document registry), GP1 (the spouse named on the
 * landlord's record is another principal), or the deed (the names). It is
 * reported, never hidden.
 */
export type PrincipalCouple = {
  premier: number;
  second: number;
  origine: "ecran" | "gp1" | "acte";
};

/** What a deed holder (completed by GP1) must carry for the couple. */
export type HolderForCouple = {
  prenom?: string | null;
  nom?: string | null;
  nomUsage?: string | null;
  raisonSociale?: string | null;
  /** The type the deed gives (`physique`, `sci`, `societe`): a company never enters a couple. */
  type?: string | null;
  /** What the deed says of their status: "célibataire" rules out any couple. */
  statutMatrimonial?: string | null;
  /**
   * True when a read ID DOCUMENT says this holder is married under this
   * married name (the "ép." / "épouse" mention followed by the name: see
   * `nomDUsageAttesteParLaPiece`). It is a source that STATES the marriage,
   * the only one an ID card provides (ninth round of 15/09/2026).
   */
  mariageDitParUnePiece?: boolean;
};

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A SOURCE THAT STATES THE MARRIAGE (ninth round of 15/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The couple « par les noms » (rule 32: one bears as married name the family
 * name of the other) rests on a COINCIDENCE of names. A married name is also
 * kept after widowhood or divorce: a mother « Marie DUPONT »,
 * known to GP1 under her late husband's name « Marie MARTIN », co-owning
 * with her son Paul MARTIN (the ordinary case of an estate, and the reader
 * often keeps the deed SILENT on her status), was married to her son by the
 * names: the only source that spoke (GP1: « Veuve ») was ignored, and a
 * MARRIAGE link their API did not remove (until 21/09/2026) went to the
 * notary. Replayed on the evening of 15/09/2026 on the real reader.
 *
 * A marriage is therefore declared by the names only if a source STATES it for
 * the one who BEARS the married name:
 *  - the deed, through its status (« Mariée », « épouse de … », or a named
 *    matrimonial regime: a regime only exists within a marriage);
 *  - GP1, through the owner's status it knows (« Marié(e) »), for
 *    the only RELIABLE holder;
 *  - an ID document bearing the mention « ép. X » / « épouse X ».
 * Otherwise nothing is declared, and the submission says why (to settle with
 * documents open). An inference marries nobody.
 */
export function deedStatesMarriage(status: string | null | undefined) {
  const statement = (status ?? "").trim();
  if (!statement) return false;
  const code = mynotaryMaritalStatusCode(statement);
  if (code === "marie") return true;
  // ⚠⚠ A SINGLE READER (twelfth round of 16/09/2026): a statement that
  // `codeSituationMaritale` reads as widowed, divorced, PACS or single DOES NOT
  // STATE a marriage, even when it names a regime ("Veuve de Monsieur X, mariée
  // sous le régime de la communauté": the regime of the past marriage). Until
  // then `lActeDitLeMariage` and `nonMarieSelonLActe` could both be true on the
  // same statement ("Divorcée ..., remariée ... sous le régime de la séparation
  // de biens": one said married, the other not married).
  if (code !== null) return false;
  // A named matrimonial regime ("communauté de biens réduite aux acquêts",
  // 6141 and 6312; "régime légal suisse ...", 6836) states the marriage without
  // the word: the single regime reader recognises it.
  const readValue = readMatrimonialRegime(statement);
  return readValue.famille !== null || readValue.droitEtranger !== null;
}

/**
 * Does GP1 say the owner is SOMETHING OTHER THAN MARRIED, in a way that rules
 * out a marriage: widowed, divorced, divorce pending, PACS?
 *
 * ⚠ "Célibataire" is NOT one of them: it is GP1's default value, and it was
 * WRONG on 6587 (Hugo BRUNET, "Célibataire" in GP1, married to Antoinette
 * LAMBERT according to the deed). A GP1 "Célibataire" therefore does not rule
 * out a couple the deed establishes; it does not CORROBORATE anything either
 * (see `lActeDitLeMariage`), and the submission says so.
 */
export function gp1StatusRulesOutMarriage(statement: string | null | undefined) {
  const code = mynotaryMaritalStatusCode(statement);
  return code === "veuf" || code === "divorce" || code === "divorce_instance" || code === "pacse";
}

/**
 * The married name an ID document ATTESTS through the "ép." / "épouse" mention
 * (never "veuve", never "née", never a bare line): read in the name field, the
 * married-name field, the birth-name field, or in the reading's summary ("CNI
 * française BONNET ép. BOISSONNADE Nadine", 6718: the mention only survives
 * there). Null when nothing writes it.
 *
 * ⚠ Measured on 15/09/2026 on the kept readings of the fleet: the engine stores
 * the married name WITHOUT its mention in the field ("FAURE", "PELLAN",
 * "BOISSONNADE"); from the field alone we cannot tell an "ép." from a "veuve".
 * A bare field attests nothing here.
 */
export function marriedNameAttestedByIdDocument(idCard: Record<string, unknown> | null | undefined) {
  if (!idCard) return null;
  for (const key of ["nom", "nomUsage", "nomNaissance", "resume"]) {
    const v = idCard[key];
    if (typeof v !== "string" || !v.trim()) continue;
    // ⚠⚠ THE ONLY SPLITTER OF THE USAGE MENTION (`mentionDUsage`, rule 13 bis,
    // twelfth round of 16/09/2026): until then a second expression read "ép."
    // here, with its own table, and a card could attest a marriage for the
    // couple without attesting it for the record, or the reverse. Only "ép."
    // and "épouse" attest (never "veuve", never "née"). (A summary may carry
    // "née le ..." BEFORE "ép.": we move from mention to mention up to the one
    // that attests.)
    let m = usageNameMention(v);
    for (let k = 0; k < 3 && m.mention && !/^(?:ep\.?|ép\.?|epouse|épouse)$/i.test(m.mention); k++) m = usageNameMention(m.apres);
    if (!m.mention || !/^(?:ep\.?|ép\.?|epouse|épouse)$/i.test(m.mention)) continue;
    // The name following the mention, without what comes after (the summary's
    // first names: "ép. BOISSONNADE Nadine, née le ..."): the UPPERCASE words when
    // there are any, otherwise the first word.
    const words = m.apres.split(/\s+/).filter(Boolean);
    const uppercase = words.filter((x) => x === x.toUpperCase() && /[A-ZÀ-Ý]/.test(x));
    const name = (uppercase.length ? uppercase : words.slice(0, 1))
      .join(" ")
      .replace(/[,;.]+$/, "")
      .trim();
    if (name) return name;
  }
  return null;
}

function nameOf(d: HolderForCouple | null | undefined) {
  return [d?.prenom, d?.nom].filter(Boolean).join(" ").trim();
}

/** The titles GP1 writes before a spouse's name ("Mr Amar HAMIDI"). */
const TITLES = new Set(["MONSIEUR", "MADAME", "MADEMOISELLE", "MR", "MME", "MLLE", "M"]);

/**
 * A company never enters a couple. The predicate is the one of `mandants.ts`
 * (`estUnDetenteurSociete`, company name OR type): until 15/09/2026 only the
 * company name was checked here, and a `{ type: 'sci' }` holder without a
 * company name could enter a couple.
 */
function isPerson(d: HolderForCouple | null | undefined) {
  return !!d && !isCorporateDeedHolder(d);
}

/**
 * A couple the file gave, but that a source RULES OUT, or that no source
 * CORROBORATES. Nothing is declared for them, and the submission says why,
 * with the source's statement:
 *  - `nonMariesSelonLActe`: the deed says one of the two is something other
 *    than married (single, widowed, divorced, PACS);
 *  - `nonMarieSelonGp1`: the deed is silent on the reliable title holder and
 *    GP1 says widowed, divorced, PACS (never "célibataire": see
 *    `situationGp1EcarteUnMariage`);
 *  - `sansSourceQuiDitLeMariage`: the pair only came from the names (rule 32)
 *    and neither the deed, nor GP1, nor a document says the one bearing the
 *    married name is married (ninth round of 15/09/2026).
 */
export type RejectedCouple = PrincipalCouple & {
  /** The one (or ones) the deed says is something other than married, with what it writes. */
  nonMariesSelonLActe: Array<{ index: number; enonce: string }>;
  /** The reliable title holder GP1 says is widowed, divorced or PACS while the deed is silent, with what GP1 writes. */
  nonMarieSelonGp1: { index: number; enonce: string } | null;
  /** True when the pair only rested on a coincidence of names, with no source stating the marriage. */
  sansSourceQuiDitLeMariage: boolean;
  /**
   * ⚠⚠ GP1 says the reliable title holder (a pair member) is "Marié(e)" WITHOUT
   * naming a spouse, and the deed is silent (decision 16 a, review of
   * 21/09/2026): that is not a source stating the marriage WITH the other
   * member, the pair by names stays "without source"; returned so the
   * submission says it as is ("GP1 seul dit « Marié(e) » sans nommer de
   * conjoint") instead of "ni GP1". `index` = the holder, `enonce` = what GP1 writes.
   */
  gp1MarieSansConjoint: { index: number; enonce: string } | null;
  /**
   * ⚠⚠ GP1 names, for the reliable title holder (a pair member), a spouse who
   * is NOT the other member (twelfth round of 16/09/2026): the source that
   * "stated the marriage" actually states a marriage with someone else. The
   * pair is rejected, unless the DEED itself names the other member as spouse
   * (`index` = the holder, `nom` = the spouse GP1 names).
   * `nommeAussiParLActe`: the deed also names this spouse in the holder's
   * status ("Mariée à Monsieur Jean MARTIN", GP1 "Jean MARTIN"): both sources
   * agree against the pair by names, and the non-principal spouse is declared
   * (thirteenth round).
   */
  conjointGp1Autre: { index: number; nom: string; nommeAussiParLActe: boolean } | null;
  /**
   * ⚠⚠ THE DEED NAMES, FOR ONE OF THE TWO, A SPOUSE WHO IS NOT THE OTHER
   * (thirteenth round of 16/09/2026): "Mariée à Monsieur Jean MARTIN ..." for
   * the mother, paired by names with her son Paul MARTIN. The pair is rejected
   * whatever its origin (`index` = the one whose status names someone else,
   * `enonce` = what the deed writes).
   */
  acteNommeUnAutreEpoux: { index: number; enonce: string } | null;
  /**
   * ⚠⚠ THE DEED STATES TWO DIFFERENT REGIMES for the two (thirteenth round):
   * each married on their own side ("communauté légale" for the mother,
   * "séparation de biens" for the son). Two spouses share ONE regime: the pair
   * is rejected, with each one's wording as the deed writes it.
   */
  regimesDifferents: { premier: string; second: string } | null;
};

/** The type's former name (eighth round): the same. */
export type CoupleRejectedByDeed = RejectedCouple;

/**
 * A couple the file gave by a NAME that several holders can bear (namesake
 * father and son): no couple is established, nothing is declared, the
 * submission names the namesakes so the manager decides.
 */
export type AmbiguousCouple = {
  origine: PrincipalCouple["origine"];
  /** The name the file gave, and the indexes of the holders who can bear it. */
  nom: string;
  candidats: number[];
};

/**
 * THE COUPLE AMONG THE HOLDERS, in order of trust:
 *
 *  1. the couple computed by the SCREEN, which saw the whole registry (the ID
 *     cards, the retained deed, GP1); paired by `memePersonne` on each
 *     holder's "first name last name", word order not counting ("BRUNET Hugo"
 *     designates "Hugo Gilbert Fernand BRUNET");
 *  2. the spouse GP1 names on the landlord's record, when it is another
 *     principal (`conjointDejaMandant`): the GP1 holder and the one it designates;
 *  3. the names themselves (`coupleParmiLesMandants`): one bears as married
 *     name the family name of the other.
 *
 * ⚠ A company never enters a couple, and the two indexes are distinct: a
 * principal is not married to himself (lesson of 6836, where Hao CHEN left
 * married "to CHEN HAO").
 *
 * ⚠⚠ THE DEED PREVAILS: A PAIR WHERE THE DEED SAYS ONE OF THE TWO IS SOMETHING
 * OTHER THAN MARRIED IS NOT A COUPLE, whatever the origin (screen, GP1, names).
 * Replayed on 15/09/2026: two holders "célibataire" in the deed, a GP1
 * co-owner "Marie PETIT" whose name is the other's, and a MARIAGE was sent to
 * MyNotary between two people the deed calls single. Then, the same evening: a
 * mother "Veuve de Monsieur Jean MARTIN" (married name MARTIN) in joint
 * ownership with her son Paul MARTIN was married to him by the names, the
 * safeguard only knowing "célibataire".
 * The safeguard is `nonMarieSelonLActe` (widowed, divorced, PACS, single).
 * The rejected pair is returned separately (`ecarte`), with the deed's
 * statement, so the submission states the contradiction instead of hiding it;
 * `couple` is then null.
 *
 * ⚠⚠ AND BY THE SHARED PAIRING (`apparierParLeNom`, eighth round): a name from
 * the screen or GP1 that several holders can bear ("Pierre MARTIN" between
 * "Jean Pierre MARTIN" and "Pierre MARTIN") designates nobody: no couple,
 * nothing declared, and `ambigu` names the namesakes. Until then, "the first
 * found" married the son's wife to the father.
 *
 * ⚠⚠ AND NAMES ALONE MARRY NOBODY (ninth round of 15/09/2026): path 3 requires
 * a source STATING the marriage of the one bearing the married name
 * (`lActeDitLeMariage`, GP1 "Marié(e)" for the reliable holder, or an "ép. X"
 * document); and, for all three paths, GP1 saying the reliable holder is
 * widowed, divorced or PACS while the deed is silent rejects the pair as the
 * deed would (`situationGp1EcarteUnMariage`). The rejected pair is returned
 * with its reason, never hidden.
 *
 * ⚠⚠ A SINGLE COMPUTATION (rule 13 bis, ninth round): when the SCREEN HAS
 * SPOKEN (`lEcranAParle`), only its path counts: the pair it carries, or no
 * couple (the screen computes with this same function, on the same sources:
 * `coupleDeLEnvoi`). The GP1 and names paths are only replayed without a
 * screen (the route called by hand, the test bench). Until then the service
 * chained its three paths even when the screen had said "no couple", and could
 * declare a marriage the screen had not shown.
 */
export function coupleAmongHoldersWithReason(
  holders: HolderForCouple[],
  indices: {
    coupleDeLEcran?: { premier: string; second: string } | null;
    nomConjointGp1?: string | null;
    indexTitulaireGp1: number;
    /** What GP1 says of the status of the owner it knows (the reliable title holder). */
    situationGp1?: string | null;
    /** The screen has spoken: only its path counts (see above). */
    lEcranAParle?: boolean;
  }
) {
  const personNames = holders.map((d) => (isPerson(d) ? nameOf(d) : ""));
  const findIndexOf = (soughtName: string | null | undefined) => indexMatchedByName(personNames, soughtName);
  const valid = (first: number, second: number) =>
    first >= 0 && second >= 0 && first !== second && isPerson(holders[first]) && isPerson(holders[second]);
  // This type is the function's result: the other answers are narrower forms of it, so inference keeps it.
  const nothing: {
    couple: PrincipalCouple | null;
    ecarte: RejectedCouple | null;
    ambigu: AmbiguousCouple | null;
    /** The screen gave a pair where one name designates no principal of the submission: returned to be stated. */
    ecranSansPaire: { premier: string; second: string } | null;
    /**
     * The screen spoke WITHOUT a couple, yet the GP1 / names paths would give one
     * that nothing rules out: returned TO BE STATED, never declared (both
     * computations should match; if they diverge, the manager must know,
     * eleventh round).
     */
    nonTransporteParLEcran: PrincipalCouple | null;
  } = { couple: null, ecarte: null, ambigu: null, ecranSansPaire: null, nonTransporteParLEcran: null };
  const titleHolder = indices.indexTitulaireGp1;
  const gp1Status = (indices.situationGp1 ?? "").trim();
  const gp1Spouse = (indices.nomConjointGp1 ?? "").trim();
  /** Does GP1 name THIS holder as spouse (the only person pairing; an ambiguous name designates nobody)? */
  const gp1SpouseDesignated = (i: number) => {
    if (!gp1Spouse) return false;
    const r = indexMatchedByName([personNames[i] ?? ""], gp1Spouse);
    return r.index === 0 && r.ambigus.length === 0;
  };
  /** Does the deed itself name, in `i`'s status, the other member `autre` as spouse? */
  const deedNamesSpouse = (i: number, other: number) => {
    const d = holders[i];
    const a = holders[other];
    if (!d || !a || !deedStatesMarriage(d.statutMatrimonial)) return false;
    return statementNamesPerson(d.statutMatrimonial, { prenom: a.prenom, nom: a.nom, nomUsage: a.nomUsage });
  };
  /**
   * Does a source say THIS holder is married TO `autre`? (see `lActeDitLeMariage`).
   * ⚠⚠ GP1 "Marié(e)" for the reliable holder only corroborates the pair if the
   * spouse it NAMES is `autre` (twelfth round of 16/09/2026: a mother
   * "Marié(e)" to "Jean DURAND" in GP1 was married to her son by the names, the
   * source "stating the marriage" being turned against what it says).
   *
   * ⚠⚠ AND NEVER GP1 "MARIÉ(E)" WITHOUT A NAMED SPOUSE (decision 16 a, review of
   * 21/09/2026: "only GP1 « Marié(e) » WITH a NAMED spouse remains a source").
   * Until then, a mother silent in the deed, known to GP1 under her husband's
   * name (married name inferred from GP1, rule 32) and "Marié(e)" without a
   * spouse, in joint ownership with her son, was sent to the notary married TO
   * HER SON: both elements of the marriage (the married name and the status)
   * came from GP1 alone, and the marriage was declared on GP1 alone. The pair
   * stays "without source" (`sansSourceQuiDitLeMariage`), and
   * `gp1MarieSansConjoint` says why.
   */
  const statesMarried = (i: number, other: number) => {
    const d = holders[i];
    if (!d) return false;
    if (deedStatesMarriage(d.statutMatrimonial)) return true;
    if (i === titleHolder && titleHolder >= 0 && mynotaryMaritalStatusCode(gp1Status) === "marie") {
      return !!gp1Spouse && gp1SpouseDesignated(other);
    }
    return d.mariageDitParUnePiece === true;
  };
  /** GP1 says `i` (the reliable holder) is "Marié(e)" without naming a spouse, and the deed is silent on them. */
  const gp1MarriedWithoutSpouseFor = (i: number) =>
    i === titleHolder &&
    titleHolder >= 0 &&
    !gp1Spouse &&
    mynotaryMaritalStatusCode(gp1Status) === "marie" &&
    mynotaryMaritalStatusCode(holders[i]?.statutMatrimonial ?? null) === null
      ? { index: i, enonce: gp1Status }
      : null;
  /** The pair, or its rejection (the deed, GP1, the lack of a source). */
  const settle = (first: number, second: number, origin: PrincipalCouple["origine"]) => {
    const unmarried = [first, second]
      .filter((i) => notMarriedPerDeed(holders[i]?.statutMatrimonial))
      .map((i) => ({ index: i, enonce: (holders[i]?.statutMatrimonial ?? "").trim() }));
    // GP1 says the reliable holder is widowed, divorced or PACS, and the deed is
    // silent on them: the only source that speaks rejects the pair.
    const gp1RulesOut =
      titleHolder >= 0 &&
      (first === titleHolder || second === titleHolder) &&
      mynotaryMaritalStatusCode(holders[titleHolder]?.statutMatrimonial ?? null) === null &&
      gp1StatusRulesOutMarriage(gp1Status)
        ? { index: titleHolder, enonce: gp1Status }
        : null;
    // ⚠⚠ GP1 NAMES ANOTHER SPOUSE for the reliable holder, a pair member
    // (twelfth round): the pair is rejected, whatever its origin (screen, GP1,
    // names), unless the deed itself names the other member as spouse
    // ("épouse en secondes noces de Monsieur Paul MARTIN").
    const inPair = titleHolder >= 0 && (first === titleHolder || second === titleHolder);
    const otherMember = first === titleHolder ? second : first;
    // Does the deed also name the spouse GP1 names (the words of the GP1 name,
    // title removed, all in the holder's status)? Then both sources agree
    // against the pair, and the non-principal spouse is declared (thirteenth
    // round).
    const gp1Words = nameWords(gp1Spouse).filter((m) => !TITLES.has(m));
    const statusWords = new Set(nameWords(holders[titleHolder]?.statutMatrimonial ?? ""));
    const alsoNamedByDeed = gp1Words.length > 0 && gp1Words.every((m) => statusWords.has(m));
    const otherSpouse =
      inPair &&
      !!gp1Spouse &&
      !gp1SpouseDesignated(otherMember) &&
      !deedNamesSpouse(titleHolder, otherMember) &&
      !deedNamesSpouse(otherMember, titleHolder)
        ? { index: titleHolder, nom: gp1Spouse, nommeAussiParLActe: alsoNamedByDeed }
        : null;
    // ⚠⚠ THE DEED NAMES ANOTHER SPOUSE (thirteenth round of 16/09/2026): the
    // status of one of the two names someone ("Mariée à Monsieur Jean MARTIN
    // ...", `enonceNommeUnEpoux`) and that someone is not the other member
    // (`enonceNommeLaPersonne`): the pair is rejected, whatever its origin.
    // Until then `ditMarie` settled for "the deed says married", and a mother
    // married to Jean MARTIN according to the deed was sent married to her son
    // Paul MARTIN by the names (without GP1, or with a GP1 naming no spouse),
    // her regime written on the data record of a link their API did not remove
    // (until 21/09/2026). The deed prevails: even a GP1 naming the other member
    // does not restore the pair, the two sources contradict each other and it
    // is said (rule 22: observe, never decide).
    const namesAnother = (i: number, other: number) => {
      const d = holders[i];
      const a = holders[other];
      const status = (d?.statutMatrimonial ?? "").trim();
      // (A widow or a divorcee names her former husband: `nonMariesSelonLActe`
      // rejects them, not this safeguard.)
      if (!d || !a || !status || notMarriedPerDeed(status) || !statementNamesASpouse(status)) return null;
      if (statementNamesPerson(status, { prenom: a.prenom, nom: a.nom, nomUsage: a.nomUsage })) return null;
      return { index: i, enonce: status };
    };
    const deedNamesAnotherSpouse = namesAnother(first, second) ?? namesAnother(second, first);
    // ⚠⚠ TWO DIFFERENT REGIMES (thirteenth round): the deed states a regime for
    // each (French family or foreign law, `lireRegimeMatrimonial`) and the two
    // broad families differ (`grandeFamilleDuRegime`: legal, reduced to
    // acquests and community only are the same): each is married on their own
    // side, the pair is rejected. Until then the regime of the FIRST one stating
    // one went onto the data record of the mother / son link.
    const regimeOf = (i: number) => {
      const status = (holders[i]?.statutMatrimonial ?? "").trim();
      if (!status) return null;
      const readValue = readMatrimonialRegime(status);
      const familyName = regimeBroadFamily(readValue);
      if (!familyName || readValue.contradiction) return null;
      return { famille: familyName, formule: regimeWordingFromStatement(status) ?? status };
    };
    const firstRegime = regimeOf(first);
    const secondRegime = regimeOf(second);
    const differentRegimes =
      firstRegime && secondRegime && firstRegime.famille !== secondRegime.famille
        ? { premier: firstRegime.formule, second: secondRegime.formule }
        : null;
    // By names only: the one bearing the married name must be said married
    // (to the other) by a source. Otherwise the coincidence does not make a
    // marriage.
    const withoutSource = origin === "acte" && !statesMarried(first, second);
    // (GP1 "Marié(e)" without a named spouse for the bearer of the married
    // name: returned when it is what the pair lacked, never as a source.)
    const gp1MarriedWithoutSpouse = withoutSource ? gp1MarriedWithoutSpouseFor(first) : null;
    if (unmarried.length || gp1RulesOut || otherSpouse || deedNamesAnotherSpouse || differentRegimes || withoutSource) {
      return {
        couple: null,
        ecarte: {
          premier: first,
          second,
          origine: origin,
          nonMariesSelonLActe: unmarried,
          nonMarieSelonGp1: gp1RulesOut,
          sansSourceQuiDitLeMariage: withoutSource,
          gp1MarieSansConjoint: gp1MarriedWithoutSpouse,
          conjointGp1Autre: otherSpouse,
          acteNommeUnAutreEpoux: deedNamesAnotherSpouse,
          regimesDifferents: differentRegimes,
        },
        ambigu: null,
        ecranSansPaire: null,
        nonTransporteParLEcran: null,
      };
    }
    return {
      couple: { premier: first, second, origine: origin },
      ecarte: null,
      ambigu: null,
      ecranSansPaire: null,
      nonTransporteParLEcran: null,
    };
  };
  /** A name several holders can bear: stated, and nothing else. */
  const ambiguity = (origin: PrincipalCouple["origine"], name: string, candidateList: number[]) =>
    candidateList.length > 1
      ? {
          couple: null,
          ecarte: null,
          ambigu: { origine: origin, nom: name, candidats: candidateList },
          ecranSansPaire: null,
          nonTransporteParLEcran: null,
        }
      : null;

  // 1. The screen.
  const screen = indices.coupleDeLEcran;
  if (screen) {
    const first = findIndexOf(screen.premier);
    const second = findIndexOf(screen.second);
    const ambiguous = ambiguity("ecran", screen.premier, first.ambigus) ?? ambiguity("ecran", screen.second, second.ambigus);
    if (ambiguous) return ambiguous;
    if (valid(first.index, second.index)) return settle(first.index, second.index, "ecran");
    if (indices.lEcranAParle) return { ...nothing, ecranSansPaire: { premier: screen.premier, second: screen.second } };
  }

  /** Paths 2 (GP1) and 3 (names), as they settle. */
  const byGp1AndNames = () => {
    // 2. The GP1 spouse, when they are another principal.
    const spouse = (indices.nomConjointGp1 ?? "").trim();
    if (spouse) {
      const second = findIndexOf(spouse);
      const ambiguous = ambiguity("gp1", spouse, second.ambigus);
      if (ambiguous) return ambiguous;
      const first = titleHolder;
      if (second.index >= 0 && valid(first, second.index)) return settle(first, second.index, "gp1");
    }

    // 3. The names: one's married name is the other's family name
    //    (`coupleParmiLesMandants`, the screen's reader; a name borne by
    //    several other holders makes no couple). The safeguards (the deed,
    //    GP1, the source stating the marriage) are applied HERE by `trancher`
    //    (not in the adapter), so the rejected pair is RETURNED (`ecarte`) and
    //    the submission says why instead of staying silent.
    const pair = coupleAmongPrincipals(
      holders.map((d, index) => ({
        index,
        nom: nameOf(d),
        nomNaissance: d?.nom ?? null,
        nomUsage: d?.nomUsage ?? null,
        // A company is excluded by `coupleParmiLesMandants` as soon as `societe`
        // is not empty: any object is enough to say so. The predicate is the
        // only one (`estUnDetenteurSociete`), company name OR type.
        societe: isCorporateDeedHolder(d) ? {} : null,
      }))
    );
    if (pair && valid(pair[0].index, pair[1].index)) {
      return settle(pair[0].index, pair[1].index, "acte");
    }
    return nothing;
  };

  // ⚠⚠ THE SCREEN HAS SPOKEN AND GAVE NO COUPLE: nothing else is DECLARED (a
  // single computation), but the GP1 and names paths are replayed TO STATE
  // (eleventh round of 16/09/2026). From the GP screen (the only real path), a
  // REJECTED couple (the mother "Veuve" in GP1, silent in the deed; a pair
  // without source) or an AMBIGUOUS one (two namesakes) reached the service as
  // "no couple": the submission wrote "L'écran n'a établi aucun couple ..." in
  // green, no action, while the reason and the action ("À trancher pièces
  // ouvertes") only existed on the route called without a screen. The screen
  // computes with this same function on the same sources: what it rejected is
  // found here, stated, never declared; and if the paths gave a couple the
  // screen did not carry, it is returned separately to be stated.
  if (indices.lEcranAParle) {
    const toSay = byGp1AndNames();
    if (!toSay) return nothing;
    return {
      ...nothing,
      ecarte: toSay.ecarte,
      ambigu: toSay.ambigu,
      nonTransporteParLEcran: toSay.couple,
    };
  }

  const r = byGp1AndNames();
  return r ?? nothing;
}

/** The couple alone (see `coupleParmiLesDetenteursAvecMotif`): null when a source rejects it, none states it, or a name is ambiguous. */
export function coupleAmongHolders(
  holders: HolderForCouple[],
  indices: {
    coupleDeLEcran?: { premier: string; second: string } | null;
    nomConjointGp1?: string | null;
    indexTitulaireGp1: number;
    situationGp1?: string | null;
    lEcranAParle?: boolean;
  }
) {
  return coupleAmongHoldersWithReason(holders, indices).couple;
}

/**
 * WHICH OF THE NATURAL-PERSON HOLDERS IS THE OWNER GP1 KNOWS.
 *
 * GP1 holds the marital status, the spouse's name, the bank account and the
 * contact details of ONE person: the file's owner. The deed names the holders
 * in ITS order, and the two do not coincide (6836: the deed names Hao CHEN
 * first, GP1 holds Lan XU's civil status, and Hao CHEN was sent married "to
 * CHEN HAO", that is to himself).
 *
 * ⚠ FALLBACK TO THE FIRST when the GP1 name matches no holder (`trouve:
 * false`): it is the former behaviour, and it is still better than losing the
 * RIB and the contact details for lack of a pairing; the submission says so.
 *
 * ⚠⚠ BUT NO LINK LEAVES FROM A FALLBACK (15/09/2026, fourth round). `index` is
 * the fallback (the RIB, the contact details); `indexSur` is the only index a
 * civil-status link (MARIAGE, non-principal spouse) or GP1's civil status can
 * leave from: the one GP1 NAMES, or the deed's only holder when there is just
 * one (GP1 necessarily speaks of them). When GP1 names someone the deed does
 * not name among several holders, `indexSur` is -1: we do not know whom GP1
 * speaks of, and a marriage declared from the first principal to the spouse
 * GP1 names would be an invented value, which their API does not remove
 * (replayed on the fake: Paul MARTIN sent married to "Mr Amar HAMIDI", the
 * spouse of a "Jean DUPONT" absent from the deed).
 *
 * ⚠⚠ A SINGLE READER (rule 13 bis): the submission and the post-submission
 * check each copied this computation until 15/09/2026.
 *
 * ⚠⚠ AND UNDER THEIR MARRIED NAME TOO (rule 32, 15/09/2026, third round). When
 * GP1 holds the wife as owner 1 under her married name ("Louise BRUNET") and
 * the deed writes "Antoinette Louise LAMBERT", "first name last name" does not
 * pair (a single common word): the holder fell back to the FIRST principal,
 * the RIB, the contact details and GP1's civil status went to the husband, and
 * the step said "matches no holder" while "Propriétaires du dossier" had just
 * stated the merge. The holder's married name (written by the deed, or set by
 * `detenteursDeLEnvoi`) is therefore tried with each of their first names, as
 * the co-owners reader already does.
 *
 * ⚠⚠ AND BY THE SINGLE PAIRING OF A GP1 OWNER (`apparierCoproprietaireGp1`,
 * mandants.ts; fifteenth round of 16/09/2026, decision 15, rule 13 bis). Until
 * then this reader paired through `indexApparieParLeNom`, which falls back on
 * `memePersonne`: true on compound FIRST NAMES ALONE. A GP1 owner "Jean Pierre
 * DURAND" for a deed "Jean Pierre MARTIN" (silent on his status) was taken as
 * the RELIABLE holder, while the GP screen (through
 * `apparierCoproprietaireGp1`) showed him apart with the decision 15
 * discrepancy: the submission set GP1's civil status on MARTIN's record,
 * created a record for the spouse GP1 names and DECLARED a marriage from
 * MARTIN, with no step saying so (replayed on the fake by review 15). Two
 * pairings for the same question always diverge: the screen's one prevails
 * here, with its four bridges ("first name last name" under the deed's name,
 * the written married name, the inferred married name, the card both
 * spellings designate when the read documents are given). First names alone
 * under another name do not make a holder: `trouve: false`, `indexSur: -1`
 * (the fallback `index: 0` stays for the RIB and contact details, and it is
 * STATED), and `prenomsSeulsSousUnAutreNom` names the similar holder so the
 * submission writes the screen's discrepancy.
 */
export function gp1OwnerHolderIndex(
  naturalPersonHolders: Array<
    | { prenom?: string | null; nom?: string | null; nomUsage?: string | null; statutMatrimonial?: string | null }
    | null
    | undefined
  >,
  gp1: { bailleurPrenom?: string | null; bailleurNom?: string | null } | null | undefined,
  /** The read ID documents (`piecesIdentiteDeLEnvoi`), for the card bridge; without them, the three other bridges. */
  idDocuments?: Array<Record<string, unknown>> | null
) {
  const owner = { prenom: gp1?.bailleurPrenom ?? null, nom: gp1?.bailleurNom ?? null };
  const gp1Name = holderDisplayName(owner);
  /** The fallback is only reliable when the deed counts a single holder, and nothing contradicts it. */
  const fallback = (ambiguousList: number[] = [], firstNamesOnly: number[] = []) => {
    const indexOn = naturalPersonHolders.length <= 1 && !ambiguousList.length && !firstNamesOnly.length ? 0 : -1;
    // This type is the function's result: `retained` below is a narrower form of it, so inference keeps it.
    const holder: {
      index: number;
      nomGp1: string;
      trouve: boolean;
      indexSur: number;
      ambigus: number[];
      /** The holders sharing only their FIRST NAMES with the GP1 owner, under another name (decision 15): unpaired, to be stated. */
      prenomsSeulsSousUnAutreNom: number[];
      /**
       * ⚠⚠ THE PRINCIPAL WHO RECEIVES THE FILE'S BANK ACCOUNT, EMAIL AND PHONE
       * (sixteenth round of 16/09/2026, decision 15 applied to the GP1 owner
       * himself). The reliable holder when there is one; otherwise, when GP1 names
       * NOBODY (the standalone flow: the contact details are the file's, not a GP1
       * person's), the first principal as before; otherwise (GP1 names someone the
       * deed does not name, or several) NOBODY (-1): the mobile and the email
       * receive the e-signature code, setting them on someone else's record would
       * send the first principal's signature to another person's phone. Until
       * then, the `index` fallback (0) set them on the first principal.
       */
      coordonneesSur: number;
    } = {
      index: 0,
      nomGp1: gp1Name,
      trouve: false,
      indexSur: indexOn,
      ambigus: ambiguousList,
      prenomsSeulsSousUnAutreNom: firstNamesOnly,
      coordonneesSur: indexOn >= 0 ? indexOn : gp1Name ? -1 : 0,
    };
    return holder;
  };
  if (!gp1Name) return fallback();
  // Only the DEED's holders for the married-name inference (rule 32), like
  // `detenteursDeLEnvoi`: never the name of a principal only GP1 adds.
  const named = naturalPersonHolders.flatMap((d) => (d && !(d as { __deGp1?: true }).__deGp1 ? [d] : []));
  const idCards = Array.isArray(idDocuments) ? idDocuments : [];
  // "first name last name" as one string, like the screen (GP1 sometimes swaps
  // the two fields: "XU" as first name, "LAN" as last name; word order does not
  // count).
  //
  // ⚠⚠ ONLY THE DEED'S HOLDERS ARE CANDIDATES (sixteenth round, 16/09/2026,
  // measured on the real server by review 16): a principal only GP1 adds
  // (`__deGp1`, a co-owner sharing only first names under another name,
  // decision 15) cannot be the GP1 owner written under another name, and rule
  // 32 has no married name to infer for them. Until then they were candidates:
  // "Hugo Gilbert DUPONT" (added by GP1) was paired with "Hugo BRUNET" through
  // bridge no. 3 (first name Hugo + last name BRUNET of another holder), the GP1
  // owner written under the deed's EXACT name became AMBIGUOUS between Hugo
  // BRUNET and him, GP1's civil status no longer left, a step with an action
  // said "on ne sait pas de quel mandant GP1 parle" while the BRUNET / LAMBERT
  // marriage was declared alongside.
  const verdicts = naturalPersonHolders.map((d, index) => ({
    index,
    a:
      d && !(d as { __deGp1?: true }).__deGp1
        ? matchGp1CoOwner(d, named, gp1Name, {
            memeCarte: sameCardDesignated(idCards, d, owner),
          })
        : { apparie: false, par: null, nomUsage: null, prenomsSeulsSousUnAutreNom: false },
  }));
  const pairedList = verdicts.filter((v) => v.a.apparie);
  const retained = (i: number) => ({
    index: i,
    nomGp1: gp1Name,
    trouve: true,
    indexSur: i,
    ambigus: [],
    prenomsSeulsSousUnAutreNom: [],
    coordonneesSur: i,
  });
  if (pairedList.length === 1) return retained(pairedList[0].index);
  if (pairedList.length > 1) {
    // ⚠ Several holders paired (a father "Jean Pierre MARTIN" and his son
    // "Pierre MARTIN": GP1 "Pierre MARTIN" is "the same person" as both through
    // `memePersonne`): the one GP1 writes WORD FOR WORD, under their name or
    // their married name (eighth round); otherwise we do not guess, `ambigus`
    // so the submission says so.
    const exactOnes = pairedList.filter((v) => {
      const d = naturalPersonHolders[v.index]!;
      const usage = (d.nomUsage ?? "").trim();
      const firstNames = (d.prenom ?? "").split(/[\s,'-]+/).filter(Boolean);
      return (
        sameNameWordForWord(holderDisplayName(d), gp1Name) ||
        (!!usage && firstNames.some((p) => sameNameWordForWord(`${p} ${usage}`, gp1Name)))
      );
    });
    if (exactOnes.length === 1) return retained(exactOnes[0].index);
    // Failing that, the one GP1 writes under the deed's FAMILY NAME comes
    // before an INFERRED married name (sixteenth round): the inference is the
    // least reliable of the four bridges.
    const underName = pairedList.filter((v) => v.a.par === "nom");
    if (underName.length === 1) return retained(underName[0].index);
    return fallback(pairedList.map((v) => v.index));
  }
  return fallback(
    [],
    verdicts.filter((v) => v.a.prenomsSeulsSousUnAutreNom).map((v) => v.index)
  );
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WHAT WE SAY WHEN THE GP1 OWNER IS NOT RELIABLY DESIGNATED BY THE DEED:
 * A SINGLE TEXT FOR THE SUBMISSION AND FOR THE POST-SUBMISSION CHECK (decision
 * 16 b, seventeenth round of 16/09/2026, rule 13 bis).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Three cases, all "unreliable holder" (`indexTitulaireGp1(...).indexSur` <
 * 0): GP1 names an owner several deed holders can bear (namesakes), who shares
 * only FIRST NAMES with a holder under another name (decision 15), or who is
 * found under that name with NO holder; or GP1 names nobody while the deed
 * counts several holders. Then neither the file's bank account, email nor
 * phone goes onto a record, GP1's civil status is copied onto no record and no
 * marriage is declared from GP1: an action in MyNotary.
 *
 * Until the seventeenth round, the submission composed this text alone, and
 * the post-submission check only carried the caveat for the "first names only"
 * case: on a GP1 owner absent from the deed ("Paul DURAND" on a ROZE / GOURDON
 * deed, real server, review 17), the report asked each principal for email and
 * phone without saying why they are missing, and said nothing of the spouse
 * GP1 names. Returns null when the holder is reliable, or when GP1 carries
 * neither a name nor a civil status.
 */
export function gp1OwnerDeedDiscrepancy(
  titleHolder: {
    nomGp1: string;
    indexSur: number;
    ambigus: number[];
    prenomsSeulsSousUnAutreNom: number[];
    coordonneesSur: number;
  },
  naturalPersonHolders: Array<{ prenom?: string | null; nom?: string | null } | null | undefined>,
  gp1: { situationFamiliale?: string | null; nomConjoint?: string | null } | null | undefined
) {
  if (titleHolder.indexSur >= 0) return null;
  const gp1LandlordName = titleHolder.nomGp1;
  const gp1Spouse = (gp1?.nomConjoint ?? "").trim();
  const gp1HasCivilStatus = !!(gp1?.situationFamiliale ?? "").trim() || !!gp1Spouse;
  if (!gp1LandlordName && !gp1HasCivilStatus) return null;
  const nameOf = (i: number) => holderDisplayName(naturalPersonHolders[i]) || `mandant ${i + 1}`;
  const namesakes = titleHolder.ambigus.map(nameOf);
  const firstNamesOnly = titleHolder.prenomsSeulsSousUnAutreNom.map(nameOf);
  const who = gp1LandlordName
    ? namesakes.length
      ? `GP1 tient l'état civil de « ${gp1LandlordName} », et plusieurs détenteurs de l'acte peuvent porter ce nom (${namesakes.join(", ")}) sans qu'aucun l'écrive mot pour mot`
      : firstNamesOnly.length
        ? `⚠ GP1 tient l'état civil de « ${gp1LandlordName} », qui ne partage que ses prénoms avec ${firstNamesOnly.join(" et ")} (acte), sous un autre nom que ni l'acte, ni un nom d'usage, ni une pièce d'identité n'expliquent : il n'est pas fondu avec lui (la même personne sous un nom mal saisi dans GP1, ou une autre personne)`
        : `GP1 tient l'état civil de « ${gp1LandlordName} », qui ne se retrouve sous ce nom chez aucun détenteur de l'acte`
    : "GP1 tient un état civil sans nommer le propriétaire, et l'acte compte plusieurs détenteurs";
  // What does not leave from GP1: the signature contact details (and the RIB)
  // when GP1 names someone (`coordonneesSur` -1), the civil status when GP1
  // carries one. Each is an action in MyNotary.
  const unsetContactDetails = titleHolder.coordonneesSur < 0;
  const contactDetailsPart = unsetContactDetails
    ? "ni le compte bancaire, ni le courriel, ni le téléphone du dossier GP1 ne sont posés sur une fiche (on ne sait pas à qui ils sont, et le portable reçoit le code de signature électronique) : les coordonnées de signature de chaque mandant sont à renseigner chez MyNotary"
    : "le compte bancaire et les coordonnées du dossier sont posés sur le premier mandant";
  const text = `${who} : ${contactDetailsPart}, ${unsetContactDetails ? "et" : "mais"} ${
    gp1HasCivilStatus
      ? `${
          gp1Spouse
            ? `sa situation maritale et son conjoint (« ${gp1Spouse} ») ne sont repris`
            : "sa situation maritale n'est reprise"
        } sur aucune fiche et aucun mariage n'est déclaré d'après GP1 : on ne sait pas de quel mandant GP1 parle. À trancher avant signature, pièces ouvertes, et à compléter chez MyNotary si un conjoint doit y figurer.`
      : "rien d'autre n'est repris de GP1 pour l'état civil. À vérifier avant signature."
  }`;
  return { qui: who, gp1PorteUnEtatCivil: gp1HasCivilStatus, coordonneesNonPosees: unsetContactDetails, texte: text };
}

/**
 * DOES GP1 NAME A SPOUSE WHO IS NOT A PRINCIPAL? The GP1 holder is married
 * ("Marié(e)") to someone GP1 names and the deed does not count among the
 * holders (6273: "Mr Amar HAMIDI"). On 6836, the named spouse IS another
 * principal: it is then not a non-principal spouse.
 *
 * ⚠⚠ AND NEVER WHEN THE DEED SAYS THE HOLDER IS SOMETHING OTHER THAN MARRIED.
 * The deed prevails on civil status: their record leaves with the deed's
 * status (`fichePersonneDeLEnvoi`), and a spouse created from GP1 then a
 * MARIAGE declared on top would be an invented value. Until 15/09/2026 the
 * safeguard only covered "célibataire", and it lived in the submission service
 * alone: a principal the deed calls "Veuve" and GP1 "Marié(e)" to someone was
 * sent married to her deceased spouse on a notarial mandate, while the
 * post-submission check, lacking the safeguard, asked for the marriage link as
 * an empty field. The holder (`options.titulaire`) is the one whose civil
 * status GP1 holds: divorced, widowed, PACS, single according to the deed, no
 * spouse is retained; married or silent, GP1 completes.
 *
 * ⚠⚠ A SINGLE READER (rule 13 bis): the submission and the post-submission
 * check each copied this condition until 15/09/2026.
 *
 * ⚠⚠ AND NEVER ON A GUESSED HOLDER (`titulaireSur: false`, fourth round): when
 * GP1 names an owner the deed does not name among several holders
 * (`indexTitulaireGp1(...).indexSur === -1`), we do not know whose spouse GP1
 * holds. No spouse is retained, the submission says so.
 */
export function gp1NonPrincipalSpouse(
  gp1: { situationFamiliale?: string | null; nomConjoint?: string | null } | null | undefined,
  holders: Array<{ prenom?: string | null; nom?: string | null } | null | undefined>,
  options?: { titulaire?: { statutMatrimonial?: string | null } | null; titulaireSur?: boolean }
) {
  if (options?.titulaireSur === false) return false;
  const spouseName = (gp1?.nomConjoint ?? "").trim();
  if (!spouseName) return false;
  // (The same status reader as `ditMarie` and `fichePersonneDeLEnvoi`, rule 13
  // bis; until the review of 21/09/2026, a separate `/mari/i`.)
  if (mynotaryMaritalStatusCode(gp1?.situationFamiliale ?? null) !== "marie") return false;
  const deedCode = mynotaryMaritalStatusCode(options?.titulaire?.statutMatrimonial ?? null);
  if (deedCode !== null && deedCode !== "marie") return false;
  return !spouseIsAlreadyPrincipal(
    spouseName,
    holders.filter((d) => !!d)
  );
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ IS THE NON-PRINCIPAL SPOUSE DECLARED? A SINGLE READER for the submission
 * AND the post-submission check (rule 13 bis, thirteenth round of 16/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Never when a couple is established (the marriage is declared between the two
 * principals); never when the pair was rejected because GP1 names, for the
 * holder, a spouse who is not the co-principal paired by names WITHOUT the
 * deed also naming that spouse (the two sources contradict each other: nothing
 * is declared, neither the marriage with the co-principal nor a record for the
 * third party, and the submission says so as an action); otherwise
 * `conjointNonMandantSelonGp1`.
 *
 * Until the thirteenth round, only the service carried this rule (twelfth
 * round): the post-submission check took the GP1 spouse as established and
 * asked for "Conjoint rattaché (lien de mariage)" as an empty field where the
 * submission had knowingly decided to declare nothing (replayed on the real
 * server on 16/09/2026, 6587 with GP1 "Louise DURAND"). `motifDuRefus` carries
 * what the check puts as a caveat.
 */
export function nonPrincipalSpouseToDeclare(
  coupleComputation: { couple: PrincipalCouple | null; ecarte: RejectedCouple | null },
  gp1: { situationFamiliale?: string | null; nomConjoint?: string | null } | null | undefined,
  holders: Array<{ prenom?: string | null; nom?: string | null } | null | undefined>,
  options?: { titulaire?: { statutMatrimonial?: string | null } | null; titulaireSur?: boolean }
) {
  if (coupleComputation.couple) return { declare: false, conjointGp1Autre: null };
  const other = coupleComputation.ecarte?.conjointGp1Autre ?? null;
  if (other && !other.nommeAussiParLActe) return { declare: false, conjointGp1Autre: other };
  const toDeclare: { declare: boolean; conjointGp1Autre: RejectedCouple["conjointGp1Autre"] } = {
    declare: gp1NonPrincipalSpouse(gp1, holders, options),
    conjointGp1Autre: null,
  };
  return toDeclare;
}

/**
 * WHAT THE DEED SAYS OF A HOLDER'S STATUS, AND WHAT CAN BE DECLARED FROM IT.
 *
 *  - "Célibataire": the CELIBATAIRE link, which attaches nobody;
 *  - "Marié(e)": nothing here, the marriage is declared with the other spouse
 *    (the couple, or the non-principal spouse); `motif: 'marie'` so the
 *    submission says, lacking a known spouse, that it does not know with whom;
 *  - divorced, divorce pending, PACS, widowed: nothing, these links need the
 *    other person's record, which the file does not carry;
 *  - nothing stated, or a statement `codeSituationMaritale` does not
 *    recognise: `motif: 'muet'`, with the raw statement when there is one.
 *
 * ⚠ Always from the DEED (`statutMatrimonial`), never from GP1.
 */
export function maritalStatusLinkToDeclare(
  holderItem: { statutMatrimonial?: string | null },
  /**
   * The status the manager confirmed on the screen (a MyNotary code), read only when the deed is silent: a
   * person confirmed single is then declared single, as a deed saying so would.
   */
  confirmedOnScreen?: string | null
) {
  const statement = (holderItem.statutMatrimonial ?? "").trim() || null;
  const code = mynotaryMaritalStatusCode(statement) ?? (statement === null ? confirmedMaritalCode(confirmedOnScreen) : null);
  let link: { lien: "CELIBATAIRE" } | { lien: null; motif: "marie" | "autre-situation" | "muet"; enonce: string | null };
  if (code === "celibataire") link = { lien: MYNOTARY_LINK_TYPE.CELIBATAIRE };
  else if (code === "marie") link = { lien: null, motif: "marie", enonce: statement };
  else if (code === null) link = { lien: null, motif: "muet", enonce: statement };
  else link = { lien: null, motif: "autre-situation", enonce: statement };
  return link;
}

/*
 * "The candidate this name designates" (`apparierParLeNom`, written here in the
 * sixth round for the capacity lines) lives in `identite-nom.ts` since the
 * eighth round of 15/09/2026: it is the repository's ONLY person pairing (the
 * couple, the GP1 holder, the spouse, the card, the capacity line, the screen,
 * the check), exported by the domain index.
 */

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE SUBMISSION COUPLE: A SINGLE COMPUTATION FOR THE SCREEN, THE
 * SUBMISSION AND THE CHECK (rule 13 bis, ninth round of 15/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Until then the GP screen computed the couple with its own code (the document
 * registry, `leMandantQueLeConjointDesigne`, a separate pairing), the service
 * with its own, and the two had already diverged (rule 32, first round). A
 * marriage is an irrevocable link at the notary: it is computed in ONE place
 * only, here, on the SAME sources the submission reads:
 *
 *  - the submission holders (`detenteursDeLEnvoi`: the deed completed by GP1,
 *    the married name inferred by rule 32), the natural persons;
 *  - the owner GP1 knows (`indexTitulaireGp1`, the RELIABLE holder only: never
 *    a couple from a guessed principal), their status and the spouse it names;
 *  - the read ID documents: the one naming each holder, and the married name
 *    it ATTESTS through "ép." (`nomDUsageAttesteParLaPiece`): it completes a
 *    married name neither the deed nor GP1 give (6718: "BONNET ép.
 *    BOISSONNADE" on the card, the deed silent), and it is the source stating
 *    the marriage.
 *
 * `liens` is what the screen carried: `undefined` when the screen has not
 * spoken (the route called by hand, the test bench: the three paths chain);
 * an object (even `{ couple: null }`) when it has spoken: only its path
 * counts. The screen itself calls with `undefined`.
 */
export function submissionCouple(
  ext: SubmissionExtraction | null | undefined,
  naturalPersonHolders: Array<SubmissionHolder | null | undefined>,
  gp1:
    | {
        situationFamiliale?: string | null;
        nomConjoint?: string | null;
        bailleurPrenom?: string | null;
        bailleurNom?: string | null;
      }
    | null
    | undefined,
  links: { couple?: { premier: string; second: string } | null } | null | undefined
) {
  const idDocuments = submissionIdDocuments(ext);
  const fileIdCard = ext?.cni && typeof ext.cni === "object" ? (ext.cni as Record<string, unknown>) : null;
  const forCouple: HolderForCouple[] = naturalPersonHolders.map((d, i) => {
    if (!d) return {};
    const base: HolderForCouple = {
      prenom: d.prenom ?? null,
      nom: d.nom ?? null,
      nomUsage: d.nomUsage ?? null,
      raisonSociale: d.raisonSociale ?? null,
      type: d.type ?? null,
      statutMatrimonial: d.statutMatrimonial ?? null,
    };
    if (isCorporateDeedHolder(d)) return base;
    // The document that NAMES this holder (never a namesake's), and what it
    // attests: "ép. X".
    // (The other holders, by the index of the SAME list: until then a list
    // without the gaps was filtered by `k !== i`, and the index no longer
    // targeted the right one as soon as an entry was null, thirteenth round.)
    const idCard = holderIdDocument(idDocuments, d, {
      nombreDeDetenteurs: naturalPersonHolders.length,
      cniDuDossier: fileIdCard,
      autresDetenteurs: naturalPersonHolders.flatMap((x, k) => (k !== i && x ? [x] : [])),
    });
    const attested = marriedNameAttestedByIdDocument(idCard);
    // ⚠⚠ THE DOCUMENT'S "MARRIED NAME" FIELD GIVES THE CANDIDATE NAME (tenth
    // round, 16/09/2026, 6029): when neither the deed nor GP1 give a married
    // name, the field of the card naming this holder gives it ("PELLAN" for Mme
    // MOULIN), through the screen's reader (`nomDUsageDesCasesDeLaPiece`). It
    // does not STATE the marriage (a widow, a divorcee also carry a bare
    // field): `mariageDitParUnePiece` stays reserved to the "ép." mention, and
    // the corroboration `trancher` requires (the deed, GP1 for the reliable
    // holder, "ép.") works as before. On 6029, the deed states both spouses;
    // without it the pair would stay "without source".
    const inFields = usageNameFromIdDocumentFields(idCard);
    // A field that is only the holder's family name says nothing.
    const fieldCandidate = inFields && !eitherNameContainsOther(inFields, d.nom) ? inFields : null;
    const usage = (base.nomUsage ?? "").trim();
    // The document's married name completes what the deed and GP1 do not give;
    // it never overwrites a married name written by the deed. The "ép."
    // mention comes before the bare field.
    const usageName = usage || attested || fieldCandidate || "";
    if (!usageName) return base;
    return {
      ...base,
      nomUsage: usageName,
      ...(attested ? { mariageDitParUnePiece: sameNameWordForWord(usageName, attested) } : {}),
    };
  });
  // The same holder computation as the submission (`titulaireGp1Parmi(aCreer,
  // gp1, pieces)`), on the same list, gaps included, with the read documents
  // (the card bridge).
  const titleHolder = gp1OwnerHolderIndex(naturalPersonHolders, gp1, idDocuments);
  const screenHasSpoken = links !== undefined && links !== null;
  const r = coupleAmongHoldersWithReason(forCouple, {
    coupleDeLEcran: links?.couple ?? null,
    lEcranAParle: screenHasSpoken,
    nomConjointGp1: gp1?.nomConjoint ?? null,
    indexTitulaireGp1: titleHolder.indexSur,
    situationGp1: gp1?.situationFamiliale ?? null,
  });
  const couple: ReturnType<typeof coupleAmongHoldersWithReason> & {
    /** The holders as the couple saw them (including the married name attested by a document). */
    detenteurs: HolderForCouple[];
  } = { ...r, detenteurs: forCouple };
  return couple;
}

/**
 * WHAT THE DWELLING DECLARES OF ITS ANNEX LOTS, according to THE DEED.
 *
 *  - `aRelier`: the annexes kept on the screen (those with a record in
 *    MyNotary), in deed order, each to be linked to the dwelling by a
 *    LOT_ANNEXE link;
 *  - `decochees`: the annexes the deed designates but the manager unchecked:
 *    no record, no link, and named so we know they exist;
 *  - `aucun`: "no annex lot" (AUCUN_LOT_ANNEXE) is only declared if THE DEED
 *    designates a single lot, the dwelling. That is what the deed says.
 *
 * ⚠⚠ "NONE" IS DECIDED ON THE DEED'S LOTS, NEVER ON THE KEPT LOTS. A garage
 * unchecked on the screen still exists in the deed: declaring "no annex lot"
 * would be a false statement, worse than silence. And a deed designating NO
 * lot (silent reading, house without lots) says nothing of annexes: nothing
 * is declared either, `aucun` stays false.
 *
 * Same sorting as the records (`separerLots`): `aRelier` are the same objects,
 * in the same order, as the annexes whose records the submission creates.
 *
 * ⚠⚠ AND ON BOTH SOURCES (rule 18, 15/09/2026, fourth round): GP1 sometimes
 * entrusts annexes the deed does not contain ("Cave, Garage" in
 * `bien.annexes`, flagged by the screen, never invented). Declaring "no annex
 * lot" at the notary when GP1 names some would be an assertion on a single
 * source (which their API did not remove, until 21/09/2026).
 * `confieesParGp1Introuvables` carries these labels (the reader is
 * `lotsConfiesSelonGp1`, the screen's one); when the list is not empty, the
 * submission declares nothing and names both sources. `aucun` stays what THE
 * DEED says.
 */
export function annexLotsDeclaration(
  deedLots: Lot[] | null | undefined,
  excludedLots?: string[] | null,
  gp1Annexes?: string | null
) {
  const deed = splitDwellingAndAnnexLots(deedLots);
  const retainedList = splitDwellingAndAnnexLots(deedLots, excludedLots);
  const toLink = retainedList.annexes;
  const unchecked = deed.annexes.filter((l) => !toLink.includes(l));
  const lots = Array.isArray(deedLots) ? deedLots : [];
  const gp1EntrustedNotFound = lotsEntrustedPerGp1(lots, gp1Annexes ?? null, (l) => l === deed.principal).introuvables;
  return {
    aucun: deed.principal !== null && deed.annexes.length === 0,
    aRelier: toLink,
    decochees: unchecked,
    confieesParGp1Introuvables: gp1EntrustedNotFound,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * WHAT THE SUBMISSION BUILDS, SHARED WITH THE POST-SUBMISSION CHECK (rule 13 bis).
 *
 * The compliance report (`controle.service.ts`) compares what MyNotary kept
 * with what the submission built. As long as this construction lived in the
 * submission service alone, the check held a COPY of it: the principals GP1
 * adds to the deed, the ID document naming each, the marriage's civil status,
 * the company's record and its manager's. Two copies of one rule always
 * diverge (the MRZ reader diverged for six weeks between the two flows), and
 * a check comparing against something other than what was sent produces false
 * discrepancies en masse.
 *
 * Since 15/09/2026, these steps live HERE, called by the submission AND by the
 * check. None calls the network: everything is computed on the snapshot.
 * ═══════════════════════════════════════════════════════════════════════════ */

/** A co-owner as GP1 holds them (`authentication_otherowner`). */
export type Gp1CoLandlord = {
  civilite?: string | null;
  prenom?: string | null;
  nom?: string | null;
  email?: string | null;
  telephone?: string | null;
  dateNaissance?: string | null;
  adresse?: string | null;
  codePostal?: string | null;
  ville?: string | null;
};

/**
 * A holder as the submission handles them: the deed's one, completed with what
 * GP1 knows of them, or added from GP1 when the deed does not name them. The
 * values GP1 returns can be `null`: `construireFichePersonne` reads them as
 * absent (it only uses `??`).
 */
export type SubmissionHolder = {
  type?: string | null;
  prenom?: string | null;
  nom?: string | null;
  nomUsage?: string | null;
  civilite?: string | null;
  dateNaissance?: string | null;
  domicile?: string | null;
  email?: string | null;
  telephone?: string | null;
  profession?: string | null;
  statutMatrimonial?: string | null;
  mariageLieu?: string | null;
  mariageDate?: string | null;
  protection?: string | null;
  raisonSociale?: string | null;
  siret?: string | null;
  adresseSiege?: string | null;
  capital?: string | null;
  quotePart?: string | null;
  /** True for an owner only GP1 names (absent from the deed). */
  __deGp1?: true;
  /**
   * ⚠⚠ True when `nomUsage` was INFERRED from another holder's name (rule 32,
   * bridge no. 3 of `apparierCoproprietaireGp1`) and not read on the deed nor
   * on a document (review of 21/09/2026, round 2). The matching keeps it (GP1
   * knows the person under that name); the RECORD only sets this name as
   * married name if a source establishes the marriage (see `fichePersonneDeLEnvoi`).
   */
  __nomUsageDeduit?: true;
  [other: string]: unknown;
};

/**
 * THE STABLE KEY OF A PRINCIPAL'S RECORD IN MYNOTARY (15/09/2026, fourth
 * round): "nom|prénoms|naissance", read on the record AS IT LEAVES (`nom`,
 * `prenoms`, `informations_personnelles_date_naissance` of
 * `construireFichePersonne`: it is the ONLY birth-date identifier the
 * personne.json schema knows), without accents or case.
 *
 * ⚠⚠ THE DATE IS READ UNDER ITS MYNOTARY IDENTIFIER, NOT UNDER `date_naissance`
 * (fifth round, 15/09/2026): the key read a key the record never carries, so
 * the date never settled anything, and two namesakes (father and son "Jean
 * MARTIN" in joint ownership) had the SAME key: a deed re-read in the other
 * order made the son's record receive the father's identity by PUT.
 * `date_naissance` stays accepted for a hand-made key.
 *
 * ⚠⚠ NEVER BY RANK AMONG THE PRINCIPALS. Until then the principals' record
 * memory was aligned by index on `aCreer`: a deed re-read in the other order,
 * a holder recognised as a company, a GP1 co-owner merged by rule 32, and a
 * principal's record received another's identity by PUT, while their PUT
 * merges: the married name, the spouse, the former occupant's address stayed
 * under the new name, and the link memory (MARIAGE from/to by identifier)
 * described a marriage between records one of which had changed person. It is
 * the same defect as the one judged blocking for annexes in the third round
 * (`cleDuLotDansLActe`).
 */
export function principalRecordKey(record: {
  nom?: unknown;
  prenoms?: unknown;
  informations_personnelles_date_naissance?: unknown;
  date_naissance?: unknown;
  [other: string]: unknown;
}) {
  // What a record field WRITES: a string as is, a number or a boolean as the
  // record writes them (a re-read record comes from their API's JSON). An
  // empty, absent field, or one carrying anything other than text writes
  // nothing in the key.
  const fieldText = (v: unknown) => {
    if (typeof v === "string") return v;
    if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") return String(v);
    return "";
  };
  const bare = (v: unknown) =>
    fieldText(v)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9-]+/g, " ")
      .trim();
  const birth = record.informations_personnelles_date_naissance ?? record.date_naissance;
  return `${bare(record.nom)}|${bare(record.prenoms)}|${bare(birth)}`;
}

/**
 * Do two keys designate the same principal? The name must be the same; then
 * the birth date settles it when both carry it (two namesakes are not
 * confused), otherwise the first names ("first name last name" through
 * `memePersonne`, word order not counting: a submission without a read card
 * lacks the date, the next one has it).
 */
export function samePrincipalRecordKey(a: string, b: string) {
  const [nameA = "", firstNamesA = "", dateA = ""] = a.split("|");
  const [nameB = "", firstNamesB = "", dateB = ""] = b.split("|");
  if (!nameA || nameA !== nameB) return false;
  if (dateA && dateB) return dateA === dateB;
  if (!firstNamesA && !firstNamesB) return true;
  return isSamePerson(`${firstNamesA} ${nameA}`, `${firstNamesB} ${nameB}`);
}

/** A holder's "first name last name", or an empty string. */
export function holderDisplayName(d: { prenom?: string | null; nom?: string | null } | null | undefined) {
  return [d?.prenom, d?.nom].filter(Boolean).join(" ").trim();
}

/**
 * THE SUBMISSION'S PRINCIPALS: the deed's holders, completed by GP1.
 *
 * ⚠⚠ GP1 HAS TWO OWNERS, AND THEY ARE TWO PRINCIPALS (the agency, 27/08/2026:
 * "ici on a 2 propriétaires, ce sont donc 2 mandants"). The deed sometimes
 * names both, sometimes not; GP1 keeps them up to date with their contact
 * details. So the deed's holders are completed with the GP1 owners missing
 * from it, never the reverse: the deed stays the civil-status source.
 *
 * ⚠⚠ GP1 COMPLETES EVERY HOLDER, NOT ONLY THE ONES IT ADDS. Finding by the agency
 * of 28/08/2026, with its MyNotary screenshot: Hao CHEN's record asked in
 * orange for title, birth date, birth city, nationality and email, all of
 * which GP1 holds on `authentication_otherowner`. These values were only
 * copied for co-landlords ABSENT from the deed. The two sources CROSS: the
 * deed stays master of what it states, GP1 fills what the deed leaves empty
 * and a notary never writes (email, mobile). We complete, never overwrite.
 *
 * Pairing is done through `memePersonne` (word order does not count: GP1
 * writes "CHEN HAO" where the deed writes "Hao CHEN").
 *
 * ⚠⚠ THE MARRIED NAME IS NOT ANOTHER PERSON (the agency's rule 32, coded on the GP
 * screen on 11/09/2026, `mandantsDuDossier`). On 6587, the deed carries
 * "Antoinette Louise LAMBERT, mariée" without a married name, and GP1 carries
 * "Louise BRUNET": BRUNET is the family name of Hugo, the other holder, and
 * Louise is one of Antoinette's first names. It is the same woman under her
 * married name. Until 15/09/2026, this reader only looked at "first name last
 * name" and ADDED "Louise BRUNET" as a THIRD principal: one more LANDLORD
 * record, declared capable, on a two-signatory mandate. The same step as the
 * screen applies here (rule 13 bis): a GP1 co-owner written "<a first name of
 * the holder> <name of ANOTHER holder>" COMPLETES that holder, and their
 * married name is kept; they are not added.
 *
 * ⚠⚠ AND THE INFERENCE IS THAT OF `nomDUsageDeduitParGp1` (mandants.ts), THE
 * SAME AS THE SCREEN, with its safeguard: nothing is inferred when the deed
 * says "célibataire" (the deed prevails on civil status, a coincidence of
 * names marries nobody). Each merge is returned (`fusionnesDepuisGp1`) so the
 * submission STATES it: a GP1 owner silently vanishing from the list is not
 * acceptable.
 *
 * ⚠⚠ RULE 32 ALSO APPLIES TO THE GP1 OWNER HIMSELF (15/09/2026, third round).
 * Until then only the co-owners (`coBailleurs`) went through the inference:
 * when GP1 holds the wife as owner 1 under her married name ("Louise BRUNET")
 * and the husband as co-owner, no holder received the married name, and
 * `indexTitulaireGp1` did not find Madame. The GP1 owner's name
 * (`bailleurPrenom`, `bailleurNom`) therefore enters the inference, as on the
 * screen (`mandantsDuDossier` receives the GP1 landlord at the head of
 * `nomsGp1`).
 *
 * ⚠⚠ A SINGLE PAIRING, THE SAME AS THE SCREEN (`apparierCoproprietaireGp1`,
 * mandants.ts, fourteenth round of 16/09/2026, rule 13 bis): the deed's "first
 * name last name", the written then inferred married name, and the CARD both
 * spellings designate (bridge no. 4, which only the screen had: "Sophea KEO"
 * in the deed, "Sophea Faure" in GP1, the card carries both names) when the
 * read documents are given. And a GP1 co-owner sharing only FIRST NAMES with
 * a holder, under another family name nothing explains, is no longer silently
 * merged (the agency's decision 15): they are ADDED as a principal only GP1 names,
 * returned in `nonFondusParLesPrenoms` so the submission says so, and their
 * contact details go onto no other record.
 */
/**
 * Does a read document name this person? Their FAMILY NAME, word for word, on
 * one of the card's lines (name, birth name, married name: Mme KEO's card
 * carries KEO and FAURE), AND their first name among the card's. The family
 * name is required: first names alone ("JEAN PIERRE MARTIN" on the card for
 * "Jean Pierre DURAND" in GP1) make no bridge, otherwise the card would redo
 * the merge decision 15 forbids.
 */
function cardNamesPerson(c: Record<string, unknown>, person: { prenom?: string | null; nom?: string | null }) {
  const name = (person.nom ?? "").trim();
  const firstName = (person.prenom ?? "").trim();
  const cardFirstNames = typeof c.prenoms === "string" ? c.prenoms : "";
  const cardNames = [c.nom, c.nomNaissance, c.nomUsage].flatMap((n) => (typeof n === "string" && n.trim() ? [n] : []));
  if (!name || !cardNames.length) return false;
  const bearsName = cardNames.some((n) => eitherNameContainsOther(n, name));
  const bearsFirstName = !firstName || (!!cardFirstNames && isSamePerson(cardFirstNames, firstName));
  return bearsName && bearsFirstName;
}

/**
 * The card bridge (no. 4 of `apparierCoproprietaireGp1`): one read document
 * names this holder (under the deed's name) AND what GP1 writes (under their
 * married name, or their name). A SINGLE reader for the co-owners
 * (`detenteursDeLEnvoi`) and the GP1 owner himself (`indexTitulaireGp1`).
 */
function sameCardDesignated(
  idCards: Array<Record<string, unknown>>,
  d: { prenom?: string | null; nom?: string | null; raisonSociale?: string | null; type?: string | null },
  gp1Person: { prenom?: string | null; nom?: string | null }
) {
  if (!idCards.length || isCorporateDeedHolder(d)) return false;
  return idCards.some((c) => cardNamesPerson(c, d) && cardNamesPerson(c, gp1Person));
}

export function submissionHolders(
  deed: { detenteurs?: unknown; citationAcquereur?: unknown } | null | undefined,
  gp1:
    | {
        coBailleurs?: Gp1CoLandlord[] | null;
        bailleurPrenom?: string | null;
        bailleurNom?: string | null;
      }
    | null
    | undefined,
  /**
   * The file's read ID documents (`piecesIdentiteDeLEnvoi`), for the card
   * bridge: without them, only the three other bridges.
   */
  idDocuments?: Array<Record<string, unknown>> | null
) {
  const quote = typeof deed?.citationAcquereur === "string" ? deed.citationAcquereur : null;
  // A natural person whose status field the reading left empty takes the one the appearance clause states for them
  // (file 3313, 10/12/2026): the deed states it, it is the deed's word.
  const deedHolders: SubmissionHolder[] = Array.isArray(deed?.detenteurs)
    ? (deed.detenteurs as SubmissionHolder[])
        .filter((d) => !!d && typeof d === "object")
        .map((d) => {
          if ((d.statutMatrimonial ?? "").trim() || isCorporateDeedHolder(d)) return d;
          const fromQuote = maritalStatusInDeedQuote(quote, d);
          return fromQuote ? { ...d, statutMatrimonial: fromQuote } : d;
        })
    : [];
  const coLandlords: Gp1CoLandlord[] = Array.isArray(gp1?.coBailleurs) ? gp1.coBailleurs : [];
  const idCards = Array.isArray(idDocuments) ? idDocuments : [];

  /** The card bridge (no. 4), the same reader as the GP1 holder (`memeCarteDesigne`). */
  const sameCard = (d: SubmissionHolder, coOwner: { prenom?: string | null; nom?: string | null }) =>
    sameCardDesignated(idCards, d, coOwner);

  /**
   * Is this GP1 co-owner this holder? The reader shared with the screen,
   * passing "first name last name" AS ONE STRING as the screen does (fifteenth
   * round): GP1 sometimes swaps the two fields ("XU" as first name, "LAN" as
   * last name, 6836), and word order must not count.
   */
  const paired = (d: SubmissionHolder, c: Gp1CoLandlord) =>
    matchGp1CoOwner(d, deedHolders, holderDisplayName(c), {
      memeCarte: sameCard(d, { prenom: c.prenom ?? null, nom: c.nom ?? null }),
    });

  const gp1OfThisHolder = (d: SubmissionHolder) => {
    for (const c of coLandlords) {
      const a = paired(d, c);
      if (a.apparie) return { c, nomUsage: a.nomUsage, parNomDUsageDeduit: a.par === "deduit" };
    }
    return undefined;
  };
  /** The GP1 co-owners not merged by first names alone, with the holder resembling them. */
  const unmerged = new Map<Gp1CoLandlord, SubmissionHolder>();
  const missing = coLandlords.filter((c) => {
    const name = holderDisplayName(c);
    if (!name) return false;
    const verdicts = deedHolders.map((d) => ({ d, a: paired(d, c) }));
    if (verdicts.some((v) => v.a.apparie)) return false;
    const resembles = verdicts.find((v) => v.a.prenomsSeulsSousUnAutreNom);
    if (resembles) unmerged.set(c, resembles.d);
    return true;
  });

  const mergedFromGp1: Array<{ nomGp1: string; detenteur: SubmissionHolder; nomUsage: string }> = [];
  const completeOnes: SubmissionHolder[] = deedHolders.map((d) => {
    const found = gp1OfThisHolder(d);
    if (!found) return d;
    const g = found.c;
    const complete: SubmissionHolder = {
      ...d,
      // The married name GP1 knows her under (rule 32), when the deed does not
      // write it: it is what paired, and the screen shows it as is. (Marked
      // INFERRED: the record only sets it as married name if a source
      // establishes the marriage, review of 21/09/2026.)
      ...(found.nomUsage && !(d.nomUsage ?? "").trim()
        ? { nomUsage: found.nomUsage, ...(found.parNomDUsageDeduit ? { __nomUsageDeduit: true as const } : {}) }
        : {}),
      // What the deed does not give: we complete, never overwrite.
      civilite: d.civilite ?? g.civilite ?? null,
      dateNaissance: d.dateNaissance ?? g.dateNaissance ?? null,
      domicile: d.domicile ?? ([g.adresse, g.codePostal, g.ville].filter(Boolean).join(" ") || null),
      // A notarial deed carries neither email nor mobile: they always come
      // from GP1, and they condition the e-signature.
      email: d.email ?? g.email ?? null,
      telephone: d.telephone ?? g.telephone ?? null,
    };
    if (found.parNomDUsageDeduit && found.nomUsage) {
      mergedFromGp1.push({ nomGp1: holderDisplayName(g), detenteur: complete, nomUsage: found.nomUsage });
    }
    return complete;
  });
  // The GP1 owner himself, under his married name (rule 32): a holder that
  // neither the deed nor a co-owner gave a married name, and that GP1 knows as
  // "<one of their first names> <name of another holder>".
  const gp1LandlordName = holderDisplayName({ prenom: gp1?.bailleurPrenom ?? null, nom: gp1?.bailleurNom ?? null });
  const completeWithLandlord: SubmissionHolder[] = completeOnes.map((d) => {
    if (!gp1LandlordName || isCorporateDeedHolder(d) || (d.nomUsage ?? "").trim()) return d;
    // The same reader as for a co-owner: only the INFERRED married name (rule
    // 32) is kept here (the GP1 owner completes nothing else: their contact
    // details are the file's, set on the holder).
    const a = matchGp1CoOwner(d, deedHolders, gp1LandlordName, {
      memeCarte: sameCard(d, { prenom: gp1?.bailleurPrenom ?? null, nom: gp1?.bailleurNom ?? null }),
    });
    if (a.par !== "deduit" || !a.nomUsage) return d;
    const complete: SubmissionHolder = { ...d, nomUsage: a.nomUsage, __nomUsageDeduit: true };
    mergedFromGp1.push({ nomGp1: gp1LandlordName, detenteur: complete, nomUsage: a.nomUsage });
    return complete;
  });
  const addedFromGp1: SubmissionHolder[] = missing.map((c) => ({
    type: "physique",
    prenom: c.prenom ?? null,
    nom: c.nom ?? null,
    // ⚠ We also pass on what GP1 knows of them: without an address or birth
    // date, their record would leave empty to MyNotary.
    civilite: c.civilite ?? null,
    domicile: [c.adresse, c.codePostal, c.ville].filter(Boolean).join(" ") || null,
    dateNaissance: c.dateNaissance ?? null,
    email: c.email ?? null,
    telephone: c.telephone ?? null,
    __deGp1: true,
  }));
  const unmergedByFirstNames = missing.flatMap((c, k) => {
    const holder = unmerged.get(c);
    return holder ? [{ nomGp1: holderDisplayName(c), detenteur: holder, ajoute: addedFromGp1[k] }] : [];
  });
  const holders: {
    /** All principals, in deed order then those GP1 adds. */
    detenteurs: SubmissionHolder[];
    /** Those only GP1 names, added at the end of the list. */
    ajoutesDepuisGp1: SubmissionHolder[];
    /** The number of holders the deed names. */
    lusDansLActe: number;
    /**
     * The GP1 co-owners recognised as a deed holder under their married name
     * (rule 32): the name GP1 writes, the completed holder, the kept married
     * name. So the submission says so.
     */
    fusionnesDepuisGp1: Array<{ nomGp1: string; detenteur: SubmissionHolder; nomUsage: string }>;
    /**
     * ⚠⚠ The GP1 co-owners sharing only FIRST NAMES with a deed holder, under
     * another name (decision 15): NOT merged, added as principals only GP1 names
     * (`__deGp1`), and to be stated. `detenteur` is the deed holder resembling
     * them.
     */
    nonFondusParLesPrenoms: Array<{ nomGp1: string; detenteur: SubmissionHolder; ajoute: SubmissionHolder }>;
  } = {
    detenteurs: [...completeWithLandlord, ...addedFromGp1],
    ajoutesDepuisGp1: addedFromGp1,
    lusDansLActe: deedHolders.length,
    fusionnesDepuisGp1: mergedFromGp1,
    nonFondusParLesPrenoms: unmergedByFirstNames,
  };
  return holders;
}

/*
 * "Is a holder a company?" is the SINGLE predicate of mandants.ts
 * (`estUnDetenteurSociete`, exported by the domain index) since 15/09/2026:
 * this module imports it, it no longer keeps a copy.
 */

/**
 * THE MARRIAGE'S CIVIL STATUS, as the deed states it for these holders.
 *
 * The deed states it once for both spouses: the place and date come from the
 * FIRST of the given holders carrying at least one (otherwise from the very
 * first); the regime, from the first whose status STATES a regime the link
 * knows ("Marié" alone for one, "séparation de biens" for the other: the
 * second says it), otherwise from the first stating a status. The same step
 * for a couple of principals (both holders) and for a principal whose spouse
 * is not a principal (them alone).
 */
export function holdersMarriage(
  holders: Array<
    Pick<SubmissionHolder, "mariageLieu" | "mariageDate" | "statutMatrimonial" | "prenom" | "nom" | "nomUsage"> | null | undefined
  >,
  /** The deed's appearance clause: the second angle of the regime (decision 14). */
  quote?: string | null
) {
  const bearer = holders.find((d) => d?.mariageLieu || d?.mariageDate) ?? holders[0] ?? null;
  // A status "states a regime" when the single reader finds a French family
  // or a named foreign law in it ("régime légal suisse ...", 6836).
  const statesARegime = (s: string | null | undefined) => {
    if (!s) return false;
    const readValue = readMatrimonialRegime(s);
    return readValue.famille !== null || readValue.droitEtranger !== null;
  };
  const regime =
    holders.find((d) => statesARegime(d?.statutMatrimonial))?.statutMatrimonial ??
    holders.find((d) => d?.statutMatrimonial)?.statutMatrimonial ??
    null;
  // The spouses, so the appearance clause is only read where it names them (a
  // marriage sentence is only attributed to whom it names, sixth round).
  const partner = holders
    .filter((d) => !!d)
    .map((d) => ({ prenom: d.prenom ?? null, nom: d.nom ?? null, nomUsage: d.nomUsage ?? null }))
    .filter((e) => e.nom || e.nomUsage);
  const marriage: DeedMarriage = {
    lieu: bearer?.mariageLieu ?? null,
    date: bearer?.mariageDate ?? null,
    regime,
    ...(quote ? { citation: quote } : {}),
    ...(quote && partner.length ? { epoux: partner } : {}),
  };
  return marriage;
}

/** The assembled extraction, as the submission and the check receive it. */
export type SubmissionExtraction = {
  acte?: { detenteurs?: unknown; citationAcquereur?: string | null; [other: string]: unknown } | null;
  /** All the read ID documents (one per principal), or `cni` alone. */
  cnis?: unknown;
  cni?: unknown;
  rib?: ExtractedBankDetails | null;
  kbis?: ExtractedKbis | null;
  /** The read articles of association: their name says which company they describe (eleventh round). */
  statuts?: {
    raisonSociale?: string | null;
    objet?: string | null;
    dateStatuts?: string | null;
    [other: string]: unknown;
  } | null;
  /** When the extraction is the deed itself (old format), the quote is at the root. */
  citationAcquereur?: string | null;
  [other: string]: unknown;
};

/** A read ID document is an object. The guard is typed by an overload: inference only gives `c is object`. */
function isReadIdDocument(c: unknown): c is Record<string, unknown>;
function isReadIdDocument(c: unknown) {
  return !!c && typeof c === "object";
}

/** The name a read ID document carries ("first names name"), to pair it with a person. */
export function fullNameOnIdDocument(c: Record<string, unknown> | null | undefined) {
  return [c?.["prenoms"], c?.["nom"]].filter(Boolean).join(" ").trim();
}

/**
 * THE FILE'S READ ID DOCUMENTS, "name, first name" split.
 *
 * ⚠⚠ "NAME, FIRST NAME" IS SPLIT ON ALL DOCUMENTS, NOT ON ONE. Finding by
 * the agency of 28/08/2026: the co-owner's record was called "HAO CHEN, HAO" in
 * MyNotary. His Chinese passport writes "CHEN, HAO", and the split only lived
 * on ONE reading path. Pure computation, done once, on the whole list (`cnis`)
 * or on the single document (`cni`). `separerNomPrenomVirgule` modifies the
 * document in place and does nothing a second time: the submission and the
 * check can call it one after the other.
 */
export function submissionIdDocuments(ext: SubmissionExtraction | null | undefined) {
  const idDocuments: Array<Record<string, unknown>> = Array.isArray(ext?.cnis)
    ? (ext.cnis as unknown[]).filter(isReadIdDocument)
    : ext?.cni && typeof ext.cni === "object"
      ? [ext.cni as Record<string, unknown>]
      : [];
  for (const c of idDocuments) splitCommaSeparatedName(c);
  return idDocuments;
}

/**
 * A HOLDER'S ID DOCUMENT: the one that NAMES them.
 *
 * ⚠⚠ EACH PRINCIPAL HAS THEIR OWN. Finding by the agency of 28/08/2026 on 6836:
 * the co-owner's record left without birth city or nationality ("tu as ces
 * infos dans le passeport"). BOTH passports were read; the assembly kept only
 * one, and one's fields filled the other's gaps. We take the one that NAMES
 * this principal, and it alone: giving it to everyone would write one's birth
 * date on the other's record.
 *
 * ⚠ A single holder in the file: the file's document is necessarily theirs,
 * even if the read name differs (it is then a READING defect, flagged
 * elsewhere).
 */
export function holderIdDocument(
  idDocuments: Array<Record<string, unknown>>,
  holderItem: { prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined,
  context: {
    nombreDeDetenteurs: number;
    cniDuDossier: Record<string, unknown> | null;
    /** The file's OTHER principals (see `cartesDuDetenteurAvecMotif`). */
    autresDetenteurs?: Array<{ prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined>;
  }
) {
  // The element type admits `undefined`: an empty list has no first document.
  const cards: Array<Record<string, unknown> | undefined> = holderIdDocuments(idDocuments, holderItem, context);
  return cards[0] ?? null;
}

/**
 * The name and first names an MRZ writes, or nothing. `format` says whether
 * the reading comes from the standard's positions (a recognised format) or
 * only from the fallback on a bare name line (null): see `nomEcritDansLaBande`.
 */
function mrzIdentity(c: Record<string, unknown>) {
  return typeof c.mrz === "string" ? readMrzName(c.mrz) : null;
}

/**
 * Does the copied MRZ carry this name, word for word? Without splitting or
 * checking anything: we look whether the name's words follow each other
 * between chevrons ("HU<YING<XI<ELISE" carries HU; "DE<LA<<DELPHINE" carries
 * DE LA). A copy that lost a chevron (a single "<" between the name and the
 * first names) does not prevent seeing it.
 */
function mrzBearsName(mrz: unknown, name: string) {
  if (typeof mrz !== "string" || !mrz.trim()) return false;
  const words = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .split(/[\s'-]+/)
    .map((m) => m.replace(/[^A-Z]/g, ""))
    .filter(Boolean);
  if (!words.length) return false;
  const tokens = mrz
    .toUpperCase()
    .replace(/[^A-Z<\n]/g, "")
    .split(/[<\n]+/)
    .filter(Boolean);
  for (let i = 0; i + words.length <= tokens.length; i++) {
    if (words.every((m, k) => tokens[i + k] === m)) return true;
  }
  return false;
}

/**
 * ALL OF A HOLDER'S ID DOCUMENTS, in file order: those NAMING them in plain
 * text, and those whose MRZ names them (a back side carries no printed name,
 * its MRZ does). The fallback "a single holder, the file's document is
 * theirs" stays. Nothing when nothing names them.
 */
export function holderIdDocuments(
  idDocuments: Array<Record<string, unknown>>,
  holderItem: { prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined,
  context: {
    nombreDeDetenteurs: number;
    cniDuDossier: Record<string, unknown> | null;
    /** The file's OTHER principals (see `cartesDuDetenteurAvecMotif`). */
    autresDetenteurs?: Array<{ prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined>;
  }
) {
  return holderIdDocumentsWithReason(idDocuments, holderItem, context).cartes;
}

/** The name forms under which a document can name this holder: "first name name", "first name married name". */
function nameForms(holderItem: { prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined) {
  return nameFormsWithFamily(holderItem).map((f) => f.nom);
}

/** The same forms, with the FAMILY NAME each carries (for the name concordance, decision 16 f). */
function nameFormsWithFamily(
  holderItem: { prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined
) {
  const holderName = holderDisplayName(holderItem);
  const familyName = (holderItem?.nom ?? "").trim();
  const usage = (holderItem?.nomUsage ?? "").trim();
  const holderUsageName = usage && holderItem?.prenom ? `${holderItem.prenom} ${usage}`.trim() : "";
  return [
    ...(holderName ? [{ nom: holderName, famille: familyName }] : []),
    ...(holderUsageName ? [{ nom: holderUsageName, famille: usage }] : []),
  ];
}

/**
 * A HOLDER'S ID DOCUMENTS, AND THOSE THAT CANNOT BE ATTRIBUTED TO THEM.
 *
 * ⚠⚠ THROUGH THE SHARED PAIRING (`apparierParLeNom`, eighth round of
 * 15/09/2026): when several principals of the file can be named by one
 * document (a father "Jean Pierre MARTIN" and his son "Pierre MARTIN"), the
 * document goes to the one its name designates WORD FOR WORD; without an exact
 * candidate, it is AMBIGUOUS: attributed to nobody, and returned apart
 * (`ambigues`) so the submission says so. Until then, `memePersonne` alone
 * (two common words) gave the son his father's card, with his first names and
 * birthplace. With a single similar principal, `memePersonne` is enough (the
 * card "HADDOUCHE ép. HAMIDI" names Samira Karima HADDOUCHE).
 *
 * ⚠⚠ ONE VERDICT PER CARD, NOT PER SPELLING (fifteenth round of 16/09/2026,
 * rule 31). A card is written twice: its printed name (all first names) and
 * its MRZ (two first names on a pre-2021 CNI). Until then, a card whose
 * printed name designated ONE principal word for word ("HUGO, GILBERT,
 * FERNAND BRUNET" -> Hugo BRUNET) was filed "ambiguous" for ALL other
 * principals as soon as a third party shared two first names with him (the
 * MRZ "HUGO GILBERT BRUNET" hesitating between BRUNET and "Hugo Gilbert
 * DUPONT"): two false caveats with an action each, on the real server, for
 * principals not bearing the name. A spelling that PRECISELY designates
 * another principal settles it: the card is theirs, never ambiguous;
 * ambiguous only when no spelling resolves and at least one hesitates.
 * `homonymes` names the other principals an ambiguous document can designate,
 * so the caveat names them instead of inventing "du même nom".
 */
export function holderIdDocumentsWithReason(
  idDocuments: Array<Record<string, unknown>>,
  holderItem: { prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined,
  context: {
    nombreDeDetenteurs: number;
    cniDuDossier: Record<string, unknown> | null;
    autresDetenteurs?: Array<{ prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined>;
  }
) {
  const holderName = holderDisplayName(holderItem);
  if (!holderName) {
    // This type is the function's result: the other answers are narrower forms of it, so inference keeps it.
    const unnamed: {
      cartes: Array<Record<string, unknown>>;
      ambigues: Array<Record<string, unknown>>;
      homonymes: string[];
      /**
       * ⚠⚠ Those of `cartes` attached OFF BY ONE LETTER (the screen's second
       * recourse, the agency's rule of 05/09 on 6455: "NOVAK ERIK" read "NOVAR ERIK"),
       * sixteenth round of 16/09/2026. Until then the submission did not attach
       * them and said nothing: the record left without birth date or place,
       * nationality or sex, while the screen showed the card attached. The reader
       * is the screen's (`carteRattacheeAUneLettrePres`), after the strict
       * matching, never before, and only when the document is one letter away
       * from NO other principal.
       */
      aUneLettrePres: Array<Record<string, unknown>>;
      /**
       * ⚠⚠ THE DOCUMENTS RESEMBLING THEM BY FIRST NAMES ALONE, under ANOTHER family
       * name (decision 16 f, 16/09/2026): attached to nobody, returned apart so
       * the submission says so ("la pièce lue « Fabrice, Marc, Gérard DUPONT »
       * partage ses prénoms mais pas son nom : à rattacher pièce ouverte"). Until
       * then `memePersonne` (two common words) attached them STRICTLY, another
       * person's birth date went onto the principal's record, and with a
       * consistent MRZ the record even left IN THE CARD'S NAME.
       */
      ressemblantes: Array<Record<string, unknown>>;
    } = {
      cartes: context.nombreDeDetenteurs <= 1 && context.cniDuDossier ? [context.cniDuDossier] : [],
      ambigues: [],
      homonymes: [],
      aUneLettrePres: [],
      ressemblantes: [],
    };
    return unnamed;
  }
  // The candidates: them (index 0) under each of their name forms, then each
  // other principal under theirs, with the family name each form carries.
  const others = context.autresDetenteurs ?? [];
  const candidateList: Array<{ qui: number; nom: string; famille: string }> = [
    ...nameFormsWithFamily(holderItem).map((f) => ({ qui: 0, ...f })),
    ...others.flatMap((a, k) =>
      a && !isCorporateDeedHolder(a as { raisonSociale?: string | null; type?: string | null })
        ? nameFormsWithFamily(a).map((f) => ({ qui: k + 1, ...f }))
        : []
    ),
  ];
  /**
   * Whom this spelling of a name belongs to: `qui` 0 for them, > 0 for
   * another, -1 for nobody, null if ambiguous (and then `entre`: the
   * principals it hesitates between). `ressemble` names the principals
   * `memePersonne` recognised WITHOUT the family name matching.
   *
   * ⚠⚠ THE FAMILY NAME MUST MATCH (decision 16 f): `apparierParLeNom` falls
   * back on `memePersonne` as soon as a single candidate remains, and two
   * common first names were enough. A spelling is only attributed to a
   * principal if a family name of the document (its fields, or its MRZ name)
   * matches that principal's (`nomDeLaPieceConcorde`, the screen's reader).
   */
  const assigned = (writtenName: string, idDocument: IdDocumentNameReading) => {
    if (!writtenName) {
      // This type is the function's result: the other answers are narrower forms of it, so inference keeps it.
      const nobody: { qui: number | null; entre: number[]; ressemble: number[] } = { qui: -1, entre: [], ressemble: [] };
      return nobody;
    }
    const agrees = (c: { nom: string; famille: string }) => idDocumentNameMatches(idDocument, c.nom, [c.famille]);
    const r = matchCandidateByName(candidateList, (c) => c.nom, writtenName);
    if (r.retenu) {
      return agrees(r.retenu)
        ? { qui: r.retenu.qui, entre: [], ressemble: [] }
        : { qui: -1, entre: [], ressemble: [r.retenu.qui] };
    }
    const matching = r.ambigus.filter(agrees);
    const resembles = Array.from(new Set(r.ambigus.filter((c) => !matching.includes(c)).map((c) => c.qui)));
    const whoList = Array.from(new Set(matching.map((c) => c.qui)));
    // Several forms of a SINGLE principal (their name and married name): it is them.
    if (whoList.length === 1) return { qui: whoList[0], entre: [], ressemble: [] };
    return whoList.length ? { qui: null, entre: whoList, ressemble: [] } : { qui: -1, entre: [], ressemble: resembles };
  };
  const idCards: Array<Record<string, unknown>> = [];
  const ambiguousItems: Array<Record<string, unknown>> = [];
  const similar: Array<Record<string, unknown>> = [];
  const namesakes = new Set<number>();
  /** The documents no spelling attributes to anyone: the second recourse looks at them. */
  const hasPerson: Array<Record<string, unknown>> = [];
  for (const c of idDocuments) {
    const mrzBand = mrzIdentity(c);
    const spellings: Array<{ nom: string; piece: IdDocumentNameReading }> = [
      { nom: fullNameOnIdDocument(c), piece: c as IdDocumentNameReading },
      // The MRZ: its family name is theirs.
      ...(mrzBand ? [{ nom: [...mrzBand.prenoms, mrzBand.nom].join(" "), piece: { nom: mrzBand.nom } }] : []),
    ].filter((e) => !!e.nom);
    const verdicts = spellings.map((e) => assigned(e.nom, e.piece));
    if (verdicts.some((v) => v.qui === 0)) {
      idCards.push(c);
    } else if (verdicts.some((v) => typeof v.qui === "number" && v.qui > 0)) {
      // A spelling precisely designates ANOTHER principal: the card is theirs,
      // whatever its two-first-name MRZ leaves in doubt.
    } else if (verdicts.some((v) => v.qui === null)) {
      ambiguousItems.push(c);
      for (const v of verdicts) for (const who of v.entre) if (who > 0) namesakes.add(who);
    } else {
      hasPerson.push(c);
      if (verdicts.some((v) => v.ressemble.includes(0))) similar.push(c);
    }
  }
  const namesakeNames = Array.from(namesakes)
    .map((who) => holderDisplayName(others[who - 1]))
    .filter(Boolean);
  if (idCards.length)
    return { cartes: idCards, ambigues: ambiguousItems, homonymes: namesakeNames, aUneLettrePres: [], ressemblantes: [] };
  if (ambiguousItems.length)
    return { cartes: [], ambigues: ambiguousItems, homonymes: namesakeNames, aUneLettrePres: [], ressemblantes: [] };
  // ⚠⚠ THE SCREEN'S SECOND RECOURSE: off by one letter (the agency's rule of 05/09,
  // 6455), only on a document nothing attributes, under one of THIS
  // principal's name forms, and one letter away from no other principal.
  const othersNameForms = candidateList.filter((c) => c.qui > 0).map((c) => c.nom);
  const offByOneLetter = hasPerson.filter(
    (c) =>
      nameForms(holderItem).some((f) => idCardMatchedWithinOneLetter(f, c)) &&
      !othersNameForms.some((f) => idCardMatchedWithinOneLetter(f, c))
  );
  if (offByOneLetter.length)
    return { cartes: offByOneLetter, ambigues: [], homonymes: [], aUneLettrePres: offByOneLetter, ressemblantes: [] };
  // The fallback "a single holder, the file's document is theirs" (the file
  // carries a single person) stays; a document resembling only by first names
  // is returned apart when nobody receives it.
  const fallback = context.nombreDeDetenteurs <= 1 && context.cniDuDossier ? [context.cniDuDossier] : [];
  return {
    cartes: fallback,
    ambigues: [],
    homonymes: [],
    aUneLettrePres: [],
    ressemblantes: fallback.length ? similar.filter((c) => !fallback.includes(c)) : similar,
  };
}

/** Without accents or punctuation, uppercase: to compare two names. */
function bare(v: unknown) {
  return typeof v === "string"
    ? v
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
    : "";
}

/** A caveat building a record leaves: to tell the manager. */
export type RecordCaveat = {
  /**
   * What it concerns: the name, the birth date, the document itself, the
   * civil status, the regime NOT set (`regime`), or a detail of a set regime
   * (`regime-precision`: unknown marriage date, unstated modification, foreign
   * law set as text, origin of a contractual regime), or the status NOT set
   * because GP1 only says "Célibataire", its default value, on a silent deed
   * (`situation-non-posee`, decision 15), or the spouse THE DEED names in the
   * principal's status and who goes onto their record (`conjoint-acte`,
   * fifteenth round: stated, never an action), or the married name INFERRED
   * from GP1 (rule 32) the record does NOT set because no source establishes
   * the marriage (`nom-usage-non-pose`, review of 21/09/2026: to confirm with
   * the document open, an action).
   */
  sujet:
    | "situation-ecran"
    | "nom"
    | "bande"
    | "date-naissance"
    | "piece"
    | "etat-civil"
    | "couple"
    | "regime"
    | "regime-precision"
    | "situation-non-posee"
    | "nom-usage-non-pose"
    | "conjoint-acte"
    | "conjoint-contradiction";
  texte: string;
};

/**
 * The identity caveats that require an ACTION before signing: a document to
 * open (the name the card does not carry, or that the deed's reading
 * contradicts; two birth dates; a document the fleet deems to open or
 * expired). An MRZ copy to check (`bande`: the document is not at fault), the
 * civil status, the couple and the regime are stated elsewhere and do not
 * count here. The submission sets `resteAFaire` on the record when it is true
 * (tenth round, 16/09/2026).
 */
export function identityNeedsAction(caveats: ReadonlyArray<Pick<RecordCaveat, "sujet">>) {
  return caveats.some((r) => r.sujet === "nom" || r.sujet === "date-naissance" || r.sujet === "piece");
}

/**
 * ⚠⚠ EVERYTHING THE RECORD LEAVES TO DO IN MYNOTARY (eleventh round,
 * 16/09/2026): the identity actions above, AND the matrimonial regime the deed
 * states without our being able to code it (`regime`: "L'acte nomme le régime
 * sans dire s'il y a contrat ... à renseigner chez MyNotary", decision 14).
 * This reminder is the one the agency dictated on 05/09 ("régime de mariage" in
 * the list of untransmitted data): until then it did not count as an action,
 * the screen said "Mandat transmis" in green and the "Ce qui reste à faire
 * chez MyNotary" block did not list it (6141, 6312, 6094, 6718 in the fleet).
 * A detail of a SET regime (`regime-precision`), the civil status and the
 * couple are stated elsewhere and do not count here.
 * ⚠ AND THE UNSET STATUS (`situation-non-posee`, decision 15 of 16/09/2026):
 * GP1 only says "Célibataire" on a silent deed, the field stays empty and is
 * filled in MyNotary: an action, counted on the record.
 * ⚠ AND THE SPOUSE THE DEED AND GP1 NAME DIFFERENTLY
 * (`conjoint-contradiction`, fifteenth round): nothing is set, to settle with
 * the documents open then fill in on their side: an action.
 * ⚠ AND THE UNSET INFERRED MARRIED NAME (`nom-usage-non-pose`, review of
 * 21/09/2026): GP1 knows the person under another principal's name without
 * any source establishing the marriage; the married name stays empty on the
 * record, to confirm with the document open then fill in on their side: an action.
 */
export function recordNeedsAction(caveats: ReadonlyArray<Pick<RecordCaveat, "sujet">>) {
  return (
    identityNeedsAction(caveats) ||
    caveats.some(
      (r) =>
        r.sujet === "regime" ||
        r.sujet === "situation-non-posee" ||
        r.sujet === "nom-usage-non-pose" ||
        r.sujet === "conjoint-contradiction"
    )
  );
}

/**
 * A PERSON'S RELIABLE IDENTITY, FROM THEIR DOCUMENTS AND THE DEED: the
 * retained document, what we keep from it, and what we say.
 *
 * ⚠⚠ MEASURED ON 15/09/2026 ON TWO REAL FILES, re-reading the records in
 * MyNotary after a trial:
 *
 *   - 6141: Mme HU's card was read "nom : YING XI, prénoms : Elise" (her first
 *     two first names taken for the name), while her MRZ writes
 *     HU<YING<XI<ELISE and the deed says "Ying Xi Elise HU, nom d'usage GAO".
 *     The record left in the name of "YING XI": a mandate signed in the name
 *     of a first name. The fleet check (`controlerIdentiteLue`, rule
 *     "nom-est-un-prenom", blocking) knew it; the submission did not look.
 *   - 6963: two readings of the same card give two birth dates (same day and
 *     month, two different years); the MRZ, through its check digit,
 *     validates one of them. The record left with the other, the first one
 *     found.
 *
 * Three angles, never a single reading (rule zero):
 *   1. the NAME: the deed prevails when it carries it (it designates the
 *      principal, [[acte-fait-foi-un-bloc-par-mandant]]). If the deed's name
 *      is found on the document (name, birth name, married name, or in the
 *      MRZ), the document keeps control of the spelling (birth name);
 *      otherwise, or if the document carries a blocking anomaly, the deed's
 *      name AND first names leave, and we say so; EXCEPT when the card and its
 *      verified MRZ state the same name against the deed's reading alone: two
 *      matching angles keep control, and the deed's reading is said to need
 *      checking (tenth round);
 *   2. the BIRTH DATE: the one the MRZ validates by its check digit; failing
 *      that the one the deed confirms; failing that the one all readings agree
 *      on; otherwise NONE, and we say so;
 *   3. the DOCUMENT: what the fleet says of it (anomalies, inconsistencies,
 *      expiry) is restated, so the card is opened before signing.
 *
 * ⚠ WE NEVER MODIFY A KEPT READING: the retained document is returned as is
 * (`carte`), and what leaves is a corrected copy (`pourLaFiche`).
 */
export function principalReliableIdentity(
  idDocuments: Array<Record<string, unknown>>,
  holderItem:
    | {
        prenom?: string | null;
        nom?: string | null;
        nomUsage?: string | null;
        dateNaissance?: string | null;
      }
    | null
    | undefined,
  context: {
    nombreDeDetenteurs: number;
    cniDuDossier: Record<string, unknown> | null;
    /** Is `det`'s name reliable (the deed)? False for a manager named only by a Kbis's capitals. */
    nomFaitFoi: boolean;
    /** The file's OTHER principals: a document several can bear is attributed to nobody. */
    autresDetenteurs?: Array<{ prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined>;
  }
) {
  const caveats: RecordCaveat[] = [];
  const who = holderDisplayName(holderItem) || "ce mandant";
  const {
    cartes: candidates,
    ambigues: ambiguousItems,
    homonymes: namesakes,
    aUneLettrePres: offByOneLetter,
    ressemblantes: similar,
  } = holderIdDocumentsWithReason(idDocuments, holderItem, context);
  if (!candidates.length) {
    if (ambiguousItems.length) {
      // ⚠⚠ A document this principal AND a namesake can bear (eighth round):
      // nobody receives it, the record leaves without a document, and we say
      // so, NAMING the principals the document hesitates between (fifteenth
      // round: "d'un autre mandant du même nom" was invented text).
      const spellings = ambiguousItems.map((c) => fullNameOnIdDocument(c) || "(sans nom lu)");
      const orWhom = namesakes.length ? `ou de ${namesakes.join(", ou de ")}` : "ou d'un autre mandant du dossier";
      caveats.push({
        sujet: "piece",
        texte:
          `⚠ ${ambiguousItems.length} pièce(s) d'identité lue(s) (« ${spellings.join(" », « ")} ») peu(ven)t être celle de ${who} ` +
          `${orWhom} : elle(s) n'est (ne sont) attribuée(s) à personne, sa fiche part sans pièce. À trancher pièces ouvertes avant signature.`,
      });
    } else if (similar.length) {
      // ⚠⚠ A document resembling them only by FIRST NAMES, under another
      // family name (decision 16 f): attached to nobody, the record leaves
      // without a document, and we say so with an action (a name reading to
      // check, or another person's document).
      const spellings = similar.map((c) => fullNameOnIdDocument(c) || "(sans nom lu)");
      caveats.push({
        sujet: "piece",
        texte:
          `⚠ Aucune pièce d'identité ne nomme ${who} : ${similar.length} pièce(s) lue(s) (« ${spellings.join(" », « ")} ») ` +
          `partage(nt) ses prénoms mais pas son nom de famille (${(holderItem?.nom ?? "").trim() || "?"}) : elle(s) n'est (ne sont) pas rattachée(s), ` +
          `sa fiche part sans pièce (une lecture du nom à vérifier, ou la pièce d'une autre personne). À rattacher à la main pièce ouverte avant signature.`,
      });
    }
    return { carte: null, pourLaFiche: null, reserves: caveats };
  }

  const mrzProven = (c: Record<string, unknown>) => verifyMrz(typeof c.mrz === "string" ? c.mrz : null, c).statut === "verifiee";
  const bearsAName = (c: Record<string, unknown>) => !!bare(c.nom) || !!bare(c.nomNaissance);
  // The retained document: the one whose MRZ passes its check digits,
  // otherwise the one carrying a name, otherwise the first (on a tie, the first
  // stays: replacing without proof trades a known error for an unknown one).
  const idCard = candidates.find(mrzProven) ?? candidates.find(bearsAName) ?? candidates[0];
  const forRecord: Record<string, unknown> = { ...idCard };

  // 1. THE NAME.
  //
  // ⚠⚠ THE MRZ ONLY FLAGS THE READING IF IT WAS READ AT THE STANDARD'S
  // POSITIONS (a recognised format). Until 15/09/2026, the name reader took
  // the FIRST NAME for the name on every pre-2021 French card (two lines of
  // 36), and that false name went to the fleet check, which raised
  // "nom-different-de-la-bande" (blocking): the 6587 submission then wrote
  // "la carte lue porte « BRUNET » comme nom, l'acte dit BRUNET : la carte est
  // à ouvrir", a misread MRZ presented as a doubtful document (rule 31, the
  // very case of M. PELLAN). A fallback reading (a bare line) only serves to
  // pair, never to flag.
  const mrzBand = mrzIdentity(idCard);
  const mrzReliable = mrzBand && mrzBand.format ? mrzBand : null;
  const anomalies = detectIdentityReadingAnomalies(idCard, mrzReliable?.nom ?? null, mrzReliable?.prenoms ?? null);
  const blocking = anomalies.filter((a) => a.gravite === "bloquant");
  const deedName = (holderItem?.nom ?? "").trim();
  // ⚠⚠ THE CARD ATTACHED OFF BY ONE LETTER (sixteenth round, 16/09/2026,
  // the agency's rule of 05/09 on 6455: "NOVAK ERIK" read "NOVAR ERIK"): the same
  // text as the screen, an action (the card must be opened), and the deed's
  // name AND first names leave when the deed prevails (it is nearly always the
  // reading that slipped). A manager named by their Kbis leaves with what the
  // card carries, and the discrepancy is stated likewise.
  const attachedOffByOneLetter = offByOneLetter.includes(idCard);
  // ⚠⚠ TWO MATCHING ANGLES DO NOT LOSE AGAINST ONE, AND ONLY ON ONE LETTER
  // (tenth round, tightened in the seventeenth, 16/09/2026): when the card was
  // attached OFF BY ONE LETTER ("BRUNEM" read in the deed for BRUNET) and its
  // VERIFIED MRZ (correct check digits, `verifierMrz` "verifiee") carries the
  // same name as its printed field, it is the deed's reading that slipped: the
  // card keeps control (name and first names), the caveat says so. A WHOLLY
  // DIFFERENT name no longer goes this way (decision 16 f: the card is then
  // not attached at all).
  const mrzOffByOneLetter = attachedOffByOneLetter ? mrzIdentity(idCard) : null;
  const cardAndMrzWinOnOneLetter =
    attachedOffByOneLetter &&
    context.nomFaitFoi &&
    !!(holderItem?.nom ?? "").trim() &&
    !!mrzOffByOneLetter?.format &&
    !!bare(idCard.nom) &&
    bare(mrzOffByOneLetter.nom) === bare(idCard.nom) &&
    mrzProven(idCard);
  if (cardAndMrzWinOnOneLetter) {
    const cardName = typeof idCard.nom === "string" ? idCard.nom.trim() : String(mrzOffByOneLetter.nom);
    caveats.push({
      sujet: "nom",
      texte:
        `⚠ La carte lue et sa bande optique (vérifiée par ses chiffres de contrôle) disent « ${cardName} », la lecture de l'acte écrit « ${(holderItem?.nom ?? "").trim()} » : ` +
        "c'est la lecture de l'acte qui est à vérifier avant signature, le nom de la carte est parti.",
    });
  } else if (attachedOffByOneLetter) {
    const discrepancy =
      nameForms(holderItem)
        .map((f) => idCardReadingDiscrepancy(f, idCard as IdDocumentNameReading))
        .find((t) => !!t) ?? `La pièce d'identité de ${who} a été rattachée à une lettre près.`;
    const deedFirstNames = context.nomFaitFoi ? (holderItem?.prenom ?? "").trim() : "";
    if (context.nomFaitFoi && deedName) {
      forRecord.nom = deedName;
      delete forRecord.nomNaissance;
      if (deedFirstNames) forRecord.prenoms = deedFirstNames;
    }
    caveats.push({
      sujet: "piece",
      texte: `⚠ ${discrepancy}${
        context.nomFaitFoi && deedName
          ? ` Le nom${deedFirstNames ? " et les prénoms" : ""} de l'acte ${deedFirstNames ? "sont partis" : "est parti"} sur la fiche ; le reste de la carte (naissance, nationalité, sexe) aussi.`
          : " Ce que la carte porte est parti tel quel sur la fiche."
      }`,
    });
  } else if (context.nomFaitFoi && deedName) {
    // The document's name FIELDS (name, birth name, married name): the MRZ is
    // not one of them, it serves as second angle (see below).
    //
    // ⚠⚠ BY WHOLE WORDS, NEVER BY SUBSTRING (sixth round, 15/09/2026): "HU" is
    // contained in "ARTHUR", "MARTIN" in "MARTINEZ", and the card kept control on
    // a name it does not carry. A compound name is found word for word
    // ("FONTAINE" in "DE LA FONTAINE"), a truncated or lengthened word never
    // (`nomContenuMotAMot`, the common splitting).
    const onIdDocument = [idCard.nom, idCard.nomNaissance, idCard.nomUsage].flatMap((p) =>
      typeof p === "string" && p.trim() ? [p] : []
    );
    // ⚠⚠ IN ONE DIRECTION ONLY (eleventh round, 16/09/2026): the card carries
    // the deed when one of its fields contains the deed's WHOLE name. 6094:
    // card read "FERRAGUT", deed "FERRAGUT-CARBONELL", the symmetric comparison
    // took the half-name for "the deed's name", and the record went to the
    // notary in the name of FERRAGUT.
    const deedOnIdDocument = onIdDocument.some((p) => nameContainsWordForWord(p, deedName));
    // The card carries only PART of the deed's name (a double name half read):
    // the deed, and the MRZ when it writes the full name, keep control of the
    // name; the card's first names stay (it read the right line).
    const cardBearsOnlyPart = !deedOnIdDocument && onIdDocument.some((p) => nameContainsWordForWord(deedName, p));
    // The anomalies flagging the NAME without depending on the MRZ: the name
    // field is a first name, a place, the document number.
    const NAME_RULES_WITHOUT_MRZ = new Set(["nom-est-un-prenom", "nom-est-un-lieu", "nom-est-le-numero"]);
    // ⚠⚠ AN MRZ COPIED WITH A WRONG CHARACTER DOES NOT FLAG THE DOCUMENT (rule
    // 31, ninth round of 15/09/2026). When the card AND the deed carry the same
    // name (two independent matching angles), an anomaly coming ONLY from the
    // MRZ ("nom-different-de-la-bande": BRUNEM for BRUNET) is a copy to check,
    // not a doubtful document: the card keeps control, and we say so. Until
    // then, the deed's name (the same) left "instead" of the card with a
    // meaningless caveat ("la carte porte BRUNET, l'acte dit BRUNET : le nom de
    // l'acte est parti, la carte est à ouvrir"): the very case of M. PELLAN,
    // HADDOUCHE and XU of 31/08.
    const mrzFlagsName = blocking.some((a) => a.regle === "nom-different-de-la-bande");
    // The second angle: does the MRZ name the deed (HU<YING<XI<ELISE)?
    const mrzConfirmsDeed =
      (!!mrzReliable?.nom && bare(mrzReliable.nom) === bare(deedName)) || mrzBearsName(idCard.mrz, deedName);
    // ⚠⚠ TWO MATCHING ANGLES DO NOT LOSE AGAINST ONE (rule zero, tenth round of
    // 16/09/2026). When the card AND its VERIFIED MRZ (correct check digits,
    // matching name: `verifierMrz` "verifiee") carry the same name and the
    // deed's reading alone carries another ("BRUNEM" for BRUNET, one letter; or
    // a place), the deed's reading must be checked: the card keeps control
    // (name and first names), and the caveat says so. Until then the deed's
    // name went onto the record and the caveat blamed the card ("la carte est à
    // ouvrir"), replayed on M. BRUNET's real card. The case that founded the
    // rule (6141: card "YING XI", MRZ HU = deed) is the reverse: there, the MRZ
    // confirms the deed and the deed keeps control as before. ⚠ On a 2021+ CNI
    // or a passport, the check digits do not cover the name zone; "verifiee"
    // still requires the MRZ to name the card, and the printed field and the
    // MRZ are two distinct zones of the same image.
    const cardAndMrzAgree =
      !deedOnIdDocument &&
      !mrzConfirmsDeed &&
      !!mrzReliable?.nom &&
      !!bare(idCard.nom) &&
      bare(mrzReliable.nom) === bare(idCard.nom) &&
      mrzProven(idCard);
    if (cardAndMrzAgree) {
      const cardName = typeof idCard.nom === "string" ? idCard.nom.trim() : String(mrzReliable.nom);
      caveats.push({
        sujet: "nom",
        texte:
          `⚠ La carte lue et sa bande optique (vérifiée par ses chiffres de contrôle) disent « ${cardName} », la lecture de l'acte écrit « ${deedName} » : ` +
          "c'est la lecture de l'acte qui est à vérifier avant signature, le nom de la carte est parti.",
      });
    } else if (cardBearsOnlyPart) {
      // 6094: the card read "FERRAGUT", the deed "FERRAGUT-CARBONELL", the MRZ
      // "FERRAGUT<CARBONELL". Two angles write the full name: it leaves;
      // without the MRZ, the deed (which designates the principal) keeps
      // control alone, and the card must be opened. The card's first names stay.
      const readName = onIdDocument.find((p) => nameContainsWordForWord(deedName, p)) ?? "(aucun nom)";
      forRecord.nom = deedName;
      delete forRecord.nomNaissance;
      caveats.push({
        sujet: "nom",
        texte: `⚠ La carte lue ne porte que « ${readName} » du nom que ${
          mrzConfirmsDeed ? "l'acte et la bande optique écrivent" : "l'acte écrit"
        } en entier (${deedName}) : le nom de l'acte est parti (les prénoms de la carte restent), la carte est à ouvrir avant signature.`,
      });
    } else if (!deedOnIdDocument || blocking.some((a) => NAME_RULES_WITHOUT_MRZ.has(a.regle))) {
      const readName =
        (typeof idCard.nom === "string" && idCard.nom.trim()) ||
        (typeof idCard.nomNaissance === "string" && idCard.nomNaissance.trim()) ||
        "(aucun nom)";
      forRecord.nom = deedName;
      delete forRecord.nomNaissance;
      // ⚠ The card's first names only give way to the deed's if the card does
      // NOT carry the deed's name (it read the wrong line, 6141: "YING XI" for
      // HU). A card carrying the deed's name read the right first-names line:
      // they stay, the card is official.
      const deedFirstNames = !deedOnIdDocument ? (holderItem?.prenom ?? "").trim() : "";
      if (deedFirstNames) forRecord.prenoms = deedFirstNames;
      caveats.push({
        sujet: "nom",
        texte:
          `⚠ La carte lue porte « ${readName} » comme nom, l'acte${mrzConfirmsDeed ? " et sa bande optique disent" : " dit"} ${deedName} : ` +
          `le nom${deedFirstNames ? " et les prénoms" : ""} de l'acte ${deedFirstNames ? "sont partis" : "est parti"}, la carte est à ouvrir avant signature.`,
      });
    } else if (mrzFlagsName && mrzReliable) {
      // The card carries the deed's name; only the copied MRZ differs. "Tous
      // deux" is only written if the card and the deed write the SAME name
      // (eleventh round); otherwise we say what the card carries.
      const cardName = typeof idCard.nom === "string" ? idCard.nom.trim() : "";
      const sameName = !!cardName && bare(cardName) === bare(deedName);
      caveats.push({
        sujet: "bande",
        texte:
          `La bande optique recopiée de la pièce de ${who} (« ${mrzReliable.nom} ») diffère du nom ${
            sameName
              ? `que la carte et l'acte portent tous deux (${deedName})`
              : `de la carte (« ${cardName || deedName} »), qui porte celui de l'acte (${deedName})`
          } : ` + "c'est la recopie de la bande qui est à vérifier, la pièce n'est pas en cause. Le nom de la carte est parti.",
      });
    }
  }

  // 2. THE BIRTH DATE, through three angles.
  const dates = Array.from(
    new Set(
      candidates
        .map((c) =>
          typeof c.dateNaissance === "string" && /^\d{4}-\d{2}-\d{2}/.test(c.dateNaissance) ? c.dateNaissance.slice(0, 10) : ""
        )
        .filter(Boolean)
    )
  );
  if (dates.length > 1) {
    const validated =
      candidates.map((c) => mrzConfirmedBirthDate(typeof c.mrz === "string" ? c.mrz : null, dates)).find(Boolean) ?? null;
    const deedDate =
      typeof holderItem?.dateNaissance === "string" && /^\d{4}-\d{2}-\d{2}/.test(holderItem.dateNaissance)
        ? holderItem.dateNaissance.slice(0, 10)
        : null;
    const confirmed = deedDate && dates.includes(deedDate) ? deedDate : null;
    const retainedOne = validated ?? confirmed;
    if (retainedOne) {
      forRecord.dateNaissance = retainedOne;
      caveats.push({
        sujet: "date-naissance",
        texte:
          `⚠ Deux dates de naissance lues pour ${who} (${dates.join(", ")}) : ${retainedOne} est partie, ` +
          (validated
            ? "c'est celle que la bande optique valide par son chiffre de contrôle."
            : "c'est celle que l'acte confirme.") +
          " La carte est à ouvrir avant signature.",
      });
    } else {
      delete forRecord.dateNaissance;
      caveats.push({
        sujet: "date-naissance",
        texte:
          `⚠ Deux dates de naissance lues pour ${who} (${dates.join(", ")}) et ni la bande optique ni l'acte ne tranchent : ` +
          "la fiche part SANS date de naissance, à trancher avant signature, carte ouverte.",
      });
    }
  }

  // 3. THE DOCUMENT, as the fleet judges it: inconsistencies and anomalies
  // (`incoherencesDeLecture`, the screen's common reader), and its validity.
  // The name already settled above is not restated in other forms. (A card
  // attached off by one letter has its discrepancy stated above: what the
  // fleet restates about the name is not repeated.)
  const nameAlreadySettled = caveats.some((r) => r.sujet === "nom") || attachedOffByOneLetter;
  // The MRZ copy already stated (the card keeps control): what the fleet
  // restates of the MRZ against the name is not repeated as a doubtful
  // document.
  const mrzAlreadyReported = caveats.some((r) => r.sujet === "bande");
  const mentionsName = (m: string) => /\bnom\b|prenom|prénom/i.test(m) && !/date/i.test(m);
  const mentionsMrzAndName = (m: string) => /bande/i.test(m) && mentionsName(m);
  const toSilence = (m: string) => (nameAlreadySettled && mentionsName(m)) || (mrzAlreadyReported && mentionsMrzAndName(m));
  const mismatches = identityReadingInconsistencies({ cni: idCard }, [holderDisplayName(holderItem) || null]).filter(
    (m) => !toSilence(m)
  );
  for (const a of blocking) {
    if (mrzAlreadyReported && a.regle === "nom-different-de-la-bande") continue;
    if (!mismatches.includes(a.message) && !toSilence(a.message)) mismatches.push(a.message);
  }
  if (mismatches.length) {
    caveats.push({
      sujet: "piece",
      texte: `⚠ La pièce d'identité de ${who} est à ouvrir avant signature : ${mismatches.join(" ; ")}`,
    });
  }
  // ⚠⚠ "EXPIRED" IS NOT SAID ON A SINGLE READING (rule zero, eighth round of
  // 15/09/2026). The read expiry date can be a filler date (6094: a first
  // of January). The second angle is the MRZ: a 2021+ CNI or a passport
  // carries it with its check digit (`dateExpirationValideeParLaBande`). When
  // the MRZ confirms it, the document is expired by two angles; when it states
  // a future date, the reading is wrong; otherwise, the card must be opened.
  const expiration = typeof idCard.dateExpiration === "string" ? idCard.dateExpiration.slice(0, 10) : "";
  const today = new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(expiration) && expiration < today) {
    const mrzBand = readMrzExpiry(typeof idCard.mrz === "string" ? idCard.mrz : null);
    // ⚠⚠ THE MRZ DOES NOT CARRY THE CENTURY (eleventh round, 16/09/2026): its
    // six digits are compared with the six digits of the read date (YYMMDD),
    // never with a date whose century was guessed. On 6094, the read date and
    // the MRZ carried the SAME six digits, which the submission presented as
    // the same day a century later, « la pièce est probablement valide » (rule
    // zero, rule 5).
    // ⚠ And an MRZ the fleet deems UNREADABLE (noisy copy, wrong check digits)
    // never CONTRADICTS the reading: it can only confirm it (two matching
    // angles), as `verifierMrz` itself says ("en revanche date d'expiration et
    // nom concordent").
    const readYymmdd = `${expiration.slice(2, 4)}${expiration.slice(5, 7)}${expiration.slice(8, 10)}`;
    const mrzUnreadable = verifyMrz(typeof idCard.mrz === "string" ? idCard.mrz : null, idCard).statut === "illisible";
    const plainText = (yymmdd: string) => `${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
    const sameDate = !!mrzBand && mrzBand.aammjj === readYymmdd;
    // Another readable date in the MRZ: in the future, the READING is at fault
    // (6141: the read expiry date was years before the one the MRZ carries);
    // past too, the document is expired by two angles.
    const mrzContradicts = !!mrzBand && !sameDate && !mrzUnreadable && mrzBand.date >= today;
    const mrzAlsoPassed = !!mrzBand && !sameDate && !mrzUnreadable && mrzBand.date < today;
    caveats.push({
      sujet: "piece",
      texte: sameDate
        ? `⚠ La lecture de la pièce d'identité de ${who} donne une date d'expiration passée (${expiration}) et sa bande optique confirme cette date (${plainText(
            mrzBand.aammjj
          )}) sans en dire le siècle : à vérifier carte ouverte avant signature (une pièce périmée se réclame comme une absente).`
        : mrzContradicts
          ? `⚠ La lecture de la pièce d'identité de ${who} donne une date d'expiration passée (${expiration}), mais sa bande optique dit ${mrzBand.date} : la pièce est probablement valide et c'est la lecture qui est à vérifier, carte ouverte, avant signature.`
          : mrzAlsoPassed
            ? `⚠ La pièce d'identité de ${who} est périmée d'après la lecture (${expiration}) et d'après sa bande optique (${mrzBand.date}), qui ne disent pas la même date : à vérifier carte ouverte (une pièce périmée se réclame comme une absente).`
            : `⚠ La lecture de la pièce d'identité de ${who} donne une date d'expiration passée (${expiration}), que la bande optique ne confirme pas : à vérifier carte ouverte avant signature (une pièce périmée se réclame comme une absente).`,
    });
  }
  // This type is the function's result: the answer without a document is a narrower form of it, so inference keeps it.
  const identity: {
    carte: Record<string, unknown> | null;
    pourLaFiche: Record<string, unknown> | null;
    reserves: RecordCaveat[];
  } = {
    carte: idCard,
    pourLaFiche: forRecord,
    reserves: caveats,
  };
  return identity;
}

/**
 * ⚠⚠ WHY A RECORD'S MARITAL STATUS STAYS EMPTY when GP1 alone states one on a
 * silent deed (decisions 15 and 16 a): A SINGLE TEXT for the post-submission
 * check (the empty field's label) and for anyone who must say it briefly (rule
 * 13 bis). "Its default value" is only said of "Célibataire" (the value GP1
 * sets without anyone entering it); another status only GP1 carries ("Veuve",
 * "Marié(e)" without a spouse, "Divorcé(e)", "Pacsé(e)") is not a default
 * value: it is not kept because GP1 alone sends no status. Until 21/09/2026,
 * the check wrote "valeur par défaut non retenue" for every unkept GP1 status,
 * "Veuve" included, while the submission (through `fichePersonneDeLEnvoi`)
 * reserved those words to "Célibataire".
 */
export function unsetGp1MaritalStatusNotice(gp1Statement: string) {
  return mynotaryMaritalStatusCode(gp1Statement) === "celibataire"
    ? `GP1 dit « ${gp1Statement} », valeur par défaut non retenue : l'acte ne dit rien`
    : `GP1 seul dit « ${gp1Statement} », l'acte ne le dit pas : GP1 seul ne fait partir aucune situation`;
}

/** The civil status retained for a record, and where it comes from. */
export type RetainedCivilStatus = {
  /** The MyNotary code (`marie`, `celibataire`...) or null when nothing states it. */
  situation: string | null;
  source: "couple" | "acte" | "gp1" | "ecran" | null;
  /**
   * GP1 and the deed contradict each other: both statements, and the spouse
   * GP1 names if it names one. The deed controls the record; the submission
   * says so and declares nothing more when GP1 names someone.
   */
  contradiction: { gp1: string; acte: string; conjointGp1: string | null } | null;
  /**
   * ⚠⚠ DECISIONS 15 AND 16 a (16/09/2026): the deed is silent and GP1 alone
   * states a status ("Célibataire", its default value; "Marié(e)" without a
   * named spouse; "Veuve", "Divorcé(e)", "Pacsé(e)"): nothing is set on the
   * record, and GP1's statement is returned here so the submission says it (an
   * action: to fill in MyNotary). Absent in all other cases.
   */
  defautGp1NonRetenu?: string;
};

/**
 * A PRINCIPAL'S PERSON RECORD, AS THE SUBMISSION BUILDS IT.
 *
 * What goes to the landlord GP1 knows (the title holder): the RIB (it is
 * THEIR payout account), the file's contact details (they are the one the
 * manager has on the phone), and the civil status GP1 holds. Both members of
 * a couple leave married to each other, whatever GP1 says: it is what the
 * deed and the file establish, and the condition for MyNotary to accept the
 * marriage link. The protection measure read in the deed goes onto the record
 * (`incapacite = oui` and its text); without a mention, the record leaves
 * capable (agency rule, 26/08/2026).
 *
 * ⚠⚠ THE DEED PREVAILS WHEN GP1 CONTRADICTS IT ON CIVIL STATUS. Until
 * 15/09/2026, GP1 came first on the `situation_maritale` question: GP1
 * "Marié(e)" (naming nobody) against a "Célibataire" deed sent the record
 * married WHILE the CELIBATAIRE link was declared from the deed, and the
 * record contradicted itself. When the deed states a status and GP1 states
 * another, the record follows the deed, and the contradiction is returned
 * (`etatCivil.contradiction`) so the submission states it. GP1 only keeps
 * control when the deed is silent AND it names a spouse ("Marié(e)" to
 * someone, retained 2): GP1 ALONE sends no marital status ("Célibataire", its
 * default value, decision 15; "Marié(e)" without a spouse, "Veuve",
 * "Divorcé(e)", "Pacsé(e)", decision 16 a of 16/09/2026): the field stays
 * empty, stated, an action. No LINK leaves from GP1 alone either.
 *
 * ⚠ The identity (name, first names, birth date) goes through
 * `identiteSureDuMandant`: the read card no longer has the last word on the
 * name against the deed, nor on a date its MRZ does not validate.
 */
export function submissionPersonRecord(
  ext: SubmissionExtraction | null | undefined,
  holderItem: SubmissionHolder | null,
  context: {
    /** All principals of the file (companies included): for "a single holder, the document is theirs". */
    nombreDeDetenteurs: number;
    /** Is this principal the owner GP1 knows? */
    estLeTitulaireGp1: boolean;
    /** The file's email and phone (they go to the title holder). */
    coordonnees: { email?: string | null; telephone?: string | null } | null;
    /** The civil status GP1 holds (it goes to the title holder, outside a couple). */
    etatCivilGp1: { situationFamiliale?: string | null; nomConjoint?: string | null } | null;
    /**
     * Non-null when this principal is a couple member: the other spouse's
     * name, and the other spouse themselves (first name, name, married name) so
     * the deed's appearance clause is read where it names one of the two.
     */
    couple: { nomDeLAutre: string | null; autre?: NamedSpouse | null } | null;
    /**
     * The file's OTHER principals (natural persons): an ID document this
     * principal and a namesake can bear is attributed to nobody (eighth round
     * of 15/09/2026, the father and his son).
     */
    autresDetenteurs?: Array<{ prenom?: string | null; nom?: string | null; nomUsage?: string | null } | null | undefined>;
    /**
     * The status the manager confirmed on the screen for this principal (a MyNotary code: `celibataire`,
     * `marie`, `pacse`, `divorce`, `veuf`). It goes onto the record ONLY when the deed is silent: the deed
     * still prevails, and GP1 alone still sends nothing (decisions 15 and 16 a), a person answered for it.
     */
    situationConfirmee?: string | null;
  }
) {
  const idDocuments = submissionIdDocuments(ext);
  const fileIdCard = ext?.cni && typeof ext.cni === "object" ? (ext.cni as Record<string, unknown>) : null;
  const identity = principalReliableIdentity(idDocuments, holderItem, {
    nombreDeDetenteurs: context.nombreDeDetenteurs,
    cniDuDossier: fileIdCard,
    // ⚠ The name of a principal only GP1 names (`__deGp1`) is not the deed's:
    // the caveat would say "l'acte dit X" for a name only GP1 carries. For
    // them, the card keeps control of the name.
    nomFaitFoi: !holderItem?.__deGp1,
    autresDetenteurs: context.autresDetenteurs ?? [],
  });
  const caveats: RecordCaveat[] = [...identity.reserves];
  const protection =
    typeof holderItem?.protection === "string" && holderItem.protection.trim()
      ? { sousProtection: true, regime: holderItem.protection.trim() }
      : { sousProtection: false };

  // The civil status: the couple first, then the deed when it states a
  // status, GP1 (for the title holder) when the deed is silent.
  const deedStatement = (holderItem?.statutMatrimonial ?? "").trim() || null;
  const deedCode = mynotaryMaritalStatusCode(deedStatement);
  const gp1Statement = (context.etatCivilGp1?.situationFamiliale ?? "").trim() || null;
  const gp1Code = mynotaryMaritalStatusCode(gp1Statement);
  const gp1Spouse = (context.etatCivilGp1?.nomConjoint ?? "").trim() || null;
  const who = holderDisplayName(holderItem) || "ce mandant";
  // ⚠⚠ THE SPOUSE THE DEED NAMES IN THE PRINCIPAL'S STATUS ("Mariée à Monsieur
  // Jean MARTIN") GOES ONTO THEIR RECORD (fifteenth round, 16/09/2026, rule 0
  // ter). Until then `nom_conjoint` only came from the couple or GP1: outside a
  // couple, the record left married WITHOUT a spouse and the mandate printed
  // "mariée à ______" while the deed writes the name (real server, angle A3 of
  // review 15). Only when the deed says this principal is MARRIED (a widow
  // names her deceased husband: nothing). When GP1 names ANOTHER spouse than
  // the deed, the two sources contradict each other: nothing is set, and it is
  // stated (rule 22).
  const deedPartner = deedCode === "marie" ? spouseNamedInStatement(deedStatement) : null;
  const retainedSpouse = (fromGp1: string | null) => {
    if (!deedPartner) return fromGp1;
    if (fromGp1 && !isSamePerson(fromGp1, deedPartner)) {
      caveats.push({
        sujet: "conjoint-contradiction",
        texte:
          `⚠ L'acte nomme « ${deedPartner} » comme époux de ${who} et GP1 nomme « ${fromGp1} » : les deux sources se contredisent, ` +
          "aucun nom de conjoint n'est posé sur sa fiche. À trancher pièces ouvertes avant signature, puis à renseigner chez MyNotary.",
      });
      return null;
    }
    caveats.push({
      sujet: "conjoint-acte",
      texte: `Conjoint de ${who} d'après l'acte : « ${deedPartner} »${fromGp1 ? ` (GP1 le nomme aussi : « ${fromGp1} »)` : ""}.`,
    });
    // GP1 names them too: its spelling (the one of the letters) stays, as before.
    return fromGp1 ?? deedPartner;
  };
  let civilStatus: { situationFamiliale?: string | null; nomConjoint?: string | null } | null;
  let retained: RetainedCivilStatus;
  if (context.couple && notMarriedPerDeed(deedStatement)) {
    // ⚠⚠ BELT AND BRACES (eighth round of 15/09/2026): the couple should never
    // get here with a deed saying this principal is widowed, divorced, PACS or
    // single (`coupleParmiLesDetenteursAvecMotif` rejects it). If it did, NEVER
    // "Marié(e)" through the couple: the record follows the deed, no spouse,
    // and the caveat says so for the submission to declare nothing.
    civilStatus = { situationFamiliale: deedStatement, nomConjoint: null };
    retained = { situation: deedCode, source: "acte", contradiction: null };
    caveats.push({
      sujet: "couple",
      texte:
        `Le dossier donnait ${holderDisplayName(holderItem) || "ce mandant"} marié(e) à ${context.couple.nomDeLAutre ?? "un autre mandant"}, ` +
        `mais l'acte le dit « ${deedStatement} ». L'acte fait foi : sa fiche part avec la situation de l'acte, aucun mariage n'est déclaré.`,
    });
  } else if (context.couple && deedCode === null && context.etatCivilGp1 && gp1StatusRulesOutMarriage(gp1Statement)) {
    // ⚠⚠ BELT AND BRACES (ninth round of 15/09/2026): the deed is silent on
    // this principal and GP1, the only source speaking, says widowed, divorced
    // or PACS (never "célibataire", wrong on 6587). The couple should not get
    // here (`coupleParmiLesDetenteursAvecMotif` rejects it); if it did, NEVER
    // "Marié(e)": the record follows GP1, no spouse, and the caveat says so for
    // the submission to declare nothing.
    civilStatus = { situationFamiliale: gp1Statement, nomConjoint: null };
    retained = { situation: gp1Code, source: "gp1", contradiction: null };
    caveats.push({
      sujet: "couple",
      texte:
        `Le dossier donnait ${holderDisplayName(holderItem) || "ce mandant"} marié(e) à ${context.couple.nomDeLAutre ?? "un autre mandant"}, ` +
        `mais l'acte ne dit rien de sa situation et GP1 le dit « ${gp1Statement} ». Sa fiche part avec la situation de GP1, aucun mariage n'est déclaré.`,
    });
  } else if (context.couple) {
    civilStatus = { situationFamiliale: "Marié(e)", nomConjoint: context.couple.nomDeLAutre };
    retained = { situation: "marie", source: "couple", contradiction: null };
  } else if (deedCode === null && confirmedMaritalCode(context.situationConfirmee)) {
    // The deed is silent and the manager answered on the screen: their answer goes onto the record, whatever
    // GP1 says. No spouse is named from it: a marriage confirmed without a name leaves the spouse to enter.
    const confirmed = confirmedMaritalCode(context.situationConfirmee) as string;
    civilStatus = { situationFamiliale: CONFIRMED_MARITAL_LABELS[confirmed], nomConjoint: null };
    retained = { situation: confirmed, source: "ecran", contradiction: null };
    caveats.push({
      sujet: "situation-ecran",
      texte: `Situation maritale de ${who} confirmée sur l'écran : « ${CONFIRMED_MARITAL_LABELS[confirmed]} » (l'acte n'en dit rien).`,
    });
  } else if (!context.estLeTitulaireGp1) {
    // Outside a couple and not the title holder: GP1's civil status does not
    // apply, the deed stays (and the spouse the deed names goes onto the record).
    const spouse = retainedSpouse(null);
    civilStatus = spouse ? { situationFamiliale: deedStatement, nomConjoint: spouse } : null;
    retained = { situation: deedCode, source: deedCode ? "acte" : null, contradiction: null };
  } else if (deedCode && gp1Code && deedCode !== gp1Code) {
    // ⚠ GP1 contradicts the deed: the deed prevails on the record, and we say so.
    civilStatus = { situationFamiliale: deedStatement, nomConjoint: deedCode === "marie" ? retainedSpouse(gp1Spouse) : null };
    retained = {
      situation: deedCode,
      source: "acte",
      contradiction: { gp1: gp1Statement as string, acte: deedStatement as string, conjointGp1: gp1Spouse },
    };
    caveats.push({
      sujet: "etat-civil",
      texte:
        `GP1 porte « ${gp1Statement} »${gp1Spouse ? ` (conjoint « ${gp1Spouse} »)` : ""} pour ${holderDisplayName(holderItem) || "le mandant"} ; ` +
        `l'acte le dit « ${deedStatement} ». L'acte fait foi : sa fiche part avec la situation de l'acte. La fiche GP1 est à vérifier.`,
    });
  } else if (deedCode === null && gp1Code && !(gp1Code === "marie" && gp1Spouse)) {
    // ⚠⚠ THE AGENCY'S DECISION 15 (16/09/2026, fourteenth round): GP1'S
    // "CÉLIBATAIRE" STATUS ALONE NEVER GOES ONTO THE RECORD. It is GP1's
    // DEFAULT value, wrong on 6587 (Hugo is married); retained 3 already kept
    // it out of the CELIBATAIRE link, but the RECORD still received it
    // (measured on the real server by review 14: a record with
    // `situation_maritale = celibataire` on GP1's word alone).
    //
    // ⚠⚠ AND DECISION 16 a (16/09/2026, seventeenth round): GP1 ALONE NEVER
    // SENDS A MARITAL STATUS, whatever it is ("Marié(e)" without a named
    // spouse, "Veuve", "Divorcé(e)", "Pacsé(e)", "Célibataire"), when the deed
    // is silent: the field stays EMPTY and it is stated (an action: to fill in
    // MyNotary, document open). Until then GP1 "Marié(e)" without a spouse sent
    // `situation_maritale = marie` without a spouse (the mandate printed
    // "marié(e) à ______"), and "Veuve" / "Divorcé(e)" left on GP1's word
    // alone. Only GP1 "Marié(e)" WITH a NAMED spouse stays a source (retained
    // 2). The rule lives HERE, in the single reader (rule 13 bis): the
    // submission and the post-submission check no longer each have a copy.
    civilStatus = null;
    retained = { situation: null, source: null, contradiction: null, defautGp1NonRetenu: gp1Statement as string };
    caveats.push({
      sujet: "situation-non-posee",
      texte:
        gp1Code === "celibataire"
          ? `Situation matrimoniale de ${holderDisplayName(holderItem) || "ce mandant"} non énoncée par l'acte ; GP1 dit « ${gp1Statement} », ` +
            `valeur par défaut non retenue : la case reste vide, à renseigner chez MyNotary.`
          : `Situation matrimoniale de ${holderDisplayName(holderItem) || "ce mandant"} non énoncée par l'acte ; GP1 dit « ${gp1Statement} »${
              gp1Code === "marie" ? " sans nommer de conjoint" : ""
            }, l'acte ne le dit pas : GP1 seul ne fait partir aucune situation, la case reste vide, à renseigner chez MyNotary pièce ouverte.`,
    });
  } else if (gp1Code) {
    // GP1 holds the owner's civil status (the deed says the same thing, or is
    // silent while GP1 says married TO A NAMED SPOUSE: retained 2); the spouse
    // the deed names completes a spouse GP1 does not name.
    civilStatus = { situationFamiliale: gp1Statement, nomConjoint: retainedSpouse(gp1Spouse) };
    retained = { situation: gp1Code, source: "gp1", contradiction: null };
  } else {
    // GP1 says nothing (or nothing recognised): the deed, and the spouse GP1
    // names (or the one the deed names).
    civilStatus = { situationFamiliale: deedStatement, nomConjoint: retainedSpouse(gp1Spouse) };
    retained = { situation: deedCode, source: deedCode ? "acte" : null, contradiction: null };
  }

  // The regime the deed states but we cannot code: stated, never guessed. The
  // marriage date, when the deed gives it, settles "communauté légale" (6587:
  // married after 1966), and the deed's appearance clause is the second
  // angle when the status is only the short form (decision 14), as in
  // `construireFichePersonne` (the single regime reader). And the details of a
  // SET regime (unknown date, unstated modification, foreign law as text,
  // origin of a contractual regime) are stated too, apart: the record carries
  // it, the manager must know with what.
  const deedQuote = ext?.acte?.citationAcquereur ?? ext?.citationAcquereur ?? null;
  const marriageDate = deedDateToIso(holderItem?.mariageDate ?? null);
  // The people whose appearance clause can carry THIS marriage: the principal,
  // and their spouse when in a couple (a marriage sentence is only attributed
  // to whom it names, sixth round).
  const partner: NamedSpouse[] = [
    ...(holderItem
      ? [{ prenom: holderItem.prenom ?? null, nom: holderItem.nom ?? null, nomUsage: holderItem.nomUsage ?? null }]
      : []),
    ...(context.couple?.autre ? [context.couple.autre] : []),
  ];
  const uncodedRegime = recognizedButUncodedRegime(deedStatement, marriageDate, deedQuote, partner);
  if (uncodedRegime) {
    caveats.push({
      sujet: "regime",
      texte: `L'acte énonce ${uncodedRegime} : aucun régime matrimonial n'est posé sur la fiche de ${holderDisplayName(holderItem) || "ce mandant"}. À renseigner chez MyNotary.`,
    });
  }
  const regimeDetail = matrimonialRegimeNote(deedStatement, marriageDate, deedQuote, partner);
  if (regimeDetail) {
    caveats.push({
      sujet: "regime-precision",
      texte: `Régime matrimonial de ${holderDisplayName(holderItem) || "ce mandant"} : ${regimeDetail}.`,
    });
  }

  const record = buildNaturalPersonRecord(
    // The null values GP1 returns are read as absent (see the type).
    holderItem as unknown as TitleHolder | null,
    identity.pourLaFiche as unknown as ExtractedIdentityDocument | null,
    context.estLeTitulaireGp1 ? (ext?.rib ?? null) : null,
    context.estLeTitulaireGp1 ? context.coordonnees : null,
    civilStatus,
    protection,
    { citationAcquereur: deedQuote, epoux: partner }
  );
  // ⚠⚠ AN INFERRED MARRIED NAME ONLY LEAVES AS MARRIED NAME IF A SOURCE
  // ESTABLISHES THE MARRIAGE (review of 21/09/2026, round 2; for the agency to
  // settle: rule 32 against decision 16 a). Rule 32 grounds the MATCHING: the
  // mother "Marie DUPONT" (deed), known to GP1 as "Marie MARTIN" (the name of
  // her co-owner son), is indeed the same person, not a third principal. But
  // no document writes this married name: GP1 carries it as a NAME, not as a
  // married name, and decision 16 a rejects the couple ("GP1 seul ne fait
  // partir aucun mariage, et le nom d'usage seul n'en fait pas un : une veuve,
  // une divorcée le portent aussi"). Until this review, the record left with
  // "Nom d'usage (nom marital) : MARTIN" while the submission said no source
  // established the marriage. Now the inferred name is only set if the couple
  // is retained (the other spouse is the one whose name was inferred) or if
  // GP1 says "Marié(e)" TO A NAMED SPOUSE bearing that name (retained 2);
  // otherwise the field stays empty and it is stated, an action (to confirm
  // with the document open). The READ married name (deed, card) is not
  // concerned. A single reader: the submission and the check go through here.
  const inferredUsageName = holderItem?.__nomUsageDeduit === true ? (holderItem.nomUsage ?? "").trim() : "";
  if (inferredUsageName && record.informations_personnelles_nom_usage !== undefined) {
    const byCouple = retained.source === "couple";
    const byGp1WithSpouse =
      retained.source === "gp1" &&
      retained.situation === "marie" &&
      !!gp1Spouse &&
      eitherNameContainsOther(gp1Spouse, inferredUsageName);
    if (!byCouple && !byGp1WithSpouse) {
      delete record.informations_personnelles_nom_usage;
      caveats.push({
        sujet: "nom-usage-non-pose",
        texte:
          `GP1 connaît ${who} sous le nom « ${inferredUsageName} » (le nom d'un autre mandant, tenu pour son nom d'usage), ` +
          `mais aucune source n'établit le mariage : le nom d'usage (nom marital) n'est pas posé sur sa fiche, à confirmer pièce ouverte puis à renseigner chez MyNotary.`,
      });
    }
  }
  return { fiche: record, carte: identity.carte, reserves: caveats, etatCivil: retained };
}

/** The manager of a principal company, as the submission builds them. */
export type SubmissionCompanyManager = {
  /** The name as the Kbis writes it, and their capacity. */
  nomKbis: string;
  qualite: string;
  /** Their ID card, when a read document names them. */
  carte: Record<string, unknown> | null;
  /** Does GP1 carry them as the file's owner (6963: the manager instead of her SCI)? */
  estLeBailleurGp1: boolean;
  /** Their natural-person record, as it leaves. */
  fiche: MynotaryAnswers;
  /** "first names name" as their record leaves, or the Kbis name. */
  nom: string;
  sexe: "homme" | "femme" | null;
  email: string | null;
  telephone: string | null;
  /** What their card leaves to say (two birth dates, document to open, expired). */
  reserves: RecordCaveat[];
};

/**
 * THE PRINCIPAL COMPANY, AS THE SUBMISSION BUILDS IT: the company according to
 * the SINGLE reader (`societeDuDetenteur`, Kbis and deed crossed), its
 * manager's record, and the legal-entity record naming its representative.
 *
 * ⚠⚠ THE AGENCY'S ORDER OF 04/09/2026 (file 6455): "tu mets le siret, le gérant,
 * le tribunal, l'adresse du siège, bref les éléments du K BIS", "bien sûr la
 * CNI doit être au nom du gérant", "et le gérant est nommé dans le Kbis". And
 * of 11/09 (6963): GP1 carries the manager instead of her SCI; the company is
 * the owner, the manager signs FOR it.
 *
 * The manager's civil status: their ID card first (the one NAMING them), GP1
 * next when it carries them as the file's owner (their contact details are
 * then the file's), the Kbis as fallback (its capitals give the family name).
 * ⚠ The file's RIB is the COMPANY's: it only gives the manager's address if it
 * is in THEIR name, otherwise their record would take the SCI's bank address
 * as domicile.
 *
 * Returns `null` only when the company is neither named by the deed nor
 * described by a Kbis: nothing can leave for this principal.
 */
export function submissionLegalEntityRecord(
  ext: SubmissionExtraction | null | undefined,
  holderItem: Pick<SubmissionHolder, "raisonSociale" | "siret" | "adresseSiege" | "capital"> | null | undefined,
  contactDetails: { email?: string | null; telephone?: string | null } | null,
  gp1: { bailleurPrenom?: string | null; bailleurNom?: string | null } | null | undefined,
  /**
   * How many companies the deed names (tenth round, 16/09/2026): the file's
   * single Kbis is only attributed without number or name to a SINGLE
   * company; with two companies, the one nothing pairs leaves from the deed
   * alone, with its caveat, instead of receiving the other's name and manager.
   */
  options?: { societesDansLActe?: number }
) {
  const deed = (ext?.acte ?? ext ?? null) as { citationAcquereur?: string | null } | null;
  const company = corporatePrincipalOfDeedHolder(
    ext?.kbis ?? null,
    {
      raisonSociale: holderItem?.raisonSociale ?? null,
      siret: holderItem?.siret ?? null,
      adresseSiege: holderItem?.adresseSiege ?? null,
      capital: holderItem?.capital ?? null,
      citationAcquereur: deed?.citationAcquereur ?? null,
    },
    options
  );
  if (!company) return null;

  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  let manager: SubmissionCompanyManager | null = null;
  if (company.gerant) {
    const g = company.gerant;
    const idDocuments = submissionIdDocuments(ext);
    const gp1LandlordName = holderDisplayName({ prenom: gp1?.bailleurPrenom ?? null, nom: gp1?.bailleurNom ?? null });
    const isGp1Landlord = !!gp1LandlordName && isSamePerson(g.nom, gp1LandlordName);
    const fallback = splitSurnameAndGivenNamesByCapitals(g.nom);
    const managerHolder: SubmissionHolder = {
      type: "physique",
      prenom: (isGp1Landlord ? gp1?.bailleurPrenom : null) ?? fallback.prenoms ?? undefined,
      nom: (isGp1Landlord ? gp1?.bailleurNom : null) ?? fallback.nom,
      civilite: null,
      email: isGp1Landlord ? (contactDetails?.email ?? null) : null,
      telephone: isGp1Landlord ? (contactDetails?.telephone ?? null) : null,
      domicile: null,
      quotePart: "",
    };
    // Their ID card, among all those read: the one that
    // NAMES them (the agency's rule of 04/09: the CNI must be in the manager's name), by the
    // Kbis name. ⚠ Two readings that disagree on the birth date are
    // settled by the machine-readable zone (6963, 15/09/2026), and what is wrong
    // with the document is stated. The Kbis name (its capitals) is not reliable enough
    // to override the card: `nomFaitFoi` stays false here.
    const identity = principalReliableIdentity(
      idDocuments,
      { prenom: fallback.prenoms ?? null, nom: fallback.nom, dateNaissance: null },
      { nombreDeDetenteurs: 99, cniDuDossier: null, nomFaitFoi: false }
    );
    const idCard = identity.carte;
    const rib = ext?.rib ?? null;
    const managerRib = rib && (!rib.titulaire || isSamePerson(String(rib.titulaire), g.nom)) ? rib : null;
    const record = buildNaturalPersonRecord(
      managerHolder as unknown as TitleHolder,
      identity.pourLaFiche as unknown as ExtractedIdentityDocument | null,
      managerRib,
      isGp1Landlord ? contactDetails : null,
      null,
      { sousProtection: false }
    );
    manager = {
      nomKbis: g.nom,
      qualite: g.qualite,
      carte: idCard,
      estLeBailleurGp1: isGp1Landlord,
      fiche: record,
      nom: [str(record.prenoms), str(record.nom)].filter(Boolean).join(" ") || g.nom,
      sexe: record.sexe === "homme" || record.sexe === "femme" ? record.sexe : null,
      email: str(record.email),
      telephone: str(record.telephone),
      reserves: identity.reserves,
    };
  }

  // ⚠⚠ THE FILE'S ARTICLES OF ASSOCIATION ONLY DESCRIBE THE COMPANY THEY NAME
  // (eleventh round, 16/09/2026): with two companies in the deed, the corporate purpose and
  // the articles date of SCI HDV went onto the second one's record
  // (measured on the real server). The articles extract carries
  // a company name: a company alone in the deed receives them (they are
  // its own, as before); with several, only the one the articles name.
  const readStatuses = ext?.statuts ?? null;
  const statusesForIt =
    !!readStatuses &&
    ((options?.societesDansLActe ?? 1) <= 1 ||
      sameCompanyName(typeof readStatuses.raisonSociale === "string" ? readStatuses.raisonSociale : null, company.nom) ||
      sameCompanyName(
        typeof readStatuses.raisonSociale === "string" ? readStatuses.raisonSociale : null,
        holderItem?.raisonSociale ?? null
      ));
  const legalEntityRecord = buildLegalEntityRecord(company, {
    statuts: statusesForIt ? { objet: readStatuses.objet ?? null, dateStatuts: readStatuses.dateStatuts ?? null } : null,
    contact: contactDetails,
    representant: manager
      ? {
          prenoms: (manager.fiche.prenoms as string | undefined) ?? null,
          nom: (manager.fiche.nom as string | undefined) ?? null,
          sexe: manager.sexe,
          email: manager.email,
          telephone: manager.telephone,
        }
      : null,
  });
  const principal: { societe: CorporatePrincipal; gerant: SubmissionCompanyManager | null; ficheMorale: MynotaryAnswers } = {
    societe: company,
    gerant: manager,
    ficheMorale: legalEntityRecord,
  };
  return principal;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * THE PROPERTY AND THE MANDATE, AS THE SUBMISSION BUILDS THEM (rule 13 bis).
 *
 * ⚠⚠ MEASURED ON 15/09/2026: the post-submission check called
 * `buildMynotaryPropertyRecord` and `buildMynotaryMandateAnswers` with FEWER arguments
 * than the submission. The expected mandate was the agency rule (computed fees)
 * when the submission had set GP1's (negotiated, « GP1 D'ABORD »): on every
 * GP file the report said « divergent » with an expected amount that came
 * from no document (GP1's negotiated amount on their side, a computed amount
 * « attendu »), and wrongly returned ok = false. The expected property ignored
 * the DPE stored under `diagnostics.dpe` (the GP module), the tax number and
 * the floor: they were not compared at all, with no caveat saying so.
 *
 * These two builds therefore live here, called by the submission AND by the
 * check. Zero wrong figures (rule 15): a report that compares against something
 * other than what was sent invents a divergence.
 * ═══════════════════════════════════════════════════════════════════════════ */

/** What GP1 says of this file's MANDATE, carried by the submission and by the check. */
export type Gp1MandateData = {
  /** The unit's tax number, when the tax record does not give it. */
  identifiantFiscal?: string | null;
  numeroMandat?: string | null;
  libelleHonorairesBailleur?: string | null;
  libelleHonorairesLocataire?: string | null;
  depotGarantieChoix?: string | null;
  etatDesLieuxHonoraires?: "inclus" | "nonInclus" | "nonRenseigne" | null;
  redactionBailHonoraires?: "inclus" | "nonInclus" | "offert" | "repriseGestion" | "inconnu" | null;
  /**
   * The matrimonial regime GP1 holds for the owner: the mandate's fallback
   * when the deed NAMES no regime (« Mariée » is not one,
   * the agency, 11/09/2026; see `mandateMatrimonialRegime`).
   */
  regimeMatrimonial?: string | null;
};

/** The extraction as the submission and the check receive it, for the property and the mandate. */
export type SubmissionPropertyExtraction = {
  acte?: TitleDeedExtraction | null;
  taxe?: PropertyTaxSummary | null;
  charges?: RecoverableCharges | null;
  tantiemes?: string | null;
  dpe?: (DpeReading & { validite?: string | null; dateRealisation?: string | null }) | null;
  diagnostics?: {
    dpe?: (DpeReading & { validite?: string | null; dateRealisation?: string | null }) | null;
    diagnosticsPresents?: Array<{ type?: string; dateRealisation?: string | null }> | null;
  } | null;
  ficheBien?: { numeroFiscalLocal?: string | null } | null;
  [other: string]: unknown;
};

/**
 * THE FILE'S DPE, with its validity ESTABLISHED.
 *
 * ⚠ It does not live in the same place depending on the flow: the standalone one stores it
 * under `dpe`, the GP module's universal reading under `diagnostics.dpe`. The
 * validity is established by the printed expiry date when it exists, otherwise by
 * the report date and the ten-year rule (`assessDiagnosticValidity`); with neither
 * one, unknown, and « dpe_statut » stays with the manager. `reference`:
 * the day of judgement (the submission, or the check that replays it).
 */
export function submissionDpe(ext: SubmissionPropertyExtraction | null | undefined, reference: Date = new Date()) {
  const raw = ext?.dpe ?? ext?.diagnostics?.dpe ?? null;
  if (!raw) return null;
  let valid: boolean | null = null;
  const deadline = raw.validite ?? null;
  if (deadline && /^\d{4}-\d{2}-\d{2}/.test(deadline)) {
    valid = deadline.slice(0, 10) >= reference.toISOString().slice(0, 10);
  } else {
    const reportDate =
      raw.dateRealisation ??
      (Array.isArray(ext?.diagnostics?.diagnosticsPresents)
        ? (ext.diagnostics.diagnosticsPresents.find((x) => x.type === "dpe")?.dateRealisation ?? null)
        : null);
    if (reportDate) valid = assessDiagnosticValidity("dpe", reportDate, null, reference).valide ?? null;
  }
  const dpe: DpeReading = { ...raw, valide: valid };
  return dpe;
}

/**
 * THE PROPERTY RECORD, as the submission builds it: the deed, the property tax,
 * the decisions, the DPE (in both places, validity established), the
 * deed's shares, the unit's tax number (tax record, otherwise GP1)
 * and the floor read in the service charge statement.
 */
export function submissionPropertyRecord(
  ext: SubmissionPropertyExtraction | null | undefined,
  decisions: Decisions | null | undefined,
  gp1: Pick<Gp1MandateData, "identifiantFiscal"> | null | undefined,
  reference: Date = new Date()
) {
  const deed = ext?.acte ?? (ext as TitleDeedExtraction | null | undefined) ?? null;
  const mainLot = splitDwellingAndAnnexLots(deed?.lots, decisions?.lotsExclus).principal;
  return buildMynotaryPropertyRecord(
    deed,
    ext?.taxe ?? null,
    decisions ?? null,
    submissionDpe(ext, reference),
    ext?.tantiemes ?? null,
    {
      // The unit's tax number: tax record first, GP1 next.
      // The property tax notice only carries the taxpayer's number.
      numeroFiscal: ext?.ficheBien?.numeroFiscalLocal ?? gp1?.identifiantFiscal ?? null,
      // The floor is only written in the statement's lot label.
      etage: lotFloorFromChargeStatement(ext?.charges ?? null, mainLot?.num ?? null),
    }
  );
}

/**
 * THE MANDATE ANSWERS, as the submission sets them on the operation: the
 * corrections of the validation screen (`parametres`), the DPE, and what GP1
 * says of the mandate (negotiated fees, register number, security deposit,
 * inventory and lease drafting included or not). `mandantPersonneMorale`
 * : the documents of the principal company actually uploaded, known only
 * after the upload (the submission sets the answers a second time); null when
 * they are unknown, and `pieces_personne_morale_bailleur` is then not
 * set.
 */
export function submissionMandateAnswers(
  terms: AgencyTerms,
  ext: SubmissionPropertyExtraction | null | undefined,
  decisions: Decisions | null | undefined,
  params: MynotaryAnswers | null | undefined,
  gp1: Gp1MandateData | null | undefined,
  legalEntityPrincipal: { piecesDeposees: Array<"piece_identite" | "kbis" | "statuts"> } | null,
  reference: Date = new Date()
) {
  const deed = ext?.acte ?? (ext as TitleDeedExtraction | null | undefined) ?? null;
  return buildMynotaryMandateAnswers(
    terms,
    deed,
    decisions ?? null,
    ext?.taxe ?? null,
    ext?.charges ?? null,
    params ?? null,
    submissionDpe(ext, reference),
    {
      numeroMandat: gp1?.numeroMandat ?? null,
      libelleHonorairesBailleur: gp1?.libelleHonorairesBailleur ?? null,
      libelleHonorairesLocataire: gp1?.libelleHonorairesLocataire ?? null,
      depotGarantieChoix: gp1?.depotGarantieChoix ?? null,
      etatDesLieuxHonoraires: gp1?.etatDesLieuxHonoraires ?? null,
      redactionBailHonoraires: gp1?.redactionBailHonoraires ?? null,
      regimeMatrimonial: gp1?.regimeMatrimonial ?? null,
      mandantPersonneMorale: legalEntityPrincipal,
    }
  );
}
