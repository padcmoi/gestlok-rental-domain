/**
 * THE LINKS BETWEEN MYNOTARY RECORDS: who is married to whom, what the deed allows
 * us to declare.
 *
 * Real facts: 6587 (Hugo BRUNET and Antoinette LAMBERT, married according to
 * the deed, GP1 saying « Célibataire » for Hugo and listing « Louise BRUNET »
 * as co-owner) and 6520 (ROZE and GOURDON, both « Célibataire »).
 */
import { describe, expect, it } from "vitest";
import type { Lot } from "../../src/owner-file/owner-file-types";
import type { DocumentReadingRegistry } from "../../src/documents/document-reading-registry";
// The « est une société » predicate is the one from mandate-principals.ts since 15/09/2026
// (a single one, rule 13 bis): the domain index exports it from there.
import {
  matchGp1CoOwner,
  idCardMatchedWithinOneLetter,
  idCardReadingDiscrepancy,
  isCorporateDeedHolder,
  principalsOfFile,
} from "../../src/mandate/mandate-principals";
// The shared matching lives in person-name-matching.ts since the eighth round.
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
  deedStatesMarriage,
  marriedNameAttestedByIdDocument,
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
  type SubmissionExtraction,
  type SubmissionHolder,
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

describe("coupleAmongHolders: the screen first", () => {
  it("⚠⚠ the screen's couple, written with the words in reverse order, is recognised (screen origin)", () => {
    const c = coupleAmongHolders([HUGO, ANTOINETTE], {
      coupleDeLEcran: { premier: "BRUNET Hugo", second: "LAMBERT Antoinette" },
      nomConjointGp1: null,
      indexTitulaireGp1: 0,
    });
    expect(c).toEqual({ premier: 0, second: 1, origine: "ecran" });
  });

  it("the pair order is the screen's, not the deed's", () => {
    const c = coupleAmongHolders([HUGO, ANTOINETTE], {
      coupleDeLEcran: { premier: "Antoinette Louise LAMBERT", second: "Hugo Gilbert Fernand BRUNET" },
      indexTitulaireGp1: 0,
    });
    expect(c).toEqual({ premier: 1, second: 0, origine: "ecran" });
  });

  it("a screen name that designates no holder makes no couple through the screen", () => {
    const c = coupleAmongHolders([ROZE, GOURDON], {
      coupleDeLEcran: { premier: "Fabrice ROZE", second: "Jeanne MARTIN" },
      indexTitulaireGp1: 0,
    });
    expect(c).toBeNull();
  });

  it("⚠ the same holder on both sides is not a couple", () => {
    const c = coupleAmongHolders([HUGO, ANTOINETTE], {
      coupleDeLEcran: { premier: "Hugo BRUNET", second: "BRUNET Hugo Gilbert" },
      indexTitulaireGp1: 0,
    });
    expect(c).toBeNull();
  });
});

describe("coupleAmongHolders: GP1 next", () => {
  it("the GP1 spouse who is another principal makes the couple: GP1 holder then designated (gp1 origin)", () => {
    // Case 6836: GP1 holds the civil status of Lan XU (holder no. 1 of the deed) and
    // says « conjoint : CHEN HAO », who is holder no. 0.
    const c = coupleAmongHolders(
      [
        { prenom: "Hao", nom: "CHEN" },
        { prenom: "Lan", nom: "XU" },
      ],
      { nomConjointGp1: "CHEN HAO", indexTitulaireGp1: 1 }
    );
    expect(c).toEqual({ premier: 1, second: 0, origine: "gp1" });
  });

  it("⚠ a GP1 spouse who is NOT a principal makes no couple (6273, Amar HAMIDI)", () => {
    const c = coupleAmongHolders([{ prenom: "Samira", nom: "HADDOUCHE" }], {
      nomConjointGp1: "Mr Amar HAMIDI",
      indexTitulaireGp1: 0,
    });
    expect(c).toBeNull();
  });

  it("⚠ the GP1 spouse who designates the holder themselves makes no couple", () => {
    const c = coupleAmongHolders(
      [
        { prenom: "Hao", nom: "CHEN" },
        { prenom: "Lan", nom: "XU" },
      ],
      {
        nomConjointGp1: "CHEN HAO",
        indexTitulaireGp1: 0,
      }
    );
    expect(c).toBeNull();
  });
});

describe("coupleAmongHolders: the names last", () => {
  it("⚠⚠ 6587: Madame bears Monsieur's name as her married name (deed origin)", () => {
    const c = coupleAmongHolders([HUGO, { ...ANTOINETTE, nomUsage: "BRUNET" }], {
      nomConjointGp1: null,
      indexTitulaireGp1: 0,
    });
    // The pair is [the one bearing the married name, the one whose name it is].
    expect(c).toEqual({ premier: 1, second: 0, origine: "acte" });
  });

  it("⚠ a company never enters a couple", () => {
    const c = coupleAmongHolders(
      [
        { raisonSociale: "SCI BRUNET", nom: "BRUNET" },
        { ...ANTOINETTE, nomUsage: "BRUNET" },
      ],
      { indexTitulaireGp1: 0 }
    );
    expect(c).toBeNull();
    // Nor through the screen.
    const byScreen = coupleAmongHolders(
      [
        { raisonSociale: "SCI HDV", prenom: null, nom: null },
        { prenom: "Delphine", nom: "DE LA" },
      ],
      { coupleDeLEcran: { premier: "SCI HDV", second: "Delphine DE LA" }, indexTitulaireGp1: 0 }
    );
    expect(byScreen).toBeNull();
  });

  it("⚠⚠ 6520: two single people with no crossed married name are not a couple", () => {
    const c = coupleAmongHolders([ROZE, GOURDON], {
      coupleDeLEcran: null,
      nomConjointGp1: null,
      indexTitulaireGp1: 0,
    });
    expect(c).toBeNull();
  });

  it("⚠ a married name equal to one's own surname says nothing", () => {
    const c = coupleAmongHolders([{ ...HUGO, nomUsage: "BRUNET" }, ANTOINETTE], {
      indexTitulaireGp1: 0,
    });
    expect(c).toBeNull();
  });

  it("no holder, or only one: never a couple", () => {
    expect(coupleAmongHolders([], { indexTitulaireGp1: 0 })).toBeNull();
    expect(coupleAmongHolders([HUGO], { indexTitulaireGp1: 0 })).toBeNull();
  });
});

describe('⚠⚠ the deed prevails: a pair where one is called "célibataire" is not a couple', () => {
  it("by names: LEROY (married name PETIT) and PETIT, both single in the deed", () => {
    // The scenario of 15/09/2026: without this safeguard, a MARRIAGE was sent to
    // MyNotary between two people the deed calls single.
    const holders = [
      { prenom: "Anne Marie", nom: "LEROY", nomUsage: "PETIT", statutMatrimonial: "Célibataire" },
      { prenom: "Jean", nom: "PETIT", statutMatrimonial: "Célibataire" },
    ];
    const r = coupleAmongHoldersWithReason(holders, { indexTitulaireGp1: 0 });
    expect(r.couple).toBeNull();
    expect(r.ecarte).toEqual({
      premier: 0,
      second: 1,
      origine: "acte",
      nonMariesSelonLActe: [
        { index: 0, enonce: "Célibataire" },
        { index: 1, enonce: "Célibataire" },
      ],
      nonMarieSelonGp1: null,
      sansSourceQuiDitLeMariage: true,
      gp1MarieSansConjoint: null,
      conjointGp1Autre: null,
      acteNommeUnAutreEpoux: null,
      regimesDifferents: null,
    });
    expect(coupleAmongHolders(holders, { indexTitulaireGp1: 0 })).toBeNull();
  });

  it("by the screen: only one of the two called single is enough, and it is named", () => {
    const r = coupleAmongHoldersWithReason([{ ...HUGO, statutMatrimonial: "Célibataire" }, ANTOINETTE], {
      coupleDeLEcran: { premier: "Hugo BRUNET", second: "Antoinette LAMBERT" },
      indexTitulaireGp1: 0,
    });
    expect(r.couple).toBeNull();
    expect(r.ecarte).toEqual({
      premier: 0,
      second: 1,
      origine: "ecran",
      nonMariesSelonLActe: [{ index: 0, enonce: "Célibataire" }],
      nonMarieSelonGp1: null,
      sansSourceQuiDitLeMariage: false,
      gp1MarieSansConjoint: null,
      conjointGp1Autre: null,
      acteNommeUnAutreEpoux: null,
      regimesDifferents: null,
    });
  });

  it("by GP1: the named spouse who is another principal, called single in the deed", () => {
    const r = coupleAmongHoldersWithReason(
      [
        { prenom: "Hao", nom: "CHEN", statutMatrimonial: "Célibataire" },
        { prenom: "Lan", nom: "XU" },
      ],
      { nomConjointGp1: "CHEN HAO", indexTitulaireGp1: 1 }
    );
    expect(r.couple).toBeNull();
    expect(r.ecarte?.origine).toBe("gp1");
    expect(r.ecarte?.nonMariesSelonLActe).toEqual([{ index: 0, enonce: "Célibataire" }]);
  });

  it("the real 6587 is untouched: Hugo is silent in the deed, Antoinette « Mariée »", () => {
    const r = coupleAmongHoldersWithReason(
      [
        { prenom: "Hugo Gilbert Fernand", nom: "BRUNET" },
        { ...ANTOINETTE, nomUsage: "BRUNET" },
      ],
      { indexTitulaireGp1: 0 }
    );
    expect(r.couple).toEqual({ premier: 1, second: 0, origine: "acte" });
    expect(r.ecarte).toBeNull();
    expect(r.ambigu).toBeNull();
  });
});

describe("⚠⚠ EIGHTH ROUND: a widow, a divorcee, a PACS partner enter no couple (the deed prevails)", () => {
  // The ordinary inheritance case: the mother, a widow, bears the name of her
  // late husband, which is also her son's, her co-owner in indivision. Until
  // the evening of 15/09/2026, the safeguard only knew « célibataire »: she
  // was sent « mariée à Paul MARTIN », a mother → son MARRIAGE went to the
  // notary, and if GP1 said « Veuve » the step ordered GP1 to be corrected.
  const MOTHER = {
    prenom: "Marie",
    nom: "DUPONT",
    nomUsage: "MARTIN",
    statutMatrimonial: "Veuve de Monsieur Jean MARTIN, non remariée",
  };
  const SON = { prenom: "Paul", nom: "MARTIN" };

  it("by names: the widow (married name MARTIN) and her son Paul MARTIN, deed silent on the son", () => {
    const r = coupleAmongHoldersWithReason([MOTHER, SON], { indexTitulaireGp1: 0 });
    expect(r.couple).toBeNull();
    expect(r.ecarte).toEqual({
      premier: 0,
      second: 1,
      origine: "acte",
      nonMariesSelonLActe: [{ index: 0, enonce: "Veuve de Monsieur Jean MARTIN, non remariée" }],
      nonMarieSelonGp1: null,
      sansSourceQuiDitLeMariage: true,
      gp1MarieSansConjoint: null,
      conjointGp1Autre: null,
      acteNommeUnAutreEpoux: null,
      regimesDifferents: null,
    });
  });

  it("by the screen and by GP1: the same pair is set aside, the deed's statement is returned", () => {
    const screen = coupleAmongHoldersWithReason([MOTHER, SON], {
      coupleDeLEcran: { premier: "Marie DUPONT", second: "Paul MARTIN" },
      indexTitulaireGp1: 0,
    });
    expect(screen.couple).toBeNull();
    expect(screen.ecarte?.origine).toBe("ecran");
    expect(screen.ecarte?.nonMariesSelonLActe[0]?.enonce).toContain("Veuve");
    const gp1 = coupleAmongHoldersWithReason([MOTHER, SON], { nomConjointGp1: "Paul MARTIN", indexTitulaireGp1: 0 });
    expect(gp1.couple).toBeNull();
    expect(gp1.ecarte?.origine).toBe("gp1");
  });

  it("a divorcee (married name kept) and her daughter married to a third party; a PACS partner and her brother", () => {
    const divorced = coupleAmongHoldersWithReason(
      [
        { prenom: "Anne", nom: "LEROY", nomUsage: "PETIT", statutMatrimonial: "Divorcée" },
        { prenom: "Julie", nom: "PETIT", statutMatrimonial: "Mariée sous le régime de la séparation de biens" },
      ],
      { indexTitulaireGp1: 0 }
    );
    expect(divorced.couple).toBeNull();
    expect(divorced.ecarte?.nonMariesSelonLActe).toEqual([{ index: 0, enonce: "Divorcée" }]);
    const civilUnion = coupleAmongHoldersWithReason(
      [
        { prenom: "Claire", nom: "ROUX", nomUsage: "BLANC", statutMatrimonial: "Pacsée" },
        { prenom: "Marc", nom: "BLANC" },
      ],
      { coupleDeLEcran: { premier: "Claire ROUX", second: "Marc BLANC" }, indexTitulaireGp1: 0 }
    );
    expect(civilUnion.couple).toBeNull();
    expect(civilUnion.ecarte?.nonMariesSelonLActe).toEqual([{ index: 0, enonce: "Pacsée" }]);
  });

  it("the widow's record is sent with the deed's status, never « mariée » to her son (domain belt)", () => {
    // Even if a couple were forced onto it, `submissionPersonRecord` follows the deed.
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
  // The ordinary inheritance case, the deed SILENT (the reader often keeps
  // the silent form): the mother « Marie DUPONT », known to GP1 under the name of
  // her late husband « Marie MARTIN » (status « Veuve »), in indivision with
  // her son Paul MARTIN. The eighth round only knew the status from the
  // DEED: rule 32 inferred the married name MARTIN, the names made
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

  it("⚠⚠ REVIEW 9 PROBE: the mother silent in the deed, « Veuve » in GP1, is not married to her son; her record is sent WITHOUT a status (decision 16 a: GP1 alone sends nothing), said, one action", () => {
    const d = submissionHolders({ detenteurs: [MOTHER, SON] }, GP1_WIDOW);
    // Rule 32 does recognise « Marie MARTIN » as Marie DUPONT (married name
    // MARTIN: a widow bears her husband's name): she is not a third
    // principal. But that married name does not make a marriage.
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
    // ⚠⚠ AND THE INFERRED MARRIED NAME (« MARTIN », the son's name) IS NOT SENT
    // AS A MARITAL NAME (review of 21/09/2026, round 2): no source
    // establishes the marriage, the field stays empty and that is said, one action.
    expect(f.fiche.informations_personnelles_nom_usage).toBeUndefined();
    const usageName = f.reserves.find((x) => x.sujet === "nom-usage-non-pose");
    expect(usageName?.texte).toBe(
      "GP1 connaît Marie DUPONT sous le nom « MARTIN » (le nom d'un autre mandant, tenu pour son nom d'usage), mais aucune source n'établit le mariage : le nom d'usage (nom marital) n'est pas posé sur sa fiche, à confirmer pièce ouverte puis à renseigner chez MyNotary."
    );
    expect(recordNeedsAction([{ sujet: "nom-usage-non-pose" }])).toBe(true);
  });

  describe("⚠⚠ REVIEW OF 21/09/2026 (round 2): a married name INFERRED from GP1 only leaves as married name if a source establishes the marriage", () => {
    const base = { nombreDeDetenteurs: 2, coordonnees: null, autresDetenteurs: [SON] };
    const ext = { acte: { detenteurs: [MOTHER, SON] } } satisfies SubmissionExtraction;

    it("the mother is flagged « déduit » by submissionHolders (co-lessor and GP1 owner); a married name READ in the deed is not", () => {
      const d = submissionHolders({ detenteurs: [MOTHER, SON] }, GP1_WIDOW);
      expect(d.detenteurs[0]).toMatchObject({ nomUsage: "MARTIN", __nomUsageDeduit: true });
      expect(d.detenteurs[1]?.__nomUsageDeduit).toBeUndefined();
      // The GP1 owner itself (« Marie MARTIN » as lessor, not as co-lessor).
      const byLandlord = submissionHolders(
        { detenteurs: [MOTHER, SON] },
        { bailleurPrenom: "Marie", bailleurNom: "MARTIN", coBailleurs: [] }
      );
      expect(byLandlord.detenteurs[0]).toMatchObject({ nomUsage: "MARTIN", __nomUsageDeduit: true });
      // Written in the deed: nothing is inferred, nothing is flagged.
      const written = submissionHolders({ detenteurs: [{ ...MOTHER, nomUsage: "MARTIN" }, SON] }, GP1_WIDOW);
      expect(written.detenteurs[0]?.nomUsage).toBe("MARTIN");
      expect(written.detenteurs[0]?.__nomUsageDeduit).toBeUndefined();
    });

    it("GP1 « Marié(e) » WITHOUT a named spouse (the review probe): couple set aside, married name NOT set, said; GP1 « Veuve »: same", () => {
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

    it("the couple KEPT (the deed says the mother is married, the son is the other spouse): the inferred married name is sent, with no caveat", () => {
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

    it("GP1 « Marié(e) » TO A NAMED SPOUSE bearing that name (kept 2): the inferred married name is sent; named under ANOTHER name: not set, said", () => {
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

    it("a READ married name (deed or card) is always sent: the rule only affects the inference", () => {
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

  it("GP1 silent too: no source states the marriage, the pair by names is set aside and said (sansSource), the record is sent without civil status", () => {
    const gp1 = { ...GP1_WIDOW, situationFamiliale: null };
    const d = submissionHolders({ detenteurs: [MOTHER, SON] }, gp1);
    const r = submissionCouple({ acte: { detenteurs: [MOTHER, SON] } }, d.detenteurs, gp1, undefined);
    expect(r.couple).toBeNull();
    expect(r.ecarte).toMatchObject({ origine: "acte", nonMarieSelonGp1: null, sansSourceQuiDitLeMariage: true });
  });

  it("⚠⚠ the record belt: a couple forced through with the deed silent and GP1 « Veuve » is sent widowed, never married to the son", () => {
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

  it("what STATES the marriage: the deed status (« Mariée », a named regime), GP1 « Marié(e) » for the sure holder, a « ép. » document", () => {
    expect(deedStatesMarriage("Mariée")).toBe(true);
    expect(deedStatesMarriage("épouse de Monsieur Jean MARTIN")).toBe(true);
    // A named matrimonial regime only exists within a marriage (6141, 6312, 6836).
    expect(deedStatesMarriage("communauté de biens réduite aux acquêts")).toBe(true);
    expect(deedStatesMarriage("Marié sous le régime légal suisse de la participation aux acquêts")).toBe(true);
    expect(deedStatesMarriage("Célibataire")).toBe(false);
    expect(deedStatesMarriage("Veuve de Monsieur Jean MARTIN, non remariée")).toBe(false);
    expect(deedStatesMarriage(null)).toBe(false);
    expect(deedStatesMarriage("")).toBe(false);
    // ⚠⚠ By names, with GP1 « Marié(e) » WITHOUT a named spouse for the one who
    // bears the married name: NOT corroborated (decision 16 a, review of 21/09/2026:
    // « seul GP1 « Marié(e) » AVEC un conjoint NOMMÉ reste une source »). The
    // two elements of the marriage (the married name inferred from GP1, the status)
    // came from GP1 alone: the mother was sent married to her son. The pair is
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
    // GP1 « Marié(e) » AND the named spouse is the other member: corroborated
    // (the GP1 path finds it first, `origine: "gp1"`).
    const byGp1WithSpouse = coupleAmongHoldersWithReason([{ ...MOTHER, nomUsage: "MARTIN" }, SON], {
      indexTitulaireGp1: 0,
      situationGp1: "Marié(e)",
      nomConjointGp1: "Paul MARTIN",
    });
    expect(byGp1WithSpouse.couple).toEqual({ premier: 0, second: 1, origine: "gp1" });
    // The same GP1 « Marié(e) » on the OTHER one (the son as holder) says nothing about the mother.
    const onOther = coupleAmongHoldersWithReason([{ ...MOTHER, nomUsage: "MARTIN" }, SON], {
      indexTitulaireGp1: 1,
      situationGp1: "Marié(e)",
    });
    expect(onOther.couple).toBeNull();
    expect(onOther.ecarte?.sansSourceQuiDitLeMariage).toBe(true);
    // (It is not the bearer of the married name whom GP1 calls married: nothing to say from GP1 for the mother.)
    expect(onOther.ecarte?.gp1MarieSansConjoint).toBeNull();
    // A document saying « ép. MARTIN »: corroborated.
    const byIdDocument = coupleAmongHoldersWithReason([{ ...MOTHER, nomUsage: "MARTIN", mariageDitParUnePiece: true }, SON], {
      indexTitulaireGp1: 0,
    });
    expect(byIdDocument.couple).toEqual({ premier: 0, second: 1, origine: "acte" });
  });

  it("⚠ GP1 « Célibataire » neither sets aside nor corroborates: it is GP1's default value, wrong on 6587", () => {
    expect(gp1StatusRulesOutMarriage("Célibataire")).toBe(false);
    expect(gp1StatusRulesOutMarriage("Veuve")).toBe(true);
    expect(gp1StatusRulesOutMarriage("Divorcé")).toBe(true);
    expect(gp1StatusRulesOutMarriage("Pacsé(e)")).toBe(true);
    expect(gp1StatusRulesOutMarriage("en instance de divorce")).toBe(true);
    expect(gp1StatusRulesOutMarriage("Marié(e)")).toBe(false);
    expect(gp1StatusRulesOutMarriage(null)).toBe(false);
    // The REAL 6587 (kept reading): Hugo silent in the deed, GP1 « Célibataire »
    // for him as owner, Antoinette « Mariée »; « Louise BRUNET » as
    // co-owner gives Antoinette the married name BRUNET: the couple
    // holds, corroborated by her own status.
    const gp1 = {
      bailleurPrenom: "Hugo",
      bailleurNom: "BRUNET",
      situationFamiliale: "Célibataire",
      nomConjoint: null,
      coBailleurs: [{ prenom: "Louise", nom: "BRUNET" }],
    };
    const deed = {
      detenteurs: [
        { prenom: "Hugo Gilbert Fernand", nom: "BRUNET" },
        { prenom: "Antoinette Louise", nom: "LAMBERT", statutMatrimonial: "Mariée" },
      ],
    };
    const d = submissionHolders(deed, gp1);
    const r = submissionCouple({ acte: deed }, d.detenteurs, gp1, undefined);
    expect(r.couple).toEqual({ premier: 1, second: 0, origine: "acte" });
    expect(r.ecarte).toBeNull();
    // GP1 « Célibataire » for the silent MOTHER (the probe case, with the
    // default value instead of « Veuve »): nothing is corroborated, nothing is
    // declared, and the pair is said to be « sans source » (not « écartée par GP1 »).
    const gp1Default = { ...GP1_WIDOW, situationFamiliale: "Célibataire" };
    const d2 = submissionHolders({ detenteurs: [MOTHER, SON] }, gp1Default);
    const r2 = submissionCouple({ acte: { detenteurs: [MOTHER, SON] } }, d2.detenteurs, gp1Default, undefined);
    expect(r2.couple).toBeNull();
    expect(r2.ecarte).toMatchObject({ nonMarieSelonGp1: null, sansSourceQuiDitLeMariage: true });
  });

  it("⚠⚠ TWELFTH ROUND, review 12 probe: the REMARRIED mother (GP1 « Marié(e) » to « Jean DURAND »), silent in the deed, is not married to her son by names", () => {
    // « Marie DUPONT », married name MARTIN (her first husband), in indivision
    // with her son Paul MARTIN; the deed is silent about her; GP1 calls her
    // « Marié(e) » and names her spouse « Jean DURAND » (remarried), who is not
    // a principal. Until the twelfth round, GP1 « Marié(e) » corroborated the
    // mother/son pair without looking at WHOM GP1 names: the mother's record
    // was sent married to her son, and a mother → son MARRIAGE went to the
    // notary (the source that « states the marriage » turned against what it says).
    const gp1 = { ...GP1_WIDOW, situationFamiliale: "Marié(e)", nomConjoint: "Jean DURAND" };
    const d = submissionHolders({ detenteurs: [MOTHER, SON] }, gp1);
    expect(d.detenteurs[0]?.nomUsage).toBe("MARTIN");
    const r = submissionCouple({ acte: { detenteurs: [MOTHER, SON] } }, d.detenteurs, gp1, undefined);
    expect(r.couple).toBeNull();
    expect(r.ambigu).toBeNull();
    expect(r.ecarte).toMatchObject({
      premier: 0,
      second: 1,
      origine: "acte",
      nonMariesSelonLActe: [],
      nonMarieSelonGp1: null,
      conjointGp1Autre: { index: 0, nom: "Jean DURAND" },
    });
    // Nor when the same pair comes from the screen (same computation).
    const byScreen = coupleAmongHoldersWithReason(r.detenteurs, {
      coupleDeLEcran: { premier: "Marie DUPONT", second: "Paul MARTIN" },
      lEcranAParle: true,
      indexTitulaireGp1: 0,
      situationGp1: "Marié(e)",
      nomConjointGp1: "Jean DURAND",
    });
    expect(byScreen.couple).toBeNull();
    expect(byScreen.ecarte?.conjointGp1Autre).toEqual({ index: 0, nom: "Jean DURAND", nommeAussiParLActe: false });
    // ⚠⚠ GP1 « Marié(e) » WITHOUT a named spouse: NO LONGER corroborates (decision
    // 16 a, review of 21/09/2026). The mother silent in the deed, known to GP1 under
    // her husband's name (inferred married name, rule 32) and « Marié(e) » with no
    // spouse, was sent married to her son: a marriage declared from GP1
    // alone. The pair is set aside as « sans source », the GP1 reason is returned.
    const withoutSpouse = { ...gp1, nomConjoint: null };
    const r2 = submissionCouple(
      { acte: { detenteurs: [MOTHER, SON] } },
      submissionHolders({ detenteurs: [MOTHER, SON] }, withoutSpouse).detenteurs,
      withoutSpouse,
      undefined
    );
    expect(r2.couple).toBeNull();
    expect(r2.ecarte).toMatchObject({
      premier: 0,
      second: 1,
      origine: "acte",
      sansSourceQuiDitLeMariage: true,
      gp1MarieSansConjoint: { index: 0, enonce: "Marié(e)" },
      conjointGp1Autre: null,
      nonMarieSelonGp1: null,
    });
    // GP1 names the son himself as spouse: corroborated (the named spouse
    // IS the other member).
    const namesSon = { ...gp1, nomConjoint: "Paul MARTIN" };
    const r3 = submissionCouple(
      { acte: { detenteurs: [MOTHER, SON] } },
      submissionHolders({ detenteurs: [MOTHER, SON] }, namesSon).detenteurs,
      namesSon,
      undefined
    );
    expect(r3.couple).toEqual({ premier: 0, second: 1, origine: "gp1" });
    expect(r3.ecarte).toBeNull();
    // The DEED itself names the son as spouse (« épouse en secondes noces de
    // Monsieur Paul MARTIN »): the deed prevails over GP1's spouse, the
    // declaration is kept and GP1 is flagged for checking (see the service).
    const MOTHER_WIFE = {
      ...MOTHER,
      statutMatrimonial: "Veuve en premières noces de Monsieur Jean DUPUIS, épouse en secondes noces de Monsieur Paul MARTIN",
    };
    const r4 = submissionCouple(
      { acte: { detenteurs: [MOTHER_WIFE, SON] } },
      submissionHolders({ detenteurs: [MOTHER_WIFE, SON] }, gp1).detenteurs,
      gp1,
      undefined
    );
    expect(r4.couple).toEqual({ premier: 0, second: 1, origine: "acte" });
    // The real 6836 is untouched: GP1 names « CHEN HAO », the other principal.
    const gp6836 = {
      bailleurPrenom: "Lan",
      bailleurNom: "XU",
      situationFamiliale: "Marié(e)",
      nomConjoint: "CHEN HAO",
      coBailleurs: [{ prenom: "Hao", nom: "CHEN" }],
    };
    const deed6836 = {
      detenteurs: [
        { prenom: "Hao", nom: "CHEN", statutMatrimonial: "Marié sous le régime légal suisse de la participation aux acquêts" },
        { prenom: "Lan", nom: "XU" },
      ],
    };
    const r5 = submissionCouple({ acte: deed6836 }, submissionHolders(deed6836, gp6836).detenteurs, gp6836, undefined);
    expect(r5.couple).toEqual({ premier: 1, second: 0, origine: "gp1" });
    expect(r5.ecarte).toBeNull();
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
    // Never both at once: a statement that states the marriage is not a
    // statement that rules out the marriage.
    for (const e of statements) expect(deedStatesMarriage(e) && notMarriedPerDeed(e)).toBe(false);
    expect(deedStatesMarriage(statements[0])).toBe(true);
    expect(notMarriedPerDeed(statements[0])).toBe(false);
    expect(deedStatesMarriage(statements[1])).toBe(true);
    expect(notMarriedPerDeed(statements[1])).toBe(false);
    expect(deedStatesMarriage(statements[2])).toBe(true);
    expect(notMarriedPerDeed(statements[3])).toBe(true);
    expect(notMarriedPerDeed(statements[4])).toBe(true);
    // A widow whose deed recalls the regime of her past marriage: the deed
    // prevails (widow), the named regime does NOT state an ongoing marriage.
    expect(notMarriedPerDeed(statements[5])).toBe(true);
    expect(deedStatesMarriage(statements[5])).toBe(false);
    // The remarried woman and her second husband as co-principal: the couple holds, by
    // names as by GP1, and « Situation maritale » no longer says « ce lien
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

  it("⚠⚠ THIRTEENTH ROUND, review 13 probe 1: the deed says the mother is married TO SOMEONE ELSE (« Mariée à Monsieur Jean MARTIN … »), she is not married to her son by names", () => {
    // Until then `ditMarie` settled for « the deed says married » without looking at
    // WHOM the deed names: without GP1 (standalone flow) or with a GP1 without
    // a named spouse, a mother → son MARRIAGE went to the notary, both
    // records « marie » to each other, and the mother's regime on the link's data
    // record.
    // (The married name MARTIN written by the deed, as in the probe: without GP1,
    // nothing would infer it.)
    const MOTHER_MARRIED = {
      ...MOTHER,
      nomUsage: "MARTIN",
      statutMatrimonial: "Mariée à Monsieur Jean MARTIN sous le régime de la communauté légale",
    };
    const deed = { detenteurs: [MOTHER_MARRIED, SON] };
    for (const gp1 of [
      null,
      { situationFamiliale: "Marié(e)", nomConjoint: "", bailleurPrenom: "Marie", bailleurNom: "MARTIN" },
    ]) {
      const r = submissionCouple({ acte: deed }, submissionHolders(deed, gp1).detenteurs, gp1, undefined);
      expect(r.couple).toBeNull();
      expect(r.ambigu).toBeNull();
      expect(r.ecarte).toMatchObject({
        premier: 0,
        second: 1,
        origine: "acte",
        nonMariesSelonLActe: [],
        acteNommeUnAutreEpoux: { index: 0, enonce: MOTHER_MARRIED.statutMatrimonial },
        regimesDifferents: null,
      });
    }
    // Through the screen too (whatever its origin, the deed prevails).
    const byScreen = coupleAmongHoldersWithReason([MOTHER_MARRIED, SON], {
      coupleDeLEcran: { premier: "Marie DUPONT", second: "Paul MARTIN" },
      lEcranAParle: true,
      indexTitulaireGp1: 0,
    });
    expect(byScreen.couple).toBeNull();
    expect(byScreen.ecarte?.acteNommeUnAutreEpoux).toEqual({ index: 0, enonce: MOTHER_MARRIED.statutMatrimonial });
    // GP1 names the SAME third party as the deed (« Jean MARTIN »): the pair is
    // set aside, and the non-principal spouse IS DECLARED (both sources
    // agree): `nommeAussiParLActe`.
    const gp1Jean = {
      situationFamiliale: "Marié(e)",
      nomConjoint: "Jean MARTIN",
      bailleurPrenom: "Marie",
      bailleurNom: "MARTIN",
    };
    const r3 = submissionCouple({ acte: deed }, submissionHolders(deed, gp1Jean).detenteurs, gp1Jean, undefined);
    expect(r3.couple).toBeNull();
    expect(r3.ecarte?.conjointGp1Autre).toEqual({ index: 0, nom: "Jean MARTIN", nommeAussiParLActe: true });
    expect(
      nonPrincipalSpouseToDeclare(r3, gp1Jean, [MOTHER_MARRIED, SON], { titulaire: MOTHER_MARRIED, titulaireSur: true })
    ).toEqual({
      declare: true,
      conjointGp1Autre: null,
    });
    // GP1 names ANOTHER third party than the deed (« Jean DURAND »): nothing is declared, and the reason is returned for the check caveat.
    const gp1Durand = { ...gp1Jean, nomConjoint: "Jean DURAND" };
    const r4 = submissionCouple({ acte: deed }, submissionHolders(deed, gp1Durand).detenteurs, gp1Durand, undefined);
    expect(
      nonPrincipalSpouseToDeclare(r4, gp1Durand, [MOTHER_MARRIED, SON], { titulaire: MOTHER_MARRIED, titulaireSur: true })
    ).toEqual({
      declare: false,
      conjointGp1Autre: { index: 0, nom: "Jean DURAND", nommeAussiParLActe: false },
    });
    // The deed names the SON himself (« Mariée à Monsieur Paul MARTIN »): the
    // pair holds (it is the other member that the deed names).
    const MOTHER_PAUL = {
      ...MOTHER,
      nomUsage: "MARTIN",
      statutMatrimonial: "Mariée à Monsieur Paul MARTIN sous le régime de la communauté légale",
    };
    const r5 = submissionCouple({ acte: { detenteurs: [MOTHER_PAUL, SON] } }, [MOTHER_PAUL, SON], null, undefined);
    expect(r5.couple).toEqual({ premier: 0, second: 1, origine: "acte" });
    // The « the statement names a spouse » reader: a title or « époux de », never a town nor « à défaut de contrat ».
    expect(statementNamesASpouse("Mariée à Monsieur Jean MARTIN")).toBe(true);
    expect(statementNamesASpouse("épouse de Jean MARTIN")).toBe(true);
    expect(statementNamesASpouse("époux de Madame Elena MASSOT-MASSOT")).toBe(true);
    expect(statementNamesASpouse("Mariée sous le régime de la communauté légale")).toBe(false);
    expect(statementNamesASpouse("Mariés à PARIS le 9 juin 1984, à défaut de contrat")).toBe(false);
    expect(statementNamesASpouse("épouse de nationalité française")).toBe(false);
    expect(statementNamesASpouse(null)).toBe(false);
  });

  it("⚠⚠ THIRTEENTH ROUND, review 13 probe 2: two DIFFERENT regimes stated by the deed (each married on their own side) do not make a couple", () => {
    const MOTHER_COMMUNITY = {
      ...MOTHER,
      nomUsage: "MARTIN",
      statutMatrimonial: "Mariée sous le régime de la communauté légale",
    };
    const SON_SEPARATION = { ...SON, statutMatrimonial: "Marié sous le régime de la séparation de biens" };
    const deed = { detenteurs: [MOTHER_COMMUNITY, SON_SEPARATION] };
    for (const gp1 of [
      null,
      { situationFamiliale: "Marié(e)", nomConjoint: "", bailleurPrenom: "Marie", bailleurNom: "MARTIN" },
    ]) {
      const r = submissionCouple({ acte: deed }, submissionHolders(deed, gp1).detenteurs, gp1, undefined);
      expect(r.couple).toBeNull();
      expect(r.ecarte).toMatchObject({
        premier: 0,
        second: 1,
        origine: "acte",
        acteNommeUnAutreEpoux: null,
        regimesDifferents: { premier: "régime de la communauté légale", second: "régime de la séparation de biens" },
      });
    }
    // The SAME regime written two ways (« communauté légale » / « communauté
    // de biens réduite aux acquêts »: the same broad family, art. 1400) stays
    // a couple; a regime on only one of the two as well.
    const SON_ACQUESTS = { ...SON, statutMatrimonial: "Marié sous le régime de la communauté de biens réduite aux acquêts" };
    expect(
      submissionCouple(
        { acte: { detenteurs: [MOTHER_COMMUNITY, SON_ACQUESTS] } },
        [MOTHER_COMMUNITY, SON_ACQUESTS],
        null,
        undefined
      ).couple
    ).toEqual({
      premier: 0,
      second: 1,
      origine: "acte",
    });
    expect(
      submissionCouple({ acte: { detenteurs: [MOTHER_COMMUNITY, SON] } }, [MOTHER_COMMUNITY, SON], null, undefined).couple
    ).toEqual({
      premier: 0,
      second: 1,
      origine: "acte",
    });
    // A foreign law against a French regime: two regimes.
    const SON_SWISS = { ...SON, statutMatrimonial: "Marié sous le régime légal suisse de la participation aux acquêts" };
    expect(
      submissionCouple({ acte: { detenteurs: [MOTHER_COMMUNITY, SON_SWISS] } }, [MOTHER_COMMUNITY, SON_SWISS], null, undefined)
        .ecarte?.regimesDifferents
    ).toEqual({
      premier: "régime de la communauté légale",
      second: "régime légal suisse de la participation aux acquêts",
    });
    // The real couples of the portfolio keep their couple (same regime, no spouse named).
    const GAO = { prenom: "Weimin", nom: "GAO", statutMatrimonial: "communauté de biens réduite aux acquêts" };
    const HU = {
      prenom: "Ying Xi Elise",
      nom: "HU",
      nomUsage: "GAO",
      statutMatrimonial: "communauté de biens réduite aux acquêts",
    };
    expect(submissionCouple({ acte: { detenteurs: [HU, GAO] } }, [HU, GAO], null, undefined).couple).toEqual({
      premier: 0,
      second: 1,
      origine: "acte",
    });
  });

  it("⚠⚠ TWELFTH ROUND: the « ép. » mention of a document is read by the SINGLE splitter (mentionDUsage), however it is written", () => {
    expect(marriedNameAttestedByIdDocument({ nom: "HADDOUCHE ép. HAMIDI" })).toBe("HAMIDI");
    expect(marriedNameAttestedByIdDocument({ nom: "HADDOUCHE EP HAMIDI" })).toBe("HAMIDI");
    expect(marriedNameAttestedByIdDocument({ nom: "HADDOUCHE épouse HAMIDI" })).toBe("HAMIDI");
    expect(marriedNameAttestedByIdDocument({ nomUsage: "ép. GAO" })).toBe("GAO");
    expect(marriedNameAttestedByIdDocument({ resume: "CNI française BONNET ép. BOISSONNADE Nadine, née 1964" })).toBe(
      "BOISSONNADE"
    );
    // « née le … » before « ép. » in a summary: the attesting mention is found anyway.
    expect(marriedNameAttestedByIdDocument({ resume: "BONNET Nadine née le 01/01/1964, ép. BOISSONNADE" })).toBe("BOISSONNADE");
    // « veuve », « née » do not attest a marriage; neither does a bare field.
    expect(marriedNameAttestedByIdDocument({ nom: "MARTIN veuve DUPONT" })).toBeNull();
    expect(marriedNameAttestedByIdDocument({ nom: "DURAND née PETIT" })).toBeNull();
    expect(marriedNameAttestedByIdDocument({ nomUsage: "BOISSONNADE" })).toBeNull();
    // The same splitting as the record: what the card attests for the couple
    // is what the record writes as the usage name.
    expect(usageNameFromNameLabel("HADDOUCHE ép. HAMIDI")).toBe(marriedNameAttestedByIdDocument({ nom: "HADDOUCHE ép. HAMIDI" }));
  });

  it("⚠⚠ the real 6718: the card « BONNET ép. BOISSONNADE » (the reading summary) gives the usage name AND states the marriage, the deed silent", () => {
    // The kept reading stores the usage name without its mention in the field
    // (« BOISSONNADE »); only the summary line keeps it.
    const idCard = {
      nom: "BONNET",
      nomNaissance: "BONNET",
      nomUsage: "BOISSONNADE",
      prenoms: "Nadine",
      dateNaissance: "1964-04-18",
      resume:
        "CNI française BONNET ép. BOISSONNADE Nadine, née 1964 à Poitiers, française, délivrée 2021, valide jusqu'au 2031-06-08",
    };
    expect(marriedNameAttestedByIdDocument(idCard)).toBe("BOISSONNADE");
    // A bare field attests nothing (« veuve » or « ép. », we cannot tell).
    expect(
      marriedNameAttestedByIdDocument({ nom: "KEO", nomUsage: "FAURE", resume: "CNI française KEO Sophea, née 1986" })
    ).toBeNull();
    // « veuve X » and « née X » do not attest a current marriage.
    expect(marriedNameAttestedByIdDocument({ nom: "DUPONT veuve MARTIN" })).toBeNull();
    expect(marriedNameAttestedByIdDocument({ nom: "DURAND née PETIT" })).toBeNull();
    expect(marriedNameAttestedByIdDocument({ nom: "HADDOUCHE ép. HAMIDI" })).toBe("HAMIDI");
    expect(marriedNameAttestedByIdDocument({ nomUsage: "ép. GAO" })).toBe("GAO");
    expect(marriedNameAttestedByIdDocument(null)).toBeNull();
    const deed = {
      detenteurs: [
        { prenom: "Laurent Maurice Georges", nom: "BOISSONNADE" },
        { prenom: "Nadine", nom: "BONNET" },
      ],
    };
    const gp1 = {
      bailleurPrenom: "Laurent",
      bailleurNom: "BOISSONNADE",
      situationFamiliale: null,
      nomConjoint: null,
      coBailleurs: [{ prenom: "Nadine", nom: "BONNET" }],
    };
    const d = submissionHolders(deed, gp1);
    // Neither the deed nor GP1 gives the usage name: the document does.
    expect(d.detenteurs[1]?.nomUsage ?? null).toBeNull();
    const r = submissionCouple(
      { acte: deed, cnis: [idCard, { nom: "BOISSONNADE", prenoms: "Laurent Maurice Georges" }] },
      d.detenteurs,
      gp1,
      undefined
    );
    expect(r.detenteurs[1]).toMatchObject({ nomUsage: "BOISSONNADE", mariageDitParUnePiece: true });
    expect(r.couple).toEqual({ premier: 1, second: 0, origine: "acte" });
    // Without the summary line (the mention lost), the bare FIELD still gives the
    // candidate name (tenth round: the screen reader), but nothing states the
    // marriage: the pair is set aside AND reported « sans source », never hidden.
    const withoutMention = { ...idCard, resume: "CNI française BONNET Nadine" };
    const r2 = submissionCouple({ acte: deed, cnis: [withoutMention] }, d.detenteurs, gp1, undefined);
    expect(r2.couple).toBeNull();
    expect(r2.ecarte).toMatchObject({ premier: 1, second: 0, origine: "acte", sansSourceQuiDitLeMariage: true });
    expect(r2.detenteurs[1]).toMatchObject({ nomUsage: "BOISSONNADE" });
    expect(r2.detenteurs[1]?.mariageDitParUnePiece).toBeUndefined();
  });

  it("⚠⚠ ONE SINGLE COMPUTATION: the screen has spoken (links present), its path alone counts; without a screen, the GP1 and name paths chain", () => {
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
    // null), but the paths replay TO REPORT (eleventh round): here they
    // would give a couple the screen did not carry, returned separately.
    const withoutCouple = submissionCouple({ acte: deed }, d, gp1, { couple: null });
    expect(withoutCouple.couple).toBeNull();
    expect(withoutCouple.ecarte).toBeNull();
    expect(withoutCouple.ecranSansPaire).toBeNull();
    expect(withoutCouple.nonTransporteParLEcran).toEqual({ premier: 1, second: 0, origine: "gp1" });
    // And when the paths SET ASIDE the pair (the mother « Veuve » in GP1, silent in
    // the deed, in joint ownership with her son), the screen carrying « aucun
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
    // The screen has spoken with names that designate nobody: reported, nothing else.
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

  it("⚠⚠ RULE 31 (the probe of review 9): a band copied with ONE wrong character (BRUNEM) does not accuse a card the deed confirms", () => {
    const l1 = "IDFRABRUNEM<<<<<<<<<<<<<<<<<<<<<<<<<";
    const l2 = "1234567890123HUGO<<GILBERT<<<<<<7101015M6";
    const idCard = { nom: "BRUNET", prenoms: "Hugo, Gilbert", dateNaissance: "1953-02-11", mrz: `${l1}\n${l2}` };
    const r = principalReliableIdentity(
      [idCard],
      { prenom: "Hugo Gilbert", nom: "BRUNET" },
      {
        nombreDeDetenteurs: 2,
        cniDuDossier: null,
        nomFaitFoi: true,
        autresDetenteurs: [{ prenom: "Antoinette", nom: "LAMBERT" }],
      }
    );
    // The card keeps the upper hand, its first names too.
    expect(r.pourLaFiche?.nom).toBe("BRUNET");
    expect(r.pourLaFiche?.prenoms).toBe("Hugo, Gilbert");
    // No « nom » reservation (the meaningless sentence « la carte porte BRUNET, l'acte
    // dit BRUNET : le nom de l'acte est parti »), no doubtful document: the
    // band copy is named, and it alone.
    expect(r.reserves.filter((x) => x.sujet === "nom")).toEqual([]);
    expect(r.reserves.filter((x) => x.sujet === "piece")).toEqual([]);
    const mrz = r.reserves.find((x) => x.sujet === "bande");
    expect(mrz?.texte).toContain("BRUNEM");
    expect(mrz?.texte).toContain("la pièce n'est pas en cause");
    expect(mrz?.texte).not.toContain("à ouvrir");
    // 6141 is handled as before: the card « YING XI » does NOT bear the
    // deed name, the deed name goes out and the card must be opened.
    const yingXi = {
      nom: "YING XI",
      prenoms: "Elise",
      mrz: "IDFRAHU<<YING<XI<ELISE<<<<<<<<<<<<<<<\n0000000000000000000000000000000000000",
    };
    const r2 = principalReliableIdentity(
      [yingXi],
      { prenom: "Ying Xi Elise", nom: "HU" },
      { nombreDeDetenteurs: 1, cniDuDossier: yingXi, nomFaitFoi: true }
    );
    expect(r2.pourLaFiche?.nom).toBe("HU");
    expect(r2.reserves.some((x) => x.sujet === "nom")).toBe(true);
  });
});

describe("⚠⚠ EIGHTH ROUND: namesake father and son, the shared pairing (word for word, else a single one, else ambiguous)", () => {
  const FATHER = { prenom: "Jean Pierre", nom: "MARTIN", statutMatrimonial: "Marié" };
  const SON = { prenom: "Pierre", nom: "MARTIN", statutMatrimonial: "Marié" };
  const WIFE = { prenom: "Marie", nom: "DUPONT", nomUsage: "MARTIN", statutMatrimonial: "Mariée" };

  it("via the screen: « Marie DUPONT » and « Pierre MARTIN » designate the wife and the SON (index 2), never the father", () => {
    // Until the evening of 15/09/2026, `memePersonne` with « le premier trouvé »
    // married Marie DUPONT to the father (index 0).
    const r = coupleAmongHoldersWithReason([FATHER, SON, WIFE], {
      coupleDeLEcran: { premier: "Marie DUPONT", second: "Pierre MARTIN" },
      indexTitulaireGp1: 2,
    });
    expect(r.couple).toEqual({ premier: 2, second: 1, origine: "ecran" });
    expect(r.ambigu).toBeNull();
  });

  it("via GP1: the named spouse « MARTIN Pierre » is the son, word for word, word order not counting", () => {
    const r = coupleAmongHoldersWithReason([FATHER, SON, WIFE], { nomConjointGp1: "MARTIN Pierre", indexTitulaireGp1: 2 });
    expect(r.couple).toEqual({ premier: 2, second: 1, origine: "gp1" });
  });

  it("via names: the usage name MARTIN belongs to TWO other holders, no couple, nothing invented", () => {
    const r = coupleAmongHoldersWithReason([FATHER, SON, WIFE], { indexTitulaireGp1: 2 });
    expect(r.couple).toBeNull();
    expect(r.ecarte).toBeNull();
  });

  it("a name several can bear without any writing it word for word: AMBIGUOUS, reported, nothing kept", () => {
    const r = coupleAmongHoldersWithReason([FATHER, SON, WIFE], {
      coupleDeLEcran: { premier: "Marie DUPONT", second: "Pierre Jean Marc MARTIN" },
      indexTitulaireGp1: 2,
    });
    expect(r.couple).toBeNull();
    expect(r.ambigu).toEqual({ origine: "ecran", nom: "Pierre Jean Marc MARTIN", candidats: [0, 1] });
    const gp1 = coupleAmongHoldersWithReason([FATHER, SON, WIFE], {
      nomConjointGp1: "Pierre Jean Marc MARTIN",
      indexTitulaireGp1: 2,
    });
    expect(gp1.ambigu?.origine).toBe("gp1");
    expect(gp1.ambigu?.candidats).toEqual([0, 1]);
  });

  it("the GP1 holder: « Pierre MARTIN » is the son; a « Jean MARTIN » both could be is nobody (indexSur -1, ambiguous ones named)", () => {
    expect(gp1OwnerHolderIndex([FATHER, SON], { bailleurPrenom: "Pierre", bailleurNom: "MARTIN" })).toMatchObject({
      index: 1,
      indexSur: 1,
      trouve: true,
      ambigus: [],
    });
    expect(gp1OwnerHolderIndex([FATHER, SON], { bailleurPrenom: "Jean Pierre", bailleurNom: "MARTIN" })).toMatchObject({
      index: 0,
      indexSur: 0,
      trouve: true,
    });
    const ambiguous = gp1OwnerHolderIndex([FATHER, SON], { bailleurPrenom: "Pierre Jean Marc", bailleurNom: "MARTIN" });
    expect(ambiguous).toMatchObject({ index: 0, trouve: false, indexSur: -1, ambigus: [0, 1] });
  });

  it("the father's card (« JEAN, PIERRE MARTIN ») goes to the father, the son's (« PIERRE MARTIN ») to the son, and an ambiguous card to nobody", () => {
    const fatherIdCard = { nom: "MARTIN", prenoms: "Jean, Pierre", dateNaissance: "1950-01-01", lieuNaissance: "LYON" };
    const sonIdCard = { nom: "MARTIN", prenoms: "Pierre", dateNaissance: "1980-02-02", lieuNaissance: "PARIS" };
    const ext = { acte: { detenteurs: [FATHER, SON] }, cnis: [fatherIdCard, sonIdCard] } satisfies SubmissionExtraction;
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
    const aloneOne = { acte: { detenteurs: [FATHER, SON] }, cnis: [sonIdCard] } satisfies SubmissionExtraction;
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
    // A card « Pierre Jean Marc MARTIN » both could bear: to nobody, and reported.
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
    // The reservation NAMES the namesake (fifteenth round: « d'un autre mandant du même nom » was invented).
    expect(
      r.reserves.some(
        (x) => x.sujet === "piece" && /peu\(ven\)t être celle de Pierre MARTIN ou de Jean Pierre MARTIN/.test(x.texte)
      )
    ).toBe(true);
  });

  it("⚠⚠ FIFTEENTH ROUND (rule 31): a card whose printed name designates a principal WORD FOR WORD is ambiguous for nobody", () => {
    // The real 6587 plus a GP1 co-owner « Hugo Gilbert DUPONT » (Hugo's
    // two first names): the optical band of the pre-2021 card bears
    // only two first names (« HUGO GILBERT BRUNET »), ambiguous between BRUNET
    // and DUPONT; the printed name (« HUGO, GILBERT, FERNAND BRUNET »), however,
    // designates Hugo. The card was stored « ambiguë » for Antoinette AND for
    // DUPONT: two false reservations, two actions, on the real server.
    // The band of the real kept reading of 6587 (two first names).
    const hugoIdCard = {
      nom: "BRUNET",
      prenoms: "HUGO, GILBERT, FERNAND",
      dateNaissance: "1958-04-23",
      mrz: "IDFRABRUNET<<<<<<<<<<<<<<<<<<<045012\n1504451201834HUGO<<GILBERT<5804236M6",
    };
    const DUPONT = { prenom: "Hugo Gilbert", nom: "DUPONT", __deGp1: true } satisfies SubmissionHolder;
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
      const record = submissionPersonRecord({ acte: { detenteurs: [HUGO, ANTOINETTE, DUPONT] }, cnis: [hugoIdCard] }, other, {
        nombreDeDetenteurs: 3,
        estLeTitulaireGp1: false,
        coordonnees: null,
        etatCivilGp1: null,
        couple: null,
        autresDetenteurs: [HUGO, other === DUPONT ? ANTOINETTE : DUPONT],
      });
      expect(record.carte).toBeNull();
      expect(record.reserves.some((x) => x.sujet === "piece")).toBe(false);
      expect(record.reserves.some((x) => /peu\(ven\)t être celle de/.test(x.texte))).toBe(false);
    }
    // ⚠⚠ DECISION 16 f (16/09/2026): a card with the printed name « HUGO GILBERT
    // BRUNET » (two first names) no longer hesitates between Hugo and DUPONT: the family
    // NAME must match, BRUNET matches only Hugo. For DUPONT it
    // is neither his nor ambiguous; it resembles him by first names alone,
    // and that is reported separately (`ressemblantes`), never attached.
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
  // The real kept reading of 6455 (card of Mr NOVAK Erik, manager of a
  // company): on 05/09/2026 the engine returned « NOVAR » for NOVAK (a K
  // read as an R). The screen attached it within one letter and said so;
  // the send did not attach it and said NOTHING: the record went out without date
  // or place of birth, without nationality or sex (review 16).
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
  /** The same reading WITH its optical band (the reading kept on this machine): the band names NOVAK. */
  const ID_CARD_NOVAR_WITH_MRZ = {
    ...ID_CARD_NOVAR,
    mrz: "IDFRANOVAK<<<<<<<<<<<<<<<<<<<<<<<<069003\n140906927415 0ERIK<<<<<<7706150M6",
  };
  const NOVAK = { type: "physique", prenom: "Erik", nom: "NOVAK" };
  const PAUL = { type: "physique", prenom: "Paul", nom: "MARTIN" };
  const DISCREPANCY =
    "La pièce d'identité a été rattachée À UNE LETTRE PRÈS : elle a été lue « ERIK NOVAR » là où le dossier attend « Erik NOVAK ». " +
    "C'est presque toujours la lecture qui a glissé, pas la personne qui change : ouvrez la pièce, puis corrigez la lecture ou validez-la telle quelle.";

  it("the send attaches the card read « NOVAR ERIK » to Erik NOVAK, within one letter, reports it (one action) and sends the deed name", () => {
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
    // Nor « le nom de l'acte est parti, la carte est à ouvrir » (the name already
    // settled), nor what the portfolio repeats about the name.
    expect(reliable.reserves.some((x) => x.sujet === "nom")).toBe(false);
    expect(reliable.reserves.some((x) => /ne correspond à aucun nom attendu/.test(x.texte))).toBe(false);
    expect(identityNeedsAction(reliable.reserves)).toBe(true);
    // Down to the record as it goes out: the card's birth is in it.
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

  it("the real kept reading of 6455 bears its optical band, which names NOVAK: attached strictly (by the band), the deed name goes out and the card must be opened, never « à une lettre près »", () => {
    const idDocuments = submissionIdDocuments({ cnis: [ID_CARD_NOVAR_WITH_MRZ] });
    const r = holderIdDocumentsWithReason(idDocuments, NOVAK, {
      nombreDeDetenteurs: 2,
      cniDuDossier: null,
      autresDetenteurs: [PAUL],
    });
    expect(r.cartes).toEqual([idDocuments[0]]);
    expect(r.aUneLettrePres).toEqual([]);
    const reliable = principalReliableIdentity(idDocuments, NOVAK, {
      nombreDeDetenteurs: 2,
      cniDuDossier: null,
      nomFaitFoi: true,
      autresDetenteurs: [PAUL],
    });
    expect(reliable.pourLaFiche?.nom).toBe("NOVAK");
    expect(reliable.reserves.find((x) => x.sujet === "nom")?.texte).toContain(
      "La carte lue porte « NOVAR » comme nom, l'acte et sa bande optique disent NOVAK"
    );
    expect(reliable.reserves.some((x) => /UNE LETTRE PRÈS/.test(x.texte))).toBe(false);
  });

  it("the manager of a company (named by its Kbis, nombreDeDetenteurs 99) receives the card within one letter, and the gap is reported", () => {
    const idDocuments = submissionIdDocuments({ cnis: [ID_CARD_NOVAR] });
    const reliable = principalReliableIdentity(
      idDocuments,
      { prenom: "Erik", nom: "NOVAK", dateNaissance: null },
      { nombreDeDetenteurs: 99, cniDuDossier: null, nomFaitFoi: false }
    );
    expect(reliable.carte).toBe(idDocuments[0]);
    expect(reliable.reserves.map((x) => x.texte)).toContain(
      `⚠ ${DISCREPANCY} Ce que la carte porte est parti tel quel sur la fiche.`
    );
    expect(identityNeedsAction(reliable.reserves)).toBe(true);
    // The Kbis is not authoritative on the name: what the card bears goes out.
    expect(reliable.pourLaFiche?.nom).toBe("NOVAR");
  });

  it("the screen (mandantsDuDossier) attaches the same card, with the same gap, word for word", () => {
    const registry: DocumentReadingRegistry = {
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
    // The name that slipped (« NOVAR ») is neither the usage name nor the birth
    // name displayed: the deed's serves as fallback.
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
    // Two letters: neither the screen nor the send attaches.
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
  // The kept reading of Mr ROZE's card (6520), then the same with
  // the name altered for the probe of review 17: « DUPONT » (an entirely
  // different name), then « ROZF » (one letter). Three first names shared with the deed.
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
  /** The same, with its optical band copied in the card's name (line 3 of a 2021+ CNI: the name, then the first names). */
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

  it("the card « Fabrice, Marc, Gérard DUPONT » WITHOUT band is not attached to ROZE: record in the deed name, without the card's birth date, reservation « aucune pièce ne nomme »", () => {
    // Until the seventeenth round: attached STRICTLY by `memePersonne`
    // (two shared first names were enough), the birth date of another
    // person (1970-01-01) went onto ROZE's record (probe of review 17
    // on the dist).
    const idDocuments = submissionIdDocuments({ cnis: [ID_CARD_DUPONT] });
    const r = holderIdDocumentsWithReason(idDocuments, FABRICE, context);
    expect(r.cartes).toEqual([]);
    expect(r.ambigues).toEqual([]);
    expect(r.aUneLettrePres).toEqual([]);
    expect(r.ressemblantes).toEqual([idDocuments[0]]);
    // Neither within one letter (DUPONT is not ROZE within one letter), nor to Odile.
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
    // The screen (the same reader `nomDeLaPieceConcorde`) does not attach it either.
    const registry: DocumentReadingRegistry = {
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

  it("the same card WITH a consistent optical band (« DUPONT<<FABRICE<MARC<GERARD ») is not attached either: the record never goes out IN THE CARD'S NAME", () => {
    // Until the seventeenth round, the branch « card + verified band keep
    // the upper hand against the deed reading alone » (designed for BRUNET / BRUNEM)
    // sent ROZE's record in DUPONT's name: the notary's mandate
    // in the name of a person other than the deed's.
    const idDocuments = submissionIdDocuments({ cnis: [ID_CARD_DUPONT_WITH_MRZ] });
    const r = holderIdDocumentsWithReason(idDocuments, FABRICE, context);
    expect(r.cartes).toEqual([]);
    expect(r.ambigues).toEqual([]);
    expect(r.ressemblantes).toEqual([idDocuments[0]]);
    const record = fabriceRecord([ID_CARD_DUPONT_WITH_MRZ]);
    expect(record.carte).toBeNull();
    expect(record.fiche.nom).toBe("ROZE");
    expect(record.fiche.prenoms).toBe("Fabrice Marc Gérard");
    expect(record.fiche.informations_personnelles_date_naissance).toBeUndefined();
    expect(record.reserves.some((x) => x.sujet === "nom")).toBe(false);
    expect(record.reserves.some((x) => /c'est la lecture de l'acte qui est à vérifier/.test(x.texte))).toBe(false);
    expect(
      record.reserves.some(
        (x) => x.sujet === "piece" && /Aucune pièce d'identité ne nomme Fabrice Marc Gérard ROZE/.test(x.texte)
      )
    ).toBe(true);
  });

  it("the card « Fabrice, Marc, Gérard ROZF » (one letter) goes through the SECOND RECOURSE: attached within one letter, the gap reported, the deed name goes out, the card's birth too", () => {
    // Measured on the real server by review 17 (angle A3): « la carte ROZF
    // sans bande est rattachée STRICTEMENT par memePersonne, le second recours
    // ne joue pas »; then, with the name match required (16 f) and a second
    // recourse that automatically refused any card `memePersonne` recognises,
    // it was no longer attached by anyone.
    expect(idCardMatchedWithinOneLetter("Fabrice Marc Gérard ROZE", ID_CARD_ROZF)).toBe(true);
    expect(idCardMatchedWithinOneLetter("Odile Danielle Simone GOURDON", ID_CARD_ROZF)).toBe(false);
    // A card with the exact name is not « à une lettre près »: it is his.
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
    // The screen attaches it the same way, with the same gap.
    const registry: DocumentReadingRegistry = {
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
    // The control: the exact card, attached strictly, with no gap.
    const exactOne = fabriceRecord([ID_CARD_ROZE]);
    expect(exactOne.carte).not.toBeNull();
    expect(exactOne.reserves.some((x) => /UNE LETTRE PRÈS/.test(x.texte))).toBe(false);
  });
});

describe("gp1OwnerHolderIndex and gp1NonPrincipalSpouse: a single reader for the submission and the check", () => {
  it("the GP1 holder is found by name, word order not counting; fallback to the first", () => {
    const holders = [
      { prenom: "Hao", nom: "CHEN" },
      { prenom: "Lan", nom: "XU" },
    ];
    expect(gp1OwnerHolderIndex(holders, { bailleurPrenom: "XU", bailleurNom: "LAN" })).toEqual({
      index: 1,
      nomGp1: "XU LAN",
      trouve: true,
      indexSur: 1,
      ambigus: [],
      prenomsSeulsSousUnAutreNom: [],
      coordonneesSur: 1,
    });
    // ⚠⚠ Not found among SEVERAL holders: NO link or civil status
    // comes from him (indexSur -1), and since the sixteenth round (decision 15) neither the
    // RIB nor the GP1 contact details go onto someone else's record
    // (coordonneesSur -1): the `index` 0 fallback now only serves to name.
    expect(gp1OwnerHolderIndex(holders, { bailleurPrenom: "Paul", bailleurNom: "MARTIN" })).toEqual({
      index: 0,
      nomGp1: "Paul MARTIN",
      trouve: false,
      indexSur: -1,
      ambigus: [],
      prenomsSeulsSousUnAutreNom: [],
      coordonneesSur: -1,
    });
    // GP1 names nobody (the standalone flow): the contact details are those
    // of the file, they go to the first principal as before.
    expect(gp1OwnerHolderIndex(holders, null)).toEqual({
      index: 0,
      nomGp1: "",
      trouve: false,
      indexSur: -1,
      ambigus: [],
      prenomsSeulsSousUnAutreNom: [],
      coordonneesSur: 0,
    });
    // A single holder: GP1 necessarily speaks of him, the fallback is safe.
    expect(gp1OwnerHolderIndex([{ prenom: "Hao", nom: "CHEN" }], { bailleurPrenom: "Paul", bailleurNom: "MARTIN" })).toEqual({
      index: 0,
      nomGp1: "Paul MARTIN",
      trouve: false,
      indexSur: 0,
      ambigus: [],
      prenomsSeulsSousUnAutreNom: [],
      coordonneesSur: 0,
    });
    expect(gp1OwnerHolderIndex([], null).indexSur).toBe(0);
  });

  it("⚠⚠ FIFTEENTH ROUND (decision 15, rule 13 bis): first names alone under another surname do not make a sure holder, via the SINGLE matching", () => {
    // The probe of review 15: GP1 « Jean Pierre DURAND » for a deed
    // « Jean Pierre MARTIN » silent on his status. `memePersonne` treats them as
    // the same person (the two halves of the compound first name); the screen, via
    // `apparierCoproprietaireGp1`, reports it as « prénoms seuls sous un autre nom » and
    // shows it separately. The holder followed `memePersonne`: the GP1 civil status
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
      // Decision 15 (sixteenth round): his contact details go onto no other record.
      coordonneesSur: -1,
    });
    // Even with a single holder: GP1 writes ANOTHER name, the gap is reported, nothing comes from him.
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
    // The four bridges of the shared reader remain: under the deed name, the
    // written usage name, the inferred usage name (rule 32), the card.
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

  it("⚠⚠ FIFTEENTH ROUND (rule 0 ter): the spouse the deed names in the status goes onto the record (nom_conjoint), said; GP1 naming another spouse: nothing, one action", () => {
    const MARIE = { prenom: "Marie", nom: "DUPONT", statutMatrimonial: "Mariée à Monsieur Jean MARTIN, en secondes noces" };
    const base = { nombreDeDetenteurs: 1, coordonnees: null, couple: null } as const;
    // Outside the GP1 holder (no GP1 civil status): the deed alone.
    const aloneOne = submissionPersonRecord({}, MARIE, { ...base, estLeTitulaireGp1: false, etatCivilGp1: null });
    expect(aloneOne.fiche.situation_maritale).toBe("marie");
    expect(aloneOne.fiche.nom_conjoint).toBe("Monsieur Jean MARTIN");
    expect(aloneOne.reserves.find((r) => r.sujet === "conjoint-acte")?.texte).toBe(
      "Conjoint de Marie DUPONT d'après l'acte : « Monsieur Jean MARTIN »."
    );
    expect(recordNeedsAction(aloneOne.reserves)).toBe(false);
    // GP1 holder with no named spouse: the deed fills in.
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
    // GP1 names ANOTHER spouse: nothing is set, said, one action (rule 22).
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

  it("⚠⚠ RULE 32: the GP1 holder is also found under her MARRIED NAME (« Louise BRUNET » is Antoinette LAMBERT)", () => {
    // Until 15/09/2026 (third round), only « prénom nom » was tried:
    // « Antoinette Louise LAMBERT » against « Louise BRUNET » has only one word
    // in common, the holder fell back on the FIRST principal, and the RIB, the
    // contact details and the GP1 civil status went to the spouse.
    const holders = [HUGO, { ...ANTOINETTE, nomUsage: "BRUNET" }];
    expect(gp1OwnerHolderIndex(holders, { bailleurPrenom: "Louise", bailleurNom: "BRUNET" })).toEqual({
      index: 1,
      nomGp1: "Louise BRUNET",
      trouve: true,
      indexSur: 1,
      ambigus: [],
      prenomsSeulsSousUnAutreNom: [],
      coordonneesSur: 1,
    });
    // « prénom nom » keeps the upper hand when it matches (Hugo).
    expect(gp1OwnerHolderIndex(holders, { bailleurPrenom: "Hugo", bailleurNom: "BRUNET" }).index).toBe(0);
    // With no married name written on the holder, the married name is DEDUCED from the name
    // of Hugo (rule 32, bridge no. 3 of the sole matching, fifteenth round):
    // Antoinette is found here too.
    expect(gp1OwnerHolderIndex([HUGO, ANTOINETTE], { bailleurPrenom: "Louise", bailleurNom: "BRUNET" })).toEqual({
      index: 1,
      nomGp1: "Louise BRUNET",
      trouve: true,
      indexSur: 1,
      ambigus: [],
      prenomsSeulsSousUnAutreNom: [],
      coordonneesSur: 1,
    });
    // And it is `detenteursDeLEnvoi` that sets this married name from the GP1 landlord (rule 32):
    // the submission and the check then find Antoinette, by the same path.
    const submission = submissionHolders(
      { detenteurs: [HUGO, ANTOINETTE] },
      { bailleurPrenom: "Louise", bailleurNom: "BRUNET", coBailleurs: [] }
    );
    expect(submission.detenteurs[1]?.nomUsage).toBe("BRUNET");
    expect(submission.fusionnesDepuisGp1).toEqual([
      { nomGp1: "Louise BRUNET", detenteur: submission.detenteurs[1], nomUsage: "BRUNET" },
    ]);
    expect(gp1OwnerHolderIndex(submission.detenteurs, { bailleurPrenom: "Louise", bailleurNom: "BRUNET" })).toMatchObject({
      index: 1,
      trouve: true,
    });
    // The rule 32 safeguard applies here too: a deed that says « célibataire » deduces nothing.
    const singles = submissionHolders(
      {
        detenteurs: [
          { ...HUGO, statutMatrimonial: "Célibataire" },
          { ...ANTOINETTE, statutMatrimonial: "Célibataire" },
        ],
      },
      { bailleurPrenom: "Louise", bailleurNom: "BRUNET" }
    );
    expect(singles.detenteurs[1]?.nomUsage).toBeUndefined();
    expect(singles.fusionnesDepuisGp1).toEqual([]);
  });

  it("⚠⚠ SIXTEENTH ROUND: a principal that only GP1 adds (first names only under another name) never makes the GP1 owner ambiguous", () => {
    // Measured on the real server by review 16 (angle A5, 6587): GP1 adds
    // the co-owner « Hugo Gilbert DUPONT » (decision 15: kept apart, never
    // merged); the GP1 owner « Hugo BRUNET », written under the EXACT name of
    // the deed, became AMBIGUOUS between Hugo BRUNET and this DUPONT, matched by
    // bridge no. 3 (first name Hugo + surname BRUNET of another holder). The GP1
    // civil status no longer went out, a step with an action said « on ne sait pas de quel
    // mandant GP1 parle » while the BRUNET / LAMBERT marriage was declared.
    const gp1 = { bailleurPrenom: "Hugo", bailleurNom: "BRUNET", coBailleurs: [{ prenom: "Hugo Gilbert", nom: "DUPONT" }] };
    const submission = submissionHolders({ detenteurs: [HUGO, ANTOINETTE] }, gp1);
    expect(submission.detenteurs).toHaveLength(3);
    expect(submission.detenteurs[2]).toMatchObject({ prenom: "Hugo Gilbert", nom: "DUPONT", __deGp1: true });
    // Without DUPONT: the holder is certain (control case).
    expect(gp1OwnerHolderIndex([HUGO, ANTOINETTE], gp1)).toMatchObject({ index: 0, indexSur: 0, trouve: true, ambigus: [] });
    // With DUPONT added by GP1: still certain, never ambiguous.
    expect(gp1OwnerHolderIndex(submission.detenteurs, gp1)).toEqual({
      index: 0,
      nomGp1: "Hugo BRUNET",
      trouve: true,
      indexSur: 0,
      ambigus: [],
      prenomsSeulsSousUnAutreNom: [],
      coordonneesSur: 0,
    });
    // A principal added by GP1 is never a candidate, even if it bears the
    // exact name GP1 writes for the owner (a duplicate in GP1).
    const duplicate = { prenom: "Hugo", nom: "BRUNET", __deGp1: true as const };
    expect(gp1OwnerHolderIndex([HUGO, ANTOINETTE, duplicate], gp1)).toMatchObject({
      index: 0,
      indexSur: 0,
      trouve: true,
      ambigus: [],
    });
    // A « Marc DUPONT » (no first name in common) already changed nothing.
    const marc = submissionHolders(
      { detenteurs: [HUGO, ANTOINETTE] },
      { ...gp1, coBailleurs: [{ prenom: "Marc", nom: "DUPONT" }] }
    );
    expect(gp1OwnerHolderIndex(marc.detenteurs, gp1)).toMatchObject({ indexSur: 0, trouve: true });
    // Two holders of the DEED matched, one under the surname, the other
    // by deduction only: the one under the surname wins (the least
    // certain bridge does not make an ambiguity).
    expect(
      gp1OwnerHolderIndex([HUGO, { prenom: "Hugo Marie", nom: "LAMBERT" }], { bailleurPrenom: "Hugo", bailleurNom: "BRUNET" })
    ).toMatchObject({ indexSur: 0, trouve: true, ambigus: [] });
  });

  it("the non-principal spouse: named, married, and absent from the holders (6273); not on 6836", () => {
    expect(
      gp1NonPrincipalSpouse({ situationFamiliale: "Marié(e)", nomConjoint: "Mr Amar HAMIDI" }, [
        { prenom: "Samira", nom: "HADDOUCHE" },
      ])
    ).toBe(true);
    expect(
      gp1NonPrincipalSpouse({ situationFamiliale: "Marié(e)", nomConjoint: "CHEN HAO" }, [
        { prenom: "Hao", nom: "CHEN" },
        { prenom: "Lan", nom: "XU" },
      ])
    ).toBe(false);
    expect(gp1NonPrincipalSpouse({ situationFamiliale: "Célibataire", nomConjoint: "Quelqu'un" }, [])).toBe(false);
    expect(gp1NonPrincipalSpouse({ situationFamiliale: "Marié(e)", nomConjoint: "" }, [])).toBe(false);
    expect(gp1NonPrincipalSpouse(null, [])).toBe(false);
  });

  it("⚠⚠ THE DEED PREVAILS: never a GP1 spouse when the deed says the holder is anything other than married", () => {
    // The safeguard lived in the submission service alone and only covered
    // « célibataire »: a principal « Veuve » in the deed went out married to her
    // deceased spouse according to GP1, and the post-submission check, with no safeguard,
    // demanded the marriage link (15/09/2026). A single reader (rule 13 bis).
    const gp1 = { situationFamiliale: "Marié(e)", nomConjoint: "Mr Amar HAMIDI" };
    const samira = [{ prenom: "Samira", nom: "HADDOUCHE" }];
    for (const situation of ["Célibataire", "Veuve", "Divorcée", "Pacsée", "en instance de divorce"]) {
      expect(gp1NonPrincipalSpouse(gp1, samira, { titulaire: { statutMatrimonial: situation } })).toBe(false);
    }
    // Married, silent, or an unrecognised statement: GP1 fills in.
    for (const situation of ["Mariée", "Mariée sous le régime de la séparation de biens", null, "", "en concubinage"]) {
      expect(gp1NonPrincipalSpouse(gp1, samira, { titulaire: { statutMatrimonial: situation } })).toBe(true);
    }
    expect(gp1NonPrincipalSpouse(gp1, samira, { titulaire: null })).toBe(true);
  });
});

describe("⚠⚠ matchCandidateByName: THIS principal's line, word for word first, isSamePerson next and only if a single one matches (sixth round)", () => {
  const lines = [
    { mandant: "Jean Pierre MARTIN", declarer: true },
    { mandant: "Pierre MARTIN", declarer: false },
  ];
  const nameOf = (l: { mandant: string }) => l.mandant;

  it("a father and his son in joint ownership: each finds HIS line, even with the words in reverse order", () => {
    expect(matchCandidateByName(lines, nameOf, "Jean Pierre MARTIN").retenu?.declarer).toBe(true);
    expect(matchCandidateByName(lines, nameOf, "Pierre MARTIN").retenu?.declarer).toBe(false);
    expect(matchCandidateByName(lines, nameOf, "MARTIN Pierre").retenu?.declarer).toBe(false);
    expect(matchCandidateByName(lines, nameOf, "MARTIN Jean Pierre").retenu?.declarer).toBe(true);
    // Until 15/09/2026, `find(memePersonne)` took the father's line for
    // the son (two words in common: PIERRE, MARTIN).
    expect(matchCandidateByName(lines, nameOf, "Pierre MARTIN").ambigus).toEqual([]);
  });

  it("memePersonne only decides when ONE candidate is left; several: ambiguous, nothing retained", () => {
    // « MOROZOV Marie » against the single line « Marie MOROZOV »: word for word.
    expect(matchCandidateByName([{ mandant: "Marie MOROZOV" }], nameOf, "MOROZOV Marie").retenu).toEqual({
      mandant: "Marie MOROZOV",
    });
    // An extra middle name on one side: memePersonne, unique.
    expect(
      matchCandidateByName([{ mandant: "Marie MOROZOV" }, { mandant: "Paul MARTIN" }], nameOf, "Marie Anne MOROZOV").retenu
    ).toEqual({
      mandant: "Marie MOROZOV",
    });
    // Two lines that memePersonne both recognises, neither word for word: ambiguous.
    const r = matchCandidateByName(lines, nameOf, "Pierre Jean Marc MARTIN");
    expect(r.retenu).toBeNull();
    expect(r.ambigus).toEqual(lines);
    // Nobody: nothing, no ambiguity.
    expect(matchCandidateByName(lines, nameOf, "Luc PETIT")).toEqual({ retenu: null, ambigus: [] });
    expect(matchCandidateByName(lines, nameOf, "   ")).toEqual({ retenu: null, ambigus: [] });
    // The reverse direction (a line to the principals) follows the same rule.
    const principals = [
      { prenom: "Jean Pierre", nom: "MARTIN" },
      { prenom: "Pierre", nom: "MARTIN" },
    ];
    expect(matchCandidateByName(principals, (m) => `${m.prenom} ${m.nom}`, "Pierre MARTIN").retenu).toBe(principals[1]);
  });
});

describe("maritalStatusLinkToDeclare: what the deed says, never GP1", () => {
  it("« Célibataire »: the CELIBATAIRE link", () => {
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "Célibataire" })).toEqual({ lien: "CELIBATAIRE" });
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "celibataire" })).toEqual({ lien: MYNOTARY_LINK_TYPE.CELIBATAIRE });
  });

  it("« Mariée »: no link here, reason « marie » with the statement", () => {
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "Mariée" })).toEqual({
      lien: null,
      motif: "marie",
      enonce: "Mariée",
    });
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "Marié sous le régime de la communauté légale" })).toMatchObject({
      lien: null,
      motif: "marie",
    });
  });

  it("« divorcé », widowed, PACS partner, divorce pending: another situation, nothing to declare", () => {
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "divorcé" })).toEqual({
      lien: null,
      motif: "autre-situation",
      enonce: "divorcé",
    });
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "Veuve" })).toMatchObject({ motif: "autre-situation" });
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "Pacsé" })).toMatchObject({ motif: "autre-situation" });
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "en instance de divorce" })).toMatchObject({
      motif: "autre-situation",
    });
  });

  it("empty, absent, or an unknown statement: silent", () => {
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "" })).toEqual({ lien: null, motif: "muet", enonce: null });
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: null })).toEqual({ lien: null, motif: "muet", enonce: null });
    expect(maritalStatusLinkToDeclare({})).toEqual({ lien: null, motif: "muet", enonce: null });
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "en concubinage" })).toEqual({
      lien: null,
      motif: "muet",
      enonce: "en concubinage",
    });
  });
});

describe('annexLotsDeclaration: "aucun lot annexe" is decided on the DEED, not on the kept lots', () => {
  const APARTMENT: Lot = { num: "12", nature: "appartement", description: "un appartement T3" };
  const STORAGE_ROOM: Lot = { num: "140", nature: "cellier", description: "un cellier" };
  const PARKING: Lot = { num: "3", nature: "parking", description: "un emplacement de parking" };

  it("a single lot in the deed: no annex lot, nothing to link", () => {
    expect(annexLotsDeclaration([APARTMENT], [])).toEqual({
      aucun: true,
      aRelier: [],
      decochees: [],
      confieesParGp1Introuvables: [],
    });
    expect(annexLotsDeclaration([APARTMENT], null).aucun).toBe(true);
  });

  it("two annexes, one unchecked: one to link, one unchecked, and « aucun » stays false", () => {
    const d = annexLotsDeclaration([APARTMENT, STORAGE_ROOM, PARKING], ["num:3"]);
    expect(d.aucun).toBe(false);
    expect(d.aRelier).toEqual([STORAGE_ROOM]);
    expect(d.decochees).toEqual([PARKING]);
    // The same objects as the deed, in the deed's order: through them
    // the submission finds each annex's record.
    expect(d.aRelier[0]).toBe(STORAGE_ROOM);
  });

  it("all unchecked: nothing to link, but « aucun » is NOT declared since the deed designates some", () => {
    const d = annexLotsDeclaration([APARTMENT, STORAGE_ROOM, PARKING], ["num:140", "num:3"]);
    expect(d).toEqual({ aucun: false, aRelier: [], decochees: [STORAGE_ROOM, PARKING], confieesParGp1Introuvables: [] });
  });

  it("nothing unchecked: all annexes to link, none unchecked", () => {
    const d = annexLotsDeclaration([APARTMENT, STORAGE_ROOM, PARKING]);
    expect(d).toEqual({ aucun: false, aRelier: [STORAGE_ROOM, PARKING], decochees: [], confieesParGp1Introuvables: [] });
  });

  it("⚠ a deed that designates no lot says nothing about annexes: « aucun » stays false", () => {
    expect(annexLotsDeclaration([], [])).toEqual({ aucun: false, aRelier: [], decochees: [], confieesParGp1Introuvables: [] });
    expect(annexLotsDeclaration(null)).toEqual({ aucun: false, aRelier: [], decochees: [], confieesParGp1Introuvables: [] });
  });
});

describe("MYNOTARY_LINK_TYPE: the types the submission declares, as MyNotary names them", () => {
  it("carries the seven types found on 15/09/2026, plus the two of the power of attorney found on 21/09/2026", () => {
    expect(Object.values(MYNOTARY_LINK_TYPE)).toEqual([
      "MARIAGE",
      "CELIBATAIRE",
      "AUCUN_REGIME_PROTECTION",
      "LOT_ANNEXE",
      "AUCUN_LOT_ANNEXE",
      "COPROPRIETE",
      "REPRESENTATION",
      "AUCUN_PROCURATION",
      "PROCURATION",
    ]);
  });
});

/* ═══════════ What the submission builds, shared with the check (rule 13 bis) ═══════════ */

describe("submissionHolders: the deed's principals, completed by GP1", () => {
  it("⚠⚠ GP1 completes each holder of the deed without overwriting anything, and adds those the deed does not name", () => {
    const r = submissionHolders(
      { detenteurs: [{ ...HUGO, email: "acte@exemple.fr", type: "physique" }] },
      {
        coBailleurs: [
          // The same as the deed, written in the other order: it completes, it does not overwrite.
          { prenom: "Hugo", nom: "BRUNET", civilite: "M", email: "gp1@exemple.fr", telephone: "06 00 00 00 00" },
          // Absent from the deed: added from GP1 (the real 6587, « Louise BRUNET »).
          { prenom: "Louise", nom: "BRUNET", adresse: "12 rue des Peupliers", codePostal: "45000", ville: "Orléans" },
        ],
      }
    );
    expect(r.lusDansLActe).toBe(1);
    expect(r.detenteurs).toHaveLength(2);
    expect(r.detenteurs[0]).toMatchObject({
      nom: "BRUNET",
      email: "acte@exemple.fr",
      civilite: "M",
      telephone: "06 00 00 00 00",
    });
    expect(r.ajoutesDepuisGp1).toEqual([r.detenteurs[1]]);
    expect(r.detenteurs[1]).toEqual({
      type: "physique",
      prenom: "Louise",
      nom: "BRUNET",
      civilite: null,
      domicile: "12 rue des Peupliers 45000 Orléans",
      dateNaissance: null,
      email: null,
      telephone: null,
      __deGp1: true,
    });
  });

  it("without GP1, the holders are the deed's, as is; without a deed, none", () => {
    const r = submissionHolders({ detenteurs: [HUGO, ANTOINETTE] }, null);
    expect(r.detenteurs).toEqual([HUGO, ANTOINETTE]);
    expect(r.detenteurs[0]).toBe(HUGO);
    expect(r.ajoutesDepuisGp1).toEqual([]);
    expect(submissionHolders(null, { coBailleurs: [] })).toEqual({
      detenteurs: [],
      ajoutesDepuisGp1: [],
      lusDansLActe: 0,
      fusionnesDepuisGp1: [],
      nonFondusParLesPrenoms: [],
    });
  });

  it("a GP1 co-landlord without a name is not added", () => {
    const r = submissionHolders({ detenteurs: [HUGO] }, { coBailleurs: [{ prenom: null, nom: "" }] });
    expect(r.detenteurs).toHaveLength(1);
  });

  it("⚠⚠ rule 32, the real 6587: « Louise BRUNET » (GP1) is Antoinette LAMBERT under her married name, not a third principal", () => {
    // The deed names Hugo BRUNET and Antoinette Louise LAMBERT (no married name);
    // GP1 holds the co-owner « Louise BRUNET ». Until 15/09/2026, a
    // third BAILLEUR record went out under that name.
    const r = submissionHolders(
      {
        detenteurs: [
          { ...HUGO, type: "physique" },
          { ...ANTOINETTE, type: "physique" },
        ],
      },
      { coBailleurs: [{ prenom: "Louise", nom: "BRUNET", email: "louise@exemple.fr", dateNaissance: "1956-04-21" }] }
    );
    expect(r.lusDansLActe).toBe(2);
    expect(r.detenteurs).toHaveLength(2);
    expect(r.ajoutesDepuisGp1).toEqual([]);
    // Antoinette is completed with what GP1 knows about her, and her deduced
    // married name is retained (the one the screen displays).
    expect(r.detenteurs[1]).toMatchObject({
      prenom: "Antoinette Louise",
      nom: "LAMBERT",
      nomUsage: "BRUNET",
      email: "louise@exemple.fr",
      dateNaissance: "1956-04-21",
    });
    // Hugo received nothing: « Louise BRUNET » is not him.
    expect(r.detenteurs[0]).toEqual({ ...HUGO, type: "physique" });
    // And the couple is now found by the names (rule 3 of the computation), without the screen.
    expect(coupleAmongHolders(r.detenteurs, { indexTitulaireGp1: 0 })).toEqual({ premier: 1, second: 0, origine: "acte" });
  });

  it("rule 32: a married name written by the deed matches too, and it is not replaced", () => {
    const r = submissionHolders(
      { detenteurs: [{ prenom: "Ying Xi Elise", nom: "HU", nomUsage: "GAO", type: "physique" }] },
      { coBailleurs: [{ prenom: "Elise", nom: "GAO", telephone: "06 00 00 00 01" }] }
    );
    expect(r.detenteurs).toHaveLength(1);
    expect(r.detenteurs[0]).toMatchObject({ nom: "HU", nomUsage: "GAO", telephone: "06 00 00 00 01" });
    expect(r.ajoutesDepuisGp1).toEqual([]);
  });

  it("rule 32: with no other holder bearing that name, an unknown co-landlord stays added (never guessed)", () => {
    // A single holder in the deed: « Louise BRUNET » cannot be anyone's
    // married name, she is added as before.
    const alone = submissionHolders({ detenteurs: [HUGO] }, { coBailleurs: [{ prenom: "Louise", nom: "BRUNET" }] });
    expect(alone.detenteurs).toHaveLength(2);
    expect(alone.ajoutesDepuisGp1).toHaveLength(1);
    // Two holders, but the first name is neither's: added too.
    const otherFirstName = submissionHolders(
      { detenteurs: [HUGO, ANTOINETTE] },
      { coBailleurs: [{ prenom: "Martine", nom: "BRUNET" }] }
    );
    expect(otherFirstName.detenteurs).toHaveLength(3);
    // And a company has no married name.
    const company = submissionHolders(
      { detenteurs: [{ type: "societe", raisonSociale: "SCI HDV" }, ANTOINETTE] },
      { coBailleurs: [{ prenom: "Louise", nom: "HDV" }] }
    );
    expect(company.detenteurs).toHaveLength(3);
  });
});

describe("estUnDetenteurSociete", () => {
  it("by the company name or by the type, never for a person", () => {
    expect(isCorporateDeedHolder({ raisonSociale: "SCI HDV" })).toBe(true);
    expect(isCorporateDeedHolder({ type: "sci" })).toBe(true);
    expect(isCorporateDeedHolder({ type: "societe", raisonSociale: "" })).toBe(true);
    expect(isCorporateDeedHolder({ type: "physique", raisonSociale: "   " })).toBe(false);
    expect(isCorporateDeedHolder(HUGO)).toBe(false);
    expect(isCorporateDeedHolder(null)).toBe(false);
  });

  it("⚠⚠ A SINGLE PREDICATE (rule 13 bis): a holder { type: 'sci' } WITHOUT a company name is a company by all four paths", () => {
    // Until 15/09/2026 (third round), the couple, the adapter of
    // coupleParmiLesMandants and the submission loops only looked at the
    // company name: this holder left the landlords but entered the
    // couple and the single-persons loop.
    const sci = { type: "sci", prenom: "Delphine", nom: "DE LA" };
    const paul = { type: "physique", prenom: "Paul", nom: "DE LA", nomUsage: "DE LA", statutMatrimonial: "Mariée" };
    // 1. The submission holders: the company is not a natural person.
    const submission = submissionHolders({ detenteurs: [sci, paul] }, null);
    expect(submission.detenteurs.filter((d) => isCorporateDeedHolder(d))).toHaveLength(1);
    // 2. The couple through the screen: the company does not enter a couple.
    expect(
      coupleAmongHolders([sci, paul], {
        coupleDeLEcran: { premier: "Delphine DE LA", second: "Paul DE LA" },
        indexTitulaireGp1: 0,
      })
    ).toBeNull();
    // 3. The couple through the names (the adapter of coupleParmiLesMandants): the
    //    married name of Paul is the « company » name: this is not a couple.
    expect(
      coupleAmongHolders(
        [
          { ...sci, nom: "MARTIN" },
          { ...paul, nomUsage: "MARTIN", nom: "DURAND" },
        ],
        { indexTitulaireGp1: 0 }
      )
    ).toBeNull();
    // (The same pair, both natural persons, IS a couple: the type decides.)
    expect(
      coupleAmongHolders(
        [
          { ...sci, type: "physique", nom: "MARTIN", statutMatrimonial: "Mariée" },
          { ...paul, nomUsage: "MARTIN", nom: "DURAND" },
        ],
        { indexTitulaireGp1: 0 }
      )
    ).toEqual({ premier: 1, second: 0, origine: "acte" });
    // 4. The couple through GP1 (the named spouse is « the other principal », a company): nothing.
    expect(coupleAmongHolders([paul, sci], { nomConjointGp1: "Delphine DE LA", indexTitulaireGp1: 0 })).toBeNull();
  });
});

describe("holdersMarriage: the deed states it once for both", () => {
  it("place and date come from the first that carries them, the regime from the first whose status STATES one", () => {
    // « Mariée » alone for one, « communauté légale » for the other: it is the
    // second that states the regime (until 15/09/2026, third round, the first
    // status found won and the link went out without a regime).
    const m = holdersMarriage([
      { statutMatrimonial: "Mariée" },
      {
        statutMatrimonial: "Mariée sous le régime de la communauté légale",
        mariageLieu: "ORLEANS (45000)",
        mariageDate: "14 juin 1980",
      },
    ]);
    expect(m).toEqual({
      lieu: "ORLEANS (45000)",
      date: "14 juin 1980",
      regime: "Mariée sous le régime de la communauté légale",
    });
    // The regime alone for the second, without place or date: taken too.
    expect(
      holdersMarriage([{ statutMatrimonial: "Marié" }, { statutMatrimonial: "Marié sous le régime de la séparation de biens" }])
        .regime
    ).toBe("Marié sous le régime de la séparation de biens");
    // None states a regime: the first status, as before.
    expect(holdersMarriage([{ statutMatrimonial: "Marié" }, { statutMatrimonial: "Mariée" }]).regime).toBe("Marié");
  });

  it("a single holder: its own values; none: nothing", () => {
    expect(holdersMarriage([{ mariageLieu: "ANGERS (49000)", statutMatrimonial: "Marié" }])).toEqual({
      lieu: "ANGERS (49000)",
      date: null,
      regime: "Marié",
    });
    expect(holdersMarriage([])).toEqual({ lieu: null, date: null, regime: null });
    expect(holdersMarriage([null, undefined])).toEqual({ lieu: null, date: null, regime: null });
  });
});

describe("submissionIdDocuments and holderIdDocument: each principal has their own", () => {
  it("⚠⚠ « CHEN, HAO » splits on every document, and a second reading changes nothing", () => {
    const ext = {
      cnis: [
        { nom: "CHEN, HAO", prenoms: "LANL" },
        { nom: "XU", prenoms: "LAN" },
      ],
    };
    const idDocuments = submissionIdDocuments(ext);
    expect(idDocuments[0]).toMatchObject({ nom: "CHEN", prenoms: "HAO" });
    expect(submissionIdDocuments(ext)[0]).toMatchObject({ nom: "CHEN", prenoms: "HAO" });
    // The single document (`cni`) counts as a one-document list; nothing without a document.
    expect(submissionIdDocuments({ cni: { nom: "ROZE", prenoms: "Fabrice" } })).toHaveLength(1);
    expect(submissionIdDocuments({})).toEqual([]);
    expect(submissionIdDocuments(null)).toEqual([]);
  });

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

  it("⚠ a single holder: the file's document is theirs even if the name read differs", () => {
    const cni = { nom: "LECLERC", prenoms: "Agathe" };
    const idDocuments = submissionIdDocuments({ cni });
    expect(
      holderIdDocument(idDocuments, { prenom: "Samira", nom: "HADDOUCHE" }, { nombreDeDetenteurs: 1, cniDuDossier: cni })
    ).toBe(cni);
    expect(holderIdDocument(idDocuments, null, { nombreDeDetenteurs: 0, cniDuDossier: cni })).toBe(cni);
  });
});

describe("submissionPersonRecord: a principal's record, as it leaves", () => {
  const ext = {
    cnis: [
      {
        nom: "BRUNET",
        prenoms: "Hugo Gilbert Fernand",
        sexe: "M",
        dateNaissance: "1951-06-14",
        lieuNaissance: "TOURS",
        nationalite: "FRA",
      },
      {
        nom: "LAMBERT",
        prenoms: "Antoinette Louise",
        sexe: "F",
        dateNaissance: "1953-09-22",
        lieuNaissance: "ROUEN",
        nationalite: "FRA",
      },
    ],
    rib: { titulaire: "Hugo BRUNET", adresse: "12 rue des Peupliers 45000 Orléans", iban: null, bic: null, banque: null },
  };
  const contactDetails = { email: "hugo@exemple.fr", telephone: "06 12 34 56 78" };

  it("the GP1 holder receives their card, the RIB, contact details and GP1 civil status; the other only their card", () => {
    const hugo = submissionPersonRecord(ext, HUGO, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: contactDetails,
      etatCivilGp1: { situationFamiliale: "Marié", nomConjoint: "Antoinette LAMBERT" },
      couple: null,
    });
    expect(hugo.carte).toBe((ext.cnis as unknown[])[0]);
    expect(hugo.fiche).toMatchObject({
      nom: "BRUNET",
      prenoms: "Hugo Gilbert Fernand",
      sexe: "homme",
      informations_personnelles_ville_naissance: "TOURS",
      email: "hugo@exemple.fr",
      telephone: "+33612345678",
      situation_maritale: "marie",
      nom_conjoint: "Antoinette LAMBERT",
      incapacite: "non",
    });
    expect(hugo.fiche.adresse).toMatchObject({ codePostal: "45000" });

    const antoinette = submissionPersonRecord(ext, ANTOINETTE, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: contactDetails,
      etatCivilGp1: { situationFamiliale: "Célibataire", nomConjoint: null },
      couple: null,
    });
    expect(antoinette.carte).toBe((ext.cnis as unknown[])[1]);
    expect(antoinette.fiche.nom).toBe("LAMBERT");
    expect(antoinette.fiche.email).toBeUndefined();
    expect(antoinette.fiche.adresse).toBeUndefined();
    // Outside the couple and not the holder: the GP1 civil status does not fit them, the deed stays.
    expect(antoinette.fiche.situation_maritale).toBe("marie");
    expect(antoinette.fiche.nom_conjoint).toBeUndefined();
  });

  it("⚠⚠ a member of the couple goes out married to the other, whatever GP1 says (6587)", () => {
    const hugo = submissionPersonRecord(ext, HUGO, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: contactDetails,
      etatCivilGp1: { situationFamiliale: "Célibataire", nomConjoint: null },
      couple: { nomDeLAutre: "Antoinette Louise LAMBERT" },
    });
    expect(hugo.fiche.situation_maritale).toBe("marie");
    expect(hugo.fiche.nom_conjoint).toBe("Antoinette Louise LAMBERT");
  });

  it("the protective measure read in the deed goes onto the record", () => {
    const r = submissionPersonRecord(
      {},
      { ...HUGO, protection: "curatelle renforcée, jugement du 14/05/2020" },
      {
        nombreDeDetenteurs: 1,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: null,
        couple: null,
      }
    );
    expect(r.fiche.incapacite).toBe("oui");
    expect(r.fiche.incapacite_regime).toBe("curatelle renforcée, jugement du 14/05/2020");
    expect(r.carte).toBeNull();
    expect(r.reserves).toEqual([]);
  });

  it("⚠⚠ the married name goes onto the record (« Nom marital »): 6587 deduced, 6141 written by the deed", () => {
    const antoinette = submissionPersonRecord(
      ext,
      { ...ANTOINETTE, nomUsage: "BRUNET" },
      {
        nombreDeDetenteurs: 2,
        estLeTitulaireGp1: false,
        coordonnees: null,
        etatCivilGp1: null,
        couple: { nomDeLAutre: "Hugo Gilbert Fernand BRUNET" },
      }
    );
    expect(antoinette.fiche.nom).toBe("LAMBERT");
    expect(antoinette.fiche.informations_personnelles_nom_usage).toBe("BRUNET");
    // Hugo has no married name: nothing.
    const hugo = submissionPersonRecord(ext, HUGO, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: null,
      etatCivilGp1: null,
      couple: null,
    });
    expect(hugo.fiche.informations_personnelles_nom_usage).toBeUndefined();
  });
});

/**
 * ⚠⚠ THE RELIABLE IDENTITY, on two REAL kept readings (measured on 15/09/2026
 * by rereading the records sent to MyNotary).
 */
describe("principalReliableIdentity: the deed's name, the date the MRZ validates, the document to open", () => {
  /** The kept reading of 6141: the name read is « YING XI », her first names. */
  const ID_CARD_HU_6141 = {
    nom: "YING XI",
    prenoms: "Elise",
    sexe: "F",
    nationalite: "FRA",
    dateNaissance: "1977-08-19",
    lieuNaissance: "VILLEFICTIVE",
    nomUsage: null,
    numeroDocument: "MK7RW2HD4",
    dateDelivrance: "2014-06-12",
    dateExpiration: "2024-06-13",
    paysEmetteur: "FRA",
    mrz: "IDFRMK7RW2HD4<<<<<<<<<<<<<<<<<\n7708198F3406120FRA<<<<<<<<<<<<<8\nHU<YING<XI<ELISE<<<<<<<<<<<<<<<<",
    resume: "CNI YING XI Elise, née 1977, française, valide 13 juin 2024",
  };
  /** The deed of 6141 (its kept reading): Madame HU, married name GAO. */
  const MRS_HU = {
    prenom: "Ying Xi Elise",
    nom: "HU",
    nomUsage: "GAO",
    statutMatrimonial: "communauté de biens réduite aux acquêts",
    dateNaissance: "1977-08-19",
  };

  it("⚠⚠ 6141: the record goes out under the deed's name (HU, Ying Xi Elise), not under a first name (YING XI)", () => {
    const r = submissionPersonRecord({ cnis: [ID_CARD_HU_6141] }, MRS_HU, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: null,
      etatCivilGp1: null,
      couple: null,
    });
    // The document is indeed hers (its zone names her), returned as is.
    expect(r.carte).toBe(ID_CARD_HU_6141);
    expect(ID_CARD_HU_6141.nom).toBe("YING XI"); // the kept reading is not modified
    expect(r.fiche.nom).toBe("HU");
    expect(r.fiche.prenoms).toBe("Ying Xi Elise");
    expect(r.fiche.informations_personnelles_nom_usage).toBe("GAO");
    expect(r.fiche.sexe).toBe("femme");
    expect(r.fiche.informations_personnelles_date_naissance).toBe("1977-08-19");
    expect(r.fiche.informations_personnelles_ville_naissance).toBe("VILLEFICTIVE");
    // And it is said: the name, the expired document.
    const name = r.reserves.find((x) => x.sujet === "nom");
    expect(name?.texte).toContain("« YING XI »");
    expect(name?.texte).toContain("l'acte et sa bande optique disent HU");
    expect(name?.texte).toContain("le nom et les prénoms de l'acte sont partis");
    // ⚠⚠ RULE ZERO (eighth round): « périmée » is no longer said on the reading
    // alone. The zone carries a later date: it is the READING that is
    // at fault, the document is probably valid, and it is said.
    const idDocument = r.reserves.find((x) => x.sujet === "piece" && x.texte.includes("2024-06-13"));
    expect(idDocument?.texte).toContain("sa bande optique dit 2034-06-12");
    expect(idDocument?.texte).toContain("c'est la lecture qui est à vérifier");
    expect(idDocument?.texte).not.toContain("est périmée depuis");
    // The « réduite aux acquêts » regime with no mention of a contract: nothing set, and said.
    expect(r.fiche.regime_matrimonial).toBeUndefined();
    expect(r.reserves.find((x) => x.sujet === "regime")?.texte).toContain("sans dire s'il y a contrat");
  });

  it("a card bearing the deed's name keeps the upper hand on the spelling (birth name)", () => {
    const idCard = { nom: "DURAND", nomNaissance: "PETIT", prenoms: "Marie", lieuNaissance: "LYON", dateNaissance: "1970-01-01" };
    const r = principalReliableIdentity(
      [idCard],
      { prenom: "Marie", nom: "PETIT" },
      { nombreDeDetenteurs: 1, cniDuDossier: idCard, nomFaitFoi: true }
    );
    expect(r.pourLaFiche).toEqual(idCard);
    expect(r.reserves).toEqual([]);
  });

  it("⚠⚠ SIXTH ROUND: « l'acte est sur la pièce » is judged by WHOLE WORDS, never by substring (deed HU, card CHUA)", () => {
    // Until 15/09/2026, `p.includes(nu(nomActe))` held « HU » as present
    // in « CHUA »: the misread card kept the upper hand on a name it does not
    // bear, and the record went out « CHUA » without reservation.
    const chua = { nom: "CHUA", prenoms: "Ying Xi", lieuNaissance: "PARIS", dateNaissance: "1983-03-01" };
    const r = principalReliableIdentity(
      [chua],
      { prenom: "Ying Xi Elise", nom: "HU" },
      { nombreDeDetenteurs: 1, cniDuDossier: chua, nomFaitFoi: true }
    );
    expect(r.pourLaFiche?.nom).toBe("HU");
    expect(r.pourLaFiche?.prenoms).toBe("Ying Xi Elise");
    expect(r.reserves.find((x) => x.sujet === "nom")?.texte).toContain("« CHUA »");
    // MARTINEZ is not MARTIN.
    const martinez = { nom: "MARTINEZ", prenoms: "Paul", lieuNaissance: "LYON", dateNaissance: "1970-01-01" };
    const m = principalReliableIdentity(
      [martinez],
      { prenom: "Paul", nom: "MARTIN" },
      { nombreDeDetenteurs: 1, cniDuDossier: martinez, nomFaitFoi: true }
    );
    expect(m.pourLaFiche?.nom).toBe("MARTIN");
    expect(m.reserves.find((x) => x.sujet === "nom")?.texte).toContain("« MARTINEZ »");
    // A compound name is found word by word: « DE LA FONTAINE » bears FONTAINE.
    const fontaine = { nom: "DE LA FONTAINE", prenoms: "Jean", lieuNaissance: "LYON", dateNaissance: "1970-01-01" };
    const f = principalReliableIdentity(
      [fontaine],
      { prenom: "Jean", nom: "FONTAINE" },
      { nombreDeDetenteurs: 1, cniDuDossier: fontaine, nomFaitFoi: true }
    );
    expect(f.pourLaFiche?.nom).toBe("DE LA FONTAINE");
    expect(f.reserves.filter((x) => x.sujet === "nom")).toEqual([]);
    // And « DE LA » read stuck together (« DELA ») stays « DE LA ».
    const dela = { nom: "DELA", prenoms: "Delphine", lieuNaissance: "MACON", dateNaissance: "1994-02-16" };
    const l = principalReliableIdentity(
      [dela],
      { prenom: "Delphine", nom: "DE LA" },
      { nombreDeDetenteurs: 1, cniDuDossier: dela, nomFaitFoi: true }
    );
    expect(l.reserves.filter((x) => x.sujet === "nom")).toEqual([]);
    expect(l.pourLaFiche?.nom).toBe("DELA");
  });

  /** The kept reading of 6094: Mr FERRAGUT CARBONELL's Mexican passport. */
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
  /** The deed of 6094 (its kept reading): Monsieur Xavier FERRAGUT-CARBONELL. */
  const MR_FERRAGUT = { prenom: "Xavier", nom: "FERRAGUT-CARBONELL", dateNaissance: "1941-05-22" };

  it("⚠⚠ ELEVENTH ROUND, the real 6094: a card bearing only HALF of the double name does not « carry » the deed's name; the deed and the MRZ (two angles) keep control", () => {
    // Direction matters: « DE LA FONTAINE » carries FONTAINE, « FERRAGUT » does not carry FERRAGUT-CARBONELL.
    expect(nameContainsWordForWord("DE LA FONTAINE", "FONTAINE")).toBe(true);
    expect(nameContainsWordForWord("FONTAINE", "DE LA FONTAINE")).toBe(false);
    expect(nameContainsWordForWord("FERRAGUT", "FERRAGUT-CARBONELL")).toBe(false);
    expect(nameContainsWordForWord("FERRAGUT-CARBONELL", "FERRAGUT")).toBe(true);
    expect(nameContainsWordForWord("DELA", "DE LA")).toBe(true);
    const r = principalReliableIdentity([PASSPORT_6094], MR_FERRAGUT, {
      nombreDeDetenteurs: 1,
      cniDuDossier: PASSPORT_6094,
      nomFaitFoi: true,
    });
    expect(r.carte).toBe(PASSPORT_6094);
    expect(PASSPORT_6094.nom).toBe("FERRAGUT"); // the stored reading is not modified
    // The full name goes out; the card's first names stay (it read the right line).
    expect(r.pourLaFiche?.nom).toBe("FERRAGUT-CARBONELL");
    expect(r.pourLaFiche?.prenoms).toBe("JAVIER PERE");
    const name = r.reserves.find((x) => x.sujet === "nom");
    expect(name?.texte).toContain(
      "ne porte que « FERRAGUT » du nom que l'acte et la bande optique écrivent en entier (FERRAGUT-CARBONELL)"
    );
    expect(name?.texte).toContain("la carte est à ouvrir avant signature");
    // Never « que la carte et l'acte portent tous deux » on a half name, nor an MRZ that blames the document.
    expect(r.reserves.find((x) => x.sujet === "bande")).toBeUndefined();
    expect(r.reserves.map((x) => x.texte).join(" ")).not.toContain("tous deux");
    expect(identityNeedsAction(r.reserves)).toBe(true);
    // Without the MRZ, the deed keeps control alone, and the text does not mention the MRZ.
    const withoutMrz = principalReliableIdentity([{ ...PASSPORT_6094, mrz: null }], MR_FERRAGUT, {
      nombreDeDetenteurs: 1,
      cniDuDossier: { ...PASSPORT_6094, mrz: null },
      nomFaitFoi: true,
    });
    expect(withoutMrz.pourLaFiche?.nom).toBe("FERRAGUT-CARBONELL");
    expect(withoutMrz.reserves.find((x) => x.sujet === "nom")?.texte).toContain(
      "du nom que l'acte écrit en entier (FERRAGUT-CARBONELL)"
    );
  });

  it("⚠⚠ ELEVENTH ROUND, the real 6094: the MRZ does not carry the CENTURY: a date read 1998-07-14 and an MRZ 980714 are the SAME date, never « 2098 : probablement valide »", () => {
    expect(readMrzExpiry(PASSPORT_6094.mrz)).toEqual({ aammjj: "980714", date: "2098-07-14" });
    const r = principalReliableIdentity([PASSPORT_6094], MR_FERRAGUT, {
      nombreDeDetenteurs: 1,
      cniDuDossier: PASSPORT_6094,
      nomFaitFoi: true,
    });
    const idDocument = r.reserves.find((x) => x.sujet === "piece" && x.texte.includes("1998-07-14"));
    expect(idDocument?.texte).toContain("sa bande optique confirme cette date (98-07-14) sans en dire le siècle");
    expect(idDocument?.texte).toContain("à vérifier carte ouverte avant signature");
    expect(idDocument?.texte).not.toContain("probablement valide");
    expect(idDocument?.texte).not.toContain("2098");
    // An MRZ the checks deem UNREADABLE never contradicts the reading: a future date
    // in the MRZ of a noisy transcription, the past reading stays « à vérifier ».
    const otherDate = { ...PASSPORT_6094, dateExpiration: "2003-10-31" };
    const r2 = principalReliableIdentity([otherDate], MR_FERRAGUT, {
      nombreDeDetenteurs: 1,
      cniDuDossier: otherDate,
      nomFaitFoi: true,
    });
    const idDocument2 = r2.reserves.find((x) => x.sujet === "piece" && x.texte.includes("2003-10-31"));
    expect(idDocument2?.texte).toContain("que la bande optique ne confirme pas");
    expect(idDocument2?.texte).not.toContain("probablement valide");
    // The 6141 keeps its text: its (readable) MRZ states another date, in the future.
    const hu = submissionPersonRecord({ cnis: [ID_CARD_HU_6141] }, MRS_HU, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: null,
      etatCivilGp1: null,
      couple: null,
    });
    expect(hu.reserves.find((x) => x.sujet === "piece" && x.texte.includes("2024-06-13"))?.texte).toContain(
      "sa bande optique dit 2034-06-12"
    );
  });

  /** The stored reading of 6587: Hugo BRUNET's card, pre-2021, with no anomaly. */
  const ID_CARD_BRUNET_6587 = {
    typeDocument: "cni",
    nom: "BRUNET",
    nomNaissance: null,
    nomUsage: null,
    prenoms: "HUGO, GILBERT, FERNAND",
    sexe: "M",
    dateNaissance: "1958-04-23",
    lieuNaissance: "BLOIS",
    nationalite: "Française",
    numeroDocument: "150445120183",
    paysEmetteur: "FRA",
    mrz: "IDFRABRUNET<<<<<<<<<<<<<<<<<<<045012\n1504451201834HUGO<<GILBERT<5804236M6",
    resume: "CNI BRUNET Hugo Gilbert Fernand, né 1958 à Blois, française, n° 150445120183",
  };

  it("⚠⚠ RULE 31, the real 6587: a valid pre-2021 card gets NO reservation on the name", () => {
    // Measured on the real server on 15/09/2026 (second round): the submission
    // wrote « ⚠ La carte lue porte « BRUNET » comme nom, l'acte dit BRUNET :
    // le nom et les prénoms de l'acte sont partis, la carte est à ouvrir avant
    // signature », because the name reader took the first name HUGO for the
    // surname on a two-line MRZ, and the checks raised
    // « nom-different-de-la-bande ». A misread MRZ blames the reading,
    // never the document: and since then, the MRZ is read at the standard's positions.
    const hugo = { prenom: "Hugo Gilbert Fernand", nom: "BRUNET", dateNaissance: "1958-04-23" };
    const r = principalReliableIdentity([ID_CARD_BRUNET_6587], hugo, {
      nombreDeDetenteurs: 2,
      cniDuDossier: ID_CARD_BRUNET_6587,
      nomFaitFoi: true,
    });
    expect(r.carte).toBe(ID_CARD_BRUNET_6587);
    expect(r.reserves).toEqual([]);
    // And the first names that go out are the CARD's, not the deed's.
    expect(r.pourLaFiche?.nom).toBe("BRUNET");
    expect(r.pourLaFiche?.prenoms).toBe("HUGO, GILBERT, FERNAND");
    // All the way to the record.
    const record = submissionPersonRecord({ cnis: [ID_CARD_BRUNET_6587] }, HUGO, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: null,
      couple: { nomDeLAutre: "Antoinette Louise LAMBERT" },
    });
    expect(record.reserves.filter((x) => x.sujet === "nom" || x.sujet === "piece")).toEqual([]);
    expect(record.fiche.nom).toBe("BRUNET");
    expect(record.fiche.prenoms).toBe("HUGO, GILBERT, FERNAND");
  });

  it("⚠⚠ TENTH ROUND, rule zero: the card AND its verified MRZ (BRUNET) do not lose against the deed reading alone (BRUNEM, DUPONT)", () => {
    // Replayed on 16/09/2026 on Mr BRUNET's real card: a deed read
    // « BRUNEM » (one letter) sent the record out under the name BRUNEM with
    // a reservation blaming the CARD (« la carte est à ouvrir »). Two
    // independent, agreeing angles (the printed field, the computed MRZ)
    // keep control; it is the deed reading that is flagged for checking.
    for (const deedName of ["BRUNEM", "DUPONT"]) {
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
      // One action remains: the deed reading must be checked before signature.
      expect(identityNeedsAction(r.reserves)).toBe(true);
    }
    // The case that founded the rule stays as is: the « YING XI » card (6141)
    // whose MRZ says HU, like the deed: the deed keeps control.
    const huIdCard = {
      nom: "YING XI",
      prenoms: "Elise",
      dateNaissance: "1984-09-27",
      lieuNaissance: "BOURG-FICTIF",
      mrz: "IDFRAHU<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n1234567890123YING<XI<ELISE<8409270F1",
    };
    const l = principalReliableIdentity(
      [huIdCard],
      { prenom: "Ying Xi Elise", nom: "HU" },
      { nombreDeDetenteurs: 1, cniDuDossier: huIdCard, nomFaitFoi: true }
    );
    expect(l.pourLaFiche?.nom).toBe("HU");
    // And an UNVERIFIED MRZ (transcription with no format) does not make the card win against the deed.
    const idCardWithoutMrz = { ...ID_CARD_BRUNET_6587, mrz: "BRUNET<<HUGO" };
    const s = principalReliableIdentity(
      [idCardWithoutMrz],
      { prenom: "Hugo", nom: "BRUNEM" },
      { nombreDeDetenteurs: 1, cniDuDossier: idCardWithoutMrz, nomFaitFoi: true }
    );
    expect(s.pourLaFiche?.nom).toBe("BRUNEM");
    expect(s.reserves.find((x) => x.sujet === "nom")?.texte).toContain("la carte est à ouvrir avant signature");
  });

  it("⚠ an MRZ read as a FALLBACK (a bare line, no recognised format) never sends the deed's name out in place of the card's", () => {
    // A transcription cut down to its names line alone, writing ANOTHER name:
    // with no recognised format, it is not used to raise « nom-different-de-la-bande »
    // (blocking check), so the card, which carries the deed's name, keeps
    // control: no « nom » reservation, no replaced first names. (The screen's
    // shared reader may say that the transcription does not carry the read name: that is
    // a reservation on the DOCUMENT, not a rewritten name.)
    const idCard = {
      nom: "MARTIN",
      prenoms: "Paul",
      lieuNaissance: "LYON",
      dateNaissance: "1970-01-01",
      mrz: "DURAND<<PAUL<<<<<<<<<<<<<<<<<<",
    };
    const r = principalReliableIdentity(
      [idCard],
      { prenom: "Paul Henri", nom: "MARTIN" },
      { nombreDeDetenteurs: 1, cniDuDossier: idCard, nomFaitFoi: true }
    );
    expect(r.reserves.filter((x) => x.sujet === "nom")).toEqual([]);
    expect(r.pourLaFiche?.nom).toBe("MARTIN");
    expect(r.pourLaFiche?.prenoms).toBe("Paul");
  });

  /** The two stored readings of 6963: same card, two dates. */
  const RECTO_6963 = {
    nom: "DE LA",
    prenoms: "DELPHINE, MAELA, MATHILDE",
    dateNaissance: "1984-02-16",
    lieuNaissance: "MACON",
    sexe: "F",
    dateExpiration: "2031-04-08",
    mrz: "IDFRABX73KQMR50<<<<<<<<<<<<<<<\n9402168F3104080FRA<<<<<<<<<<<2\nDE<LA<<DELPHINE<MAELA<MATHILDE",
  };
  const VERSO_6963 = { ...RECTO_6963, prenoms: "DELPHINE MAELA MATHILDE", dateNaissance: "1994-02-16" };

  it("⚠⚠ 6963: two birth dates read, the MRZ validates 1994 through its check digit", () => {
    const r = principalReliableIdentity(
      [RECTO_6963, VERSO_6963],
      { prenom: "Delphine", nom: "DE LA" },
      {
        nombreDeDetenteurs: 99,
        cniDuDossier: null,
        nomFaitFoi: false,
      }
    );
    expect(r.carte).toBe(RECTO_6963);
    expect(r.pourLaFiche?.dateNaissance).toBe("1994-02-16");
    const date = r.reserves.find((x) => x.sujet === "date-naissance");
    expect(date?.texte).toContain("1984-02-16, 1994-02-16");
    expect(date?.texte).toContain("1994-02-16 est partie");
    expect(date?.texte).toContain("chiffre de contrôle");
    // The order of the readings changes nothing: the MRZ decides.
    expect(
      principalReliableIdentity(
        [VERSO_6963, RECTO_6963],
        { prenom: "Delphine", nom: "DE LA" },
        {
          nombreDeDetenteurs: 99,
          cniDuDossier: null,
          nomFaitFoi: false,
        }
      ).pourLaFiche?.dateNaissance
    ).toBe("1994-02-16");
    // And all the way to the manager's record (submissionLegalEntityRecord goes through it).
    const built = submissionLegalEntityRecord(
      {
        cnis: [RECTO_6963, VERSO_6963],
        kbis: {
          raisonSociale: "SCI HDV",
          formeJuridique: "Société civile immobilière",
          siren: "111 222 337",
          capital: "400,00 Euros",
          siege: "5 allée des Cerisiers 21000 Dijon",
          representants: [{ nom: "DE LA Delphine, Maela, Mathilde", qualite: "Gérant" }],
          dateExtrait: "2026-08-24",
          greffe: "Dijon",
        },
      },
      { raisonSociale: "SCI HDV" },
      null,
      null
    );
    expect(built?.gerant?.fiche.informations_personnelles_date_naissance).toBe("1994-02-16");
    expect(built?.gerant?.reserves.some((x) => x.sujet === "date-naissance")).toBe(true);
  });

  it("two dates that neither the MRZ nor the deed settles: the record goes out WITHOUT a date, and says so", () => {
    const a = { nom: "MARTIN", prenoms: "Paul", dateNaissance: "1970-01-01" };
    const b = { nom: "MARTIN", prenoms: "Paul", dateNaissance: "1971-01-01" };
    const r = principalReliableIdentity(
      [a, b],
      { prenom: "Paul", nom: "MARTIN" },
      { nombreDeDetenteurs: 1, cniDuDossier: a, nomFaitFoi: true }
    );
    expect(r.pourLaFiche?.dateNaissance).toBeUndefined();
    expect(r.reserves.find((x) => x.sujet === "date-naissance")?.texte).toContain("SANS date de naissance");
    // A deed confirming one of the two settles it, failing an MRZ.
    const withDeed = principalReliableIdentity(
      [a, b],
      { prenom: "Paul", nom: "MARTIN", dateNaissance: "1971-01-01" },
      {
        nombreDeDetenteurs: 1,
        cniDuDossier: a,
        nomFaitFoi: true,
      }
    );
    expect(withDeed.pourLaFiche?.dateNaissance).toBe("1971-01-01");
    expect(withDeed.reserves.find((x) => x.sujet === "date-naissance")?.texte).toContain("l'acte confirme");
  });
});

describe("submissionPersonRecord: the deed prevails when GP1 contradicts it on civil status", () => {
  it("⚠⚠ GP1 « Marié(e) » with no named spouse against a « Célibataire » deed: the record goes out single, and says so", () => {
    const r = submissionPersonRecord(
      {},
      { prenom: "Marie", nom: "MOROZOV", statutMatrimonial: "Célibataire" },
      {
        nombreDeDetenteurs: 1,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: null },
        couple: null,
      }
    );
    expect(r.fiche.situation_maritale).toBe("celibataire");
    expect(r.fiche.nom_conjoint).toBeUndefined();
    expect(r.etatCivil).toEqual({
      situation: "celibataire",
      source: "acte",
      contradiction: { gp1: "Marié(e)", acte: "Célibataire", conjointGp1: null },
    });
    expect(r.reserves.find((x) => x.sujet === "etat-civil")?.texte).toBe(
      "GP1 porte « Marié(e) » pour Marie MOROZOV ; l'acte le dit « Célibataire ». L'acte fait foi : sa fiche part avec la situation de l'acte. La fiche GP1 est à vérifier."
    );
  });

  it("GP1 « Célibataire » against a « Mariée » deed: the record goes out married (the deed), without a spouse", () => {
    const r = submissionPersonRecord({}, ANTOINETTE, {
      nombreDeDetenteurs: 1,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: { situationFamiliale: "Célibataire", nomConjoint: null },
      couple: null,
    });
    expect(r.fiche.situation_maritale).toBe("marie");
    expect(r.etatCivil.source).toBe("acte");
    expect(r.etatCivil.contradiction?.gp1).toBe("Célibataire");
  });

  it("GP1 and the deed agreeing, or the deed silent: GP1 holds the holder's civil status, spouse included", () => {
    const agreement = submissionPersonRecord({}, HUGO, {
      nombreDeDetenteurs: 1,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: "Antoinette LAMBERT" },
      couple: null,
    });
    expect(agreement.fiche.situation_maritale).toBe("marie");
    expect(agreement.fiche.nom_conjoint).toBe("Antoinette LAMBERT");
    expect(agreement.etatCivil).toEqual({ situation: "marie", source: "gp1", contradiction: null });
    const silent = submissionPersonRecord(
      {},
      { prenom: "Samira", nom: "HADDOUCHE" },
      {
        nombreDeDetenteurs: 1,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: "Mr Amar HAMIDI" },
        couple: null,
      }
    );
    expect(silent.fiche.situation_maritale).toBe("marie");
    expect(silent.fiche.nom_conjoint).toBe("Mr Amar HAMIDI");
    // GP1 with no recognised status: the deed, and the GP1 spouse is kept.
    const gp1Silent = submissionPersonRecord({}, ANTOINETTE, {
      nombreDeDetenteurs: 1,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: { situationFamiliale: null, nomConjoint: "Hugo BRUNET" },
      couple: null,
    });
    expect(gp1Silent.fiche.situation_maritale).toBe("marie");
    expect(gp1Silent.fiche.nom_conjoint).toBe("Hugo BRUNET");
    expect(gp1Silent.etatCivil.source).toBe("acte");
  });

  it("⚠⚠ FOURTEENTH ROUND (decision 15): a silent deed and GP1 « Célibataire » (its default value): NOTHING is set, it is said, one action; another GP1-only statement does not go out either (decision 16 a), said differently", () => {
    const silentSingle = submissionPersonRecord(
      {},
      { prenom: "Hugo Gilbert Fernand", nom: "BRUNET" },
      {
        nombreDeDetenteurs: 2,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: { situationFamiliale: "Célibataire", nomConjoint: null },
        couple: null,
      }
    );
    expect(silentSingle.fiche.situation_maritale).toBeUndefined();
    expect(silentSingle.fiche.belgique_situation_maritale).toBeUndefined();
    expect(silentSingle.fiche.nom_conjoint).toBeUndefined();
    expect(silentSingle.etatCivil).toEqual({
      situation: null,
      source: null,
      contradiction: null,
      defautGp1NonRetenu: "Célibataire",
    });
    const caveat = silentSingle.reserves.find((x) => x.sujet === "situation-non-posee");
    expect(caveat?.texte).toBe(
      "Situation matrimoniale de Hugo Gilbert Fernand BRUNET non énoncée par l'acte ; GP1 dit « Célibataire », valeur par défaut non retenue : la case reste vide, à renseigner chez MyNotary."
    );
    expect(recordNeedsAction(silentSingle.reserves)).toBe(true);
    // GP1 « Veuve » on a silent deed: GP1 alone sends nothing out either
    // (decision 16 a of 16/09/2026), but it is not « the default
    // value »: the reservation says it differently, one action.
    const widow = submissionPersonRecord(
      {},
      { prenom: "Marie", nom: "DUPONT" },
      {
        nombreDeDetenteurs: 1,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: { situationFamiliale: "Veuve", nomConjoint: null },
        couple: null,
      }
    );
    expect(widow.fiche.situation_maritale).toBeUndefined();
    expect(widow.etatCivil.defautGp1NonRetenu).toBe("Veuve");
    expect(widow.reserves.find((x) => x.sujet === "situation-non-posee")?.texte).toBe(
      "Situation matrimoniale de Marie DUPONT non énoncée par l'acte ; GP1 dit « Veuve », l'acte ne le dit pas : GP1 seul ne fait partir aucune situation, la case reste vide, à renseigner chez MyNotary pièce ouverte."
    );
    // GP1 « Marié(e) » WITHOUT a named spouse: same; WITH a named spouse, GP1 remains a source (retained 2).
    const marriedWithoutSpouse = submissionPersonRecord(
      {},
      { prenom: "Marie", nom: "DUPONT" },
      {
        nombreDeDetenteurs: 1,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: null },
        couple: null,
      }
    );
    expect(marriedWithoutSpouse.fiche.situation_maritale).toBeUndefined();
    expect(marriedWithoutSpouse.reserves.find((x) => x.sujet === "situation-non-posee")?.texte).toContain(
      "GP1 dit « Marié(e) » sans nommer de conjoint"
    );
    const marriedWithSpouse = submissionPersonRecord(
      {},
      { prenom: "Marie", nom: "DUPONT" },
      {
        nombreDeDetenteurs: 1,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: { situationFamiliale: "Marié(e)", nomConjoint: "Jean DURAND" },
        couple: null,
      }
    );
    expect(marriedWithSpouse.fiche.situation_maritale).toBe("marie");
    expect(marriedWithSpouse.fiche.nom_conjoint).toBe("Jean DURAND");
    expect(marriedWithSpouse.etatCivil.source).toBe("gp1");
    // The deed that SAYS single: the deed, not the default value.
    const singleDeed = submissionPersonRecord(
      {},
      { prenom: "Fabrice", nom: "ROZE", statutMatrimonial: "Célibataire" },
      {
        nombreDeDetenteurs: 1,
        estLeTitulaireGp1: true,
        coordonnees: null,
        etatCivilGp1: { situationFamiliale: "Célibataire", nomConjoint: null },
        couple: null,
      }
    );
    expect(singleDeed.fiche.situation_maritale).toBe("celibataire");
    expect(singleDeed.reserves.some((x) => x.sujet === "situation-non-posee")).toBe(false);
  });
});

describe("submissionLegalEntityRecord: the company, its manager, its legal-entity record (6963)", () => {
  const KBIS_6963 = {
    siren: "111222337",
    raisonSociale: "SCI HDV",
    formeJuridique: "Société civile immobilière",
    capital: "400,00 Euros",
    siege: "8 Rue des Ajoncs 21200 Beaune",
    greffe: "Dijon",
    dateExtrait: null,
    representants: [
      { nom: "DE LA Delphine, Maela, Mathilde", qualite: "Gérant - Associé indéfiniment responsable" },
      { nom: "LE GUÉNNEC Sébastien", qualite: "Associé indéfiniment responsable" },
    ],
  };
  const ID_CARD_DE_LA = {
    typeDocument: "cni",
    nom: "DE LA",
    prenoms: "DELPHINE, MAELA, MATHILDE",
    sexe: "F",
    dateNaissance: "1984-02-16",
    lieuNaissance: "MACON",
    nationalite: "FRA",
  };
  const SCI_HDV = { type: "societe", raisonSociale: "SCI HDV" };
  const contactDetails = { email: "delphine@exemple.fr", telephone: "06 12 34 56 78" };

  it("the manager from her card, GP1 holding her as owner: her contact details are the file's", () => {
    const r = submissionLegalEntityRecord(
      {
        acte: { detenteurs: [SCI_HDV] },
        kbis: KBIS_6963,
        cnis: [ID_CARD_DE_LA],
        statuts: { objet: "La gestion", dateStatuts: "2019-11-04" },
      },
      SCI_HDV,
      contactDetails,
      { bailleurPrenom: "Delphine", bailleurNom: "DE LA" }
    );
    expect(r).not.toBeNull();
    expect(r!.societe.nom).toBe("SCI HDV");
    expect(r!.gerant).toMatchObject({
      nomKbis: "DE LA Delphine, Maela, Mathilde",
      qualite: "Gérant - Associé indéfiniment responsable",
      estLeBailleurGp1: true,
      nom: "DELPHINE, MAELA, MATHILDE DE LA",
      sexe: "femme",
      email: "delphine@exemple.fr",
      telephone: "+33612345678",
    });
    expect(r!.gerant!.carte).toBe(ID_CARD_DE_LA);
    expect(r!.gerant!.fiche).toMatchObject({ nom: "DE LA", prenoms: "DELPHINE, MAELA, MATHILDE", incapacite: "non" });
    expect(r!.ficheMorale).toMatchObject({
      personne_morale_denomination: "SCI HDV",
      siren: "111222337",
      personne_morale_ville_rcs: "Dijon",
      representant_nom: "DE LA",
      representant_prenom: "DELPHINE, MAELA, MATHILDE",
      representant_civilite: "femme",
      representant_qualite: "representant_qualite_gerant",
      email: "delphine@exemple.fr",
      personne_morale_objet_social: "La gestion",
    });
  });

  it("no card nor GP1: the Kbis capitals split surname and first names, no email", () => {
    const r = submissionLegalEntityRecord({ kbis: KBIS_6963 }, SCI_HDV, contactDetails, null);
    expect(r!.gerant).toMatchObject({ estLeBailleurGp1: false, carte: null, email: null, telephone: null });
    expect(r!.gerant!.fiche).toMatchObject({ nom: "DE LA", prenoms: "Delphine, Maela, Mathilde" });
    // The company keeps the file's contact details as contact.
    expect(r!.ficheMorale.email).toBe("delphine@exemple.fr");
  });

  it("⚠ the file's RIB is the company's: it does not give its address to the manager", () => {
    const rib = { titulaire: "SCI HDV", adresse: "8 rue des Ajoncs 21200 Beaune", iban: null, bic: null, banque: null };
    const r = submissionLegalEntityRecord({ kbis: KBIS_6963, rib }, SCI_HDV, null, null);
    expect(r!.gerant!.fiche.adresse).toBeUndefined();
    const inManagerName = submissionLegalEntityRecord(
      { kbis: KBIS_6963, rib: { ...rib, titulaire: "Delphine DE LA" } },
      SCI_HDV,
      null,
      null
    );
    expect(inManagerName!.gerant!.fiche.adresse).toMatchObject({ codePostal: "21200" });
  });

  it("no Kbis nor company name: nothing; named by the deed alone: the company with its reservation, no manager", () => {
    expect(submissionLegalEntityRecord({}, { raisonSociale: null }, null, null)).toBeNull();
    const r = submissionLegalEntityRecord({}, SCI_HDV, null, null);
    expect(r!.societe.nom).toBe("SCI HDV");
    expect(r!.societe.reserve).toBeTruthy();
    expect(r!.gerant).toBeNull();
    expect(r!.ficheMorale.representant_nom).toBeUndefined();
  });

  it("⚠⚠ TENTH ROUND: a single Kbis read and TWO companies in the deed: the second goes out from the deed alone, with its reservation, never with the first one's manager", () => {
    const SCI_OTHER = { type: "societe", raisonSociale: "SCI AUTRE" };
    // A single company: the only Kbis is its own even if the names differ (as before).
    const aloneOne = submissionLegalEntityRecord({ kbis: KBIS_6963 }, SCI_OTHER, null, null, { societesDansLActe: 1 });
    expect(aloneOne!.societe.nom).toBe("SCI HDV");
    expect(aloneOne!.gerant?.nomKbis).toBe("DE LA Delphine, Maela, Mathilde");
    // Two companies: the one the Kbis names receives it; the other goes out from the deed alone.
    const hdv = submissionLegalEntityRecord({ kbis: KBIS_6963 }, SCI_HDV, null, null, { societesDansLActe: 2 });
    expect(hdv!.societe.nom).toBe("SCI HDV");
    expect(hdv!.societe.kbis).not.toBeNull();
    expect(hdv!.gerant?.nomKbis).toBe("DE LA Delphine, Maela, Mathilde");
    const other = submissionLegalEntityRecord({ kbis: KBIS_6963 }, SCI_OTHER, null, null, { societesDansLActe: 2 });
    expect(other!.societe.nom).toBe("SCI AUTRE");
    expect(other!.societe.kbis).toBeNull();
    expect(other!.gerant).toBeNull();
    expect(other!.ficheMorale.personne_morale_denomination).toBe("SCI AUTRE");
    expect(other!.ficheMorale.siren).toBeUndefined();
    expect(other!.ficheMorale.representant_nom).toBeUndefined();
    expect(other!.societe.reserve).toContain("Le Kbis lu du dossier décrit une autre société (SCI HDV)");
    expect(other!.societe.reserve).toContain("aucun Kbis n'apparie SCI AUTRE");
    // By the number, a second company is matched even under another name.
    const byNumber = submissionLegalEntityRecord(
      { kbis: KBIS_6963 },
      { raisonSociale: "SOCIETE DU PORT", siret: "111 222 337" },
      null,
      null,
      { societesDansLActe: 2 }
    );
    expect(byNumber!.societe.kbis).not.toBeNull();
    expect(byNumber!.societe.nom).toBe("SCI HDV");
  });

  it("⚠⚠ ELEVENTH ROUND: the deed's citation and the articles describe only the company they NAME: the second gets neither the registry nor the corporate purpose of the first", () => {
    const SCI_BETA = { type: "societe", raisonSociale: "SCI BETA ESSAI REVUE" };
    const citation =
      "La Société dénommée SCI HDV, Société civile immobilière au capital de 400,00 €, dont le siège est à BEAUNE (21200), identifiée au SIREN sous le numéro 111222337 et immatriculée au Registre du Commerce et des Sociétés de DIJON.";
    const statuses = {
      raisonSociale: "SCI HDV",
      objet: "Société civile immobilière ayant pour objet l'acquisition d'immeubles",
      dateStatuts: "2019-11-04",
    };
    const ext = { acte: { detenteurs: [SCI_HDV, SCI_BETA], citationAcquereur: citation }, kbis: KBIS_6963, statuts: statuses };
    // The one the sentence and the articles name: registry and corporate purpose set.
    const hdv = submissionLegalEntityRecord(ext, SCI_HDV, null, null, { societesDansLActe: 2 });
    expect(hdv!.ficheMorale.personne_morale_objet_social).toBe(statuses.objet);
    expect(hdv!.ficheMorale.personne_morale_date_statuts).toBe("2019-11-04");
    // The second, described by nothing: no RCS city, no corporate purpose, no articles date,
    // and the reservation says « inconnu » only of what is missing.
    const beta = submissionLegalEntityRecord(ext, SCI_BETA, null, null, { societesDansLActe: 2 });
    expect(beta!.ficheMorale.personne_morale_denomination).toBe("SCI BETA ESSAI REVUE");
    expect(beta!.ficheMorale.personne_morale_ville_rcs).toBeUndefined();
    expect(beta!.ficheMorale.personne_morale_objet_social).toBeUndefined();
    expect(beta!.ficheMorale.personne_morale_date_statuts).toBeUndefined();
    expect(beta!.societe.lignes.find((l) => l.cle === "greffe")?.valeur).toBeNull();
    expect(beta!.societe.reserve).toContain(
      "ni le greffe, ni le capital à jour, ni le nom du gérant qui signera ne sont connus pour elle"
    );
    // A company ALONE in the deed: the sentence and the articles are its own (as before), even if the
    // company name is spelled differently.
    const aloneOne = submissionLegalEntityRecord(
      { acte: { citationAcquereur: citation }, statuts: statuses },
      { raisonSociale: "HDV" },
      null,
      null,
      { societesDansLActe: 1 }
    );
    expect(aloneOne!.ficheMorale.personne_morale_ville_rcs).toBe("DIJON");
    expect(aloneOne!.ficheMorale.personne_morale_objet_social).toBe(statuses.objet);
    // And a company named by the sentence gets its registry, without a Kbis, the reservation no longer saying « ni le greffe ».
    const namedWithoutKbis = submissionLegalEntityRecord({ acte: { citationAcquereur: citation } }, SCI_HDV, null, null, {
      societesDansLActe: 2,
    });
    expect(namedWithoutKbis!.ficheMorale.personne_morale_ville_rcs).toBe("DIJON");
    expect(namedWithoutKbis!.societe.reserve).not.toContain("ni le greffe");
    expect(namedWithoutKbis!.societe.reserve).toContain("ni le capital à jour, ni le nom du gérant qui signera ne sont connus.");
    expect(deedQuoteNamesCompany(citation, "SCI HDV")).toBe(true);
    expect(deedQuoteNamesCompany(citation, "SCI BETA ESSAI REVUE")).toBe(false);
    expect(deedQuoteNamesCompany(citation, null)).toBe(false);
    expect(deedQuoteNamesCompany(null, "SCI HDV")).toBe(false);
  });
});

/* ═══ The fourth round (15/09/2026) ═══ */

describe("⚠⚠ NO LINK ON A FALLBACK: gp1NonPrincipalSpouse with a guessed holder", () => {
  it("titulaireSur: false (GP1 names an owner the deed does not name): never a spouse, whatever GP1 says", () => {
    const gp1 = { situationFamiliale: "Marié(e)", nomConjoint: "Mr Amar HAMIDI" };
    expect(gp1NonPrincipalSpouse(gp1, [HUGO, ANTOINETTE], { titulaire: null, titulaireSur: false })).toBe(false);
    // Sure: the spouse is retained (the deed says nothing other than married about the holder).
    expect(gp1NonPrincipalSpouse(gp1, [HUGO, ANTOINETTE], { titulaire: HUGO, titulaireSur: true })).toBe(true);
    expect(gp1NonPrincipalSpouse(gp1, [HUGO, ANTOINETTE], { titulaire: HUGO })).toBe(true);
  });
});

describe('⚠⚠ "AUCUN LOT ANNEXE" ON BOTH SOURCES: annexLotsDeclaration and GP1\'s annexes sentence', () => {
  const APARTMENT: Lot = { num: "12", nature: "appartement", description: "un appartement" };
  const STORAGE_ROOM: Lot = { num: "140", nature: "cellier", description: "un cellier" };

  it("GP1 entrusts « Cave, Garage » and the deed designates only the dwelling: `aucun` stays what the deed says, the missing ones are named", () => {
    const d = annexLotsDeclaration([APARTMENT], [], "Cave, Garage");
    expect(d.aucun).toBe(true);
    expect(d.confieesParGp1Introuvables).toEqual(["cave", "garage"]);
  });

  it("GP1 entrusts « Cellier » and the deed contains the storeroom: nothing missing", () => {
    const d = annexLotsDeclaration([APARTMENT, STORAGE_ROOM], [], "Cellier");
    expect(d.aucun).toBe(false);
    expect(d.confieesParGp1Introuvables).toEqual([]);
  });

  it("GP1 silent, or no third argument: no annex entrusted, nothing missing", () => {
    expect(annexLotsDeclaration([APARTMENT], [], null).confieesParGp1Introuvables).toEqual([]);
    expect(annexLotsDeclaration([APARTMENT], []).confieesParGp1Introuvables).toEqual([]);
    expect(annexLotsDeclaration([APARTMENT], [], "  ").confieesParGp1Introuvables).toEqual([]);
  });
});

describe("⚠⚠ THE STABLE KEY OF A PRINCIPAL'S RECORD: principalRecordKey and samePrincipalRecordKey", () => {
  it("⚠⚠ the key is read on the record as it goes out (surname, first names, birth under ITS MyNotary identifier), without accents or capitals", () => {
    // Fifth round, 15/09/2026: the key read `date_naissance`, a key
    // that `buildNaturalPersonRecord` NEVER sets (the personne.json schema only
    // knows `informations_personnelles_date_naissance`): the date never
    // decided, and two namesakes had the same key. The key is
    // built here from the REAL RESULT of `buildNaturalPersonRecord`.
    const record = buildNaturalPersonRecord(
      { type: "physique", prenom: "Antoinette Louise", nom: "Lambert", dateNaissance: "1951-04-12", quotePart: "100%" },
      null,
      null,
      null
    );
    expect(record.date_naissance).toBeUndefined();
    expect(record.informations_personnelles_date_naissance).toBe("1951-04-12");
    expect(principalRecordKey(record)).toBe("LAMBERT|ANTOINETTE LOUISE|1951-04-12");
    // Two namesakes (father and son): the date decides, the keys differ.
    const father = buildNaturalPersonRecord(
      { type: "physique", prenom: "Jean", nom: "MARTIN", dateNaissance: "1950-01-01", quotePart: "100%" },
      null,
      null,
      null
    );
    const son = buildNaturalPersonRecord(
      { type: "physique", prenom: "Jean", nom: "MARTIN", dateNaissance: "1982-09-21", quotePart: "100%" },
      null,
      null,
      null
    );
    expect(principalRecordKey(father)).toBe("MARTIN|JEAN|1950-01-01");
    expect(principalRecordKey(son)).toBe("MARTIN|JEAN|1982-09-21");
    expect(samePrincipalRecordKey(principalRecordKey(father), principalRecordKey(son))).toBe(false);
    // A hand-made key keeps the old field name.
    expect(principalRecordKey({ nom: "LE GUÉNNEC", prenoms: "Sébastien" })).toBe("LE GUENNEC|SEBASTIEN|");
    expect(principalRecordKey({ nom: "Lambert", prenoms: "Antoinette Louise", date_naissance: "1951-04-12" })).toBe(
      "LAMBERT|ANTOINETTE LOUISE|1951-04-12"
    );
    expect(principalRecordKey({})).toBe("||");
  });

  it("same name and same date: the same principal, whatever the first names; different dates: two namesakes", () => {
    expect(samePrincipalRecordKey("BRUNET|HUGO GILBERT FERNAND|1947-03-09", "BRUNET|HUGO|1947-03-09")).toBe(true);
    expect(samePrincipalRecordKey("BRUNET|HUGO|1947-03-09", "BRUNET|HUGO|1950-01-01")).toBe(false);
  });

  it("no date on one side: the first names decide (« prénom nom », word order not counting); two brothers are not confused", () => {
    expect(samePrincipalRecordKey("BRUNET|HUGO GILBERT FERNAND|", "BRUNET|HUGO|1947-03-09")).toBe(true);
    expect(samePrincipalRecordKey("LAMBERT|ANTOINETTE LOUISE|", "LAMBERT|ANTOINETTE|")).toBe(true);
    expect(samePrincipalRecordKey("MARTIN|PAUL|", "MARTIN|PIERRE|")).toBe(false);
    expect(samePrincipalRecordKey("MARTIN|PAUL|", "DURAND|PAUL|")).toBe(false);
    expect(samePrincipalRecordKey("||", "||")).toBe(false);
    // No first names on either side and same name: the same person (an older, silent record).
    expect(samePrincipalRecordKey("MARTIN||", "MARTIN||")).toBe(true);
  });
});

describe("⚠⚠ THE CIVIL-STATUS QUESTIONS THAT CAN GO STALE and the link labels: pinned on the schemas", () => {
  it("every expirable question exists in personne.json, and buildNaturalPersonRecord does set them (spouse name, regime, usage name)", () => {
    const ids = new Set((naturalPersonJson as { questions: Array<{ id: string }> }).questions.map((q) => q.id));
    for (const q of PERISHABLE_CIVIL_STATUS_QUESTIONS) expect(ids.has(q.id), q.id).toBe(true);
    const record = buildNaturalPersonRecord(
      {
        type: "physique",
        prenom: "Antoinette Louise",
        nom: "LAMBERT",
        nomUsage: "BRUNET",
        statutMatrimonial: "Mariée sous le régime de la communauté légale",
        mariageDate: "14 juin 1980",
        quotePart: "100%",
      },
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
        quotePart: "100%",
      },
      null,
      null,
      null
    );
    for (const q of PERISHABLE_CIVIL_STATUS_QUESTIONS) {
      expect(record[q.id] !== undefined || foreign[q.id] !== undefined, q.id).toBe(true);
    }
    expect(foreign.regime_matrimonial_autre).toBe("régime légal suisse de la participation aux acquêts");
  });

  it("the marriage link labels cover every question marriageLinkAnswers sets", () => {
    const q = marriageLinkAnswers({
      lieu: "BESANCON (25000)",
      date: "11 avril 2009",
      regime: "communauté réduite aux acquêts",
      pays: null,
    });
    for (const id of Object.keys(q ?? {})) expect(MARRIAGE_LINK_QUESTION_LABELS[id], id).toBeTruthy();
    // And those of decision 14: the named contract, the modification, foreign law.
    const full = marriageLinkAnswers({
      lieu: "STRASBOURG (67000)",
      date: "16 juin 2017",
      regime:
        "Mariée sous le régime de la séparation de biens aux termes du contrat de mariage reçu par Maître Mireille VASSEUR, notaire à STRASBOURG (67000), le 2 mai 2017. Ce régime n'a subi aucune modification.",
    });
    for (const id of Object.keys(full ?? {})) expect(MARRIAGE_LINK_QUESTION_LABELS[id], id).toBeTruthy();
    const swiss = marriageLinkAnswers({ regime: "Marié sous le régime légal suisse de la participation aux acquêts" });
    for (const id of Object.keys(swiss ?? {})) expect(MARRIAGE_LINK_QUESTION_LABELS[id], id).toBeTruthy();
  });
});

describe("⚠⚠ DECISION 14 down to the principal's record: 6836 (foreign law) and what we say about it", () => {
  it("the record of both 6836 spouses goes out « autre » + the wording, the link carries the text, and the reservation says so", () => {
    const statement = "Marié sous le régime légal suisse de la participation aux acquêts";
    const HAO = { type: "physique", prenom: "Hao", nom: "CHEN", statutMatrimonial: statement };
    const LAN = { type: "physique", prenom: "Lan", nom: "XU", statutMatrimonial: statement };
    const r = submissionPersonRecord({ acte: { detenteurs: [HAO, LAN] } }, HAO, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: null,
      couple: { nomDeLAutre: "Lan XU" },
    });
    expect(r.fiche.regime_matrimonial).toBe("autre");
    expect(r.fiche.regime_matrimonial_autre).toBe("régime légal suisse de la participation aux acquêts");
    // Nothing « non posé »: the regime IS set, as text; and the note says so.
    expect(r.reserves.find((x) => x.sujet === "regime")).toBeUndefined();
    expect(r.reserves.find((x) => x.sujet === "regime-precision")?.texte).toContain("régime de droit étranger");
    expect(r.reserves.find((x) => x.sujet === "regime-precision")?.texte).toContain("jamais sous un code français");
    // The marriage link: the text, never the French family.
    const q = marriageLinkAnswers(holdersMarriage([HAO, LAN]));
    expect(q).toEqual({ regime_matrimonial_etranger: "régime légal suisse de la participation aux acquêts" });
  });

  it("the second angle goes through extraction: the deed's appearance clause read by submissionPersonRecord and by holdersMarriage (6312)", () => {
    const citation =
      "Monsieur et Madame FAURE mariés à la Mairie de VIENTIANE (LAOS), le 5 août 2010, sous le régime légal de la communauté de biens réduite aux acquêts, à défaut de contrat de mariage préalable à leur union, lequel régime n'a subi aucune modification conventionnelle ou judiciaire.";
    const FAURE = {
      type: "physique",
      prenom: "Jean-Baptiste",
      nom: "FAURE",
      statutMatrimonial: "communauté de biens réduite aux acquêts",
      mariageLieu: "VIENTIANE (LAOS)",
      mariageDate: "2010-08-05",
    };
    const KEO = {
      type: "physique",
      prenom: "Sophea",
      nom: "KEO",
      nomUsage: "FAURE",
      statutMatrimonial: "communauté de biens réduite aux acquêts",
      mariageLieu: "VIENTIANE (LAOS)",
      mariageDate: "2010-08-05",
    };
    const ext = { acte: { detenteurs: [FAURE, KEO], citationAcquereur: citation } };
    const r = submissionPersonRecord(ext, FAURE, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: null,
      couple: { nomDeLAutre: "Sophea KEO" },
    });
    expect(r.fiche.regime_matrimonial).toBe("sans_contrat_apres_1966");
    expect(r.reserves.find((x) => x.sujet === "regime")).toBeUndefined();
    // Without the appearance clause: the short form does not say whether there is a contract, nothing is set.
    const shortOne = submissionPersonRecord({ acte: { detenteurs: [FAURE, KEO] } }, FAURE, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: true,
      coordonnees: null,
      etatCivilGp1: null,
      couple: { nomDeLAutre: "Sophea KEO" },
    });
    expect(shortOne.fiche.regime_matrimonial).toBeUndefined();
    expect(shortOne.reserves.find((x) => x.sujet === "regime")?.texte).toContain("sans dire s'il y a contrat");
    // The link: no contract, not modified, from the appearance clause.
    const q = marriageLinkAnswers(holdersMarriage([FAURE, KEO], citation));
    expect(q).toMatchObject({
      date_mariage: "2010-08-05",
      regime_matrimonial_libre: "communaute",
      contrat_mariage: "non",
      changement_regime: "non",
    });
    // The country: Laos is not in the country table, nothing is invented.
    expect(q?.pays_mariage).toBeUndefined();
  });
});

/**
 * ⚠⚠ TENTH ROUND (16/09/2026): THE PELLAN / MOULIN COUPLE OF 6029, RECOGNISED
 * BY THE PRE-PROJECT SCREEN, IS AGAIN RECOGNISED BY THE SUBMISSION.
 *
 * The real stored reading: the deed says both are « Marié sous le régime de la
 * communauté légale de biens réduite aux acquêts » (married on the same day in
 * the same town), with no usage name; Mrs MOULIN's card carries PELLAN
 * in its « nom d'usage » field (the summary writes no « ép. »); the standalone
 * journey has no GP1. Two causes of the loss: (1) GP1 writing the wife
 * under her FIRST compound first name and her married name (« Marie-Claire
 * PELLAN ») was « same person » by first names alone, and the usage name
 * inference was never attempted; (2) without GP1, the card's FIELD
 * did not enter the couple (only the « ép. » mention was read).
 */
describe("⚠⚠ TENTH ROUND: the real 6029, the PELLAN / MOULIN couple", () => {
  const PELLAN = {
    type: "physique",
    prenom: "Bertrand Philippe",
    nom: "PELLAN",
    statutMatrimonial: "Marié sous le régime de la communauté légale de biens réduite aux acquêts",
    mariageLieu: "LIMOGES (87000)",
    mariageDate: "9 octobre 1971",
  };
  const MOULIN = {
    type: "physique",
    prenom: "Marie-Claire Lucette",
    nom: "MOULIN",
    statutMatrimonial: "Marié sous le régime de la communauté légale de biens réduite aux acquêts",
    mariageLieu: "LIMOGES (87000)",
    mariageDate: "9 octobre 1971",
  };
  /** The stored reading of 6029: Mrs MOULIN's card, « nom d'usage » field PELLAN. */
  const ID_CARD_MOULIN = {
    nom: "MOULIN",
    nomNaissance: null,
    nomUsage: "PELLAN",
    prenoms: "Marie, Claire, Lucette",
    sexe: "F",
    dateNaissance: "1949-04-07",
    lieuNaissance: "LIMOGES",
    mrz: "IDFRAHXPKMW4T28<<<<<<<<<<<<<<<<<<<4904070F3111057FRA<<<<<<<<<<<<2MOULIN<<MARIE<CLAIRE<LUCETTE<<",
    resume: "CNI MOULIN Marie, Claire, Lucette, née 1949, française, valide 2031",
    dateExpiration: "2031-11-05",
    numeroDocument: "HXPKMW4T2",
    typeDocument: "cni",
  };
  /** The stored reading of 6029: Mr PELLAN's card. */
  const ID_CARD_PELLAN = {
    nom: "PELLAN",
    nomNaissance: null,
    nomUsage: null,
    prenoms: "BERTRAND, PHILIPPE",
    sexe: "M",
    dateNaissance: "1950-08-14",
    lieuNaissance: "REIMS",
    mrz: "IDFRAPELLAN<<<<<<<<<<<<<<<<<<<<<<<<<<631052\n140363518246BERTRAND<<PHIL50081148M3",
    resume: "CNI PELLAN Bertrand Philippe, né 1950, français, 1,74 m",
    dateExpiration: "2024-03-17",
    numeroDocument: "140363518246",
    typeDocument: "cni",
  };
  const deed = { detenteurs: [PELLAN, MOULIN] };

  it("⚠⚠ (2) without GP1 (standalone journey): the card's « nom d'usage » field gives the candidate name, the deed states the marriage, the couple is established by the names", () => {
    const d = submissionHolders(deed, null);
    expect(d.detenteurs.map((x) => x.nomUsage ?? null)).toEqual([null, null]);
    const r = submissionCouple({ acte: deed, cnis: [ID_CARD_PELLAN, ID_CARD_MOULIN] }, d.detenteurs, null, undefined);
    expect(r.detenteurs[1]).toMatchObject({ nomUsage: "PELLAN" });
    // The bare field does not STATE the marriage: the deed (the named regime) does.
    expect(r.detenteurs[1]?.mariageDitParUnePiece).toBeUndefined();
    expect(deedStatesMarriage(MOULIN.statutMatrimonial)).toBe(true);
    expect(r.couple).toEqual({ premier: 1, second: 0, origine: "acte" });
    expect(r.ecarte).toBeNull();
    // And all the way to the record: both go out married to each other.
    const record = submissionPersonRecord({ acte: deed, cnis: [ID_CARD_PELLAN, ID_CARD_MOULIN] }, MOULIN, {
      nombreDeDetenteurs: 2,
      estLeTitulaireGp1: false,
      coordonnees: null,
      etatCivilGp1: null,
      couple: { nomDeLAutre: "Bertrand Philippe PELLAN", autre: PELLAN },
    });
    expect(record.fiche.situation_maritale).toBe("marie");
    expect(record.fiche.nom_conjoint).toBe("Bertrand Philippe PELLAN");
    expect(record.fiche.informations_personnelles_nom_usage).toBe("PELLAN");
  });

  it("⚠⚠ (1) GP1 writes the wife « Marie-Claire PELLAN » (first compound first name + married name): the usage name is inferred, the merge stated, the screen and the submission identical", () => {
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
    // The couple by the names, even without the card.
    const r = submissionCouple({ acte: deed }, d.detenteurs, gp1, undefined);
    expect(r.couple).toEqual({ premier: 1, second: 0, origine: "acte" });
    // The same usage name under « Marie Claire PELLAN » (no hyphen) and
    // under « Lucette PELLAN » (a second first name: the 6587).
    for (const firstName of ["Marie Claire", "Lucette"]) {
      const e = submissionHolders(deed, { ...gp1, coBailleurs: [{ prenom: firstName, nom: "PELLAN" }] });
      expect(e.detenteurs[1]?.nomUsage).toBe("PELLAN");
      expect(e.fusionnesDepuisGp1).toHaveLength(1);
    }
    // GP1 under the BIRTH name (« Marie-Claire MOULIN »): matched, nothing to infer.
    const birth = submissionHolders(deed, {
      ...gp1,
      coBailleurs: [{ prenom: "Marie-Claire", nom: "MOULIN", email: "mc.moulin@exemple.fr" }],
    });
    expect(birth.detenteurs[1]?.nomUsage ?? null).toBeNull();
    expect(birth.detenteurs[1]?.email).toBe("mc.moulin@exemple.fr");
    expect(birth.fusionnesDepuisGp1).toEqual([]);
    // GP1 under a name nothing explains (« Marie-Claire DUPONT »): first
    // names alone no longer match (decision 15, fourteenth round): a
    // separate principal, named only by GP1, and it is returned to be stated.
    const unknown = submissionHolders(deed, {
      ...gp1,
      coBailleurs: [{ prenom: "Marie-Claire", nom: "DUPONT", email: "mc.dupont@exemple.fr" }],
    });
    expect(unknown.detenteurs).toHaveLength(3);
    expect(unknown.detenteurs[1]?.nomUsage ?? null).toBeNull();
    expect(unknown.detenteurs[1]?.email ?? null).toBeNull();
    expect(unknown.detenteurs[2]).toMatchObject({
      prenom: "Marie-Claire",
      nom: "DUPONT",
      email: "mc.dupont@exemple.fr",
      __deGp1: true,
    });
    expect(unknown.fusionnesDepuisGp1).toEqual([]);
    expect(unknown.nonFondusParLesPrenoms).toHaveLength(1);
    expect(unknown.nonFondusParLesPrenoms[0]).toMatchObject({ nomGp1: "Marie-Claire DUPONT" });
    expect(unknown.nonFondusParLesPrenoms[0].detenteur).toBe(unknown.detenteurs[1]);
    expect(unknown.nonFondusParLesPrenoms[0].ajoute).toBe(unknown.detenteurs[2]);
    // The GP1 owner themself under that name (« Marie-Claire PELLAN » as
    // owner 1): the same action.
    const owner = submissionHolders(deed, { bailleurPrenom: "Marie-Claire", bailleurNom: "PELLAN", coBailleurs: [] });
    expect(owner.detenteurs[1]?.nomUsage).toBe("PELLAN");
    expect(owner.fusionnesDepuisGp1).toHaveLength(1);
  });

  it("⚠ the safeguard holds: a bare field with a SILENT deed stays « sans source », a widow in the deed stays excluded", () => {
    const silentOnes = {
      detenteurs: [
        { ...PELLAN, statutMatrimonial: null },
        { ...MOULIN, statutMatrimonial: null },
      ],
    };
    const d = submissionHolders(silentOnes, null);
    const r = submissionCouple({ acte: silentOnes, cnis: [ID_CARD_PELLAN, ID_CARD_MOULIN] }, d.detenteurs, null, undefined);
    expect(r.couple).toBeNull();
    expect(r.ecarte).toMatchObject({ premier: 1, second: 0, sansSourceQuiDitLeMariage: true });
    const widow = { detenteurs: [PELLAN, { ...MOULIN, statutMatrimonial: "Veuve de Monsieur Jean PELLAN, non remariée" }] };
    const v = submissionCouple(
      { acte: widow, cnis: [ID_CARD_PELLAN, ID_CARD_MOULIN] },
      submissionHolders(widow, null).detenteurs,
      null,
      undefined
    );
    expect(v.couple).toBeNull();
    expect(v.ecarte?.nonMariesSelonLActe.map((x) => x.index)).toEqual([1]);
    // A field that is only the holder's family name does not make a candidate.
    const sameName = submissionCouple(
      { acte: deed, cnis: [ID_CARD_PELLAN, { ...ID_CARD_MOULIN, nomUsage: "MOULIN" }] },
      submissionHolders(deed, null).detenteurs,
      null,
      undefined
    );
    expect(sameName.detenteurs[1]?.nomUsage ?? null).toBeNull();
    expect(sameName.couple).toBeNull();
  });
});

describe("the deed and GP1 agree there is no annex lot (« non » in GP1)", () => {
  it("declares « aucun lot annexe » for a one-lot deed", () => {
    const r = annexLotsDeclaration([{ num: "7", nature: "Appartement T2" }], [], "non");
    expect(r.confieesParGp1Introuvables).toEqual([]);
    expect(r.aucun).toBe(true);
  });
});

describe("the marital status confirmed on the screen", () => {
  const SILENT: SubmissionHolder = { prenom: "Claire", nom: "TESTARD", statutMatrimonial: null };
  const base = {
    nombreDeDetenteurs: 1,
    estLeTitulaireGp1: true,
    coordonnees: null,
    etatCivilGp1: { situationFamiliale: "Célibataire", nomConjoint: null },
    couple: null,
  };

  it("goes onto the record when the deed is silent, GP1's default still never does", () => {
    const without = submissionPersonRecord({ acte: { detenteurs: [SILENT] } }, SILENT, base);
    expect(without.fiche.situation_maritale).toBeUndefined();
    const confirmed = submissionPersonRecord({ acte: { detenteurs: [SILENT] } }, SILENT, {
      ...base,
      situationConfirmee: "celibataire",
    });
    expect(confirmed.fiche.situation_maritale).toBe("celibataire");
    expect(confirmed.etatCivil.source).toBe("ecran");
    expect(confirmed.reserves.some((x) => x.sujet === "situation-ecran")).toBe(true);
  });

  it("never overrides what the deed states", () => {
    const stated: SubmissionHolder = { ...SILENT, statutMatrimonial: "Divorcée" };
    const r = submissionPersonRecord({ acte: { detenteurs: [stated] } }, stated, { ...base, situationConfirmee: "celibataire" });
    expect(r.fiche.situation_maritale).toBe("divorce");
  });

  it("declares the single link for a person confirmed single, and nothing for a deed that speaks", () => {
    expect(maritalStatusLinkToDeclare(SILENT, "celibataire")).toEqual({ lien: "CELIBATAIRE" });
    expect(maritalStatusLinkToDeclare(SILENT, null)).toMatchObject({ lien: null, motif: "muet" });
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "Divorcée" }, "celibataire")).toMatchObject({ lien: null });
  });
});
