/**
 * THE LINKS BETWEEN MYNOTARY RECORDS: who is married to whom, what the deed allows
 * to be declared.
 *
 * Situations met on two files, names invented: 6587 (Hugo BRUNET and Antoinette
 * LAMBERT, married according to the deed, GP1 saying « Célibataire » for Hugo and
 * carrying « Louise BRUNET » as co-owner) and 6520 (ROZE and GOURDON, both
 * « Célibataire »).
 */
import { describe, it, expect } from "vitest";
import { TERMS } from "../fixtures/agency-terms";
import type {
  TitleDeedExtraction,
  RecoverableCharges,
  Decisions,
  TitleHolder,
  Lot,
  PropertyTaxSummary,
} from "../../src/owner-file/owner-file-types";
// The « is a company » predicate is the one from mandate-principals.ts since 15/09/2026
// (a single one, rule 13 bis): the domain index exports it from there.
import {
  matchGp1CoOwner,
  idCardMatchedWithinOneLetter,
  idCardReadingDiscrepancy,
  isCorporateDeedHolder,
  principalsOfFile,
} from "../../src/mandate/mandate-principals";
// The shared pairing lives in person-name-matching.ts since the eighth round.
import { matchCandidateByName, nameContainsWordForWord, usageNameFromNameLabel } from "../../src/identity/person-name-matching";
import { readMrzExpiry } from "../../src/identity/mrz-reader";
import {
  MYNOTARY_LINK_TYPE,
  holderIdDocument,
  holderIdDocumentsWithReason,
  principalRecordKey,
  nonPrincipalSpouseToDeclare,
  gp1NonPrincipalSpouse,
  submissionCouple,
  coupleAmongHolders,
  coupleAmongHoldersWithReason,
  annexLotsDeclaration,
  type SubmissionHolder,
  unsetGp1MaritalStatusNotice,
  submissionDpe,
  gp1OwnerDeedDiscrepancy,
  submissionPropertyRecord,
  deedStatesMarriage,
  isContractScopedLink,
  marriedNameAttestedByIdDocument,
  submissionMandateAnswers,
  gp1StatusRulesOutMarriage,
  submissionHolders,
  recordNeedsAction,
  submissionLegalEntityRecord,
  submissionPersonRecord,
  identityNeedsAction,
  principalReliableIdentity,
  gp1OwnerHolderIndex,
  holdersMarriage,
  samePrincipalRecordKey,
  submissionIdDocuments,
  maritalStatusLinkToDeclare,
} from "../../src/mynotary/mynotary-record-links";
import { MARRIAGE_LINK_QUESTION_LABELS, marriageLinkAnswers } from "../../src/mynotary/mynotary-marriage-link";
import { deedQuoteNamesCompany } from "../../src/mandate/corporate-principal";
import {
  PERISHABLE_CIVIL_STATUS_QUESTIONS,
  buildNaturalPersonRecord,
  statementNamesASpouse,
  notMarriedPerDeed,
} from "../../src/mynotary/mynotary-mandate-records";
import naturalPersonJson from "../../src/mynotary/schemas/natural-person-record.json";

const HUGO = { prenom: "Hugo Gilbert Fernand", nom: "BRUNET", statutMatrimonial: "Mariée" };
const ANTOINETTE = { prenom: "Antoinette Louise", nom: "LAMBERT", statutMatrimonial: "Mariée" };
const ROZE = { prenom: "Fabrice", nom: "ROZE", statutMatrimonial: "Célibataire" };
const GOURDON = { prenom: "Odile", nom: "GOURDON", statutMatrimonial: "Célibataire" };

describe("⚠⚠ EIGHTH ROUND: a widow, a divorcee, a PACS partner enter no couple (the deed prevails)", () => {
  // The ordinary case of an estate: the mother, a widow, bears the name of her
  // late husband, which is also that of her son, her co-owner in indivision. Until
  // the evening of 15/09/2026, the safeguard only knew « célibataire »: she
  // went out « mariée à Paul MARTIN », a mother → son MARRIAGE went to the
  // notary, and if GP1 said « Veuve » the step ordered GP1 to be corrected.
  const MOTHER = {
    prenom: "Marie",
    nom: "DUPONT",
    nomUsage: "MARTIN",
    statutMatrimonial: "Veuve de Monsieur Jean MARTIN, non remariée",
  };
  const SON = { prenom: "Paul", nom: "MARTIN" };

  it("the widow's record goes out with the deed's status, never « mariée » to her son (domain safety belt)", () => {
    // Even if a couple were forced on it, `submissionPersonRecord` follows the deed.
    const r = submissionPersonRecord({ acte: { detenteurs: [MOTHER, SON] } }, MOTHER, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: { situationFamiliale: "Veuve", nomConjoint: null },
      couple: { nomDeLAutre: "Paul MARTIN", autre: SON },
    });
    expect(r.fiche.situation_maritale).toBe("veuf");
    expect(r.fiche.nom_conjoint).toBeUndefined();
    expect(r.etatCivil.situation).toBe("veuf");
    expect(r.reserves.some((x) => x.sujet === "couple" && /Veuve/.test(x.texte) && /aucun mariage/.test(x.texte))).toBe(true);
    // Without a couple: the record follows the deed, with no couple caveat.
    const aloneOne = submissionPersonRecord({ acte: { detenteurs: [MOTHER, SON] } }, MOTHER, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: { situationFamiliale: "Veuve", nomConjoint: null },
      couple: null,
    });
    expect(aloneOne.fiche.situation_maritale).toBe("veuf");
    expect(aloneOne.reserves.filter((x) => x.sujet === "couple")).toEqual([]);
  });
});

describe("⚠⚠ NINTH ROUND: names alone marry nobody, a source must STATE the marriage", () => {
  // The ordinary case of an estate, with a SILENT deed (the reader often keeps
  // the silent form): the mother « Marie DUPONT », known to GP1 under the name of
  // her late husband « Marie MARTIN » (status « Veuve »), in indivision with
  // her son Paul MARTIN. The eighth round only knew the status from
  // the DEED: rule 32 inferred the usage name MARTIN, the names made
  // the couple, and the only source that spoke (GP1: « Veuve ») was ignored.
  const MOTHER = { prenom: "Marie", nom: "DUPONT", statutMatrimonial: null, dateNaissance: "1950-03-03" };
  const SON = { prenom: "Paul", nom: "MARTIN", statutMatrimonial: null, dateNaissance: "1980-04-04" };
  const GP1_WIDOW = {
    bailleurPrenom: "Marie",
    bailleurNom: "MARTIN",
    situationFamiliale: "Veuve",
    nomConjoint: null,
    coBailleurs: [{ prenom: "Paul", nom: "MARTIN" }],
  };

  it("⚠⚠ REVIEW 9 PROBE: the mother silent in the deed, « Veuve » in GP1, is not married to her son; her record goes out WITHOUT a status (decision 16 a: GP1 alone sends nothing), said, one action", () => {
    const d = submissionHolders({ detenteurs: [MOTHER, SON] }, GP1_WIDOW);
    // Rule 32 does recognize « Marie MARTIN » as Marie DUPONT (usage name
    // MARTIN: a widow bears her husband's name): she is not a third
    // principal. But that usage name does not make a marriage.
    expect(d.detenteurs).toHaveLength(2);
    expect(d.detenteurs[0]?.nomUsage).toBe("MARTIN");
    const r = submissionCouple({ acte: { detenteurs: [MOTHER, SON] } }, d.detenteurs, GP1_WIDOW, undefined);
    expect(r.couple).toBeNull();
    expect(r.ambigu).toBeNull();
    expect(r.ecarte).toMatchObject({
      premier: 0,
      second: 1,
      origine: "acte",
      nonMariesSelonLActe: [],
      nonMarieSelonGp1: { index: 0, enonce: "Veuve" },
      sansSourceQuiDitLeMariage: true,
      conjointGp1Autre: null,
      acteNommeUnAutreEpoux: null,
      regimesDifferents: null,
    });
    // The mother's record: NO status (decision 16 a of 16/09/2026:
    // GP1 alone never sends a marital status, « Veuve »
    // included, when the deed is silent), no spouse, and the caveat says so
    // with an action (« GP1 seul dit « Veuve » … à renseigner pièce ouverte »).
    const f = submissionPersonRecord({ acte: { detenteurs: [MOTHER, SON] } }, d.detenteurs[0], {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: { situationFamiliale: "Veuve", nomConjoint: null },
      couple: null,
      autresDetenteurs: [d.detenteurs[1]],
    });
    expect(f.fiche.situation_maritale).toBeUndefined();
    expect(f.fiche.nom_conjoint).toBeUndefined();
    expect(f.etatCivil.source).toBeNull();
    expect(f.etatCivil.defautGp1NonRetenu).toBe("Veuve");
    expect(f.reserves.filter((x) => x.sujet === "couple")).toEqual([]);
    const unset = f.reserves.find((x) => x.sujet === "situation-non-posee");
    expect(unset?.texte).toContain("GP1 dit « Veuve », l'acte ne le dit pas : GP1 seul ne fait partir aucune situation");
    expect(unset?.texte).not.toContain("valeur par défaut");
    // ⚠⚠ AND THE INFERRED USAGE NAME (« MARTIN », the son's name) DOES NOT GO OUT
    // AS A MARRIED NAME (review of 21/09/2026, round 2): no source
    // establishes the marriage, the box stays empty and that is said, one action.
    expect(f.fiche.informations_personnelles_nom_usage).toBeUndefined();
    const usageName = f.reserves.find((x) => x.sujet === "nom-usage-non-pose");
    expect(usageName?.texte).toBe(
      "GP1 connaît Marie DUPONT sous le nom « MARTIN » (le nom d'un autre mandant, tenu pour son nom d'usage), mais aucune source n'établit le mariage : le nom d'usage (nom marital) n'est pas posé sur sa fiche, à confirmer pièce ouverte puis à renseigner chez MyNotary."
    );
    expect(recordNeedsAction([{ sujet: "nom-usage-non-pose" }])).toBe(true);
  });

  describe("⚠⚠ REVIEW OF 21/09/2026 (round 2): a married name INFERRED from GP1 only leaves as married name if a source establishes the marriage", () => {
    const base = { nombreDeDetenteurs: 2, coordonnees: null, autresDetenteurs: [SON] };
    const ext = { acte: { detenteurs: [MOTHER, SON] } };

    it("GP1 « Marié(e) » WITHOUT a named spouse (the review probe): couple discarded, usage name NOT set, said; GP1 « Veuve »: same", () => {
      const gp1 = { ...GP1_WIDOW, situationFamiliale: "Marié(e)" };
      const d = submissionHolders({ detenteurs: [MOTHER, SON] }, gp1);
      const couple = submissionCouple(ext, d.detenteurs, gp1, undefined);
      expect(couple.couple).toBeNull();
      expect(couple.ecarte?.gp1MarieSansConjoint).toEqual({ index: 0, enonce: "Marié(e)" });
      const f = submissionPersonRecord(ext, d.detenteurs[0], {
        ...base,
        estLeTitulaireGp1: true,
        etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: null },
        couple: null,
      });
      expect(f.fiche.nom).toBe("DUPONT");
      expect(f.fiche.informations_personnelles_nom_usage).toBeUndefined();
      expect(f.fiche.situation_maritale).toBeUndefined();
      expect(f.reserves.some((x) => x.sujet === "nom-usage-non-pose" && /« MARTIN »/.test(x.texte))).toBe(true);
      expect(recordNeedsAction(f.reserves)).toBe(true);
    });

    it("the RETAINED couple (the deed says the mother is married, the son is the other spouse): the inferred usage name goes out, with no caveat", () => {
      const gp1Silent = { ...GP1_WIDOW, situationFamiliale: null };
      const d = submissionHolders({ detenteurs: [{ ...MOTHER, statutMatrimonial: "Mariée" }, SON] }, gp1Silent);
      expect(d.detenteurs[0]?.__nomUsageDeduit).toBe(true);
      const f = submissionPersonRecord(
        { acte: { detenteurs: [{ ...MOTHER, statutMatrimonial: "Mariée" }, SON] } },
        d.detenteurs[0],
        {
          ...base,
          estLeTitulaireGp1: true,
          etatCivilGp1: null,
          couple: { nomDeLAutre: "Paul MARTIN", autre: d.detenteurs[1] },
        }
      );
      expect(f.etatCivil.source).toBe("couple");
      expect(f.fiche.informations_personnelles_nom_usage).toBe("MARTIN");
      expect(f.reserves.filter((x) => x.sujet === "nom-usage-non-pose")).toEqual([]);
    });

    it("GP1 « Marié(e) » TO A NAMED SPOUSE bearing that name (retained 2): the inferred usage name goes out; named under ANOTHER name: not set, said", () => {
      const gp1Married = { ...GP1_WIDOW, situationFamiliale: "Marié(e)", nomConjoint: "Jean MARTIN" };
      const d = submissionHolders({ detenteurs: [MOTHER, SON] }, gp1Married);
      const withSpouse = submissionPersonRecord(ext, d.detenteurs[0], {
        ...base,
        estLeTitulaireGp1: true,
        etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: "Jean MARTIN" },
        couple: null,
      });
      expect(withSpouse.etatCivil).toMatchObject({ situation: "marie", source: "gp1" });
      expect(withSpouse.fiche.informations_personnelles_nom_usage).toBe("MARTIN");
      expect(withSpouse.reserves.filter((x) => x.sujet === "nom-usage-non-pose")).toEqual([]);
      const otherName = submissionPersonRecord(ext, d.detenteurs[0], {
        ...base,
        estLeTitulaireGp1: true,
        etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: "Jean DURAND" },
        couple: null,
      });
      expect(otherName.fiche.informations_personnelles_nom_usage).toBeUndefined();
      expect(otherName.reserves.some((x) => x.sujet === "nom-usage-non-pose")).toBe(true);
    });

    it("a usage name that was READ (deed or card) always goes out: the rule only affects the inference", () => {
      const f = submissionPersonRecord(
        ext,
        { ...MOTHER, nomUsage: "MARTIN" },
        {
          ...base,
          estLeTitulaireGp1: true,
          etatCivilGp1: { situationFamiliale: "Veuve", nomConjoint: null },
          couple: null,
        }
      );
      expect(f.fiche.informations_personnelles_nom_usage).toBe("MARTIN");
      expect(f.reserves.filter((x) => x.sujet === "nom-usage-non-pose")).toEqual([]);
    });
  });

  it("⚠⚠ the record's safety belt: a couple forced through with a silent deed and GP1 « Veuve » goes out widowed, never married to the son", () => {
    const d = submissionHolders({ detenteurs: [MOTHER, SON] }, GP1_WIDOW);
    const f = submissionPersonRecord({ acte: { detenteurs: [MOTHER, SON] } }, d.detenteurs[0], {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: { situationFamiliale: "Veuve", nomConjoint: null },
      couple: { nomDeLAutre: "Paul MARTIN", autre: d.detenteurs[1] },
      autresDetenteurs: [d.detenteurs[1]],
    });
    expect(f.fiche.situation_maritale).toBe("veuf");
    expect(f.fiche.nom_conjoint).toBeUndefined();
    expect(
      f.reserves.some((x) => x.sujet === "couple" && /GP1 le dit « Veuve »/.test(x.texte) && /aucun mariage/.test(x.texte))
    ).toBe(true);
  });

  it("what SAYS the marriage: the deed status (« Mariée », a named regime), GP1 « Marié(e) » for the certain holder, a document with « ép. »", () => {
    expect(deedStatesMarriage("Mariée")).toBe(true);
    expect(deedStatesMarriage("épouse de Monsieur Jean MARTIN")).toBe(true);
    // A named matrimonial regime only exists within a marriage (6141, 6312, 6836).
    expect(deedStatesMarriage("communauté de biens réduite aux acquêts")).toBe(true);
    expect(deedStatesMarriage("Marié sous le régime légal suisse de la participation aux acquêts")).toBe(true);
    // ⚠⚠ A FOREIGN-LAW REGIME STATES THE MARRIAGE WITHOUT THE WORD « marié », and
    // without belonging to any French family (the legal regime of a region with
    // its own civil law, here « régime légal catalan »). The status then has
    // NEITHER a marital status code, NOR a regime family: stopping there would
    // leave the couple undeclared at the notary for spouses the deed clearly
    // states as married.
    expect(deedStatesMarriage("Soumise au régime légal catalan")).toBe(true);
    expect(deedStatesMarriage("Célibataire")).toBe(false);
    expect(deedStatesMarriage("Veuve de Monsieur Jean MARTIN, non remariée")).toBe(false);
    expect(deedStatesMarriage(null)).toBe(false);
    expect(deedStatesMarriage("")).toBe(false);
    // ⚠⚠ Through names, with GP1 « Marié(e) » WITHOUT a named spouse for the one who
    // bears the usage name: NOT corroborated (decision 16 a, review of 21/09/2026:
    // « seul GP1 « Marié(e) » AVEC un conjoint NOMMÉ reste une source »). The
    // two elements of the marriage (the usage name inferred from GP1, the status)
    // came from GP1 alone: the mother went out married to her son. The pair is
    // « sans source », and `gp1MarieSansConjoint` says why.
    const byGp1 = coupleAmongHoldersWithReason([{ ...MOTHER, nomUsage: "MARTIN" }, SON], {
      indexTitulaireGp1: 0,
      situationGp1: "Marié(e)",
    });
    expect(byGp1.couple).toBeNull();
    expect(byGp1.ecarte).toMatchObject({
      premier: 0,
      second: 1,
      origine: "acte",
      sansSourceQuiDitLeMariage: true,
      gp1MarieSansConjoint: { index: 0, enonce: "Marié(e)" },
      conjointGp1Autre: null,
    });
    // GP1 « Marié(e) » AND the named spouse being the other member: corroborated
    // (the GP1 path finds it first, `origine: "gp1"`).
    const byGp1WithSpouse = coupleAmongHoldersWithReason([{ ...MOTHER, nomUsage: "MARTIN" }, SON], {
      indexTitulaireGp1: 0,
      situationGp1: "Marié(e)",
      nomConjointGp1: "Paul MARTIN",
    });
    expect(byGp1WithSpouse.couple).toEqual({ premier: 0, second: 1, origine: "gp1" });
    // The same GP1 « Marié(e) » on the OTHER one (the son, holder) says nothing about the mother.
    const onOther = coupleAmongHoldersWithReason([{ ...MOTHER, nomUsage: "MARTIN" }, SON], {
      indexTitulaireGp1: 1,
      situationGp1: "Marié(e)",
    });
    expect(onOther.couple).toBeNull();
    expect(onOther.ecarte?.sansSourceQuiDitLeMariage).toBe(true);
    // (It is not the usage-name bearer whom GP1 says is married: nothing to say from GP1 for the mother.)
    expect(onOther.ecarte?.gp1MarieSansConjoint).toBeNull();
    // A document saying « ép. MARTIN »: corroborated.
    const byIdDocument = coupleAmongHoldersWithReason([{ ...MOTHER, nomUsage: "MARTIN", mariageDitParUnePiece: true }, SON], {
      indexTitulaireGp1: 0,
    });
    expect(byIdDocument.couple).toEqual({ premier: 0, second: 1, origine: "acte" });
  });

  it("⚠⚠ TWELFTH ROUND: a stated remarriage is a marriage, and the two readers never contradict each other (« l'acte dit le mariage » versus « l'acte fait foi »)", () => {
    const statements = [
      "Veuve en premières noces de Monsieur Jean MARTIN, épouse en secondes noces de Monsieur Paul DURAND",
      "Divorcée en premières noces de Monsieur Jean MARTIN, remariée en secondes noces avec Monsieur Paul DURAND, sous le régime de la séparation de biens",
      "Mariée en secondes noces, veuve en premières noces",
      "Veuve de Monsieur Jean MARTIN, non remariée",
      "Divorcée de Monsieur Jean MARTIN, non remariée",
      "Veuve de Monsieur Jean MARTIN, mariée sous le régime de la communauté",
      "Mariée",
      "Célibataire",
      "communauté de biens réduite aux acquêts",
    ];
    // Never both at once: a statement that says the marriage is not a
    // statement that rules the marriage out.
    for (const e of statements) expect(deedStatesMarriage(e) && notMarriedPerDeed(e)).toBe(false);
    expect(deedStatesMarriage(statements[0])).toBe(true);
    expect(notMarriedPerDeed(statements[0])).toBe(false);
    expect(deedStatesMarriage(statements[1])).toBe(true);
    expect(notMarriedPerDeed(statements[1])).toBe(false);
    expect(deedStatesMarriage(statements[2])).toBe(true);
    expect(notMarriedPerDeed(statements[3])).toBe(true);
    expect(notMarriedPerDeed(statements[4])).toBe(true);
    // A widow whose deed recalls the regime of her past marriage: the deed
    // prevails (widow), the named regime does NOT say an ongoing marriage.
    expect(notMarriedPerDeed(statements[5])).toBe(true);
    expect(deedStatesMarriage(statements[5])).toBe(false);
    // The remarried woman and her second husband as co-principal: the couple holds, through the
    // names as through GP1, and « Situation maritale » no longer says « ce lien
    // demande la fiche de l'autre personne ».
    const MRS = { prenom: "Marie", nom: "DUPONT", nomUsage: "DURAND", statutMatrimonial: statements[0] };
    const MR = { prenom: "Paul", nom: "DURAND" };
    const r = coupleAmongHoldersWithReason([MRS, MR], {
      indexTitulaireGp1: 0,
      situationGp1: "Marié(e)",
      nomConjointGp1: "Paul DURAND",
    });
    expect(r.couple).toEqual({ premier: 0, second: 1, origine: "gp1" });
    expect(r.ecarte).toBeNull();
    expect(maritalStatusLinkToDeclare(MRS)).toEqual({ lien: null, motif: "marie", enonce: statements[0] });
    const f = submissionPersonRecord({ acte: { detenteurs: [MRS, MR] } }, MRS, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: "Paul DURAND" },
      couple: { nomDeLAutre: "Paul DURAND", autre: MR },
      autresDetenteurs: [MR],
    });
    expect(f.fiche.situation_maritale).toBe("marie");
    expect(f.fiche.nom_conjoint).toBe("Paul DURAND");
    expect(f.reserves.filter((x) => x.sujet === "etat-civil" || x.sujet === "couple")).toEqual([]);
  });

  it("⚠⚠ A SINGLE COMPUTATION: the screen has spoken (links present), its path alone counts; without a screen, the GP1 and names paths chain", () => {
    const deed = {
      detenteurs: [
        { prenom: "Hao", nom: "CHEN", statutMatrimonial: "Marié" },
        { prenom: "Lan", nom: "XU", statutMatrimonial: "Mariée" },
      ],
    };
    const gp1 = {
      bailleurPrenom: "Lan",
      bailleurNom: "XU",
      situationFamiliale: "Mariée",
      nomConjoint: "CHEN HAO",
      coBailleurs: [{ prenom: "Hao", nom: "CHEN" }],
    };
    const d = submissionHolders(deed, gp1).detenteurs;
    // Without a screen: the GP1 path (the named spouse is the other principal).
    expect(submissionCouple({ acte: deed }, d, gp1, undefined).couple).toEqual({ premier: 1, second: 0, origine: "gp1" });
    // The screen has spoken and says « aucun couple »: nothing is DECLARED (couple
    // null), but the paths are replayed TO SAY (eleventh round): here they
    // would give a couple the screen did not carry, returned separately.
    const withoutCouple = submissionCouple({ acte: deed }, d, gp1, { couple: null });
    expect(withoutCouple.couple).toBeNull();
    expect(withoutCouple.ecarte).toBeNull();
    expect(withoutCouple.ecranSansPaire).toBeNull();
    expect(withoutCouple.nonTransporteParLEcran).toEqual({ premier: 1, second: 0, origine: "gp1" });
    // And when the paths DISCARD the pair (the mother « Veuve » in GP1, silent in
    // the deed, in indivision with her son), the screen carrying « aucun
    // couple » leaves the reason visible: `ecarte` is returned, never hidden.
    const motherDeed = {
      detenteurs: [
        { prenom: "Marie", nom: "DUPONT" },
        { prenom: "Paul", nom: "MARTIN" },
      ],
    };
    const gp1Widow = {
      bailleurPrenom: "Marie",
      bailleurNom: "MARTIN",
      situationFamiliale: "Veuve",
      nomConjoint: null,
      coBailleurs: [{ prenom: "Paul", nom: "MARTIN" }],
    };
    const motherHolders = submissionHolders(motherDeed, gp1Widow).detenteurs;
    const screenWithoutCouple = submissionCouple({ acte: motherDeed }, motherHolders, gp1Widow, { couple: null });
    expect(screenWithoutCouple.couple).toBeNull();
    expect(screenWithoutCouple.nonTransporteParLEcran).toBeNull();
    expect(screenWithoutCouple.ecarte).toMatchObject({
      premier: 0,
      second: 1,
      origine: "acte",
      nonMarieSelonGp1: { index: 0, enonce: "Veuve" },
    });
    // Two namesakes: the ambiguity is returned too.
    const namesakesDeed = {
      detenteurs: [
        { prenom: "Jean Pierre", nom: "MARTIN" },
        { prenom: "Pierre", nom: "MARTIN" },
        { prenom: "Anne", nom: "DURAND", statutMatrimonial: "Mariée" },
      ],
    };
    const gp1Anne = {
      bailleurPrenom: "Anne",
      bailleurNom: "DURAND",
      situationFamiliale: "Mariée",
      nomConjoint: "Pierre Jean Marc MARTIN",
      coBailleurs: [],
    };
    const ambiguous = submissionCouple({ acte: namesakesDeed }, submissionHolders(namesakesDeed, gp1Anne).detenteurs, gp1Anne, {
      couple: null,
    });
    expect(ambiguous.couple).toBeNull();
    expect(ambiguous.ambigu).toMatchObject({ origine: "gp1", nom: "Pierre Jean Marc MARTIN", candidats: [0, 1] });
    // The screen has spoken and given the pair: its path.
    expect(submissionCouple({ acte: deed }, d, gp1, { couple: { premier: "Lan XU", second: "Hao CHEN" } }).couple).toEqual({
      premier: 1,
      second: 0,
      origine: "ecran",
    });
    // The screen has spoken with names that designate nobody: said, nothing else.
    const unknowns = submissionCouple({ acte: deed }, d, gp1, { couple: { premier: "Jean DUPONT", second: "Marie DUPONT" } });
    expect(unknowns.couple).toBeNull();
    expect(unknowns.ecranSansPaire).toEqual({ premier: "Jean DUPONT", second: "Marie DUPONT" });
    // And the screen computes with the same function: both say the same thing.
    const likeScreen = submissionCouple({ acte: deed }, d, gp1, undefined).couple!;
    const carried = {
      premier: `${d[likeScreen.premier].prenom} ${d[likeScreen.premier].nom}`,
      second: `${d[likeScreen.second].prenom} ${d[likeScreen.second].nom}`,
    };
    expect(submissionCouple({ acte: deed }, d, gp1, { couple: carried }).couple).toMatchObject({ premier: 1, second: 0 });
  });
});

describe("⚠⚠ EIGHTH ROUND: namesake father and son, the shared pairing (word for word, else a single one, else ambiguous)", () => {
  const FATHER = { prenom: "Jean Pierre", nom: "MARTIN", statutMatrimonial: "Marié" };
  const SON = { prenom: "Pierre", nom: "MARTIN", statutMatrimonial: "Marié" };
  const WIFE = { prenom: "Marie", nom: "DUPONT", nomUsage: "MARTIN", statutMatrimonial: "Mariée" };

  it("the father's card (« JEAN, PIERRE MARTIN ») goes to the father, the son's (« PIERRE MARTIN ») to the son, and an ambiguous card to nobody", () => {
    const fatherIdCard = { nom: "MARTIN", prenoms: "Jean, Pierre", dateNaissance: "1950-01-01", lieuNaissance: "LYON" };
    const sonIdCard = { nom: "MARTIN", prenoms: "Pierre", dateNaissance: "1980-02-02", lieuNaissance: "PARIS" };
    const ext = { acte: { detenteurs: [FATHER, SON] }, cnis: [fatherIdCard, sonIdCard] };
    const son = submissionPersonRecord(ext, SON, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: null,
      etatCivilGp1: null,
      couple: null,
      autresDetenteurs: [FATHER],
    });
    expect(son.carte).toBe(sonIdCard);
    expect(son.fiche.informations_personnelles_ville_naissance).toBe("PARIS");
    const father = submissionPersonRecord(ext, FATHER, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: null,
      couple: null,
      autresDetenteurs: [SON],
    });
    expect(father.carte).toBe(fatherIdCard);
    // Without the other holders (the old call), the son received the father's card: never again when they are given.
    // A single card, « PIERRE MARTIN »: the son word for word; the father does not receive it.
    const aloneOne = { acte: { detenteurs: [FATHER, SON] }, cnis: [sonIdCard] };
    expect(
      submissionPersonRecord(aloneOne, FATHER, {
        nombreDeDetenteurs: 2,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: null,
        couple: null,
        autresDetenteurs: [SON],
      }).carte
    ).toBeNull();
    // A card « Pierre Jean Marc MARTIN » that both may bear: to nobody, and said.
    const ambiguousOne = { nom: "MARTIN", prenoms: "Pierre, Jean, Marc", dateNaissance: "1950-01-01" };
    const r = submissionPersonRecord({ acte: { detenteurs: [FATHER, SON] }, cnis: [ambiguousOne] }, SON, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: null,
      etatCivilGp1: null,
      couple: null,
      autresDetenteurs: [FATHER],
    });
    expect(r.carte).toBeNull();
    // The caveat NAMES the namesake (fifteenth round: « d'un autre mandant du même nom » was invented).
    expect(
      r.reserves.some(
        (x) => x.sujet === "piece" && /peu\(ven\)t être celle de Pierre MARTIN ou de Jean Pierre MARTIN/.test(x.texte)
      )
    ).toBe(true);
  });

  it("⚠⚠ FIFTEENTH ROUND (rule 31): a card whose printed name designates a principal WORD FOR WORD is ambiguous for nobody", () => {
    // The 6587 case plus a GP1 co-owner « Hugo Gilbert DUPONT » (Hugo's
    // two first names): the optical strip of the pre-2021 card only carries
    // two first names (« HUGO GILBERT BRUNET »), ambiguous writing between BRUNET
    // and DUPONT; the printed name (« HUGO, GILBERT, FERNAND BRUNET »), however,
    // designates Hugo. The card was filed « ambiguë » for Antoinette AND for
    // DUPONT: two false caveats, two actions, on the real server.
    // The strip of the kept reading (two first names), values invented.
    const hugoIdCard = {
      nom: "BRUNET",
      prenoms: "HUGO, GILBERT, FERNAND",
      dateNaissance: "1961-05-23",
      mrz: "IDFRABRUNET<<<<<<<<<<<<<<<<<<<099001\n1405990123453HUGO<<GILBERT<6105239M7",
    };
    const DUPONT = { prenom: "Hugo Gilbert", nom: "DUPONT", __deGp1: true };
    const idDocuments = submissionIdDocuments({ cnis: [hugoIdCard] });
    const hugo = holderIdDocumentsWithReason(idDocuments, HUGO, {
      nombreDeDetenteurs: 3,
      cniDuDossier: null,
      autresDetenteurs: [ANTOINETTE, DUPONT],
    });
    expect(hugo.cartes).toEqual([idDocuments[0]]);
    expect(hugo.ambigues).toEqual([]);
    for (const other of [ANTOINETTE, DUPONT]) {
      const r = holderIdDocumentsWithReason(idDocuments, other, {
        nombreDeDetenteurs: 3,
        cniDuDossier: null,
        autresDetenteurs: [HUGO, other === DUPONT ? ANTOINETTE : DUPONT],
      });
      expect(r.cartes).toEqual([]);
      expect(r.ambigues).toEqual([]);
      const record = submissionPersonRecord(
        { acte: { detenteurs: [HUGO, ANTOINETTE, DUPONT] }, cnis: [hugoIdCard] },
        other as SubmissionHolder,
        {
          nombreDeDetenteurs: 3,
          estLeTitulaireGp1: false,
          coordonnees: null,
          etatCivilGp1: null,
          couple: null,
          autresDetenteurs: [HUGO, other === DUPONT ? ANTOINETTE : DUPONT],
        }
      );
      expect(record.carte).toBeNull();
      expect(record.reserves.some((x) => x.sujet === "piece")).toBe(false);
      expect(record.reserves.some((x) => /peu\(ven\)t être celle de/.test(x.texte))).toBe(false);
    }
    // ⚠⚠ DECISION 16 f (16/09/2026): a card with the printed name « HUGO GILBERT
    // BRUNET » (two first names) no longer hesitates between Hugo and DUPONT: the family
    // NAME must match, BRUNET only matches Hugo. For DUPONT it
    // is neither his nor ambiguous; it resembles him by first names alone,
    // and that is said separately (`ressemblantes`), never attached.
    const shortIdCard = { nom: "BRUNET", prenoms: "HUGO, GILBERT" };
    const r = holderIdDocumentsWithReason(submissionIdDocuments({ cnis: [shortIdCard] }), DUPONT, {
      nombreDeDetenteurs: 3,
      cniDuDossier: null,
      autresDetenteurs: [HUGO, ANTOINETTE],
    });
    expect(r.cartes).toEqual([]);
    expect(r.ambigues).toEqual([]);
    expect(r.homonymes).toEqual([]);
    expect(r.ressemblantes).toEqual([]);
    // And for Hugo, it is his.
    const forHugo = holderIdDocumentsWithReason(submissionIdDocuments({ cnis: [shortIdCard] }), HUGO, {
      nombreDeDetenteurs: 3,
      cniDuDossier: null,
      autresDetenteurs: [ANTOINETTE, DUPONT],
    });
    expect(forHugo.cartes).toHaveLength(1);
    expect(forHugo.ambigues).toEqual([]);
  });
});

describe("⚠⚠ SIXTEENTH ROUND: the card attached OFF BY ONE LETTER (the agency's rule of 05/09, 6455), a single reader for the screen and the submission", () => {
  // The kept reading of 6455, names, dates and places invented (card of Mr NOVAK
  // Erik, manager of KAN IMMOBILIER): on 05/09/2026 the engine had returned
  // « NOVAR » for NOVAK (a K read as an R). The screen attached it within one letter and said so;
  // the submission did not attach it and said NOTHING: the record went out without birth date
  // or place, without nationality or sex (review 16).
  const ID_CARD_NOVAR = {
    typeDocument: "cni",
    nom: "NOVAR",
    nomNaissance: null,
    nomUsage: null,
    prenoms: "ERIK",
    sexe: "M",
    dateNaissance: "1977-06-15",
    lieuNaissance: "PARIS",
    nationalite: "FRA",
    dateExpiration: "2024-09-18",
    resume: "CNI NOVAK Erik, née 1977, française, valide 2024-09-18",
  };
  const NOVAK = { type: "physique", prenom: "Erik", nom: "NOVAK" };
  const PAUL = { type: "physique", prenom: "Paul", nom: "MARTIN" };
  const DISCREPANCY =
    "La pièce d'identité a été rattachée À UNE LETTRE PRÈS : elle a été lue « ERIK NOVAR » là où le dossier attend « Erik NOVAK ». " +
    "C'est presque toujours la lecture qui a glissé, pas la personne qui change : ouvrez la pièce, puis corrigez la lecture ou validez-la telle quelle.";

  it("the submission attaches the card read « NOVAR ERIK » to Erik NOVAK, within one letter, says so (one action) and sends the deed's name", () => {
    expect(idCardMatchedWithinOneLetter("Erik NOVAK", ID_CARD_NOVAR)).toBe(true);
    expect(idCardMatchedWithinOneLetter("Paul MARTIN", ID_CARD_NOVAR)).toBe(false);
    // The strict match goes first: a card with the exact name is not « à une lettre près ».
    expect(idCardMatchedWithinOneLetter("Erik NOVAK", { ...ID_CARD_NOVAR, nom: "NOVAK" })).toBe(false);
    const idDocuments = submissionIdDocuments({ cnis: [ID_CARD_NOVAR] });
    const r = holderIdDocumentsWithReason(idDocuments, NOVAK, {
      nombreDeDetenteurs: 2,
      cniDuDossier: null,
      autresDetenteurs: [PAUL],
    });
    expect(r.cartes).toEqual([idDocuments[0]]);
    expect(r.aUneLettrePres).toEqual([idDocuments[0]]);
    expect(r.ambigues).toEqual([]);
    // Never to Paul MARTIN.
    expect(
      holderIdDocumentsWithReason(idDocuments, PAUL, { nombreDeDetenteurs: 2, cniDuDossier: null, autresDetenteurs: [NOVAK] })
        .cartes
    ).toEqual([]);
    const reliable = principalReliableIdentity(idDocuments, NOVAK, {
      nombreDeDetenteurs: 2,
      cniDuDossier: null,
      nomFaitFoi: true,
      autresDetenteurs: [PAUL],
    });
    expect(reliable.carte).toBe(idDocuments[0]);
    expect(reliable.pourLaFiche).toMatchObject({
      nom: "NOVAK",
      prenoms: "Erik",
      dateNaissance: "1977-06-15",
      lieuNaissance: "PARIS",
    });
    expect(reliable.reserves.map((x) => x.texte)).toContain(
      `⚠ ${DISCREPANCY} Le nom et les prénoms de l'acte sont partis sur la fiche ; le reste de la carte (naissance, nationalité, sexe) aussi.`
    );
    // Neither « le nom de l'acte est parti, la carte est à ouvrir » (the name already
    // decided), nor what the portfolio repeats about the name.
    expect(reliable.reserves.some((x) => x.sujet === "nom")).toBe(false);
    expect(reliable.reserves.some((x) => /ne correspond à aucun nom attendu/.test(x.texte))).toBe(false);
    expect(identityNeedsAction(reliable.reserves)).toBe(true);
    // Down to the record as it goes out: the card's birth details are there.
    const record = submissionPersonRecord({ cnis: [ID_CARD_NOVAR], acte: { detenteurs: [NOVAK, PAUL] } }, NOVAK, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: null,
      couple: null,
      autresDetenteurs: [PAUL],
    });
    expect(record.fiche.nom).toBe("NOVAK");
    expect(record.fiche.prenoms).toBe("Erik");
    expect(record.fiche.informations_personnelles_date_naissance).toBe("1977-06-15");
    expect(record.fiche.informations_personnelles_ville_naissance).toBe("PARIS");
    expect(recordNeedsAction(record.reserves)).toBe(true);
    // The control: the card read « NOVAK » attaches strictly, with no reading gap.
    const exact = principalReliableIdentity(submissionIdDocuments({ cnis: [{ ...ID_CARD_NOVAR, nom: "NOVAK" }] }), NOVAK, {
      nombreDeDetenteurs: 2,
      cniDuDossier: null,
      nomFaitFoi: true,
      autresDetenteurs: [PAUL],
    });
    expect(exact.carte).not.toBeNull();
    expect(exact.reserves.some((x) => /UNE LETTRE PRÈS/.test(x.texte))).toBe(false);
  });

  it("the screen (principalsOfFile) attaches the same card, with the same gap, word for word", () => {
    const registry: Parameters<typeof principalsOfFile>[0] = {
      "acte-1": {
        documentId: "acte-1",
        libelleGed: "Titre de propriete",
        nomFichier: "titre-de-propriete.pdf",
        nature: "acte",
        champs: { acte: { detenteurs: [NOVAK, PAUL] } },
        luLe: "2026-09-16T10:00:00.000Z",
      },
      "cni-1": {
        documentId: "cni-1",
        libelleGed: "Piece identite",
        nomFichier: "piece-identite.pdf",
        nature: "cni",
        champs: { cni: ID_CARD_NOVAR },
        luLe: "2026-09-16T10:00:00.000Z",
      },
    };
    const screen = principalsOfFile(registry, [], null, {}, {});
    expect(screen[0]?.civilite).toBe("Monsieur");
    expect(screen[0]?.civiliteOrigine).toBe("pièce d'identité");
    expect(screen[0]?.ecart).toBe(DISCREPANCY);
    // The name that slipped (« NOVAR ») is neither the displayed usage name nor birth
    // name: the deed's name serves as fallback.
    expect(screen[0]?.nomUsage).toBe("NOVAK");
    expect(screen[0]?.nomNaissance).toBe("NOVAK");
    expect(screen[0]?.prenom).toBe("ERIK");
    expect(idCardReadingDiscrepancy("Erik NOVAK", ID_CARD_NOVAR)).toBe(DISCREPANCY);
    const submission = principalReliableIdentity(submissionIdDocuments({ cnis: [ID_CARD_NOVAR] }), NOVAK, {
      nombreDeDetenteurs: 2,
      cniDuDossier: null,
      nomFaitFoi: true,
      autresDetenteurs: [PAUL],
    });
    expect(submission.reserves.some((x) => x.texte.includes(DISCREPANCY))).toBe(true);
    // Two letters: neither the screen nor the submission attaches.
    const twoLetters = { ...ID_CARD_NOVAR, nom: "NOVAP", prenoms: "ERIP" };
    expect(idCardMatchedWithinOneLetter("Erik NOVAK", twoLetters)).toBe(false);
    expect(
      principalsOfFile(
        {
          ...registry,
          "cni-1": {
            documentId: "cni-1",
            libelleGed: "Piece identite",
            nomFichier: "piece-identite.pdf",
            nature: "cni",
            champs: { cni: twoLetters },
            luLe: "2026-09-16T10:00:00.000Z",
          },
        },
        [],
        null,
        {},
        {}
      )[0]?.civilite
    ).toBeNull();
    expect(
      principalReliableIdentity(submissionIdDocuments({ cnis: [twoLetters] }), NOVAK, {
        nombreDeDetenteurs: 2,
        cniDuDossier: null,
        nomFaitFoi: true,
        autresDetenteurs: [PAUL],
      }).carte
    ).toBeNull();
  });
});

describe("⚠⚠ DECISION 16 f (16/09/2026): a card is only attached to a principal if the NAME matches, word for word or off by one letter", () => {
  // Mr ROZE's card (6520), values invented, the name altered for the review 17
  // probe: « DUPONT » (an entirely different name), then « ROZF » (one letter).
  // Three first names shared with the deed.
  const ID_CARD_ROZE = {
    typeDocument: "cni",
    nom: "ROZE",
    nomNaissance: null,
    nomUsage: null,
    prenoms: "Fabrice, Marc, Gérard",
    sexe: "M",
    dateNaissance: "1993-11-24",
    lieuNaissance: "AMIENS",
    nationalite: "FRA",
    dateExpiration: "2032-10-19",
  };
  const ID_CARD_DUPONT = { ...ID_CARD_ROZE, nom: "DUPONT", dateNaissance: "1970-01-01" };
  /** The same, with its optical strip copied in the card's name (line 3 of a 2021+ ID card: the name, then the first names). */
  const ID_CARD_DUPONT_WITH_MRZ = {
    ...ID_CARD_DUPONT,
    mrz: "IDFRAXN4RKW7P21<<<<<<<<<<<<<<<\n7001011M3210190FRA<<<<<<<<<<<6\nDUPONT<<FABRICE<MARC<GERARD<<<",
  };
  const ID_CARD_ROZF = { ...ID_CARD_ROZE, nom: "ROZF" };
  const FABRICE = { type: "physique", prenom: "Fabrice Marc Gérard", nom: "ROZE", statutMatrimonial: "Célibataire" };
  const ODILE = { type: "physique", prenom: "Odile Danielle Simone", nom: "GOURDON", statutMatrimonial: "Célibataire" };
  const context = { nombreDeDetenteurs: 2, cniDuDossier: null, autresDetenteurs: [ODILE] };
  const fabriceRecord = (cnis: Array<Record<string, unknown>>) =>
    submissionPersonRecord({ cnis, acte: { detenteurs: [FABRICE, ODILE] } }, FABRICE, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: null,
      etatCivilGp1: null,
      couple: null,
      autresDetenteurs: [ODILE],
    });

  it("the card « Fabrice, Marc, Gérard DUPONT » WITHOUT a strip is not attached to ROZE: record in the deed's name, without the card's birth date, caveat « aucune pièce ne nomme »", () => {
    // Until the seventeenth round: attached STRICTLY by `isSamePerson`
    // (two shared first names were enough), another
    // person's birth date (1970-01-01) went onto ROZE's record (review 17 probe
    // on the dist).
    const idDocuments = submissionIdDocuments({ cnis: [ID_CARD_DUPONT] });
    const r = holderIdDocumentsWithReason(idDocuments, FABRICE, context);
    expect(r.cartes).toEqual([]);
    expect(r.ambigues).toEqual([]);
    expect(r.aUneLettrePres).toEqual([]);
    expect(r.ressemblantes).toEqual([idDocuments[0]]);
    // Not within one letter either (DUPONT is not ROZE within one letter), nor to Odile.
    expect(idCardMatchedWithinOneLetter("Fabrice Marc Gérard ROZE", ID_CARD_DUPONT)).toBe(false);
    expect(holderIdDocumentsWithReason(idDocuments, ODILE, { ...context, autresDetenteurs: [FABRICE] }).cartes).toEqual([]);
    const record = fabriceRecord([ID_CARD_DUPONT]);
    expect(record.carte).toBeNull();
    expect(record.fiche.nom).toBe("ROZE");
    expect(record.fiche.prenoms).toBe("Fabrice Marc Gérard");
    expect(record.fiche.informations_personnelles_date_naissance).toBeUndefined();
    expect(record.fiche.informations_personnelles_ville_naissance).toBeUndefined();
    const caveat = record.reserves.find((x) => x.sujet === "piece");
    expect(caveat?.texte).toBe(
      "⚠ Aucune pièce d'identité ne nomme Fabrice Marc Gérard ROZE : 1 pièce(s) lue(s) (« Fabrice, Marc, Gérard DUPONT ») " +
        "partage(nt) ses prénoms mais pas son nom de famille (ROZE) : elle(s) n'est (ne sont) pas rattachée(s), " +
        "sa fiche part sans pièce (une lecture du nom à vérifier, ou la pièce d'une autre personne). À rattacher à la main pièce ouverte avant signature."
    );
    expect(recordNeedsAction(record.reserves)).toBe(true);
    // The screen (the same `idDocumentNameMatches` reader) does not attach it either.
    const registry: Parameters<typeof principalsOfFile>[0] = {
      "acte-1": {
        documentId: "acte-1",
        libelleGed: "Titre de propriete",
        nomFichier: "titre-de-propriete.pdf",
        nature: "acte",
        champs: { acte: { detenteurs: [FABRICE, ODILE] } },
        luLe: "2026-09-16T10:00:00.000Z",
      },
      "cni-1": {
        documentId: "cni-1",
        libelleGed: "Piece identite",
        nomFichier: "piece-identite.pdf",
        nature: "cni",
        champs: { cni: ID_CARD_DUPONT },
        luLe: "2026-09-16T10:00:00.000Z",
      },
    };
    const screen = principalsOfFile(registry, [], null, {}, {});
    expect(screen[0]?.nomNaissance).toBe("ROZE");
    expect(screen[0]?.documentIdentite ?? null).toBeNull();
  });

  it("the card « Fabrice, Marc, Gérard ROZF » (one letter) goes through the SECOND FALLBACK: attached within one letter, the gap said, the deed's name goes out, the card's birth details too", () => {
    // Measured on the real server by review 17 (angle A3): « la carte ROZF
    // sans bande est rattachée STRICTEMENT par memePersonne, le second recours
    // ne joue pas »; then, with the name match required (16 f) and a second
    // fallback that automatically refused any card `isSamePerson` recognizes,
    // it was no longer attached by anyone.
    expect(idCardMatchedWithinOneLetter("Fabrice Marc Gérard ROZE", ID_CARD_ROZF)).toBe(true);
    expect(idCardMatchedWithinOneLetter("Odile Danielle Simone GOURDON", ID_CARD_ROZF)).toBe(false);
    // An exact-name card is not « à une lettre près »: it is its own.
    expect(idCardMatchedWithinOneLetter("Fabrice Marc Gérard ROZE", ID_CARD_ROZE)).toBe(false);
    const idDocuments = submissionIdDocuments({ cnis: [ID_CARD_ROZF] });
    const r = holderIdDocumentsWithReason(idDocuments, FABRICE, context);
    expect(r.cartes).toEqual([idDocuments[0]]);
    expect(r.aUneLettrePres).toEqual([idDocuments[0]]);
    expect(r.ressemblantes).toEqual([]);
    const DISCREPANCY =
      "La pièce d'identité a été rattachée À UNE LETTRE PRÈS : elle a été lue « Fabrice, Marc, Gérard ROZF » là où le dossier attend « Fabrice Marc Gérard ROZE ». " +
      "C'est presque toujours la lecture qui a glissé, pas la personne qui change : ouvrez la pièce, puis corrigez la lecture ou validez-la telle quelle.";
    expect(idCardReadingDiscrepancy("Fabrice Marc Gérard ROZE", ID_CARD_ROZF)).toBe(DISCREPANCY);
    expect(idCardReadingDiscrepancy("Fabrice Marc Gérard ROZE", ID_CARD_ROZE)).toBeNull();
    const record = fabriceRecord([ID_CARD_ROZF]);
    expect(record.carte).toBe(idDocuments[0]);
    expect(record.fiche.nom).toBe("ROZE");
    expect(record.fiche.prenoms).toBe("Fabrice Marc Gérard");
    expect(record.fiche.informations_personnelles_date_naissance).toBe("1993-11-24");
    expect(record.fiche.informations_personnelles_ville_naissance).toBe("AMIENS");
    expect(record.reserves.map((x) => x.texte)).toContain(
      `⚠ ${DISCREPANCY} Le nom et les prénoms de l'acte sont partis sur la fiche ; le reste de la carte (naissance, nationalité, sexe) aussi.`
    );
    expect(recordNeedsAction(record.reserves)).toBe(true);
    // The screen attaches it likewise, with the same gap.
    const registry: Parameters<typeof principalsOfFile>[0] = {
      "acte-1": {
        documentId: "acte-1",
        libelleGed: "Titre de propriete",
        nomFichier: "titre-de-propriete.pdf",
        nature: "acte",
        champs: { acte: { detenteurs: [FABRICE, ODILE] } },
        luLe: "2026-09-16T10:00:00.000Z",
      },
      "cni-1": {
        documentId: "cni-1",
        libelleGed: "Piece identite",
        nomFichier: "piece-identite.pdf",
        nature: "cni",
        champs: { cni: ID_CARD_ROZF },
        luLe: "2026-09-16T10:00:00.000Z",
      },
    };
    const screen = principalsOfFile(registry, [], null, {}, {});
    expect(screen[0]?.ecart).toBe(DISCREPANCY);
    expect(screen[0]?.nomNaissance).toBe("ROZE");
    // The control: the exact card, strictly attached, with no discrepancy.
    const exactOne = fabriceRecord([ID_CARD_ROZE]);
    expect(exactOne.carte).not.toBeNull();
    expect(exactOne.reserves.some((x) => /UNE LETTRE PRÈS/.test(x.texte))).toBe(false);
  });
});

describe("gp1OwnerHolderIndex and gp1NonPrincipalSpouse: a single reader for the submission and the check", () => {
  it("⚠⚠ FIFTEENTH ROUND (decision 15, rule 13 bis): first names alone under another surname do not make a sure holder, by matching ALONE", () => {
    // The probe of review 15: GP1 « Jean Pierre DURAND » for a deed
    // « Jean Pierre MARTIN » silent on his status. `memePersonne` takes them as
    // the same person (the two halves of the compound first name); the screen, through
    // `apparierCoproprietaireGp1`, calls it « prénoms seuls sous un autre nom » and
    // shows it apart. The holder followed `memePersonne`: the GP1 civil status
    // (« Marié(e) » to « Marie DUPONT ») went onto MARTIN's record, a
    // « Marie DUPONT » record was created and a MARRIAGE declared from MARTIN.
    const JP_MARTIN = { prenom: "Jean Pierre", nom: "MARTIN" };
    const ANNE = { prenom: "Anne", nom: "MARTIN", statutMatrimonial: "Célibataire" };
    const durand = { bailleurPrenom: "Jean Pierre", bailleurNom: "DURAND" };
    expect(matchGp1CoOwner(JP_MARTIN, [JP_MARTIN, ANNE], "Jean Pierre DURAND")).toMatchObject({
      apparie: false,
      prenomsSeulsSousUnAutreNom: true,
    });
    expect(gp1OwnerHolderIndex([JP_MARTIN, ANNE], durand)).toEqual({
      index: 0,
      nomGp1: "Jean Pierre DURAND",
      trouve: false,
      indexSur: -1,
      ambigus: [],
      prenomsSeulsSousUnAutreNom: [0],
      // Decision 15 (sixteenth round): their contact details go onto no other record.
      coordonneesSur: -1,
    });
    // Even with a single holder: GP1 writes ANOTHER name, the discrepancy is said, nothing leaves from it.
    expect(gp1OwnerHolderIndex([JP_MARTIN], durand)).toMatchObject({
      trouve: false,
      indexSur: -1,
      prenomsSeulsSousUnAutreNom: [0],
      coordonneesSur: -1,
    });
    // The same computation as the screen, down to the couple and the spouse: nothing.
    const r = submissionCouple(
      { acte: { detenteurs: [JP_MARTIN, ANNE] } },
      [JP_MARTIN, ANNE],
      { ...durand, situationFamiliale: "Marié(e)", nomConjoint: "Marie DUPONT" },
      undefined
    );
    expect(r.couple).toBeNull();
    expect(
      nonPrincipalSpouseToDeclare(r, { situationFamiliale: "Marié(e)", nomConjoint: "Marie DUPONT" }, [JP_MARTIN, ANNE], {
        titulaire: null,
        titulaireSur: false,
      }).declare
    ).toBe(false);
    // The four bridges of the shared reader remain: under the deed's name, the
    // written usage name, the deduced usage name (rule 32), the card.
    expect(gp1OwnerHolderIndex([JP_MARTIN, ANNE], { bailleurPrenom: "Jean Pierre", bailleurNom: "MARTIN" })).toMatchObject({
      indexSur: 0,
      trouve: true,
    });
    expect(gp1OwnerHolderIndex([{ ...JP_MARTIN, nomUsage: "DURAND" }, ANNE], durand)).toMatchObject({
      indexSur: 0,
      trouve: true,
    });
    const idCard = { nom: "KEO", nomUsage: "FAURE", prenoms: "SOPHEA" };
    expect(
      gp1OwnerHolderIndex([{ prenom: "Sophea", nom: "KEO" }, ANNE], { bailleurPrenom: "Sophea", bailleurNom: "FAURE" }, [idCard])
    ).toMatchObject({
      indexSur: 0,
      trouve: true,
    });
    expect(
      gp1OwnerHolderIndex([{ prenom: "Sophea", nom: "KEO" }, ANNE], { bailleurPrenom: "Sophea", bailleurNom: "FAURE" })
    ).toMatchObject({
      indexSur: -1,
      trouve: false,
      prenomsSeulsSousUnAutreNom: [],
    });
    // Father and son: word for word first, otherwise ambiguous (eighth round, unchanged).
    const FATHER = { prenom: "Jean Pierre", nom: "MARTIN" };
    const SON = { prenom: "Pierre", nom: "MARTIN" };
    expect(gp1OwnerHolderIndex([FATHER, SON], { bailleurPrenom: "Pierre", bailleurNom: "MARTIN" })).toMatchObject({
      indexSur: 1,
      trouve: true,
    });
    expect(gp1OwnerHolderIndex([FATHER, SON], { bailleurPrenom: "Jean Pierre", bailleurNom: "MARTIN" })).toMatchObject({
      indexSur: 0,
      trouve: true,
    });
    expect(gp1OwnerHolderIndex([FATHER, SON], { bailleurPrenom: "Pierre Jean Marc", bailleurNom: "MARTIN" })).toMatchObject({
      indexSur: -1,
      trouve: false,
      ambigus: [0, 1],
    });
  });

  it("⚠⚠ FIFTEENTH ROUND (rule 0 ter): the spouse the deed names in the status goes onto the record (nom_conjoint), said; GP1 naming another spouse: nothing, an action", () => {
    const MARIE = { prenom: "Marie", nom: "DUPONT", statutMatrimonial: "Mariée à Monsieur Jean MARTIN, en secondes noces" };
    const base = { nombreDeDetenteurs: 1, coordonnees: null, couple: null } as const;
    // Outside a GP1 holder (no GP1 civil status): the deed alone.
    const aloneOne = submissionPersonRecord({}, MARIE, { ...base, estLeTitulaireGp1: false, etatCivilGp1: null });
    expect(aloneOne.fiche.situation_maritale).toBe("marie");
    expect(aloneOne.fiche.nom_conjoint).toBe("Monsieur Jean MARTIN");
    expect(aloneOne.reserves.find((r) => r.sujet === "conjoint-acte")?.texte).toBe(
      "Conjoint de Marie DUPONT d'après l'acte : « Monsieur Jean MARTIN »."
    );
    expect(recordNeedsAction(aloneOne.reserves)).toBe(false);
    // GP1 holder with no named spouse: the deed completes it.
    const gp1WithoutSpouse = submissionPersonRecord({}, MARIE, {
      ...base,
      estLeTitulaireGp1: true,
      etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: null },
    });
    expect(gp1WithoutSpouse.fiche.nom_conjoint).toBe("Monsieur Jean MARTIN");
    // GP1 names the same one: its spelling stays, and it is said.
    const sameSpouse = submissionPersonRecord({}, MARIE, {
      ...base,
      estLeTitulaireGp1: true,
      etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: "Jean MARTIN" },
    });
    expect(sameSpouse.fiche.nom_conjoint).toBe("Jean MARTIN");
    expect(sameSpouse.reserves.find((r) => r.sujet === "conjoint-acte")?.texte).toContain(
      "(GP1 le nomme aussi : « Jean MARTIN »)"
    );
    // GP1 names ANOTHER spouse: nothing is set, said, an action (rule 22).
    const otherSpouse = submissionPersonRecord({}, MARIE, {
      ...base,
      estLeTitulaireGp1: true,
      etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: "Paul DURAND" },
    });
    expect(otherSpouse.fiche.nom_conjoint).toBeUndefined();
    expect(otherSpouse.reserves.find((r) => r.sujet === "conjoint-contradiction")?.texte).toContain(
      "⚠ L'acte nomme « Monsieur Jean MARTIN » comme époux de Marie DUPONT et GP1 nomme « Paul DURAND » : les deux sources se contredisent, aucun nom de conjoint n'est posé sur sa fiche"
    );
    expect(recordNeedsAction(otherSpouse.reserves)).toBe(true);
    // A widow who names her late husband: the deed does not say she is married, nothing.
    const widow = submissionPersonRecord(
      {},
      { ...MARIE, statutMatrimonial: "Veuve de Monsieur Jean MARTIN, non remariée" },
      { ...base, estLeTitulaireGp1: false, etatCivilGp1: null }
    );
    expect(widow.fiche.situation_maritale).toBe("veuf");
    expect(widow.fiche.nom_conjoint).toBeUndefined();
    // In a couple, it is the other member of the couple, never the statement.
    const asCouple = submissionPersonRecord({}, MARIE, {
      ...base,
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      etatCivilGp1: null,
      couple: { nomDeLAutre: "Jean MARTIN" },
    });
    expect(asCouple.fiche.nom_conjoint).toBe("Jean MARTIN");
    expect(asCouple.reserves.some((r) => r.sujet === "conjoint-acte")).toBe(false);
  });
});

describe("submissionIdDocuments and holderIdDocument: each principal has their own", () => {
  it("a principal's document is the one that NAMES them, word order not counting", () => {
    const idDocuments = submissionIdDocuments({
      cnis: [
        { nom: "CHEN", prenoms: "HAO" },
        { nom: "XU", prenoms: "LAN" },
      ],
    });
    const context = { nombreDeDetenteurs: 2, cniDuDossier: idDocuments[0] };
    expect(holderIdDocument(idDocuments, { prenom: "Lan", nom: "XU" }, context)).toBe(idDocuments[1]);
    expect(holderIdDocument(idDocuments, { prenom: "Hao", nom: "CHEN" }, context)).toBe(idDocuments[0]);
    // A principal named by nothing, with two holders: no document (never someone else's).
    expect(holderIdDocument(idDocuments, { prenom: "Paul", nom: "MARTIN" }, context)).toBeNull();
  });
});

/**
 * ⚠⚠ THE SURE IDENTITY, on stored readings (measured on 15/09/2026 by re-reading
 * the records sent to MyNotary). Names, dates, places and numbers are invented.
 */
describe("principalReliableIdentity: the deed's name, the date the MRZ validates, the document to open", () => {
  /** A stored reading of 6141: the name read is « YING XI », her first names. */
  const ID_CARD_HU_6141 = {
    nom: "YING XI",
    prenoms: "Elise",
    sexe: "F",
    nationalite: "FRA",
    dateNaissance: "1984-03-09",
    lieuNaissance: "PORT-ESSAI PROVINCE D'EXEMPLE",
    nomUsage: null,
    numeroDocument: "MK7RW2HD4",
    dateDelivrance: "2014-04-15",
    dateExpiration: "2024-04-16",
    paysEmetteur: "FRA",
    mrz: "IDFRMK7RW2HD4<<<<<<<<<<<<<<<<<\n8403098F3404159FRA<<<<<<<<<<<<<8\nHU<YING<XI<ELISE<<<<<<<<<<<<<<<<",
    resume: "CNI YING XI Elise, née 1984, française, valide 16 avril 2024",
  };
  /** The 6141 deed, as read: Madame HU, usage name GAO. */
  const MRS_HU = {
    prenom: "Ying Xi Elise",
    nom: "HU",
    nomUsage: "GAO",
    statutMatrimonial: "communauté de biens réduite aux acquêts",
    dateNaissance: "1984-03-09",
  };

  /** A stored reading of 6094: Mr FERRAGUT CARBONELL's Mexican passport, values invented. */
  const PASSPORT_6094 = {
    typeDocument: "passeport",
    nom: "FERRAGUT",
    nomNaissance: null,
    nomUsage: null,
    prenoms: "JAVIER PERE",
    sexe: "M",
    dateNaissance: "1941-05-20",
    lieuNaissance: "PUEBLO ENSAYO",
    nationalite: "MEX",
    numeroDocument: "BKTW503812",
    dateExpiration: "1998-07-14",
    paysEmetteur: "MEX",
    mrz: "IDMEXBKTW50381252708461<<<<<<<<410522<M9807143EX<<<<<<<<<<7FERRAGUT<CARBONELL<<JABIER<PER",
    resume: "Passeport mexicain FERRAGUT JAVIER PERE, né 1941, valide jusqu'à 1998",
  };
  /** The 6094 deed, as read: Monsieur Xavier FERRAGUT-CARBONELL. */
  const MR_FERRAGUT = { prenom: "Xavier", nom: "FERRAGUT-CARBONELL", dateNaissance: "1941-05-22" };

  /** A stored reading of 6587: Hugo BRUNET's card, from before 2021, without anomaly. */
  const ID_CARD_BRUNET_6587 = {
    typeDocument: "cni",
    nom: "BRUNET",
    nomNaissance: null,
    nomUsage: null,
    prenoms: "HUGO, GILBERT, FERNAND",
    sexe: "M",
    dateNaissance: "1961-05-23",
    lieuNaissance: "BOURGVILLE",
    nationalite: "Française",
    numeroDocument: "140599012345",
    paysEmetteur: "FRA",
    mrz: "IDFRABRUNET<<<<<<<<<<<<<<<<<<<099001\n1405990123453HUGO<<GILBERT<6105239M7",
    resume: "CNI BRUNET Hugo Gilbert Fernand, né 1961 à Bourgville, française, n° 140599012345",
  };

  it("⚠⚠ TENTH ROUND, rule zero: the card AND its verified strip (BRUNET) do not lose against the deed reading alone (BRUNEM, NULLEPART)", () => {
    // Replayed on 16/09/2026 on Mr BRUNET's card: a deed read
    // « BRUNEM » (one letter) sent the record under the name BRUNEM with
    // a caveat blaming the CARD (« la carte est à ouvrir »). Two
    // independent and concurring angles (the printed box, the computed strip)
    // keep the upper hand; it is the deed reading that is said to need checking.
    for (const deedName of ["BRUNEM", "NULLEPART"]) {
      const r = principalReliableIdentity(
        [ID_CARD_BRUNET_6587],
        { prenom: "Hugo Gilbert Fernand", nom: deedName },
        {
          nombreDeDetenteurs: 1,
          cniDuDossier: ID_CARD_BRUNET_6587,
          nomFaitFoi: true,
          autresDetenteurs: [],
        }
      );
      expect(r.pourLaFiche?.nom).toBe("BRUNET");
      expect(r.pourLaFiche?.prenoms).toBe("HUGO, GILBERT, FERNAND");
      const name = r.reserves.filter((x) => x.sujet === "nom");
      expect(name).toHaveLength(1);
      expect(name[0].texte).toContain(`disent « BRUNET », la lecture de l'acte écrit « ${deedName} »`);
      expect(name[0].texte).toContain("c'est la lecture de l'acte qui est à vérifier");
      expect(name[0].texte).not.toContain("la carte est à ouvrir");
      // One action remains: the deed reading must be checked before signing.
      expect(identityNeedsAction(r.reserves)).toBe(true);
    }
    // The case that founded the rule stays as is: the « YING XI » card (6141)
    // whose strip says HU, like the deed: the deed keeps the upper hand.
    const huIdCard = {
      nom: "YING XI",
      prenoms: "Elise",
      dateNaissance: "1982-04-09",
      lieuNaissance: "MONT-ESSAI",
      mrz: "IDFRAHU<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n1234567890123YING<XI<ELISE<8204090F1",
    };
    const l = principalReliableIdentity(
      [huIdCard],
      { prenom: "Ying Xi Elise", nom: "HU" },
      { nombreDeDetenteurs: 1, cniDuDossier: huIdCard, nomFaitFoi: true }
    );
    expect(l.pourLaFiche?.nom).toBe("HU");
    // And an UNverified strip (unformatted copy) does not make the card win against the deed.
    const idCardWithoutMrz = { ...ID_CARD_BRUNET_6587, mrz: "BRUNET<<HUGO" };
    const s = principalReliableIdentity(
      [idCardWithoutMrz],
      { prenom: "Hugo", nom: "BRUNEM" },
      { nombreDeDetenteurs: 1, cniDuDossier: idCardWithoutMrz, nomFaitFoi: true }
    );
    expect(s.pourLaFiche?.nom).toBe("BRUNEM");
    expect(s.reserves.find((x) => x.sujet === "nom")?.texte).toContain("la carte est à ouvrir avant signature");
  });
});

describe("⚠⚠ THE STABLE KEY OF A PRINCIPAL'S RECORD: principalRecordKey and samePrincipalRecordKey", () => {
  it("⚠⚠ the key is read on the record as sent (surname, first names, birth under ITS MyNotary identifier), without accents or capitals", () => {
    // Fifth round, 15/09/2026: the key read `date_naissance`, a key
    // that `construireFichePersonne` NEVER sets (the personne.json schema only
    // knows `informations_personnelles_date_naissance`): the date never
    // decided, and two namesakes had the same key. The key is
    // built here from the REAL RESULT of `construireFichePersonne`.
    const record = buildNaturalPersonRecord(
      { type: "physique", prenom: "Antoinette Louise", nom: "Lambert", dateNaissance: "1951-08-27" } as TitleHolder,
      null,
      null,
      null
    );
    expect(record.date_naissance).toBeUndefined();
    expect(record.informations_personnelles_date_naissance).toBe("1951-08-27");
    expect(principalRecordKey(record)).toBe("LAMBERT|ANTOINETTE LOUISE|1951-08-27");
    // Two namesakes (father and son): the date decides, the keys differ.
    const father = buildNaturalPersonRecord(
      { type: "physique", prenom: "Jean", nom: "MARTIN", dateNaissance: "1950-01-01" } as TitleHolder,
      null,
      null,
      null
    );
    const son = buildNaturalPersonRecord(
      { type: "physique", prenom: "Jean", nom: "MARTIN", dateNaissance: "1982-11-30" } as TitleHolder,
      null,
      null,
      null
    );
    expect(principalRecordKey(father)).toBe("MARTIN|JEAN|1950-01-01");
    expect(principalRecordKey(son)).toBe("MARTIN|JEAN|1982-11-30");
    expect(samePrincipalRecordKey(principalRecordKey(father), principalRecordKey(son))).toBe(false);
    // A hand-made key keeps the old field name.
    expect(principalRecordKey({ nom: "LE GUÉNNEC", prenoms: "Sébastien" })).toBe("LE GUENNEC|SEBASTIEN|");
    expect(principalRecordKey({ nom: "Lambert", prenoms: "Antoinette Louise", date_naissance: "1951-08-27" })).toBe(
      "LAMBERT|ANTOINETTE LOUISE|1951-08-27"
    );
    expect(principalRecordKey({})).toBe("||");
  });
});

describe("⚠⚠ THE CIVIL-STATUS QUESTIONS THAT CAN GO STALE and the link labels: pinned on the schemas", () => {
  it("every expirable question exists in personne.json, and construireFichePersonne does set them (spouse name, regime, usage name)", () => {
    const ids = new Set((naturalPersonJson as { questions: Array<{ id: string }> }).questions.map((q) => q.id));
    for (const q of PERISHABLE_CIVIL_STATUS_QUESTIONS) expect(ids.has(q.id), q.id).toBe(true);
    const record = buildNaturalPersonRecord(
      {
        type: "physique",
        prenom: "Antoinette Louise",
        nom: "LAMBERT",
        nomUsage: "BRUNET",
        statutMatrimonial: "Mariée sous le régime de la communauté légale",
        mariageDate: "17 juin 1978",
      } as TitleHolder,
      null,
      null,
      null,
      { situationFamiliale: "Marié(e)", nomConjoint: "Hugo BRUNET" },
      { sousProtection: true, regime: "curatelle" }
    );
    // The wording of a foreign-law regime (« autre ») is only set for
    // it: 6836 sets it, the 6587 record does not.
    const foreign = buildNaturalPersonRecord(
      {
        type: "physique",
        prenom: "Hao",
        nom: "CHEN",
        statutMatrimonial: "Marié sous le régime légal suisse de la participation aux acquêts",
      } as TitleHolder,
      null,
      null,
      null
    );
    for (const q of PERISHABLE_CIVIL_STATUS_QUESTIONS) {
      expect(record[q.id] !== undefined || foreign[q.id] !== undefined, q.id).toBe(true);
    }
    expect(foreign.regime_matrimonial_autre).toBe("régime légal suisse de la participation aux acquêts");
  });
});

/**
 * ⚠⚠ TENTH ROUND (16/09/2026): THE PELLAN / MOULIN COUPLE OF 6029, RECOGNIZED
 * BY THE SCREEN FROM BEFORE THE OVERHAUL, IS AGAIN RECOGNIZED BY THE SUBMISSION.
 *
 * The stored reading: the deed says both « Marié sous le régime de la
 * communauté légale de biens réduite aux acquêts » (married on the same day in
 * the same commune), without usage name; Mrs MOULIN's card carries PELLAN
 * in its « nom d'usage » box (the summary writes no « ép. »); the standalone
 * journey has no GP1. Two causes of the loss: (1) GP1 writing the wife
 * under her FIRST compound first name and her married name (« Marie-Claire
 * PELLAN ») was « même personne » by first names alone, and deducing the
 * usage name was never attempted; (2) without GP1, the card's BOX
 * did not enter the couple (only the « ép. » mention was read).
 */
describe("⚠⚠ TENTH ROUND: the 6029 case, the PELLAN / MOULIN couple", () => {
  const PELLAN = {
    type: "physique",
    prenom: "Bertrand Philippe",
    nom: "PELLAN",
    statutMatrimonial: "Marié sous le régime de la communauté légale de biens réduite aux acquêts",
    mariageLieu: "BOURG-ESSAI (99120)",
    mariageDate: "14 septembre 1974",
  };
  const MOULIN = {
    type: "physique",
    prenom: "Marie-Claire Lucette",
    nom: "MOULIN",
    statutMatrimonial: "Marié sous le régime de la communauté légale de biens réduite aux acquêts",
    mariageLieu: "BOURG-ESSAI (99120)",
    mariageDate: "14 septembre 1974",
  };
  /** A stored reading of 6029: Mrs MOULIN's card, « nom d'usage » box PELLAN. */
  const ID_CARD_MOULIN = {
    nom: "MOULIN",
    nomNaissance: null,
    nomUsage: "PELLAN",
    prenoms: "Marie, Claire, Lucette",
    sexe: "F",
    dateNaissance: "1949-03-08",
    lieuNaissance: "ESSAI-LES-BAINS",
    mrz: "IDFRAHXPKMW4T28<<<<<<<<<<<<<<<<<<<4903084F3206113FRA<<<<<<<<<<<<8MOULIN<<MARIE<CLAIRE<LUCETTE<<",
    resume: "CNI MOULIN Marie, Claire, Lucette, née 1949, française, valide 2032",
    dateExpiration: "2032-06-11",
    numeroDocument: "HXPKMW4T2",
    typeDocument: "cni",
  };
  /** A stored reading of 6029: Mr PELLAN's card. */
  const ID_CARD_PELLAN = {
    nom: "PELLAN",
    nomNaissance: null,
    nomUsage: null,
    prenoms: "BERTRAND, PHILIPPE",
    sexe: "M",
    dateNaissance: "1951-07-04",
    lieuNaissance: "PORT-EXEMPLE",
    mrz: "IDFRAPELLAN<<<<<<<<<<<<<<<<<<<<<<<<<<099003\n110499045678BERTRAND<<PHIL5107041M5",
    resume: "CNI PELLAN Bertrand Philippe, né 1951, français, 1,74 m",
    dateExpiration: "2022-05-19",
    numeroDocument: "110499045678",
    typeDocument: "cni",
  };
  const deed = { detenteurs: [PELLAN, MOULIN] };

  it("⚠⚠ (1) GP1 writes the wife « Marie-Claire PELLAN » (first compound first name + married name): the usage name is deduced, the merge said, screen and submission identical", () => {
    const gp1 = {
      bailleurPrenom: "Bertrand",
      bailleurNom: "PELLAN",
      situationFamiliale: "Marié(e)",
      nomConjoint: null,
      coBailleurs: [{ prenom: "Marie-Claire", nom: "PELLAN" }],
    };
    const d = submissionHolders(deed, gp1);
    expect(d.detenteurs).toHaveLength(2);
    expect(d.detenteurs[1]?.nomUsage).toBe("PELLAN");
    expect(d.fusionnesDepuisGp1.map((f) => [f.nomGp1, f.nomUsage])).toEqual([["Marie-Claire PELLAN", "PELLAN"]]);
    // The couple by names, without even the card.
    const r = submissionCouple({ acte: deed }, d.detenteurs, gp1, undefined);
    expect(r.couple).toEqual({ premier: 1, second: 0, origine: "acte" });
    // The same usage name under « Marie Claire PELLAN » (no hyphen) and
    // under « Lucette PELLAN » (a second first name: 6587).
    for (const firstName of ["Marie Claire", "Lucette"]) {
      const e = submissionHolders(deed, { ...gp1, coBailleurs: [{ prenom: firstName, nom: "PELLAN" }] });
      expect(e.detenteurs[1]?.nomUsage).toBe("PELLAN");
      expect(e.fusionnesDepuisGp1).toHaveLength(1);
    }
    // GP1 under the BIRTH name (« Marie-Claire MOULIN »): matched, nothing to deduce.
    const birth = submissionHolders(deed, {
      ...gp1,
      coBailleurs: [{ prenom: "Marie-Claire", nom: "MOULIN", email: "mc@exemple.test" }],
    });
    expect(birth.detenteurs[1]?.nomUsage ?? null).toBeNull();
    expect(birth.detenteurs[1]?.email).toBe("mc@exemple.test");
    expect(birth.fusionnesDepuisGp1).toEqual([]);
    // GP1 under a name nothing explains (« Marie-Claire DUPONT »): the
    // first names alone no longer match (decision 15, fourteenth round): a
    // separate principal, named only by GP1, and it is returned to be said.
    const unknown = submissionHolders(deed, {
      ...gp1,
      coBailleurs: [{ prenom: "Marie-Claire", nom: "DUPONT", email: "mc.dupont@exemple.test" }],
    });
    expect(unknown.detenteurs).toHaveLength(3);
    expect(unknown.detenteurs[1]?.nomUsage ?? null).toBeNull();
    expect(unknown.detenteurs[1]?.email ?? null).toBeNull();
    expect(unknown.detenteurs[2]).toMatchObject({
      prenom: "Marie-Claire",
      nom: "DUPONT",
      email: "mc.dupont@exemple.test",
      __deGp1: true,
    });
    expect(unknown.fusionnesDepuisGp1).toEqual([]);
    expect(unknown.nonFondusParLesPrenoms).toHaveLength(1);
    expect(unknown.nonFondusParLesPrenoms[0]).toMatchObject({ nomGp1: "Marie-Claire DUPONT" });
    expect(unknown.nonFondusParLesPrenoms[0].detenteur).toBe(unknown.detenteurs[1]);
    expect(unknown.nonFondusParLesPrenoms[0].ajoute).toBe(unknown.detenteurs[2]);
    // The GP1 owner themself under this name (« Marie-Claire PELLAN » as
    // owner 1): the same action.
    const owner = submissionHolders(deed, { bailleurPrenom: "Marie-Claire", bailleurNom: "PELLAN", coBailleurs: [] });
    expect(owner.detenteurs[1]?.nomUsage).toBe("PELLAN");
    expect(owner.fusionnesDepuisGp1).toHaveLength(1);
  });
});

describe("isContractScopedLink: the only two links MyNotary attaches to a contract", () => {
  it("⚠⚠ only the power of attorney requires a contractId; no other type accepts it", () => {
    expect(isContractScopedLink(MYNOTARY_LINK_TYPE.AUCUN_PROCURATION)).toBe(true);
    expect(isContractScopedLink(MYNOTARY_LINK_TYPE.PROCURATION)).toBe(true);
    for (const type of [
      MYNOTARY_LINK_TYPE.MARIAGE,
      MYNOTARY_LINK_TYPE.CELIBATAIRE,
      MYNOTARY_LINK_TYPE.CAPABLE,
      MYNOTARY_LINK_TYPE.LOT_ANNEXE,
      MYNOTARY_LINK_TYPE.AUCUN_LOT_ANNEXE,
      MYNOTARY_LINK_TYPE.COPROPRIETE,
      MYNOTARY_LINK_TYPE.REPRESENTATION,
    ]) {
      expect(isContractScopedLink(type)).toBe(false);
    }
    // A type MyNotary knows but the submission never sets, and an empty type.
    expect(isContractScopedLink("PACS")).toBe(false);
    expect(isContractScopedLink("")).toBe(false);
  });
});

describe("unsetGp1MaritalStatusNotice: why the status only GP1 carries does not leave", () => {
  it("⚠ « valeur par défaut » is only said of « Célibataire »; any other status is said otherwise", () => {
    expect(unsetGp1MaritalStatusNotice("Célibataire")).toBe(
      "GP1 dit « Célibataire », valeur par défaut non retenue : l'acte ne dit rien"
    );
    expect(unsetGp1MaritalStatusNotice("Veuve")).toBe(
      "GP1 seul dit « Veuve », l'acte ne le dit pas : GP1 seul ne fait partir aucune situation"
    );
    expect(unsetGp1MaritalStatusNotice("Marié(e)")).toContain("GP1 seul ne fait partir aucune situation");
    expect(unsetGp1MaritalStatusNotice("Divorcé(e)")).not.toContain("valeur par défaut");
  });
});

describe("⚠⚠ gp1OwnerDeedDiscrepancy: a single text when the GP1 owner is not reliably designated", () => {
  const SIBLINGS = [
    { prenom: "Jean Pierre", nom: "MARTIN" },
    { prenom: "Pierre", nom: "MARTIN" },
  ];

  it("the holder is sure: there is nothing to say", () => {
    const r = gp1OwnerDeedDiscrepancy(
      { nomGp1: "Claire BERTIN", indexSur: 0, ambigus: [], prenomsSeulsSousUnAutreNom: [], coordonneesSur: 0 },
      [{ prenom: "Claire", nom: "BERTIN" }],
      { situationFamiliale: "Marié(e)", nomConjoint: "Hugo BERTIN" }
    );
    expect(r).toBeNull();
  });

  it("GP1 names nobody and carries no civil status: nothing to say either", () => {
    const r = gp1OwnerDeedDiscrepancy(
      { nomGp1: "", indexSur: -1, ambigus: [], prenomsSeulsSousUnAutreNom: [], coordonneesSur: 0 },
      SIBLINGS,
      null
    );
    expect(r).toBeNull();
  });

  it("⚠⚠ several holders may carry the name GP1 writes: the namesakes are NAMED, nothing leaves from GP1", () => {
    const r = gp1OwnerDeedDiscrepancy(
      { nomGp1: "Pierre MARTIN", indexSur: -1, ambigus: [0, 1], prenomsSeulsSousUnAutreNom: [], coordonneesSur: -1 },
      SIBLINGS,
      { situationFamiliale: "Marié(e)", nomConjoint: "Alice MARTIN" }
    );
    expect(r?.qui).toContain("plusieurs détenteurs de l'acte peuvent porter ce nom (Jean Pierre MARTIN, Pierre MARTIN)");
    expect(r?.gp1PorteUnEtatCivil).toBe(true);
    expect(r?.coordonneesNonPosees).toBe(true);
    expect(r?.texte).toContain("ni le compte bancaire, ni le courriel, ni le téléphone du dossier GP1 ne sont posés");
    expect(r?.texte).toContain("sa situation maritale et son conjoint (« Alice MARTIN ») ne sont repris sur aucune fiche");
    expect(r?.texte).toContain("le portable reçoit le code de signature électronique");
  });

  it("a holder whose deed reading kept no name is named by their rank", () => {
    const r = gp1OwnerDeedDiscrepancy(
      { nomGp1: "Pierre MARTIN", indexSur: -1, ambigus: [0, 1], prenomsSeulsSousUnAutreNom: [], coordonneesSur: -1 },
      [SIBLINGS[0], null],
      { nomConjoint: "Alice MARTIN" }
    );
    expect(r?.qui).toContain("(Jean Pierre MARTIN, mandant 2)");
    // A named spouse is enough to make a civil status, even without a status.
    expect(r?.gp1PorteUnEtatCivil).toBe(true);
  });

  it("⚠ decision 15: the GP1 owner who shares only their FIRST NAMES, under another surname, is not merged", () => {
    const r = gp1OwnerDeedDiscrepancy(
      { nomGp1: "Jean Pierre DURAND", indexSur: -1, ambigus: [], prenomsSeulsSousUnAutreNom: [0], coordonneesSur: -1 },
      SIBLINGS,
      { situationFamiliale: "Marié(e)" }
    );
    expect(r?.qui).toContain("qui ne partage que ses prénoms avec Jean Pierre MARTIN (acte)");
    expect(r?.qui).toContain("il n'est pas fondu avec lui");
    expect(r?.texte).toContain("sa situation maritale n'est reprise sur aucune fiche");
  });

  it("the GP1 owner is found in no holder, and GP1 carries no civil status: to check, nothing more", () => {
    const r = gp1OwnerDeedDiscrepancy(
      { nomGp1: "Paul DURAND", indexSur: -1, ambigus: [], prenomsSeulsSousUnAutreNom: [], coordonneesSur: -1 },
      SIBLINGS,
      { situationFamiliale: "  ", nomConjoint: null }
    );
    expect(r?.qui).toBe(
      "GP1 tient l'état civil de « Paul DURAND », qui ne se retrouve sous ce nom chez aucun détenteur de l'acte"
    );
    expect(r?.gp1PorteUnEtatCivil).toBe(false);
    expect(r?.texte).toContain("rien d'autre n'est repris de GP1 pour l'état civil. À vérifier avant signature.");
  });

  it("GP1 holds a civil status without naming anyone: the contact details stay on the first principal, the civil status does not go", () => {
    const r = gp1OwnerDeedDiscrepancy(
      { nomGp1: "", indexSur: -1, ambigus: [], prenomsSeulsSousUnAutreNom: [], coordonneesSur: 0 },
      SIBLINGS,
      { situationFamiliale: "Veuve" }
    );
    expect(r?.qui).toBe("GP1 tient un état civil sans nommer le propriétaire, et l'acte compte plusieurs détenteurs");
    expect(r?.coordonneesNonPosees).toBe(false);
    expect(r?.texte).toContain("le compte bancaire et les coordonnées du dossier sont posés sur le premier mandant, mais");
    expect(r?.texte).toContain("on ne sait pas de quel mandant GP1 parle");
  });
});

/* ------------------------------------------- the property and the mandate: test data */

const REFERENCE_DAY = new Date("2026-09-21T09:00:00Z");

const PROPERTY_DEED: TitleDeedExtraction = {
  typeTitre: "acte_complet",
  adresse: "9 rue des Capucines",
  cp: "44000",
  ville: "Nantes",
  surface: 58,
  surfaceCarrez: 57.1,
  pieces: 3,
  anneeConstruction: 1968,
  copropriete: true,
  lots: [
    { num: "7", nature: "appartement" },
    { num: "31", nature: "cave" },
  ],
  cadastre: { section: "CK", numero: "0412" },
  natureDetention: "physique",
  detenteurs: [
    {
      type: "physique",
      prenom: "Claire",
      nom: "BERTIN",
      profession: "libraire",
      statutMatrimonial: "Célibataire",
      domicile: "9 rue des Capucines, 44000 Nantes",
      quotePart: "100%",
    },
  ],
  dateAcquisition: "2012-09-04",
  origineProp: "achat",
  notaire: "Maître ROUXEL",
};

const PROPERTY_TAX: PropertyTaxSummary = {
  identifiantFiscal: "440000987654",
  surfaceCadastrale: 57,
  montantTotal: 1102,
  teom: 164,
  teomMensuel: 13.67,
};

const PROPERTY_CHARGES: RecoverableCharges = {
  lignes: [{ label: "Ascenseur", mensuel: 22, lot: "Lot n° 007 - étage: 3ème étage" }],
  total: 264,
  confiance: "haute",
};

const PROPERTY_DECISIONS: Decisions = {
  permisLouerDeclare: false,
  encadrementLoyerDeclare: false,
  encadrementLoyerPlafondM2: "",
  loyerSuperieurPlafondConfirme: false,
  lotsExclus: [],
  ribRetenu: "",
  typeBail: "nu",
  mobilierMeuble: [],
  dureeBailMois: 36,
  loyerMensuel: "720",
  chargesMensuelles: "90",
  listeDesCharges: "",
  typeCharges: "provision",
  bienActuellementLoue: false,
  loue18DerniersMois: null,
  vacanceLocativeSouhaitee: null,
  depotGarantie: "720",
  locataires: [{ prenom: "Noé", nom: "VIGNAUD", telephone: "0600000000", email: "noe@exemple.test", cniAbsente: false }],
  proceduresEnCours: "",
  statutAssuranceLocataire: null,
  locataireAJour: true,
  impayesPrecisions: "",
  gliSouhaitee: false,
  locarecoursAdhesion: false,
  dispositifFiscal: false,
  dispositifFiscalCle: "",
  dispositifFiscalLequel: "",
  pnoSouscrite: true,
  pnoAbsenteDeclaree: false,
  pnoGestlokAdhesion: false,
  notesLibres: "",
};

describe("submissionDpe: the file's DPE, at its two locations, with its ESTABLISHED validity", () => {
  it("no extraction, or no DPE filed: nothing is returned", () => {
    expect(submissionDpe(null)).toBeNull();
    expect(submissionDpe({ acte: null })).toBeNull();
    expect(submissionDpe({ diagnostics: { dpe: null } })).toBeNull();
  });

  it("⚠ the PRINTED expiry date decides: upcoming the DPE is valid, past it no longer is", () => {
    expect(submissionDpe({ dpe: { classeEnergie: "D", validite: "2033-04-18" } }, REFERENCE_DAY)).toEqual({
      classeEnergie: "D",
      validite: "2033-04-18",
      valide: true,
    });
    expect(submissionDpe({ dpe: { classeEnergie: "F", validite: "2024-02-29" } }, REFERENCE_DAY)?.valide).toBe(false);
  });

  it("the universal reading files the DPE under `diagnostics`: it is read there too, and the ten-year rule decides", () => {
    const recent = submissionDpe({ diagnostics: { dpe: { classeEnergie: "C", dateRealisation: "2023-03-02" } } }, REFERENCE_DAY);
    expect(recent?.valide).toBe(true);
    const old = submissionDpe({ diagnostics: { dpe: { classeEnergie: "G", dateRealisation: "2019-11-05" } } }, REFERENCE_DAY);
    expect(old?.valide).toBe(false);
  });

  it("⚠ an expiry date the reading does not write as YYYY-MM-DD decides nothing: the report date takes over", () => {
    const r = submissionDpe(
      { dpe: { classeEnergie: "C", validite: "avril 2033", dateRealisation: "2023-03-02" } },
      REFERENCE_DAY
    );
    expect(r?.valide).toBe(true);
  });

  it("without a report date, it is read from the list of present diagnostics; otherwise validity stays UNKNOWN", () => {
    const byList = submissionDpe(
      {
        diagnostics: {
          dpe: { classeEnergie: "B" },
          diagnosticsPresents: [
            { type: "erp", dateRealisation: "2026-01-05" },
            { type: "dpe", dateRealisation: "2024-07-19" },
          ],
        },
      },
      REFERENCE_DAY
    );
    expect(byList?.valide).toBe(true);
    const noDpeInList = submissionDpe(
      { diagnostics: { dpe: { classeEnergie: "B" }, diagnosticsPresents: [{ type: "amiante", dateRealisation: "2024-07-19" }] } },
      REFERENCE_DAY
    );
    expect(noDpeInList?.valide).toBeNull();
    expect(
      submissionDpe({ diagnostics: { dpe: { classeEnergie: "B" }, diagnosticsPresents: null } }, REFERENCE_DAY)?.valide
    ).toBeNull();
    expect(submissionDpe({ dpe: { classeEnergie: "B" } }, REFERENCE_DAY)?.valide).toBeNull();
  });

  it("⚠ a report date the reading could not read NEVER makes a DPE « à jour »: validity unknown", () => {
    expect(submissionDpe({ dpe: { classeEnergie: "D", dateRealisation: "non lue" } }, REFERENCE_DAY)?.valide).toBeNull();
  });
});

describe("submissionPropertyRecord: the property record, from the deed to the PREMISES' tax number", () => {
  it("without extraction: no answer is invented", () => {
    expect(submissionPropertyRecord(null, null, null)).toEqual({});
  });

  it("⚠ the tax number comes from the tax record first, from GP1 next; the floor, from the service charge statement", () => {
    const r = submissionPropertyRecord(
      {
        acte: PROPERTY_DEED,
        taxe: PROPERTY_TAX,
        charges: PROPERTY_CHARGES,
        ficheBien: { numeroFiscalLocal: "44109000AB0007" },
        dpe: { classeEnergie: "C", dateRealisation: "2023-03-02" },
      },
      PROPERTY_DECISIONS,
      { identifiantFiscal: "44109999ZZ9999" },
      REFERENCE_DAY
    );
    expect(r.numero_fiscal).toBe("44109000AB0007");
    expect(r.etage).toBe("3ème étage");
    expect(r.nombre_piece).toBe(3);
    const byGp1 = submissionPropertyRecord(
      { acte: PROPERTY_DEED },
      PROPERTY_DECISIONS,
      { identifiantFiscal: "44109999ZZ9999" },
      REFERENCE_DAY
    );
    expect(byGp1.numero_fiscal).toBe("44109999ZZ9999");
    expect(byGp1.etage).toBeUndefined();
  });

  it("⚠ the old format files the deed at the ROOT of the extraction: the same record comes out", () => {
    const r = submissionPropertyRecord(PROPERTY_DEED, null, null, REFERENCE_DAY);
    expect(r.nombre_piece).toBe(3);
    expect(r.numero_fiscal).toBeUndefined();
  });
});

describe("submissionMandateAnswers: what the submission sets on the operation", () => {
  it("without extraction or GP1: the agency terms alone, nothing from the file", () => {
    const r = submissionMandateAnswers(TERMS, null, null, null, null, null);
    // The agency terms depend on no reading: they stay.
    expect(r.mandat_registre).toBe("gestion");
    // Nothing the file carries is invented.
    for (const id of ["mandat_numero_gestion", "dpe_statut", "pieces_personne_morale_bailleur", "nombre_piece"]) {
      expect(r[id]).toBeUndefined();
    }
  });

  it("the GP1 mandate number, the company documents actually filed, the issued DPE, and the screen correction that wins", () => {
    const r = submissionMandateAnswers(
      TERMS,
      {
        acte: PROPERTY_DEED,
        taxe: PROPERTY_TAX,
        charges: PROPERTY_CHARGES,
        dpe: { classeEnergie: "C", dateRealisation: "2023-03-02" },
      },
      PROPERTY_DECISIONS,
      { nombre_piece: 4 },
      {
        numeroMandat: "G-2026-0188",
        libelleHonorairesBailleur: "8 % TTC",
        libelleHonorairesLocataire: "10 €/m²",
        depotGarantieChoix: "un mois",
        etatDesLieuxHonoraires: "inclus",
        redactionBailHonoraires: "inclus",
        regimeMatrimonial: "communauté légale",
      },
      { piecesDeposees: ["kbis", "statuts", "kbis"] },
      REFERENCE_DAY
    );
    expect(r.mandat_numero_gestion).toBe("G-2026-0188");
    // The same document filed twice is declared only once.
    expect(r.pieces_personne_morale_bailleur).toEqual(["kbis", "statuts"]);
    expect(r.dpe_statut).toBe("a_jour");
    // The validation screen goes last: its correction wins.
    expect(r.nombre_piece).toBe(4);
  });

  it("⚠ without the legal entity's documents (only known after filing), the box is not set", () => {
    const r = submissionMandateAnswers(TERMS, PROPERTY_DEED, PROPERTY_DECISIONS, null, null, null, REFERENCE_DAY);
    expect(r.pieces_personne_morale_bailleur).toBeUndefined();
    expect(r.mandat_numero_gestion).toBeUndefined();
  });
});

describe('⚠ A PRINCIPAL WITHOUT A READ NAME: the caveats say "ce mandant", never an empty name', () => {
  const NO_NAME = { statutMatrimonial: "Veuve de Monsieur Rémi CHAUVET, non remariée" };

  it("the couple safeguard against a deed that says widowed: « ce mandant », « un autre mandant »", () => {
    const r = submissionPersonRecord(null, NO_NAME, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: null,
      etatCivilGp1: null,
      couple: { nomDeLAutre: null },
    });
    expect(r.reserves.find((x) => x.sujet === "couple")?.texte).toContain(
      "Le dossier donnait ce mandant marié(e) à un autre mandant"
    );
    expect(r.etatCivil).toMatchObject({ situation: "veuf", source: "acte" });
  });

  it("the couple safeguard against a GP1 « Veuve » on a silent deed: the record follows GP1, nothing is declared", () => {
    const r = submissionPersonRecord(
      null,
      { statutMatrimonial: null },
      {
        nombreDeDetenteurs: 2,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: { situationFamiliale: "Veuve" },
        couple: { nomDeLAutre: null },
      }
    );
    expect(r.reserves.find((x) => x.sujet === "couple")?.texte).toContain(
      "Le dossier donnait ce mandant marié(e) à un autre mandant"
    );
    expect(r.reserves.find((x) => x.sujet === "couple")?.texte).toContain("GP1 le dit « Veuve »");
    expect(r.etatCivil).toMatchObject({ situation: "veuf", source: "gp1" });
  });

  it("GP1 contradicts the deed and names a spouse: the deed prevails, and the caveat names « le mandant »", () => {
    const r = submissionPersonRecord(
      null,
      { statutMatrimonial: "Célibataire" },
      {
        nombreDeDetenteurs: 1,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: "Alice CHAUVET" },
        couple: null,
      }
    );
    expect(r.reserves.find((x) => x.sujet === "etat-civil")?.texte).toContain(
      "GP1 porte « Marié(e) » (conjoint « Alice CHAUVET ») pour le mandant"
    );
    expect(r.etatCivil).toMatchObject({ situation: "celibataire", source: "acte" });
  });

  it("the silent deed and GP1 alone: « Célibataire » is a default value, « Veuve » is not", () => {
    const context = {
      nombreDeDetenteurs: 1,
      estLeTitulaireGp1: true,
      coordonnees: null,
      couple: null,
    };
    const defaults = submissionPersonRecord(
      null,
      { statutMatrimonial: null },
      {
        ...context,
        etatCivilGp1: { situationFamiliale: "Célibataire" },
      }
    );
    expect(defaults.reserves.find((x) => x.sujet === "situation-non-posee")?.texte).toContain(
      "Situation matrimoniale de ce mandant non énoncée par l'acte ; GP1 dit « Célibataire », valeur par défaut non retenue"
    );
    const widow = submissionPersonRecord(
      null,
      { statutMatrimonial: null },
      {
        ...context,
        etatCivilGp1: { situationFamiliale: "Veuve" },
      }
    );
    expect(widow.reserves.find((x) => x.sujet === "situation-non-posee")?.texte).toContain(
      "Situation matrimoniale de ce mandant non énoncée par l'acte ; GP1 dit « Veuve », l'acte ne le dit pas"
    );
    expect(widow.etatCivil.defautGp1NonRetenu).toBe("Veuve");
  });

  it("the regime the deed states without our knowing how to code it, and the detail of a set regime, name « ce mandant »", () => {
    const uncoded = submissionPersonRecord(
      null,
      { statutMatrimonial: "Mariée sous le régime de la communauté réduite aux acquêts" },
      { nombreDeDetenteurs: 1, estLeTitulaireGp1: false, coordonnees: null, etatCivilGp1: null, couple: null }
    );
    expect(uncoded.reserves.find((x) => x.sujet === "regime")?.texte).toContain("sur la fiche de ce mandant");
    const foreign = submissionPersonRecord(
      null,
      { statutMatrimonial: "Marié sous le régime légal suisse de la participation aux acquêts" },
      { nombreDeDetenteurs: 1, estLeTitulaireGp1: false, coordonnees: null, etatCivilGp1: null, couple: null }
    );
    expect(foreign.reserves.find((x) => x.sujet === "regime-precision")?.texte).toContain("Régime matrimonial de ce mandant :");
  });

  it("⚠ no principal at all: the record is built without spouse and without document", () => {
    const r = submissionPersonRecord({ cni: { nom: "CHAUVET", prenoms: "Rémi" } }, null, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: null,
      etatCivilGp1: null,
      couple: null,
    });
    expect(r.carte).toBeNull();
    expect(r.etatCivil).toEqual({ situation: null, source: null, contradiction: null });
  });

  it("⚠ a usage name marked « déduit » but empty triggers no usage name caveat", () => {
    const r = submissionPersonRecord(
      null,
      { prenom: "Claire", nom: "BERTIN", __nomUsageDeduit: true },
      { nombreDeDetenteurs: 2, estLeTitulaireGp1: false, coordonnees: null, etatCivilGp1: null, couple: null }
    );
    expect(r.reserves.find((x) => x.sujet === "nom-usage-non-pose")).toBeUndefined();
  });
});

describe("⚠ edge readings: a couple computed on a list of principals with gaps", () => {
  it("a gap, a company and a nameless principal never make a couple", () => {
    const r = submissionCouple(
      { cni: { nom: "FAURE", prenoms: "Hélène" } },
      [null, { type: "sci", raisonSociale: "SCI DES TROIS CHÊNES" }, { statutMatrimonial: "Célibataire" }],
      null,
      undefined
    );
    expect(r.couple).toBeNull();
    expect(r.detenteurs[0]).toEqual({});
    expect(r.detenteurs[1]).toMatchObject({ raisonSociale: "SCI DES TROIS CHÊNES", type: "sci" });
    expect(r.detenteurs[2]).toMatchObject({ prenom: null, nom: null, statutMatrimonial: "Célibataire" });
  });

  it("⚠ a record re-read from their API may write the birth as a NUMBER: the marker still reads it", () => {
    expect(principalRecordKey({ nom: "FAURE", prenoms: "Hélène", informations_personnelles_date_naissance: 19820114 })).toBe(
      "FAURE|HELENE|19820114"
    );
    // A box carrying something other than text writes nothing into the marker.
    expect(principalRecordKey({ nom: "FAURE", prenoms: "Hélène", date_naissance: { jour: 14 } })).toBe("FAURE|HELENE|");
  });

  it("⚠ GP1 names a spouse without saying the status: no non-principal spouse is declared", () => {
    expect(gp1NonPrincipalSpouse({ nomConjoint: "Amar HAMIDI" }, [{ prenom: "Claire", nom: "BERTIN" }])).toBe(false);
  });

  it("an established couple: the marriage is declared between the two principals, never towards a GP1 spouse", () => {
    const r = nonPrincipalSpouseToDeclare(
      { couple: { premier: 0, second: 1, origine: "acte" }, ecarte: null },
      { situationFamiliale: "Marié(e)", nomConjoint: "Amar HAMIDI" },
      [
        { prenom: "Claire", nom: "BERTIN" },
        { prenom: "Hugo", nom: "BERTIN" },
      ]
    );
    expect(r).toEqual({ declare: false, conjointGp1Autre: null });
  });

  it("⚠ a named FOREIGN-LAW regime says the marriage without the word, like a French regime", () => {
    expect(deedStatesMarriage("sous le régime légal suisse de la participation aux acquêts")).toBe(true);
  });

  it("⚠ the « ép. » mention followed by a lowercase name still gives the usage name (the first word)", () => {
    expect(marriedNameAttestedByIdDocument({ resume: "CNI française Lemoine ép. Boissonnade Nadine" })).toBe("Boissonnade");
  });

  it("⚠⚠ the GP1 owner whom SEVERAL holders may be: the one who writes it word for word UNDER THEIR USAGE NAME", () => {
    const holders = [
      { prenom: "Sophie Anne", nom: "GARNIER", nomUsage: "LEROY" },
      { prenom: "Sophie Anne Claire", nom: "LEROY" },
      { nom: "LEROY" },
    ];
    const r = gp1OwnerHolderIndex(holders, { bailleurPrenom: "Sophie", bailleurNom: "LEROY" });
    expect(r).toMatchObject({ index: 0, trouve: true, indexSur: 0, coordonneesSur: 0, ambigus: [] });
  });
});

describe("⚠ THE CARD BRIDGE: what a read document must carry to name someone", () => {
  const DEED_WITHOUT_FIRST_NAME = { detenteurs: [{ type: "physique", nom: "FAURE" }] };
  // A card back: no printed first name, the surname only.
  const ID_CARD_WITHOUT_FIRST_NAMES = [{ nom: "FAURE" }];

  it("⚠ a GP1 co-owner without a surname is never attached through a card: the surname is required", () => {
    const r = submissionHolders(
      DEED_WITHOUT_FIRST_NAME,
      { coBailleurs: [{ prenom: "Hélène" }, { nom: "MORVAN" }] },
      ID_CARD_WITHOUT_FIRST_NAMES
    );
    // Neither is merged with the deed's holder: both are added.
    expect(r.lusDansLActe).toBe(1);
    expect(r.ajoutesDepuisGp1).toHaveLength(2);
    expect(r.ajoutesDepuisGp1[0]).toMatchObject({ prenom: "Hélène", nom: null, __deGp1: true });
    expect(r.ajoutesDepuisGp1[1]).toMatchObject({ prenom: null, nom: "MORVAN", __deGp1: true });
    expect(r.fusionnesDepuisGp1).toEqual([]);
  });

  it("⚠ the GP1 owner written under their first name alone, or their surname alone, deduces no usage name", () => {
    const byName = submissionHolders(
      DEED_WITHOUT_FIRST_NAME,
      { bailleurNom: "FAURE", coBailleurs: [] },
      ID_CARD_WITHOUT_FIRST_NAMES
    );
    expect(byName.detenteurs[0]?.nomUsage ?? null).toBeNull();
    const byFirstName = submissionHolders(
      DEED_WITHOUT_FIRST_NAME,
      { bailleurPrenom: "Hélène", coBailleurs: [] },
      ID_CARD_WITHOUT_FIRST_NAMES
    );
    expect(byFirstName.detenteurs[0]?.nomUsage ?? null).toBeNull();
    expect(byFirstName.fusionnesDepuisGp1).toEqual([]);
  });
});

describe("⚠ EDGE READINGS OF THE ID DOCUMENT", () => {
  it("⚠ a single principal, with no name read, and a nameless document: the file's document stays theirs", () => {
    const r = submissionPersonRecord(
      { cni: { dateNaissance: "1982-01-14", lieuNaissance: "BOURG-EXEMPLE" } },
      { statutMatrimonial: "Célibataire" },
      { nombreDeDetenteurs: 1, estLeTitulaireGp1: false, coordonnees: null, etatCivilGp1: null, couple: null }
    );
    expect(r.carte).toMatchObject({ dateNaissance: "1982-01-14" });
    expect(r.fiche.informations_personnelles_date_naissance).toBe("1982-01-14");
  });

  it("⚠ another principal with no name read, and a gap in the list, make no writing a candidate", () => {
    const r = submissionPersonRecord(
      { cnis: [{ nom: "FAURE", prenoms: "Hélène" }] },
      { prenom: "Hélène", nom: "FAURE" },
      {
        nombreDeDetenteurs: 3,
        estLeTitulaireGp1: false,
        coordonnees: null,
        etatCivilGp1: null,
        couple: null,
        autresDetenteurs: [null, { prenom: null, nom: null }],
      }
    );
    expect(r.carte).toMatchObject({ nom: "FAURE" });
    expect(r.reserves.filter((x) => x.sujet === "piece")).toEqual([]);
  });

  it("⚠ a name the deed reading returned without a single letter is not searched for in the machine-readable strip", () => {
    const r = submissionPersonRecord(
      { cni: { nom: "FAURE", prenoms: "Hélène", mrz: "lecture illisible" } },
      { nom: "---" },
      { nombreDeDetenteurs: 1, estLeTitulaireGp1: false, coordonnees: null, etatCivilGp1: null, couple: null }
    );
    // The deed's name keeps the upper hand, and the card must be opened.
    expect(r.fiche.nom).toBe("---");
    expect(r.reserves.some((x) => x.sujet === "nom")).toBe(true);
  });
});

describe("⚠ submissionLegalEntityRecord: edge readings of the company and its manager", () => {
  const KBIS_MOREAU = {
    siren: "812345678",
    raisonSociale: "SCI DU VIEUX LAVOIR",
    formeJuridique: "Société civile immobilière",
    capital: "1 000,00 Euros",
    siege: "4 place de l'Église 99350 Bourg-Exemple",
    greffe: "Bourg-Exemple",
    dateExtrait: null,
    representants: [{ nom: "MOREAU", qualite: "Gérant" }],
  };
  const SCI_LAVOIR = { type: "societe", raisonSociale: "SCI DU VIEUX LAVOIR" };

  it("without any extraction, the company named by the deed still goes, with its caveat", () => {
    const r = submissionLegalEntityRecord(null, SCI_LAVOIR, null, null);
    expect(r?.societe.nom).toBe("SCI DU VIEUX LAVOIR");
    expect(r?.societe.reserve).toBeTruthy();
    expect(r?.gerant).toBeNull();
  });

  it("⚠ a Kbis naming the manager only by SURNAME: no first name is invented, and the file still recognizes them", () => {
    const r = submissionLegalEntityRecord({ kbis: KBIS_MOREAU }, SCI_LAVOIR, null, { bailleurNom: "MOREAU" });
    expect(r?.gerant).toMatchObject({ nomKbis: "MOREAU", estLeBailleurGp1: true, email: null, telephone: null });
    expect(r?.gerant?.fiche.prenoms).toBeUndefined();
    expect(r?.gerant?.fiche.nom).toBe("MOREAU");
  });

  it("articles without purpose or date: nothing is set for them, the legal entity record stays the Kbis one", () => {
    const r = submissionLegalEntityRecord(
      { kbis: KBIS_MOREAU, statuts: { raisonSociale: "SCI DU VIEUX LAVOIR" } },
      SCI_LAVOIR,
      null,
      null
    );
    expect(r?.ficheMorale.personne_morale_objet_social).toBeUndefined();
    expect(r?.ficheMorale.personne_morale_denomination).toBe("SCI DU VIEUX LAVOIR");
  });
});
