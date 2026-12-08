import { describe, it, expect } from "vitest";
import { TERMS, GROUP_INSURANCE_CONTRACTS } from "../fixtures/agency-terms";
import {
  PROPERTY_DEPENDENT_MANDATE_QUESTIONS,
  PER_FILE_MANDATE_QUESTIONS,
  POWER_OF_ATTORNEY_ANSWER_NONE,
  POWER_OF_ATTORNEY_ANSWER_UNDECLARED,
  unansweredMandateConditions,
  mandateConditionsForFile,
  groupInsuranceContractFor,
  translateMandateConditions,
  type MandateCondition,
} from "../../src/mandate/mandate-conditions";

describe('the "decision" channel: what the answer drives in the file', () => {
  /** The validation window, with ONE answer corrected by the property manager. */
  const withAnswer = (key: string, answer: string) =>
    mandateConditionsForFile(TERMS, false).map((c) => (c.cle === key ? { ...c, reponse: answer } : c));

  it('a named tax scheme goes out with its name, "Oui" goes out without, "Non" decides nothing', () => {
    // ⚠ THE INCIDENT THIS LINE AVOIDS: GP1 only knows Pinel. A
    // Denormandie, a Loc’Avantages or an Anah agreement would come out
    // as "no" without anything saying so. Here the landlord's answer says
    // there is a scheme AND which one.
    const named = translateMandateConditions(TERMS, withAnswer("dispositifFiscal", "Denormandie"));
    expect(named.decisions.dispositifFiscal).toBe(true);
    expect(named.decisions.dispositifFiscalLequel).toBe("Denormandie");

    // "Oui" says there is one, without knowing which: nothing is invented.
    const yes = translateMandateConditions(TERMS, withAnswer("dispositifFiscal", "Oui"));
    expect(yes.decisions.dispositifFiscal).toBe(true);
    expect(yes.decisions.dispositifFiscalLequel).toBeUndefined();

    // The proposed answer, "Non", leaves the file outside any scheme.
    const defaults = translateMandateConditions(TERMS, mandateConditionsForFile(TERMS, false));
    expect(defaults.decisions.dispositifFiscal).toBe(false);
    expect(defaults.decisions.dispositifFiscalLequel).toBeUndefined();
  });

  it("GLI declined: the decision says no, and NO insurance rate goes out", () => {
    // ⚠ Setting a premium rate on a mandate with no GLI block would write a price
    // for an insurance nobody took out.
    const declined = translateMandateConditions(TERMS, withAnswer("gliAcceptee", "Non"));
    expect(declined.decisions.gliSouhaitee).toBe(false);
    expect(declined.parametres).not.toHaveProperty("mandat_gestion_assurance_gli_taux");
    expect(declined.parametres).not.toHaveProperty("mandat_gestion_assurance_gli_complementaire_taux");
    // The rest of the mandate still goes out: the term has nothing to do with the GLI.
    expect(declined.parametres.mandat_duree).toBe(24);

    // Accepted, the usual case: both rates go out, the premium paid to the insurer
    // and the agency's margin on their separate lines.
    const accepted = translateMandateConditions(TERMS, mandateConditionsForFile(TERMS, false));
    expect(accepted.decisions.gliSouhaitee).toBe(true);
    expect(accepted.parametres.mandat_gestion_assurance_gli_taux).toBe(GROUP_INSURANCE_CONTRACTS.gli.primeAuMandat);
    expect(accepted.parametres.mandat_gestion_assurance_gli_complementaire_taux).toBe(
      TERMS.groupInsuranceContracts.gli.honorairesContratTtc
    );
  });

  it("an answer that is neither yes nor no leaves the GLI undecided, and holds back the rates", () => {
    // The property manager wrote their own answer instead of ticking. As long as it
    // does not decide, the decision stays null: the submission then sets NO
    // insurance question, rather than setting one at random.
    const t = translateMandateConditions(TERMS, withAnswer("gliAcceptee", "Le bailleur se décidera à la signature"));
    expect(t.decisions.gliSouhaitee).toBeNull();
    expect(t.parametres).not.toHaveProperty("mandat_gestion_assurance_gli_taux");
    expect(t.parametres).not.toHaveProperty("mandat_gestion_assurance_gli_complementaire_taux");
  });

  it("a GLI never offered leaves no GLI decision", () => {
    // "Non" to the offer: no GLI block at all, neither "yes" nor "no".
    // A FALSE decision would write in the mandate that the landlord declined an
    // insurance never presented to them.
    const notOffered = mandateConditionsForFile(TERMS, false)
      .filter((c) => c.cle === "gliProposee")
      .map((c) => ({ ...c, reponse: "Non" }));
    const t = translateMandateConditions(TERMS, notOffered);
    expect(t.decisions.gliSouhaitee).toBeUndefined();
    expect(t.parametres).toEqual({});
  });

  it("the chosen group contract drives rental vacancy, number included", () => {
    const contract = mandateConditionsForFile(TERMS, false).find((c) => c.cle === "contratGroupe")!;
    // The second choice of the list is the contract that ALSO covers vacancy.
    const vacancyChoice = contract.choix![1];
    expect(vacancyChoice).toContain(GROUP_INSURANCE_CONTRACTS.gliVacance.numero);
    const withVacancy = translateMandateConditions(TERMS, [{ ...contract, reponse: vacancyChoice }]);
    expect(withVacancy.decisions.vacanceLocativeSouhaitee).toBe(true);
    // The proposed answer only covers unpaid rent.
    expect(translateMandateConditions(TERMS, [contract]).decisions.vacanceLocativeSouhaitee).toBe(false);
  });
});

describe("an unreadable number does not go out as 0: it is reported", () => {
  const defaultConditions = mandateConditionsForFile(TERMS, false);
  const term = defaultConditions.find((c) => c.cle === "dureeMandat")!;
  const worksCeiling = defaultConditions.find((c) => c.cle === "plafondTravaux")!;

  it("a term written in words does not go out, it is reported in nonTraduites", () => {
    // ⚠ The field expects a NUMBER of months. An answer without digits would go
    // out as 0: a zero-month mandate that nothing on screen would contradict.
    const answer = "deux ans, reconduits tacitement";
    const t = translateMandateConditions(TERMS, [{ ...term, reponse: answer }]);
    expect(t.parametres).toEqual({});
    expect(t.nonTraduites).toEqual([{ cle: "dureeMandat", question: term.question, reponse: answer }]);
  });

  it("an overlong entry that no number can hold is reported too", () => {
    // A key held down: the run of digits exceeds what a number
    // can represent. It is reported instead of going out distorted.
    const answer = "9".repeat(400);
    const t = translateMandateConditions(TERMS, [{ ...term, reponse: answer }]);
    expect(t.parametres).toEqual({});
    expect(t.nonTraduites.map((n) => n.cle)).toEqual(["dureeMandat"]);
  });

  it("the term takes the FIRST number of the sentence, trailing mentions do not change it", () => {
    // "24 mois, tacite reconduction par périodes de 24 mois, 96 mois au
    // total, soit 8 ans": 24 goes out, not 96 or 8.
    expect(translateMandateConditions(TERMS, [term]).parametres.mandat_duree).toBe(24);
  });

  it("the works ceiling in words is NEVER reported as lost", () => {
    // ⚠ It is not a lost answer: as long as the rule speaks in
    // percent or in words, the sending computation sets the ceiling
    // from the rent. Reporting it as "untranslated" would send the
    // property manager to correct a line that is fine.
    const inPercent = translateMandateConditions(TERMS, [worksCeiling]);
    expect(inPercent.parametres).toEqual({});
    expect(inPercent.nonTraduites).toEqual([]);

    // Even without a single digit in the answer.
    const withoutDigits = translateMandateConditions(TERMS, [
      { ...worksCeiling, reponse: "Accord préalable du bailleur pour tout travaux" },
    ]);
    expect(withoutDigits.parametres).toEqual({});
    expect(withoutDigits.nonTraduites).toEqual([]);
  });

  it("a works ceiling typed in euros goes out as is", () => {
    // ⚠ "30 % du loyer" contains 30: taking it as an amount would send
    // 30 € of authorised works. Only a TYPED amount goes out as an amount.
    const t = translateMandateConditions(TERMS, [{ ...worksCeiling, reponse: "600" }]);
    expect(t.parametres).toEqual({ mandat_gestion_travaux_plafond: 600 });
    expect(t.nonTraduites).toEqual([]);
  });
});
