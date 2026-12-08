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

import { describe, expect, it } from "vitest";
import { TERMS } from "../fixtures/agency-terms";
import representationLinkSchema from "../../src/mynotary/schemas/representation-link-record.json";
import legalEntitySchema from "../../src/mynotary/schemas/legal-entity-record.json";
import operationSchema from "../../src/mynotary/schemas/letting-operation.json";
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

type Schema = { type?: string; questions: Array<{ id: string; type: string; choices?: string[] }> };

function index(s: unknown) {
  const m = new Map<string, { type: string; choices?: string[] }>();
  for (const q of (s as Schema).questions) {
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
    expect((legalEntitySchema as Schema).type).toBe(MYNOTARY_LEGAL_ENTITY_RECORD_TYPE);
    expect((legalEntitySchema as Schema).questions.length).toBe(146);
    for (const id of ["personne_morale_denomination", "siren", "representant_nom", "adresse", "email", "telephone"]) {
      expect(LEGAL_ENTITY.has(id)).toBe(true);
    }
  });
});

describe("(a) buildLegalEntityRecord on 6963", () => {
  const company = corporatePrincipalOfDeedHolder(KBIS_6963, HOLDER_6963)!;
  const record = buildLegalEntityRecord(company, {
    statuts: { objet: "L'acquisition et la gestion de biens immobiliers", dateStatuts: "2019-06-14" },
    contact: { email: "delphine@exemple.fr", telephone: "06 12 34 56 78" },
    representant: {
      prenoms: "DELPHINE, MAELA, MATHILDE",
      nom: "DE LA",
      sexe: "femme",
      email: "delphine@exemple.fr",
      telephone: "06 12 34 56 78",
    },
  });

  it("⚠⚠ every identifier exists at MyNotary and every list value is allowed", () => {
    expect(check(record, LEGAL_ENTITY, "personne morale")).toEqual([]);
  });

  it("carries the company as the Kbis describes it", () => {
    expect(record.personne_morale_denomination).toBe("SCI HDV");
    expect(record.personne_morale_forme_sociale).toBe("societe_sci");
    expect(record.personne_morale_forme_sociale_autre).toBeUndefined();
    expect(record.personne_morale_categorie_juridique).toBe("6541");
    expect(record.personne_morale_siren_disponible).toBe("oui");
    expect(record.siren).toBe("111222337");
    expect(record.siret).toBeUndefined();
    expect(record.personne_morale_numero_immatriculation_connu).toBe("oui");
    expect(record.personne_morale_immatriculation).toBe("111222337");
    expect(record.situation_rcs).toBe("immatricule");
    expect(record.personne_morale_pays_immatriculation).toBe("FR");
    expect(record.personne_morale_ville_rcs).toBe("Villeneuve-les-Essais");
    expect(record.adresse).toEqual({
      numero: "14",
      rue: "Rue des Lilas",
      codePostal: "99123",
      ville: "Villeneuve-les-Essais",
      pays: "France",
    });
    expect(record.personne_morale_capital).toBe(760);
    expect(record.personne_morale_objet_social).toBe("L'acquisition et la gestion de biens immobiliers");
    expect(record.personne_morale_date_statuts).toBe("2019-06-14");
  });

  it("carries the legal representative and their contact details", () => {
    expect(record.representant_civilite).toBe("femme");
    expect(record.representant_prenom).toBe("DELPHINE, MAELA, MATHILDE");
    expect(record.representant_nom).toBe("DE LA");
    expect(record.representant_qualite).toBe("representant_qualite_gerant");
    expect(record.representant_qualite_autre).toBeUndefined();
    expect(record.representant_email).toBe("delphine@exemple.fr");
    expect(record.representant_telephone).toBe("+33612345678");
    expect(record.email).toBe("delphine@exemple.fr");
    expect(record.telephone).toBe("+33612345678");
    // The other people of the Kbis, excluding the manager.
    expect(record.associes_liste).toBe("LE GUÉNNEC Sébastien (Associé indéfiniment responsable)");
  });

  it("sets neither the document list, nor the family nature, nor TRACFIN", () => {
    expect(record.fiche_renseignement_morale_pp_pieces).toBeUndefined();
    expect(record.personne_morale_familiale).toBeUndefined();
    expect(Object.keys(record).some((k) => /tracfin/i.test(k))).toBe(false);
  });

  it("without a number, asserts neither the registration nor the country", () => {
    const withoutNumber = corporatePrincipalOfDeedHolder({ ...KBIS_6963, siren: null }, { raisonSociale: "SCI HDV" })!;
    const f = buildLegalEntityRecord(withoutNumber, {});
    expect(f.siren).toBeUndefined();
    expect(f.situation_rcs).toBeUndefined();
    expect(f.personne_morale_pays_immatriculation).toBeUndefined();
    expect(f.personne_morale_siren_disponible).toBeUndefined();
    expect(check(f, LEGAL_ENTITY, "sans numéro")).toEqual([]);
  });

  it("a fourteen-digit SIRET gives the SIRET and the SIREN", () => {
    // A NIC whose Luhn key passes: the reader refuses a number that fails its
    // key (it is a wrong reading, never a doubtful company).
    const withSiret = corporatePrincipalOfDeedHolder({ ...KBIS_6963, siret: "111 222 337 00011" }, HOLDER_6963)!;
    const f = buildLegalEntityRecord(withSiret, {});
    expect(f.siret).toBe("11122233700011");
    expect(f.siren).toBe("111222337");
    expect(f.personne_morale_immatriculation).toBe("111222337");
  });

  it("a form outside the list goes as « autre » with its label, an unknown capacity too", () => {
    const other = corporatePrincipalOfDeedHolder(
      {
        ...KBIS_6963,
        formeJuridique: "Société en commandite simple",
        representants: [{ nom: "DUPONT Jean", qualite: "Administrateur unique" }],
      },
      HOLDER_6963
    )!;
    const f = buildLegalEntityRecord(other, { representant: { prenoms: "Jean", nom: "DUPONT", sexe: null } });
    expect(f.personne_morale_forme_sociale).toBe("autre");
    expect(f.personne_morale_forme_sociale_autre).toBe("Société en commandite simple");
    expect(f.personne_morale_categorie_juridique).toBeUndefined();
    expect(f.representant_qualite).toBe("representant_qualite_autre");
    expect(f.representant_qualite_autre).toBe("Administrateur unique");
    expect(f.representant_civilite).toBeUndefined();
    expect(check(f, LEGAL_ENTITY, "autre forme")).toEqual([]);
  });
});

describe("(b) legalFormCode", () => {
  it("recognises the forms of their list, and returns null otherwise", () => {
    expect(legalFormCode("Société civile immobilière")).toBe("societe_sci");
    expect(legalFormCode("SCI")).toBe("societe_sci");
    expect(legalFormCode("SASU")).toBe("societe_sasu");
    expect(legalFormCode("Société par actions simplifiée unipersonnelle")).toBe("societe_sasu");
    expect(legalFormCode("SAS")).toBe("societe_sas");
    expect(legalFormCode("Société par actions simplifiée")).toBe("societe_sas");
    expect(legalFormCode("SARL")).toBe("societe_sarl");
    expect(legalFormCode("EURL")).toBe("societe_sarl");
    expect(legalFormCode("Société à responsabilité limitée")).toBe("societe_sarl");
    expect(legalFormCode("SA")).toBe("societe_sa");
    expect(legalFormCode("Société anonyme")).toBe("societe_sa");
    expect(legalFormCode("Association loi 1901")).toBe("association");
    expect(legalFormCode("Commune")).toBe("commune");
    expect(legalFormCode("inconnue")).toBeNull();
    expect(legalFormCode("")).toBeNull();
    expect(legalFormCode(null)).toBeNull();
  });

  it("each returned code is a value of their list", () => {
    const choices = LEGAL_ENTITY.get("personne_morale_forme_sociale")?.choices ?? [];
    for (const legalForm of ["SCI", "SASU", "SAS", "SARL", "SA", "Association", "Commune"]) {
      expect(choices).toContain(legalFormCode(legalForm));
    }
  });
});

describe("(c) representativeCapacityCode", () => {
  it("the manager of 6963 and 6455, the chairman, and a partner (null)", () => {
    expect(representativeCapacityCode("Gérant - Associé indéfiniment responsable")).toBe("representant_qualite_gerant");
    expect(representativeCapacityCode("Gérante")).toBe("representant_qualite_gerant");
    expect(representativeCapacityCode("Président")).toBe("representant_qualite_president");
    expect(representativeCapacityCode("Président-directeur général")).toBe("representant_qualite_pdg");
    expect(representativeCapacityCode("PDG")).toBe("representant_qualite_pdg");
    expect(representativeCapacityCode("Directeur général")).toBe("representant_qualite_directeur");
    expect(representativeCapacityCode("Associé")).toBeNull();
    expect(representativeCapacityCode(null)).toBeNull();
  });

  it("each returned code is a value of their list", () => {
    const choices = LEGAL_ENTITY.get("representant_qualite")?.choices ?? [];
    for (const q of ["Gérant", "Président", "PDG", "Directeur général"]) {
      expect(choices).toContain(representativeCapacityCode(q));
    }
  });
});

describe("(d) shareCapitalAmount", () => {
  it("reads the notations found on Kbis extracts and deeds", () => {
    expect(shareCapitalAmount("760,00 Euros")).toBe(760);
    expect(shareCapitalAmount("1.200,00 €")).toBe(1200);
    expect(shareCapitalAmount("3 050")).toBe(3050);
    expect(shareCapitalAmount("3 050,00 Euros")).toBe(3050);
    // A deed may type « 1.200.00 € »: two dots, the last one for decimals.
    expect(shareCapitalAmount("1.200.00 €")).toBe(1200);
    expect(shareCapitalAmount("250 000 euros")).toBe(250000);
    expect(shareCapitalAmount("1200.50")).toBe(1200.5);
    expect(shareCapitalAmount("abc")).toBeNull();
    expect(shareCapitalAmount("")).toBeNull();
    expect(shareCapitalAmount(null)).toBeNull();
  });
});

describe("(e) corporatePrincipalOfDeedHolder: the ONLY reader, from a Kbis read", () => {
  it("returns the company of 6963 as the GP screen describes it", () => {
    const s = corporatePrincipalOfDeedHolder(KBIS_6963, HOLDER_6963)!;
    const line = (key: string) => s.lignes.find((l) => l.cle === key)!;
    expect(s.nom).toBe("SCI HDV");
    expect(line("immatriculation").valeur).toBe("SIREN 111 222 337");
    expect(line("greffe").valeur).toBe("Villeneuve-les-Essais");
    expect(line("forme").valeur).toBe("Société civile immobilière");
    expect(line("capital").valeur).toBe("760,00 Euros");
    expect(line("siege").valeur).toBe("14 Rue des Lilas 99123 Villeneuve-les-Essais");
    expect(s.gerant).toEqual({ nom: "DE LA Delphine, Maela, Mathilde", qualite: "Gérant - Associé indéfiniment responsable" });
    expect(s.representants).toHaveLength(2);
    expect(s.reserve).toBeNull();
  });

  it("without a Kbis, returns a company whose caveat says the Kbis was not read", () => {
    const s = corporatePrincipalOfDeedHolder(null, HOLDER_6963)!;
    expect(s.nom).toBe("SCI HDV");
    expect(s.gerant).toBeNull();
    expect(s.reserve).toMatch(/Kbis n'a pas été lu/);
  });

  it("without a Kbis or company name, returns null: nothing to describe", () => {
    expect(corporatePrincipalOfDeedHolder(null, {})).toBeNull();
  });
});

describe("(f) splitSurnameAndGivenNamesByCapitals", () => {
  it("« DE LA Delphine, Maela, Mathilde » -> surname DE LA, given names Delphine, Maela, Mathilde", () => {
    expect(splitSurnameAndGivenNamesByCapitals("DE LA Delphine, Maela, Mathilde")).toEqual({
      nom: "DE LA",
      prenoms: "Delphine, Maela, Mathilde",
    });
    expect(splitSurnameAndGivenNamesByCapitals("DURAND Paul")).toEqual({ nom: "DURAND", prenoms: "Paul" });
    expect(splitSurnameAndGivenNamesByCapitals("Amar HAMIDI")).toEqual({ nom: "HAMIDI", prenoms: "Amar" });
  });

  it("without distinctive capitals, everything in the surname, and no given name guessed", () => {
    expect(splitSurnameAndGivenNamesByCapitals("Delphine De La")).toEqual({ nom: "Delphine De La", prenoms: null });
    expect(splitSurnameAndGivenNamesByCapitals("DE LA DELPHINE")).toEqual({ nom: "DE LA DELPHINE", prenoms: null });
  });
});

describe("(g) the corporate principal's documents in the mandate answers", () => {
  it("sets pieces_personne_morale_bailleur, each value in the letting-operation.json list", () => {
    const r = buildMynotaryMandateAnswers(TERMS, null, null, null, null, null, null, {
      mandantPersonneMorale: { piecesDeposees: ["kbis", "statuts", "piece_identite", "kbis"] },
    });
    expect(r.pieces_personne_morale_bailleur).toEqual(["kbis", "statuts", "piece_identite"]);
    expect(check({ pieces_personne_morale_bailleur: r.pieces_personne_morale_bailleur }, OPERATION, "mandat")).toEqual([]);
    // And never `mandant_statut`: the box stays with the property manager (open question).
    expect(r.mandant_statut).toBeUndefined();
  });

  it("without a company, or without an uploaded document, nothing is set", () => {
    expect(
      buildMynotaryMandateAnswers(TERMS, null, null, null, null, null, null, null).pieces_personne_morale_bailleur
    ).toBeUndefined();
    expect(
      buildMynotaryMandateAnswers(TERMS, null, null, null, null, null, null, { mandantPersonneMorale: { piecesDeposees: [] } })
        .pieces_personne_morale_bailleur
    ).toBeUndefined();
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
    expect((representationLinkSchema as { type: string }).type).toBe(MYNOTARY_REPRESENTATION_DATA_RECORD_TYPE);
    expect((representationLinkSchema as Schema).questions.map((q) => q.id)).toEqual([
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

  it("each Kbis capacity gives a code of THIS list, distinct from the legal entity record's", () => {
    expect(representationLinkCapacityCode("Gérant - Associé indéfiniment responsable")).toBe("personne_morale_gerant");
    expect(representationLinkCapacityCode("Gérante")).toBe("personne_morale_gerant");
    expect(representationLinkCapacityCode("Président")).toBe("personne_morale_president");
    expect(representationLinkCapacityCode("Président-directeur général")).toBe("personne_morale_pdg");
    expect(representationLinkCapacityCode("Directeur général")).toBe("personne_morale_directeur_general");
    expect(representationLinkCapacityCode("Associé")).toBeNull();
    // The legal entity record codes are not the link's.
    expect(representativeCapacityCode("Gérant")).toBe("representant_qualite_gerant");
  });

  it("representationLinkAnswers: the code, or « autre » with the label; each value allowed", () => {
    expect(representationLinkAnswers("Gérant")).toEqual({ personne_morale_qualite_representant: "personne_morale_gerant" });
    const other = representationLinkAnswers("Associé indéfiniment responsable");
    expect(other).toEqual({
      personne_morale_qualite_representant: "personne_morale_autre",
      personne_morale_qualite_representant_autre: "Associé indéfiniment responsable",
    });
    expect(check(representationLinkAnswers("Gérant")!, LINK, "lien")).toEqual([]);
    expect(check(other!, LINK, "lien")).toEqual([]);
    expect(representationLinkAnswers(null)).toBeNull();
    expect(representationLinkAnswers("  ")).toBeNull();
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
    const questions = (representationLinkSchema as Schema).questions;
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
