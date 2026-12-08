import { describe, expect, it } from "vitest";
import { marriageLinkNotice, marriageLinkAnswers } from "../../src/mynotary/mynotary-marriage-link";

describe("what the manager is told", () => {
  it('⚠ AN EMPTY DATA RECORD IS REPORTED AS "RIEN", it is not silent', () => {
    // The data record MyNotary returns after the send may carry none of the 18
    // questions (link created, questions refused one by one: their API ignores
    // without refusing, trap no. 1). The manager must read that the link exists
    // and is EMPTY, not a missing line she would take for a screen not yet
    // loaded.
    expect(marriageLinkNotice({})).toBe("état civil du mariage : rien");
    // Even without marriage details, whatever else the link carries follows.
    expect(marriageLinkNotice({ pays_mariage: "CH" })).toBe("état civil du mariage : rien ; pays : CH");
  });

  it("⚠⚠ THE RECORD IS READ BACK AS JSON: an answer that is not a simple value reads as an UNSET question", () => {
    // `Record<string, unknown>`: their API may return an object or a list where
    // we set a text (a question whose form changed on their side). `String()`
    // would have written "état civil du mariage : [object Object]" on the
    // manager's screen, and "[object Object]" in the post-send check, which
    // would have compared it with the expected text.
    expect(marriageLinkNotice({ ville_mariage: { id: "MONT-FICTIF" }, date_mariage: ["2019-03-01"] })).toBe(
      "état civil du mariage : rien"
    );
    // Simple values are all shown, whatever their JSON type: a number, a
    // boolean, a big integer.
    expect(marriageLinkNotice({ date_mariage: 19790517 })).toBe("état civil du mariage : le 19790517");
    expect(marriageLinkNotice({ ville_mariage: "LYON", contrat_mariage: true })).toBe(
      "état civil du mariage : LYON ; contrat de mariage : true"
    );
    expect(marriageLinkNotice({ date_mariage: 20190301n })).toBe("état civil du mariage : le 20190301");
  });

  it("⚠ A REGIME CODE THE LINK DOES NOT KNOW IS SHOWN AS IS, never guessed", () => {
    // The link has only three families (community, separation, participation).
    // A fourth code read on their record (a rename at MyNotary, or a value set
    // by hand by the notary) has no translation: hiding it would make a regime
    // written on their side disappear, translating it would invent one. We show
    // the raw code, and the notice recalls that the link only carries the
    // regime's FAMILY.
    const m = marriageLinkNotice({ ville_mariage: "LYON", regime_matrimonial_libre: "communaute_universelle" });
    expect(m).toContain("régime du lien : communaute_universelle");
    expect(m).toContain("le lien ne connaît que la famille du régime");
    // The three known codes are still shown in plain words.
    expect(marriageLinkNotice({ ville_mariage: "LYON", regime_matrimonial_libre: "participation" })).toContain(
      "régime du lien : participation aux acquêts"
    );
  });

  it("⚠ WITHOUT DATE, PLACE OR REGIME, the CONTRACT or the CHANGE alone shows the deed said something", () => {
    // Decision 14: the link carries the contract and the change on express
    // mention. A record carrying ONLY one of the two must not read "rien": the
    // deed did say something about the marriage, and that is all it said.
    expect(marriageLinkNotice({ contrat_mariage: "non" })).toBe(
      "état civil du mariage : date et lieu non donnés par l'acte ; contrat de mariage : non"
    );
    expect(marriageLinkNotice({ changement_regime: "oui" })).toBe(
      "état civil du mariage : date et lieu non donnés par l'acte ; changement de régime : oui"
    );
    // And with the date, the change follows the rest.
    expect(marriageLinkNotice({ date_mariage: "2005-11-24", changement_regime: "non" })).toBe(
      "état civil du mariage : le 2005-11-24 ; changement de régime : non"
    );
  });
});

describe("⚠⚠ decision 14: a contract or change NAMED without the deed naming the regime", () => {
  it('a marriage contract stated without its regime family: "oui", and NO adopted regime is invented', () => {
    // The short form the engine most often keeps on old deeds: the deed says
    // there was a contract, without ever naming the regime it adopts.
    // `contrat_regime_matrimonial` is a LIST at MyNotary (separation, universal
    // community, participation...): setting a "default" value would write in the
    // mandate a regime the document does not state. So the link carries the
    // contract, and nothing behind it.
    const q = marriageLinkAnswers({ regime: "Mariés aux termes de leur contrat de mariage" });
    expect(q).toEqual({ contrat_mariage: "oui" });
    expect(q?.contrat_regime_matrimonial).toBeUndefined();
    expect(q?.contrat_regime_matrimonial_autre).toBeUndefined();
    expect(q?.regime_matrimonial_libre).toBeUndefined();
  });

  it('an UNnamed change of regime: "oui" alone, no notary, city, date or adopted regime', () => {
    // "modifié par acte de changement de régime": the deed states the change
    // without saying who received it or when. The four questions of the change
    // block therefore stay empty - a date or notary taken from the CONTRACT (the
    // agreement named earlier in the same sentence) would have dated the change
    // to the day of the contract.
    const q = marriageLinkAnswers({
      regime: "Mariés aux termes de leur contrat de mariage, régime modifié par acte de changement de régime",
    });
    expect(q).toEqual({ contrat_mariage: "oui", changement_regime: "oui" });
    expect(q?.date_changement_regime).toBeUndefined();
    expect(q?.changement_regime_nom_notaire).toBeUndefined();
    expect(q?.changement_regime_ville_notaire).toBeUndefined();
    expect(q?.changement_regime_matrimonial).toBeUndefined();
    // And the manager reads both notices, with no invented marriage details.
    expect(marriageLinkNotice(q ?? {})).toBe(
      "état civil du mariage : date et lieu non donnés par l'acte ; contrat de mariage : oui ; changement de régime : oui"
    );
  });
});
