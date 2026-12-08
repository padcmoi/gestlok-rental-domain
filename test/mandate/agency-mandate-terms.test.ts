/**
 * THE VALIDATION SCREEN OF THE STANDALONE JOURNEY: each principal's
 * « Capacité juridique » row (since 15/09/2026, a LINK declared on their
 * record at MyNotary), and the guarantee that its ids are never confused with
 * a MyNotary question.
 *
 * ⚠ An unknown id is dropped SILENTLY on their side (trap no. 1 of
 * 28/07/2026). Link rows thus start with « lien: » and the screen files them
 * under `decisions.capaciteJuridique`, never under `parametres`. This bench
 * pins both: every id outside « lien: » exists at MyNotary, and no « lien: »
 * id exists there.
 */

import { describe, expect, it } from "vitest";
import { TERMS } from "../fixtures/agency-terms";
import operationSchema from "../../src/mynotary/schemas/letting-operation.json";
import {
  SCREEN_MARRIAGE_LINK_ID,
  MANDATE_SECTION_ORDER,
  fieldsForManagerValidation,
} from "../../src/mandate/agency-mandate-terms";

const OPERATION_IDS = new Set((operationSchema as { questions: Array<{ id: string }> }).questions.map((q) => q.id));

const LINK_PREFIX = "lien:";

describe("each principal's legal capacity, on the validation screen", () => {
  it("the lien:capacite:0 field exists, in the « Le mandant » group, set to « oui » without a measure", () => {
    const fields = fieldsForManagerValidation(TERMS, 37.5, 690, true, "tendue", undefined, [
      { nom: "Marie DURAND", protection: null },
    ]);
    const c = fields.find((x) => x.id === "lien:capacite:0");
    expect(c).toBeDefined();
    expect(c!.libelle).toBe("Capacité juridique de Marie DURAND");
    expect(c!.groupe).toBe("Le mandant");
    expect(c!.type).toBe("choix");
    expect(c!.valeur).toBe("oui");
    expect(c!.choix?.map((o) => o.valeur)).toEqual(["oui", "non"]);
    expect(c!.aide).toContain("l'acte n'en mentionne aucun");
    expect(c!.alerte).toBeUndefined();
    // The group is shown at the top of the screen.
    expect(MANDATE_SECTION_ORDER[0]).toBe("Le mandant");
  });

  it("its value follows the protection measure read in the deed: « non », with the warning", () => {
    const fields = fieldsForManagerValidation(TERMS, 37.5, 690, true, "tendue", undefined, [
      { nom: "Marie DURAND", protection: null },
      { nom: "Jean DUPONT", protection: "curatelle renforcée, jugement du 09/11/2021" },
    ]);
    const jean = fields.find((x) => x.id === "lien:capacite:1")!;
    expect(jean.valeur).toBe("non");
    expect(jean.aide).toContain("curatelle renforcée, jugement du 09/11/2021");
    expect(jean.alerte).toContain("curatelle renforcée");
    expect(jean.alerte).toContain("Le jugement est à joindre chez MyNotary");
    // The first row stays at « oui ».
    expect(fields.find((x) => x.id === "lien:capacite:0")!.valeur).toBe("oui");
  });

  it("without principals, no link row (the previous screen, unchanged)", () => {
    const fields = fieldsForManagerValidation(TERMS, 37.5, 690, true, "tendue");
    expect(fields.some((c) => c.id.startsWith(LINK_PREFIX))).toBe(false);
  });

  it("⚠⚠ THIRTEENTH ROUND: the couple the folder establishes is a « Mariage entre X et Y » row the manager can untick; without a couple, a row says so", () => {
    // Until then the standalone screen carried no couple: the service chained
    // its paths and declared a marriage nobody had seen.
    const withLink = fieldsForManagerValidation(
      TERMS,
      37.5,
      690,
      true,
      "tendue",
      undefined,
      [{ nom: "Marie DURAND", protection: null }],
      {
        premier: "Marie DURAND",
        second: "Paul DURAND",
        origine: "acte",
      }
    );
    const marriage = withLink.find((c) => c.id === SCREEN_MARRIAGE_LINK_ID)!;
    expect(marriage.libelle).toBe("Mariage entre Marie DURAND et Paul DURAND");
    expect(marriage.groupe).toBe("Le mandant");
    expect(marriage.type).toBe("choix");
    expect(marriage.valeur).toBe("oui");
    expect(marriage.choix?.map((o) => o.valeur)).toEqual(["oui", "non"]);
    expect(marriage.aide).toContain("par les noms");
    expect(marriage.aide).toContain("Ne rien déclarer");
    // The row comes BEFORE the capacity (the marriage is read first).
    expect(withLink.findIndex((c) => c.id === SCREEN_MARRIAGE_LINK_ID)).toBeLessThan(
      withLink.findIndex((c) => c.id === "lien:capacite:0")
    );
    // Without a couple: a row that says so, a single choice (« non »).
    const withoutLink = fieldsForManagerValidation(
      TERMS,
      37.5,
      690,
      true,
      "tendue",
      undefined,
      [{ nom: "Marie DURAND", protection: null }],
      null
    );
    const nothing = withoutLink.find((c) => c.id === SCREEN_MARRIAGE_LINK_ID)!;
    expect(nothing.valeur).toBe("non");
    expect(nothing.choix).toHaveLength(1);
    expect(nothing.aide).toContain("n'établit aucun couple");
    // Parameter absent: no row (the other screens).
    expect(
      fieldsForManagerValidation(TERMS, 37.5, 690, true, "tendue", undefined, [{ nom: "Marie DURAND", protection: null }]).some(
        (c) => c.id === SCREEN_MARRIAGE_LINK_ID
      )
    ).toBe(false);
    // Never a MyNotary question.
    expect(OPERATION_IDS.has(SCREEN_MARRIAGE_LINK_ID)).toBe(false);
  });

  it("⚠⚠ DECISION 17 (21/09/2026): one « Procuration de X » row per principal, company included, set to « aucune » (the principal signs themselves)", () => {
    const fields = fieldsForManagerValidation(
      TERMS,
      37.5,
      690,
      true,
      "tendue",
      undefined,
      [{ nom: "Marie DURAND", protection: null }],
      undefined,
      [
        { nom: "Marie DURAND", societe: false },
        { nom: "SCI HDV", societe: true },
      ]
    );
    const married = fields.find((x) => x.id === "lien:procuration:0")!;
    expect(married.libelle).toBe("Procuration de Marie DURAND");
    expect(married.groupe).toBe("Le mandant");
    expect(married.type).toBe("choix");
    expect(married.valeur).toBe("aucune");
    expect(married.choix?.map((o) => o.valeur)).toEqual(["aucune", "non"]);
    expect(married.choix?.map((o) => o.libelle)).toEqual(["Aucune (le mandant signe lui-même)", "Ne rien déclarer"]);
    expect(married.aide).toContain("Le mandant signe lui-même");
    expect(married.aide).toContain("Ne rien déclarer");
    // The company has its row too: it is the landlord on the mandate.
    const company = fields.find((x) => x.id === "lien:procuration:1")!;
    expect(company.libelle).toBe("Procuration de SCI HDV");
    expect(company.valeur).toBe("aucune");
    expect(company.aide).toContain("La société signe par son représentant légal");
    // After the capacity (the capacity row is read first).
    expect(fields.findIndex((c) => c.id === "lien:capacite:0")).toBeLessThan(
      fields.findIndex((c) => c.id === "lien:procuration:0")
    );
    // Without the parameter: no proxy row (the previous calls).
    expect(
      fieldsForManagerValidation(TERMS, 37.5, 690, true, "tendue", undefined, [{ nom: "Marie DURAND", protection: null }]).some(
        (c) => c.id.startsWith("lien:procuration:")
      )
    ).toBe(false);
    // Never a MyNotary question.
    expect(OPERATION_IDS.has("lien:procuration:0")).toBe(false);
  });

  it("⚠ no « lien: » field is a MyNotary question id, and all the others are", () => {
    const fields = fieldsForManagerValidation(
      TERMS,
      37.5,
      690,
      true,
      "tendue",
      undefined,
      [{ nom: "Marie DURAND", protection: null }],
      { premier: "Marie DURAND", second: "Paul DURAND", origine: "acte" },
      [{ nom: "Marie DURAND" }]
    );
    const links = fields.filter((c) => c.id.startsWith(LINK_PREFIX));
    expect(links.length).toBeGreaterThan(0);
    // A « lien: » id that existed on their side would go out as a question:
    // it must NEVER be one.
    expect(links.filter((c) => OPERATION_IDS.has(c.id)).map((c) => c.id)).toEqual([]);
    // And everything else targets a question recorded on 28/07.
    const unknown = fields.filter((c) => !c.id.startsWith(LINK_PREFIX) && !OPERATION_IDS.has(c.id)).map((c) => c.id);
    expect(unknown).toEqual([]);
  });
});
