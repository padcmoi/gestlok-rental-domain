/**
 * DO THE SCREEN 3 CONDITIONS REALLY GO OUT, AND TO THE RIGHT PLACE?
 *
 * Three blocking findings of the 16/08/2026 audit are pinned here:
 *  - the conditions went out under their internal names, which MyNotary ignores;
 *  - the management rate stayed at the agency's fixed rate;
 *  - the GP1 letting condition (« Offert ») was ignored.
 */

import { describe, expect, it } from "vitest";
import { TERMS, DEFAULT_MANDATE_CONDITIONS } from "../fixtures/agency-terms";
import operationSchema from "../../src/mynotary/schemas/letting-operation.json";
import { translateMandateConditions, type MandateCondition } from "../../src/mandate/mandate-conditions";
import {
  gp1MandateConditions,
  inventoryInclusionFromFeeLabel,
  gp1MyNotaryOverrides,
  inventoryContradictionSentence,
  type Gp1ConditionsContext,
} from "../../src/mandate/gp1-mandate-conditions";
import { MYNOTARY_LINK_TYPE } from "../../src/mynotary/mynotary-record-links";

const OPERATION_IDS = new Set((operationSchema as { questions: Array<{ id: string }> }).questions.map((q) => q.id));

const CTX: Gp1ConditionsContext = {
  copropriete: true,
  honorairesGestionTotalTtc: 9.2,
  vacanceLocative: false,
  tauxGliDuDossier: null,
  libelleHonorairesLocation: "Un mois de loyer chargé",
  // A common case: the inventory included, the drafting billed on top.
  etatDesLieux: "inclus",
  redactionBail: { forme: "nonInclus", brut: "non_inclus" },
  loyerMensuel: 690,
  chargesMensuelles: 85,
  surfaceHabitable: 37.5,
  estBee: false,
};

/** File 6587: two principals who are natural persons, with no protective measure. */
const PRINCIPALS_6587 = [
  { nom: "Hugo Gilbert Fernand BRUNET", protection: null, societe: false },
  { nom: "Antoinette Louise LAMBERT", protection: null, societe: false },
];

describe("each condition knows where its answer goes", () => {
  it("no condition without a translation, and no invented identifier", () => {
    // ⚠ THE HEART OF THE FINDING: an identifier MyNotary does not know is
    // SILENTLY IGNORED on their side. Every 'parametre' channel must therefore point to
    // a question of the schema recorded on 28/07: nothing else proves anything.
    // And every 'lien' channel (since 15/09/2026) must name a link type
    // RECORDED on their organisation, never a guessed type.
    for (const c of [
      ...DEFAULT_MANDATE_CONDITIONS,
      ...gp1MandateConditions(TERMS, CTX),
      ...gp1MandateConditions(TERMS, { ...CTX, mandants: PRINCIPALS_6587 }),
    ]) {
      expect(c.traduction, `condition ${c.cle} sans traduction`).toBeDefined();
      if (c.traduction.canal === "parametre") {
        expect(OPERATION_IDS.has(c.traduction.id), `${c.cle} vise « ${c.traduction.id} », inconnu du schéma MyNotary`).toBe(true);
      }
      if (c.traduction.canal === "lien") {
        expect(
          (Object.values(MYNOTARY_LINK_TYPE) as string[]).includes(c.traduction.lien),
          `${c.cle} déclare « ${c.traduction.lien} », type de lien non relevé`
        ).toBe(true);
        expect(c.traduction.mandant.trim()).not.toBe("");
      }
    }
  });

  it("translates the answers into MyNotary values (day, premium, duration)", () => {
    // ⚠ The GLI is accepted BY DEFAULT since 16/08/2026 (the agency's request):
    // the group contract rate goes out without having to tick anything.
    const t = translateMandateConditions(TERMS, gp1MandateConditions(TERMS, CTX));
    expect(t.parametres["mandat_gestion_reversement_jour"]).toBe("8");
    expect(t.parametres["mandat_gestion_assurance_gli_taux"]).toBe(2.6);
    expect(t.parametres["mandat_duree"]).toBe(24);
  });

  it("sets NO GLI rate as soon as the landlord refuses it", () => {
    // ⚠ THE SAFEGUARD STAYS, for the case where it protects: a premium rate set
    // without a GLI block would write a price for an insurance nobody has
    // taken out. The manager who unticks it must take everything with it.
    for (const refusal of ["Non", "À demander au bailleur"]) {
      const conditions = gp1MandateConditions(TERMS, CTX).map((c) => (c.cle === "gliAcceptee" ? { ...c, reponse: refusal } : c));
      const t = translateMandateConditions(TERMS, conditions);
      expect(t.parametres["mandat_gestion_assurance_gli_taux"]).toBeUndefined();
      expect(t.parametres["mandat_gestion_assurance_gli_complementaire_taux"]).toBeUndefined();
    }
  });

  it("internal answers are NAMED, never silently lost", () => {
    const t = translateMandateConditions(TERMS, gp1MandateConditions(TERMS, CTX));
    const keys = t.internes.map((i) => i.cle);
    expect(keys).toContain("mandataire");
    expect(keys).toContain("mediateur");
    // ⚠ The lease drafting DOES NOT GO OUT, and the screen must say so: the only
    // nearby MyNotary question is an AMOUNT already set at sending.
    expect(keys).toContain("redactionBail");
    const drafting = t.internes.find((i) => i.cle === "redactionBail")!;
    expect(drafting.pourquoi).toContain("honoraires_prestation_redaction_bailleur");
  });
});

describe("the management rate comes from the file, no longer from the agency's fixed rate", () => {
  it("splits the GP1 total: 9.2 % in the file makes 6 % of management", () => {
    const management = gp1MandateConditions(TERMS, CTX).find((c) => c.cle === "honorairesGestion")!;
    expect(management.reponse).toBe("6 % TTC");
    expect(management.origine).toBe("gp1");
    const t = translateMandateConditions(TERMS, [management]);
    expect(t.parametres["mandat_gestion_honoraires_pourcentage"]).toBe(6);
  });

  it("GP1 silent: the question is asked and BLOCKS, never the agency's default rate", () => {
    const management = gp1MandateConditions(TERMS, {
      ...CTX,
      honorairesGestionTotalTtc: null,
    }).find((c) => c.cle === "honorairesGestion")!;
    expect(management.reponse).toBe("À demander au gestionnaire");
    expect(management.bloquant).toBe(true);
    // A placeholder value is not translated: nothing goes out.
    expect(translateMandateConditions(TERMS, [management]).parametres["mandat_gestion_honoraires_pourcentage"]).toBeUndefined();
  });
});

describe("the GP1 letting condition is READ", () => {
  it("« Offert » comes out as is, never replaced by one month of rent", () => {
    const c = gp1MandateConditions(TERMS, {
      ...CTX,
      libelleHonorairesLocation: "Offert",
    }).find((x) => x.cle === "honorairesLocation")!;
    expect(c.origine).toBe("gp1");
    expect(c.reponse.toLowerCase()).toContain("offert");
  });

  it("« Un mois de loyer chargé » is computed with its working", () => {
    const c = gp1MandateConditions(TERMS, CTX).find((x) => x.cle === "honorairesLocation")!;
    // 690 + 85: the calculation is shown, not just the result.
    expect(c.reponse).toContain("775");
  });

  it("a label not understood becomes a question again, not an agency rule", () => {
    const c = gp1MandateConditions(TERMS, {
      ...CTX,
      libelleHonorairesLocation: "Selon accord oral avec le bailleur",
    }).find((x) => x.cle === "honorairesLocation")!;
    expect(c.reponse).toBe("À demander au gestionnaire");
  });
});

describe("the inventory is written next to the amount", () => {
  /** A file with « 760 » to the landlord, inventory NOT included. */
  const FILE_760 = {
    ...CTX,
    libelleHonorairesLocation: "760",
    etatDesLieux: "nonInclus",
  } satisfies Gp1ConditionsContext;

  it("« 760 » becomes « 760 (état des lieux NON inclus, facturé en sus) »", () => {
    // ⚠ AN AMOUNT ALONE DOES NOT SAY WHAT IT COVERS: « 760 » all inclusive and
    // « 760 » plus the inventory are two different mandates.
    const c = gp1MandateConditions(TERMS, FILE_760).find((x) => x.cle === "honorairesLocation")!;
    expect(c.reponse).toContain("760 (état des lieux NON inclus, facturé en sus)");
    expect(c.precision).toContain("n'est PAS compris dans ce montant");
  });

  it("says « inclus » when the file checkbox says so", () => {
    const c = gp1MandateConditions(TERMS, CTX).find((x) => x.cle === "honorairesLocation")!;
    expect(c.reponse).toContain("(état des lieux inclus)");
    expect(c.precision).toContain("est COMPRIS dans ce montant");
  });

  it("empty checkbox: the condition SAYS so and the question stays open", () => {
    // The agency rule does not answer in place of the file.
    const c = gp1MandateConditions(TERMS, {
      ...FILE_760,
      etatDesLieux: "nonRenseigne",
    }).find((x) => x.cle === "honorairesLocation")!;
    expect(c.reponse).toContain("GP1 ne dit pas s'il est compris");
    expect(c.precision).toContain("La question reste ouverte");
  });

  it("the placeholder value stays intact, the mention goes into the details", () => {
    // ⚠ « À demander au gestionnaire » is what PREVENTS an unarbitrated answer
    // from going out (translateMandateConditions recognises it at the start of the
    // sentence): sticking a mention onto it would make it unrecognisable.
    const c = gp1MandateConditions(TERMS, {
      ...CTX,
      libelleHonorairesLocation: "Selon accord oral avec le bailleur",
      etatDesLieux: "nonInclus",
    }).find((x) => x.cle === "honorairesLocation")!;
    expect(c.reponse).toBe("À demander au gestionnaire");
    expect(c.precision).toContain("n'est PAS compris dans ce montant");
  });
});

describe("the checkbox and the label contradict each other: we SAY so, we do not decide", () => {
  it("reads what the label says about itself", () => {
    expect(inventoryInclusionFromFeeLabel("824 EDL inclus")).toBe("inclus");
    expect(inventoryInclusionFromFeeLabel("786 EDL inclus")).toBe("inclus");
    expect(inventoryInclusionFromFeeLabel("6€ + 3€m2 EDL")).toBe("enSus");
    expect(inventoryInclusionFromFeeLabel("Offert (sauf EDL à 3€/m2)")).toBe("enSus");
    // Silence is not a disagreement.
    expect(inventoryInclusionFromFeeLabel("Un mois de loyer chargé")).toBeNull();
    expect(inventoryInclusionFromFeeLabel(null)).toBeNull();
  });

  it("is not fooled by an « incluses » that is not about the inventory", () => {
    // ⚠ Without the safeguard, « 12% TTC du loyer annuel charges incluses »
    // would announce a contradiction on a perfectly sound file.
    expect(inventoryInclusionFromFeeLabel("12% TTC du loyer annuel charges incluses")).toBeNull();
    expect(inventoryContradictionSentence("12% TTC du loyer annuel charges incluses", "nonInclus")).toBeNull();
  });

  it("« 824 EDL inclus » with the checkbox at NOT included: contradiction flagged", () => {
    const c = gp1MandateConditions(TERMS, {
      ...CTX,
      libelleHonorairesLocation: "824 EDL inclus",
      etatDesLieux: "nonInclus",
    }).find((x) => x.cle === "honorairesLocation")!;
    expect(c.precision).toContain("CONTRADICTION DANS GP1");
    expect(c.precision).toContain("824 EDL inclus");
    expect(c.precision).toContain("Le module ne tranche pas");
  });

  it("« 6€ + 3€m2 EDL » with the checkbox at included: contradiction flagged", () => {
    const c = gp1MandateConditions(TERMS, {
      ...CTX,
      libelleHonorairesLocation: "6€ + 3€m2 EDL",
      etatDesLieux: "inclus",
    }).find((x) => x.cle === "honorairesLocation")!;
    expect(c.precision).toContain("CONTRADICTION DANS GP1");
  });

  it("no contradiction when both say the same thing", () => {
    expect(inventoryContradictionSentence("824 EDL inclus", "inclus")).toBeNull();
    expect(inventoryContradictionSentence("6€ + 3€m2 EDL", "nonInclus")).toBeNull();
    // Without a filled checkbox, there is nothing to contradict.
    expect(inventoryContradictionSentence("824 EDL inclus", "nonRenseigne")).toBeNull();
  });
});

describe("the lease drafting follows `bail_price`, never an assumption", () => {
  const draftingCondition = (leaseDrafting: Gp1ConditionsContext["redactionBail"]) =>
    gp1MandateConditions(TERMS, { ...CTX, redactionBail: leaseDrafting }).find((x) => x.cle === "redactionBail")!;

  it("« non_inclus »: billed on top, at the agency rate of 65 € TTC", () => {
    // ⚠ The rate exists nowhere in GP1: GP1 only says who pays.
    const c = draftingCondition({ forme: "nonInclus", brut: "non_inclus" });
    expect(c.reponse).toBe("Facturée en sus : 65 € TTC");
    expect(c.origine).toBe("gp1");
    expect(c.precision).toContain("GP1 ne porte aucun montant");
  });

  it("« inclus »: included in the fees, and the amount set is flagged", () => {
    const c = draftingCondition({ forme: "inclus", brut: "inclus" });
    expect(c.reponse).toBe("Incluse dans les honoraires de location");
    expect(c.origine).toBe("gp1");
    // ⚠ FINDING: the mandate sets the 65 € whatever `bail_price` is.
    expect(c.precision).toContain("pose malgré tout 65 € TTC");
  });

  it("« offert »: offered, with the same alert on the amount set", () => {
    const c = draftingCondition({ forme: "offert", brut: "offert" });
    expect(c.reponse).toBe("Offerte");
    expect(c.precision).toContain("pose malgré tout 65 € TTC");
  });

  it("« reprise_gestion »: GP1 files the case, it does not say what is billed", () => {
    const c = draftingCondition({ forme: "repriseGestion", brut: "reprise_gestion" });
    expect(c.reponse).toBe("Reprise de gestion");
    expect(c.precision).toContain("à confirmer par le gestionnaire");
  });

  it("GP1 silent: the question is asked, and the blank is not held against anyone", () => {
    // ⚠⚠ The option is about a year old: an empty file is a file older than
    // it, not a data entry omission.
    const c = draftingCondition(null);
    expect(c.reponse).toBe("À demander au gestionnaire");
    expect(c.origine).toBe("bailleur");
    expect(c.precision).toContain("CE N’EST PAS UN OUBLI DE SAISIE");
    // Nothing goes out until someone has answered.
    expect(translateMandateConditions(TERMS, [c]).internes.map((i) => i.cle)).not.toContain("redactionBail");
  });

  it("an unrecorded value becomes a question again, with its spelling", () => {
    const c = draftingCondition({ forme: "inconnu", brut: "a_la_carte" });
    expect(c.reponse).toBe("À demander au gestionnaire");
    expect(c.precision).toContain("a_la_carte");
  });

  it("offers the four possible answers, plus the placeholder", () => {
    const c = draftingCondition({ forme: "inclus", brut: "inclus" });
    expect(c.choix).toEqual([
      "Incluse dans les honoraires de location",
      "Facturée en sus : 65 € TTC",
      "Offerte",
      "Reprise de gestion",
      "À demander au gestionnaire",
    ]);
  });
});

describe("the legal maximum is recalled next to the GP1 condition", () => {
  // A trial file: 44.36 m², GP1 condition at 12 €/m².
  const PER_SQUARE_METRE = {
    ...CTX,
    libelleHonorairesLocation: "12 €/m²",
    surfaceHabitable: 44.36,
  };

  it("computes the cap and the gap, never a rate alone", () => {
    // ⚠ THE AGENCY'S REQUEST: the file condition is NOT the legal maximum.
    // 13.12 €/m² in a tight zone (10.09 drafting + 3.03 inventory) make
    // 582.00 € for 44.36 m², against 532.32 € in the file.
    const c = gp1MandateConditions(TERMS, {
      ...PER_SQUARE_METRE,
      zone: "tendue",
    }).find((x) => x.cle === "honorairesLocation")!;
    expect(c.precision).toContain("13,12 €/m²");
    expect(c.precision).toContain("582,00 € pour 44,36 m²");
    expect(c.precision).toContain("en dessous de 49,68 €");
    // A cap is not a due: the sentence never suggests matching it.
    expect(c.precision).toContain("un plafond n'est pas un dû");
  });

  it("flags the excess when the GP1 condition is above", () => {
    const c = gp1MandateConditions(TERMS, {
      ...PER_SQUARE_METRE,
      libelleHonorairesLocation: "16 €/m²",
      zone: "tendue",
    }).find((x) => x.cle === "honorairesLocation")!;
    // 44.36 × 16 = 709.76 € against 582.00 € allowed.
    expect(c.precision).toContain("dépasse ce maximum de 127,76 €");
  });

  it("SHOWS NOTHING without a zone: better silent than wrong", () => {
    // ⚠ A cap computed on an assumed zone would suggest a right that does
    // not exist, in either direction.
    const c = gp1MandateConditions(TERMS, PER_SQUARE_METRE).find((x) => x.cle === "honorairesLocation")!;
    expect(c.precision).not.toContain("Plafond légal");
  });

  it("shows nothing without a surface area, even with the zone", () => {
    const c = gp1MandateConditions(TERMS, {
      ...PER_SQUARE_METRE,
      surfaceHabitable: null,
      zone: "tendue",
    }).find((x) => x.cle === "honorairesLocation")!;
    expect(c.precision).not.toContain("Plafond légal");
  });

  it("the cap is shown even when the GP1 condition remains to be specified", () => {
    // The question to the manager keeps its maximum in sight; without a
    // GP1 amount, no gap is announced.
    const c = gp1MandateConditions(TERMS, {
      ...PER_SQUARE_METRE,
      libelleHonorairesLocation: "Selon accord oral avec le bailleur",
      zone: "tendue",
    }).find((x) => x.cle === "honorairesLocation")!;
    expect(c.reponse).toBe("À demander au gestionnaire");
    expect(c.precision).toContain("582,00 € pour 44,36 m²");
    expect(c.precision).not.toContain("en dessous de");
  });
});

describe("the works cap goes out as a figure", () => {
  it("computes 30 % of the rent when nobody has changed it", () => {
    const t = gp1MyNotaryOverrides(TERMS, gp1MandateConditions(TERMS, CTX), 690);
    expect(t.parametres["mandat_gestion_travaux_plafond"]).toBe(207);
  });

  it("an amount entered by the manager wins", () => {
    const conditions: MandateCondition[] = gp1MandateConditions(TERMS, CTX).map((c) =>
      c.cle === "plafondTravaux" ? { ...c, reponse: "275 € TTC" } : c
    );
    const t = gp1MyNotaryOverrides(TERMS, conditions, 690);
    expect(t.parametres["mandat_gestion_travaux_plafond"]).toBe(275);
  });
});

describe("legal capacity: one line per principal, a declared link", () => {
  const capacities = (ctx: Gp1ConditionsContext) =>
    gp1MandateConditions(TERMS, ctx).filter((c) => c.cle.startsWith("capaciteJuridique:"));

  it("offers « Oui » for each principal who is a natural person with no measure in the deed", () => {
    const lines = capacities({ ...CTX, mandants: PRINCIPALS_6587 });
    expect(lines.map((c) => c.cle)).toEqual([
      "capaciteJuridique:Hugo Gilbert Fernand BRUNET",
      "capaciteJuridique:Antoinette Louise LAMBERT",
    ]);
    for (const c of lines) {
      expect(c.question).toMatch(/^Capacité juridique de /);
      expect(c.reponse).toBe("Oui");
      expect(c.choix).toEqual(["Oui", "Non"]);
      expect(c.origine).toBe("calcul");
      expect(c.bloquant).toBeFalsy();
      expect(c.precision).toContain("l'acte n'en mentionne aucun");
      expect(c.traduction).toEqual({
        canal: "lien",
        lien: "AUCUN_REGIME_PROTECTION",
        mandant: c.cle.slice("capaciteJuridique:".length),
      });
    }
  });

  it("a principal under curatorship gets the answer No and a detail citing the measure", () => {
    const [c] = capacities({
      ...CTX,
      mandants: [
        {
          nom: "Jean DUPONT",
          protection: "curatelle renforcée, jugement du 09/11/2021",
          societe: false,
        },
      ],
    });
    expect(c?.reponse).toBe("Non");
    expect(c?.precision).toContain("curatelle renforcée, jugement du 09/11/2021");
    expect(c?.precision).toContain("Rien ne sera déclaré");
    expect(c?.precision).toContain("le jugement est à joindre chez MyNotary");
    // Nothing is declared for him.
    expect(translateMandateConditions(TERMS, [c]).liens.capaciteJuridique).toEqual([{ mandant: "Jean DUPONT", declarer: false }]);
  });

  it("⚠⚠ SIXTEENTH ROUND (kept 4): a principal named only by GP1 (the deed does not name them) gets « Non » and a help text saying so, never « l'acte n'en mentionne aucun »", () => {
    const [fromDeed, fromGp1] = capacities({
      ...CTX,
      mandants: [
        { nom: "Jean Pierre MARTIN", protection: null, societe: false, origine: "acte" },
        { nom: "Jean Pierre DURAND", protection: null, societe: false, origine: "gp1" },
      ],
    });
    expect(fromDeed?.reponse).toBe("Oui");
    expect(fromDeed?.precision).toContain("Aucun régime de protection (l'acte n'en mentionne aucun)");
    expect(fromGp1?.reponse).toBe("Non");
    expect(fromGp1?.precision).toBe(
      "L'acte ne nomme pas ce mandant : il vient de GP1 seul. Son identité est à trancher pièces ouvertes avant de le déclarer capable ; répondez « Oui » seulement si vous savez qu'il signe et qu'aucune mesure de protection ne le concerne."
    );
    expect(fromGp1?.precision).not.toContain("l'acte n'en mentionne aucun");
    expect(translateMandateConditions(TERMS, [fromDeed, fromGp1]).liens.capaciteJuridique).toEqual([
      { mandant: "Jean Pierre MARTIN", declarer: true },
      { mandant: "Jean Pierre DURAND", declarer: false },
    ]);
    // Without an origin (earlier calls): nothing changes.
    expect(capacities({ ...CTX, mandants: [{ nom: "Jean Pierre DURAND", protection: null, societe: false }] })[0]?.reponse).toBe(
      "Oui"
    );
  });

  it("a company has no line: its representative is the one who signs", () => {
    const lines = capacities({
      ...CTX,
      mandants: [
        { nom: "SCI HDV", protection: null, societe: true },
        { nom: "Delphine LE NY", protection: null, societe: false },
      ],
    });
    expect(lines.map((c) => c.cle)).toEqual(["capaciteJuridique:Delphine LE NY"]);
  });

  it("translateMandateConditions returns liens.capaciteJuridique with declarer false when the manager answers No", () => {
    const conditions = gp1MandateConditions(TERMS, { ...CTX, mandants: PRINCIPALS_6587 }).map((c) =>
      c.cle === "capaciteJuridique:Antoinette Louise LAMBERT" ? { ...c, reponse: "Non" } : c
    );
    const t = translateMandateConditions(TERMS, conditions);
    expect(t.liens.capaciteJuridique).toEqual([
      { mandant: "Hugo Gilbert Fernand BRUNET", declarer: true },
      { mandant: "Antoinette Louise LAMBERT", declarer: false },
    ]);
    // Nothing goes out under a question identifier: it is a link, not a parameter.
    expect(Object.keys(t.parametres).some((id) => /capacite/i.test(id))).toBe(false);
    // And the link does not count among the internal answers « qui ne partent pas ».
    expect(t.internes.map((i) => i.cle).some((key) => key.startsWith("capaciteJuridique"))).toBe(false);
  });

  it("⚠ replaces the generic line « Capacité juridique du mandant » as soon as a principal is known", () => {
    // Since 15/09/2026 the answer GOES OUT (link): a line that still said
    // « à saisir dans MyNotary » would make the manager re-enter what is already declared.
    const withIt = gp1MandateConditions(TERMS, { ...CTX, mandants: PRINCIPALS_6587 }).map((c) => c.cle);
    expect(withIt).not.toContain("capaciteJuridique");
    // Without a known principal, the generic line stays, as before.
    const withoutIt = gp1MandateConditions(TERMS, CTX).map((c) => c.cle);
    expect(withoutIt).toContain("capaciteJuridique");
    expect(withoutIt.some((key) => key.startsWith("capaciteJuridique:"))).toBe(false);
  });
});

describe("⚠⚠ DECISION 17 (21/09/2026): power of attorney, one line per principal, company included, a declared link for the contract", () => {
  const powersOfAttorney = (ctx: Gp1ConditionsContext) =>
    gp1MandateConditions(TERMS, ctx).filter((c) => c.cle.startsWith("procuration:"));

  it("offers « Aucune (le mandant signe lui-même) » for each principal of the deed, principal company included", () => {
    const lines = powersOfAttorney({
      ...CTX,
      mandants: [...PRINCIPALS_6587, { nom: "SCI HDV", protection: null, societe: true }],
    });
    expect(lines.map((c) => c.cle)).toEqual([
      "procuration:Hugo Gilbert Fernand BRUNET",
      "procuration:Antoinette Louise LAMBERT",
      "procuration:SCI HDV",
    ]);
    for (const c of lines) {
      expect(c.question).toMatch(/^Procuration de /);
      expect(c.reponse).toBe("Aucune (le mandant signe lui-même)");
      expect(c.choix).toEqual(["Aucune (le mandant signe lui-même)", "Ne rien déclarer"]);
      expect(c.origine).toBe("calcul");
      expect(c.bloquant).toBeFalsy();
      expect(c.traduction).toEqual({ canal: "lien", lien: "AUCUN_PROCURATION", mandant: c.cle.slice("procuration:".length) });
    }
    expect(lines[2]?.precision).toContain("La société signe par son représentant légal");
    expect(lines[0]?.precision).toContain("Le mandant signe lui-même");
    // What goes out: « aucune procuration » for each, in decisions.procuration.
    expect(translateMandateConditions(TERMS, lines).liens.procuration).toEqual([
      { mandant: "Hugo Gilbert Fernand BRUNET", declarer: true },
      { mandant: "Antoinette Louise LAMBERT", declarer: true },
      { mandant: "SCI HDV", declarer: true },
    ]);
  });

  it("a principal named only by GP1 gets « Ne rien déclarer », and nothing goes out for them", () => {
    const [fromDeed, fromGp1] = powersOfAttorney({
      ...CTX,
      mandants: [
        { nom: "Jean Pierre MARTIN", protection: null, societe: false, origine: "acte" },
        { nom: "Jean Pierre DURAND", protection: null, societe: false, origine: "gp1" },
      ],
    });
    expect(fromDeed?.reponse).toBe("Aucune (le mandant signe lui-même)");
    expect(fromGp1?.reponse).toBe("Ne rien déclarer");
    expect(fromGp1?.precision).toContain("L'acte ne nomme pas ce mandant");
    expect(translateMandateConditions(TERMS, [fromDeed, fromGp1]).liens.procuration).toEqual([
      { mandant: "Jean Pierre MARTIN", declarer: true },
      { mandant: "Jean Pierre DURAND", declarer: false },
    ]);
  });

  it("the manager answer « Ne rien déclarer » declares nothing, and nothing goes out under a question identifier", () => {
    const conditions = gp1MandateConditions(TERMS, { ...CTX, mandants: PRINCIPALS_6587 }).map((c) =>
      c.cle === "procuration:Antoinette Louise LAMBERT" ? { ...c, reponse: "Ne rien déclarer" } : c
    );
    const t = translateMandateConditions(TERMS, conditions);
    expect(t.liens.procuration).toEqual([
      { mandant: "Hugo Gilbert Fernand BRUNET", declarer: true },
      { mandant: "Antoinette Louise LAMBERT", declarer: false },
    ]);
    expect(Object.keys(t.parametres).some((id) => /procuration/i.test(id))).toBe(false);
    expect(t.internes.map((i) => i.cle).some((key) => key.startsWith("procuration"))).toBe(false);
  });

  it("⚠ replaces the generic line « Le mandant donne-t-il procuration ? » as soon as a principal is known; without a principal, it stays, internal", () => {
    const withIt = gp1MandateConditions(TERMS, { ...CTX, mandants: PRINCIPALS_6587 }).map((c) => c.cle);
    expect(withIt).not.toContain("procurationMandant");
    const withoutIt = gp1MandateConditions(TERMS, CTX);
    expect(withoutIt.map((c) => c.cle)).toContain("procurationMandant");
    expect(withoutIt.some((c) => c.cle.startsWith("procuration:"))).toBe(false);
    expect(translateMandateConditions(TERMS, withoutIt).internes.map((i) => i.cle)).toContain("procurationMandant");
  });
});

describe("the two answers MyNotary left orange: the marital status and the PNO acceptance", () => {
  const SILENT = [
    { nom: "Claire Marie TESTARD", protection: null, societe: false, situationActe: null, situationGp1: "Célibataire" },
  ];

  it("asks the marital status of a principal the deed says nothing about, GP1's word only as a hint", () => {
    const line = gp1MandateConditions(TERMS, { ...CTX, mandants: SILENT }).find((c) => c.cle.startsWith("situationMaritale:"));
    expect(line?.question).toBe("Situation maritale de Claire Marie TESTARD");
    expect(line?.reponse).toBe("À confirmer");
    expect(line?.precision).toContain("GP1 dit « Célibataire »");
    // Not answered: nothing goes out, GP1 alone still sends nothing (decisions 15 and 16 a).
    expect(translateMandateConditions(TERMS, [line as MandateCondition]).liens.situationMaritale).toEqual([]);
  });

  it("sends the status the manager answered, as a MyNotary code", () => {
    const line = gp1MandateConditions(TERMS, { ...CTX, mandants: SILENT }).find((c) => c.cle.startsWith("situationMaritale:"));
    const t = translateMandateConditions(TERMS, [{ ...(line as MandateCondition), reponse: "Pacsé(e)" }]);
    expect(t.liens.situationMaritale).toEqual([{ mandant: "Claire Marie TESTARD", situation: "pacse" }]);
  });

  it("asks nothing when the deed states the status, or for a couple, or for a company", () => {
    const lines = gp1MandateConditions(TERMS, {
      ...CTX,
      mandants: [
        { nom: "Paul DUBOIS", protection: null, societe: false, situationActe: "Célibataire" },
        { nom: "Jeanne ROUX", protection: null, societe: false, situationActe: null, enCouple: true },
        { nom: "SCI DES TILLEULS", protection: null, societe: true, situationActe: null },
      ],
    });
    expect(lines.filter((c) => c.cle.startsWith("situationMaritale:"))).toEqual([]);
  });

  it("asks the PNO acceptance only when the file holds no PNO certificate of the landlord", () => {
    expect(gp1MandateConditions(TERMS, CTX).some((c) => c.cle === "pnoAcceptee")).toBe(false);
    expect(gp1MandateConditions(TERMS, { ...CTX, pnoAuDossier: true }).some((c) => c.cle === "pnoAcceptee")).toBe(false);
    const line = gp1MandateConditions(TERMS, { ...CTX, pnoAuDossier: false }).find((c) => c.cle === "pnoAcceptee");
    expect(line?.reponse).toBe("À demander au bailleur");
    const asked = translateMandateConditions(TERMS, [line as MandateCondition]);
    expect(asked.decisions.pnoGestlokAdhesion).toBeUndefined();
    expect(
      translateMandateConditions(TERMS, [{ ...(line as MandateCondition), reponse: "Oui" }]).decisions.pnoGestlokAdhesion
    ).toBe(true);
    expect(
      translateMandateConditions(TERMS, [{ ...(line as MandateCondition), reponse: "Non" }]).decisions.pnoGestlokAdhesion
    ).toBe(false);
  });
});
