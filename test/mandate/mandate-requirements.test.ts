import { describe, expect, it } from "vitest";
import {
  MANDATE_REQUIREMENTS,
  valuesToWriteBackToGp1,
  unextractableMandateRequirements,
  uncoveredMandateRequirements,
  mandateRequirementsForPrincipal,
  mandateRequirementsWithoutDocument,
  mandateRequirementCoverageFromRegistry,
  divergencesWithGp1,
  mandateRequirementStatesFromGp1,
  principalIsCompany,
  fullMandateReadingPlan,
  mandateReadingPlan,
  valuesReadForMandateRequirement,
  type MandateRequirementState,
} from "../../src/mandate/mandate-requirements";
import {
  registerDocumentReading,
  type RegisteredDocumentReading,
  type DocumentReadingRegistry,
} from "../../src/documents/document-reading-registry";

function states(coveredOnes: string[] = []) {
  return MANDATE_REQUIREMENTS.map((requirement) => ({ besoin: requirement, couvert: coveredOnes.includes(requirement.cle) }));
}

function only(keys: string[]) {
  return MANDATE_REQUIREMENTS.filter((b) => keys.includes(b.cle)).map((requirement) => ({
    besoin: requirement,
    couvert: false,
  }));
}

function document(p: Partial<RegisteredDocumentReading> & { documentId: string }) {
  return {
    libelleGed: "",
    nomFichier: "doc.pdf",
    nature: "autre",
    champs: {},
    luLe: "2026-08-14T10:00:00.000Z",
    ...p,
  } satisfies RegisteredDocumentReading;
}

// The documents as the DMS of file 6381 announces them.
const DMS_6381 = [
  { documentId: "d-acte", libelle: "Titre propriete" },
  { documentId: "d-cni", libelle: "Piece identite" },
  { documentId: "d-taxe", libelle: "Derniere taxe fonciere" },
  { documentId: "d-surface", libelle: "Diagnostic surface" },
  { documentId: "d-dpe", libelle: "DPE" },
  { documentId: "d-pno", libelle: "Attestation PNO" },
  { documentId: "d-rib", libelle: "RIB" },
];

describe("the requirements table", () => {
  it("covers the original engine's requirements, without duplicates", () => {
    // 25 on 15/08, then 32 on 16/08: the agency noticed that seven fields of the
    // standalone journey were missing here while GP1 already carried them - is
    // the property let, the rent, the charges, the letting permit, rent control,
    // the tax scheme, ongoing procedures.
    // ⚠ The number is not the invariant; the ABSENCE OF DUPLICATES is.
    // 31 since the Carrez area was removed (evening of 16/08/2026), 30 since
    // "Location en cours" was, a duplicate of "is the property currently let"
    // (17/08/2026), 31 since the mandate's deposit was added (25/08/2026,
    // the agency's request: a box after the rent and charges), 32 since the
    // principal's spouse was (26/08/2026: MyNotary requires it as soon as the
    // status is "married").
    // 34 since the building's SHARED EQUIPMENT (09/09/2026, the agency's request):
    // the "Équipements du logement et parties communes" box mixed two things with
    // neither the same owner nor the same obligations. It became "Équipements
    // privatifs du logement", and common equipment has its own box at
    // co-ownership level.
    expect(MANDATE_REQUIREMENTS).toHaveLength(34);
    expect(new Set(MANDATE_REQUIREMENTS.map((b) => b.cle)).size).toBe(MANDATE_REQUIREMENTS.length);
  });

  it("looks for the managing agent in the charge statement when GP1 lacks it", () => {
    // ⚠ This is the example the agency used to set THE process: you will not always
    // have the managing agent and the charges, but you will have a charge
    // statement where you can find them.
    const s = MANDATE_REQUIREMENTS.find((b) => b.cle === "syndic")!;
    expect(s.natures).toContain("charges");
    expect(s.gp1?.colonnes).toContain("app_foldersyndic.syndic_name");
  });

  it("says for each what to do when nothing carries it", () => {
    // ⚠ A requirement without a course of action would leave the manager facing
    // an empty field without knowing whether to look, ask, or skip.
    for (const b of MANDATE_REQUIREMENTS) {
      expect(b.siIntrouvable.length).toBeGreaterThan(20);
      expect(b.champsCibles.length).toBeGreaterThan(0);
      // ⚠ `natures` MAY BE EMPTY, and rightly so for the fields only GP1 carries:
      // is the property let, the rent, the tax scheme… No document of the file
      // contains them, and inventing a nature would open documents for nothing -
      // so pay for nothing.
      if (b.natures.length === 0) expect(b.gp1?.colonnes.length ?? 0).toBeGreaterThan(0);
    }
  });

  it("names the seven requirements that block sending", () => {
    const blocking = MANDATE_REQUIREMENTS.filter((b) => b.bloquant).map((b) => b.cle);
    expect(blocking).toEqual([
      "adresseBien",
      "surfaceHabitable",
      "designationLots",
      "identiteMandant",
      "domicileMandant",
      "meubleEtTypeBail",
      // ⚠ Blocking AS SOON AS THE PRINCIPAL IS A COMPANY: the 6158 mandate names an
      // SCI, with its capital, its RCS and its manager. Without these details it
      // does not identify its signatory.
      "societeMandante",
    ]);
  });

  it("says for each what GP1 carries of it", () => {
    // The agency's request 2026-08-14: know not only what the mandate needs, but
    // WHERE to find it - in GP as in the documents.
    for (const b of MANDATE_REQUIREMENTS) {
      expect(b.gp1).toBeDefined();
      // ⚠ A column that is not enough must SAY why. Without the reservation, the
      // manager would not know whether to trust it.
      if (!b.gp1!.suffit) expect(b.gp1!.reserve?.length ?? 0).toBeGreaterThan(15);
    }
  });

  it("treats GP1 as sufficient only where GP1 is authoritative", () => {
    const sufficient = MANDATE_REQUIREMENTS.filter((b) => b.gp1?.suffit).map((b) => b.cle);
    // ⚠ TWO FAMILIES, AND THEY DO NOT MIX.
    // 1. What the agency keeps up to date and a document could not contradict
    //    without being dated: the address, the residence, the regime, the
    //    managing agent, the tax details.
    // 2. What NO document carries, added on 16/08: the letting situation, the
    //    rent, the charges, the regulatory constraints. For those GP1 is not
    //    "enough" out of trust but out of necessity - it is the only source, and
    //    its silence becomes a question to the manager.
    expect(sufficient).toEqual([
      "adresseBien",
      "syndic",
      "domicileMandant",
      "regimeMatrimonial",
      // No document names the spouse reliably: GP1 is authoritative.
      "coMandants",
      "conjointMandant",
      "numeroFiscal",
      "bienActuellementLoue",
      "loyerMensuel",
      "chargesMensuelles",
      "permisLouer",
      "encadrementLoyer",
      "dispositifFiscal",
      "proceduresEnCours",
    ]);
  });

  it("judges coverage FILE BY FILE, not once and for all", () => {
    // ⚠⚠ THE PROCESS, SET BY THE AGENCY: take everything GP1 has, look for all the
    // rest. The managing agent is filled in on 6209 and will be missing
    // elsewhere; freezing it would send a mandate without one wherever the box
    // is empty.
    const takeover = {
      bailleur: { adresse: "x", regimeMatrimonial: "x" },
      bien: { adresse: "x", codePostal: "49000" },
    };
    const withValue = mandateRequirementStatesFromGp1(takeover, { syndic: { nom: "SYNDIKO" } })
      .filter((e) => e.couvert)
      .map((e) => e.besoin.cle);
    expect(withValue).toContain("syndic");

    const withoutValue = mandateRequirementStatesFromGp1(takeover)
      .filter((e) => e.couvert)
      .map((e) => e.besoin.cle);
    expect(withoutValue).not.toContain("syndic");
    // And it then goes back through the documents, not through nothing.
    expect(MANDATE_REQUIREMENTS.find((b) => b.cle === "syndic")!.natures).toContain("charges");
  });

  it("looks for the residence in the bank details BEFORE the deed", () => {
    // The bank details are the most recent document of the file; a deed may be
    // twenty years old. It is a reading order, not a precedence: if both
    // diverge, the module shows both.
    const residence = MANDATE_REQUIREMENTS.find((b) => b.cle === "domicileMandant")!;
    expect(residence.natures.indexOf("rib")).toBeLessThan(residence.natures.indexOf("acte"));
  });
});

describe("when a document contradicts GP1", () => {
  const registry = registerDocumentReading(
    {},
    document({
      documentId: "d-acte",
      nature: "acte",
      champs: { acte: { adresse: "5 rue des Lilas" } },
    })
  );

  it("reports the divergence without overwriting anything", () => {
    // ⚠⚠ "Do not overwrite what is in GP if the deed contradicts it, make a
    // screen and inform the manager" (the agency). The deed was SEEN and signed but
    // it is dated; GP1 is up to date but typed by hand. Neither wins.
    const d = divergencesWithGp1(only(["adresseBien"]), registry, {
      adresseBien: "7 rue des Lilas",
    });
    expect(d).toHaveLength(1);
    expect(d[0].valeurGp1).toBe("7 rue des Lilas");
    expect(d[0].valeursLues[0].valeur).toBe("5 rue des Lilas");
    expect(d[0].valeursLues[0].nature).toBe("acte");
  });

  it("reports nothing when both say the same thing", () => {
    // ⚠ Agreement presented as disagreement would ask a question where
    // everything agrees, and teach people to click without reading.
    const d = divergencesWithGp1(only(["adresseBien"]), registry, {
      adresseBien: "5 rue des lilas",
    });
    expect(d).toEqual([]);
  });

  it("reports nothing when GP1 is silent", () => {
    expect(divergencesWithGp1(only(["adresseBien"]), registry, {})).toEqual([]);
  });
});

describe("company or natural person", () => {
  it("does NOT decide while no deed has been read", () => {
    // ⚠ Answering "no" by default would drop the Kbis requirement for every SCI
    // whose deed is not yet open - at the very moment we decide what to open.
    expect(principalIsCompany({})).toBeNull();
  });

  it("reads the holding nature in the deed", () => {
    const legalEntity = registerDocumentReading(
      {},
      document({ documentId: "a", nature: "acte", champs: { acte: { natureDetention: "morale" } } })
    );
    expect(principalIsCompany(legalEntity)).toBe(true);

    const naturalPerson = registerDocumentReading(
      {},
      document({ documentId: "a", nature: "acte", champs: { acte: { natureDetention: "physique" } } })
    );
    expect(principalIsCompany(naturalPerson)).toBe(false);
  });

  it("a Kbis extract in the file decides on its own", () => {
    // Nobody files a company registration for a property held in one's own name.
    const r = registerDocumentReading({}, document({ documentId: "k", nature: "kbis", champs: {} }));
    expect(principalIsCompany(r)).toBe(true);
  });

  it("requires the Kbis ONLY from a company", () => {
    // The agency's ruling: the Kbis is only required when a company owns the
    // property.
    expect(mandateRequirementsForPrincipal(false).map((b) => b.cle)).not.toContain("societeMandante");
    expect(mandateRequirementsForPrincipal(true).map((b) => b.cle)).toContain("societeMandante");
    // ⚠ And while we do not know, it is asked: dropping it in doubt would decide
    // the principal is a natural person.
    expect(mandateRequirementsForPrincipal(null).map((b) => b.cle)).toContain("societeMandante");
  });
});

describe("what a document's silence is worth", () => {
  it("a deed silent on easements SAYS there are none", () => {
    // The agency's ruling: no mention in the deed means no easement. Without this
    // rule the module would forever ask for an easement that does not exist.
    const registry = registerDocumentReading(
      {},
      document({ documentId: "a", nature: "acte", champs: { acte: { servitudes: null } } })
    );
    expect(mandateRequirementCoverageFromRegistry(only(["servitudes"]), registry)[0].couvert).toBe(true);
  });

  it("but while the deed is not read, nothing is declared", () => {
    expect(mandateRequirementCoverageFromRegistry(only(["servitudes"]), {})[0].couvert).toBe(false);
  });
});

describe("the reading plan", () => {
  it("opens each document once, even when it serves several requirements", () => {
    const plan = mandateReadingPlan(states(), {}, DMS_6381);
    const ids = plan.map((e) => e.documentId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("does NOT open the whole file: only the announced documents", () => {
    // ⚠⚠ THE TEST THAT SEPARATES THIS MODULE FROM "READ EVERYTHING". The first
    // version planned to open all of 6381, the whole file - while the module
    // exists to open only what is missing.
    const withIntruder = [
      ...DMS_6381,
      { documentId: "d-estimation", libelle: "Estimation" },
      { documentId: "d-mandat", libelle: "Mandat gestion" },
      { documentId: "d-delegation", libelle: "Delegation mandat" },
    ];
    const plan = mandateReadingPlan(states(), {}, withIntruder);
    const ids = plan.map((e) => e.documentId);
    expect(ids).not.toContain("d-estimation");
    expect(ids).not.toContain("d-delegation");
    expect(ids.length).toBeLessThan(withIntruder.length);
  });

  it("widens to the other documents when asked", () => {
    // The label proves nothing: the real 6381 landlord insurance was filed under
    // a box that did not announce it. We get to it, but only in a second step.
    const withIntruder = [...DMS_6381, { documentId: "d-x", libelle: "Piece jointe" }];
    expect(mandateReadingPlan(states(), {}, withIntruder).map((e) => e.documentId)).not.toContain("d-x");
    expect(mandateReadingPlan(states(), {}, withIntruder, true).map((e) => e.documentId)).toContain("d-x");
  });

  it("says what is expected from each opened document", () => {
    const plan = mandateReadingPlan(states(), {}, DMS_6381);
    const deed = plan.find((e) => e.documentId === "d-acte")!;
    // The deed serves the address, the designation, the notary, the regime… in a
    // single reading. That is why a file is read in a few documents.
    expect(deed.besoins.length).toBeGreaterThan(4);
    expect(deed.besoins).toContain("acquisitionEtNotaire");
    expect(deed.besoins).toContain("designationLots");
  });

  it("ALWAYS starts with the deed, even when no requirement calls for it", () => {
    // ⚠⚠ "In the original engine everything started from the deed; that still
    // holds, the deed contains very strong elements" (the agency). It says whether
    // the principal is a company - asked BEFORE knowing what to open - and the
    // three cross-check rules compare every other document against it.
    const plan = mandateReadingPlan(only(["identiteMandant"]), {}, DMS_6381);
    expect(plan[0].documentId).toBe("d-acte");
    // And the identity document, the only one asked for, comes well after.
    expect(plan.map((e) => e.documentId)).toContain("d-cni");
  });

  it("does not reopen the deed when it was already read", () => {
    const registry = registerDocumentReading({}, document({ documentId: "d-acte", nature: "acte" }));
    const plan = mandateReadingPlan(only(["identiteMandant"]), registry, DMS_6381);
    expect(plan.map((e) => e.documentId)).not.toContain("d-acte");
  });

  it("plans nothing for a requirement already covered by GP1", () => {
    const plan = mandateReadingPlan(only(["teom"]), {}, DMS_6381);
    expect(plan.map((e) => e.documentId)).toContain("d-taxe");

    const covered = mandateReadingPlan(
      [{ besoin: MANDATE_REQUIREMENTS.find((b) => b.cle === "teom")!, couvert: true }],
      {},
      DMS_6381
    );
    expect(covered).toEqual([]);
  });

  it("never reopens a document already read", () => {
    // ⚠ The registry kept what it carries. Reopening it would mean paying to
    // learn again - the defect this whole module tries to avoid.
    let registry: DocumentReadingRegistry = {};
    registry = registerDocumentReading(registry, document({ documentId: "d-acte", nature: "acte" }));
    const plan = mandateReadingPlan(states(), registry, DMS_6381);
    expect(plan.map((e) => e.documentId)).not.toContain("d-acte");
  });

  it("returns an empty plan when everything is covered", () => {
    const plan = mandateReadingPlan(
      MANDATE_REQUIREMENTS.map((requirement) => ({ besoin: requirement, couvert: true })),
      {},
      DMS_6381
    );
    expect(plan).toEqual([]);
  });

  it("carries the DMS label over, to be able to report a mismatch", () => {
    const plan = mandateReadingPlan(only(["identiteMandant"]), {}, DMS_6381);
    const idCard = plan.find((e) => e.documentId === "d-cni")!;
    expect(idCard.libelleGed).toBe("Piece identite");
  });
});

describe("the full plan: the mandate, then GP1", () => {
  const WITH_INTRUDER = [
    ...DMS_6381,
    { documentId: "d-estimation", libelle: "Estimation" },
    { documentId: "d-mandat", libelle: "Mandat gestion" },
  ];

  it("separates what blocks the mandate from what enriches GP1", () => {
    // ⚠⚠ "I want you to read ALL the documents […] including those not needed
    // for the mandate but which will have to be taken over into GP" (the agency).
    // Two goals, two lists - and only one blocks.
    const { pourLeMandat: forMandate, pourCompleterGp1: toCompleteGp1 } = fullMandateReadingPlan(states(), {}, WITH_INTRUDER);
    expect(forMandate.map((e) => e.documentId)).toContain("d-acte");
    expect(forMandate.map((e) => e.documentId)).not.toContain("d-estimation");
    expect(toCompleteGp1.map((e) => e.documentId)).toContain("d-estimation");
  });

  it("counts no document twice", () => {
    const { pourLeMandat: forMandate, pourCompleterGp1: toCompleteGp1 } = fullMandateReadingPlan(states(), {}, WITH_INTRUDER);
    const all = [...forMandate, ...toCompleteGp1].map((e) => e.documentId);
    expect(new Set(all).size).toBe(all.length);
    // And together they cover the whole file.
    expect(new Set(all).size).toBe(WITH_INTRUDER.length);
  });

  it("links no requirement to the documents read for GP1", () => {
    // ⚠ Inventing a requirement for them would suggest they block the mandate.
    const { pourCompleterGp1: toCompleteGp1 } = fullMandateReadingPlan(states(), {}, WITH_INTRUDER);
    for (const e of toCompleteGp1) expect(e.besoins).toEqual([]);
  });

  it("never puts back a document already read", () => {
    const registry = registerDocumentReading({}, document({ documentId: "d-estimation", nature: "autre" }));
    const { pourCompleterGp1: toCompleteGp1 } = fullMandateReadingPlan(states(), registry, WITH_INTRUDER);
    expect(toCompleteGp1.map((e) => e.documentId)).not.toContain("d-estimation");
  });
});

describe("what can be said, and when", () => {
  it("concludes NO gap while a document is left to open", () => {
    // ⚠⚠ THE TEST THAT PREVENTS REASONING ON FILE NAMES. No document of this list
    // is announced as a lease - and yet we cannot say the lease is missing: the
    // document filed under some label is precisely the one contradicting the
    // filing.
    const missing = mandateRequirementsWithoutDocument(only(["meubleEtTypeBail"]), {}, DMS_6381);
    expect(missing).toEqual([]);
  });

  it("observes the gap ONCE everything is open", () => {
    // All seven documents were read, none is a lease: now it can be said, and
    // the manager knows what to ask for.
    let registry: DocumentReadingRegistry = {};
    for (const d of DMS_6381) {
      registry = registerDocumentReading(registry, document({ documentId: d.documentId, nature: "acte" }));
    }
    const missing = mandateRequirementsWithoutDocument(only(["meubleEtTypeBail"]), registry, DMS_6381).map((b) => b.cle);

    expect(missing).toContain("meubleEtTypeBail");
  });

  it("does not report as absent what a reading found", () => {
    let registry: DocumentReadingRegistry = {};
    for (const d of DMS_6381) {
      registry = registerDocumentReading(
        registry,
        document({ documentId: d.documentId, nature: d.documentId === "d-cni" ? "cni" : "autre" })
      );
    }
    expect(mandateRequirementsWithoutDocument(only(["identiteMandant"]), registry, DMS_6381)).toEqual([]);
  });

  it('tells "no document" apart from "the engine cannot read"', () => {
    // ⚠ Confusing them would ask again for a document already present. Here the
    // deed is there and will be read; it is the shares no extractor produces.
    // ⚠ NO REQUIREMENT IS OUT OF REACH ANY MORE since 2026-08-15: I had classified
    // the shares that way by assumption, while the co-ownership shares module can extract
    // them from the deed and the managing agent's statement.
    // ⚠ SINCE 16/08, SEVEN ARE - but for the opposite reason: they are not
    // information the engine reads BADLY, they are answers no DOCUMENT contains
    // (is the property let, the rent, the tax scheme). They come from GP1 or the
    // manager, and the screen must say so instead of sending people looking for
    // a document that does not exist.
    const outOfReach = unextractableMandateRequirements(states()).map((b) => b.cle);
    expect(outOfReach).toEqual([
      // The principal's spouse (26/08/2026): the deed names them only if they were
      // a party to the sale, and the engine does not pick it up. GP1 or the
      // manager, never a document to look for.
      "coMandants",
      "conjointMandant",
      "bienActuellementLoue",
      "loyerMensuel",
      "chargesMensuelles",
      // The mandate's deposit (25/08/2026): no document carries it, the rule
      // computes it and the box shows it, always editable.
      "depotGarantie",
      "permisLouer",
      "encadrementLoyer",
      "dispositifFiscal",
      "proceduresEnCours",
    ]);
    // ⚠ And this one is known BEFORE any reading: it does not depend on the
    // documents, but on what the engine can extract.
    expect(mandateRequirementsWithoutDocument(only(["tantiemes"]), {}, DMS_6381)).toEqual([]);
  });
});

describe("what GP1 covers before any reading", () => {
  const TAKEOVER = {
    bailleur: { adresse: "12 rue des Lilas", regimeMatrimonial: "Communauté légale" },
    bien: { adresse: "5 rue des Lilas", codePostal: "49000" },
  };

  it("recognises only three requirements out of eighteen", () => {
    const coveredOnes = mandateRequirementStatesFromGp1(TAKEOVER)
      .filter((e) => e.couvert)
      .map((e) => e.besoin.cle);
    expect(coveredOnes).toEqual(["adresseBien", "domicileMandant", "regimeMatrimonial"]);
  });

  it("does NOT take the GP1 surface as the living area", () => {
    // ⚠ GP1 gives a surface without saying which one. The mandate caps fees per
    // m²: billing on an unqualified figure would be indefensible.
    const e = mandateRequirementStatesFromGp1(TAKEOVER).find((x) => x.besoin.cle === "surfaceHabitable")!;
    expect(e.couvert).toBe(false);
  });

  it("does NOT take the declared EPC class as a read EPC", () => {
    const e = mandateRequirementStatesFromGp1(TAKEOVER).find((x) => x.besoin.cle === "dpe")!;
    expect(e.couvert).toBe(false);
  });

  it("does not cover the property address when the postcode is missing", () => {
    const withoutPostcode = { ...TAKEOVER, bien: { adresse: "5 rue des Lilas", codePostal: null } };
    const e = mandateRequirementStatesFromGp1(withoutPostcode).find((x) => x.besoin.cle === "adresseBien")!;
    expect(e.couvert).toBe(false);
  });

  it("carries the origin of what is covered", () => {
    const e = mandateRequirementStatesFromGp1(TAKEOVER).find((x) => x.besoin.cle === "domicileMandant")!;
    expect(e.origine).toBe("gp1");
    const other = mandateRequirementStatesFromGp1(TAKEOVER).find((x) => x.besoin.cle === "teom")!;
    expect(other.origine).toBeNull();
  });
});

describe("what a reading really fills", () => {
  it("does NOT count an opened document as information obtained", () => {
    // ⚠⚠ A deed read whose surface comes back empty does not cover the surface
    // requirement. Counting it would make the file look complete and send empty
    // fields to the mandate.
    const registry = registerDocumentReading(
      {},
      document({ documentId: "d-acte", nature: "acte", champs: { acte: { surface: null } } })
    );
    const after = mandateRequirementCoverageFromRegistry(only(["surfaceHabitable"]), registry);
    expect(after[0].couvert).toBe(false);
  });

  it("marks covered as soon as a field is really filled", () => {
    const registry = registerDocumentReading(
      {},
      document({
        documentId: "d-acte",
        nature: "acte",
        champs: { acte: { dateAcquisition: "2021-06-30", notaire: "Bardet" } },
      })
    );
    const after = mandateRequirementCoverageFromRegistry(only(["acquisitionEtNotaire"]), registry);
    expect(after[0].couvert).toBe(true);
    expect(after[0].origine).toBe("piece");
  });

  it("does not take an entirely empty object for a value", () => {
    const registry = registerDocumentReading(
      {},
      document({ documentId: "d-cni", nature: "cni", champs: { cni: { nom: "   " } } })
    );
    expect(mandateRequirementCoverageFromRegistry(only(["identiteMandant"]), registry)[0].couvert).toBe(false);
  });

  it("never erases a coverage coming from GP1", () => {
    const existing: MandateRequirementState[] = [
      { besoin: MANDATE_REQUIREMENTS.find((b) => b.cle === "domicileMandant")!, couvert: true, origine: "gp1" },
    ];
    const after = mandateRequirementCoverageFromRegistry(existing, {});
    expect(after[0].couvert).toBe(true);
    expect(after[0].origine).toBe("gp1");
  });

  it("fills the shares from the lot designation, where the fraction is written", () => {
    const registry = registerDocumentReading(
      {},
      document({
        documentId: "d-acte",
        nature: "acte",
        champs: {
          acte: {
            lots: [{ num: "45", description: "Un appartement et les 347/100000èmes des parties communes" }],
          },
        },
      })
    );
    expect(mandateRequirementCoverageFromRegistry(only(["tantiemes"]), registry)[0].couvert).toBe(true);
  });

  it("does not fill the shares with a lot that carries none", () => {
    // ⚠ A LOT WITHOUT A DESIGNATION IS NOT A FRACTION. Counting the lots array as
    // "shares found" took the requirement off the list of gaps without anything
    // ever being displayed.
    const registry = registerDocumentReading(
      {},
      document({ documentId: "d-acte", nature: "acte", champs: { acte: { lots: [{ num: "45" }] } } })
    );
    expect(mandateRequirementCoverageFromRegistry(only(["tantiemes"]), registry)[0].couvert).toBe(false);
  });
});

describe("the shape of a value before showing it", () => {
  it("NEVER shows an array of objects under a field label", () => {
    // ⚠ THE DEFECT OF 2026-08-15: the whole `acte.detenteurs` went to the screen
    // as "matrimonial regime", in JSON. The agency: you should notice before
    // submitting it.
    const registry = registerDocumentReading(
      {},
      document({
        documentId: "d-acte",
        nature: "acte",
        champs: { acte: { detenteurs: [{ nom: "HADDOUCHE", prenom: "Samira" }] } },
      })
    );
    const seen = valuesReadForMandateRequirement("regimeMatrimonial", registry);
    expect(seen.every((v) => !v.valeur.startsWith("["))).toBe(true);
    expect(seen.every((v) => !v.valeur.startsWith("{"))).toBe(true);
  });

  it("extracts the fraction from the lot designation, not the whole designation", () => {
    const registry = registerDocumentReading(
      {},
      document({
        documentId: "d-acte",
        nature: "acte",
        champs: {
          acte: {
            lots: [
              {
                num: "45",
                description:
                  "Lot numéro quarante-cinq : un appartement au premier étage, et les 347/100000èmes des parties communes générales",
              },
            ],
          },
        },
      })
    );
    expect(valuesReadForMandateRequirement("tantiemes", registry).map((v) => v.valeur)).toEqual(["347/100000"]);
  });
});

describe("what will have to be written back to GP1", () => {
  it("lists a value read in a document where GP1 is silent", () => {
    // ⚠ The same reading serves twice: it writes the mandate AND fills GP1.
    // The agency's instruction: they will have to be extracted anyway to fill GP,
    // because they are needed.
    const registry = registerDocumentReading(
      {},
      document({
        documentId: "d-charges",
        nature: "charges",
        champs: { charges: { syndic: "SYNDIKO" } },
      })
    );
    const states = mandateRequirementCoverageFromRegistry(only(["syndic"]), registry);
    const r = valuesToWriteBackToGp1(states, registry);
    expect(r).toHaveLength(1);
    expect(r[0].valeur).toBe("SYNDIKO");
    expect(r[0].colonnes).toContain("app_foldersyndic.syndic_name");
    expect(r[0].documentId).toBe("d-charges");
  });

  it("does NOT write back what already comes from GP1", () => {
    const existing: MandateRequirementState[] = [
      { besoin: MANDATE_REQUIREMENTS.find((b) => b.cle === "syndic")!, couvert: true, origine: "gp1" },
    ];
    expect(valuesToWriteBackToGp1(existing, {})).toEqual([]);
  });

  it("writes nothing back for a requirement no GP1 column holds", () => {
    // The shares have no column: nothing to write back.
    const registry = registerDocumentReading(
      {},
      document({ documentId: "d-acte", nature: "acte", champs: { acte: { lots: [{ num: "45" }] } } })
    );
    const states = mandateRequirementCoverageFromRegistry(only(["tantiemes"]), registry);
    expect(valuesToWriteBackToGp1(states, registry)).toEqual([]);
  });
});

describe("what is said at the end", () => {
  it("separates blocking gaps from the others", () => {
    const r = uncoveredMandateRequirements(states(MANDATE_REQUIREMENTS.filter((b) => !b.bloquant).map((b) => b.cle)));
    expect(r.bloquants.map((b) => b.cle)).toContain("identiteMandant");
    expect(r.autres).toEqual([]);
  });

  it("returns nothing when the file is complete", () => {
    const r = uncoveredMandateRequirements(states(MANDATE_REQUIREMENTS.map((b) => b.cle)));
    expect(r.bloquants).toEqual([]);
    expect(r.autres).toEqual([]);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ "MARIÉE" IS NOT A MATRIMONIAL REGIME (the agency, 11/09/2026, file 6587).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The screen offered "Mariée" (read in the deed) pre-ticked, and "Séparation
 * de biens" (GP1) second. Married is not a matrimonial regime, the regime is
 * separation, and GP1 gives it so it is the default.
 */
describe("⚠⚠ the matrimonial regime: GP1 by default, and never a mere status", () => {
  const deedSaying = (maritalStatus: string) =>
    registerDocumentReading(
      {},
      document({
        documentId: "d-acte-6587",
        nature: "acte",
        nomFichier: "TITRE_PROPRIETE_HugoBRUNET_d5e1a.pdf",
        champs: {
          acte: {
            adresse: "3 rue des Lilas",
            detenteurs: [{ prenom: "Hugo", nom: "BRUNET", statutMatrimonial: maritalStatus }],
          },
        },
      })
    );

  it('⚠⚠ THE REAL CASE: "Mariée" alone is NOT offered as a regime', () => {
    const values = valuesReadForMandateRequirement("regimeMatrimonial", deedSaying("Mariée"));
    expect(values.map((v) => v.valeur)).not.toContain("Mariée");
  });

  it("⚠ a real regime read in the deed stays offered, with its full wording", () => {
    const full = "Mariée sous le régime de la séparation de biens pure et simple";
    const values = valuesReadForMandateRequirement("regimeMatrimonial", deedSaying(full));
    expect(values.map((v) => v.valeur)).toContain(full);
  });

  it('⚠ statuses without a regime are all dropped, not only "mariée"', () => {
    for (const situation of ["Célibataire", "Veuf", "Divorcée", "Pacsé", "marié"]) {
      const values = valuesReadForMandateRequirement("regimeMatrimonial", deedSaying(situation));
      expect(
        values.map((v) => v.valeur),
        situation
      ).not.toContain(situation);
    }
  });

  it("⚠ and the French law regimes are all recognised", () => {
    for (const regime of [
      "communauté légale",
      "communauté réduite aux acquêts",
      "communauté universelle",
      "séparation de biens",
      "participation aux acquêts",
      "Mariés sous le régime de la communauté",
    ]) {
      const values = valuesReadForMandateRequirement("regimeMatrimonial", deedSaying(regime));
      expect(
        values.map((v) => v.valeur),
        regime
      ).toContain(regime);
    }
  });

  /**
   * ⚠⚠ GP1 IS PRE-TICKED. The 25/08 audit had made the deed prevail for its
   * richer wording; on 6587 that put "Mariée" ahead of the real regime. The agency
   * decided: GP1 gives the regime, it is the default, the deed stays offered
   * alongside.
   */
  it("⚠⚠ GP1 is pre-offered for the regime, the deed no longer takes precedence", () => {
    const registry = deedSaying("Mariée sous le régime de la séparation de biens pure et simple");
    const d = divergencesWithGp1(states(), registry, {
      regimeMatrimonial: "Séparation de biens",
    });
    const regime = d.find((x) => x.besoin.cle === "regimeMatrimonial");
    expect(regime).toBeDefined();
    expect(regime!.proposee).toBe("Séparation de biens");
  });

  /**
   * ⚠⚠ DECISION 16 d (16/09/2026, rule 13 bis): A SINGLE REGIME READER for the
   * GP screen and the submission. Until 21/09 the screen decided with its own
   * expression (`/communaute|…|regime/`): on 6094 it kept the value and marked
   * it "placed, carried by the GP1 block" while the submission set nothing
   * (review 17). The eight real statements of the kept set (6029, 6273, 6141,
   * 6312, 6836, 6587, 6520, 6094): what the screen offers is exactly what the
   * submission sets on the mandate.
   */
  it("⚠⚠ the screen and the submission keep the same regime on the eight statements of the set (single reader)", async () => {
    const { mandateMatrimonialRegime: mandateMatrimonialRegime } = await import("../../src/mynotary/mynotary-mandate-records");
    const QUOTE_6094 =
      "LE LOT NUMERO QUATRE - soit au cinquième étage, un appartement [...] attribué à Monsieur Xavier FERRAGUT-CARBONELL, retraité, demeurant à PUEBLO ENSAYO (Sierra Prueba - MEXIQUE) époux de Madame Elena MASSOT-MASSOT, De Nationalité Mexicaine, NE à PUEBLO ENSAYO (Sierra Prueba - MEXIQUE) le 25 JUIN 1938, MARIE avec ladite dame à PUEBLO ENSAYO (Sierra Prueba - (MEXIQUE) le 21 SEPTEMBRE 1967, sans avoir fait précéder leur union d'un contrat et sans que ce régime ait été modifié depuis ainsi déclaré. - CEUX EXPOSE, il est passé à la rédaction des actes objets des présentes [...]";
    const ESTATE: Array<{ numero: string; det: Record<string, unknown>; citation?: string; attendu: string | null }> = [
      {
        numero: "6029",
        det: {
          prenom: "Jean",
          nom: "MARTIN",
          statutMatrimonial: "Marié sous le régime de la communauté légale de biens réduite aux acquêts",
          mariageDate: "17 mai 1977",
        },
        attendu: "régime de la communauté légale de biens réduite aux acquêts",
      },
      {
        numero: "6273",
        det: {
          prenom: "Samira",
          nom: "HADDOUCHE",
          statutMatrimonial: "Mariée sous le régime de la séparation de biens pure et simple",
        },
        attendu: "régime de la séparation de biens pure et simple",
      },
      {
        numero: "6141",
        det: {
          prenom: "Elise",
          nom: "HU",
          statutMatrimonial: "communauté de biens réduite aux acquêts",
          mariageDate: "2004-10-09",
        },
        attendu: "communauté de biens réduite aux acquêts",
      },
      {
        numero: "6312",
        det: {
          prenom: "Sophea",
          nom: "PEN",
          statutMatrimonial: "communauté de biens réduite aux acquêts",
          mariageDate: "2009-05-23",
        },
        attendu: "communauté de biens réduite aux acquêts",
      },
      {
        numero: "6836",
        det: { prenom: "Lan", nom: "XU", statutMatrimonial: "Marié sous le régime légal suisse de la participation aux acquêts" },
        attendu: "régime légal suisse de la participation aux acquêts",
      },
      { numero: "6587", det: { prenom: "Hugo", nom: "BRUNET", statutMatrimonial: "Mariée" }, attendu: null },
      { numero: "6520", det: { prenom: "Fabrice", nom: "RIOU", statutMatrimonial: "Célibataire" }, attendu: null },
      // ⚠ The read status names "communauté", but the deed's appearance clause says
      // "sans avoir fait précéder leur union d'un contrat" WITHOUT naming a regime:
      // the word "communauté" is made up, nothing is sent (decision 14), and the
      // screen no longer offers it (the second angle is the submission's).
      {
        numero: "6094",
        det: {
          prenom: "Xavier",
          nom: "FERRAGUT-CARBONELL",
          statutMatrimonial: "communauté (mariés sans contrat, régime non modifié depuis)",
          mariageDate: "1967-09-21",
        },
        citation: QUOTE_6094,
        attendu: null,
      },
    ];
    for (const testCase of ESTATE) {
      const registry = registerDocumentReading(
        {},
        document({
          documentId: `d-acte-${testCase.numero}`,
          nature: "acte",
          nomFichier: `acte-${testCase.numero}.pdf`,
          champs: {
            acte: {
              adresse: "1 rue",
              detenteurs: [testCase.det],
              ...(testCase.citation ? { citationAcquereur: testCase.citation } : {}),
            },
          },
        })
      );
      const screen = valuesReadForMandateRequirement("regimeMatrimonial", registry).map((v) => v.valeur);
      const submission = mandateMatrimonialRegime(
        { detenteurs: [testCase.det], citationAcquereur: testCase.citation ?? null },
        null
      ).valeur;
      expect(submission, testCase.numero).toBe(testCase.attendu);
      // The screen offers the status (as is) if and only if the submission sets a regime.
      expect(screen, testCase.numero).toEqual(testCase.attendu === null ? [] : [testCase.det.statutMatrimonial]);
    }
  });
});
