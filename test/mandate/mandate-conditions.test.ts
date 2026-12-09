import { describe, expect, it } from "vitest";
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

describe("the group contract follows rental vacancy", () => {
  it("the contract choice follows rental vacancy, number AND rate together", () => {
    // ⚠ The trap would be sending one contract's number with the other's
    // rate: the landlord attached to a cover that is not theirs.
    expect(groupInsuranceContractFor(TERMS, false)).toBe(GROUP_INSURANCE_CONTRACTS.gli);
    expect(groupInsuranceContractFor(TERMS, true)).toBe(GROUP_INSURANCE_CONTRACTS.gliVacance);
    expect(groupInsuranceContractFor(TERMS, true).numero).not.toBe(groupInsuranceContractFor(TERMS, false).numero);
    expect(groupInsuranceContractFor(TERMS, true).primeAuMandat).not.toBe(groupInsuranceContractFor(TERMS, false).primeAuMandat);
  });
});

describe("what is standing and what is not", () => {
  it("no longer asks whether the PNO was discussed", () => {
    // ⚠ Question removed on 16/08/2026 (the agency: "you already have a PNO […]
    // remove that point"). The drafting software record stays, the QUESTION goes.
    expect(mandateConditionsForFile(TERMS, false).find((c) => c.cle === "pnoProposee")).toBeUndefined();
  });

  it("proposes the GLI as accepted by default", () => {
    // The agency's usual case: offered AND accepted. The property manager
    // unticks it for a landlord who declines.
    const conditions = mandateConditionsForFile(TERMS, true);
    expect(conditions.find((c) => c.cle === "gliProposee")?.reponse).toBe("Oui");
    expect(conditions.find((c) => c.cle === "gliAcceptee")?.reponse).toBe("Oui");
  });

  it("does NOT fix what depends on the property", () => {
    // ⚠ Ticked in the drafting software, but true for THAT property only. Fixed, they
    // would write in every mandate that the property is not in a condominium
    // and that an energy performance certificate exists, even where false.
    expect(PROPERTY_DEPENDENT_MANDATE_QUESTIONS).toContain("Le bien est-il situé dans une copropriété ?");
    expect(PROPERTY_DEPENDENT_MANDATE_QUESTIONS).toContain("Un DPE a-t-il été établi ?");
  });

  it("keeps the list of questions decided file by file", () => {
    expect(PER_FILE_MANDATE_QUESTIONS.length).toBe(6);
    expect(PER_FILE_MANDATE_QUESTIONS.join(" ")).toContain("conventionnement");
  });
});

describe("the validation window stays consistent", () => {
  it("does not show the condominium use on a single-owner building", () => {
    const keys = mandateConditionsForFile(TERMS, false).map((c) => c.cle);
    expect(keys).not.toContain("usageCopropriete");
    expect(mandateConditionsForFile(TERMS, true).map((c) => c.cle)).toContain("usageCopropriete");
  });

  it("shows the margin and the price of the GLI, arithmetic included", () => {
    // ⚠⚠ THIS TEST WAS REVERSED TWICE, AND THE LATEST VERSION IS THE RIGHT ONE.
    //
    // It first FORBADE showing the premium and the margin rates: the agency
    // had ruled out the price / cost / margin reasoning in the window. Then he
    // decided on 2026-08-15: "do what the mandate asks, so show the margin and the
    // price of the GLI." These two numbers ARE the two lines the mandate
    // prints, and the property manager must be able to correct them.
    //
    // So the test checks the opposite of what it used to: that the three
    // terms are there, and that their sum can be read.
    const displayedText = mandateConditionsForFile(TERMS, true)
      .flatMap((c) => [c.question, c.reponse, c.precision ?? ""])
      .join(" ");
    // ⚠ UPDATE OF 17/08/2026. The agency had the explanations removed from
    // the agency data page (the survey counts, the detailed arithmetic): the
    // property manager reads a condition, not the survey log. WHAT IS STILL
    // REQUIRED, and is the core of the decision
    // of 15/08: the TWO lines the mandate prints are displayed,
    // with their rates and the word "marge". Their sum is no longer written.
    expect(displayedText).toContain("2,6 %");
    expect(displayedText).toContain("0,60 %");
    expect(displayedText).toMatch(/marge/i);
  });

  it("proposes the 8th for the payout, and lets it be corrected", () => {
    // The day the agency writes in its mandates, proposed and never imposed.
    const j = mandateConditionsForFile(TERMS, false).find((c) => c.cle === "jourReversement")!;
    expect(j.reponse).toBe("8");
    expect(j.choix).toContain("5");
    expect(j.choix).toContain("28");
  });

  it("asks WHICH company carries the mandate, and blocks until known", () => {
    // ⚠ Professional card, financial guarantee, RCS, email: the whole
    // agent block depends on it, and no GP1 column says it.
    const m = mandateConditionsForFile(TERMS, false).find((c) => c.cle === "mandataire")!;
    // ⚠ THREE CASES, NOT TWO: `is_gest` also covers partners who
    // draft on their own account (partner agencies do appear among the
    // reviewed mandates). The flag proposes, it does not decide.
    expect(m.choix).toEqual(["AGENCE A", "AGENCE B", "Un partenaire, sur son propre compte"]);
    expect(m.bloquant).toBe(true);
  });

  it('treats "à établir" as a missing answer', () => {
    const incompleteKeys = unansweredMandateConditions(mandateConditionsForFile(TERMS, true)).map((c) => c.cle);
    expect(incompleteKeys).toContain("honorairesLocation");
    // (gliAcceptee answers "Oui" by default since 16/08: it is no
    // longer a missing answer.)
    expect(incompleteKeys).not.toContain("gliAcceptee");
  });
});

describe('the "lien" channel: the answer becomes a link to declare, never a parameter', () => {
  const capacityLine = (principal: string, answer: string) =>
    ({
      cle: `capaciteJuridique:${principal}`,
      question: `Capacité juridique de ${principal}`,
      reponse: answer,
      origine: "calcul",
      choix: ["Oui", "Non"],
      traduction: { canal: "lien", lien: "AUCUN_REGIME_PROTECTION", mandant: principal },
    }) satisfies MandateCondition;

  it('returns liens.capaciteJuridique, "Oui" = declare, "Non" = declare nothing', () => {
    const t = translateMandateConditions(TERMS, [capacityLine("Hugo BRUNET", "Oui"), capacityLine("Antoinette LAMBERT", "Non")]);
    expect(t.liens.capaciteJuridique).toEqual([
      { mandant: "Hugo BRUNET", declarer: true },
      { mandant: "Antoinette LAMBERT", declarer: false },
    ]);
    // Neither a parameter, nor internal, nor "untranslated": it is a link.
    expect(t.parametres).toEqual({});
    expect(t.internes).toEqual([]);
    expect(t.nonTraduites).toEqual([]);
  });

  it("a placeholder answer produces nothing, and the list always exists", () => {
    expect(translateMandateConditions(TERMS, [capacityLine("Hugo BRUNET", "À confirmer")]).liens.capaciteJuridique).toEqual([]);
    // With no link condition at all, the lists are empty, never missing:
    // the submission reads them without wondering whether they exist.
    expect(translateMandateConditions(TERMS, mandateConditionsForFile(TERMS, false)).liens).toEqual({
      capaciteJuridique: [],
      procuration: [],
      situationMaritale: [],
    });
  });

  /* ---- power of attorney, decision 17 of 21/09/2026 ---- */
  const powerOfAttorneyLine = (principal: string, answer: string) =>
    ({
      cle: `procuration:${principal}`,
      question: `Procuration de ${principal}`,
      reponse: answer,
      origine: "calcul",
      choix: [POWER_OF_ATTORNEY_ANSWER_NONE, POWER_OF_ATTORNEY_ANSWER_UNDECLARED],
      traduction: { canal: "lien", lien: "AUCUN_PROCURATION", mandant: principal },
    }) satisfies MandateCondition;

  it('returns liens.procuration: "Aucune (le mandant signe lui-même)" = declare, "Ne rien déclarer" = nothing, companies included', () => {
    const t = translateMandateConditions(TERMS, [
      powerOfAttorneyLine("Hugo BRUNET", POWER_OF_ATTORNEY_ANSWER_NONE),
      powerOfAttorneyLine("Antoinette LAMBERT", POWER_OF_ATTORNEY_ANSWER_UNDECLARED),
      powerOfAttorneyLine("SCI HDV", POWER_OF_ATTORNEY_ANSWER_NONE),
    ]);
    expect(t.liens.procuration).toEqual([
      { mandant: "Hugo BRUNET", declarer: true },
      { mandant: "Antoinette LAMBERT", declarer: false },
      { mandant: "SCI HDV", declarer: true },
    ]);
    // Never in the capacity list, neither a parameter nor internal.
    expect(t.liens.capaciteJuridique).toEqual([]);
    expect(t.parametres).toEqual({});
    expect(t.internes).toEqual([]);
    // A placeholder answer produces nothing.
    expect(translateMandateConditions(TERMS, [powerOfAttorneyLine("Hugo BRUNET", "À confirmer")]).liens.procuration).toEqual([]);
  });

  it('the generic "procurationMandant" line stays internal (nothing goes out) while no principal is known', () => {
    const t = translateMandateConditions(TERMS, mandateConditionsForFile(TERMS, false));
    expect(t.internes.map((i) => i.cle)).toContain("procurationMandant");
    expect(t.liens.procuration).toEqual([]);
  });
});
