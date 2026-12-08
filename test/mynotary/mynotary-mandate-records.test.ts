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
import { TERMS, AGENCY_MANDATE_PARAMETERS, GROUP_INSURANCE_CONTRACTS } from "../fixtures/agency-terms";
import dwellingSchema from "../../src/mynotary/schemas/dwelling-record.json";
import personSchema from "../../src/mynotary/schemas/natural-person-record.json";
import lettingOperationSchema from "../../src/mynotary/schemas/letting-operation.json";
import {
  UNCOLLECTED_MANDATE_FIELDS,
  PERISHABLE_CIVIL_STATUS_QUESTIONS,
  classifyOutOfFileQuestions,
  mynotaryMaritalStatusCode,
  buildMynotaryPropertyRecord,
  buildNaturalPersonRecord,
  buildMynotaryMandateAnswers,
  splitAddressLine,
  statementNamesPerson,
  spouseNamedInStatement,
  answeredQuestionIds,
  readMatrimonialRegime,
  notMarriedPerDeed,
  mandateMatrimonialRegime,
  clearableThroughMynotaryApi,
  furnishedStatusOfLeaseType,
  unknownLeaseTypeValue,
  rememberedAnswerValue,
} from "../../src/mynotary/mynotary-mandate-records";
import { maritalStatusLinkToDeclare } from "../../src/mynotary/mynotary-record-links";
import { PERISHABLE_REPRESENTATIVE_QUESTIONS } from "../../src/mynotary/mynotary-legal-entity-record";
import legalEntitySchema from "../../src/mynotary/schemas/legal-entity-record.json";
import { agencyLettingFees } from "../../src/mandate/agency-mandate-terms";

import { lettingFeeCapsForZone } from "../../src/fees/letting-fee-legal-caps";
import type { TitleDeedExtraction, Decisions, PropertyTaxSummary } from "../../src/owner-file/owner-file-types";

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

/* ------------------------------------------------------- realistic fixture */

const DEED: TitleDeedExtraction = {
  typeTitre: "acte_complet",
  adresse: "7 bis rue des Lilas",
  cp: "17000",
  ville: "La Rochelle",
  surface: 37.5,
  surfaceCarrez: 36.4,
  pieces: 2,
  anneeConstruction: 1968,
  copropriete: true,
  lots: [{ num: "14", nature: "appartement" }],
  cadastre: { section: "BK", numero: "0457" },
  natureDetention: "physique",
  detenteurs: [
    {
      type: "physique",
      prenom: "Marie",
      nom: "DURAND",
      profession: "pharmacienne",
      statutMatrimonial: "mariée sous le régime de la communauté légale",
      domicile: "6 allée des Lilas, 17000 La Rochelle",
      quotePart: "100%",
    },
  ],
  dateAcquisition: "2013-04-09",
  origineProp: "achat",
  notaire: "Maître MARTIN",
};

const TAX: PropertyTaxSummary = {
  identifiantFiscal: "990087654321",
  surfaceCadastrale: 38,
  montantTotal: 1012,
  teom: 186,
  teomMensuel: 15.5,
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

/* ------------------------------------------------------------------- tests */

describe("MyNotary mapping - every id sent must exist", () => {
  it("property record", () => {
    const r = buildMynotaryPropertyRecord(DEED, TAX, DECISIONS_FIXTURE);
    expect(check(r, PROPERTY, "bien")).toEqual([]);
    expect(Object.keys(r).length).toBeGreaterThan(3);
  });

  it("the ARBITRATED surface is sent, even written as a string", () => {
    // THE DEFECT OF THE REAL 6273 MANDATE (the agency, 2026-08-17): the manager keeps
    // the DPE surface, the arbitration writes it as chosen, a string such as
    // "46.52", and the `typeof === "number"` check silently dropped it. The
    // mandate went out without a living area, a blocking field driving per-m²
    // capped fees.
    const arbitrated = { ...DEED, surface: "46.52" as unknown as number };
    const r = buildMynotaryPropertyRecord(arbitrated, TAX, DECISIONS_FIXTURE);
    expect(r["surface_habitable"]).toBe(46.52);
    expect(r["surface_habitable_connue"]).toBe("oui");
  });

  it("an implausible surface is not sent, string or number", () => {
    // The plausibility guard (8 to 1000 m²) survives the conversion.
    for (const implausible of ["2", 2, "1500", 1500, "sans objet"]) {
      const r = buildMynotaryPropertyRecord({ ...DEED, surface: implausible as unknown as number }, TAX, DECISIONS_FIXTURE);
      expect(r["surface_habitable"]).toBeUndefined();
    }
  });

  it("landlord record", () => {
    const r = buildNaturalPersonRecord(DEED.detenteurs[0], null, null);
    expect(check(r, PERSON, "bailleur")).toEqual([]);
  });

  it("landlord record enriched by the ID card and the RIB", () => {
    const r = buildNaturalPersonRecord(
      DEED.detenteurs[0],
      {
        typeDocument: "cni",
        paysEmetteur: "FRA",
        nom: "DURAND",
        nomNaissance: "PETIT",
        prenoms: "Marie Claire",
        sexe: "F",
        dateNaissance: "1979-05-21",
        lieuNaissance: "Villeneuve-les-Essais",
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
      },
      { titulaire: "Marie DURAND", adresse: "21 cours des Arts", iban: null, bic: null, banque: null }
    );
    expect(check(r, PERSON, "bailleur")).toEqual([]);
    // The ID document wins over the deed for identity...
    expect(r.nom).toBe("PETIT");
    expect(r.sexe).toBe("femme");
    // ...and the more recent RIB wins over the deed's "demeurant".
    expect((r.adresse as { rue?: string }).rue).toBe("cours des Arts");
  });

  it('landlord record under curatorship: "incapacity: yes" and the measure, under existing ids', () => {
    // Until 2026-09-15 the send never passed this sixth argument: `incapacite =
    // non` always went out, even for a principal the deed said was under
    // curatorship. The deed is authoritative; its mention goes with its text.
    const r = buildNaturalPersonRecord(DEED.detenteurs[0], null, null, null, null, {
      sousProtection: true,
      regime: "curatelle renforcée",
    });
    expect(check(r, PERSON, "bailleur")).toEqual([]);
    expect(r["incapacite"]).toBe("oui");
    expect(r["incapacite_regime"]).toBe("curatelle renforcée");
    expect(PERSON.has("incapacite")).toBe(true);
    expect(PERSON.has("incapacite_regime")).toBe(true);
    // Without a measure: "non", and no regime.
    const capable = buildNaturalPersonRecord(DEED.detenteurs[0], null, null, null, null, {
      sousProtection: false,
    });
    expect(capable["incapacite"]).toBe("non");
    expect(capable["incapacite_regime"]).toBeUndefined();
  });

  it("management mandate answers", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null);
    expect(check(r, OPERATION_FIXTURE, "mandat")).toEqual([]);
    expect(Object.keys(r).length).toBeGreaterThan(10);
  });

  it("fields declared uncollected do exist (otherwise the list lies)", () => {
    const missingFields = UNCOLLECTED_MANDATE_FIELDS.filter((c) => !OPERATION_FIXTURE.has(c.id));
    expect(missingFields.map((c) => c.id)).toEqual([]);
  });
});

describe("only what was read is sent", () => {
  it("an empty file produces no file data", () => {
    expect(buildMynotaryPropertyRecord(null, null)).toEqual({});
    expect(buildNaturalPersonRecord(null, null, null)).toEqual({});

    // The mandate is never fully empty: it carries the agency commercial terms
    // (duration, fees, schedule) and the mandate nature. These are NOT data read
    // from the file; they come from the agency's standard mandate.
    const r = buildMynotaryMandateAnswers(TERMS, null, null, null, null);
    const expectedValues = new Set([
      "mandat_gestion_type_location",
      // TWO DEFAULT ANSWERS DECIDED BY THE AGENCY (the agency, 2026-08-25: without info,
      // electronic notification = yes, rent supplement = no). Same family as the
      // agency parameters. Leaving them empty was not neutral: the MyNotary template
      // printed ITS own default branch.
      "notification_electronique",
      "recommande_electronique",
      // The TWIN field, with the same label: the one their screen shows (the agency,
      // 2026-08-26).
      "locataire_recommande_electronique",
      ...AGENCY_MANDATE_PARAMETERS.map((p) => p.id),
    ]);
    const intruder = Object.keys(r).filter((id) => !expectedValues.has(id));
    expect(intruder).toEqual([]);

    // Above all: no letting fees, since they cannot be computed without a known
    // surface; they are not invented.
    expect(r.honoraires_prestation_redaction_locataire).toBeUndefined();
  });

  it("an unread TEOM sends no amount", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, { ...TAX, teom: null }, null);
    expect(r.charges_teom_montant).toBeUndefined();
    expect(r.charges_teom).toBeUndefined();
  });

  it("a declined tax scheme sends no description", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, { ...DECISIONS_FIXTURE, dispositifFiscal: false }, TAX, null);
    expect(r.mandat_gestion_dispositif_fiscal).toBe("non");
    expect(r.mandat_gestion_dispositif_description).toBeUndefined();
  });

  it("a declined GLI stays recorded as proposed then declined", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, { ...DECISIONS_FIXTURE, gliSouhaitee: false }, TAX, null);
    expect(r.mandat_gestion_gli).toBe("oui");
    expect(r.mandat_gestion_gli_approuve).toBe("non");
  });

  it("a vacant property sends no sitting tenant", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, { ...DECISIONS_FIXTURE, bienActuellementLoue: false }, TAX, null);
    expect(r.loue_actuellement).toBe("non");
    expect(r.loue_actuellement_nom_locataire).toBeUndefined();
  });
});

describe("the agency parameters", () => {
  it("every parameter id exists at MyNotary", () => {
    const unknown = AGENCY_MANDATE_PARAMETERS.filter((p) => !OPERATION_FIXTURE.has(p.id));
    expect(unknown.map((p) => p.id)).toEqual([]);
  });

  it("every list value is an allowed choice", () => {
    const problems = AGENCY_MANDATE_PARAMETERS.filter((p) => {
      const def = OPERATION_FIXTURE.get(p.id);
      return def?.choices?.length && typeof p.valeur === "string" && !def.choices.includes(p.valeur);
    });
    expect(problems.map((p) => `${p.id}=${p.valeur}`)).toEqual([]);
  });

  it("every parameter cites its mandate clause", () => {
    const withoutSource = AGENCY_MANDATE_PARAMETERS.filter((p) => !p.source?.trim());
    expect(withoutSource.map((p) => p.id)).toEqual([]);
  });

  it("the owner pays one month of rent PLUS the lease drafting fee", () => {
    // A reference case: 64.4 m2 for 620 EUR rent, outside a tense zone.
    const h = agencyLettingFees(TERMS, 64.4, 620, "reste")!;
    // 3.03 x 64.4 = 195.132, truncated to the lower cent to stay under the
    // legal cap.
    expect(h.etatDesLieuxBailleur).toBe(195.13);
    // The month of rent covers the inventory and the brokerage...
    expect(h.entremiseBailleur).toBe(424.87); // 620 - 195,13
    expect(h.etatDesLieuxBailleur + h.entremiseBailleur).toBe(620);
    // ...and the lease drafting is ADDED (not included).
    expect(h.redactionBailleur).toBe(65);
    expect(h.totalBailleur).toBe(685); // 620 + 65
  });

  it("the tenant pays the legal rate of THEIR zone, not one month of rent", () => {
    const rest = agencyLettingFees(TERMS, 64.4, 620, "reste")!;
    const tense = agencyLettingFees(TERMS, 64.4, 620, "tendue")!;
    const very = agencyLettingFees(TERMS, 64.4, 620, "tres_tendue")!;

    // 2026 scale: 8.07 / 10.09 / 12.10 EUR/m2 for viewing + file + lease.
    // The landlord bears 424.87 + 65 = 489.87 EUR of letting costs here.
    // Outside a tense zone the cap (8.07 x 64.4 = 519.71) exceeds this amount, so
    // the law brings the tenant down to 489.87. In tense and very tense zones the
    // landlord share also prevails.
    expect(rest.redactionLocataire).toBe(489.87);
    expect(tense.redactionLocataire).toBe(489.87);
    expect(very.redactionLocataire).toBe(489.87);
    expect(rest.limiteParBailleur).toBe(true);

    // What the law would have allowed does differ by zone.
    expect(rest.plafondLegalLocataire).toBeLessThan(tense.plafondLegalLocataire);
    expect(tense.plafondLegalLocataire).toBeLessThan(very.plafondLegalLocataire);

    // The inventory has the same rate everywhere.
    expect(rest.etatDesLieuxLocataire).toBe(195.13);
    expect(rest.totalLocataire).toBe(685); // 489,87 + 195,13
  });

  it("the tenant share NEVER exceeds the owner share", () => {
    // Large surface, small rent: the legal cap would be well above what the
    // landlord pays. The case exposed to refund claims.
    const h = agencyLettingFees(TERMS, 150, 600, "tendue")!;
    expect(h.totalLocataire).toBeLessThanOrEqual(h.totalBailleur);
    expect(h.limiteParBailleur).toBe(true);
    // And what the law would have allowed is kept, to explain it.
    expect(h.plafondLegalLocataire).toBeGreaterThan(h.totalLocataire);
  });

  it("never departs from the legal caps beyond cent rounding", () => {
    // The "viewing, file, lease drafting" line is rounded to the nearest cent
    // (the agency's choice, to avoid totals like 491.99). It may therefore exceed the
    // exact cap by at most HALF A CENT. This test bounds that overrun: beyond it,
    // it would be overbilling, not rounding.
    const HALF_CENT = 0.005 + 1e-9;
    for (const zone of ["reste", "tendue", "tres_tendue"] as const) {
      const t = lettingFeeCapsForZone(zone);
      for (const s of [9, 25, 64.4, 120, 300]) {
        for (const rent of [200, 620, 900, 5000]) {
          const h = agencyLettingFees(TERMS, s, rent, zone)!;
          expect(h.redactionLocataire).toBeLessThanOrEqual(s * t.redaction + HALF_CENT);
          // The inventory stays truncated downwards: never above.
          expect(h.etatDesLieuxLocataire).toBeLessThanOrEqual(s * t.etatDesLieux + 1e-9);
          // And the rule that really matters, on the TOTAL (confirmed by the agency).
          expect(h.totalLocataire).toBeLessThanOrEqual(h.totalBailleur + 1e-9);
        }
      }
    }
  });

  it("a rent too low to cover the inventory produces nothing negative", () => {
    // 100 m2 at 200 EUR: the legal inventory rate (303 EUR) already exceeds the
    // month of rent. Brokerage drops to zero instead of going negative, and the
    // lease drafting is still due.
    const h = agencyLettingFees(TERMS, 100, 200, "reste")!;
    expect(h.entremiseBailleur).toBe(0);
    expect(h.redactionBailleur).toBe(65);
    expect(h.redactionLocataire).toBe(65); // capped by the landlord's share
    expect(h.totalLocataire).toBeLessThanOrEqual(h.totalBailleur);
  });

  it("without a known surface OR rent, no fee is computed", () => {
    expect(agencyLettingFees(TERMS, null, 620)).toBeNull();
    expect(agencyLettingFees(TERMS, 0, 620)).toBeNull();
    expect(agencyLettingFees(TERMS, Number.NaN, 620)).toBeNull();
    expect(agencyLettingFees(TERMS, 64.4, null)).toBeNull();
    expect(agencyLettingFees(TERMS, 64.4, 0)).toBeNull();
  });

  it("fees go out with the mandate and the ids exist", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null);
    expect(check(r, OPERATION_FIXTURE, "mandat")).toEqual([]);
    // The fixture property is in LA ROCHELLE, a TENSE ZONE commune: the
    // tenant cap is 10.09 EUR/m2, not 8.07. The property zone prevails, not an
    // agency setting.
    // Inventory: 3.03 x 37.5 = 113.625 -> 113.62 (truncated down).
    // Drafting: 10.09 x 37.5 = 378.375 -> 378.38 (nearest cent), so the total
    // lands on 492.00, not 491.99.
    expect(r.honoraires_prestation_etat_des_lieux_locataire).toBe(113.62);
    expect(r.honoraires_prestation_redaction_locataire).toBe(378.38);
    // MyNotary's automatic cap must be disabled: we compute, taking the rent into
    // account.
    expect(r.honoraires_prestation_redaction_locataire_automatique).toBe("non");
  });

  it("the GLI contract is only named if the landlord accepts it", () => {
    const yes = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null);
    expect(yes.mandat_gestion_assurance_gli_organisme).toBe(TERMS.rentGuaranteeInsurer);
    // The premium, NOT the landlord's total cost. This field is "Taux de la
    // prime - GLI": what goes to the insurer. This test once asserted the total
    // cost and so locked the error in.
    expect(yes.mandat_gestion_assurance_gli_taux).toBe(2.6);

    const no = buildMynotaryMandateAnswers(TERMS, DEED, { ...DECISIONS_FIXTURE, gliSouhaitee: false }, TAX, null);
    expect(no.mandat_gestion_assurance_gli_organisme).toBeUndefined();
    expect(no.mandat_gestion_assurance_gli_taux).toBeUndefined();
  });

  it("the two GLI rates sent add up to the cost announced to the landlord", () => {
    // THE TEST THAT CATCHES SILENT OVERBILLING.
    //
    // MyNotary sets two fields, and "complementaire" means IN ADDITION:
    //   mandat_gestion_assurance_gli_taux                -> premium, goes to the insurer
    //   mandat_gestion_assurance_gli_complementaire_taux -> agency fees
    //
    // The code long sent the landlord's total cost in the first and the agency
    // fees in the second: the fees were billed twice to the landlord every
    // month. Each line looked right alone; only their SUM was wrong, and no
    // screen showed it.
    const r = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null);
    const wins = r.mandat_gestion_assurance_gli_taux as number;
    const fees = r.mandat_gestion_assurance_gli_complementaire_taux as number;
    expect(wins + fees).toBeCloseTo(TERMS.groupInsuranceContracts.gli.coutTotalBailleur, 10);
    expect(wins + fees).toBeCloseTo(3.2, 10);
  });

  it("rental vacancy changes the contract, its number AND its two rates", () => {
    // The number and the rates must switch TOGETHER. Sending the extended
    // contract number with the simple contract rate would tie the landlord to the
    // wrong cover at the wrong price.
    const withValue = buildMynotaryMandateAnswers(
      TERMS,
      DEED,
      { ...DECISIONS_FIXTURE, vacanceLocativeSouhaitee: true },
      TAX,
      null
    );
    expect(withValue.mandat_gestion_assurance_gli_numero).toBe(GROUP_INSURANCE_CONTRACTS.gliVacance.numero);
    expect(withValue.mandat_gestion_assurance_gli_taux).toBe(4.6);
    expect(withValue.mandat_gestion_assurance_gli_complementaire_taux).toBe(0.9);

    const without = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null);
    expect(without.mandat_gestion_assurance_gli_numero).toBe(GROUP_INSURANCE_CONTRACTS.gli.numero);

    // The sum stays the cost announced to the landlord, in both cases.
    const total =
      (withValue.mandat_gestion_assurance_gli_taux as number) +
      (withValue.mandat_gestion_assurance_gli_complementaire_taux as number);
    expect(total).toBeCloseTo(GROUP_INSURANCE_CONTRACTS.gliVacance.coutTotalBailleur, 10);
    expect(total).toBeCloseTo(5.5, 10);
  });

  it("no fee revision index is invented", () => {
    const r = buildMynotaryMandateAnswers(TERMS, DEED, DECISIONS_FIXTURE, TAX, null);
    // The mandate provides none: the IRL it cites revises the RENT.
    expect(r.mandat_gestion_indice_revision_liste).toBeUndefined();
  });
});

describe("address splitting", () => {
  it("separates the number from the street", () => {
    expect(splitAddressLine("7 bis rue des Lilas", "17000", "La Rochelle")).toEqual({
      numero: "7 bis",
      rue: "rue des Lilas",
      codePostal: "17000",
      ville: "La Rochelle",
      pays: "France",
    });
  });

  it("does not guess a number when there is none", () => {
    const a = splitAddressLine("Chemin des Lilas");
    expect(a?.numero).toBeUndefined();
    expect(a?.rue).toBe("Chemin des Lilas");
  });

  it("returns null when there is nothing", () => {
    expect(splitAddressLine(null)).toBeNull();
  });
});

/**
 * WHAT FILE 6312 TAUGHT ABOUT THE NAME AND ADDRESS SENT ON THE MANDATE.
 *
 * The stored readings of file 6312 were erased to replay the file from scratch
 * (2026-09-04). These two defects lived NOWHERE else than in the files about
 * to be erased: this block rebuilds them with fictitious values of the same
 * shape, and replays them offline.
 */
describe("the 6312 mandate: what would have reached the notary", () => {
  /** Mrs KEO's card, in the shape the stored reading had it (fictitious values). */
  const MADAM_ID_CARD = {
    typeDocument: "cni",
    paysEmetteur: "FRA",
    nom: "KEO",
    // VALMORA stands for a PROVINCE of her country of birth: her birthplace,
    // slipped one line into the birth name box.
    nomNaissance: "VALMORA",
    prenoms: "Sophea",
    sexe: "F",
    dateNaissance: "1984-03-27",
    // And the birthplace box stayed empty. That is the signal.
    lieuNaissance: null,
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

  it("the mandate does NOT go out in the name of a province", () => {
    const r = buildNaturalPersonRecord(
      { ...DEED.detenteurs[0], prenom: "Sophea", nom: "KEO", domicile: null },
      MADAM_ID_CARD as never,
      null
    );
    // What would have gone out before the fix: "Sophea VALMORA".
    expect(r.nom).not.toBe("VALMORA");
    // What goes out now: the card's "NOM" line, which is right.
    expect(r.nom).toBe("KEO");
  });

  it("but a real birth name is still the one sent: that is the law", () => {
    // Mrs DURAND nee PETIT, with her birthplace filled. A notarial deed names a
    // person by their birth name.
    const r = buildNaturalPersonRecord(
      { ...DEED.detenteurs[0], prenom: "Marie", nom: "DURAND", domicile: null },
      {
        ...MADAM_ID_CARD,
        nom: "DURAND",
        nomNaissance: "PETIT",
        prenoms: "Marie Claire",
        lieuNaissance: "Villeneuve-les-Essais",
      } as never,
      null
    );
    expect(r.nom).toBe("PETIT");
  });

  /**
   * THE DEED SAYS WHERE SOMEONE LIVED ON THE DAY OF THE SALE, not today.
   *
   * The old deed of file 6312 gives the address the owners had on the day of
   * the sale. They have since lived in the property itself: both cards and the
   * RIB say so. The deed's address used to come before the ID card.
   */
  it('the mandate address does not come from the "demeurant" of an old deed', () => {
    const r = buildNaturalPersonRecord(
      {
        ...DEED.detenteurs[0],
        prenom: "Jean-Paul",
        nom: "DUPONT",
        domicile: "VILLENEUVE-LES-ESSAIS (99123), rue des Peupliers, Résidence Les Lilas Appt 12",
      },
      { ...MADAM_ID_CARD, nom: "DUPONT", adresse: "15 rue Albertine, 99456 BOURG-LES-ESSAIS" } as never,
      // No readable RIB: this is where the order really mattered.
      null
    );
    const street = (r.adresse as { rue?: string } | undefined)?.rue ?? "";
    expect(street).toContain("Albertine");
    expect(street).not.toContain("Peupliers");
  });

  it("and the even more recent RIB keeps priority over the card", () => {
    const r = buildNaturalPersonRecord(
      { ...DEED.detenteurs[0], prenom: "Jean-Paul", nom: "DUPONT", domicile: "rue des Peupliers" },
      { ...MADAM_ID_CARD, adresse: "15 rue Albertine, 99456 BOURG-LES-ESSAIS" } as never,
      { titulaire: "M OUMME DUPONT JEAN-PAUL", adresse: "21 cours des Arts", iban: null, bic: null, banque: null }
    );
    expect((r.adresse as { rue?: string } | undefined)?.rue).toBe("cours des Arts");
  });
});

/**
 * "MARRIED" IS NOT A MATRIMONIAL REGIME (the agency, 2026-09-11, on file 6587).
 * The rule lived on the screen only; the send path copied the deed status as
 * is into the MANDATE "régime matrimonial" question, and the check (same
 * reader) read it back as compliant: "Mariée" (6587) and "Célibataire" (6520)
 * reached MyNotary as a regime (replayed on the real server on 2026-09-15).
 */
describe("the MANDATE matrimonial regime only receives what NAMES a regime", () => {
  const deedWith = (statuses: Array<string | undefined>, citation?: string) =>
    ({
      ...DEED,
      detenteurs: statuses.map((s, i) => ({
        type: "physique" as const,
        prenom: i === 0 ? "Antoinette" : "Hugo",
        nom: i === 0 ? "LAMBERT" : "BRUNET",
        ...(s ? { statutMatrimonial: s } : {}),
      })),
      ...(citation ? { citationAcquereur: citation } : {}),
    }) as TitleDeedExtraction;

  it('6587 ("Mariée") and 6520 ("Célibataire") set NOTHING: a status is not a regime', () => {
    for (const situation of ["Mariée", "Célibataire", "Marié", "Veuve", "Divorcé", "Pacsée"]) {
      expect(mandateMatrimonialRegime(deedWith([situation]))).toEqual({
        valeur: null,
        origine: null,
        detenteur: null,
        gp1: null,
        desaccord: false,
        desaccordEntreMandants: null,
      });
      const r = buildMynotaryMandateAnswers(TERMS, deedWith([situation]), DECISIONS_FIXTURE);
      expect(r.mandat_gestion_regime_matrimonial, situation).toBeUndefined();
    }
  });

  it('a deed that NAMES a regime sets it, from the word "régime" or the first regime word (6141, 6273, 6836), with its origin', () => {
    // 6141: the short form, without "régime" in front: as is.
    expect(mandateMatrimonialRegime(deedWith(["communauté de biens réduite aux acquêts"]))).toEqual({
      valeur: "communauté de biens réduite aux acquêts",
      origine: "acte",
      detenteur: "Antoinette LAMBERT",
      gp1: null,
      desaccord: false,
      desaccordEntreMandants: null,
    });
    // 6273: "Mariée sous le ..." is dropped, the regime wording stays.
    expect(mandateMatrimonialRegime(deedWith(["Mariée sous le régime de la séparation de biens pure et simple"])).valeur).toBe(
      "régime de la séparation de biens pure et simple"
    );
    // 6836: a named foreign law is a regime (set as text).
    expect(mandateMatrimonialRegime(deedWith(["Marié sous le régime légal suisse de la participation aux acquêts"])).valeur).toBe(
      "régime légal suisse de la participation aux acquêts"
    );
    // The first holder naming a regime wins ("Mariée" alone is skipped).
    expect(mandateMatrimonialRegime(deedWith(["Mariée", "marié sous le régime de la communauté légale"]))).toEqual({
      valeur: "régime de la communauté légale",
      origine: "acte",
      detenteur: "Hugo BRUNET",
      gp1: null,
      desaccord: false,
      desaccordEntreMandants: null,
    });
    const r = buildMynotaryMandateAnswers(
      TERMS,
      deedWith(["Mariée sous le régime de la séparation de biens pure et simple"]),
      DECISIONS_FIXTURE
    );
    expect(r.mandat_gestion_regime_matrimonial).toBe("régime de la séparation de biens pure et simple");
  });

  it('GP1 as fallback, only when the deed names no regime ("GP1 gives it")', () => {
    expect(mandateMatrimonialRegime(deedWith(["Mariée"]), "Séparation de biens")).toEqual({
      valeur: "Séparation de biens",
      origine: "gp1",
      detenteur: null,
      gp1: "Séparation de biens",
      desaccord: false,
      desaccordEntreMandants: null,
    });
    // A deed naming a regime prevails over GP1.
    expect(mandateMatrimonialRegime(deedWith(["communauté de biens réduite aux acquêts"]), "Séparation de biens").origine).toBe(
      "acte"
    );
    // Empty or blank GP1: nothing.
    expect(mandateMatrimonialRegime(deedWith(["Mariée"]), "   ").valeur).toBeNull();
    expect(mandateMatrimonialRegime(deedWith([undefined]), null).valeur).toBeNull();
    const r = buildMynotaryMandateAnswers(TERMS, deedWith(["Mariée"]), DECISIONS_FIXTURE, null, null, null, null, {
      regimeMatrimonial: "Séparation de biens",
    });
    expect(r.mandat_gestion_regime_matrimonial).toBe("Séparation de biens");
    // And WITHOUT a deed in the extraction: the regime GP1 keeps still goes out.
    const withoutDeed = buildMynotaryMandateAnswers(TERMS, null, DECISIONS_FIXTURE, null, null, null, null, {
      regimeMatrimonial: "Séparation de biens",
    });
    expect(withoutDeed.mandat_gestion_regime_matrimonial).toBe("Séparation de biens");
  });

  it('a contradictory block ("Célibataire. Mariée sous ...") sets nothing, and the appearance is read for THIS holder', () => {
    expect(
      mandateMatrimonialRegime(deedWith(["Célibataire. Mariée sous le régime de la séparation de biens"]), "GP1").origine
    ).toBe("gp1");
    // The short form "Mariée" + the appearance naming Mrs LAMBERT's regime.
    const citation =
      "Madame Antoinette LAMBERT, mariée sous le régime légal de la communauté de biens réduite aux acquêts, à défaut de contrat de mariage préalable à leur union.";
    const read = mandateMatrimonialRegime(deedWith(["Mariée"], citation));
    expect(read.origine).toBe("acte");
    expect(read.valeur).toContain("régime légal de la communauté de biens réduite aux acquêts");
  });

  it("ROUND 11 (rule 18): when the deed names a regime, what GP1 keeps is returned, and a regime of ANOTHER family is a disagreement", () => {
    // Deed "communauté légale", GP1 "Séparation de biens" (regime changed since the purchase): disagreement.
    const d = mandateMatrimonialRegime(deedWith(["marié sous le régime de la communauté légale"]), "Séparation de biens");
    expect(d).toMatchObject({
      origine: "acte",
      valeur: "régime de la communauté légale",
      gp1: "Séparation de biens",
      desaccord: true,
    });
    // The value stays the deed's (the agency decides which wins).
    expect(
      buildMynotaryMandateAnswers(
        TERMS,
        deedWith(["marié sous le régime de la communauté légale"]),
        DECISIONS_FIXTURE,
        null,
        null,
        null,
        null,
        { regimeMatrimonial: "Séparation de biens" }
      ).mandat_gestion_regime_matrimonial
    ).toBe("régime de la communauté légale");
    // The same family written differently is no disagreement: "communauté légale" AND "communauté réduite aux acquêts" are the legal regime.
    expect(
      mandateMatrimonialRegime(deedWith(["marié sous le régime de la communauté légale"]), "Communauté réduite aux acquêts")
    ).toMatchObject({ gp1: "Communauté réduite aux acquêts", desaccord: false });
    expect(mandateMatrimonialRegime(deedWith(["communauté de biens réduite aux acquêts"]), "Communauté légale")).toMatchObject({
      desaccord: false,
    });
    expect(
      mandateMatrimonialRegime(
        deedWith(["Mariée sous le régime de la séparation de biens pure et simple"]),
        "Séparation de biens"
      )
    ).toMatchObject({ desaccord: false });
    // A GP1 value the reader cannot read is no disagreement: returned, not compared.
    expect(mandateMatrimonialRegime(deedWith(["marié sous le régime de la communauté légale"]), "régime dotal")).toMatchObject({
      gp1: "régime dotal",
      desaccord: false,
    });
    // A foreign law against a French regime: disagreement.
    expect(
      mandateMatrimonialRegime(
        deedWith(["Marié sous le régime légal suisse de la participation aux acquêts"]),
        "Communauté légale"
      )
    ).toMatchObject({ desaccord: true });
  });

  it("ROUND 14 (decision 15): two principals, two different regimes: the single box stays EMPTY and both regimes are named, each with its principal", () => {
    // Angle A4 of review 14 on the real server: Antoinette "séparation de biens",
    // Hugo "communauté universelle"; the mandate went out with the first named
    // regime, wrong for Antoinette, with no step reporting it.
    const two = mandateMatrimonialRegime(
      deedWith(["Mariée sous le régime de la séparation de biens", "Marié sous le régime de la communauté universelle"]),
      "Séparation de biens"
    );
    expect(two).toEqual({
      valeur: null,
      origine: null,
      detenteur: null,
      gp1: "Séparation de biens",
      desaccord: false,
      desaccordEntreMandants: [
        { detenteur: "Antoinette LAMBERT", formule: "régime de la séparation de biens" },
        { detenteur: "Hugo BRUNET", formule: "régime de la communauté universelle" },
      ],
    });
    // Nothing goes out on the mandate.
    expect(
      buildMynotaryMandateAnswers(
        TERMS,
        deedWith(["Mariée sous le régime de la séparation de biens", "Marié sous le régime de la communauté universelle"]),
        DECISIONS_FIXTURE,
        null,
        null,
        null,
        null,
        { regimeMatrimonial: "Séparation de biens" }
      ).mandat_gestion_regime_matrimonial
    ).toBeUndefined();
    // A foreign law for one and a French regime for the other: two regimes too.
    expect(
      mandateMatrimonialRegime(
        deedWith([
          "Mariée sous le régime de la séparation de biens",
          "Marié sous le régime légal suisse de la participation aux acquêts",
        ])
      ).desaccordEntreMandants
    ).toHaveLength(2);
    // The SAME broad family written two ways ("communauté légale", "réduite aux acquêts"): nothing changes, the first one speaks.
    const same = mandateMatrimonialRegime(
      deedWith([
        "marié sous le régime de la communauté légale",
        "Mariée sous le régime de la communauté de biens réduite aux acquêts",
      ])
    );
    expect(same).toMatchObject({
      valeur: "régime de la communauté légale",
      origine: "acte",
      detenteur: "Antoinette LAMBERT",
      desaccordEntreMandants: null,
    });
    // Only one of the two names a regime: nothing changes either.
    expect(mandateMatrimonialRegime(deedWith(["Mariée", "Marié sous le régime de la communauté universelle"]))).toMatchObject({
      valeur: "régime de la communauté universelle",
      desaccordEntreMandants: null,
    });
  });
});

describe("ROUND 12: a stated remarriage is a marriage (mynotaryMaritalStatusCode, the only reader)", () => {
  // The usual notarial wording "Veuve en premières noces de Monsieur A, épouse
  // en secondes noces de Monsieur B" was read widowed: widowed / divorced
  // patterns were tested before married, and "remariée" did not match
  // "\bmarie". The couple with B was dropped, the record went out widowed and
  // the reservation blamed GP1, which was right (review 12 probe).
  it("the four probe statements", () => {
    expect(
      mynotaryMaritalStatusCode(
        "Veuve en premières noces de Monsieur Jean MARTIN, épouse en secondes noces de Monsieur Paul DURAND"
      )
    ).toBe("marie");
    expect(
      mynotaryMaritalStatusCode(
        "Divorcée en premières noces de Monsieur Jean MARTIN, remariée en secondes noces avec Monsieur Paul DURAND, sous le régime de la séparation de biens"
      )
    ).toBe("marie");
    expect(mynotaryMaritalStatusCode("Mariée en secondes noces, veuve en premières noces")).toBe("marie");
    expect(mynotaryMaritalStatusCode("Veuve de Monsieur Jean MARTIN, non remariée")).toBe("veuf");
  });

  it('"non remariée" means what it says, other remarriage forms are read, the contradictory block stays null', () => {
    expect(mynotaryMaritalStatusCode("Divorcée de Monsieur Jean MARTIN, non remariée")).toBe("divorce");
    expect(mynotaryMaritalStatusCode("Remarié avec Madame Anne PETIT")).toBe("marie");
    expect(mynotaryMaritalStatusCode("Veuf en premières noces, marié en deuxièmes noces à Madame Anne PETIT")).toBe("marie");
    expect(mynotaryMaritalStatusCode("Époux en troisièmes noces de Madame Anne PETIT")).toBe("marie");
    // Without a stated remarriage, the previous order: widowed, divorced, pacsed prevail.
    expect(mynotaryMaritalStatusCode("Veuve de Monsieur Jean MARTIN")).toBe("veuf");
    expect(mynotaryMaritalStatusCode("Divorcé")).toBe("divorce");
    expect(mynotaryMaritalStatusCode("Célibataire. Mariée à Monsieur X")).toBeNull();
    expect(mynotaryMaritalStatusCode("Célibataire")).toBe("celibataire");
  });

  it("does the statement name a person? (statementNamesPerson, the exported appearance reader)", () => {
    const paul = { prenom: "Paul", nom: "MARTIN" };
    expect(statementNamesPerson("épouse en secondes noces de Monsieur Paul MARTIN", paul)).toBe(true);
    expect(statementNamesPerson("Mariée à Monsieur Paul MARTIN", paul)).toBe(true);
    expect(statementNamesPerson("Mariée", paul)).toBe(false);
    // "Madame Anne MARTIN" does not name Paul MARTIN (ANNE is not one of his given names).
    expect(statementNamesPerson("épouse de Madame Anne MARTIN", paul)).toBe(false);
    expect(statementNamesPerson(null, paul)).toBe(false);
    expect(statementNamesPerson("", paul)).toBe(false);
  });
});

describe("ROUND 13: a negated PACS is not a PACS (review 13 probe)", () => {
  // "Célibataire, non lié(e) par un PACS" went out `situation_maritale = pacse`
  // and `regime_matrimonial = pacs`, against the deed, and the CELIBATAIRE link
  // the deed requires was not declared.
  const DENIED = [
    "Célibataire, non lié(e) par un PACS",
    "Célibataire non pacsé",
    "Célibataire, non pacsée",
    "Célibataire, majeur, non lié par un pacte civil de solidarité",
    "Célibataire, sans PACS",
    "Célibataire, n'ayant pas conclu de PACS",
  ];
  it('negated wordings are read as "single", down to the record and the link', () => {
    for (const e of DENIED) {
      expect(mynotaryMaritalStatusCode(e), e).toBe("celibataire");
      expect(notMarriedPerDeed(e), e).toBe(true);
      expect(readMatrimonialRegime(e).famille, e).toBeNull();
      expect(readMatrimonialRegime(e).code, e).toBeNull();
      expect(maritalStatusLinkToDeclare({ statutMatrimonial: e }), e).toEqual({ lien: "CELIBATAIRE" });
      const f = buildNaturalPersonRecord(
        { type: "physique", prenom: "Paul", nom: "MARTIN", statutMatrimonial: e, quotePart: "100%" },
        null,
        null,
        null,
        null,
        {
          sousProtection: false,
        }
      );
      expect(f.situation_maritale, e).toBe("celibataire");
      expect(f.regime_matrimonial, e).toBeUndefined();
    }
    // A divorced woman "non liée par un PACS" stays divorced, without a "pacs" regime.
    const divorced = "Divorcée de Monsieur Jean MARTIN, non remariée, non liée par un PACS";
    expect(mynotaryMaritalStatusCode(divorced)).toBe("divorce");
    expect(readMatrimonialRegime(divorced).code).toBeNull();
  });

  it("an ASSERTED PACS stays a PACS", () => {
    expect(mynotaryMaritalStatusCode("Pacsé(e) avec Monsieur Jean DUPONT")).toBe("pacse");
    expect(mynotaryMaritalStatusCode("Célibataire, ayant conclu un PACS avec Madame Anne DURAND")).toBe("pacse");
    expect(mynotaryMaritalStatusCode("Lié par un PACS à Madame Anne DURAND")).toBe("pacse");
    expect(mynotaryMaritalStatusCode("Célibataire, lié(e) par un pacte civil de solidarité")).toBe("pacse");
    expect(readMatrimonialRegime("Célibataire, ayant conclu un PACS avec Madame Anne DURAND").famille).toBe("pacs");
    expect(maritalStatusLinkToDeclare({ statutMatrimonial: "Pacsé(e) avec Monsieur Jean DUPONT" })).toMatchObject({
      lien: null,
      motif: "autre-situation",
    });
  });
});

describe("ROUND 12: one rule for what a record holds outside the file (classifyOutOfFileQuestions)", () => {
  const KNOWN = PERISHABLE_CIVIL_STATUS_QUESTIONS;
  const ANSWERED = { nom: "DUPONT", prenoms: "Marie", situation_maritale: "celibataire" };

  it("measured formats: a text and a phone can be cleared, an email, a choice, a date, a country cannot", () => {
    expect(clearableThroughMynotaryApi("texte")).toBe(true);
    expect(clearableThroughMynotaryApi("telephone")).toBe(true);
    expect(clearableThroughMynotaryApi("courriel")).toBe(false);
    expect(clearableThroughMynotaryApi("choix")).toBe(false);
    expect(clearableThroughMynotaryApi("date")).toBe(false);
    expect(clearableThroughMynotaryApi("pays")).toBe(false);
    expect(clearableThroughMynotaryApi("annee")).toBe(false);
    // The legal entity record representative questions: their formats are the
    // frozen schema ones (SELECT choice, TEXT text, PHONE phone, EMAIL email).
    const types = new Map(
      (legalEntitySchema as { questions: Array<{ id: string; type: string }> }).questions.map((q) => [q.id, q.type])
    );
    for (const q of PERISHABLE_REPRESENTATIVE_QUESTIONS) {
      const type = types.get(q.id);
      expect(type, q.id).toBeDefined();
      const expected =
        type === "SELECT"
          ? "choix"
          : type === "TEXT"
            ? "texte"
            : type === "PHONE"
              ? "telephone"
              : type === "EMAIL"
                ? "courriel"
                : null;
      expect(q.forme, q.id).toBe(expected);
    }
  });

  it("a NEW record: nothing is outside the file", () => {
    const c = classifyOutOfFileQuestions(KNOWN, ANSWERED, { nom_conjoint: "X" }, { ficheConnue: false });
    expect(c.memoire).toBe("neuve");
    expect([...c.perimeesAVider, ...c.perimeesQuiRestent, ...c.dAvantLeChantier, ...c.conservees]).toEqual([]);
  });

  it("set by us before, no longer set: a text is cleared, a choice remains (reported), and WITHOUT READING BACK NOTHING is cleared (round 15)", () => {
    const memory = { ficheConnue: true, poseesParNous: ["nom", "prenoms", "nom_conjoint", "regime_matrimonial"] };
    const reread = classifyOutOfFileQuestions(
      KNOWN,
      ANSWERED,
      { nom_conjoint: "Paul MARTIN", regime_matrimonial: "separation_bien" },
      memory
    );
    expect(reread.memoire).toBe("avec");
    expect(reread.perimeesAVider.map((q) => q.id)).toEqual(["nom_conjoint"]);
    expect(reread.perimeesQuiRestent.map((q) => [q.id, q.valeur])).toEqual([["regime_matrimonial", "separation_bien"]]);
    expect(reread.perimeesNonVerifiees).toEqual([]);
    expect(reread.conservees).toEqual([]);
    // Read back EMPTY on their side: nothing left to clear, nothing remaining.
    const empty = classifyOutOfFileQuestions(KNOWN, ANSWERED, {}, memory);
    expect([...empty.perimeesAVider, ...empty.perimeesQuiRestent]).toEqual([]);
    // Not read back: NOTHING is cleared, neither text nor choice (rules zero, 23
    // and 34): the memory says we set it, not what it holds today (a manual fix
    // would be destroyed). Everything is "unverified", to report and reread.
    const withoutReading = classifyOutOfFileQuestions(KNOWN, ANSWERED, null, memory);
    expect(withoutReading.relue).toBe(false);
    expect(withoutReading.perimeesAVider).toEqual([]);
    expect(withoutReading.corrigeesALaMain).toEqual([]);
    expect(withoutReading.perimeesNonVerifiees.map((q) => q.id)).toEqual(["nom_conjoint", "regime_matrimonial"]);
    expect(withoutReading.conservees).toEqual([]);
    // Same with the value in memory: without reading, we do not know whether the value is still ours.
    const withoutReadingWithValue = classifyOutOfFileQuestions(KNOWN, ANSWERED, null, {
      ficheConnue: true,
      poseesParNous: { nom: "DUPONT", prenoms: "Marie", nom_conjoint: "Paul MARTIN" },
    });
    expect(withoutReadingWithValue.perimeesAVider).toEqual([]);
    expect(withoutReadingWithValue.perimeesNonVerifiees.map((q) => q.id)).toEqual(["nom_conjoint"]);
  });

  it("RULE 34: a text set by us then FIXED by hand at MyNotary is not cleared (the memory holds the value set)", () => {
    const memory = { ficheConnue: true, poseesParNous: { nom: "DUPONT", prenoms: "Marie", nom_conjoint: "Paul MARTIN" } };
    // The same value as ours: stale, to clear.
    const same = classifyOutOfFileQuestions(KNOWN, ANSWERED, { nom_conjoint: "Paul MARTIN" }, memory);
    expect(same.perimeesAVider.map((q) => q.id)).toEqual(["nom_conjoint"]);
    expect(same.corrigeesALaMain).toEqual([]);
    // Another value: fixed by hand, kept, reported.
    const corrected = classifyOutOfFileQuestions(KNOWN, ANSWERED, { nom_conjoint: "Jean DURAND" }, memory);
    expect(corrected.perimeesAVider).toEqual([]);
    expect(corrected.corrigeesALaMain.map((q) => [q.id, q.valeur])).toEqual([["nom_conjoint", "Jean DURAND"]]);
    // The old memory form (list only) does not know the value: cleared as before.
    const former = classifyOutOfFileQuestions(
      KNOWN,
      ANSWERED,
      { nom_conjoint: "Jean DURAND" },
      { ficheConnue: true, poseesParNous: ["nom_conjoint"] }
    );
    expect(former.perimeesAVider.map((q) => q.id)).toEqual(["nom_conjoint"]);
    expect(answeredQuestionIds(memory.poseesParNous)).toEqual(["nom", "prenoms", "nom_conjoint"]);
    expect(rememberedAnswerValue(memory.poseesParNous, "nom_conjoint")).toBe("Paul MARTIN");
    expect(rememberedAnswerValue(["nom_conjoint"], "nom_conjoint")).toBeNull();
  });

  it("a record remembered WITHOUT its question memory (pre-project): what it holds outside the file is reported, never cleared", () => {
    const c = classifyOutOfFileQuestions(
      KNOWN,
      ANSWERED,
      { nom_conjoint: "X", regime_matrimonial: "contrat_reduite_acquets", incapacite_regime: "" },
      { ficheConnue: true }
    );
    expect(c.memoire).toBe("sans");
    expect(c.perimeesAVider).toEqual([]);
    expect(c.dAvantLeChantier.map((q) => q.id)).toEqual(["nom_conjoint", "regime_matrimonial"]);
    expect(c.conservees).toEqual([]);
    // Already read back as "pre-project" on a previous send, with a question memory: reported again while there.
    const repetition = classifyOutOfFileQuestions(
      KNOWN,
      ANSWERED,
      { regime_matrimonial: "contrat_reduite_acquets" },
      {
        ficheConnue: true,
        poseesParNous: ["nom", "prenoms", "situation_maritale"],
        dAvantLeChantier: ["regime_matrimonial"],
      }
    );
    expect(repetition.dAvantLeChantier.map((q) => q.id)).toEqual(["regime_matrimonial"]);
    // Not read back: pre-project "unverified" (null value), to reread.
    const withoutReading = classifyOutOfFileQuestions(KNOWN, ANSWERED, null, { ficheConnue: true });
    expect(withoutReading.dAvantLeChantier.every((q) => q.valeur === null)).toBe(true);
  });

  it("unknown to the memory, read back filled: kept (set by hand), reported, never a removal action", () => {
    const c = classifyOutOfFileQuestions(
      KNOWN,
      ANSWERED,
      { regime_matrimonial: "separation_bien", nom_conjoint: "" },
      { ficheConnue: true, poseesParNous: ["nom", "prenoms", "situation_maritale"] }
    );
    expect(c.conservees.map((q) => [q.id, q.valeur])).toEqual([["regime_matrimonial", "separation_bien"]]);
    expect([...c.perimeesAVider, ...c.perimeesQuiRestent, ...c.dAvantLeChantier]).toEqual([]);
  });

  it("the legal entity record: on a manager change, given name, surname and phone are cleared, title and email remain (measured)", () => {
    const answered = {
      personne_morale_denomination: "SCI HDV",
      representant_prenom: "Sébastien",
      representant_nom: "LE GUÉNNEC",
      representant_qualite: "representant_qualite_gerant",
    };
    const before = {
      representant_civilite: "femme",
      representant_prenom: "Delphine",
      representant_nom: "DE LA",
      representant_qualite: "representant_qualite_gerant",
      representant_email: "sci-hdv@example.com",
      representant_telephone: "+33612345678",
    };
    const c = classifyOutOfFileQuestions(PERISHABLE_REPRESENTATIVE_QUESTIONS, answered, before, {
      ficheConnue: true,
      poseesParNous: { personne_morale_denomination: "SCI HDV", ...before },
    });
    expect(c.perimeesAVider.map((q) => q.id)).toEqual(["representant_telephone"]);
    expect(c.perimeesQuiRestent.map((q) => q.id)).toEqual(["representant_civilite", "representant_email"]);
    expect(c.conservees).toEqual([]);
  });
});

describe("ROUND 15: the appearance is only read if it NAMES a regime; an acquisition clause is not a regime", () => {
  // An appearance shaped like the 6718 one (deed silent on both spouses), with
  // fictitious names and place.
  const QUOTE_6718 =
    "Au profit de :\nMonsieur Bruno Bastien Antoine BOISSONNADE, ingénieur, et Madame Nadine BONNET, enseignante, son épouse, demeurant ensemble à VILLENEUVE-LES-ESSAIS (99123).\n" +
    "Quotités acquises :\nMonsieur Bruno BOISSONNADE et Madame Nadine BONNET, son épouse, acquièrent la totalité en pleine propriété des BIENS objets de la vente pour le compte de leur communauté.";
  const BRUNO = { prenom: "Bruno Bastien Antoine", nom: "BOISSONNADE" };
  const NADINE = { prenom: "Nadine", nom: "BONNET", nomUsage: "BOISSONNADE" };

  it('6718: silent status, "pour le compte de leur communauté": no family, nothing on the link, and the reservation says what the deed carries without claiming it states the regime', () => {
    const read = readMatrimonialRegime(null, { citation: QUOTE_6718, epoux: [NADINE, BRUNO] });
    expect(read.famille).toBeNull();
    expect(read.code).toBeNull();
    expect(read.origine).toBe("statut");
    expect(read.enonce).toBe("");
    expect(read.reserve).toBe(
      "une acquisition « pour le compte de leur communauté » sans nommer le régime (communauté légale, réduite aux acquêts ou universelle : la copie intégrale de l'acte de mariage ou le livret de famille le dit)"
    );
    // With a bare "Mariée" status: same (until then "communauté" became the link family).
    const marriedWoman = readMatrimonialRegime("Mariée", { citation: QUOTE_6718, epoux: [NADINE, BRUNO] });
    expect(marriedWoman.famille).toBeNull();
    expect(marriedWoman.enonce).toBe("Mariée");
    expect(marriedWoman.reserve).toContain("une acquisition « pour le compte de leur communauté » sans nommer le régime");
    // Without a named spouse, the appearance is not read: nothing, not even the reservation.
    expect(readMatrimonialRegime(null, { citation: QUOTE_6718 }).reserve).toBeNull();
  });

  it('"régime de la copropriété", "régime de la TVA" are not matrimonial regimes: the statement stays the status', () => {
    const condo =
      "Monsieur Paul MARTIN, marié, demeurant à LYON. Le bien est soumis au régime de la copropriété des immeubles bâtis (loi du 10 juillet 1965).";
    const condoRead = readMatrimonialRegime("Marié", { citation: condo, epoux: [{ prenom: "Paul", nom: "MARTIN" }] });
    expect(condoRead.origine).toBe("statut");
    expect(condoRead.enonce).toBe("Marié");
    expect(condoRead.famille).toBeNull();
    const tva = "Monsieur Paul MARTIN, demeurant à LYON. La vente est soumise au régime de la TVA immobilière.";
    const vatRead = readMatrimonialRegime(null, { citation: tva, epoux: [{ prenom: "Paul", nom: "MARTIN" }] });
    expect(vatRead.origine).toBe("statut");
    expect(vatRead.enonce).toBe("");
    expect(vatRead.reserve).toBeNull();
  });

  it('a regime NAMED in the appearance is still read, on a "Marié" status as on a silent one ("mariés sous le régime de la séparation de biens")', () => {
    const citation =
      "Monsieur Paul MARTIN et Madame Anne DURAND, son épouse, mariés sous le régime de la séparation de biens aux termes de leur contrat de mariage reçu par Maître Jean DUPONT, notaire à PARIS, le 7 février 1981.";
    const spouse = [
      { prenom: "Paul", nom: "MARTIN" },
      { prenom: "Anne", nom: "DURAND" },
    ];
    for (const status of ["Marié", null]) {
      const read = readMatrimonialRegime(status, { citation, epoux: spouse });
      expect(read.origine).toBe("citation");
      expect(read.famille).toBe("separation");
      expect(read.code).toBe("separation_bien");
      expect(read.contrat).toBe("oui");
    }
    // 6094 (status "Marié sans avoir fait précéder leur union d'un contrat") keeps its second angle:
    // a negated contract is read on a status about marriage.
    const withoutContract = readMatrimonialRegime("Marié", {
      citation: "Monsieur Paul MARTIN, marié à Madame Anne DURAND sans avoir fait précéder leur union d'un contrat de mariage.",
      epoux: spouse,
    });
    expect(withoutContract.origine).toBe("citation");
    expect(withoutContract.contrat).toBe("non");
    // On a SILENT status, a contract alone is not enough to read the appearance.
    const silent = readMatrimonialRegime(null, {
      citation: "Monsieur Paul MARTIN, marié à Madame Anne DURAND sans avoir fait précéder leur union d'un contrat de mariage.",
      epoux: spouse,
    });
    expect(silent.origine).toBe("statut");
    expect(silent.contrat).toBeNull();
  });
});

describe("ROUND 15: the spouse the statement names (spouseNamedInStatement)", () => {
  it("names the spouse as the deed writes it, title included, without the rest of the statement", () => {
    expect(spouseNamedInStatement("Mariée à Monsieur Jean MARTIN, en secondes noces")).toBe("Monsieur Jean MARTIN");
    expect(spouseNamedInStatement("Mariée à Monsieur Jean MARTIN")).toBe("Monsieur Jean MARTIN");
    expect(
      spouseNamedInStatement("épouse en secondes noces de Monsieur Paul DURAND sous le régime de la séparation de biens")
    ).toBe("Monsieur Paul DURAND");
    expect(spouseNamedInStatement("Marié avec Mme Anne DURAND née PETIT")).toBe("Mme Anne DURAND");
    expect(spouseNamedInStatement("époux de Carla DURAND-PETIT")).toBe("Carla DURAND-PETIT");
    expect(spouseNamedInStatement("Mariée à Monsieur Jean LE MARTIN")).toBe("Monsieur Jean LE MARTIN");
  });
  it("names nobody on a statement naming no spouse", () => {
    for (const statement of ["Mariée", "Marié à défaut de contrat", "mariés à PARIS", "Célibataire", "Veuve", null, ""]) {
      expect(spouseNamedInStatement(statement)).toBeNull();
    }
  });
});

describe('ROUND 16: "furnished letting" is only inferred from a KNOWN lease type', () => {
  it('nu -> non; meuble, etudiant, mobilite -> oui; "vide", "autre", null -> nothing, and the unknown value is returned', () => {
    expect(furnishedStatusOfLeaseType("nu")).toBe("non");
    for (const t of ["meuble", "etudiant", "mobilite"]) expect(furnishedStatusOfLeaseType(t)).toBe("oui");
    for (const t of ["vide", "autre", "", null, undefined, 3]) expect(furnishedStatusOfLeaseType(t)).toBeNull();
    expect(unknownLeaseTypeValue("vide")).toBe("vide");
    expect(unknownLeaseTypeValue("autre")).toBe("autre");
    for (const t of ["nu", "meuble", "etudiant", "mobilite", null, undefined, ""]) expect(unknownLeaseTypeValue(t)).toBeNull();
  });

  it('down to the property record and the mandate answers: "vide" sets neither meublee_statut nor mandat_location_89, "nu" sets non', () => {
    const deed = {
      adresse: "1 rue",
      cp: "75001",
      ville: "Paris",
      surface: 40,
      detenteurs: [],
      lots: [],
    } as unknown as TitleDeedExtraction;
    const empty = buildMynotaryPropertyRecord(deed, null, { loyerMensuel: 800, typeBail: "vide" } as unknown as Decisions);
    expect(empty.meublee_statut).toBeUndefined();
    const bare = buildMynotaryPropertyRecord(deed, null, { loyerMensuel: 800, typeBail: "nu" } as unknown as Decisions);
    expect(bare.meublee_statut).toBe("non");
    const unfurnishedMandate = buildMynotaryMandateAnswers(TERMS, deed, {
      loyerMensuel: 800,
      typeBail: "vide",
    } as unknown as Decisions);
    expect(unfurnishedMandate.meublee_statut).toBeUndefined();
    expect(unfurnishedMandate.mandat_location_89).toBeUndefined();
    const furnishedMandate = buildMynotaryMandateAnswers(TERMS, deed, {
      loyerMensuel: 800,
      typeBail: "meuble",
    } as unknown as Decisions);
    expect(furnishedMandate.meublee_statut).toBe("oui");
    expect(furnishedMandate.mandat_location_89).toBe("oui");
  });
});
