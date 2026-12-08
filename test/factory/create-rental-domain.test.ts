import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as library from "../../src/index";
import { createRentalDomain } from "../../src/index";
import type { AgencyInfo, AgencyKey } from "../../src/index";
import { TERMS } from "../fixtures/agency-terms";

const SRC = fileURLToPath(new URL("../../src", import.meta.url));

// The contract: one service per folder of src, named after the folder.
const SERVICE_OF_FOLDER: Record<string, string> = {
  diagnostics: "diagnostics",
  documents: "documents",
  equipment: "equipment",
  fees: "fees",
  geo: "geo",
  gp1: "gp1",
  identity: "identity",
  lease: "lease",
  mandate: "mandate",
  mynotary: "myNotary",
  "owner-file": "ownerFile",
  property: "property",
  rent: "rent",
  shared: "shared",
  "title-deed": "titleDeed",
};

const SCHEMA_NAMES = [
  "annexLotRecord",
  "condominiumRecord",
  "dwellingRecord",
  "legalEntityRecord",
  "lettingOperation",
  "marriageLinkRecord",
  "naturalPersonRecord",
  "recordLinkTypes",
  "representationLinkRecord",
];

const FAKE_AGENCIES: Record<AgencyKey, AgencyInfo> = {
  agencyOne: {
    name: "Fake Lettings One",
    professionalCard: "CPI 0000 0000 000 000 001",
    financialGuarantor: "Fake Guarantee Fund",
    financialGuaranteeAmount: "100 000 EUR",
    liabilityInsurer: "Fake Insurer",
    address: "1 rue de l'Exemple",
    postalCode: "00001",
    city: "Exampleville",
    phone: "00 00 00 00 01",
    website: null,
  },
  agencyTwo: {
    name: "Fake Lettings Two",
    professionalCard: null,
    financialGuarantor: null,
    financialGuaranteeAmount: null,
    liabilityInsurer: "Fake Insurer",
    address: "2 rue de l'Exemple",
    postalCode: "00002",
    city: "Exampleville",
    phone: null,
    website: null,
  },
};

// The ICAO 9303 specimen passport: a fictional holder of the fictional state of Utopia.
const SPECIMEN_MRZ = "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10";

function entriesOf(value: unknown) {
  const entries: [string, unknown][] = value !== null && typeof value === "object" ? Object.entries(value) : [];
  return entries;
}

function folders() {
  return readdirSync(SRC, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== "agencies")
    .map((entry) => entry.name)
    .sort();
}

function modulesOf(folder: string) {
  return readdirSync(join(SRC, folder))
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".d.ts") && !file.endsWith(".test.ts"))
    .sort();
}

async function namespaceOf(folder: string, file: string) {
  const namespace: unknown = await import(join(SRC, folder, file));
  return entriesOf(namespace);
}

function isDeeplyFrozen(root: unknown) {
  const pending = [root];
  while (pending.length > 0) {
    const value = pending.pop();
    if (value !== null && typeof value === "object") {
      if (!Object.isFrozen(value)) {
        return false;
      }
      pending.push(...entriesOf(value).map(([, nested]) => nested));
    }
  }
  return true;
}

// The rules bound to the agency's terms, and the values the service takes from them.
const BOUND_TO_AGENCY_TERMS = new Set([
  "agencyLettingFees",
  "agencyLettingFeesFromGp1",
  "worksSpendingCap",
  "fieldsForManagerValidation",
  "gp1MandateConditions",
  "gp1MyNotaryOverrides",
  "groupInsuranceContractFor",
  "translateMandateConditions",
  "mandateConditionsForFile",
  "splitManagementFees",
  "vacancyCoverSurcharge",
  "buildMynotaryMandateAnswers",
  "submissionMandateAnswers",
]);
const FROM_AGENCY_TERMS: Record<string, string[]> = {
  mandate: ["MANDATE_TEXTS_TO_COPY_MANUALLY"],
  ownerFile: [
    "LOCARECOURS_INFO_TEXT",
    "PNO_INFO_TEXT",
    "GLI_INFO_TEXT",
    "RENTAL_VACANCY_INFO_TEXT",
    "SITTING_TENANT_GLI_INFO_TEXT",
  ],
};

const domain = createRentalDomain({ agencies: FAKE_AGENCIES, agencyTerms: TERMS });
const services: Record<string, unknown> = domain;

describe("createRentalDomain", () => {
  it("returns one service per folder of src, named after the folder, plus the agencies", () => {
    expect(folders()).toEqual(Object.keys(SERVICE_OF_FOLDER).sort());
    expect(Object.keys(domain).sort()).toEqual([...Object.values(SERVICE_OF_FOLDER), "agencies"].sort());
  });

  for (const [folder, serviceName] of Object.entries(SERVICE_OF_FOLDER)) {
    it(`${serviceName} holds every value export of the modules of src/${folder}, and nothing else`, async () => {
      const members = new Map(entriesOf(services[serviceName]));
      const expectedNames = [...(serviceName === "myNotary" ? ["schemas"] : []), ...(FROM_AGENCY_TERMS[serviceName] ?? [])];
      for (const file of modulesOf(folder)) {
        for (const [name, value] of await namespaceOf(folder, file)) {
          if (BOUND_TO_AGENCY_TERMS.has(name)) {
            expect(typeof members.get(name), `${folder}/${file}: ${name}`).toBe("function");
          } else {
            expect(members.get(name), `${folder}/${file}: ${name}`).toBe(value);
          }
          expectedNames.push(name);
        }
      }
      expect(new Set(expectedNames).size, `a name exported twice in src/${folder}`).toBe(expectedNames.length);
      expect([...members.keys()].sort()).toEqual(expectedNames.sort());
    });
  }

  it("keeps the functions working once destructured", () => {
    const { readMrzName, mrzConfirmedExpiryDate } = domain.identity;
    const { lettingFeeCapsForZone, feeCapZoneFromTightMarketCategory } = domain.fees;
    const { tightMarketZoneCategory } = domain.geo;
    const { buildCondominiumRecord } = domain.myNotary;
    const { computeOwnerFileCompleteness } = domain.ownerFile;

    expect(readMrzName(SPECIMEN_MRZ)?.format).toBe("TD3");
    expect(readMrzName(SPECIMEN_MRZ)).toEqual(domain.identity.readMrzName(SPECIMEN_MRZ));
    expect(mrzConfirmedExpiryDate(SPECIMEN_MRZ)).toBe("2012-04-15");
    expect(tightMarketZoneCategory("Lyon", "69003")).toBe(1);
    expect(tightMarketZoneCategory("Exampleville", "00001")).toBe(0);
    const zone = feeCapZoneFromTightMarketCategory(1).zone;
    expect(zone).toBe("tendue");
    expect(lettingFeeCapsForZone(zone, "2026-03-01")).toEqual(domain.fees.lettingFeeCapsForZone("tendue", "2026-03-01"));
    expect(buildCondominiumRecord({ nom: "RESIDENCE DES EXEMPLES" })).toEqual(
      domain.myNotary.buildCondominiumRecord({ nom: "RESIDENCE DES EXEMPLES" })
    );
    expect(computeOwnerFileCompleteness({}, true, { mandants: ["Jeanne Exemple"] })).toEqual(
      domain.ownerFile.computeOwnerFileCompleteness({}, true, { mandants: ["Jeanne Exemple"] })
    );
  });

  it("answers the configured agencies through get and all, destructured or not", () => {
    const { get, all } = domain.agencies;
    expect(get("agencyOne")).toEqual({ ...FAKE_AGENCIES.agencyOne, key: "agencyOne" });
    expect(get("agencyTwo")?.name).toBe("Fake Lettings Two");
    expect(all().map((agency) => agency.key)).toEqual(["agencyOne", "agencyTwo"]);
    expect(all()[0]).toBe(get("agencyOne"));
    expect(Object.isFrozen(all())).toBe(true);
    expect(Object.isFrozen(get("agencyOne"))).toBe(true);
  });

  it("knows only the agencies the application configured", () => {
    const onlyOne = createRentalDomain({ agencies: { agencyTwo: FAKE_AGENCIES.agencyTwo } });
    expect(onlyOne.agencies.get("agencyOne")).toBeNull();
    expect(onlyOne.agencies.all().map((agency) => agency.key)).toEqual(["agencyTwo"]);
  });

  it("copies the agencies it is given: a later change of the application object does not reach the domain", () => {
    const agencies = { agencyOne: { ...FAKE_AGENCIES.agencyOne } };
    const copied = createRentalDomain({ agencies });
    agencies.agencyOne.name = "Changed afterwards";
    expect(copied.agencies.get("agencyOne")?.name).toBe("Fake Lettings One");
  });

  it("holds the nine MyNotary schemas, equal to their JSON files and read-only", () => {
    const { schemas } = domain.myNotary;
    const schemaByName = new Map(entriesOf(schemas));
    expect([...schemaByName.keys()].sort()).toEqual(SCHEMA_NAMES);
    const files = readdirSync(join(SRC, "mynotary/schemas"));
    expect(files).toHaveLength(SCHEMA_NAMES.length);
    for (const file of files) {
      const name = file.replace(/\.json$/, "").replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
      const parsed: unknown = JSON.parse(readFileSync(join(SRC, "mynotary/schemas", file), "utf8"));
      expect(schemaByName.get(name), file).toEqual(parsed);
    }
    expect(isDeeplyFrozen(schemas)).toBe(true);
    expect(Reflect.set(schemas.condominiumRecord, "type", "CHANGED")).toBe(false);
    expect(schemas.condominiumRecord.type).toBe(domain.myNotary.MYNOTARY_CONDOMINIUM_RECORD_TYPE);
  });

  it("binds the rules to the agency's terms: the application calls them without passing them", () => {
    const { groupInsuranceContractFor, mandateConditionsForFile, MANDATE_TEXTS_TO_COPY_MANUALLY } = domain.mandate;
    expect(groupInsuranceContractFor(true)).toBe(TERMS.groupInsuranceContracts.gliVacance);
    expect(groupInsuranceContractFor(false)).toBe(TERMS.groupInsuranceContracts.gli);
    expect(mandateConditionsForFile(true).map((c) => c.cle)).toEqual(TERMS.defaultMandateConditions.map((c) => c.cle));
    expect(MANDATE_TEXTS_TO_COPY_MANUALLY).toBe(TERMS.mandateTextsToCopyManually);
    expect(domain.fees.vacancyCoverSurcharge()).toBe(2.3);
    expect(domain.mandate.worksSpendingCap(null)).toEqual({ montant: TERMS.worksSpendingCap.floorInclTax, auPlancher: true });
    expect(domain.ownerFile.PNO_INFO_TEXT).toBe(TERMS.infoTexts.pno);
  });

  it("without agency terms, a rule that needs them throws and says so, the texts they feed are empty", () => {
    const withoutTerms = createRentalDomain();
    expect(() => withoutTerms.mandate.groupInsuranceContractFor(true)).toThrow(
      "groupInsuranceContractFor needs the agency terms: pass them to createRentalDomain({ agencyTerms })."
    );
    expect(() => withoutTerms.myNotary.submissionMandateAnswers(null, null, null, null, null)).toThrow("agencyTerms");
    expect(withoutTerms.mandate.MANDATE_TEXTS_TO_COPY_MANUALLY).toEqual([]);
    expect(withoutTerms.ownerFile.GLI_INFO_TEXT).toBe("");
    // The rules that do not use the terms keep working.
    expect(withoutTerms.identity.readMrzName(SPECIMEN_MRZ)?.format).toBe("TD3");
  });

  it("is frozen, and so is every service", () => {
    expect(Object.isFrozen(domain)).toBe(true);
    for (const [name, service] of Object.entries(services)) {
      expect(Object.isFrozen(service), name).toBe(true);
    }
    expect(Reflect.set(domain, "fees", {})).toBe(false);
    expect(Reflect.set(domain.fees, "lettingFeeCapsForZone", () => null)).toBe(false);
    expect(Reflect.deleteProperty(domain.identity, "readMrzName")).toBe(false);
  });

  it("needs no config", () => {
    const bare = createRentalDomain();
    expect(bare.agencies.all()).toEqual([]);
    expect(bare.agencies.get("agencyTwo")).toBeNull();
    expect(bare.geo.tightMarketZoneCategory("Lyon", "69003")).toBe(1);
    expect(Object.keys(bare).sort()).toEqual(Object.keys(domain).sort());
  });

  it("exports the factory as its only value", () => {
    expect(Object.keys(library)).toEqual(["createRentalDomain"]);
  });

  it("never reads the environment", () => {
    const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts"));
    const readers = sources.filter((file) => readFileSync(join(SRC, file), "utf8").includes("process.env"));
    expect(readers).toEqual([]);
  });
});
