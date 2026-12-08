import { describe, expect, it } from "vitest";
import {
  MANDATE_SUMMARY_BLOCKS,
  applyManagerArbitrationsToDecisions,
  assembleMandate,
  canSendAssembledMandate,
} from "../../src/mandate/mandate-assembly";
import { MANDATE_REQUIREMENTS, valuesReadForMandateRequirement } from "../../src/mandate/mandate-requirements";
import {
  registerDocumentReading,
  type RegisteredDocumentReading,
  type DocumentReadingRegistry,
} from "../../src/documents/document-reading-registry";

function documentReading(overrides: Partial<RegisteredDocumentReading>) {
  const reading: RegisteredDocumentReading = {
    documentId: "d1",
    libelleGed: "Titre de propriété",
    nomFichier: "acte.pdf",
    nature: "acte",
    champs: {},
    luLe: "2026-08-15T10:00:00.000Z",
    ...overrides,
  };
  return reading;
}

function assemble(input: {
  registre?: DocumentReadingRegistry;
  valeursGp1?: Record<string, string | null>;
  choix?: Record<string, string>;
  saisies?: Record<string, string>;
  cles?: string[];
}) {
  const registry = input.registre ?? {};
  return assembleMandate({
    registre: registry,
    valeursGp1: input.valeursGp1 ?? {},
    choix: input.choix ?? {},
    saisies: input.saisies ?? {},
    valeursLues: (key) => valuesReadForMandateRequirement(key, registry),
    besoins: input.cles
      ? MANDATE_REQUIREMENTS.filter((requirement) => input.cles!.includes(requirement.cle))
      : MANDATE_REQUIREMENTS,
  });
}

describe("who wins over whom", () => {
  it("the manager's choice wins over the document AND over GP1", () => {
    const registry = registerDocumentReading(
      {},
      documentReading({ nature: "diagnostic", champs: { diagnostics: { dpe: { surfaceHabitable: 62 } } } })
    );
    const assembly = assemble({
      registre: registry,
      valeursGp1: { surfaceHabitable: "58" },
      choix: { surfaceHabitable: "62" },
      cles: ["surfaceHabitable"],
    });
    expect(assembly.retenues[0].valeur).toBe("62");
    expect(assembly.retenues[0].origine.quoi).toBe("choix");
  });

  it("the manager's input wins over GP1", () => {
    const assembly = assemble({
      valeursGp1: { syndic: "ancien syndic" },
      saisies: { syndic: "SYNDIKO" },
      cles: ["syndic"],
    });
    expect(assembly.retenues[0].valeur).toBe("SYNDIKO");
    expect(assembly.retenues[0].origine.quoi).toBe("saisie");
  });

  it("GP1 is used when no document carries the value", () => {
    const assembly = assemble({ valeursGp1: { syndic: "SYNDIKO" }, cles: ["syndic"] });
    expect(assembly.retenues[0].origine.quoi).toBe("gp1");
  });

  it("an empty answer is not an answer", () => {
    // ⚠ A string of spaces retained as a "manager input" would send an empty
    // field that looks validated by hand.
    const assembly = assemble({ saisies: { syndic: "   " }, cles: ["syndic"] });
    expect(assembly.retenues).toHaveLength(0);
    expect(assembly.sansValeur.map((requirement) => requirement.cle)).toEqual(["syndic"]);
  });
});

describe("where each value comes from", () => {
  it("names the document, its GED label and its file name", () => {
    // The agency's instruction 2026-08-15: "the full addresses of each document
    // where you read it". "Read in a diagnostic" is not enough when there are
    // three diagnostics.
    const registry = registerDocumentReading(
      {},
      documentReading({
        documentId: "d-dpe",
        libelleGed: "Diagnostics techniques",
        nomFichier: "DPE-2024.pdf",
        nature: "diagnostic",
        champs: { diagnostics: { dpe: { surfaceHabitable: 62 } } },
      })
    );
    const assembly = assemble({ registre: registry, cles: ["surfaceHabitable"] });
    const origin = assembly.retenues[0].origine;
    expect(origin.quoi).toBe("piece");
    if (origin.quoi !== "piece") throw new Error("origine attendue « piece »");
    expect(origin.libelleGed).toBe("Diagnostics techniques");
    expect(origin.nomFichier).toBe("DPE-2024.pdf");
  });

  it("says what it did not find instead of leaving a hole", () => {
    const assembly = assemble({ cles: ["syndic", "teom"] });
    expect(assembly.sansValeur.map((requirement) => requirement.cle).sort()).toEqual(["syndic", "teom"]);
  });
});

describe("what is really sent", () => {
  it("takes the document fields over without rewriting them", () => {
    const registry = registerDocumentReading(
      {},
      documentReading({ champs: { acte: { adresse: "5 rue des Lilas", ville: "Dijon" } } })
    );
    const assembly = assemble({ registre: registry, cles: [] });
    expect(assembly.extraction).toEqual({ acte: { adresse: "5 rue des Lilas", ville: "Dijon" } });
  });

  it("writes the manager's choice in place of the read value", () => {
    const registry = registerDocumentReading(
      {},
      documentReading({ nature: "diagnostic", champs: { diagnostics: { dpe: { surfaceHabitable: 62 } } } })
    );
    const assembly = assemble({
      registre: registry,
      choix: { surfaceHabitable: "57,9" },
      cles: ["surfaceHabitable"],
    });
    const diag = assembly.extraction.diagnostics as Record<string, Record<string, unknown>>;
    expect(diag.dpe.surfaceHabitable).toBe("57,9");
  });

  it("writes the arbitrated area WHERE THE SEND READS IT, without touching the diagnostics", () => {
    // ⚠⚠ 08-16 AUDIT (blocking A1d): the arbitration was written into the
    // READ paths (the diagnostics array) while the send reads `acte.surface`:
    // the summary said "measurement retained", the record left with the
    // deed's area. The destination is now declared (ARBITRATION_DESTINATIONS):
    // `acte.surface` and the copied DPE, and the measurement report stays
    // INTACT: it is a record of facts, not a slot.
    const registry = registerDocumentReading(
      {},
      documentReading({
        nature: "diagnostic",
        champs: {
          diagnostics: {
            diagnosticsPresents: [{ type: "Boutin", surfaceMesuree: 62 }, { type: "Amiante" }],
            dpe: { surfaceHabitable: 62 },
          },
        },
      })
    );
    const assembly = assemble({
      registre: registry,
      choix: { surfaceHabitable: "57,9" },
      cles: ["surfaceHabitable"],
    });
    const deed = assembly.extraction.acte as Record<string, unknown>;
    expect(deed.surface).toBe("57,9");
    const diag = assembly.extraction.diagnostics as Record<string, unknown>;
    expect((diag.dpe as Record<string, unknown>).surfaceHabitable).toBe("57,9");
    const presentDiagnostics = diag.diagnosticsPresents as Array<Record<string, unknown>>;
    expect(presentDiagnostics).toHaveLength(2);
    expect(presentDiagnostics[0].surfaceMesuree).toBe(62);
    expect(presentDiagnostics[1].type).toBe("Amiante");
    expect(assembly.nonPlacees).toHaveLength(0);
  });

  it("arbitrated shares go to their own place, never into the lot descriptions", () => {
    // ⚠⚠ 08-16 AUDIT (blocking A1e): arbitrating the shares rewrote the
    // description of ALL the deed's lots: each lot left described by a
    // fraction. The destination is the `tantiemes` key at the root of the
    // body: the one the send really reads.
    const registry = registerDocumentReading(
      {},
      documentReading({
        champs: {
          acte: {
            lots: [
              { num: "14", description: "Un appartement et les 112/10000èmes des parties communes" },
              { num: "27", description: "Un garage et les 18/10000èmes des parties communes" },
            ],
          },
        },
      })
    );
    const assembly = assemble({
      registre: registry,
      choix: { tantiemes: "130/10000" },
      cles: ["tantiemes"],
    });
    expect(assembly.extraction.tantiemes).toBe("130/10000");
    const lots = (assembly.extraction.acte as Record<string, unknown>).lots as Array<Record<string, unknown>>;
    expect(lots[0].description).toContain("appartement");
    expect(lots[1].description).toContain("garage");
  });

  it("an input on a requirement carried by the decisions no longer vanishes", () => {
    // ⚠⚠ 08-16 AUDIT (blocking A.4): these requirements were SKIPPED by a
    // silent continue: even the manager's input was dropped without a word.
    const assembly = assemble({ saisies: { loyerMensuel: "850 €" }, cles: ["loyerMensuel"] });
    expect(assembly.retenues).toHaveLength(1);
    expect(assembly.retenues[0].canal).toBe("decisions");
    expect(assembly.nonPlacees).toHaveLength(0);
  });

  it("carries human arbitrations over to the decisions, without touching GP1 values", () => {
    const decisions = applyManagerArbitrationsToDecisions(
      { loyerMensuel: "850", typeBail: "nu", chargesMensuelles: "120", typeCharges: "provision" },
      [
        {
          cle: "loyerMensuel",
          libelle: "Loyer",
          valeur: "900 €",
          chemin: "decisions.loyerMensuel",
          canal: "decisions",
          origine: { quoi: "saisie" },
        },
        {
          cle: "meubleEtTypeBail",
          libelle: "Location",
          valeur: "Meublée",
          chemin: "decisions.typeBail",
          canal: "decisions",
          origine: { quoi: "choix", parmi: 2 },
        },
        {
          cle: "chargesMensuelles",
          libelle: "Charges",
          valeur: "120 € (forfait)",
          chemin: "decisions.chargesMensuelles",
          canal: "decisions",
          // ⚠ A non-arbitrated GP1 value does NOT go back through the text
          // conversion: it stays typed as it is.
          origine: { quoi: "gp1" },
        },
      ]
    );
    expect(decisions.loyerMensuel).toBe("900");
    expect(decisions.typeBail).toBe("meuble");
    expect(decisions.chargesMensuelles).toBe("120");
    expect(decisions.typeCharges).toBe("provision");
  });

  it("each identity item goes into ITS slot, not the whole string", () => {
    // ⚠⚠ The first path of identiteMandant is `cni.nom`: without spreading,
    // the mandate would have carried "HADDOUCHE | Samira Karima | ..." as the
    // landlord's NAME, and the birth date would have stayed empty.
    const assembly = assemble({
      saisies: {
        identiteMandant: "HADDOUCHE | Samira Karima | 1985-06-15 | Villefictive | française",
      },
      cles: ["identiteMandant"],
    });
    const identity = assembly.extraction.cni as Record<string, unknown>;
    expect(identity.nom).toBe("HADDOUCHE");
    expect(identity.prenoms).toBe("Samira Karima");
    expect(identity.dateNaissance).toBe("1985-06-15");
    expect(identity.lieuNaissance).toBe("Villefictive");
    expect(identity.nationalite).toBe("française");
    expect(assembly.nonPlacees).toHaveLength(0);
  });

  it("« Location nue » finally sets the lease type (it used to leave empty without a word)", () => {
    // ⚠⚠ PARITY INVENTORY OF 2026-08-17: the parsing expression was anchored
    // at the start of the string (`/^nue?\b/i`), so the very label of the
    // question matched nothing. `decisions.typeBail` stayed undefined and
    // `meublee_statut`, which MyNotary marks as required, left empty after an
    // answer the manager believed he had given.
    const decisions = applyManagerArbitrationsToDecisions({}, [
      {
        cle: "meubleEtTypeBail",
        libelle: "Location nue ou meublée, et type de bail",
        valeur: "Location nue",
        chemin: "decisions.typeBail",
        canal: "decisions",
        origine: { quoi: "saisie" },
      },
    ]);
    expect(decisions.typeBail).toBe("nu");
  });

  it("student and mobility leases reach the decisions", () => {
    for (const [input, expected] of [
      ["Bail étudiant", "etudiant"],
      ["bail mobilité", "mobilite"],
    ] as const) {
      const decisions = applyManagerArbitrationsToDecisions({}, [
        {
          cle: "meubleEtTypeBail",
          libelle: "Location nue ou meublée, et type de bail",
          valeur: input,
          chemin: "decisions.typeBail",
          canal: "decisions",
          origine: { quoi: "saisie" },
        },
      ]);
      expect(decisions.typeBail).toBe(expected);
    }
  });

  it("a closed answer placed at the end of a sentence is understood", () => {
    // `/^oui\b/i` required the answer to start with the word: "Le bien est
    // bien loué, oui" set nothing, and the mandate announced a vacant property.
    const decisions = applyManagerArbitrationsToDecisions({}, [
      {
        cle: "bienActuellementLoue",
        libelle: "Le bien est-il actuellement loué ?",
        valeur: "Le bien est bien loué, oui",
        chemin: "decisions.bienActuellementLoue",
        canal: "decisions",
        origine: { quoi: "saisie" },
      },
    ]);
    expect(decisions.bienActuellementLoue).toBe(true);
  });

  it("an undecided text does NOT replace the GP1 value", () => {
    // ⚠ The original value is better than a risky conversion.
    const decisions = applyManagerArbitrationsToDecisions({ typeBail: "meuble" }, [
      {
        cle: "meubleEtTypeBail",
        libelle: "Location nue ou meublée, et type de bail",
        valeur: "à voir avec le propriétaire",
        chemin: "decisions.typeBail",
        canal: "decisions",
        origine: { quoi: "saisie" },
      },
    ]);
    expect(decisions.typeBail).toBe("meuble");
  });

  it("does not merge two documents by overwriting the first one", () => {
    // ⚠ The deed is read first, on purpose. A document opened afterwards must
    // not silently replace its value: a REAL contradiction goes up to the
    // manager through the divergences, it is not settled here.
    let registry = registerDocumentReading(
      {},
      documentReading({ documentId: "d-acte", champs: { acte: { adresse: "5 rue des Lilas" } } })
    );
    registry = registerDocumentReading(
      registry,
      documentReading({ documentId: "d-pno", nature: "pno", champs: { acte: { adresse: "7 rue des Lilas" } } })
    );
    const assembly = assemble({ registre: registry, cles: [] });
    expect((assembly.extraction.acte as Record<string, unknown>).adresse).toBe("5 rue des Lilas");
  });
});

describe("the summary by blocks", () => {
  it("puts EVERY requirement in a block, without forgetting a single one", () => {
    // ⚠ A REQUIREMENT OUTSIDE ANY BLOCK WOULD BE SHOWN NOWHERE, and nobody
    // would see it is missing: the summary would look complete while cut.
    const filed = new Set(MANDATE_SUMMARY_BLOCKS.flatMap((block) => block.cles));
    const forgotten = MANDATE_REQUIREMENTS.filter((requirement) => !filed.has(requirement.cle)).map(
      (requirement) => requirement.cle
    );
    expect(forgotten).toEqual([]);
  });

  it("does not file the same requirement twice", () => {
    // Shown in two blocks, a field would be reread twice and suggest two
    // distinct pieces of information.
    const allKeys = MANDATE_SUMMARY_BLOCKS.flatMap((block) => block.cles);
    expect(allKeys.length).toBe(new Set(allKeys).size);
  });

  it("names no requirement that does not exist", () => {
    const knownKeys = new Set(MANDATE_REQUIREMENTS.map((requirement) => requirement.cle));
    const inventedKeys = MANDATE_SUMMARY_BLOCKS.flatMap((block) => block.cles).filter((key) => !knownKeys.has(key));
    expect(inventedKeys).toEqual([]);
  });
});

describe("what prevents sending", () => {
  it("blocks when a blocking requirement has no value", () => {
    const assembly = assemble({ cles: ["identiteMandant"] });
    const verdict = canSendAssembledMandate(assembly);
    expect(verdict.possible).toBe(false);
    expect(verdict.raisons).toHaveLength(1);
  });

  it("lets it leave when only a non-blocking one is missing", () => {
    const assembly = assemble({ cles: ["teom"] });
    expect(canSendAssembledMandate(assembly).possible).toBe(true);
  });
});
