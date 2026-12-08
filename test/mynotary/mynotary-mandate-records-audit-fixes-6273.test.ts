/**
 * THE FIXES OF THE 25/08/2026 AUDIT, locked one by one.
 *
 * Each case rebuilds a defect of file 6273 with fictitious values of the same
 * shape (an area written as a string, a furnished rent, GP1 fees given as an
 * amount and as a rate per m2, a passport bearing a married name). If one of
 * these tests fails, a defect seen on a real mandate is back.
 */
import { describe, expect, it } from "vitest";
import { TERMS } from "../fixtures/agency-terms";

import {
  splitAddressLine,
  lotFloorFromChargeStatement,
  mynotaryMaritalStatusCode,
  matrimonialRegimeCode,
  recognizedButUncodedRegime,
  matrimonialRegimeNote,
  readMatrimonialRegime,
  buildMynotaryPropertyRecord,
  buildNaturalPersonRecord,
  buildMynotaryMandateAnswers,
} from "../../src/mynotary/mynotary-mandate-records";
import { agencyLettingFeesFromGp1 } from "../../src/mandate/agency-mandate-terms";
import { marriageLinkAnswers } from "../../src/mynotary/mynotary-marriage-link";
import { mandateSecurityDeposit, securityDepositMonthsFromGp1 } from "../../src/lease/security-deposit";
import { reconcileWithMrz, verifyMrz } from "../../src/identity/mrz-reader";
import type { Decisions, RecoverableCharges, TitleDeedExtraction, TitleHolder } from "../../src/owner-file/owner-file-types";

/* ─────────────────── splitAddressLine: town and postcode ─────────────── */

describe("splitAddressLine extracts town and postcode from the line", () => {
  it("rejoined GP1 address: '57 Rue d'Alsace 99123 Villeneuve-les-Essais'", () => {
    // 6273 went out with NULL town and postcode on the landlord record.
    expect(splitAddressLine("57 Rue d'Alsace 99123 Villeneuve-les-Essais")).toEqual({
      pays: "France",
      numero: "57",
      rue: "Rue d'Alsace",
      codePostal: "99123",
      ville: "Villeneuve-les-Essais",
    });
  });

  it("notarial form: 'BOURG-LES-ESSAIS (99456) 14 rue du Lieutenant Paul Durand'", () => {
    expect(splitAddressLine("BOURG-LES-ESSAIS (99456) 14 rue du Lieutenant Paul Durand")).toEqual({
      pays: "France",
      numero: "14",
      rue: "rue du Lieutenant Paul Durand",
      codePostal: "99456",
      ville: "BOURG-LES-ESSAIS",
    });
  });

  it("'17 B': the letter belongs to the number, not the street", () => {
    const a = splitAddressLine("17 B Rue des Saules Bâtiment 3 - montée 1", "99123", "VILLENEUVE-LES-ESSAIS");
    expect(a?.numero).toBe("17 B");
    expect(a?.rue).toBe("Rue des Saules Bâtiment 3 - montée 1");
  });

  it("'5 RUE DES CHARMILLES': RUE is not a number letter", () => {
    const a = splitAddressLine("5 RUE DES CHARMILLES 99123 VILLENEUVE-LES-ESSAIS FRANCE");
    expect(a?.numero).toBe("5");
    expect(a?.rue).toBe("RUE DES CHARMILLES");
    expect(a?.codePostal).toBe("99123");
    expect(a?.ville).toBe("VILLENEUVE-LES-ESSAIS");
  });

  it("the postcode and town arguments PREVAIL over inference", () => {
    const a = splitAddressLine("210 CHE DU MOULIN NEUF, 99456 BOURG SUR ESSAIS", "99456", "BOURG SUR ESSAIS");
    expect(a?.codePostal).toBe("99456");
    expect(a?.ville).toBe("BOURG SUR ESSAIS");
    expect(a?.numero).toBe("210");
  });
});

/* ─────────────── marital status and matrimonial regime ───────────────── */

describe("civil status: statements become MyNotary codes", () => {
  it("GP1 'Marié(e)' and deed 'Mariée sous le régime…' give marie", () => {
    expect(mynotaryMaritalStatusCode("Marié(e)")).toBe("marie");
    expect(mynotaryMaritalStatusCode("Mariée sous le régime de la séparation de biens pure et simple")).toBe("marie");
  });

  it("the other statuses, and the unknown one returning null", () => {
    expect(mynotaryMaritalStatusCode("Célibataire")).toBe("celibataire");
    expect(mynotaryMaritalStatusCode("Pacsé(e)")).toBe("pacse");
    expect(mynotaryMaritalStatusCode("En instance de divorce")).toBe("divorce_instance");
    expect(mynotaryMaritalStatusCode("Veuve")).toBe("veuf");
    expect(mynotaryMaritalStatusCode("concubinage notoire")).toBeNull();
  });

  it("a contradictory block ('Célibataire. Mariée à …') sets NO status (decision 14, seventh round)", () => {
    // Until then "married" was tested before "single": the record went out
    // married, and the holder could join a couple.
    expect(mynotaryMaritalStatusCode("Célibataire. Mariée à Monsieur Paul DURAND")).toBeNull();
    expect(mynotaryMaritalStatusCode("célibataire, épouse de Monsieur X")).toBeNull();
    // A single status is still read as before.
    expect(mynotaryMaritalStatusCode("Mariée à Monsieur Paul DURAND")).toBe("marie");
    expect(mynotaryMaritalStatusCode("Veuve, non remariée")).toBe("veuf");
  });

  it("the regime: separation of property recognized, ambiguous statement refused", () => {
    expect(matrimonialRegimeCode("Mariée sous le régime de la séparation de biens pure et simple")).toBe("separation_bien");
    expect(matrimonialRegimeCode("communauté de meubles et acquêts")).toBeNull();
  });

  it("'réduite aux acquêts' is a CONTRACT only if the deed names a contract (6141, 15/09/2026)", () => {
    // The 6141 deed states "communauté de biens réduite aux acquêts" without
    // saying whether there is a contract: it is also the LEGAL regime since 1966.
    // No code is asserted, and the send says so.
    const statement6141 = "communauté de biens réduite aux acquêts";
    expect(matrimonialRegimeCode(statement6141)).toBeNull();
    expect(recognizedButUncodedRegime(statement6141)).toContain("sans dire s'il y a contrat");
    // By contract: the contract's code.
    expect(
      matrimonialRegimeCode("mariés sous le régime de la communauté réduite aux acquêts aux termes de leur contrat de mariage")
    ).toBe("contrat_reduite_acquets");
    // Legal, or for want of a contract: the post-1966 legal regime.
    expect(matrimonialRegimeCode("communauté légale réduite aux acquêts")).toBe("sans_contrat_apres_1966");
    expect(matrimonialRegimeCode("communauté réduite aux acquêts, à défaut de contrat de mariage")).toBe(
      "sans_contrat_apres_1966"
    );
    // "Communauté légale" alone: reduced to acquests after 1966, movables and
    // acquests before; without the marriage date nothing is coded, and it is said.
    expect(matrimonialRegimeCode("Mariée sous le régime de la communauté légale")).toBeNull();
    expect(recognizedButUncodedRegime("Mariée sous le régime de la communauté légale")).toContain("1er février 1966");
    expect(recognizedButUncodedRegime("Mariée sous le régime de la communauté légale")).toContain("l'acte ne la donne pas");
    // Movables and acquests: recognized, never coded, and said.
    expect(recognizedButUncodedRegime("communauté de meubles et acquêts")).toContain("deux codes possibles");
    expect(recognizedButUncodedRegime("séparation de biens")).toBeNull();
    expect(recognizedButUncodedRegime(null)).toBeNull();
  });

  it("RULE 0 TER: 'communauté légale' is coded with the marriage DATE when the deed gives it (6587, 15/09/2026)", () => {
    // The 6587 deed states "Mariée sous le régime de la communauté légale" AND
    // the marriage date: nothing was set and the caveat left the manager a
    // deduction the file allowed ("the marriage date decides"). The legal regime
    // is reduced to acquests since 1 February 1966.
    const statement6587 = "Mariée sous le régime de la communauté légale";
    expect(matrimonialRegimeCode(statement6587, "1978-09-23")).toBe("sans_contrat_apres_1966");
    expect(recognizedButUncodedRegime(statement6587, "1978-09-23")).toBeNull();
    // The first day of the new legal regime counts.
    expect(matrimonialRegimeCode(statement6587, "1966-02-01")).toBe("sans_contrat_apres_1966");
    // Before: community of movables and acquests, not coded (two codes on their side), and said with the date.
    expect(matrimonialRegimeCode(statement6587, "1960-01-01")).toBeNull();
    expect(recognizedButUncodedRegime(statement6587, "1960-01-01")).toContain("célébré le 1960-01-01, avant le 1er février 1966");
    expect(matrimonialRegimeCode(statement6587, "1966-01-31")).toBeNull();
    // Without a date: nothing, and said (as above).
    expect(matrimonialRegimeCode(statement6587, null)).toBeNull();
    expect(recognizedButUncodedRegime(statement6587, null)).toContain("la date du mariage tranche");
    // The date also arrives as the deed writes it: the same date reader as the link.
    expect(matrimonialRegimeCode(statement6587, "23 septembre 1978")).toBe("sans_contrat_apres_1966");
    // And down to the principal record: `buildNaturalPersonRecord` passes the deed date.
    const record = buildNaturalPersonRecord(
      {
        type: "physique",
        nom: "LAMBERT",
        prenom: "Antoinette Rosalie",
        statutMatrimonial: statement6587,
        mariageDate: "23 septembre 1978",
        quotePart: "100%",
      },
      null,
      null,
      null
    );
    expect(record.regime_matrimonial).toBe("sans_contrat_apres_1966");
    const undated = buildNaturalPersonRecord(
      { type: "physique", nom: "LAMBERT", prenom: "Antoinette Rosalie", statutMatrimonial: statement6587, quotePart: "100%" },
      null,
      null,
      null
    );
    expect(undated.regime_matrimonial).toBeUndefined();
  });

  it("DECISION 14: a FOREIGN law regime goes as 'autre' plus the wording as written, never a French code (6836)", () => {
    // The stored reading of 6836 said "Marié sous le régime légal suisse de la
    // participation aux acquêts" for both holders.
    // Until 15/09/2026: `participation_acquets` (French Civil Code) on both
    // spouses' records.
    const statement6836 = "Marié sous le régime légal suisse de la participation aux acquêts";
    expect(matrimonialRegimeCode(statement6836, "2001-01-01")).toBe("autre");
    expect(matrimonialRegimeCode(statement6836)).toBe("autre");
    expect(recognizedButUncodedRegime(statement6836)).toBeNull();
    expect(matrimonialRegimeNote(statement6836)).toContain("régime de droit étranger");
    const readResult = readMatrimonialRegime(statement6836);
    expect(readResult.droitEtranger).toBe("suisse");
    expect(readResult.codeAutre).toBe("régime légal suisse de la participation aux acquêts");
    const record = buildNaturalPersonRecord(
      { type: "physique", prenom: "Hao", nom: "CHEN", statutMatrimonial: statement6836, quotePart: "100%" },
      null,
      null,
      null
    );
    expect(record.regime_matrimonial).toBe("autre");
    expect(record.regime_matrimonial_autre).toBe("régime légal suisse de la participation aux acquêts");
    expect(record.situation_maritale).toBe("marie");
    // A regional civil law ("régime légal catalan"), "de droit espagnol", "loi italienne": same rule.
    expect(matrimonialRegimeCode("marié sous le régime légal catalan de la séparation de biens")).toBe("autre");
    expect(matrimonialRegimeCode("sous le régime de la séparation de biens de droit espagnol")).toBe("autre");
    expect(matrimonialRegimeCode("sous le régime de la communauté selon la loi italienne")).toBe("autre");
    // French law stays coded: nationality alone does not make foreign law.
    expect(matrimonialRegimeCode("sous le régime de la participation aux acquêts")).toBe("participation_acquets");
    expect(matrimonialRegimeCode("Marié sous le régime de la communauté légale, de nationalité suisse", "1990-01-01")).toBe(
      "sans_contrat_apres_1966"
    );
  });

  it("DECISION 14: the 1 February 1966 pivot date applies to ALL 'legal / no contract' branches", () => {
    // "régime légal ... à défaut de contrat" with a marriage on 15/03/1961:
    // nothing, plus the alert (the code used to set sans_contrat_apres_1966 without alert).
    const legal =
      "régime légal de la communauté de biens réduite aux acquêts, à défaut de contrat de mariage préalable à leur union, sans modification depuis";
    expect(matrimonialRegimeCode(legal, "1961-03-15")).toBeNull();
    expect(recognizedButUncodedRegime(legal, "1961-03-15")).toContain("célébré le 1961-03-15, avant le 1er février 1966");
    expect(recognizedButUncodedRegime(legal, "1961-03-15")).toContain("meubles et acquêts");
    expect(recognizedButUncodedRegime(legal, "1961-03-15")).toContain("déclaration conjointe de 1966-1967");
    // The same statement after the pivot, or without a date: coded; without a date, it is said.
    expect(matrimonialRegimeCode(legal, "2003-11-08")).toBe("sans_contrat_apres_1966");
    expect(matrimonialRegimeNote(legal, "2003-11-08")).toBeNull();
    expect(matrimonialRegimeCode(legal, null)).toBe("sans_contrat_apres_1966");
    expect(matrimonialRegimeNote(legal, null)).toContain("sans la date du mariage");
    // "meubles et acquêts à défaut de contrat" with a marriage on 12/11/1957:
    // exactly article 10 of the 1965 law (the code returned nothing and a wrong
    // caveat "that the deed does not give").
    const furnished = "communauté de meubles et acquêts à défaut de contrat";
    expect(matrimonialRegimeCode(furnished, "1957-11-12")).toBe("sans_contrat_avant_1966");
    expect(recognizedButUncodedRegime(furnished, "1957-11-12")).toBeNull();
    // After 1966: nothing, "notarial agreement to identify", never "contradiction".
    expect(matrimonialRegimeCode(furnished, "1972-10-05")).toBeNull();
    expect(recognizedButUncodedRegime(furnished, "1972-10-05")).toContain("convention notariée à identifier");
    expect(recognizedButUncodedRegime(furnished, "1972-10-05")).not.toContain("contradiction");
    // Without a date: the date decides, and the deed does not give it (never a wrong caveat when it does).
    expect(recognizedButUncodedRegime(furnished, null)).toContain("la date du mariage tranche");
    // Movables and acquests alone, before / after: said, never coded.
    expect(recognizedButUncodedRegime("communauté de meubles et acquêts", "1957-11-12")).toContain(
      "l'ancien régime légal sans contrat"
    );
    expect(recognizedButUncodedRegime("communauté de meubles et acquêts", "1972-10-05")).toContain("convention notariée");
    // By named contract: the contract's code.
    expect(matrimonialRegimeCode("communauté de meubles et acquêts aux termes de leur contrat de mariage")).toBe(
      "contrat_meuble_acquets"
    );
    // "Réduite aux acquêts" alone, before 1966: nothing, plus the alert.
    expect(matrimonialRegimeCode("communauté de biens réduite aux acquêts", "1961-03-15")).toBeNull();
    expect(recognizedButUncodedRegime("communauté de biens réduite aux acquêts", "1961-03-15")).toContain(
      "sans dire s'il y a contrat"
    );
    expect(recognizedButUncodedRegime("communauté de biens réduite aux acquêts", "1961-03-15")).toContain(
      "avant le 1er février 1966"
    );
  });

  it("DECISION 14: the portfolio's six real statements, and 'communauté d'acquêts' recognized", () => {
    // 6141 (short form kept by the reading): nothing, and said.
    expect(matrimonialRegimeCode("communauté de biens réduite aux acquêts", "2003-11-08")).toBeNull();
    // 6141 and 6312, the document's full sentence: the post-1966 legal regime.
    const whole =
      "mariés sous le régime légal de la communauté de biens réduite aux acquêts, à défaut de contrat de mariage préalable à leur union, sans modification depuis";
    expect(matrimonialRegimeCode(whole, "2003-11-08")).toBe("sans_contrat_apres_1966");
    expect(matrimonialRegimeNote(whole, "2003-11-08")).toBeNull();
    // 6029: "communauté légale de biens réduite aux acquêts", married on 17/11/1975.
    const e6029 = "Marié sous le régime de la communauté légale de biens réduite aux acquêts";
    expect(matrimonialRegimeCode(e6029, "17 novembre 1975")).toBe("sans_contrat_apres_1966");
    // The "sans modification" part is missing from the short form: the regime may have changed, and it is said.
    expect(matrimonialRegimeNote(e6029, "17 novembre 1975")).toContain("peut avoir changé");
    // 6094: "communauté (mariés sans contrat, régime non modifié depuis)" alone: "communauté" without detail.
    expect(matrimonialRegimeCode("communauté (mariés sans contrat, régime non modifié depuis)", "1967-09-21")).toBeNull();
    expect(recognizedButUncodedRegime("communauté (mariés sans contrat, régime non modifié depuis)", "1967-09-21")).toContain(
      "« communauté » sans précision"
    );
    // 6273: separation of property (by a contract named in the document, short form in the reading).
    expect(matrimonialRegimeCode("Mariée sous le régime de la séparation de biens pure et simple")).toBe("separation_bien");
    expect(matrimonialRegimeNote("Mariée sous le régime de la séparation de biens pure et simple")).toContain(
      "contrat de mariage ou d'un changement de régime"
    );
    expect(
      matrimonialRegimeNote(
        "Mariée sous le régime de la séparation de biens pure et simple aux termes du contrat de mariage reçu par Maître Claire MARTIN, notaire à PARIS 8ÈME ARRONDISSEMENT (75008), le 12 octobre 2015."
      )
    ).toBeNull();
    // 6836: foreign law (see above).
    expect(matrimonialRegimeCode("Marié sous le régime légal suisse de la participation aux acquêts")).toBe("autre");
    // "Communauté d'acquêts à défaut de contrat" (two real offices): the same regime as "réduite aux acquêts".
    expect(
      matrimonialRegimeCode("sous le régime de la communauté d'acquêts à défaut de contrat de mariage préalable", "1984-09-07")
    ).toBe("sans_contrat_apres_1966");
    expect(matrimonialRegimeCode("sous le régime de la communauté d'acquêts", "1984-09-07")).toBeNull();
    expect(recognizedButUncodedRegime("sous le régime de la communauté d'acquêts", "1984-09-07")).toContain(
      "sans dire s'il y a contrat"
    );
    // "Communauté" alone (case 15) and a self-contradicting appearance (case 16): nothing, and said.
    expect(recognizedButUncodedRegime("mariés sous le régime de la communauté")).toContain("« communauté » sans précision");
    expect(matrimonialRegimeCode("Célibataire. Mariée à la mairie de VILLENEUVE-LES-ESSAIS")).toBeNull();
    expect(recognizedButUncodedRegime("Célibataire. Mariée à la mairie de VILLENEUVE-LES-ESSAIS")).toContain("se contredit");
  });

  it("DECISION 14, second angle: the full appearance sentence prevails over the summary (6312, 6094)", () => {
    // 6312: the stored status is the short form, the quote carries the full sentence.
    const quote6312 =
      "Monsieur et Madame DUPONT mariés à la Mairie de SAINT-EXEMPLE (BELGIQUE), le 9 octobre 2004, sous le régime légal de la communauté de biens réduite aux acquêts, à défaut de contrat de mariage préalable à leur union, lequel régime n'a subi aucune modification conventionnelle ou judiciaire. Tous deux de nationalité Française. Résidant en France.";
    // The appearance is read only for whom it NAMES (sixth round):
    // "Monsieur et Madame DUPONT" names Jean-Paul DUPONT.
    const HUSBAND = { prenom: "Jean-Paul", nom: "DUPONT" };
    expect(matrimonialRegimeCode("communauté de biens réduite aux acquêts", "2004-10-09", quote6312, [HUSBAND])).toBe(
      "sans_contrat_apres_1966"
    );
    const readResult = readMatrimonialRegime("communauté de biens réduite aux acquêts", {
      dateMariageISO: "2004-10-09",
      citation: quote6312,
      epoux: [HUSBAND],
    });
    expect(readResult.origine).toBe("citation");
    expect(readResult.contrat).toBe("non");
    expect(readResult.changement).toBe("non");
    expect(readResult.enonce).toMatch(/^mariés à la Mairie de SAINT-EXEMPLE/);
    // And down to the principal record, through the deed's appearance.
    const record = buildNaturalPersonRecord(
      {
        type: "physique",
        prenom: "Jean-Paul",
        nom: "DUPONT",
        statutMatrimonial: "communauté de biens réduite aux acquêts",
        mariageDate: "2004-10-09",
        quotePart: "100%",
      },
      null,
      null,
      null,
      null,
      null,
      { citationAcquereur: quote6312 }
    );
    expect(record.regime_matrimonial).toBe("sans_contrat_apres_1966");
    // 6094: the document names no regime; the summary's word "communauté" is no longer sent.
    const quote6094 =
      "attribué à Monsieur Xavier FERRAGUT-CARBONELL, professeur, demeurant à PUEBLO ENSAYO (Sierra Prueba - MEXIQUE) époux de Madame Elena MASSOT-MASSOT, De Nationalité Mexicaine, NE à PUEBLO ENSAYO (Sierra Prueba - MEXIQUE) le 3 MARS 1941, MARIE avec ladite dame à PUEBLO ENSAYO (Sierra Prueba - (MEXIQUE) le 21 SEPTEMBRE 1967, sans avoir fait précéder leur union d'un contrat et sans que ce régime ait été modifié depuis ainsi déclaré. - CEUX EXPOSE, il est passé à la rédaction des actes objets des présentes.";
    const read6094 = readMatrimonialRegime("communauté (mariés sans contrat, régime non modifié depuis)", {
      dateMariageISO: "1967-09-21",
      citation: quote6094,
      epoux: [{ prenom: "Xavier", nom: "FERRAGUT-CARBONELL" }],
    });
    expect(read6094.origine).toBe("citation");
    expect(read6094.famille).toBeNull();
    expect(read6094.contrat).toBe("non");
    expect(read6094.changement).toBe("non");
    expect(read6094.code).toBeNull();
    expect(read6094.reserve).toContain("« sans contrat » sans régime nommé");
    // An appearance that does not mention the regime changes nothing (6587: "son épouse").
    const read6587 = readMatrimonialRegime("Mariée", {
      citation:
        "Monsieur Hugo Émile Fernand BRUNET, technicien, et Madame Antoinette Rosalie LAMBERT, secrétaire, son épouse, demeurant ensemble à VILLENEUVE-LES-ESSAIS (99123), 4 rue du 8 mai.",
    });
    expect(read6587.origine).toBe("statut");
    expect(read6587.code).toBeNull();
    // A single person does not read another holder's marriage sentence.
    expect(readMatrimonialRegime("Célibataire", { citation: quote6312, epoux: [HUSBAND] }).origine).toBe("statut");
    expect(matrimonialRegimeCode("Célibataire", null, quote6312, [HUSBAND])).toBeNull();
    // And without a named spouse, the appearance is not read at all: nothing
    // is assigned to a stranger.
    expect(
      readMatrimonialRegime("communauté de biens réduite aux acquêts", { dateMariageISO: "2004-10-09", citation: quote6312 })
        .origine
    ).toBe("statut");
    expect(matrimonialRegimeCode("communauté de biens réduite aux acquêts", "2004-10-09", quote6312)).toBeNull();
  });

  it("SIXTH ROUND BLOCKER: a NEGATED 'contrat' NEVER gives 'oui' (the word 'contrat' alone is not an express mention)", () => {
    // Four common notarial wordings that negate the contract without using
    // "à défaut de contrat" or "sans contrat": until 15/09/2026 they gave
    // contrat_reduite_acquets on the record and contrat_mariage = oui on the
    // link, contrary to the deed, without caveat.
    const negations = [
      "Marié sous le régime de la communauté de biens réduite aux acquêts, n'ayant pas fait précéder leur union d'un contrat de mariage",
      "Mariée sous le régime de la communauté légale de biens réduite aux acquêts en l'absence de contrat de mariage préalable à leur union",
      "Marié sous le régime de la communauté réduite aux acquêts, aucun contrat de mariage n'ayant été signé",
      "Mariés sous le régime de la communauté d'acquêts, n'ayant pas conclu de contrat de mariage",
      "Marié sous le régime de la communauté légale, faute de contrat de mariage",
      "Mariée sous le régime de la communauté légale sans contrat préalable",
    ];
    for (const e of negations) {
      const readResult = readMatrimonialRegime(e, { dateMariageISO: "1992-04-10" });
      expect(readResult.contrat, e).toBe("non");
      expect(readResult.code, e).toBe("sans_contrat_apres_1966");
      expect(readResult.reserve, e).toBeNull();
      const record = buildNaturalPersonRecord(
        { type: "physique", prenom: "A", nom: "B", statutMatrimonial: e, mariageDate: "1992-04-10", quotePart: "100%" },
        null,
        null,
        null,
        null,
        null
      );
      expect(record.regime_matrimonial, e).toBe("sans_contrat_apres_1966");
      const link = marriageLinkAnswers({ regime: e, date: "1992-04-10", lieu: "VILLENEUVE-LES-ESSAIS (99123)" });
      expect(link?.contrat_mariage, e).toBe("non");
      expect(link?.regime_matrimonial_libre, e).toBe("communaute");
      expect(link?.contrat_regime_matrimonial, e).toBeUndefined();
    }
    // Separation of property negating the contract: the separation code, contract no.
    const separation = readMatrimonialRegime(
      "Marié sous le régime de la séparation de biens, sans que ce régime n'ait fait l'objet d'un contrat"
    );
    expect(separation.code).toBe("separation_bien");
    expect(separation.contrat).toBe("non");
    expect(
      marriageLinkAnswers({
        regime: "Marié sous le régime de la séparation de biens, sans que ce régime n'ait fait l'objet d'un contrat",
      })
    ).toEqual({
      regime_matrimonial_libre: "separation",
      contrat_mariage: "non",
    });
    // "Oui" only comes from a POSITIVE pattern: "aux termes de leur contrat",
    // "par contrat de mariage", "suivant contrat", a named contract.
    expect(readMatrimonialRegime("communauté réduite aux acquêts aux termes de leur contrat de mariage").contrat).toBe("oui");
    expect(readMatrimonialRegime("communauté réduite aux acquêts par contrat de mariage").contrat).toBe("oui");
    expect(readMatrimonialRegime("séparation de biens suivant contrat de mariage reçu par Maître X").contrat).toBe("oui");
    expect(
      readMatrimonialRegime(
        "séparation de biens, contrat de mariage reçu par Maître Jean DUPONT, notaire à PARIS, le 11 septembre 1991"
      ).contratNomme?.notaire
    ).toBe("Jean DUPONT");
    // The word "contrat" alone, with neither positive pattern nor negation: nothing is said about the contract.
    const unfurnished = readMatrimonialRegime("Marié sous le régime de la communauté réduite aux acquêts (voir contrat)");
    expect(unfurnished.contrat).toBeNull();
    expect(unfurnished.code).toBeNull();
    expect(unfurnished.reserve).toContain("sans dire s'il y a contrat");
  });

  it("SIXTH ROUND BLOCKER: the appearance lends its marriage only to whom it NAMES (siblings each married separately)", () => {
    const quote =
      "Monsieur Paul MARTIN, retraité, demeurant à LYON, né à LYON le 8 octobre 1952. Marié. " +
      "Madame Anne MARTIN épouse DURAND, demeurant à PARIS, née à LYON le 19 avril 1956, mariée sous le régime de la séparation de biens aux termes de leur contrat de mariage reçu par Maître DUPONT, notaire à PARIS, le 7 février 1981.";
    // Paul (status "Marié" only): the marriage sentence is Anne's, nothing is
    // sent for him, nor a wrong caveat (a single foreign marriage).
    const paul = readMatrimonialRegime("Marié", { citation: quote, epoux: [{ prenom: "Paul", nom: "MARTIN" }] });
    expect(paul.origine).toBe("statut");
    expect(paul.code).toBeNull();
    expect(paul.contrat).toBeNull();
    expect(paul.reserve).toBeNull();
    // Anne receives her separation of property and her named contract.
    const anne = readMatrimonialRegime("Mariée", {
      citation: quote,
      epoux: [{ prenom: "Anne", nom: "MARTIN", nomUsage: "DURAND" }],
    });
    expect(anne.origine).toBe("citation");
    expect(anne.code).toBe("separation_bien");
    expect(anne.contrat).toBe("oui");
    expect(anne.contratNomme).toEqual({ notaire: "DUPONT", ville: "PARIS", date: "1981-02-07" });
    // Couple A + B and brother C married elsewhere: the A-B link does not take
    // C's contract, and C keeps his own.
    const coupleQuote =
      "Monsieur Hugo BRUNET, retraité, et Madame Antoinette LAMBERT, son épouse, demeurant ensemble à VILLENEUVE-LES-ESSAIS, mariés sous le régime de la communauté légale à défaut de contrat de mariage préalable à leur union. " +
      "Monsieur Victor BRUNET, frère du premier nommé, marié sous le régime de la séparation de biens aux termes de son contrat de mariage reçu par Maître GIRARD, notaire à TOURS, le 18 octobre 2001.";
    const HUGO = { prenom: "Hugo", nom: "BRUNET" };
    const ANTOINETTE = { prenom: "Antoinette", nom: "LAMBERT", nomUsage: "BRUNET" };
    const ab = readMatrimonialRegime("Marié", { dateMariageISO: "1978-09-23", citation: coupleQuote, epoux: [HUGO, ANTOINETTE] });
    expect(ab.origine).toBe("citation");
    expect(ab.famille).toBe("communaute-legale");
    expect(ab.contrat).toBe("non");
    expect(ab.code).toBe("sans_contrat_apres_1966");
    expect(
      marriageLinkAnswers({ regime: "Marié", date: "1978-09-23", citation: coupleQuote, epoux: [HUGO, ANTOINETTE] })
    ).toEqual({
      date_mariage: "1978-09-23",
      date_mariage_complet: "oui",
      regime_matrimonial_libre: "communaute",
      contrat_mariage: "non",
    });
    // Hugo alone (without his wife in the list): the couple's sentence is in
    // Madame's block; without her nothing is assigned and the status speaks.
    expect(readMatrimonialRegime("Marié", { dateMariageISO: "1978-09-23", citation: coupleQuote, epoux: [HUGO] }).origine).toBe(
      "statut"
    );
    const victor = readMatrimonialRegime("Marié", { citation: coupleQuote, epoux: [{ prenom: "Victor", nom: "BRUNET" }] });
    expect(victor.code).toBe("separation_bien");
    expect(victor.contrat).toBe("oui");
    expect(victor.contratNomme?.notaire).toBe("GIRARD");
    // Two marriages in the appearance, none of them his: the caveat says so.
    const luc = readMatrimonialRegime("Marié", { citation: coupleQuote, epoux: [{ prenom: "Luc", nom: "PETIT" }] });
    expect(luc.origine).toBe("statut");
    expect(luc.code).toBeNull();
    expect(luc.reserve).toContain("nomme plusieurs mariages");
    // Without a name, the appearance is not read.
    expect(readMatrimonialRegime("Marié", { citation: quote }).origine).toBe("statut");
    expect(readMatrimonialRegime("Marié", { citation: quote }).code).toBeNull();
    // And down to the record: Paul receives nothing, nor a wrong caveat.
    const paulRecord = buildNaturalPersonRecord(
      { type: "physique", prenom: "Paul", nom: "MARTIN", statutMatrimonial: "Marié", quotePart: "100%" },
      null,
      null,
      null,
      null,
      null,
      { citationAcquereur: quote }
    );
    expect(paulRecord.regime_matrimonial).toBeUndefined();
    expect(recognizedButUncodedRegime("Marié", null, quote, [{ prenom: "Paul", nom: "MARTIN" }])).toBeNull();
    expect(matrimonialRegimeNote("Marié", null, quote, [{ prenom: "Paul", nom: "MARTIN" }])).toBeNull();
  });

  it("BOTH marital status fields are sent, in their own vocabularies", () => {
    // The agency's finding, 26/08/2026: "I don't see marié, but mariage in
    // MyNotary". Their screen shows `belgique_situation_maritale` (whose list
    // says "mariage") while their docs publish `situation_maritale` (which says
    // "marie"). We filled the right value in the field nobody looks at.
    const record = buildNaturalPersonRecord(
      { type: "physique", nom: "HADDOUCHE", prenom: "Samira", quotePart: "100%" },
      null,
      null,
      null,
      {
        situationFamiliale: "Marié(e)",
      }
    );
    expect(record["situation_maritale"]).toBe("marie");
    expect(record["belgique_situation_maritale"]).toBe("mariage");
  });

  it("a civil status without equivalent is NOT approximated", () => {
    // "pacsé" has no match in their second list (cohabitation and
    // separation_fait do not mean the same): the displayed field stays empty
    // rather than carry a wrong civil status.
    const civilPartnership = buildNaturalPersonRecord(
      { type: "physique", nom: "X", prenom: "Y", quotePart: "100%" },
      null,
      null,
      null,
      {
        situationFamiliale: "Pacsé(e)",
      }
    );
    expect(civilPartnership["situation_maritale"]).toBe("pacse");
    expect(civilPartnership["belgique_situation_maritale"]).toBeUndefined();
  });

  it("legal capacity is sent as 'no protection regime' by default", () => {
    // Agency rule (the agency, 26/08/2026): the box was marked mandatory and stayed
    // empty, so the MyNotary template put its own branch there.
    const record = buildNaturalPersonRecord(
      { type: "physique", nom: "X", prenom: "Y", quotePart: "100%" },
      null,
      null,
      null,
      null
    );
    expect(record["incapacite"]).toBe("non");
    expect(record["incapacite_regime"]).toBeUndefined();

    const underGuardianship = buildNaturalPersonRecord(
      { type: "physique", nom: "X", prenom: "Y", quotePart: "100%" },
      null,
      null,
      null,
      null,
      {
        sousProtection: true,
        regime: "Tutelle",
      }
    );
    expect(underGuardianship["incapacite"]).toBe("oui");
    expect(underGuardianship["incapacite_regime"]).toBe("Tutelle");
  });

  it("the person record carries situation_maritale from GP1", () => {
    const record = buildNaturalPersonRecord(
      {
        type: "physique",
        nom: "HADDOUCHE",
        prenom: "Samira Odélia",
        statutMatrimonial: "Mariée sous le régime de la séparation de biens pure et simple",
        quotePart: "100%",
      },
      null,
      null,
      null,
      { situationFamiliale: "Marié(e)" }
    );
    expect(record["situation_maritale"]).toBe("marie");
    expect(record["regime_matrimonial"]).toBe("separation_bien");
  });
});

/* ─────────────────────── mandate security deposit ────────────────────── */

describe("security deposit: GP1 first, the law as fallback, never blank", () => {
  it("GP1 '2 months of rent excluding charges' on 1,150 EUR = 2,300 EUR", () => {
    expect(securityDepositMonthsFromGp1("2 mois de loyer hors charges")).toBe(2);
    const d = mandateSecurityDeposit({
      typeBail: "meuble",
      loyerMensuelHorsCharges: 1150,
      choixGp1: "2 mois de loyer hors charges",
    });
    expect(d?.montant).toBe(2300);
    expect(d?.origine).toBe("gp1");
    expect(d?.calcul).toContain("2 300,00 €");
  });

  it("without GP1: 2 months furnished, 1 month unfurnished, zero for mobility lease", () => {
    expect(mandateSecurityDeposit({ typeBail: "meuble", loyerMensuelHorsCharges: 1150 })?.montant).toBe(2300);
    expect(mandateSecurityDeposit({ typeBail: "nu", loyerMensuelHorsCharges: 1150 })?.montant).toBe(1150);
    expect(mandateSecurityDeposit({ typeBail: "mobilite", loyerMensuelHorsCharges: 1150 })?.montant).toBe(0);
  });

  it("without rent or rule: null, never an invented figure", () => {
    expect(mandateSecurityDeposit({ typeBail: "meuble", loyerMensuelHorsCharges: null })).toBeNull();
    expect(mandateSecurityDeposit({ typeBail: null, loyerMensuelHorsCharges: 1150 })).toBeNull();
  });
});

/* ────────────────────── fees: GP1 makes the mandate ─────────────────── */

describe("fees according to GP1 (case 6273, fictitious figures)", () => {
  it("reproduces the signed mandate, line by line", () => {
    // THE reference case, checked against the signed document: GP1 holds an
    // amount in owner_rental_fees, state_of_play_owner = 0 (inventory ON TOP)
    // and bail_price = "inclus" (the drafting fee is included). The signed
    // mandate bills the brokerage and the drafting within the GP1 amount, and
    // the inventory on top. We sent the GP1 amount as the total, brokerage at zero.
    const h = agencyLettingFeesFromGp1(TERMS, 46.52, 1150, 90, "tendue", {
      libelleBailleur: "880",
      libelleLocataire: "Zone tendue (11,50€/m2)",
      etatDesLieux: "nonInclus",
      redactionBail: "inclus",
    });
    expect(h).not.toBeNull();
    // 880 + 140.95 inventory at the 2026 scale.
    expect(h!.totalBailleur).toBe(1020.95);
    expect(h!.etatDesLieuxBailleur).toBe(140.95);
    expect(h!.redactionBailleur).toBe(65);
    expect(h!.entremiseBailleur).toBe(815); // ⚠ the signed mandate's split: 880 - 65
    // The tenant does not move: their total comes from THEIR label.
    expect(h!.totalLocataire).toBe(534.98);
  });

  it("lease drafting ON TOP is also added to the total", () => {
    // bail_price = "non_inclus": the drafting fee is billed on top.
    const h = agencyLettingFeesFromGp1(TERMS, 46.52, 1150, 90, "tendue", {
      libelleBailleur: "880",
      etatDesLieux: "nonInclus",
      redactionBail: "nonInclus",
    });
    expect(h!.totalBailleur).toBe(1085.95); // 880 + 140,95 + 65
    expect(h!.redactionBailleur).toBe(65);
    expect(h!.entremiseBailleur).toBe(880);
  });

  it("'offert' and 'reprise gestion' are not charged", () => {
    for (const legalForm of ["offert", "repriseGestion"] as const) {
      const h = agencyLettingFeesFromGp1(TERMS, 46.52, 1150, 90, "tendue", {
        libelleBailleur: "880",
        etatDesLieux: "inclus",
        redactionBail: legalForm,
      });
      expect(h!.totalBailleur).toBe(880);
      expect(h!.redactionBailleur).toBe(0);
      expect(h!.entremiseBailleur).toBe(739.05);
    }
  });

  it("tenant 11.50 EUR/m2, capped by law and by the landlord", () => {
    const h = agencyLettingFeesFromGp1(TERMS, 46.52, 1150, 90, "tendue", {
      libelleBailleur: "880",
      libelleLocataire: "Zone tendue (11,50€/m2)",
      etatDesLieux: "inclus",
    });
    // 11.50 x 46.52 = 534.98: the amount the tenant's label gives.
    expect(h!.totalLocataire).toBe(534.98);
    expect(h!.etatDesLieuxLocataire).toBe(140.95);
    expect(h!.redactionLocataire).toBe(394.03);
    // Legal check: the tenant exceeds neither their cap nor the landlord's.
    expect(h!.totalLocataire).toBeLessThanOrEqual(h!.plafondLegalLocataire);
    expect(h!.totalLocataire).toBeLessThanOrEqual(h!.totalBailleur);
  });

  it("GP1 SILENT: nothing added, nothing assumed", () => {
    // "nonRenseigne" is not "on top", and a missing bail_price does not bill
    // the drafting fee: inflating a mandate on a silence would be inventing.
    for (const state of ["nonRenseigne", null, undefined] as const) {
      const h = agencyLettingFeesFromGp1(TERMS, 46.52, 1150, 90, "tendue", {
        libelleBailleur: "880",
        etatDesLieux: state,
      });
      expect(h!.totalBailleur).toBe(880);
      expect(h!.redactionBailleur).toBe(0);
    }
  });

  it("GP1 silent or unintelligible: null, the caller falls back to the agency rule", () => {
    expect(agencyLettingFeesFromGp1(TERMS, 46.52, 1150, 90, "tendue", { libelleBailleur: null })).toBeNull();
    expect(
      agencyLettingFeesFromGp1(TERMS, 46.52, 1150, 90, "tendue", {
        libelleBailleur: "PROPRIETAIRE 1 MOIS ET LOCATAIRE 1 MOIS",
      })
    ).toBeNull();
  });
});

/* ─────────────── buildMynotaryMandateAnswers: everything assembled ────────────── */

const decisions6273 = {
  typeBail: "meuble",
  loyerMensuel: "1150",
  chargesMensuelles: "90",
  typeCharges: "provision",
  gliSouhaitee: true,
  vacanceLocativeSouhaitee: false,
  pnoSouscrite: true,
  dispositifFiscal: false,
  bienActuellementLoue: false,
} as unknown as Decisions;

/** The arbitrated surface reaches the mandate as a STRING, which the deed type does not allow. */
function withArbitratedSurface(deed: TitleDeedExtraction, surface: string) {
  return Object.assign({ ...deed }, { surface });
}

const deed6273 = withArbitratedSurface(
  {
    typeTitre: "acte_complet",
    adresse: "5 Rue des Lilas Bâtiment 3 - montée 1 14000 CAEN",
    cp: "14000",
    ville: "CAEN",
    surface: null,
    surfaceCarrez: null,
    pieces: 2,
    anneeConstruction: null,
    copropriete: true,
    coproprieteNom: "LE CLOS DES LILAS",
    detenteurs: [
      {
        type: "physique",
        prenom: "Samira Odélia",
        nom: "HADDOUCHE",
        statutMatrimonial: "Mariée sous le régime de la séparation de biens pure et simple",
        quotePart: "100%",
      },
    ],
    lots: [
      { num: "35", nature: "appartement", description: "appartement de deux pièces" },
      { num: "61", nature: "garage", description: "un garage au premier sous-sol" },
    ],
    cadastre: null,
    natureDetention: "physique",
    dateAcquisition: "",
    origineProp: "achat",
    notaire: null,
  },
  // AS A STRING, like an arbitrated value: the trap that dropped the fees
  // block of the real mandate.
  "46.52"
);

const charges6273 = {
  lignes: [
    { label: "CHARGES GENERALES", lot: "Lot n° 0035 appartement T2 Etage: 3ème étage", mensuel: 21.3 },
    { label: "CHARGES LOGEMENTS", lot: "Lot n° 0035 appartement T2 Etage: 3ème étage", mensuel: 10.85 },
    { label: "CHARGES ASCENSEURS", lot: "Lot n° 0035 appartement T2 Etage: 3ème étage", mensuel: 13.4 },
    { label: "CHARGES VMC", lot: "Lot n° 0035 appartement T2 Etage: 3ème étage", mensuel: 2.95 },
    { label: "CHARGES GARAGES", lot: "Lot n° 0061 garage Etage: Rez de Chaussée", mensuel: 3.6 },
    { label: "CHARGES ASCENSEURS", lot: "Lot n° 0061 garage Etage: Rez de Chaussée", mensuel: 0.45 },
  ],
} as unknown as RecoverableCharges;

const gp16273 = {
  numeroMandat: "2481",
  libelleHonorairesBailleur: "880",
  libelleHonorairesLocataire: "Zone tendue (11,50€/m2)",
  depotGarantieChoix: "2 mois de loyer hors charges",
  // The two columns missing from the computation (26/08 defect):
  // state_of_play_owner = 0 (inventory ON TOP) and bail_price = "inclus"
  // (the drafting fee is already in the GP1 amount). Without them the mandate
  // went out at the GP1 amount instead of that amount plus the inventory,
  // brokerage at zero.
  etatDesLieuxHonoraires: "nonInclus" as const,
  redactionBailHonoraires: "inclus" as const,
};

describe("the 6273 mandate, rebuilt without its gaps", () => {
  const r = buildMynotaryMandateAnswers(TERMS, deed6273, decisions6273, null, charges6273, null, null, gp16273);

  it("fees are sent DESPITE the area as a string, at GP1 amounts", () => {
    expect(r["honoraires_prestation_redaction_bailleur_automatique"]).toBe("non");
    // The breakdown of the signed mandate: the brokerage, the drafting, and
    // the inventory on top.
    expect(r["honoraires_prestation_redaction_bailleur"]).toBe(65);
    expect(r["honoraires_prestation_etat_des_lieux_bailleur"]).toBe(140.95);
    expect(r["honoraires_location_bailleur"]).toBe(815);
    expect(r["honoraires_prestation_redaction_locataire"]).toBe(394.03);
    expect(r["honoraires_prestation_etat_des_lieux_locataire"]).toBe(140.95);
  });

  it("the security deposit is computed: 2,300 EUR, GP1 calculation", () => {
    expect(r["depot_garantie"]).toBe("oui");
    expect(r["depot_garantie_automatique"]).toBe("non");
    expect(r["depot_garantie_montant"]).toBe(2300);
  });

  it("the furnished lease term is sent: 1 year", () => {
    expect(r["meublee_duree"]).toBe("1_an");
  });

  it("the GP1 mandate number is sent: 2481", () => {
    expect(r["mandat_numero_gestion"]).toBe("2481");
  });

  it("the personal landlord insurance gives an EXPLICIT 'non', never a blank", () => {
    expect(r["mandat_gestion_pno"]).toBe("oui");
    expect(r["mandat_gestion_pno_approuve"]).toBe("non");
  });

  it("the common areas list is deduplicated", () => {
    expect(r["mandat_gestion_partie_commune_liste"]).toBe(
      "CHARGES GENERALES, CHARGES LOGEMENTS, CHARGES ASCENSEURS, CHARGES VMC, CHARGES GARAGES"
    );
  });

  it("the agency's two default answers are always sent", () => {
    // The agency's rule of 25/08/2026: without information, electronic channel = yes,
    // rent supplement = no. Leaving it empty is not neutral: the MyNotary
    // template then prints ITS default branch.
    expect(r["notification_electronique"]).toBe("oui");
    expect(r["recommande_electronique"]).toBe("oui");
    expect(r["loyer_complement"]).toBe("non");
    // The TENANT twin field belongs to the lease, not the mandate: untouched.
    // THE TWIN FIELD IS SENT TOO (26/08/2026): it has the SAME exact label, and
    // it is the one the MyNotary screen shows. Telling them apart on an assumed
    // meaning left a mandatory box empty, which their template then filled
    // with its own branch.
    expect(r["locataire_recommande_electronique"]).toBe("oui");
  });

  it("a real cap excess keeps 'oui' and its amount", () => {
    const withExcess = buildMynotaryMandateAnswers(
      TERMS,
      withArbitratedSurface(deed6273, "45"),
      {
        ...decisions6273,
        encadrementLoyerDeclare: true,
        encadrementLoyerPlafondM2: "10",
      },
      null,
      null,
      null,
      null,
      null
    );
    // 45 m2 x 10 EUR/m2 = 450 EUR cap, for a 1,150 EUR rent.
    expect(withExcess["loyer_complement"]).toBe("oui");
    expect(withExcess["loyer_complement_montant"]).toBe(700);
  });

  it("the person record also carries electronic notification", () => {
    const record = buildNaturalPersonRecord(
      { type: "physique", nom: "HADDOUCHE", prenom: "Samira", quotePart: "100%" },
      null,
      null,
      null,
      null
    );
    expect(record["notification_electronique"]).toBe("oui");
  });

  it("the unfurnished lease term is sent too: 3 years", () => {
    const unfurnished = buildMynotaryMandateAnswers(
      TERMS,
      deed6273,
      { ...decisions6273, typeBail: "nu" },
      null,
      null,
      null,
      null,
      null
    );
    expect(unfurnished["vide_duree"]).toBe("3_ans");
    expect(unfurnished["depot_garantie_montant"]).toBe(1150);
  });
});

describe("the 6273 property record, completed", () => {
  const property = buildMynotaryPropertyRecord(deed6273, null, decisions6273, null, "118/10000", {
    numeroFiscal: "990012345678",
    etage: lotFloorFromChargeStatement(charges6273, "35"),
  });

  it("the commune is in a high-demand zone, and the field is sent", () => {
    expect(property["zone_tendue"]).toBe("oui");
  });

  it("the floor comes from the charges statement: 3rd floor, never the garage's", () => {
    expect(lotFloorFromChargeStatement(charges6273, "35")).toBe("3ème étage");
    expect(lotFloorFromChargeStatement(charges6273, "61")).toBe("Rez de Chaussée");
    expect(property["etage"]).toBe("3ème étage");
  });

  it("the PREMISES tax number is sent (tax record or GP1)", () => {
    expect(property["numero_fiscal"]).toBe("990012345678");
  });
});

/* ──────────── the verified optical band prevails over the visual zone ──────────── */

describe("reconcileWithMrz: the 6273 passport", () => {
  // A band shaped like the passport's, with fictitious values, check digits
  // recomputed EXACTLY (ICAO 9303) on number 20CD12345, birth 850411 and
  // expiry 310706.
  // BOTH LINES ARE EXACTLY 44 CHARACTERS, as the standard requires.
  // They had 47 and 48 until 31/08/2026: extra chevrons added when rebuilding
  // the band. As long as the OVERALL CHECK DIGIT was not verified, the gap
  // went unnoticed; since both readers merged it is, and a too-long band can
  // no longer be "verified".
  //
  // Check digits are recomputed (7-3-1 weighting) on number 20CD12345, birth
  // 850411 and expiry 310706. The defect it rebuilds: the engine had copied the
  // number's check digit as "<" instead of "0".
  const mrz = "P<FRAHADDOUCHE<<SAMIRA<ODELIA<<<<<<<<<<<<<<<\n" + "20CD123450FRA8504113F3107069<<<<<<<<<<<<<<02";

  it("the band corrects 'Odalia' to ODELIA and keeps accented 'Samira'", () => {
    const fields: Record<string, unknown> = {
      nom: "HADDOUCHE ép. HAMIDI",
      nomNaissance: "HADDOUCHE",
      prenoms: "Samira Odalia",
      sexe: "F",
      dateNaissance: "1985-04-11",
      dateExpiration: "2031-07-06",
      numeroDocument: "20CD12345",
    };
    const verdict = verifyMrz(mrz, fields);
    expect(verdict.statut).toBe("verifiee");
    const corrected = reconcileWithMrz(fields, verdict);
    expect(corrected).toContain("prenoms");
    expect(fields.prenoms).toBe("Samira ODELIA");
    // The birth name already matches: nothing to fix.
    expect(fields.nomNaissance).toBe("HADDOUCHE");
  });

  it("a first name truncated by the band (prefix) leaves the visual one whole", () => {
    const fields: Record<string, unknown> = {
      nom: "TOURNIER",
      prenoms: "Agathe Coline Lisette",
      sexe: "F",
      dateNaissance: "1985-04-11",
      dateExpiration: "2031-07-06",
      numeroDocument: "20CD12345",
    };
    const verdict = verifyMrz(
      // Same reset to 44 characters as above: the names line had 47, the dates
      // line 48.
      "P<FRATOURNIER<<AGATHE<COLINE<LISE<<<<<<<<<<<\n" + "20CD123450FRA8504113F3107069<<<<<<<<<<<<<<02",
      fields
    );
    expect(verdict.statut).toBe("verifiee");
    reconcileWithMrz(fields, verdict);
    expect(fields.prenoms).toBe("Agathe Coline Lisette");
  });

  it("in MATCH mode, the band still corrects names", () => {
    // Case of 25/08/2026: the 6273 passport, re-read after fixing the
    // instructions, came back in "concordance" mode (line 2 noisy from the
    // head-to-tail scan) and "Odalia" remained. Check digits cover ONLY line 2:
    // the names line stays readable.
    const fields: Record<string, unknown> = {
      nom: "HADDOUCHE ép. HAMIDI",
      nomNaissance: "HADDOUCHE",
      prenoms: "Samira Odalia",
      dateNaissance: "1985-04-11",
      dateExpiration: "2031-07-06",
      numeroDocument: "20CD12345",
    };
    // Line 2 deliberately noisy: a stray character INSERTED AT THE START shifts
    // every position, so the check digits miss, exactly what a skewed scan
    // produces. The fields are still found in the zone: that is concordance.
    const verdict = verifyMrz(
      "P<FRAHADDOUCHE<<SAMIRA<ODELIA<<<<<<<<<<<<<<<<<<<\n" + "X20CD123450FRA8504113F3107069<<<<<<<<<<<<<<<<<<<",
      fields
    );
    // "CORROBOREE" SINCE 27/08/2026 (the agency: "I don't want lenient, I want
    // reliable"). This case returned "verifiee", so the screen announced a proof
    // while the check digits had failed. The band still corrects names (the
    // point of this test) but no longer attests anything.
    expect(verdict.statut).toBe("corroboree");
    expect(verdict.mode).toBe("concordance");
    const corrected = reconcileWithMrz(fields, verdict);
    expect(corrected).toContain("prenoms");
    expect(fields.prenoms).toBe("Samira ODELIA");
    // And the band does NOT touch dates or the number in this mode: they are
    // what failed the checks.
    expect(fields.dateNaissance).toBe("1985-04-11");
    expect(fields.numeroDocument).toBe("20CD12345");
  });

  it("an unverified band touches nothing", () => {
    const fields: Record<string, unknown> = { prenoms: "Samira Odalia" };
    const verdict = verifyMrz("P<FRAHADDOUCHE<<SAMIRA<ODELIA\nabc", fields);
    expect(reconcileWithMrz(fields, verdict)).toEqual([]);
    expect(fields.prenoms).toBe("Samira Odalia");
  });
});

describe("the spouse appears in the owner's record", () => {
  const owner: TitleHolder = { type: "physique", nom: "HADDOUCHE", prenom: "Samira", quotePart: "100%" };

  it("the spouse's name is sent as GP1 writes it, title included", () => {
    const f = buildNaturalPersonRecord(owner, null, null, null, {
      situationFamiliale: "Marié(e)",
      nomConjoint: "Mr Amar HAMIDI",
    }) as Record<string, unknown>;
    expect(f.nom_conjoint).toBe("Mr Amar HAMIDI");
    expect(f.situation_maritale).toBe("marie");
  });

  it("GP1 silent on the spouse: the box is not sent empty", () => {
    const f = buildNaturalPersonRecord(owner, null, null, null, {
      situationFamiliale: "Marié(e)",
      nomConjoint: "   ",
    }) as Record<string, unknown>;
    expect("nom_conjoint" in f).toBe(false);
  });

  it("a co-landlord does not receive the first one's spouse", () => {
    const f = buildNaturalPersonRecord(
      { type: "physique", nom: "HAMIDI", prenom: "Amar", quotePart: "100%" },
      null,
      null,
      null,
      null
    ) as Record<string, unknown>;
    expect("nom_conjoint" in f).toBe(false);
  });
});
