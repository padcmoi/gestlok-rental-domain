/**
 * The marital status the deed's appearance clause states for a holder whose status field the reading left empty.
 * Fictitious people only.
 */
import { describe, expect, it } from "vitest";
import { maritalStatusInDeedQuote } from "../../src/mynotary/mynotary-mandate-records";
import { maritalStatusLinkToDeclare, submissionHolders } from "../../src/mynotary/mynotary-record-links";

const SINGLE =
  "ACQUEREUR\nMadame Claire Marie Anne DURAND, Infirmière, demeurant à LYON (69000) 5 rue des Lilas.\n" +
  "Née à NANTES (44000) le 2 mars 1980.\nCélibataire.\nNon liée par un pacte civil de solidarité.\n[...]\n" +
  "QUOTITES ACQUISES\nMadame Claire DURAND acquiert la pleine propriété des BIENS objet de la vente.";

const TWO_BUYERS =
  "ACQUEREUR\nMonsieur Paul Pierre MARTIN, comptable, demeurant à NICE, célibataire, et " +
  "Madame Anne ROUX, avocate, demeurant à NICE, divorcée de Monsieur Luc BLANC.";

describe("maritalStatusInDeedQuote", () => {
  it("reads the status the clause states on its own line, a first name « Marie » not read as married", () => {
    expect(maritalStatusInDeedQuote(SINGLE, { prenom: "Claire Marie Anne", nom: "DURAND" })).toBe("Célibataire");
  });

  it("gives each buyer the status of their own appearance", () => {
    expect(maritalStatusInDeedQuote(TWO_BUYERS, { prenom: "Paul Pierre", nom: "MARTIN" })).toBe("Célibataire");
    expect(maritalStatusInDeedQuote(TWO_BUYERS, { prenom: "Anne", nom: "ROUX" })).toBe("Divorcé(e)");
  });

  it("gives nothing for a holder the clause does not name, two statuses, or no clause", () => {
    expect(maritalStatusInDeedQuote(SINGLE, { prenom: "Jean", nom: "LEROY" })).toBeNull();
    expect(
      maritalStatusInDeedQuote("Madame Claire DURAND, célibataire.\nDivorcée.", {
        prenom: "Claire",
        nom: "DURAND",
      })
    ).toBeNull();
    expect(maritalStatusInDeedQuote(null, { prenom: "Claire", nom: "DURAND" })).toBeNull();
    expect(maritalStatusInDeedQuote(SINGLE, { prenom: "Claire", nom: null })).toBeNull();
  });
});

describe("submissionHolders, a status field left empty", () => {
  const holder = { type: "physique", prenom: "Claire Marie Anne", nom: "DURAND", statutMatrimonial: "" };

  it("takes the status the appearance clause states, and the single link follows", () => {
    const { detenteurs } = submissionHolders({ detenteurs: [holder], citationAcquereur: SINGLE }, null, []);
    expect(detenteurs[0]?.statutMatrimonial).toBe("Célibataire");
    expect(maritalStatusLinkToDeclare(detenteurs[0] ?? null, null).lien).toBe("CELIBATAIRE");
  });

  it("never overwrites the status the reading gave", () => {
    const { detenteurs } = submissionHolders(
      { detenteurs: [{ ...holder, statutMatrimonial: "Divorcée" }], citationAcquereur: SINGLE },
      null,
      []
    );
    expect(detenteurs[0]?.statutMatrimonial).toBe("Divorcée");
  });

  it("leaves the status empty without a clause", () => {
    const { detenteurs } = submissionHolders({ detenteurs: [holder] }, null, []);
    expect(detenteurs[0]?.statutMatrimonial).toBe("");
  });
});
