/**
 * THE LINKS EACH RECORD TYPE CAN CARRY AT MYNOTARY: the safeguard.
 *
 * Same lesson as the question identifiers (28/07/2026): MyNotary rejects (400) an
 * association a record type does not carry, and since 21/09/2026 it REQUIRES a
 * `contractId` for the power of attorney and REJECTS it for any other type. The
 * list captured on 21/09/2026 (`GET /records/description`, preproduction,
 * the agency's organization) is frozen in `schemas-mynotary/associations.json`; this
 * bench fails:
 *   - if a link type the send uses (`LIEN`) no longer exists on their side on the
 *     record it starts from;
 *   - if `contractRequired` switches side (a per-contract link that no longer is,
 *     or the reverse): the single reader `LIENS_PAR_CONTRAT` must say the same as
 *     their description;
 *   - if the captured LIST changes (a type added or removed, a `max` changed) when
 *     the file is frozen again: the bench freezes the 21/09 lists word for word,
 *     so a change at MyNotary shows here and not at the notary.
 *
 * No real call: the truth comes from the frozen file, rebuilt by
 * `scratchpad/mynotary/figer-associations-2109.js` from the day's captures.
 */

import { describe, expect, it } from "vitest";
import associations from "../../src/mynotary/schemas/record-link-types.json";
import { MYNOTARY_LINK_TYPE, CONTRACT_SCOPED_LINK_TYPES, isContractScopedLink } from "../../src/mynotary/mynotary-record-links";
import { MYNOTARY_DWELLING_RECORD_TYPE, MYNOTARY_NATURAL_PERSON_RECORD_TYPE } from "../../src/mynotary/mynotary-mandate-records";
import { MYNOTARY_LEGAL_ENTITY_RECORD_TYPE } from "../../src/mynotary/mynotary-legal-entity-record";

type Association = {
  type: string;
  label: string;
  associatedRecordTypes: string[];
  max?: number;
  contractRequired: boolean;
};

const TYPES = associations.types as Record<string, Association[]>;
const associationsOf = (recordType: string) => {
  const list = TYPES[recordType];
  if (!list) throw new Error(`aucune association figée pour ${recordType}`);
  return list;
};
const types = (recordType: string) => associationsOf(recordType).map((a) => a.type);

describe("the 21/09/2026 capture is frozen word for word", () => {
  it("capture date and server", () => {
    expect(associations.releveLe).toBe("2026-09-21");
    expect(associations.serveur).toBe("api-preprod.mynotary.fr");
  });

  it("a natural person carries exactly the 15 captured links, in this order", () => {
    expect(types(MYNOTARY_NATURAL_PERSON_RECORD_TYPE)).toEqual([
      "CELIBATAIRE",
      "DIVORCE",
      "MARIAGE",
      "PACS",
      "VEUVAGE",
      "AUCUN_REGIME_PROTECTION",
      "CURATELLE",
      "EMANCIPATION",
      "HABILITATION_FAMILIALE",
      "MANDAT_PROTECTION_FUTURE",
      "MINORITE",
      "SAUVEGARDE_JUSTICE",
      "TUTELLE",
      "AUCUN_PROCURATION",
      "PROCURATION",
    ]);
  });

  it("a legal entity carries exactly REPRESENTATION, AUCUN_PROCURATION and PROCURATION", () => {
    expect(types(MYNOTARY_LEGAL_ENTITY_RECORD_TYPE)).toEqual(["REPRESENTATION", "AUCUN_PROCURATION", "PROCURATION"]);
  });

  it("a dwelling lot carries exactly AUCUN_LOT_ANNEXE, LOT_ANNEXE and COPROPRIETE", () => {
    expect(types(MYNOTARY_DWELLING_RECORD_TYPE)).toEqual(["AUCUN_LOT_ANNEXE", "LOT_ANNEXE", "COPROPRIETE"]);
    expect(types("RECORD__BIEN__LOT_HORS_HABITATION")).toEqual(["AUCUN_LOT_ANNEXE", "LOT_ANNEXE", "COPROPRIETE"]);
    expect(types("RECORD__STRUCTURE__COPROPRIETE")).toEqual(["COPROPRIETE"]);
  });

  it("the captured bounds: one marriage, one agent per contract, one co-ownership per lot, 99 annex lots", () => {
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
    // Types that attach nobody accept no record.
    for (const t of ["CELIBATAIRE", "AUCUN_REGIME_PROTECTION", "AUCUN_PROCURATION", "EMANCIPATION", "SAUVEGARDE_JUSTICE"]) {
      expect(naturalPerson.find((a) => a.type === t)?.associatedRecordTypes).toEqual([]);
    }
  });
});

describe("contractRequired: only the power of attorney is declared per contract", () => {
  it("at MyNotary, contractRequired is true for PROCURATION and AUCUN_PROCURATION, false for everything else", () => {
    for (const [recordType, list] of Object.entries(TYPES)) {
      for (const a of list) {
        const expected = a.type === "PROCURATION" || a.type === "AUCUN_PROCURATION";
        expect(a.contractRequired, `${recordType} · ${a.type}`).toBe(expected);
      }
    }
  });

  it("the single domain reader says the same as their description", () => {
    for (const list of Object.values(TYPES)) {
      for (const a of list) {
        expect(isContractScopedLink(a.type), a.type).toBe(a.contractRequired);
      }
    }
    expect([...CONTRACT_SCOPED_LINK_TYPES].sort()).toEqual(["AUCUN_PROCURATION", "PROCURATION"]);
  });
});

describe("every link type the send uses exists on the record it starts from", () => {
  it("natural person links: single, marriage, capable, no power of attorney", () => {
    const naturalPerson = types(MYNOTARY_NATURAL_PERSON_RECORD_TYPE);
    for (const t of [
      MYNOTARY_LINK_TYPE.CELIBATAIRE,
      MYNOTARY_LINK_TYPE.MARIAGE,
      MYNOTARY_LINK_TYPE.CAPABLE,
      MYNOTARY_LINK_TYPE.AUCUN_PROCURATION,
      MYNOTARY_LINK_TYPE.PROCURATION,
    ]) {
      expect(naturalPerson, t).toContain(t);
    }
  });

  it("legal entity links: representation, no power of attorney", () => {
    const legalEntity = types(MYNOTARY_LEGAL_ENTITY_RECORD_TYPE);
    for (const t of [MYNOTARY_LINK_TYPE.REPRESENTATION, MYNOTARY_LINK_TYPE.AUCUN_PROCURATION, MYNOTARY_LINK_TYPE.PROCURATION]) {
      expect(legalEntity, t).toContain(t);
    }
    // A company has neither marital status nor legal capacity to declare.
    expect(legalEntity).not.toContain(MYNOTARY_LINK_TYPE.MARIAGE);
    expect(legalEntity).not.toContain(MYNOTARY_LINK_TYPE.CAPABLE);
  });

  it("lot links: annex lot, no annex lot, co-ownership", () => {
    const lot = types(MYNOTARY_DWELLING_RECORD_TYPE);
    for (const t of [MYNOTARY_LINK_TYPE.LOT_ANNEXE, MYNOTARY_LINK_TYPE.AUCUN_LOT_ANNEXE, MYNOTARY_LINK_TYPE.COPROPRIETE]) {
      expect(lot, t).toContain(t);
    }
    // A lot carries no power of attorney: only principals declare one.
    expect(lot).not.toContain(MYNOTARY_LINK_TYPE.AUCUN_PROCURATION);
  });

  it("no `LIEN` type is unknown to every captured record", () => {
    const all = new Set(Object.values(TYPES).flatMap((l) => l.map((a) => a.type)));
    for (const t of Object.values(MYNOTARY_LINK_TYPE)) expect(all, t).toContain(t);
  });
});
