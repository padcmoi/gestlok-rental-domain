/**
 * THE REAL WORDINGS, INCLUDING THE ONES THAT USED TO BREAK.
 *
 * ⚠⚠ "Location nue" IS THE VERY LABEL OF THE QUESTION ASKED ON SCREEN (the
 * mandate requirements, `meubleEtTypeBail`). The old parsing, anchored at the
 * start of the string (`/^nue?\b/i`), did not recognise it: `meublee_statut`,
 * which MyNotary marks mandatory, went out empty without a word. Each case
 * marked "used to break" is a text the module silenced.
 */

import { describe, expect, it } from "vitest";
import { parseServiceChargeModeAnswer, parseYesNoAnswer, parseLeaseTypeAnswer } from "../../src/mandate/manager-answer-parsing";

describe("the lease type is read whatever the wording", () => {
  it('"Location nue" means unfurnished (used to break: expression anchored at the start)', () => {
    expect(parseLeaseTypeAnswer("Location nue")).toBe("nu");
  });

  it('"Non meublée" means unfurnished, never furnished (used to break: /meubl/ won)', () => {
    expect(parseLeaseTypeAnswer("Non meublée")).toBe("nu");
    expect(parseLeaseTypeAnswer("Le logement n'est pas meublé")).toBe("nu");
  });

  it('"Habitation vide" means unfurnished, as GP1 writes it', () => {
    expect(parseLeaseTypeAnswer("Habitation vide")).toBe("nu");
  });

  it('"nu" alone, with or without e, is still recognised', () => {
    expect(parseLeaseTypeAnswer("nu")).toBe("nu");
    expect(parseLeaseTypeAnswer("NUE")).toBe("nu");
  });

  it('"bail meublé" and its accents mean furnished', () => {
    expect(parseLeaseTypeAnswer("bail meublé")).toBe("meuble");
    expect(parseLeaseTypeAnswer("Location meublee")).toBe("meuble");
    expect(parseLeaseTypeAnswer("MEUBLÉ")).toBe("meuble");
  });

  it('"bail étudiant" means student (used to break: nothing carried it)', () => {
    // ⚠ A student lease is FURNISHED: tested after "meublé", it would come back
    // as "meuble" and the legal term of 9 months would become 12.
    expect(parseLeaseTypeAnswer("bail étudiant")).toBe("etudiant");
    expect(parseLeaseTypeAnswer("Meublé étudiant")).toBe("etudiant");
  });

  it('"bail mobilité" means mobility (used to break: nothing carried it)', () => {
    expect(parseLeaseTypeAnswer("bail mobilité")).toBe("mobilite");
    expect(parseLeaseTypeAnswer("Bail MOBILITE (meublé)")).toBe("mobilite");
  });

  it("takes the values of the screen's closed list as they are", () => {
    // The GP screen now writes the typed key: it must read back identically,
    // otherwise moving to the closed list would break the parsing.
    expect(parseLeaseTypeAnswer("nu")).toBe("nu");
    expect(parseLeaseTypeAnswer("meuble")).toBe("meuble");
    expect(parseLeaseTypeAnswer("etudiant")).toBe("etudiant");
    expect(parseLeaseTypeAnswer("mobilite")).toBe("mobilite");
  });

  it("bare ownership does not make an unfurnished let", () => {
    // ⚠ It is about the principal's RIGHT, not the lease: the text says nothing
    // about the type of let, and returning "nu" here would invent an answer.
    expect(parseLeaseTypeAnswer("Bien détenu en nue-propriété")).toBeNull();
  });

  it("returns null on a text that does not decide, never a default value", () => {
    expect(parseLeaseTypeAnswer("à voir avec le propriétaire")).toBeNull();
    expect(parseLeaseTypeAnswer("")).toBeNull();
    expect(parseLeaseTypeAnswer(null)).toBeNull();
  });
});

describe("closed questions are read anywhere in the sentence", () => {
  it('bare "Oui" and "Non"', () => {
    expect(parseYesNoAnswer("Oui")).toBe(true);
    expect(parseYesNoAnswer("non")).toBe(false);
  });

  it("the answer at the end of the sentence (used to break: /^oui\\b/)", () => {
    expect(parseYesNoAnswer("Le bien est bien loué, oui")).toBe(true);
    expect(parseYesNoAnswer("Rien de tel ici, non")).toBe(false);
  });

  it('"Aucune procédure en cours" means no', () => {
    expect(parseYesNoAnswer("Aucune procédure en cours")).toBe(false);
    expect(parseYesNoAnswer("Il n'y a pas de permis de louer")).toBe(false);
  });

  it('"Oui, mais pas de bail écrit" stays a yes', () => {
    // ⚠ The first word answers: counting the "pas de" would turn a yes into a
    // no, and the mandate would announce a vacant property while it is let.
    expect(parseYesNoAnswer("Oui, mais pas de bail écrit")).toBe(true);
  });

  it("answers typed in a hurry", () => {
    expect(parseYesNoAnswer("o")).toBe(true);
    expect(parseYesNoAnswer("N")).toBe(false);
  });

  it('does not take "notaire" or "nom" for a no', () => {
    // Without word boundaries, "no" would match in both.
    expect(parseYesNoAnswer("voir avec le notaire")).toBeNull();
    expect(parseYesNoAnswer("nom du gérant à confirmer")).toBeNull();
  });

  it("returns null when nothing decides", () => {
    expect(parseYesNoAnswer("à vérifier")).toBeNull();
    expect(parseYesNoAnswer("   ")).toBeNull();
    expect(parseYesNoAnswer(undefined)).toBeNull();
  });
});

describe("the service charge mode", () => {
  it("recognises the flat rate in its forms", () => {
    expect(parseServiceChargeModeAnswer("120 € au forfait")).toBe("forfait");
    expect(parseServiceChargeModeAnswer("Charges forfaitaires")).toBe("forfait");
  });

  it("recognises the provision in its forms", () => {
    expect(parseServiceChargeModeAnswer("120 € de provisions mensuelles")).toBe("provision");
    expect(parseServiceChargeModeAnswer("charges provisionnelles avec régularisation")).toBe("provision");
  });

  it('does not decide on "charges réelles" or on a bare amount', () => {
    // ⚠ "réelles" names the basis of calculation, not the mode: a provision is
    // reconciled against the actual charges, a flat rate is not.
    expect(parseServiceChargeModeAnswer("charges réelles")).toBeNull();
    expect(parseServiceChargeModeAnswer("120 €")).toBeNull();
    expect(parseServiceChargeModeAnswer(null)).toBeNull();
  });
});
