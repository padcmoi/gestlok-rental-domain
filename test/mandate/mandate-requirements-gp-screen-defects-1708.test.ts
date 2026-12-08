/**
 * THE DEFECTS THE AGENCY SPOTTED ON THE GP MODULE SCREEN, FILE 6273
 * (17 and 18 August 2026).
 *
 * ⚠ THE SHAPES IN THIS FILE ARE COPIED FROM THE FILE'S KEPT READINGS (the
 * deed, the syndic's charges statement); the values in them are fictitious.
 * An imagined test set would confirm what we already believe; this one
 * reproduces what the agency actually had in front of it.
 */

import { describe, expect, it } from "vitest";
import { MANDATE_REQUIREMENTS, valuesReadForMandateRequirement } from "../../src/mandate/mandate-requirements";
import { applyManagerArbitrationsToDecisions, assembleMandate } from "../../src/mandate/mandate-assembly";
import { lotKey } from "../../src/mynotary/mynotary-lot-records";
import { registerDocumentReading, type DocumentKind } from "../../src/documents/document-reading-registry";

function documentReading(
  documentId: string,
  gedLabel: string,
  fileName: string,
  nature: DocumentKind,
  fields: Record<string, unknown>
) {
  return { documentId, libelleGed: gedLabel, nomFichier: fileName, nature, champs: fields, luLe: "2026-08-16T08:00:00.000Z" };
}

const LOTS_6273 = [
  {
    num: "14",
    nature: "appartement",
    description:
      "Dans le Bâtiment A - escalier 1, un appartement de trois pièces, portant le numéro 12 au plan, comprenant : une entrée, une cuisine, un séjour, deux chambres, une salle d'eau, un W.C, un cellier. Et les cent douze /dix millièmes (112 /10000 èmes) des parties communes générales.",
  },
  {
    num: "27",
    nature: "garage",
    description:
      "Dans le bâtiment A, escalier 1, au premier sous-sol un garage portant le numéro 7 au plan. Et les dix-huit /dix millièmes (18 /10000 èmes) des parties communes générales.",
  },
];

const DEED_6273 = {
  typeReel: "acte",
  acte: {
    adresse: "7 B Rue des Lilas",
    // ⚠ THE ADDRESS COMPLEMENT, the one displayed instead of the
    // description.
    complement: "Bâtiment A",
    cp: "38000",
    ville: "GRENOBLE",
    pieces: 3,
    copropriete: true,
    coproprieteNom: "LE BELVEDERE",
    lots: LOTS_6273,
    natureDetention: "physique",
  },
  acteComplements: {
    syndic: "CABINET DES ACACIAS, 3 Rue des Acacias, 38000 GRENOBLE (Isère)",
  },
};

const CHARGES_6273 = {
  typeReel: "charges",
  charges: {
    syndic: {
      nom: "cabinet des acacias",
      adresse: "3 rue des Acacias, 38000 GRENOBLE",
      telephone: "04-65-71-1203",
      email: "syndic@cabinet-des-acacias.example",
    },
    lignes: [{ label: "CHARGES GENERALES", lot: "Lot n° 0014", tantiemes: "130/10000", mensuel: 27.85 }],
    totalRecuperableAnnuel: 702.65,
  },
};

/** ⚠ THE DEED IS REGISTERED FIRST, as in the real reading plan. */
function registry6273() {
  let r = registerDocumentReading({}, documentReading("d-acte", "Titre propriete", "titre_propriete.pdf", "acte", DEED_6273));
  r = registerDocumentReading(
    r,
    documentReading("d-charges", "Dernier decompte charges", "decompte_charges.pdf", "charges", CHARGES_6273)
  );
  return r;
}

/* ═══════════════════════════════════════════════════════════════════════ */

describe("the lot description, which displayed the ADDRESS complement", () => {
  it("composes the dwelling first, then each annex identified by its lot", () => {
    const first = valuesReadForMandateRequirement("designationLots", registry6273())[0];
    expect(first.valeur).toContain("Lot n° 14");
    expect(first.valeur).toContain("Lot n° 27");
    // The flat BEFORE the garage: it is the subject of the lease.
    expect(first.valeur.indexOf("Lot n° 14")).toBeLessThan(first.valeur.indexOf("Lot n° 27"));
    expect(first.valeur).toContain("un appartement de trois pièces");
    expect(first.valeur).toContain("un garage portant le numéro 7 au plan");
  });

  it("no longer displays « Bâtiment A » as the description", () => {
    // ⚠ It is `acte.complement`, the ADDRESS complement. It was displayed under
    // the label « Désignation du logement et des annexes ».
    const views = valuesReadForMandateRequirement("designationLots", registry6273()).map((v) => v.valeur);
    expect(views).not.toContain("Bâtiment A");
  });

  it("does not cut the description at 160 characters: the annex survives", () => {
    const first = valuesReadForMandateRequirement("designationLots", registry6273())[0];
    expect(first.valeur.length).toBeGreaterThan(200);
    expect(first.valeur).not.toMatch(/…$/);
  });

  it("removes from the text the lots the manager unchecked", () => {
    const excluded = [lotKey(LOTS_6273[1], 1)];
    const first = valuesReadForMandateRequirement("designationLots", registry6273(), { lotsExclus: excluded })[0];
    expect(first.valeur).toContain("Lot n° 14");
    expect(first.valeur).not.toContain("Lot n° 27");
  });

  it("an arbitrated description never overwrites the lot numbers", () => {
    // ⚠⚠ The READING paths of this requirement target `acte.lots.num`: writing
    // an arbitrated description there would replace the number of EACH lot with the
    // whole sentence - same damage as the shares, which redescribed all the
    // lots as a fraction. So the value goes to `nonPlacees`, and the screen
    // announces it instead of silently damaging the deed.
    const registry = registry6273();
    const a = assembleMandate({
      registre: registry,
      valeursGp1: {},
      choix: {},
      saisies: { designationLots: "Un appartement et son garage" },
      valeursLues: (key) => valuesReadForMandateRequirement(key, registry),
      besoins: MANDATE_REQUIREMENTS.filter((b) => b.cle === "designationLots"),
    });
    const lots = (a.extraction.acte as { lots: Array<{ num: string }> }).lots;
    expect(lots.map((l) => l.num)).toEqual(["14", "27"]);
    expect(a.nonPlacees.map((r) => r.cle)).toEqual(["designationLots"]);
  });

  it("does not show the lot numbers alone next to the description", () => {
    // They are part of the composition: also offering them separately
    // would give three competing answers to a single question.
    const views = valuesReadForMandateRequirement("designationLots", registry6273()).map((v) => v.valeur);
    expect(views).not.toContain("14");
    expect(views).not.toContain("27");
  });
});

describe("the authoritative source comes FIRST, not only in pre-checking", () => {
  it("puts the charges statement before the deed for the syndic", () => {
    // ⚠ The agency's finding of 17/08/2026: « depuis l'achat le syndic a pu
    // changer ». The statement is yearly, the deed is several years old. The precedence
    // existed for pre-checking; the ORDER, however, put the deed on top
    // because it is the first document read.
    const views = valuesReadForMandateRequirement("syndic", registry6273());
    expect(views.length).toBeGreaterThan(1);
    expect(views[0].nature).toBe("charges");
    expect(views.some((v) => v.nature === "acte")).toBe(true);
  });

  it("loses no value when reordering them", () => {
    const views = valuesReadForMandateRequirement("syndic", registry6273());
    expect(views.map((v) => v.valeur)).toContain("cabinet des acacias");
    expect(views.some((v) => v.valeur.includes("3 Rue des Acacias"))).toBe(true);
  });

  it("leaves the reading order intact where no document is authoritative", () => {
    // Precedence only applies to the four declared requirements: elsewhere,
    // reordering would amount to deciding without a rule.
    const views = valuesReadForMandateRequirement("acquisitionEtNotaire", registry6273());
    expect(views.every((v) => v.nature === "acte")).toBe(true);
  });
});

describe("« le bien est-il actuellement loué »: the answer must GO OUT", () => {
  const letRequirement = MANDATE_REQUIREMENTS.filter((b) => b.cle === "bienActuellementLoue");

  it("carries the « Non » answer up to the sent body", () => {
    // ⚠ The agency, 18/08/2026: « la réponse Non doit être pré-cochée et
    // RÉELLEMENT ENREGISTRÉE, pas seulement paraître sélectionnée ».
    const registry = registry6273();
    const a = assembleMandate({
      registre: registry,
      valeursGp1: {},
      choix: {},
      saisies: { bienActuellementLoue: "Non" },
      valeursLues: (key) => valuesReadForMandateRequirement(key, registry),
      besoins: letRequirement,
    });
    const kept = a.retenues.find((r) => r.cle === "bienActuellementLoue");
    expect(kept).toBeDefined();
    expect(kept!.canal).toBe("decisions");
    expect(a.nonPlacees).toHaveLength(0);

    const decisions = applyManagerArbitrationsToDecisions({}, a.retenues);
    expect(decisions.bienActuellementLoue).toBe(false);
  });

  it("the answer of the manager prevails over what GP1 carried", () => {
    // ⚠⚠ THE SANDBOX TRAP: GP1 describes ANOTHER moment of the file there and
    // may announce the property as let. The sent body starts from the GP1 decisions:
    // without the arbitration on top, the sandbox value would sign
    // the mandate.
    const registry = registry6273();
    const a = assembleMandate({
      registre: registry,
      valeursGp1: {},
      choix: {},
      saisies: { bienActuellementLoue: "Non" },
      valeursLues: (key) => valuesReadForMandateRequirement(key, registry),
      besoins: letRequirement,
    });
    const decisions = applyManagerArbitrationsToDecisions({ bienActuellementLoue: true }, a.retenues);
    expect(decisions.bienActuellementLoue).toBe(false);
  });

  it("without an answer, nothing is set in place of the manager", () => {
    const registry = registry6273();
    const a = assembleMandate({
      registre: registry,
      valeursGp1: {},
      choix: {},
      saisies: {},
      valeursLues: (key) => valuesReadForMandateRequirement(key, registry),
      besoins: letRequirement,
    });
    const decisions = applyManagerArbitrationsToDecisions({}, a.retenues);
    expect(decisions.bienActuellementLoue).toBeUndefined();
  });
});
