/**
 * THE LEGAL ENTITY RECORD: identifier safeguard, and the translations.
 *
 * Same founding incident as `mynotary-mandate-records.test.ts` (28/07/2026):
 * MyNotary silently ignores an unknown identifier. Every identifier set by
 * `buildLegalEntityRecord` must exist in `mynotary/schemas/legal-entity-record.json`
 * (recorded on 15/09/2026 with organizationId, 146 flattened questions), and
 * every list value must be allowed.
 *
 * ⚠ The fixture has the shape of the Kbis reading of file 6963 (SCI HDV),
 * with fictitious values.
 */

import { describe, it, expect } from "vitest";
import { TERMS } from "../fixtures/agency-terms";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  REPRESENTATION_LINK_QUESTION_LABELS,
  REPRESENTATION_LINK_QUESTIONS,
  MYNOTARY_REPRESENTATION_DATA_RECORD_TYPE,
  MYNOTARY_LEGAL_ENTITY_RECORD_TYPE,
  shareCapitalAmount,
  legalFormCode,
  representationLinkCapacityCode,
  representativeCapacityCode,
  buildLegalEntityRecord,
  representationLinkAnswers,
} from "../../src/mynotary/mynotary-legal-entity-record";
import { corporatePrincipalOfDeedHolder } from "../../src/mandate/corporate-principal";
import {
  buildMynotaryMandateAnswers,
  splitSurnameAndGivenNamesByCapitals,
  clearableThroughMynotaryApi,
} from "../../src/mynotary/mynotary-mandate-records";
import type { ExtractedKbis } from "../../src/documents/extracted-document-types";

// The schema is a data file, read and validated rather than imported: the
// base does not compile JSON as a module, and a catalogue with an unexpected
// shape must show up here, not stay silent.
const SCHEMA_CATALOGUE = z.object({
  type: z.string().optional(),
  questions: z.array(z.object({ id: z.string(), type: z.string(), choices: z.array(z.string()).optional() })),
});

type Schema = z.infer<typeof SCHEMA_CATALOGUE>;

const readSchema = (fileName: string) =>
  SCHEMA_CATALOGUE.parse(JSON.parse(readFileSync(new URL(`../../src/mynotary/schemas/${fileName}`, import.meta.url), "utf8")));

const representationLinkSchema = readSchema("representation-link-record.json");
const legalEntitySchema = readSchema("legal-entity-record.json");
const operationSchema = readSchema("letting-operation.json");

function index(s: Schema) {
  const m = new Map<string, { type: string; choices?: string[] }>();
  for (const q of s.questions) {
    if (!m.has(q.id)) m.set(q.id, { type: q.type, choices: q.choices });
  }
  return m;
}

const LEGAL_ENTITY = index(legalEntitySchema);
const OPERATION = index(operationSchema);

/** Existence + membership of the allowed choices (one value, or each value of an array). */
function check(answers: Record<string, unknown>, schema: typeof LEGAL_ENTITY, where: string) {
  const problems: string[] = [];
  for (const [id, value] of Object.entries(answers)) {
    const def = schema.get(id);
    if (!def) {
      problems.push(`${where} · « ${id} » n'existe pas chez MyNotary`);
      continue;
    }
    const values = Array.isArray(value) ? value : [value];
    for (const v of values) {
      if (def.choices?.length && typeof v === "string" && !def.choices.includes(v)) {
        problems.push(`${where} · « ${id} » = « ${v} » hors des choix autorisés (${def.choices.join(", ")})`);
      }
    }
  }
  return problems;
}

/** The Kbis of 6963, in the shape the reading returns it (fictitious values). */
const KBIS_6963: ExtractedKbis = {
  siren: "111222337",
  siret: "",
  raisonSociale: "SCI HDV",
  formeJuridique: "Société civile immobilière",
  capital: "760,00 Euros",
  siege: "14 Rue des Lilas 99123 Villeneuve-les-Essais",
  greffe: "Villeneuve-les-Essais",
  numeroGestion: "2019D01234",
  dateExtrait: null,
  representants: [
    { nom: "DE LA Delphine, Maela, Mathilde", qualite: "Gérant - Associé indéfiniment responsable" },
    { nom: "LE GUÉNNEC Sébastien", qualite: "Associé indéfiniment responsable" },
  ],
};

const HOLDER_6963 = { raisonSociale: "SCI HDV" };

describe("the frozen schema of the legal entity record", () => {
  it("is MyNotary's, recorded with organizationId", () => {
    expect(legalEntitySchema.type).toBe(MYNOTARY_LEGAL_ENTITY_RECORD_TYPE);
    expect(legalEntitySchema.questions.length).toBe(146);
    for (const id of ["personne_morale_denomination", "siren", "representant_nom", "adresse", "email", "telephone"]) {
      expect(LEGAL_ENTITY.has(id)).toBe(true);
    }
  });
});

/**
 * (h) THE REPRESENTATION LINK DATA RECORD, which MyNotary returns with the
 * link (measured in the real trial of 15/09/2026: 5 questions, including the
 * representative's capacity). The service writes there the capacity read on
 * the Kbis; its codes are NOT those of the legal entity record, and the
 * schema is frozen in `mynotary/schemas/representation-link-record.json`.
 */
describe("(h) the representative's capacity on the REPRESENTATION link data record", () => {
  const LINK = index(representationLinkSchema);

  it("the frozen schema is MyNotary's: the type, its 5 questions, its 5 capacity codes", () => {
    expect(representationLinkSchema.type).toBe(MYNOTARY_REPRESENTATION_DATA_RECORD_TYPE);
    expect(representationLinkSchema.questions.map((q) => q.id)).toEqual([
      "personne_morale_qualite_representant",
      "personne_morale_qualite_representant_autre",
      "personne_morale_mode_designation_representant",
      "personne_morale_representant_duree",
      "personne_morale_representant_date",
    ]);
    expect(LINK.get("personne_morale_qualite_representant")?.choices).toEqual([
      "personne_morale_gerant",
      "personne_morale_president",
      "personne_morale_directeur_general",
      "personne_morale_pdg",
      "personne_morale_autre",
    ]);
  });

  it("⚠⚠ REPRESENTATION_LINK_QUESTIONS names the five questions of the schema, with the format of their type (seventh round)", () => {
    const EXPECTED_FORMAT: Record<string, string> = {
      TEXT: "texte",
      SELECT: "choix",
      "SELECT-BINARY": "choix",
      DATE: "date",
      COUNTRY: "pays",
      YEAR: "annee",
    };
    const questions = representationLinkSchema.questions;
    expect(REPRESENTATION_LINK_QUESTIONS.map((q) => q.id)).toEqual(questions.map((q) => q.id));
    for (const q of REPRESENTATION_LINK_QUESTIONS) {
      const type = questions.find((s) => s.id === q.id)!.type;
      expect(EXPECTED_FORMAT[type], `${q.id} est de type ${type}`).toBe(q.forme);
    }
    // A single list, two readings: the labels derive from it.
    expect(Object.keys(REPRESENTATION_LINK_QUESTION_LABELS)).toEqual(REPRESENTATION_LINK_QUESTIONS.map((q) => q.id));
    // Only the texts (« autre », term) can be cleared through their API; the
    // capacity, the appointment method (choice) and the appointment date cannot.
    expect(REPRESENTATION_LINK_QUESTIONS.filter((q) => clearableThroughMynotaryApi(q.forme)).map((q) => q.id)).toEqual([
      "personne_morale_qualite_representant_autre",
      "personne_morale_representant_duree",
    ]);
  });
});
