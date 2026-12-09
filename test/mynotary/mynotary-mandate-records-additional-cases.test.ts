/**
 * GUARD: every id sent to MyNotary must exist on their side.
 *
 * This test answers a real incident (2026-07-28). The first send attempt showed
 * "full chain validated" while SIX of the eight fields sent did not exist: the
 * MyNotary API ignores an unknown id instead of rejecting it. A mandate could
 * be created completely empty with no warning.
 *
 * So every id produced by the module is checked offline against the official
 * descriptions recorded in `schemas-mynotary/` (2026-07-28). For choice lists,
 * the sent value must be among the allowed values: a "provision" where MyNotary
 * expects "provision_mensuelle" would be lost just as silently.
 */

import { describe, expect, it } from "vitest";
import { TERMS } from "../fixtures/agency-terms";
import dwellingSchema from "../../src/mynotary/schemas/dwelling-record.json";
import personSchema from "../../src/mynotary/schemas/natural-person-record.json";
import lettingOperationSchema from "../../src/mynotary/schemas/letting-operation.json";
import {
  countryIsoAlpha2,
  matrimonialRegimeCode,
  mynotaryMaritalStatusCode,
  spouseIsAlreadyPrincipal,
  buildMynotaryPropertyRecord,
  buildSpouseRecord,
  buildNaturalPersonRecord,
  buildMynotaryMandateAnswers,
  deedDateToIso,
  splitAddressLine,
  statementNamesPerson,
  statementNamesASpouse,
  spouseNamedInStatement,
  lotFloorFromChargeStatement,
  regimeWordingFromStatement,
  answeredQuestionIds,
  spouseIndexAmongPrincipals,
  readMatrimonialRegime,
  notMarriedPerDeed,
  setAnswerIfPresent,
  matrimonialRegimeNote,
  mandateMatrimonialRegime,
  recognizedButUncodedRegime,
  splitSurnameAndGivenNamesByCapitals,
  sexFromTitle,
  internationalPhoneNumber,
  phoneNumberLooksIncomplete,
  unknownLeaseTypeValue,
  answerValueAsText,
  rememberedAnswerValue,
} from "../../src/mynotary/mynotary-mandate-records";
import type { DpeReading, MynotaryAnswers } from "../../src/mynotary/mynotary-mandate-records";
import type {
  TitleDeedExtraction,
  RecoverableCharges,
  Decisions,
  TitleHolder,
  PropertyTaxSummary,
  LeaseType,
} from "../../src/owner-file/owner-file-types";
import type { ExtractedIdentityDocument } from "../../src/documents/extracted-document-types";

type Schema = { questions: Array<{ id: string; type: string; choices?: string[] }> };

function index(s: unknown) {
  const m = new Map<string, { type: string; choices?: string[] }>();
  for (const q of (s as Schema).questions) {
    // MyNotary reuses some ids across blocks; the first definition is kept, which
    // is enough to validate existence and type.
    if (!m.has(q.id)) m.set(q.id, { type: q.type, choices: q.choices });
  }
  return m;
}

const PROPERTY = index(dwellingSchema);
const PERSON = index(personSchema);
const OPERATION_FIXTURE = index(lettingOperationSchema);

/** Checks existence + membership in the allowed choices. */
function check(answers: Record<string, unknown>, schema: typeof PROPERTY, or: string) {
  const problems: string[] = [];
  for (const [id, value] of Object.entries(answers)) {
    const def = schema.get(id);
    if (!def) {
      problems.push(`${or} · « ${id} » n'existe pas chez MyNotary`);
      continue;
    }
    if (def.choices?.length && typeof value === "string" && !def.choices.includes(value)) {
      problems.push(`${or} · « ${id} » = « ${value} » hors des choix autorisés (${def.choices.join(", ")})`);
    }
  }
  return problems;
}

/** The street of a set address, as the record holds it: an answer is an `unknown`. */
function streetOf(address: unknown) {
  return address && typeof address === "object" && "rue" in address ? address.rue : undefined;
}

/* ------------------------------------------------------- realistic fixture */

const DEED: TitleDeedExtraction = {
  typeTitre: "acte_complet",
  adresse: "12 bis rue des Lilas",
  cp: "99123",
  ville: "Villeneuve-les-Essais",
  surface: 48.5,
  surfaceCarrez: 47.6,
  pieces: 3,
  anneeConstruction: 1981,
  copropriete: true,
  lots: [{ num: "12", nature: "appartement" }],
  cadastre: { section: "AB", numero: "0123" },
  natureDetention: "physique",
  detenteurs: [
    {
      type: "physique",
      prenom: "Marie",
      nom: "DURAND",
      profession: "architecte",
      statutMatrimonial: "mariée sous le régime de la communauté légale",
      domicile: "4 avenue du Parc, 99123 Villeneuve-les-Essais",
      quotePart: "100%",
    },
  ],
  dateAcquisition: "2016-03-21",
  origineProp: "achat",
  notaire: "Maître MARTIN",
};

const TAX: PropertyTaxSummary = {
  identifiantFiscal: "990000123456",
  surfaceCadastrale: 48,
  montantTotal: 1236,
  teom: 189,
  teomMensuel: 15.75,
};

const DECISIONS_FIXTURE: Decisions = {
  permisLouerDeclare: false,
  encadrementLoyerDeclare: false,
  encadrementLoyerPlafondM2: "",
  loyerSuperieurPlafondConfirme: false,
  lotsExclus: [],
  ribRetenu: "",
  typeBail: "nu",
  mobilierMeuble: [],
  dureeBailMois: 36,
  loyerMensuel: "690",
  chargesMensuelles: "85",
  listeDesCharges: "",
  typeCharges: "provision",
  bienActuellementLoue: true,
  loue18DerniersMois: null,
  vacanceLocativeSouhaitee: null,
  depotGarantie: "690",
  locataires: [{ prenom: "Paul", nom: "BERNARD", telephone: "0600000000", email: "p@b.fr", cniAbsente: false }],
  proceduresEnCours: "",
  statutAssuranceLocataire: null,
  locataireAJour: true,
  impayesPrecisions: "",
  gliSouhaitee: true,
  locarecoursAdhesion: false,
  dispositifFiscal: true,
  dispositifFiscalCle: "pinel",
  dispositifFiscalLequel: "engagement 9 ans",
  pnoSouscrite: false,
  pnoAbsenteDeclaree: true,
  pnoGestlokAdhesion: true,
  notesLibres: "",
};

describe("the lot floor, written NOWHERE but in the charge statement", () => {
  const CHARGE_STATEMENT: RecoverableCharges = {
    lignes: [
      { label: "Charges ascenseurs", mensuel: 12, lot: "Lot n° 0007 garage Etage: sous-sol" },
      { label: "Eau froide", mensuel: 18, lot: "Lot n° 0045 appartement T3 Etage: 4ème étage" },
    ],
    total: 30,
    confiance: "haute",
  };

  it("matches by lot NUMBER, leading zeros ignored, never by position", () => {
    // Taking the first line found would give the garage floor to the dwelling.
    expect(lotFloorFromChargeStatement(CHARGE_STATEMENT, "0045")).toBe("4ème étage");
    expect(lotFloorFromChargeStatement(CHARGE_STATEMENT, 45)).toBe("4ème étage");
    expect(lotFloorFromChargeStatement(CHARGE_STATEMENT, "7")).toBe("sous-sol");
  });

  it("without statement, line or targeted lot number: nothing", () => {
    expect(lotFloorFromChargeStatement(null, "45")).toBeNull();
    expect(lotFloorFromChargeStatement({ lignes: [], total: 0, confiance: "basse" }, "45")).toBeNull();
    expect(lotFloorFromChargeStatement(CHARGE_STATEMENT, null)).toBeNull();
    expect(lotFloorFromChargeStatement(CHARGE_STATEMENT, undefined)).toBeNull();
    // "000" targets no lot once leading zeros are removed.
    expect(lotFloorFromChargeStatement(CHARGE_STATEMENT, "000")).toBeNull();
  });

  it("a lot missing from the statement, a line without lot, a line without floor: nothing invented", () => {
    expect(lotFloorFromChargeStatement(CHARGE_STATEMENT, "318")).toBeNull();
    const withoutFloor: RecoverableCharges = {
      lignes: [
        { label: "Entretien", mensuel: 5, lot: null },
        { label: "Chauffage collectif", mensuel: 40, lot: "Lot n° 0045 appartement T3" },
      ],
      total: 45,
      confiance: "haute",
    };
    expect(lotFloorFromChargeStatement(withoutFloor, "45")).toBeNull();
  });
});

describe("the phone that will receive the signing code", () => {
  it("two leading capital O are the double zero of the international prefix (6836)", () => {
    // GP1 has "OO" for "00": the function returned the string as is, letters
    // included, and MyNotary got an impossible number.
    expect(internationalPhoneNumber("OO 41 78 12 34 56 7")).toBe("+41781234567");
  });

  it("the double zero is read BEFORE the French rule, otherwise a Swiss number becomes French", () => {
    // "00 41 22 33 44" came out as "+33 04 12 23 34 4" on their screen.
    expect(internationalPhoneNumber("00 41 22 33 44")).toBe("+41223344");
    expect(internationalPhoneNumber("06 39 98 41 03")).toBe("+33639984103");
    expect(internationalPhoneNumber("33639984103")).toBe("+33639984103");
    expect(internationalPhoneNumber("+33 6 39 98 41 03")).toBe("+33639984103");
  });

  it("a comment in parentheses is set aside, a letter stuck to the number rejects it", () => {
    expect(internationalPhoneNumber("0639984103 (portable)")).toBe("+33639984103");
    expect(internationalPhoneNumber("06 39 98 41 03 poste 3")).toBeNull();
    expect(internationalPhoneNumber("")).toBeNull();
    expect(internationalPhoneNumber(null)).toBeNull();
    // Neither letter nor digit: nothing to send.
    expect(internationalPhoneNumber("+ -")).toBeNull();
  });

  it("an unusual form is PASSED ON as is, never dropped", () => {
    // Losing the signing number would be worse than sending an approximate form:
    // they will understand it better than our regular expression.
    expect(internationalPhoneNumber("011 44 20 7000 0000")).toBe("011 44 20 7000 0000");
  });

  it("an obviously truncated number is FLAGGED, not fixed", () => {
    // Swiss code followed by six digits where nine are needed: nobody would
    // notice before signing day.
    expect(phoneNumberLooksIncomplete("00 41 22 33 44")).toBe(true);
    expect(phoneNumberLooksIncomplete("06 39 98 41 03")).toBe(false);
    expect(phoneNumberLooksIncomplete(null)).toBe(false);
  });
});

describe("address splitting: the two real-world forms", () => {
  it('"CITY (99120) rest of the address": the notarial deed form', () => {
    expect(splitAddressLine("BELLEFORÊT (99120) 17 rue des Mésanges")).toEqual({
      pays: "France",
      numero: "17",
      rue: "rue des Mésanges",
      codePostal: "99120",
      ville: "BELLEFORÊT",
    });
  });

  it('a single letter followed by a space joins the NUMBER, "RUE" does not', () => {
    expect(splitAddressLine("15 C rue des Alouettes")?.numero).toBe("15 C");
    expect(splitAddressLine("5 RUE DES ALOUETTES")?.numero).toBe("5");
    expect(splitAddressLine("5 RUE DES ALOUETTES")?.rue).toBe("RUE DES ALOUETTES");
  });

  it("postcode and city given as arguments WIN over those of the line", () => {
    const a = splitAddressLine("BELLEFORÊT (99120) 17 rue des Mésanges", "99300", "VILLEBOURG");
    expect(a?.codePostal).toBe("99300");
    expect(a?.ville).toBe("VILLEBOURG");
  });
});

describe("what is inferred from a title, a nationality and a date", () => {
  it("sex is inferred from the title GP1 writes, and from it alone", () => {
    for (const v of ["Mme", "Madame", "Mlle", "MADAME", "Mrs"]) expect(sexFromTitle(v)).toBe("femme");
    for (const v of ["M", "M.", "Mr", "Monsieur", "MONSIEUR"]) expect(sexFromTitle(v)).toBe("homme");
    // "Madame" on a mandate signed by a man is a visible mistake: an unrecognized
    // title sets nothing.
    for (const v of ["Maître", "Docteur", "", null, undefined]) expect(sexFromTitle(v)).toBeNull();
  });

  it("a nationality becomes a two-letter code, and a two-letter commune is not a country", () => {
    expect(countryIsoAlpha2("française")).toBe("FR");
    // A foreign passport writes the nationality in its own language, and its MRZ
    // in three letters.
    expect(countryIsoAlpha2("CHINESE")).toBe("CN");
    expect(countryIsoAlpha2("CHN")).toBe("CN");
    expect(countryIsoAlpha2("fr")).toBe("FR");
    // "US (95450)" is a French commune: a caller splitting a LABEL passes
    // `codeBrut: false`, otherwise the marriage goes to the United States.
    expect(countryIsoAlpha2("US", { codeBrut: false })).toBeNull();
    expect(countryIsoAlpha2("USA")).toBe("US");
    // Nothing is guessed: the manager will enter it rather than a wrong code.
    expect(countryIsoAlpha2("sylvanienne")).toBeNull();
    expect(countryIsoAlpha2(null)).toBeNull();
  });

  it("a marriage date is only kept when precise to the day", () => {
    expect(deedDateToIso("2014-03-08")).toBe("2014-03-08");
    expect(deedDateToIso("08/03/2014")).toBe("2014-03-08");
    expect(deedDateToIso("8-3-2014")).toBe("2014-03-08");
    expect(deedDateToIso("17 juin 1978")).toBe("1978-06-17");
    expect(deedDateToIso("1er août 2025")).toBe("2025-08-01");
    for (const vague of ["juin 1978", "en 1978", "1978", "", null]) expect(deedDateToIso(vague)).toBeNull();
  });
});

describe("only what was read is set: the rule shared by all records", () => {
  it("an empty value, a blank and an unreadable number never become an answer", () => {
    const r: MynotaryAnswers = {};
    setAnswerIfPresent(r, "loyer_initial", null);
    setAnswerIfPresent(r, "charges_montant", undefined);
    setAnswerIfPresent(r, "residence_nom", "   ");
    setAnswerIfPresent(r, "surface_habitable", Number.NaN);
    expect(r).toEqual({});
    // A READ zero is a value.
    setAnswerIfPresent(r, "charges_montant", 0);
    expect(r).toEqual({ charges_montant: 0 });
  });
});

describe("the property record: DPE, tense zone, condominium and rent control", () => {
  it('the DPE goes out as readable lines, and "40 m² or less" is only answered with a READ surface', () => {
    const dpe: DpeReading = { classeEnergie: "D", classeGes: "B", consommationEnergie: 182, emissionsGes: 11, valide: true };
    const r = buildMynotaryPropertyRecord(DEED, TAX, DECISIONS_FIXTURE, dpe);
    expect(check(r, PROPERTY, "bien")).toEqual([]);
    expect(r.dpe_details_statut).toBe("oui");
    // "Concernant le DPE" left the property record at MyNotary (2026-12): the mandate says it through `dpe_statut`.
    expect(r.dpe_mandat_mls).toBeUndefined();
    // Two TEXT fields on their side: a bare number would be meaningless on a
    // printed mandate, and never an em dash in a printed value.
    expect(r.dpe_consommation_energetique).toBe("D, 182 kWh/m²/an");
    expect(r.dpe_emission_gaz).toBe("B, 11 kg CO2/m²/an");
    expect(r.dpe_40_m2_statut).toBe("non");
    expect(buildMynotaryPropertyRecord({ ...DEED, surface: 28 }, TAX, DECISIONS_FIXTURE, dpe).dpe_40_m2_statut).toBe("oui");
    // Without a surface, `undefined <= 40` was false and the mandate asserted
    // "non" without proof: the field is left to the manager.
    const withoutSurface = buildMynotaryPropertyRecord({ ...DEED, surface: null }, TAX, DECISIONS_FIXTURE, dpe);
    expect(withoutSurface.dpe_40_m2_statut).toBeUndefined();
    expect(withoutSurface.surface_habitable).toBeUndefined();
  });

  it("an uploaded but silent DPE invents neither class nor consumption", () => {
    const r = buildMynotaryPropertyRecord(DEED, TAX, DECISIONS_FIXTURE, {
      classeEnergie: null,
      classeGes: null,
      consommationEnergie: null,
      emissionsGes: null,
      valide: null,
    });
    expect(r.dpe_details_statut).toBe("oui");
    expect(r.dpe_consommation_energetique).toBeUndefined();
    expect(r.dpe_emission_gaz).toBeUndefined();
  });

  it("a consumption without class, and a class without consumption, go out alone", () => {
    const withoutClass = buildMynotaryPropertyRecord(DEED, TAX, DECISIONS_FIXTURE, {
      consommationEnergie: 182,
      emissionsGes: 11,
    });
    expect(withoutClass.dpe_consommation_energetique).toBe("182 kWh/m²/an");
    expect(withoutClass.dpe_emission_gaz).toBe("11 kg CO2/m²/an");
    const withoutDigit = buildMynotaryPropertyRecord(DEED, TAX, DECISIONS_FIXTURE, { classeEnergie: "F", classeGes: "E" });
    expect(withoutDigit.dpe_consommation_energetique).toBe("F");
    expect(withoutDigit.dpe_emission_gaz).toBe("E");
  });

  it("a commune missing from the official table is NOT in a tense zone", () => {
    // The official table lists ALL tense communes: absence means "non". (The 6273
    // mandate asserted the opposite for a tense commune and computed fee caps on it.)
    expect(
      buildMynotaryPropertyRecord({ ...DEED, ville: "BOURG-SAINTE-COLOMBE", cp: "15200" }, TAX, DECISIONS_FIXTURE).zone_tendue
    ).toBe("non");
    // Without city or postcode nothing is sent: we do not answer for a commune
    // we could not look up.
    expect(buildMynotaryPropertyRecord({ ...DEED, ville: "  " }, TAX, DECISIONS_FIXTURE).zone_tendue).toBeUndefined();
    expect(buildMynotaryPropertyRecord({ ...DEED, cp: "" }, TAX, DECISIONS_FIXTURE).zone_tendue).toBeUndefined();
  });

  it("the named condominium, and the MAIN LOT shares before the arbitrated scalar", () => {
    const deed: TitleDeedExtraction = {
      ...DEED,
      coproprieteNom: "Résidence Les Quatre Saisons",
      coproprieteImmatriculation: "AA1234567",
      lots: [{ num: "12", nature: "appartement", tantiemes: "137/10000" }],
    };
    const r = buildMynotaryPropertyRecord(deed, TAX, DECISIONS_FIXTURE, null, "250/10000");
    expect(check(r, PROPERTY, "bien")).toEqual([]);
    expect(r.residence_statut).toBe("oui");
    expect(r.residence_nom).toBe("Résidence Les Quatre Saisons");
    expect(r.numero_copropriete).toBe("AA1234567");
    // The agency, 08-16: "both are needed": each lot goes with ITS share, the property
    // record describes the dwelling, not the sum of lots.
    expect(r.parties_communes_generales).toBe("137/10000");
    // The arbitrated scalar is only a fallback.
    expect(buildMynotaryPropertyRecord(DEED, TAX, DECISIONS_FIXTURE, null, "250/10000").parties_communes_generales).toBe(
      "250/10000"
    );
  });

  it("a condominium whose deed details no lot makes up neither number nor share", () => {
    // The designation may be cut (missing page): an empty box gets fixed, an
    // invented value reaches the mandate.
    const r = buildMynotaryPropertyRecord({ ...DEED, lots: [] }, TAX, DECISIONS_FIXTURE);
    expect(r.residence_statut).toBe("non");
    expect(r.parties_communes_generales).toBeUndefined();
    expect(r.numero_lot).toBeUndefined();
    expect(r.designation).toBeUndefined();
  });

  it("declared rent control, entered cap and letting permit", () => {
    const d: Decisions = {
      ...DECISIONS_FIXTURE,
      encadrementLoyerDeclare: true,
      encadrementLoyerPlafondM2: "14,20",
      permisLouerDeclare: true,
    };
    const r = buildMynotaryPropertyRecord(DEED, TAX, d);
    expect(check(r, PROPERTY, "bien")).toEqual([]);
    expect(r.zone_plafond_loyer).toBe("oui");
    expect(r.zone_loyer_reference).toBe("oui");
    expect(r.zone_loyer_reference_montant).toBe(14.2);
    // "Zone d'habitat indigne (permis de louer)", their exact label.
    expect(r.indigne).toBe("oui");
  });

  it("an unreadable cap does not become a 0 €/m² cap", () => {
    // `Number("")` is ZERO: without the remaining digit test, a field holding only
    // "€" would go out as a zero reference rent.
    for (const unreadable of ["€", "", "1.2.3"]) {
      const r = buildMynotaryPropertyRecord(DEED, TAX, {
        ...DECISIONS_FIXTURE,
        encadrementLoyerDeclare: true,
        encadrementLoyerPlafondM2: unreadable,
      });
      expect(r.zone_plafond_loyer).toBe("oui");
      expect(r.zone_loyer_reference).toBeUndefined();
      expect(r.zone_loyer_reference_montant).toBeUndefined();
    }
  });

  it("floor and tax number come from ELSEWHERE than the deed and the tax", () => {
    // The property tax notice only prints the TAXPAYER number; the PREMISES one
    // lives on the tax sheet and in GP1. The floor is only written in the charge
    // statement lot label.
    const r = buildMynotaryPropertyRecord(DEED, TAX, DECISIONS_FIXTURE, null, null, {
      numeroFiscal: "751230987654",
      etage: "4ème étage",
    });
    expect(check(r, PROPERTY, "bien")).toEqual([]);
    expect(r.etage).toBe("4ème étage");
    expect(r.numero_fiscal).toBe("751230987654");
    // The tax stays only as a legacy fallback.
    expect(buildMynotaryPropertyRecord(DEED, TAX, DECISIONS_FIXTURE).numero_fiscal).toBe(TAX.identifiantFiscal);
  });

  it('an unreadable surface is not sent, and takes neither the "known" box nor the 40 m² threshold', () => {
    const r = buildMynotaryPropertyRecord({ ...DEED, surface: Number.NaN }, TAX, DECISIONS_FIXTURE, { classeEnergie: "D" });
    expect(r.surface_habitable).toBeUndefined();
    expect(r.surface_habitable_connue).toBeUndefined();
    expect(r.dpe_40_m2_statut).toBeUndefined();
  });

  it('a declined tax scheme sets "non" on the property record, without description', () => {
    const r = buildMynotaryPropertyRecord(DEED, TAX, { ...DECISIONS_FIXTURE, dispositifFiscal: false });
    expect(r.avantage_fiscal_statut).toBe("non");
    expect(r.avantage_fiscal_dispositif).toBeUndefined();
  });
});

describe("the matrimonial regime: the families the deed names, and what each is worth", () => {
  it("participation in acquests and society of acquests: coded, origin requested when the deed is silent", () => {
    const participation = readMatrimonialRegime("Mariés sous le régime de la participation aux acquêts");
    expect(participation.code).toBe("participation_acquets");
    // This regime always comes from a contract or a regime change, and the deed
    // does not say which.
    expect(participation.precision).toContain("contrat de mariage ou d'un changement de régime");

    const company = readMatrimonialRegime("Mariés sous le régime de la société d'acquêts");
    expect(company.code).toBe("societe_acquets");
    expect(company.precision).toBeNull();
  });

  it("universal community: coded, and its origin is no longer requested when the contract is stated", () => {
    const alone = readMatrimonialRegime("Mariés sous le régime de la communauté universelle");
    expect(alone.code).toBe("communaute_universelle");
    expect(alone.precision).toContain("contrat de mariage ou d'un changement de régime");

    const byContract = readMatrimonialRegime(
      "Mariés sous le régime de la communauté universelle aux termes de leur contrat de mariage"
    );
    expect(byContract.code).toBe("communaute_universelle");
    expect(byContract.contrat).toBe("oui");
    expect(byContract.precision).toBeNull();
  });

  it('"communauté légale": the marriage DATE decides, and it alone', () => {
    // Art. 1400: "légale" states the ORIGIN without contract, not the regime name.
    const after = readMatrimonialRegime("Mariée sous le régime de la communauté légale", {
      dateMariageISO: "17 juin 1978",
    });
    expect(after.code).toBe("sans_contrat_apres_1966");
    expect(after.contrat).toBe("non");
    expect(after.dateMariage).toBe("1978-06-17");

    const before = readMatrimonialRegime("Mariée sous le régime de la communauté légale", {
      dateMariageISO: "1960-09-12",
    });
    expect(before.code).toBeNull();
    expect(before.reserve).toContain("avant le 1er février 1966");

    const withoutDate = readMatrimonialRegime("Mariée sous le régime de la communauté légale");
    expect(withoutDate.code).toBeNull();
    expect(withoutDate.reserve).toContain("la date du mariage tranche");
  });

  it('"communauté de meubles et acquêts": the legal regime BEFORE 1966, and the cases the deed leaves open', () => {
    const byContract = readMatrimonialRegime(
      "Mariés sous le régime de la communauté de meubles et acquêts aux termes de leur contrat de mariage"
    );
    expect(byContract.code).toBe("contrat_meuble_acquets");

    // Article 10 of the law of 13 July 1965, exactly.
    const legalBefore = readMatrimonialRegime(
      "Mariés sous le régime de la communauté de meubles et acquêts, à défaut de contrat de mariage",
      { dateMariageISO: "19 mars 1961" }
    );
    expect(legalBefore.code).toBe("sans_contrat_avant_1966");

    // After 1966 this regime only exists through a notarial agreement.
    const withoutContractAfter = readMatrimonialRegime(
      "Mariés sous le régime de la communauté de meubles et acquêts, à défaut de contrat de mariage",
      { dateMariageISO: "1980-03-02" }
    );
    expect(withoutContractAfter.code).toBeNull();
    expect(withoutContractAfter.reserve).toContain("convention notariée à identifier");

    const withoutContractOrDate = readMatrimonialRegime(
      "Mariés sous le régime de la communauté de meubles et acquêts, à défaut de contrat de mariage"
    );
    expect(withoutContractOrDate.reserve).toContain("la date du mariage tranche");
  });

  it('"communauté de meubles et acquêts" named ALONE: three notes depending on what the deed gives', () => {
    const statement = "Mariés sous le régime de la communauté de meubles et acquêts";
    const after = readMatrimonialRegime(statement, { dateMariageISO: "1980-03-02" });
    expect(after.code).toBeNull();
    expect(after.reserve).toContain("après le 1er février 1966");

    const before = readMatrimonialRegime(statement, { dateMariageISO: "1960-09-12" });
    expect(before.code).toBeNull();
    expect(before.reserve).toContain("l'acte de mariage tranche");

    const withoutDate = readMatrimonialRegime(statement);
    expect(withoutDate.code).toBeNull();
    expect(withoutDate.reserve).toContain("deux codes possibles");
  });

  it('"réduite aux acquêts" BY CONTRACT, and "réduite aux acquêts" BEFORE 1966 (6141)', () => {
    // This regime is ALSO the LEGAL regime since 1 February 1966: the name alone
    // does not prove a contract.
    const byContract = readMatrimonialRegime(
      "Mariés sous le régime de la communauté de biens réduite aux acquêts aux termes de leur contrat de mariage"
    );
    expect(byContract.code).toBe("contrat_reduite_acquets");

    // Before 1966 the legal regime without contract was community of MOVABLES and
    // acquests (law of 13 July 1965, article 10).
    const legalBefore = readMatrimonialRegime("Mariés sous le régime légal de la communauté de biens réduite aux acquêts", {
      dateMariageISO: "19 mars 1961",
    });
    expect(legalBefore.code).toBeNull();
    expect(legalBefore.reserve).toContain("régime légal");
    expect(legalBefore.reserve).toContain("avant le 1er février 1966");

    // "À défaut de contrat" before 1966: only a joint 1966-1967 declaration, in
    // the margin of the marriage certificate, makes the statement accurate.
    const withoutContractBefore = readMatrimonialRegime(
      "Mariés sous le régime de la communauté de biens réduite aux acquêts, à défaut de contrat de mariage",
      { dateMariageISO: "19 mars 1961" }
    );
    expect(withoutContractBefore.code).toBeNull();
    expect(withoutContractBefore.reserve).toContain("à défaut de contrat");
    expect(withoutContractBefore.reserve).toContain("déclaration conjointe de 1966-1967");

    // The regime named ALONE, for a pre-1966 marriage: the warning adds to the
    // usual reservation.
    const onlyBefore = readMatrimonialRegime("Mariés sous le régime de la communauté de biens réduite aux acquêts", {
      dateMariageISO: "19 mars 1961",
    });
    expect(onlyBefore.code).toBeNull();
    expect(onlyBefore.reserve).toContain("sans dire s'il y a contrat");
    expect(onlyBefore.reserve).toContain("avant le 1er février 1966");
  });

  it("the post-1966 legal regime, dated and declared unchanged, requests nothing more", () => {
    const read = readMatrimonialRegime(
      "Mariés sous le régime légal de la communauté de biens réduite aux acquêts, sans modification depuis",
      { dateMariageISO: "17 juin 1978" }
    );
    expect(read.code).toBe("sans_contrat_apres_1966");
    expect(read.contrat).toBe("non");
    expect(read.changement).toBe("non");
    // Known date and stated change: nothing to add.
    expect(read.precision).toBeNull();
  });

  it('a NAMED contract is an express mention on its own, even without the "aux termes de" wording', () => {
    const read = readMatrimonialRegime(
      "Mariés sous le régime de la séparation de biens, suivant acte reçu par Maître Alice FONTAINE, notaire à BOURGVILLE, le 12 mars 1995"
    );
    expect(read.code).toBe("separation_bien");
    expect(read.contrat).toBe("oui");
    expect(read.contratNomme).toEqual({ notaire: "Alice FONTAINE", ville: "BOURGVILLE", date: "1995-03-12" });
    // The regime origin is stated: no longer requested.
    expect(read.precision).toBeNull();
  });

  it("a REGIME CHANGE DEED is read, with its notary (article 1397)", () => {
    const read = readMatrimonialRegime(
      "Mariés sous le régime de la séparation de biens aux termes d'un acte de changement de régime reçu par Maître Alice FONTAINE, notaire à BOURGVILLE, le 3 juin 2010"
    );
    expect(read.code).toBe("separation_bien");
    expect(read.changement).toBe("oui");
    expect(read.changementNomme).toEqual({ notaire: "Alice FONTAINE", ville: "BOURGVILLE", date: "2010-06-03" });
    // The marriage contract is not stated: it stays unstated.
    expect(read.contrat).toBeNull();
    expect(read.contratNomme).toBeNull();
    expect(read.precision).toBeNull();
  });

  it('a foreign law named without the word "régime" still goes out as text', () => {
    const read = readMatrimonialRegime("Mariés sous la loi suisse, sans contrat de mariage");
    expect(read.droitEtranger).toBe("suisse");
    expect(read.code).toBe("autre");
    // Nothing is cut: the wording goes out as the deed writes it.
    expect(read.codeAutre).toBe("Mariés sous la loi suisse, sans contrat de mariage");
  });

  it('"époux de Madame X" does not cut the appearance: it is the same block (6094)', () => {
    const read = readMatrimonialRegime("Marié", {
      citation: "Monsieur Paul BLANC, époux de Madame Claire MOREAU, marié sous le régime de la séparation de biens.",
      epoux: [{ prenom: "Paul", nom: "BLANC" }],
    });
    expect(read.origine).toBe("citation");
    expect(read.code).toBe("separation_bien");
  });

  it("a wife the deed only names by her used name is still recognized", () => {
    const read = readMatrimonialRegime("Mariée", {
      citation: "Madame Claire FAVRE, mariée sous le régime de la séparation de biens.",
      epoux: [{ prenom: "Claire", nomUsage: "FAVRE" }],
    });
    expect(read.origine).toBe("citation");
    expect(read.code).toBe("separation_bien");
  });

  it('"en instance de divorce" is a status of its own, which their screen cannot express', () => {
    expect(mynotaryMaritalStatusCode("En instance de divorce")).toBe("divorce_instance");
    expect(notMarriedPerDeed("En instance de divorce")).toBe(true);
    const r = buildNaturalPersonRecord(
      {
        type: "physique",
        prenom: "Claire",
        nom: "MOREAU",
        statutMatrimonial: "En instance de divorce",
        quotePart: "100%",
      },
      null,
      null
    );
    expect(check(r, PERSON, "bailleur")).toEqual([]);
    expect(r.situation_maritale).toBe("divorce_instance");
    // Their displayed list has no equivalent: a civil status is not approximated,
    // nothing is set.
    expect(r.belgique_situation_maritale).toBeUndefined();
  });

  it("a holder whose name the deed does not give still names their regime", () => {
    const read = mandateMatrimonialRegime({
      detenteurs: [{ statutMatrimonial: "Mariés sous le régime de la séparation de biens" }],
    });
    expect(read.valeur).toContain("séparation de biens");
    expect(read.detenteur).toBeNull();
  });

  it('"communauté" alone is not a regime: nothing is set, the marriage certificate decides', () => {
    const read = readMatrimonialRegime("Mariés sous le régime de la communauté");
    expect(read.famille).toBe("communaute");
    expect(read.code).toBeNull();
    expect(read.reserve).toContain("réduite aux acquêts, meubles et acquêts ou universelle");
  });

  it("a PACS read in the appearance goes out under its code", () => {
    const read = readMatrimonialRegime(null, {
      citation: "Madame Claire MOREAU, célibataire, liée par un PACS enregistré au greffe.",
      epoux: [{ prenom: "Claire", nom: "MOREAU" }],
    });
    expect(read.origine).toBe("citation");
    expect(read.famille).toBe("pacs");
    expect(read.code).toBe("pacs");
  });

  it('a "régime légal" the deed does not NAME does not become a regime', () => {
    const read = readMatrimonialRegime(null, {
      citation: "Madame Claire MOREAU, mariée sous le régime légal, sans contrat de mariage.",
      epoux: [{ prenom: "Claire", nom: "MOREAU" }],
    });
    expect(read.origine).toBe("citation");
    expect(read.famille).toBeNull();
    expect(read.code).toBeNull();
    expect(read.contrat).toBe("non");
    expect(read.reserve).toContain("sans régime nommé");
  });

  it("the appearance names SEVERAL marriages, none of them theirs (round 6)", () => {
    // Joint ownership between siblings each married on their own side: the
    // other's regime went onto the record, without a reservation.
    const QUOTE =
      "Monsieur Paul BLANC, marié sous le régime de la séparation de biens. Madame Claire MOREAU, mariée sous le régime de la communauté légale.";
    const silent = readMatrimonialRegime(null, { citation: QUOTE, epoux: [{ prenom: "Luc", nom: "FAVRE" }] });
    expect(silent.code).toBeNull();
    expect(silent.reserve).toContain("plusieurs mariages (2 phrases)");

    const married = readMatrimonialRegime("Mariée", { citation: QUOTE, epoux: [{ prenom: "Luc", nom: "FAVRE" }] });
    expect(married.origine).toBe("statut");
    expect(married.code).toBeNull();
    expect(married.reserve).toContain("plusieurs mariages (2 phrases)");
  });

  it('"pour le compte de leur communauté" is an ACQUISITION clause, not a regime (6718)', () => {
    const read = readMatrimonialRegime(null, {
      citation: "Madame Claire MOREAU et son époux acquièrent la totalité du bien pour le compte de leur communauté.",
      epoux: [{ prenom: "Claire", nom: "MOREAU" }],
    });
    expect(read.famille).toBeNull();
    expect(read.code).toBeNull();
    expect(read.reserve).toContain("sans nommer le régime");
  });

  it("the retained sentence is the one of the SAME family as the status, with the contract it names", () => {
    const read = readMatrimonialRegime("Mariée sous le régime de la séparation de biens", {
      citation:
        "Madame Claire MOREAU, mariée sous le régime de la séparation de biens aux termes de leur contrat de mariage reçu par Maître Alice FONTAINE, notaire à BOURGVILLE, le 12 mars 1995. Monsieur Paul BLANC, marié sous le régime de la communauté légale.",
      epoux: [{ prenom: "Claire", nom: "MOREAU" }],
    });
    expect(read.origine).toBe("citation");
    expect(read.code).toBe("separation_bien");
    expect(read.contrat).toBe("oui");
    expect(read.contratNomme).toEqual({ notaire: "Alice FONTAINE", ville: "BOURGVILLE", date: "1995-03-12" });
    expect(read.precision).toBeNull();
  });

  it("derived readings say nothing more than the single reader", () => {
    const statement = "Mariés sous le régime de la participation aux acquêts";
    expect(matrimonialRegimeCode(statement)).toBe("participation_acquets");
    expect(matrimonialRegimeNote(statement)).toContain("contrat de mariage ou d'un changement de régime");
    expect(recognizedButUncodedRegime("Mariés sous le régime de la communauté")).toContain("l'acte de mariage tranche");
    expect(recognizedButUncodedRegime("Célibataire")).toBeNull();
  });

  it("the regime wording starts at its opening word, else is the whole statement", () => {
    expect(regimeWordingFromStatement("Mariés sous le régime de la séparation de biens")).toBe(
      "régime de la séparation de biens"
    );
    expect(regimeWordingFromStatement("Mariée")).toBe("Mariée");
    expect(regimeWordingFromStatement(null)).toBeNull();
  });

  it("a FOREIGN-LAW regime goes out as text on the record, never under a French code (6836)", () => {
    const holder: TitleHolder = {
      type: "physique",
      prenom: "Claire",
      nom: "MOREAU",
      statutMatrimonial: "Mariée sous le régime légal suisse de la participation aux acquêts",
      quotePart: "100%",
    };
    const r = buildNaturalPersonRecord(holder, null, null);
    expect(check(r, PERSON, "bailleur")).toEqual([]);
    expect(r.regime_matrimonial).toBe("autre");
    expect(r.regime_matrimonial_autre).toContain("suisse");
  });
});

describe("the spouse the appearance NAMES (round 13)", () => {
  it('a title followed by a name, or "épouse de X", names a spouse; an uppercase city does not', () => {
    expect(statementNamesASpouse("Mariée à Monsieur Luc FAVRE, en secondes noces")).toBe(true);
    expect(statementNamesASpouse("épouse de Madame Claire MOREAU")).toBe(true);
    expect(statementNamesASpouse("Mariés à défaut de contrat")).toBe(false);
    expect(statementNamesASpouse("Mariés à BOURGVILLE le 17 juin 1978")).toBe(false);
    expect(statementNamesASpouse(null)).toBe(false);
  });

  it("a mother and her son of the same name are not married to each other", () => {
    // "Mariée à Monsieur Jean BLANC" (used name BLANC) co-owning with her son Paul
    // BLANC: the deed does not name the son.
    expect(statementNamesPerson("Mariée à Monsieur Jean BLANC", { prenom: "Paul", nom: "BLANC" })).toBe(false);
    // The name OPENING the segment has nothing before it: it still names.
    expect(statementNamesPerson("BLANC Paul, propriétaire", { prenom: "Paul", nom: "BLANC" })).toBe(true);
  });
});

describe("the spouse: already a principal, or a separate record", () => {
  it("the spouse named by GP1 IS often the co-principal: no duplicate record (6836)", () => {
    const principals = [
      { prenom: "Paul", nom: "BLANC" },
      { prenom: "Claire", nom: "MOREAU" },
    ];
    // GP1 writes "MOREAU Claire" on one record and "Claire MOREAU" on the other:
    // word order does not matter.
    expect(spouseIndexAmongPrincipals("MOREAU Claire", principals)).toEqual({ index: 1, ambigus: [] });
    expect(spouseIsAlreadyPrincipal("MOREAU Claire", principals)).toBe(true);
    // Nobody of that name among the principals: the spouse record is created.
    expect(spouseIndexAmongPrincipals("Luc FAVRE", principals)).toEqual({ index: -1, ambigus: [] });
    expect(spouseIsAlreadyPrincipal("Luc FAVRE", principals)).toBe(false);
    expect(spouseIsAlreadyPrincipal("", principals)).toBe(false);
  });

  it("two principals the same name may designate designate none, and nothing is declared", () => {
    // Two co-owning brothers sharing a given name.
    const siblings = [
      { prenom: "Jean Pierre", nom: "BLANC" },
      { prenom: "Jean Marc", nom: "BLANC" },
    ];
    expect(spouseIndexAmongPrincipals("Jean BLANC", siblings)).toEqual({ index: -1, ambigus: [0, 1] });
    // Ambiguous means "maybe a principal": no record is created alongside.
    expect(spouseIsAlreadyPrincipal("Jean BLANC", siblings)).toBe(true);
  });

  it("words ENTIRELY in capitals are the surname, the rest given names", () => {
    expect(splitSurnameAndGivenNamesByCapitals("DE LA Delphine, Maela, Mathilde")).toEqual({
      nom: "DE LA",
      prenoms: "Delphine, Maela, Mathilde",
    });
    // Without distinctive capitals, or if EVERYTHING is in capitals, nothing is
    // guessed: a guessed given name is worth less than an exact full name.
    expect(splitSurnameAndGivenNamesByCapitals("claire moreau")).toEqual({ nom: "claire moreau", prenoms: null });
    expect(splitSurnameAndGivenNamesByCapitals("CLAIRE MOREAU")).toEqual({ nom: "CLAIRE MOREAU", prenoms: null });
    expect(splitSurnameAndGivenNamesByCapitals("")).toEqual({ nom: "", prenoms: null });
  });

  it("the spouse record carried the union: they are married TO EACH OTHER", () => {
    // Reread of the records really created on 08-27: the spouse's was EMPTY
    // throughout, and had to be filled by hand.
    const r = buildSpouseRecord("Mme Sophie LEGRAND", {
      situationMaritale: "marie",
      situationAffichee: "mariage",
      regimeMatrimonial: "separation_bien",
      nomDuMandant: "Paul LEGRAND",
    });
    expect(check(r ?? {}, PERSON, "conjoint")).toEqual([]);
    expect(r?.sexe).toBe("femme");
    expect(r?.nom).toBe("LEGRAND");
    expect(r?.prenoms).toBe("Sophie");
    expect(r?.situation_maritale).toBe("marie");
    expect(r?.belgique_situation_maritale).toBe("mariage");
    expect(r?.regime_matrimonial).toBe("separation_bien");
    // The spouse's spouse is the principal.
    expect(r?.nom_conjoint).toBe("Paul LEGRAND");
    // Same agency rules as for the principal: they sign the same deed.
    expect(r?.notification_electronique).toBe("oui");
    expect(r?.incapacite).toBe("non");
  });

  it("a foreign-law regime carries its wording, the same on both sides", () => {
    const r = buildSpouseRecord("M. Paul LEGRAND", {
      regimeMatrimonial: "autre",
      regimeMatrimonialAutre: "régime légal suisse de la participation aux acquêts",
    });
    expect(r?.sexe).toBe("homme");
    expect(r?.regime_matrimonial_autre).toContain("suisse");
    // Without the wording, the "autre" code goes alone: the text is not invented.
    const withoutWording = buildSpouseRecord("M. Paul LEGRAND", { regimeMatrimonial: "autre" });
    expect(withoutWording?.regime_matrimonial).toBe("autre");
    expect(withoutWording?.regime_matrimonial_autre).toBeUndefined();
  });

  it("without a title, no guessed sex; without a name, no empty record at MyNotary", () => {
    const r = buildSpouseRecord("LEFÈVRE Léa", null);
    expect(r?.sexe).toBeUndefined();
    expect(r?.nom).toBe("LEFÈVRE");
    expect(r?.prenoms).toBe("Léa");
    expect(buildSpouseRecord(null, null)).toBeNull();
    expect(buildSpouseRecord("   ", null)).toBeNull();
  });
});

describe("the landlord record: married name, sex, and what GP1 holds", () => {
  it("the used name goes out when it DIFFERS from the birth name, and the mention is not the name", () => {
    // Lesson of Mrs KEO wife FAURÉ (rule 0 ter): what a field already holds is
    // never lost. A card sometimes writes "ép. X".
    const r = buildNaturalPersonRecord(
      { type: "physique", prenom: "Claire", nom: "PETIT", nomUsage: "ép. FAVRE", quotePart: "100%" },
      null,
      null
    );
    expect(check(r, PERSON, "bailleur")).toEqual([]);
    expect(r.nom).toBe("PETIT");
    expect(r.informations_personnelles_nom_usage).toBe("FAVRE");
    // An unmarried person has no used name other than their own.
    const withoutUsage = buildNaturalPersonRecord(
      { type: "physique", prenom: "Claire", nom: "PETIT", nomUsage: "PETIT", quotePart: "100%" },
      null,
      null
    );
    expect(withoutUsage.informations_personnelles_nom_usage).toBeUndefined();
  });

  it("the ID document gives the sex; otherwise the title GP1 writes (6836)", () => {
    const cni: ExtractedIdentityDocument = {
      typeDocument: "cni",
      paysEmetteur: "FRA",
      nom: "LEGRAND",
      nomNaissance: null,
      prenoms: "Paul",
      sexe: "M",
      dateNaissance: "1975-11-03",
      lieuNaissance: "BOURGVILLE",
      nationalite: "française",
      taille: null,
      adresse: null,
      dateDelivrance: null,
      dateExpiration: null,
      autoriteDelivrance: null,
      numeroDocument: null,
      numeroSupport: null,
      mrz: null,
      mentionTitreSejour: null,
    };
    const withDocument = buildNaturalPersonRecord(
      { type: "physique", prenom: "Paul", nom: "LEGRAND", quotePart: "100%" },
      cni,
      null
    );
    expect(check(withDocument, PERSON, "bailleur")).toEqual([]);
    expect(withDocument.sexe).toBe("homme");
    expect(withDocument.nom).toBe("LEGRAND");
    // The co-owner, whose document is on THEIR GP1 record and not on the file:
    // the GP1 title is then the only source.
    const withoutDocument = buildNaturalPersonRecord(
      { type: "physique", prenom: "Paul", nom: "LEGRAND", civilite: "Mr", quotePart: "100%" },
      null,
      null
    );
    expect(withoutDocument.sexe).toBe("homme");
    // The document alone, without holder or appearance: the record is still
    // built, and no appearance is attributed to anyone.
    const documentOnly = buildNaturalPersonRecord(null, cni, null);
    expect(documentOnly.nom).toBe("LEGRAND");
    expect(documentOnly.regime_matrimonial).toBeUndefined();
  });

  it("a record opened on the collected contact details alone invents neither surname nor given name", () => {
    const r = buildNaturalPersonRecord(null, null, null, {
      email: "contact@exemple.test",
      telephone: "06 39 98 41 03",
    });
    expect(check(r, PERSON, "bailleur")).toEqual([]);
    expect(r.nom).toBeUndefined();
    expect(r.prenoms).toBeUndefined();
  });

  it("GP1 sometimes only has the married name: it goes out as used name, with no invented birth name", () => {
    const r = buildNaturalPersonRecord({ type: "physique", prenom: "Claire", nomUsage: "FAVRE", quotePart: "100%" }, null, null);
    expect(check(r, PERSON, "bailleur")).toEqual([]);
    expect(r.nom).toBeUndefined();
    expect(r.informations_personnelles_nom_usage).toBe("FAVRE");
  });
});

describe("mandate answers that only a particular file triggers", () => {
  it("a COMPANY principal: the legal entity documents, deduplicated", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null, null, null, {
      mandantPersonneMorale: { piecesDeposees: ["kbis", "statuts", "kbis"] },
    });
    expect(check(r, OPERATION_FIXTURE, "mandat")).toEqual([]);
    expect(r.pieces_personne_morale_bailleur).toEqual(["kbis", "statuts"]);
  });

  it("lease duration follows from the lease type, and the mobility lease is left to the manager", () => {
    // Audit 2026-08-25: the printed "Durée du bail" section was EMPTY, although
    // the lease type determines it.
    const duration = (leaseType: LeaseType) =>
      buildMynotaryMandateAnswers(TERMS, DEED, { ...DECISIONS_FIXTURE, typeBail: leaseType }, TAX, null);
    expect(duration("nu").vide_duree).toBe("3_ans");
    expect(duration("meuble").meublee_duree).toBe("1_an");
    expect(duration("etudiant").meublee_duree).toBe("9_mois");
    const mobility = duration("mobilite");
    expect(mobility.meublee_duree).toBeUndefined();
    expect(mobility.vide_duree).toBeUndefined();
    // ELAN law: the mobility lease forbids any security deposit. The answer
    // exists, and it is zero.
    expect(mobility.depot_garantie).toBe("non");
    expect(mobility.depot_garantie_montant).toBeUndefined();
  });

  it("without a retained lease type OR duration, nothing is inferred: no deposit, duration or lease nature", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, { ...DECISIONS_FIXTURE, typeBail: null, dureeBailMois: null }, TAX, null);
    expect(check(r, OPERATION_FIXTURE, "mandat")).toEqual([]);
    expect(r.meublee_statut).toBeUndefined();
    expect(r.depot_garantie).toBeUndefined();
    expect(r.loue_actuellement_bail_duree).toBeUndefined();
    expect(r.loue_actuellement_type_bail).toBeUndefined();
  });

  it("what the charge provision covers is written, instead of a bare amount", () => {
    // The agency, 2026-08-27: the mandate only wrote an amount without saying what it
    // covered, cold water in particular.
    const r = buildMynotaryMandateAnswers(
      TERMS,
      DEED,
      { ...DECISIONS_FIXTURE, listeDesCharges: "Eau froide, ascenseur, entretien des parties communes" },
      TAX,
      null
    );
    expect(check(r, OPERATION_FIXTURE, "mandat")).toEqual([]);
    expect(r.charges_liste_statut).toBe("oui");
    expect(r.charges_liste_bail).toBe("Eau froide, ascenseur, entretien des parties communes");
  });

  it('"DPE up to date" is only declared on an ESTABLISHED validity', () => {
    // An old DPE that the project screen calls expired went out "up to date".
    expect(buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null, null, { valide: true }).dpe_statut).toBe(
      "a_jour"
    );
    expect(
      buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null, null, { valide: false }).dpe_statut
    ).toBeUndefined();
    expect(
      buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null, null, { valide: null }).dpe_statut
    ).toBeUndefined();
  });

  it("a rent above the cap is declared as a RENT SUPPLEMENT, with its amount", () => {
    // 48.5 m² at 10 €/m²: 485 € maximum for 690 € asked. Letting it pass as
    // ordinary rent would make the lease challengeable.
    const r = buildMynotaryMandateAnswers(
      TERMS,
      DEED,
      { ...DECISIONS_FIXTURE, encadrementLoyerDeclare: true, encadrementLoyerPlafondM2: "10" },
      TAX,
      null
    );
    expect(check(r, OPERATION_FIXTURE, "mandat")).toEqual([]);
    expect(r.loyer_complement).toBe("oui");
    expect(r.loyer_complement_montant).toBe(205);
    // Without an observed overrun, "non": an agency decision, not the branch the
    // MyNotary template would pick by itself.
    expect(buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null).loyer_complement).toBe("non");
  });

  it("common parts from the charge statement go out deduplicated", () => {
    // An item split over two lots gave the same label twice.
    const charges: RecoverableCharges = {
      lignes: [
        { label: "Charges ascenseurs", mensuel: 12, lot: "Lot n° 0012" },
        { label: "Charges ascenseurs", mensuel: 3, lot: "Lot n° 0007" },
        { label: "Eau froide", mensuel: 18, lot: "Lot n° 0012" },
        { label: "  ", mensuel: 0, lot: "Lot n° 0012" },
      ],
      total: 33,
      confiance: "haute",
    };
    const r = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, charges);
    expect(check(r, OPERATION_FIXTURE, "mandat")).toEqual([]);
    expect(r.mandat_gestion_partie_commune).toBe("oui");
    expect(r.mandat_gestion_partie_commune_liste).toBe("Charges ascenseurs, Eau froide");
  });

  it("sends the rental type as the list MyNotary now expects, and the rent as payable monthly", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null);
    expect(r.mandat_gestion_type_location).toEqual(["habitation"]);
    expect(r.loyer_paiement_mensuel).toBe("oui");
    expect(check(r, OPERATION_FIXTURE, "mandat")).toEqual([]);
  });

  it("the last word to the manager: a cleared value STAYS cleared", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null, {
      mandat_gestion_type_location: "",
      loyer_initial: 915,
    });
    // The field is removed instead of restoring the default proposal: otherwise
    // the manager would see what they just deleted come back.
    expect(r.mandat_gestion_type_location).toBeUndefined();
    expect(r.loyer_initial).toBe(915);
  });

  it("the sitting tenant: their furnished lease, and no invented name when GP1 has none", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, { ...DECISIONS_FIXTURE, typeBail: "meuble", locataires: [] }, TAX, null);
    expect(check(r, OPERATION_FIXTURE, "mandat")).toEqual([]);
    expect(r.loue_actuellement).toBe("oui");
    expect(r.loue_actuellement_type_bail).toBe("habitation_meublee");
    expect(r.loue_actuellement_nom_locataire).toBeUndefined();
    expect(r.loue_actuellement_bail_duree).toBe("36 mois");
  });

  it("PNO not set at all, and the personal certificate already in the file", () => {
    // No question to the landlord, no agency offer: nothing is sent.
    const silent = buildMynotaryMandateAnswers(
      TERMS,
      DEED,
      { ...DECISIONS_FIXTURE, pnoSouscrite: null, pnoGestlokAdhesion: false },
      TAX,
      null
    );
    expect(silent.mandat_gestion_pno).toBeUndefined();
    // Already insured: an EXPLICIT "non", not an empty box their template would
    // print as "le Mandant a refusé de souscrire".
    const insured = buildMynotaryMandateAnswers(
      TERMS,
      DEED,
      { ...DECISIONS_FIXTURE, pnoSouscrite: true, pnoGestlokAdhesion: false },
      TAX,
      null
    );
    expect(insured.mandat_gestion_pno).toBe("oui");
    expect(insured.mandat_gestion_pno_approuve).toBe("non");
  });

  it("without rent or charges, no letting term is asserted", () => {
    const r = buildMynotaryMandateAnswers(
      TERMS,
      DEED,
      { ...DECISIONS_FIXTURE, loyerMensuel: "", chargesMensuelles: "" },
      TAX,
      null
    );
    expect(r.mandat_gestion_conditions).toBeUndefined();
    expect(r.loyer_initial).toBeUndefined();
    expect(r.mandat_gestion_travaux_plafond).toBeUndefined();
    expect(r.depot_garantie).toBeUndefined();
  });

  it("the deposit entered by the manager wins over the legal rule", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, { ...DECISIONS_FIXTURE, depotGarantieMandat: "1 700 €" }, TAX, null);
    expect(r.depot_garantie).toBe("oui");
    // "non": OUR amount is authoritative, not their internal computation.
    expect(r.depot_garantie_automatique).toBe("non");
    expect(r.depot_garantie_montant).toBe(1700);
  });

  it("the deed appearance also feeds the mandate free-text regime", () => {
    const deed = {
      ...DEED,
      detenteurs: [{ ...DEED.detenteurs[0], statutMatrimonial: "Mariée" }],
      citationAcquereur: "Madame Marie DURAND, mariée sous le régime de la séparation de biens.",
    };
    const r = buildMynotaryMandateAnswers(TERMS, deed, DECISIONS_FIXTURE, TAX, null);
    expect(r.mandat_gestion_regime_matrimonial).toContain("régime de la séparation de biens");
  });
});

describe("what is returned for a value whose type promises nothing", () => {
  it('an unknown lease type is RETURNED readable, never "[object Object]"', () => {
    expect(unknownLeaseTypeValue({ choix: "colocation" })).toBe('{"choix":"colocation"}');
    expect(answerValueAsText(null)).toBe("");
    expect(answerValueAsText(undefined)).toBe("");
    expect(answerValueAsText(42)).toBe("42");
    expect(answerValueAsText(true)).toBe("true");
    expect(answerValueAsText("nu")).toBe("nu");
  });

  it("the answered questions memory returns its value, whatever its form", () => {
    expect(answeredQuestionIds({ nom_conjoint: "Paul LEGRAND", situation_maritale: null })).toEqual([
      "nom_conjoint",
      "situation_maritale",
    ]);
    expect(rememberedAnswerValue({ nom_conjoint: "Paul LEGRAND" }, "nom_conjoint")).toBe("Paul LEGRAND");
    // A pre-project list memory does not keep the value set.
    expect(rememberedAnswerValue(["nom_conjoint"], "nom_conjoint")).toBeNull();
    expect(rememberedAnswerValue({ situation_maritale: null }, "situation_maritale")).toBeNull();
    expect(rememberedAnswerValue(null, "nom_conjoint")).toBeNull();
  });
});

/**
 * WHAT A BADLY COPIED DOCUMENT LEAVES HALF READ.
 *
 * Names, addresses and dates are INVENTED: only the FORMS come from real files.
 */
describe("half-returned readings", () => {
  it('A CARD WITHOUT A "NOM" BOX but WITH a birth name: that is what goes on the mandate', () => {
    // The legal rule is settled (6312): a notarial deed names by BIRTH NAME, the
    // used name being only a mention. When the reading did not return the "NOM"
    // line, the birth name is all we have, and it is the right one. The guard
    // rejecting a suspicious birth name compares to the read name; it must not,
    // because that name is missing, drop the person's only name and send an
    // ANONYMOUS MyNotary record to the notary.
    const cardWithoutSurnameLine: ExtractedIdentityDocument = {
      typeDocument: "cni",
      paysEmetteur: "FRA",
      // The reading did not return the "NOM" line.
      nom: null,
      nomNaissance: "PETIT",
      prenoms: "MARIE",
      sexe: "F",
      dateNaissance: "1979-04-02",
      // The birthplace IS there: the birth name did not slip a line, and nothing
      // allows rejecting it.
      lieuNaissance: "LYON",
      nationalite: "française",
      taille: null,
      adresse: null,
      dateDelivrance: null,
      dateExpiration: null,
      autoriteDelivrance: null,
      numeroDocument: null,
      numeroSupport: null,
      mrz: null,
      mentionTitreSejour: null,
    };
    const r = buildNaturalPersonRecord(null, cardWithoutSurnameLine);
    expect(r.nom).toBe("PETIT");
    expect(r.prenoms).toBe("MARIE");
  });

  it('AN ADDRESS THAT IS ONLY "CITY (POSTCODE)" does not get an invented street', () => {
    // The notarial deed form ("BOURG-ESSAI (99120) 9 rue ...") with the rest missing:
    // a cut designation, a truncated page. Once city and postcode are removed,
    // NOTHING remains. Setting an empty street, or worse the city name, would send
    // a wrong home address on the person record.
    expect(splitAddressLine("BOURG-ESSAI (99120)")).toEqual({ pays: "France", codePostal: "99120", ville: "BOURG-ESSAI" });
    // The same parts given separately: same result, no invented street.
    expect(splitAddressLine("", "99123", "Villeneuve-les-Essais")).toEqual({
      pays: "France",
      codePostal: "99123",
      ville: "Villeneuve-les-Essais",
    });
    // And the complete form keeps its number and street.
    expect(splitAddressLine("BOURG-ESSAI (99120) 9 rue du Lieutenant Paul Durand")).toEqual({
      pays: "France",
      numero: "9",
      rue: "rue du Lieutenant Paul Durand",
      codePostal: "99120",
      ville: "BOURG-ESSAI",
    });
  });

  it("A MARRIAGE CONTRACT WITH AN UNREADABLE NOTARY NAME: city and date go out, the notary stays EMPTY", () => {
    // The agreement is named ("reçu par Maître ..., notaire à BOURGVILLE, le 5
    // octobre 2017") but the notary name is missing from the copy. The marriage link has
    // THREE distinct questions: notary, city, date. An empty notary (a string of
    // spaces) would fill a box printed on the mandate: "reçu par Maître     ".
    // What is read goes out, what is not stays empty and shows.
    const read = readMatrimonialRegime(
      "Mariée sous le régime de la séparation de biens aux termes du contrat de mariage reçu par Maître  , notaire à BOURGVILLE, le 5 octobre 2017."
    );
    expect(read.contrat).toBe("oui");
    expect(read.contratNomme).toEqual({ notaire: null, ville: "BOURGVILLE", date: "2017-10-05" });
  });
});

describe("a deed whose copy holds characters outside the plain Latin alphabet", () => {
  it("the index found on the normalized copy ALWAYS holds in the original statement", () => {
    // The aligned copy serves both PATTERNS and INDEXES: it says where "régime"
    // starts in the statement, and the ORIGINAL statement is cut at that index. A
    // PDF extraction sometimes returns characters that do not simplify into one
    // sign (mathematical letters of an exotic font, a pasted emoji): if the copy
    // had a different length, the regime wording would be shifted by one
    // character on the mandate, and the spouse name would lose its first letter.
    const exotic = "\u{1D40C}ariés sous le régime de la séparation de biens";
    expect(regimeWordingFromStatement(exotic)).toBe("régime de la séparation de biens");
    expect(regimeWordingFromStatement("Mariés sous le régime de la séparation de biens")).toBe(
      "régime de la séparation de biens"
    );
    expect(spouseNamedInStatement("\u{1D40C}ariée, épouse de Monsieur Paul DURAND")).toBe("Monsieur Paul DURAND");
  });
});

describe("participation in acquests whose origin the deed states", () => {
  it('a NAMED contract closes the "we do not know where this regime comes from" note', () => {
    // Participation in acquests never arises by itself: it comes from a contract
    // or a regime change. When the deed does not say, the record goes out with the
    // note asking for it. When it DOES, repeating the question would reopen a
    // check already done.
    const withContract = readMatrimonialRegime(
      "Mariés sous le régime de la participation aux acquêts aux termes de leur contrat de mariage"
    );
    expect(withContract.code).toBe("participation_acquets");
    expect(withContract.contrat).toBe("oui");
    expect(withContract.precision).toBeNull();
    // Without a stated origin, the note stays.
    const withoutOrigin = readMatrimonialRegime("Mariés sous le régime de la participation aux acquêts");
    expect(withoutOrigin.code).toBe("participation_acquets");
    expect(withoutOrigin.precision).toContain("contrat ou changement de régime");
  });
});
