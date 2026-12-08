import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { z } from "zod";

import { MYNOTARY_LINK_TYPE, CONTRACT_SCOPED_LINK_TYPES, isContractScopedLink } from "../../src/mynotary/mynotary-record-links";
import { MYNOTARY_DWELLING_RECORD_TYPE, MYNOTARY_NATURAL_PERSON_RECORD_TYPE } from "../../src/mynotary/mynotary-mandate-records";
import { MYNOTARY_LEGAL_ENTITY_RECORD_TYPE } from "../../src/mynotary/mynotary-legal-entity-record";

/**
 * THE LINKS EACH KIND OF RECORD MAY CARRY AT MYNOTARY, ported as it is from the journey's bench.
 *
 * MyNotary refuses (400) an association a kind of record does not carry, and since 21/09/2026 it DEMANDS a
 * `contractId` for the power of attorney and REFUSES one for every other kind. The list read that day is frozen in
 * `src/mynotary/schemas/record-link-types.json`, and this bench falls when a link the send uses disappears from the
 * record it leaves from, when `contractRequired` changes side, or when the list itself changes once the file is
 * frozen again. No real call: the truth is the frozen file.
 */

const ASSOCIATION = z.object({
  type: z.string(),
  label: z.string(),
  associatedRecordTypes: z.array(z.string()),
  max: z.number().optional(),
  contractRequired: z.boolean(),
});

const associations = z
  .object({
    releveLe: z.string(),
    serveur: z.string(),
    types: z.record(z.string(), z.array(ASSOCIATION)),
  })
  .parse(JSON.parse(readFileSync(new URL("../../src/mynotary/schemas/record-link-types.json", import.meta.url), "utf8")));

const TYPES = associations.types;
const associationsOf = (recordType: string) => {
  const list = TYPES[recordType];
  if (!list) throw new Error(`aucune association figée pour ${recordType}`);
  return list;
};

describe("the survey of 21/09/2026 is frozen word for word", () => {
  it("date and server of the survey", () => {
    expect(associations.releveLe).toBe("2026-09-21");
    expect(associations.serveur).toBe("api-preprod.mynotary.fr");
  });

  it("the surveyed bounds: one marriage, one agent per contract, one co-ownership per lot, 99 annex lots", () => {
    const naturalPerson = associationsOf(MYNOTARY_NATURAL_PERSON_RECORD_TYPE);
    expect(naturalPerson.find((a) => a.type === "MARIAGE")?.max).toBe(1);
    expect(naturalPerson.find((a) => a.type === "PROCURATION")?.max).toBe(1);
    expect(naturalPerson.find((a) => a.type === "PROCURATION")?.associatedRecordTypes).toEqual([
      MYNOTARY_NATURAL_PERSON_RECORD_TYPE,
    ]);
    expect(associationsOf(MYNOTARY_LEGAL_ENTITY_RECORD_TYPE).find((a) => a.type === "PROCURATION")?.max).toBe(1);
    expect(associationsOf(MYNOTARY_LEGAL_ENTITY_RECORD_TYPE).find((a) => a.type === "REPRESENTATION")?.max).toBe(99);
    const lot = associationsOf(MYNOTARY_DWELLING_RECORD_TYPE);
    expect(lot.find((a) => a.type === "COPROPRIETE")?.max).toBe(1);
    expect(lot.find((a) => a.type === "LOT_ANNEXE")?.max).toBe(99);
    // The types that attach nobody accept no record.
    for (const linkType of [
      "CELIBATAIRE",
      "AUCUN_REGIME_PROTECTION",
      "AUCUN_PROCURATION",
      "EMANCIPATION",
      "SAUVEGARDE_JUSTICE",
    ]) {
      expect(naturalPerson.find((a) => a.type === linkType)?.associatedRecordTypes).toEqual([]);
    }
  });
});

describe("contractRequired: only the power of attorney is declared for a contract", () => {
  it("at MyNotary, contractRequired is true for PROCURATION and AUCUN_PROCURATION, false for everything else", () => {
    for (const [recordType, list] of Object.entries(TYPES)) {
      for (const a of list) {
        const expected = a.type === "PROCURATION" || a.type === "AUCUN_PROCURATION";
        expect(a.contractRequired, `${recordType} · ${a.type}`).toBe(expected);
      }
    }
  });

  it("the domain's single reader says the same as their description", () => {
    for (const list of Object.values(TYPES)) {
      for (const a of list) {
        expect(isContractScopedLink(a.type), a.type).toBe(a.contractRequired);
      }
    }
    expect([...CONTRACT_SCOPED_LINK_TYPES].sort()).toEqual(["AUCUN_PROCURATION", "PROCURATION"]);
  });
});

describe("every link type the send uses exists on the record it leaves from", () => {
  it("no type of `MYNOTARY_LINK_TYPE` is unknown to all the surveyed records", () => {
    const all = new Set(Object.values(TYPES).flatMap((list) => list.map((a) => a.type)));
    for (const linkType of Object.values(MYNOTARY_LINK_TYPE)) expect(all, linkType).toContain(linkType);
  });
});
