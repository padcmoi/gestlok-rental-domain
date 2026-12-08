import type { createRentalDomain } from "@gestionpratique/gestlok-rental-domain";

import { FAKE_CONDOMINIUM, FAKE_OWNER_FILE, FAKE_PROPERTIES, SPECIMEN_PASSPORT_MRZ } from "./fixtures.js";

export { FAKE_AGENCIES } from "./fixtures.js";

export type RentalDomain = ReturnType<typeof createRentalDomain>;

export type Scenario = {
  name: string;
  play: (domain: RentalDomain) => unknown;
  expected: unknown;
};

export type ScenarioResult = {
  name: string;
  ok: boolean;
  expected: unknown;
  actual: unknown;
  error: string | null;
};

// Each scenario destructures the service it uses: the functions of a service are plain functions.
export const sharedScenarios = [
  {
    name: "ownerFile: an owner file with nothing read yet asks the landlord for the six required documents",
    play: ({ ownerFile }) => {
      const { computeOwnerFileCompleteness } = ownerFile;
      const completeness = computeOwnerFileCompleteness(FAKE_OWNER_FILE.readings, true, {
        mandants: FAKE_OWNER_FILE.principals,
      });
      return {
        complete: completeness.complet,
        green: completeness.vertes,
        required: completeness.exigees,
        toRequest: completeness.aReclamer.map((item) => item.cle),
      };
    },
    expected: {
      complete: false,
      green: 0,
      required: 6,
      toRequest: ["titrePropriete", "descriptifBien", "taxeFonciere", "assurancePno", "pieceIdentite#0", "rib"],
    },
  },
  {
    name: "identity: the MRZ of the specimen passport gives the holder's name, confirms the birth date and the expiry date",
    play: ({ identity }) => {
      const { readMrzName, mrzConfirmedBirthDate, mrzConfirmedExpiryDate } = identity;
      return {
        name: readMrzName(SPECIMEN_PASSPORT_MRZ),
        birthDate: mrzConfirmedBirthDate(SPECIMEN_PASSPORT_MRZ, ["1984-08-12", "1974-08-12"]),
        expiryDate: mrzConfirmedExpiryDate(SPECIMEN_PASSPORT_MRZ),
      };
    },
    expected: {
      name: { nom: "ERIKSSON", prenoms: ["ANNA", "MARIA"], format: "TD3" },
      birthDate: "1974-08-12",
      expiryDate: "2012-04-15",
    },
  },
  {
    name: "geo: the tight market zone category of a commune of the list, a touristic one and one outside",
    play: ({ geo }) => {
      const { tightMarketZoneCategory } = geo;
      return Object.fromEntries(
        Object.entries(FAKE_PROPERTIES).map(([kind, property]) => [
          kind,
          tightMarketZoneCategory(property.city, property.postalCode),
        ])
      );
    },
    expected: { tightMarket: 1, touristic: 2, elsewhere: 0 },
  },
  {
    name: "fees: the letting fee caps of a let in a tight market zone, on the 2026 scale",
    play: ({ geo, fees }) => {
      const { feeCapZoneFromTightMarketCategory, lettingFeeCapsForZone, feeCapZoneLabel } = fees;
      const { city, postalCode } = FAKE_PROPERTIES.tightMarket;
      const { zone } = feeCapZoneFromTightMarketCategory(geo.tightMarketZoneCategory(city, postalCode));
      return { zone, label: feeCapZoneLabel(zone), capsPerSquareMetre: lettingFeeCapsForZone(zone, "2026-03-01") };
    },
    expected: { zone: "tendue", label: "zone tendue", capsPerSquareMetre: { redaction: 10.09, etatDesLieux: 3.03 } },
  },
  {
    name: "myNotary: the condominium record of a charge statement, every answer a question of the frozen schema",
    play: ({ myNotary }) => {
      const { buildCondominiumRecord, MYNOTARY_CONDOMINIUM_RECORD_TYPE, schemas } = myNotary;
      const record = buildCondominiumRecord(FAKE_CONDOMINIUM);
      const knownQuestions = new Set(schemas.condominiumRecord.questions.map((question) => question.id));
      return {
        recordType: MYNOTARY_CONDOMINIUM_RECORD_TYPE,
        schemaType: schemas.condominiumRecord.type,
        record,
        unknownQuestions: Object.keys(record).filter((id) => !knownQuestions.has(id)),
      };
    },
    expected: {
      recordType: "RECORD__STRUCTURE__COPROPRIETE",
      schemaType: "RECORD__STRUCTURE__COPROPRIETE",
      record: {
        residence_nom_ajout: "oui",
        denomination: "RESIDENCE DES EXEMPLES",
        adresse: { numero: "1", rue: "rue de l'Exemple", codePostal: "00001", ville: "Exampleville" },
        immatriculation_statut: "oui",
        numero_immatriculation: "AA0000000",
        syndic_presence: "oui",
        syndic_nom_libre: "Fake Property Managers",
        syndic_nom_telephone: "+33000000001",
      },
      unknownQuestions: [],
    },
  },
  {
    name: "agencies: the agencies the application configured, by key and all of them",
    play: ({ agencies }) => {
      const { get, all } = agencies;
      return {
        agencyOne: get("agencyOne")?.name ?? null,
        beeProfessionalCard: get("bee")?.professionalCard ?? null,
        all: all().map((agency) => agency.key),
      };
    },
    expected: { agencyOne: "Fake Lettings One", beeProfessionalCard: null, all: ["agencyOne", "bee"] },
  },
] satisfies Scenario[];

// Compared as JSON, keys sorted: the HTTP POCs send their results as JSON, so this is the equality they can keep.
function sortedJson(value: unknown) {
  return JSON.stringify(value, (_key, nested: unknown) =>
    nested !== null && typeof nested === "object" && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)))
      : nested
  );
}

async function playScenario(domain: RentalDomain, scenario: Scenario) {
  try {
    const actual = await scenario.play(domain);
    return {
      name: scenario.name,
      ok: sortedJson(actual) === sortedJson(scenario.expected),
      expected: scenario.expected,
      actual,
      error: null,
    } satisfies ScenarioResult;
  } catch (error) {
    return {
      name: scenario.name,
      ok: false,
      expected: scenario.expected,
      actual: null,
      error: error instanceof Error ? error.message : String(error),
    } satisfies ScenarioResult;
  }
}

export async function playScenarios(domain: RentalDomain, scenarios: Scenario[]) {
  const results: ScenarioResult[] = [];
  for (const scenario of scenarios) {
    results.push(await playScenario(domain, scenario));
  }
  return { ok: results.length > 0 && results.every((result) => result.ok), results };
}
