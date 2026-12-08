import { describe, expect, it } from "vitest";

import {
  MARRIAGE_LINK_QUESTION_LABELS,
  MARRIAGE_LINK_QUESTIONS,
  MYNOTARY_MARRIAGE_LINK_RECORD_TYPE,
  marriageLinkNotice,
  marriageCountryCode,
  marriageCountryCodeWithSource,
  marriageLinkAnswers,
  marriageLinkRegimeCode,
  type DeedMarriage,
} from "../../src/mynotary/mynotary-marriage-link";
// The marriage date has lived in the mandate records module since
// 15/09/2026 (the matrimonial regime needs it); the marriage link imports it.
import { countryIsoAlpha2, deedDateToIso, clearableThroughMynotaryApi } from "../../src/mynotary/mynotary-mandate-records";
// The frozen schema of the marriage data record (taken on 28/08/2026).
import marriageLinkSchema from "../../src/mynotary/schemas/marriage-link-record.json";

/**
 * The cases follow the wordings of the portfolio's deeds (taken on 28/08/2026,
 * read through their text layer only): the shapes are the notaries', the
 * names, places and dates are fictitious.
 */

describe("the date of celebration", () => {
  it("accepts the ISO format as is", () => {
    expect(deedDateToIso("2012-10-05")).toBe("2012-10-05");
  });

  it('understands "le 17 mai 1979", as the notary writes it', () => {
    expect(deedDateToIso("17 mai 1979")).toBe("1979-05-17");
    expect(deedDateToIso("6 avril 2013")).toBe("2013-04-06");
    expect(deedDateToIso("1er mars 2019")).toBe("2019-03-01");
    expect(deedDateToIso("27 décembre 2008")).toBe("2008-12-27");
  });

  it("understands the numeric format", () => {
    expect(deedDateToIso("05/10/2012")).toBe("2012-10-05");
    expect(deedDateToIso("7-3-2020")).toBe("2020-03-07");
  });

  it("⚠ returns null rather than an approximate date", () => {
    expect(deedDateToIso("en 1979")).toBeNull();
    expect(deedDateToIso("mai 1979")).toBeNull();
    expect(deedDateToIso(null)).toBeNull();
    expect(deedDateToIso("")).toBeNull();
  });
});

describe("the country of celebration", () => {
  it("⚠⚠ returns the TWO-LETTER code, the only accepted format", () => {
    // Tested on 28/08/2026: "FR" and "GB" are kept by MyNotary; "FRANCE",
    // "FRA", "250" and "ROYAUME-UNI" are silently dropped.
    expect(marriageCountryCode("FRANCE")).toBe("FR");
    expect(marriageCountryCode("ROYAUME-UNI")).toBe("GB");
    expect(marriageCountryCode("PORTUGAL")).toBe("PT");
    expect(marriageCountryCode("SUISSE")).toBe("CH");
  });

  it("finds it when buried in the place label", () => {
    // The shape a notary writes (place fictitious here):
    // "VILA DO ENSAIO, province de Teste, (PORTUGAL)".
    expect(marriageCountryCode("VILA DO ENSAIO, province de Teste, (PORTUGAL)")).toBe("PT");
    expect(marriageCountryCode("ESSAYFORD UPON WYE (ROYAUME-UNI)")).toBe("GB");
    expect(marriageCountryCode("COMBE-ESSAI (SUISSE)")).toBe("CH");
  });

  it("⚠ returns null for an unknown country: never invented", () => {
    expect(marriageCountryCode("PAYS IMAGINAIRE")).toBeNull();
    expect(marriageCountryCode("PARIS")).toBeNull();
    expect(marriageCountryCode(null)).toBeNull();
  });

  it("⚠⚠ THE AGENCY'S DECISION 12 (15/09/2026): a French postcode and no foreign country means France", () => {
    // The notary only writes the country when abroad; French Guiana is in France.
    expect(marriageCountryCode("ANSE-ESSAI (97399)")).toBe("FR");
    expect(marriageCountryCode("VILLE-ESSAI 38990")).toBe("FR");
    expect(marriageCountryCode("BOURG-ESSAI (01990)")).toBe("FR");
    expect(marriageCountryCode("SAINT-EXEMPLE (73990)")).toBe("FR");
    expect(marriageCountryCode("MONT-FICTIF (11990)")).toBe("FR");
    // A named foreign country wins, postcode or not.
    expect(marriageCountryCode("VILA DO ENSAIO (PORTUGAL)")).toBe("PT");
    expect(marriageCountryCode("COMBE-ESSAI (SUISSE)")).toBe("CH");
    expect(marriageCountryCode("ESSAYFORD UPON WYE (ROYAUME-UNI)")).toBe("GB");
    // A code no French municipality uses does not make France.
    expect(marriageCountryCode("QUELQUE PART (99999)")).toBeNull();
    expect(marriageCountryCode("QUELQUE PART (00100)")).toBeNull();
    // And five digits in the middle of a label are not a trailing postcode.
    expect(marriageCountryCode("12345 RUE DU PORT")).toBeNull();
  });

  it("⚠⚠ a TWO-LETTER municipality is not a country: Us (95) is not the United States", () => {
    // Measured on 15/09/2026: "US (95450)" gave `US`, "EU (76260)" gave `EU`
    // (a two-letter piece was taken for an ISO code). Since decision 12, these
    // places are in France.
    expect(marriageCountryCode("US (95450)")).toBe("FR");
    expect(marriageCountryCode("EU (76260)")).toBe("FR");
    expect(marriageCountryCode("AY (51160)")).toBe("FR");
    expect(marriageCountryCode("GY (70700)")).toBe("FR");
    // Without a postcode, a two-letter place sets nothing at all.
    expect(marriageCountryCode("US")).toBeNull();
    expect(marriageCountryCode("EU")).toBeNull();
    // The raw code is still accepted where it is expected (a nationality read as "FR").
    expect(countryIsoAlpha2("FR")).toBe("FR");
    expect(countryIsoAlpha2("US", { codeBrut: false })).toBeNull();
  });

  it("⚠⚠ MONACO IS NOT FRANCE: 98000 is not a French postcode, and Monaco is a country (MC)", () => {
    // Measured on 15/09/2026 (third round): "MONACO (98000)" gave FR on the
    // link's data record.
    expect(marriageCountryCode("MONACO (98000)")).toBe("MC");
    expect(marriageCountryCode("MONTE-CARLO (98000)")).toBe("MC");
    expect(marriageCountryCode("MONACO")).toBe("MC");
    expect(marriageCountryCode("QUELQUE PART (98012)")).toBeNull();
    // The overseas territories stay in France (971 to 978, 984 to 989).
    expect(marriageCountryCode("SAINT-DENIS (97400)")).toBe("FR");
    expect(marriageCountryCode("MAMOUDZOU (97600)")).toBe("FR");
    expect(marriageCountryCode("NOUMEA (98800)")).toBe("FR");
    expect(marriageCountryCode("PAPEETE (98714)")).toBe("FR");
    // 96 and 99 exist for no municipality.
    expect(marriageCountryCode("QUELQUE PART (96000)")).toBeNull();
    expect(marriageCountryCode("QUELQUE PART (99000)")).toBeNull();
  });

  it("⚠ WHAT THE RULE CANNOT DO: a foreign city with a five-digit code, written without its country, passes for France, and the source is stated", () => {
    // For lack of a list of French municipalities, "BORGO PROVA (20199)" (Corsica?)
    // gives FR: that is the bet of decision 12 (the notary writes the country
    // when abroad). The source "déduit du code postal du lieu" is written in the
    // step so the manager sees it; open question to the agency.
    expect(marriageCountryCode("BORGO PROVA (20199)")).toBe("FR");
    expect(marriageCountryCodeWithSource("BORGO PROVA (20199)")).toEqual({ code: "FR", origine: "code-postal" });
    expect(marriageCountryCodeWithSource("BORGO PROVA (ITALIE)")).toEqual({ code: "IT", origine: "libelle" });
    expect(marriageCountryCodeWithSource("BORGO PROVA")).toBeNull();
    expect(marriageLinkNotice({ ville_mariage: "BORGO PROVA (20199)", pays_mariage: "FR" })).toBe(
      "état civil du mariage : BORGO PROVA (20199) ; pays : FR (déduit du code postal du lieu)"
    );
    expect(marriageLinkNotice({ ville_mariage: "BORGO PROVA (ITALIE)", pays_mariage: "IT" })).toBe(
      "état civil du mariage : BORGO PROVA (ITALIE) ; pays : IT"
    );
  });
});

describe("the matrimonial regime", () => {
  it("recognises the three regimes the link accepts", () => {
    expect(marriageLinkRegimeCode("Marié sous le régime de la séparation de biens")).toBe("separation");
    expect(marriageLinkRegimeCode("mariés sous le régime de la communauté légale")).toBe("communaute");
    expect(marriageLinkRegimeCode("sous le régime de la participation aux acquêts")).toBe("participation");
  });

  it("⚠⚠ does NOT fold universal community into community of property", () => {
    // It takes in all property, including separate property: the mandate cannot
    // commit the same things. Nothing is better than an approximation.
    expect(marriageLinkRegimeCode("mariés sous le régime de la communauté universelle")).toBeNull();
  });

  it("returns null on a foreign or unstated regime", () => {
    expect(marriageLinkRegimeCode("régime légal portugais")).toBeNull();
    expect(marriageLinkRegimeCode("Célibataire")).toBeNull();
    expect(marriageLinkRegimeCode(null)).toBeNull();
  });
});

describe("the marriage link answers", () => {
  it("builds the link from what the deed states", () => {
    const q = marriageLinkAnswers({
      lieu: "BOURG-ESSAI (01990)",
      date: "17 mai 1979",
      regime: "sous le régime de la communauté légale",
    });
    expect(q).toEqual({
      date_mariage: "1979-05-17",
      date_mariage_complet: "oui",
      ville_mariage: "BOURG-ESSAI (01990)",
      // Decision 12: the French postcode means France.
      pays_mariage: "FR",
      regime_matrimonial_libre: "communaute",
      // Decision 14: "communauté légale" for a 1979 marriage is the legal regime
      // without contract (the record goes out as `sans_contrat_apres_1966`), and
      // the link says so.
      contrat_mariage: "non",
    });
  });

  it("⚠⚠ DECISION 14: a FOREIGN-law regime goes out as TEXT on the link, never under a French family (6836)", () => {
    // Real kept reading 6836: "Marié sous le régime légal suisse de la
    // participation aux acquêts" for both holders. Until 15/09/2026 the link got
    // `participation` (the participation in acquests of the French Civil Code):
    // a wrong value in a notarial deed.
    const statement6836 = "Marié sous le régime légal suisse de la participation aux acquêts";
    expect(marriageLinkRegimeCode(statement6836)).toBeNull();
    expect(marriageLinkAnswers({ regime: statement6836 })).toEqual({
      regime_matrimonial_etranger: "régime légal suisse de la participation aux acquêts",
    });
    expect(marriageLinkNotice(marriageLinkAnswers({ regime: statement6836 })!)).toBe(
      "état civil du mariage : date et lieu non donnés par l'acte ; régime de droit étranger écrit en texte sur le lien : « régime légal suisse de la participation aux acquêts »"
    );
    // A regional civil law ("régime légal catalan", statement made up here): same rule.
    const regionalLaw = marriageLinkAnswers({
      regime: "marié sous le régime légal catalan de la séparation de biens à défaut de contrat de mariage",
    });
    expect(regionalLaw?.regime_matrimonial_etranger).toBe(
      "régime légal catalan de la séparation de biens à défaut de contrat de mariage"
    );
    expect(regionalLaw?.regime_matrimonial_libre).toBeUndefined();
    expect(regionalLaw?.contrat_mariage).toBe("non");
    // A French regime stays coded as a family.
    expect(marriageLinkAnswers({ regime: "sous le régime de la participation aux acquêts" })).toEqual({
      regime_matrimonial_libre: "participation",
    });
  });

  it("⚠⚠ DECISION 14: the link carries the contract and the change on EXPRESS mention only", () => {
    // 6141 / 6312 / 6029, the document's full sentence: legal regime, no
    // contract, unchanged.
    const q = marriageLinkAnswers({
      lieu: "ANSE-ESSAI (97399)",
      date: "24 novembre 2005",
      regime:
        "sous le régime légal de la communauté de biens réduite aux acquêts, à défaut de contrat de mariage préalable à leur union, sans modification depuis",
    });
    expect(q).toEqual({
      date_mariage: "2005-11-24",
      date_mariage_complet: "oui",
      ville_mariage: "ANSE-ESSAI (97399)",
      pays_mariage: "FR",
      regime_matrimonial_libre: "communaute",
      contrat_mariage: "non",
      changement_regime: "non",
    });
    // The short form of 6141: nothing on the contract or the change (not stated).
    expect(marriageLinkAnswers({ regime: "communauté de biens réduite aux acquêts" })).toEqual({
      regime_matrimonial_libre: "communaute",
    });
    // 6273, the named contract: notary, city, date, adopted regime.
    const contract = marriageLinkAnswers({
      lieu: "PRE-EXEMPLE (42990)",
      date: "15 septembre 2017",
      regime:
        "Mariée sous le régime de la séparation de biens pure et simple défini par les articles 1536 et suivants du Code civil aux termes du contrat de mariage reçu par Maître Mireille VASSEUR, notaire à VILLE-ESSAI 2ÈME ARRONDISSEMENT (38002), le 6 juillet 2017.",
    });
    expect(contract).toEqual({
      date_mariage: "2017-09-15",
      date_mariage_complet: "oui",
      ville_mariage: "PRE-EXEMPLE (42990)",
      pays_mariage: "FR",
      regime_matrimonial_libre: "separation",
      contrat_mariage: "oui",
      date_contrat_mariage: "2017-07-06",
      contrat_mariage_nom_notaire: "Mireille VASSEUR",
      contrat_mariage_ville_notaire: "VILLE-ESSAI 2ÈME ARRONDISSEMENT (38002)",
      contrat_regime_matrimonial: "separation_biens",
    });
    expect(marriageLinkNotice(contract!)).toContain(
      "contrat de mariage : oui (reçu par Maître Mireille VASSEUR, notaire à VILLE-ESSAI 2ÈME ARRONDISSEMENT (38002), le 2017-07-06)"
    );
    // "Reçu par Maître Jean PEYRARD notaire à PARIS, le 11 juin 1984" (no comma before "notaire").
    const peyrard = marriageLinkAnswers({
      regime:
        "Soumise au régime de la séparation de biens aux termes de leur contrat de mariage reçu par Maître Jean PEYRARD notaire à PARIS, le 11 juin 1984, préalablement à leur union. Ce régime n'a subi aucune modification conventionnelle ou judiciaire.",
    });
    expect(peyrard).toMatchObject({
      contrat_mariage: "oui",
      contrat_mariage_nom_notaire: "Jean PEYRARD",
      contrat_mariage_ville_notaire: "PARIS",
      date_contrat_mariage: "1984-06-11",
      contrat_regime_matrimonial: "separation_biens",
      changement_regime: "non",
    });
    // A named contract without a readable notary: "oui" and the adopted regime, nothing invented.
    expect(
      marriageLinkAnswers({
        regime: "mariés sous le régime de la communauté réduite aux acquêts aux termes de leur contrat de mariage",
      })
    ).toEqual({
      regime_matrimonial_libre: "communaute",
      contrat_mariage: "oui",
      contrat_regime_matrimonial: "communaute_reduite_acquets",
    });
    // Every question set has its plain label.
    for (const id of Object.keys({ ...q, ...contract, ...peyrard })) {
      expect(MARRIAGE_LINK_QUESTION_LABELS[id], id).toBeTruthy();
    }
  });

  it('⚠⚠ DECISION 14, 6094: the word "communauté" of the summary is not in the document, it no longer goes out; the link says what the deed writes', () => {
    // The reading summary: "communauté (mariés sans contrat, régime non
    // modifié depuis)". The deed's appearance clause (citationAcquereur): "MARIE
    // avec ladite dame à PUEBLO ENSAYO ... le 21 SEPTEMBRE 1967, sans avoir fait
    // précéder leur union d'un contrat et sans que ce régime ait été modifié
    // depuis ainsi déclaré." No regime named.
    const quote =
      "LE LOT NUMERO QUATRE - soit au cinquième étage, un appartement [...] attribué à Monsieur Xavier FERRAGUT-CARBONELL, professeur, demeurant à PUEBLO ENSAYO (Sierra Prueba - MEXIQUE) époux de Madame Elena MASSOT-MASSOT, De Nationalité Mexicaine, NE à PUEBLO ENSAYO (Sierra Prueba - MEXIQUE) le 3 MARS 1941, MARIE avec ladite dame à PUEBLO ENSAYO (Sierra Prueba - (MEXIQUE) le 21 SEPTEMBRE 1967, sans avoir fait précéder leur union d'un contrat et sans que ce régime ait été modifié depuis ainsi déclaré. - CEUX EXPOSE, il est passé à la rédaction des actes objets des présentes [...] attribués à Monsieur Xavier FERRAGUT-CARBONELL pour fournir le montant de ses droits, ce qu'il accepte expressément.";
    // ⚠ The appearance clause is only read for the spouses it NAMES (sixth
    // round): the link carries the spouses, and Xavier FERRAGUT-CARBONELL's
    // sentence ("époux de Madame Elena ..." stays in HIS block) is attributed to him.
    const spouses = [
      { prenom: "Xavier", nom: "FERRAGUT-CARBONELL" },
      { prenom: "Elena", nom: "MASSOT-MASSOT" },
    ];
    const q = marriageLinkAnswers({
      lieu: "PUEBLO ENSAYO (Sierra Prueba - Mexique)",
      date: "1967-09-21",
      regime: "communauté (mariés sans contrat, régime non modifié depuis)",
      citation: quote,
      epoux: spouses,
    });
    expect(q).toEqual({
      date_mariage: "1967-09-21",
      date_mariage_complet: "oui",
      ville_mariage: "PUEBLO ENSAYO (Sierra Prueba - Mexique)",
      pays_mariage: "MX",
      contrat_mariage: "non",
      changement_regime: "non",
    });
    expect(q?.regime_matrimonial_libre).toBeUndefined();
    // Without the spouses, the appearance clause is not read: the summary alone
    // speaks (nothing is attributed to a stranger).
    expect(
      marriageLinkAnswers({ regime: "communauté (mariés sans contrat, régime non modifié depuis)", citation: quote })
        ?.regime_matrimonial_libre
    ).toBe("communaute");
    // Without the appearance clause, the summary alone keeps its word: the
    // family goes out, and the principal's record says "communauté sans précision".
    expect(marriageLinkAnswers({ regime: "communauté (mariés sans contrat, régime non modifié depuis)" })).toEqual({
      regime_matrimonial_libre: "communaute",
      contrat_mariage: "non",
      changement_regime: "non",
    });
  });

  it('⚠ the change block: never "non" unless the deed writes it, "oui" on a named change deed', () => {
    expect(marriageLinkAnswers({ regime: "sous le régime de la séparation de biens" })?.changement_regime).toBeUndefined();
    expect(
      marriageLinkAnswers({ regime: "sous le régime de la séparation de biens. Ce régime n'a pas fait l'objet de modification." })
        ?.changement_regime
    ).toBe("non");
    expect(
      marriageLinkAnswers({
        regime:
          "sous le régime de la séparation de biens aux termes d'un acte de changement de régime matrimonial reçu par Maître Paul DURAND, notaire à CITE-ESSAI, le 9 mars 2011",
      })
    ).toMatchObject({
      changement_regime: "oui",
      changement_regime_nom_notaire: "Paul DURAND",
      changement_regime_ville_notaire: "CITE-ESSAI",
      date_changement_regime: "2011-03-09",
      changement_regime_matrimonial: "separation_biens",
    });
  });

  it("sets the country when the deed names it", () => {
    const q = marriageLinkAnswers({
      lieu: "ESSAYFORD UPON WYE (ROYAUME-UNI)",
      date: "9 juin 2003",
    });
    expect(q?.pays_mariage).toBe("GB");
    // The country the deed states separately wins over the place.
    expect(marriageLinkAnswers({ lieu: "VILLE LOINTAINE", pays: "Laos" })?.pays_mariage).toBeUndefined();
    expect(marriageLinkAnswers({ lieu: "COMBE-ESSAI", pays: "Suisse" })?.pays_mariage).toBe("CH");
  });

  it("⚠ a STATED country unknown to the table does not let France be inferred from the place's postcode", () => {
    // Same family as the nationality / issuing country fallback: a value that
    // is present but cannot be translated must not let another value be invented.
    expect(marriageLinkAnswers({ lieu: "QUELQUE PART (75001)", pays: "Pays imaginaire" })?.pays_mariage).toBeUndefined();
    // Without a stated country, the place's postcode infers France (decision 12).
    expect(marriageLinkAnswers({ lieu: "QUELQUE PART (75001)" })?.pays_mariage).toBe("FR");
    // "PUEBLO ENSAYO (Sierra Prueba - Mexique)" (6094): the country is the second piece of the dash.
    expect(marriageCountryCode("PUEBLO ENSAYO (Sierra Prueba - Mexique)")).toBe("MX");
  });

  it("⚠⚠ SETS NOTHING when the deed gives no date, place or regime", () => {
    expect(marriageLinkAnswers({})).toBeNull();
    expect(marriageLinkAnswers({ lieu: "   ", date: null })).toBeNull();
    // A regime the link does not know (universal community) sets nothing either.
    expect(marriageLinkAnswers({ regime: "communauté universelle" })).toBeNull();
  });

  it("⚠⚠ the REGIME ALONE is written on the link's data record (6273, 15/09/2026)", () => {
    // Since the link is declared between the spouses, its data record exists
    // at MyNotary: leaving it empty while the deed gives the regime sent the
    // mandate without a regime (the principal's record had `separation_bien`,
    // the link's data record stayed `{}`).
    expect(marriageLinkAnswers({ regime: "Mariée sous le régime de la séparation de biens" })).toEqual({
      regime_matrimonial_libre: "separation",
    });
    // ⚠ And the notice says the link only carries the regime's FAMILY: on 6141
    // the manager read "aucun régime matrimonial n'est posé" on the record then
    // "régime : communauté de biens" on the link.
    const family =
      "(le lien ne connaît que la famille du régime : communauté, séparation ou participation ; le régime précis est celui de la fiche du mandant)";
    expect(marriageLinkNotice({ regime_matrimonial_libre: "separation" })).toBe(
      `régime du lien écrit : séparation de biens ${family} ; date et lieu du mariage non donnés par l'acte`
    );
    // With the place and date, the regime is added to the notice.
    expect(
      marriageLinkNotice({
        ville_mariage: "ANSE-ESSAI (97399)",
        date_mariage: "2005-11-24",
        regime_matrimonial_libre: "communaute",
      })
    ).toBe(`état civil du mariage : ANSE-ESSAI (97399), le 2005-11-24 ; régime du lien : communauté de biens ${family}`);
  });

  it("makes do with the place alone, or the date alone", () => {
    expect(marriageLinkAnswers({ lieu: "HAMEAU-ESSAI (62990)" })).toEqual({
      ville_mariage: "HAMEAU-ESSAI (62990)",
      pays_mariage: "FR",
    });
    // Without a postcode or a named country, the city alone: nothing is guessed.
    expect(marriageLinkAnswers({ lieu: "HAMEAU-ESSAI" })).toEqual({ ville_mariage: "HAMEAU-ESSAI" });
    expect(marriageLinkAnswers({ date: "8 juin 1997" })).toEqual({
      date_mariage: "1997-06-08",
      date_mariage_complet: "oui",
    });
  });
});

describe("what the manager is told", () => {
  it("names the place and date, and NO LONGER mentions attaching: the API links the records since 15/09/2026", () => {
    const q = marriageLinkAnswers({ lieu: "MONT-FICTIF (11990)", date: "1er mars 2019" })!;
    const m = marriageLinkNotice(q);
    expect(m).toMatch(/MONT-FICTIF/);
    expect(m).toMatch(/2019-03-01/);
    // A leftover "to attach" reminder would have people re-enter what has
    // already gone out (lesson of 28/08/2026).
    expect(m).not.toMatch(/rattacher/);
    // ⚠ And the country's SOURCE is stated (rule 16): "FR" here comes from the
    // place's postcode alone (decision 12), not from a country the notary wrote.
    expect(m).toBe("état civil du mariage : MONT-FICTIF (11990), le 2019-03-01 ; pays : FR (déduit du code postal du lieu)");
  });

  it("makes do with the place alone, or the date alone, without a stray comma", () => {
    expect(marriageLinkNotice({ ville_mariage: "HAMEAU-ESSAI (62990)" })).toBe("état civil du mariage : HAMEAU-ESSAI (62990)");
    expect(marriageLinkNotice({ date_mariage: "1997-06-08" })).toBe("état civil du mariage : le 1997-06-08");
  });
});

/**
 * ⚠⚠ THE MARRIAGE LINK IS PINNED AGAINST ITS SCHEMA (seventh round, 15/09/2026).
 *
 * The 18 ids and the list values the send writes on the marriage data record
 * were checked by NO test against `schemas-mynotary/lien-mariage.json` (taken
 * on 28/08/2026), while the legal entity record, the co-ownership, the
 * person, the operation and the REPRESENTATION link each have theirs. Their
 * API ignores without refusing (trap no. 1): a rename at MyNotary would have
 * gone unnoticed.
 */
describe("⚠⚠ the marriage link, pinned against schemas-mynotary/lien-mariage.json", () => {
  type SchemaQuestion = { id: string; type: string; choices?: Array<string | { id?: string }> };
  const schema = marriageLinkSchema as { type: string; questions: SchemaQuestion[] };
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const choicesOf = (q: SchemaQuestion) =>
    (q.choices ?? []).map((c) => (typeof c === "string" ? c : (c.id ?? ""))).filter(Boolean);
  const EXPECTED_FORM: Record<string, string> = {
    TEXT: "texte",
    SELECT: "choix",
    "SELECT-BINARY": "choix",
    DATE: "date",
    COUNTRY: "pays",
    YEAR: "annee",
  };

  it("the frozen schema is the marriage data record's one", () => {
    expect(schema.type).toBe(MYNOTARY_MARRIAGE_LINK_RECORD_TYPE);
    expect(schema.questions.length).toBe(23);
  });

  it("the question list names ALL the schema questions (excluding condition blocks), with the form of their type", () => {
    const expected = schema.questions.filter((q) => q.type !== "CONDITION_BLOCK").map((q) => q.id);
    expect(MARRIAGE_LINK_QUESTIONS.map((q) => q.id).sort()).toEqual([...expected].sort());
    for (const q of MARRIAGE_LINK_QUESTIONS) {
      const s = byId.get(q.id)!;
      expect(EXPECTED_FORM[s.type], `${q.id} est de type ${s.type}`).toBe(q.forme);
      expect(q.libelle.trim()).not.toBe("");
    }
    // One list, two readings: the labels derive from it.
    expect(Object.keys(MARRIAGE_LINK_QUESTION_LABELS).sort()).toEqual(MARRIAGE_LINK_QUESTIONS.map((q) => q.id).sort());
    for (const id of Object.keys(MARRIAGE_LINK_QUESTION_LABELS)) expect(byId.has(id), id).toBe(true);
  });

  it("⚠⚠ only a TEXT can be cleared through their API (measured on 15/09/2026 on a marriage data record)", () => {
    const clearable = MARRIAGE_LINK_QUESTIONS.filter((q) => clearableThroughMynotaryApi(q.forme)).map((q) => q.id);
    // Read back empty after a PUT of '': city, notary, foreign regime.
    expect(clearable).toContain("ville_mariage");
    expect(clearable).toContain("contrat_mariage_nom_notaire");
    expect(clearable).toContain("regime_matrimonial_etranger");
    // Read back UNCHANGED after a PUT of '' (and after null): the date, the country, the choices.
    for (const id of ["date_mariage", "pays_mariage", "regime_matrimonial_libre", "contrat_mariage", "date_mariage_complet"]) {
      expect(clearable, id).not.toContain(id);
    }
  });

  it("every id written by the link answers exists, and every list value is among its choices (the portfolio statements)", () => {
    const spouses6094 = [
      { prenom: "Xavier", nom: "FERRAGUT-CARBONELL" },
      { prenom: "Elena", nom: "MASSOT-MASSOT" },
    ];
    const cases: DeedMarriage[] = [
      // 6141: place, date, short form of the regime.
      { lieu: "ANSE-ESSAI (97399)", date: "24 novembre 2005", regime: "communauté de biens réduite aux acquêts" },
      // 6273: the named contract.
      {
        lieu: "PRE-EXEMPLE (42990)",
        date: "15 septembre 2017",
        regime:
          "Mariée sous le régime de la séparation de biens pure et simple défini par les articles 1536 et suivants du Code civil aux termes du contrat de mariage reçu par Maître Mireille VASSEUR, notaire à VILLE-ESSAI 2ÈME ARRONDISSEMENT (38002), le 6 juillet 2017.",
      },
      // 6836: foreign law.
      { regime: "Marié sous le régime légal suisse de la participation aux acquêts" },
      // 6094: no contract, unchanged, appearance clause read for the named spouses.
      {
        lieu: "PUEBLO ENSAYO (Sierra Prueba - Mexique)",
        date: "1967-09-21",
        regime: "communauté (mariés sans contrat, régime non modifié depuis)",
        citation:
          "Monsieur Xavier FERRAGUT-CARBONELL, professeur, demeurant à PUEBLO ENSAYO (Sierra Prueba - MEXIQUE) époux de Madame Elena MASSOT-MASSOT, MARIE avec ladite dame à PUEBLO ENSAYO le 21 SEPTEMBRE 1967, sans avoir fait précéder leur union d'un contrat et sans que ce régime ait été modifié depuis ainsi déclaré.",
        epoux: spouses6094,
      },
      // The named contract without a comma before "notaire", with the change denied.
      {
        regime:
          "Soumise au régime de la séparation de biens aux termes de leur contrat de mariage reçu par Maître Jean PEYRARD notaire à PARIS, le 11 juin 1984, préalablement à leur union. Ce régime n'a subi aucune modification conventionnelle ou judiciaire.",
      },
      // A named change of regime.
      {
        regime:
          "mariés sous le régime de la communauté réduite aux acquêts, régime modifié par acte de changement de régime matrimonial reçu par Maître Paul DURAND, notaire à LYON, le 6 mai 2009, adoptant la séparation de biens",
      },
      // Movables and acquests by contract: the adopted regime "autre" and its label.
      {
        date: "14 mai 1958",
        regime:
          "mariés sous le régime de la communauté de meubles et acquêts aux termes de leur contrat de mariage reçu par Maître Jean MARTIN, notaire à NANTES, le 5 mai 1958",
      },
      // A change of regime to movables and acquests: "autre" and its label, change side.
      {
        regime:
          "mariés sous le régime de la communauté de meubles et acquêts, régime modifié par acte de changement de régime matrimonial reçu par Maître Paul DURAND, notaire à LYON, le 6 mai 2009",
      },
    ];
    let seenQuestions = 0;
    for (const m of cases) {
      const q = marriageLinkAnswers(m);
      expect(q, JSON.stringify(m)).not.toBeNull();
      for (const [id, value] of Object.entries(q!)) {
        seenQuestions++;
        const s = byId.get(id);
        expect(s, `${id} n'existe pas dans lien-mariage.json`).toBeTruthy();
        if (s!.type === "SELECT" || s!.type === "SELECT-BINARY") {
          expect(choicesOf(s!), `${id} = ${String(value)}`).toContain(String(value));
        }
      }
    }
    // The 18 questions the send can write have all been seen at least once.
    const written = new Set(cases.flatMap((m) => Object.keys(marriageLinkAnswers(m) ?? {})));
    for (const id of [
      "date_mariage",
      "date_mariage_complet",
      "ville_mariage",
      "pays_mariage",
      "regime_matrimonial_libre",
      "regime_matrimonial_etranger",
      "contrat_mariage",
      "date_contrat_mariage",
      "contrat_mariage_nom_notaire",
      "contrat_mariage_ville_notaire",
      "contrat_regime_matrimonial",
      "contrat_regime_matrimonial_autre",
      "changement_regime",
      "date_changement_regime",
      "changement_regime_nom_notaire",
      "changement_regime_ville_notaire",
      "changement_regime_matrimonial",
      "changement_regime_matrimonial_autre",
    ]) {
      expect(written.has(id), `${id} n'a été écrit par aucun cas du banc`).toBe(true);
    }
    expect(seenQuestions).toBeGreaterThan(30);
  });
});
