/**
 * THE PROPERTY KIND TEST SUITE, AND WHAT IT CHANGES TO THE DIAGNOSTICS.
 *
 * ⚠⚠ REAL CASE, FILE 6094, RECORDED IN GP1 ON 08/09/2026:
 *
 *     location_type   « Stationnement »     dpe    « Non Applicable »
 *
 * The screen still asked the landlord for a DPE, a living area measurement,
 * an electrical installation report and a lead survey, for a car space.
 * The agency: « ce dossier est un parking à louer, donc il y a beaucoup moins de
 * documents requis, et tu ne l'as pas vu alors que c'est dans GP. »
 *
 * ⚠ THIS SUITE HOLDS BOTH DIRECTIONS, and the second matters most: what must
 * DISAPPEAR for a parking space, and what must STAY no matter what.
 */
import { describe, expect, it } from "vitest";
import {
  computeOwnerFileCompletenessFromDeed,
  computeOwnerFileCompleteness,
} from "../../src/owner-file/owner-file-completeness.js";
import { diagnosticRequirements } from "../../src/diagnostics/diagnostic-requirements-and-validity.js";
import {
  inapplicableNeedKeys,
  gp1PropertyKindLabel,
  isDwelling,
  propertyKindNotice,
  propertyKindNoun,
  propertyKindFromGp1,
} from "../../src/property/property-kind.js";
import { registerDocumentReading } from "../../src/documents/document-reading-registry.js";

describe("what GP1 writes, and what it means", () => {
  it("« Stationnement » is a parking space", () => {
    expect(propertyKindFromGp1("Stationnement")).toBe("stationnement");
    expect(isDwelling("Stationnement")).toBe(false);
  });

  it("« Appartement T3 » and « Maison » are dwellings", () => {
    expect(propertyKindFromGp1("Appartement T3")).toBe("logement");
    expect(propertyKindFromGp1("Maison individuelle")).toBe("logement");
    expect(isDwelling("Appartement T3")).toBe(true);
  });

  it("recognises the other wordings of a parking space", () => {
    for (const word of ["Parking", "Garage", "Box", "Emplacement de stationnement"]) {
      expect(propertyKindFromGp1(word)).toBe("stationnement");
    }
  });

  it("⚠⚠ an unknown label NEVER becomes a dwelling by default", () => {
    // ⚠ Assuming « logement » would request diagnostics wrongly; assuming
    // « stationnement » would FORGET some, which is much worse. We say we do
    // not know, and the dwelling rules keep applying.
    expect(propertyKindFromGp1("Péniche amarrée")).toBe("inconnue");
    expect(isDwelling("Péniche amarrée")).toBeNull();
    expect(propertyKindFromGp1("")).toBe("inconnue");
    expect(propertyKindFromGp1(null)).toBe("inconnue");
  });

  it("commercial premises are not a dwelling, despite the word « local »", () => {
    expect(propertyKindFromGp1("Local commercial")).toBe("local");
  });

  it("« local d'habitation » stays a dwelling: dwelling comes first", () => {
    expect(propertyKindFromGp1("Local d'habitation")).toBe("logement");
  });
});

describe("what the property manager is told", () => {
  it("announces a parking space, quoting GP1's word", () => {
    const m = propertyKindNotice("Stationnement");
    expect(m).toContain("Stationnement");
    expect(m).toContain("pas un logement");
  });

  it("says NOTHING for a dwelling: it is the normal case", () => {
    expect(propertyKindNotice("Appartement T3")).toBeNull();
  });

  it("⚠ warns when it cannot classify the label, instead of staying silent", () => {
    const m = propertyKindNotice("Péniche amarrée");
    expect(m).toContain("Péniche amarrée");
    expect(m).toContain("vérifiez");
  });

  it("gives the right word for the email to the landlord", () => {
    expect(propertyKindNoun("Appartement T3")).toBe("appartement");
    expect(propertyKindNoun("Stationnement")).toBe("emplacement de stationnement");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WHAT THE KIND CHANGES TO THE REQUESTED DOCUMENTS.
 * ═══════════════════════════════════════════════════════════════════════════
 */
describe("6094: the diagnostics of a parking space", () => {
  const PARKING = {
    anneeConstruction: null,
    copropriete: true,
    gazFixe: false,
    vefa: false,
    ville: "BOURGVILLE",
    natureBien: "stationnement" as const,
  };

  const required = (n: typeof PARKING) =>
    new Set(
      diagnosticRequirements(n)
        .filter((e) => e.requis)
        .map((e) => e.code)
    );

  it("⚠⚠ THE RISK STATEMENT IS STILL DUE, and it is the only one", () => {
    // It covers the property's LOCATION, not its use: it applies to any real
    // estate, built or not, including bare land.
    expect([...required(PARKING)]).toEqual(["erp"]);
  });

  it("the DPE drops: GP1 itself says « Non Applicable »", () => {
    const dpe = diagnosticRequirements(PARKING).find((e) => e.code === "dpe")!;
    expect(dpe.requis).toBe(false);
    expect(dpe.motif).toContain("sans objet");
  });

  it("the living area drops: it is a statement of the residential lease", () => {
    expect(diagnosticRequirements(PARKING).find((e) => e.code === "surface")!.requis).toBe(false);
  });

  it("⚠ NO diagnostic is forgotten: all are returned, required or not", () => {
    // A code missing from the list would be neither requested nor set aside:
    // it would vanish from the screen without anyone noticing.
    const codes = diagnosticRequirements(PARKING).map((e) => e.code);
    for (const c of ["dpe", "plomb", "amiante", "elec", "gaz", "erp", "ensa", "surface", "termites", "merule"]) {
      expect(codes).toContain(c);
    }
  });

  it("each diagnostic set aside SAYS why, naming the property kind", () => {
    for (const e of diagnosticRequirements(PARKING).filter((x) => !x.requis)) {
      expect(e.motif).toContain("emplacement de stationnement");
    }
  });
});

describe("⚠⚠ what must change NOTHING for a dwelling", () => {
  const DWELLING = {
    anneeConstruction: 1972,
    copropriete: true,
    gazFixe: true,
    vefa: false,
    ville: "BOURGVILLE",
    natureBien: "logement" as const,
  };

  it("the DPE and the living area stay due", () => {
    const e = diagnosticRequirements(DWELLING);
    expect(e.find((x) => x.code === "dpe")!.requis).toBe(true);
    expect(e.find((x) => x.code === "surface")!.requis).toBe(true);
  });

  it("⚠⚠ a MISSING kind leaves the dwelling rules intact", () => {
    // That is the behaviour of every file already in service: nothing must
    // move for them as long as GP1 says nothing else.
    const withoutKind = { ...DWELLING, natureBien: undefined };
    expect(diagnosticRequirements(withoutKind).find((x) => x.code === "dpe")!.requis).toBe(true);
  });

  it("⚠⚠ an UNKNOWN kind too: nothing is removed on a doubt", () => {
    const unknownKind = { ...DWELLING, natureBien: "inconnue" as const };
    expect(diagnosticRequirements(unknownKind).find((x) => x.code === "dpe")!.requis).toBe(true);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE FILE DOCUMENTS, LIGHTENED FOR A PROPERTY THAT IS NOT A DWELLING.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's order, 08/09/2026: « allège aussi les pièces du dossier, mesurage
 * et fiche du bien. »
 *
 * ⚠ THIS SUITE MOSTLY HOLDS WHAT MUST STAY. Lightening is easy; lightening too
 * much sends an incomplete mandate, and nobody sees it before signing.
 */
describe("6094: the documents requested for a parking space", () => {
  const context = (propertyKind?: ReturnType<typeof propertyKindFromGp1>) => ({
    bienLoue: false,
    societe: false,
    enCopropriete: true,
    natureBien: propertyKind,
  });

  const boxOf = (key: string, kind?: ReturnType<typeof propertyKindFromGp1>) =>
    computeOwnerFileCompleteness({}, true, context(kind)).cases.find((c) => c.cle === key)!;

  /**
   * ⚠⚠ THIS TEST SAID THE OPPOSITE, AND IT WAS A MISTAKE.
   *
   * I had set aside the tax record for a parking space, reasoning on its title
   * (« informations sur un bien », with living area and number of rooms)
   * rather than on the rule. The agency's correction of 08/09/2026: « pour tous
   * les biens il faut l'identifiant fiscal, ici tu ne réclames pas. » EVERY
   * land-registered unit has one, a garage as much as a flat, and the GP1
   * record of 6094 even shows « Identifiant fiscal : Non défini ».
   *
   * ⚠ Two hours earlier I had written that « lightening too much sends an
   * incomplete mandate, and nobody sees it before signing ». Then I did it.
   * This test is here so that it does not happen again.
   */
  it("⚠⚠ the tax identifier stays REQUESTED, for a parking space as for the rest", () => {
    expect(boxOf("descriptifBien", "stationnement").exige).toBe(true);
    expect(boxOf("descriptifBien", "terrain").exige).toBe(true);
    expect(boxOf("descriptifBien", "local").exige).toBe(true);
    expect(boxOf("descriptifBien", "annexe").exige).toBe(true);
  });

  /**
   * ⚠⚠ WHAT IS STILL DUE FOR A PARKING SPACE. A parking space is sold,
   * insured, taxed and let like anything else: none of that may disappear.
   */
  it("the title deed stays required", () => {
    expect(boxOf("titrePropriete", "stationnement").exige).toBe(true);
  });

  it("the property tax stays required", () => {
    expect(boxOf("taxeFonciere", "stationnement").exige).toBe(true);
  });

  it("the non-occupying owner insurance stays required", () => {
    expect(boxOf("assurancePno", "stationnement").exige).toBe(true);
  });

  it("the bank details stay required", () => {
    expect(boxOf("rib", "stationnement").exige).toBe(true);
  });

  it("the charges statement stays required if the parking space is in a co-ownership", () => {
    expect(boxOf("decompteCharges", "stationnement").exige).toBe(true);
  });
});

describe("⚠⚠ and nothing changes for all the files already in service", () => {
  const dwelling = {
    bienLoue: false,
    societe: false,
    enCopropriete: true,
    natureBien: "logement" as const,
  };

  it("the property record stays required for a dwelling", () => {
    const c = computeOwnerFileCompleteness({}, true, dwelling).cases.find((x) => x.cle === "descriptifBien")!;
    expect(c.exige).toBe(true);
  });

  it("⚠ a MISSING kind leaves everything required, as before", () => {
    const c = computeOwnerFileCompleteness({}, true, { bienLoue: false, societe: false, enCopropriete: true }).cases.find(
      (x) => x.cle === "descriptifBien"
    )!;
    expect(c.exige).toBe(true);
  });

  it("⚠⚠ an UNKNOWN kind too: nothing is removed on a doubt", () => {
    const c = computeOwnerFileCompleteness({}, true, {
      bienLoue: false,
      societe: false,
      enCopropriete: true,
      natureBien: "inconnue" as const,
    }).cases.find((x) => x.cle === "descriptifBien")!;
    expect(c.exige).toBe(true);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE MANDATE NEEDS, THE THIRD PATH TO ALIGN.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 08/09/2026, screen in front of it: « j'ai toujours
 * l'ancienne version. » The agency did have the new one. But the top of the screen
 * announced « Stationnement » and set aside the tax record, while the BOTTOM
 * still asked for the DPE, the property tax number and « les équipements du
 * logement ». A rule set on two paths and missing from the third gives a
 * screen that contradicts itself, indistinguishable from a failed deployment.
 */
describe("the mandate needs that do not apply to a parking space", () => {
  it("⚠⚠ the DPE, the tax number and the dwelling equipment drop", () => {
    const inapplicable = inapplicableNeedKeys("Stationnement");
    for (const key of ["dpe", "equipementsLogement", "surfaceHabitable"]) {
      expect(inapplicable.has(key)).toBe(true);
    }
  });

  it("⚠ but the rent, the charges and the security deposit are STILL requested", () => {
    const inapplicable = inapplicableNeedKeys("Stationnement");
    for (const key of ["loyerMensuel", "chargesMensuelles", "depotGarantie", "adresseBien"]) {
      expect(inapplicable.has(key)).toBe(false);
    }
  });

  it("⚠⚠ and the TAX NUMBER stays requested: every land-registered unit has one", () => {
    // The agency's correction of 08/09/2026: « pour tous les biens il faut
    // l'identifiant fiscal, ici tu ne réclames pas. » True for the four
    // non-dwelling kinds, not only for parking spaces.
    for (const property of ["Stationnement", "Terrain", "Local commercial", "Cave"]) {
      expect(inapplicableNeedKeys(property).has("numeroFiscal")).toBe(false);
    }
  });

  it("⚠ and the identity, the bank details and the insurance too", () => {
    const inapplicable = inapplicableNeedKeys("Stationnement");
    for (const key of ["identiteMandant", "coordonneesBancaires", "pno"]) {
      expect(inapplicable.has(key)).toBe(false);
    }
  });

  it("commercial premises KEEP their DPE: the diagnostic also covers tertiary buildings", () => {
    const inapplicable = inapplicableNeedKeys("Local commercial");
    expect(inapplicable.has("dpe")).toBe(false);
    expect(inapplicable.has("equipementsLogement")).toBe(true);
  });

  it("⚠⚠ a dwelling loses NOTHING", () => {
    expect(inapplicableNeedKeys("Appartement T3").size).toBe(0);
  });

  it("⚠⚠ an unknown or missing kind loses nothing either", () => {
    expect(inapplicableNeedKeys("Péniche amarrée").size).toBe(0);
    expect(inapplicableNeedKeys(null).size).toBe(0);
    expect(inapplicableNeedKeys("").size).toBe(0);
  });
});

describe("the construction year caveat, outside dwellings", () => {
  const deedWithoutYear = {
    typeReel: "acte",
    acte: {
      typeTitre: "acte_complet",
      adresse: "7 RUE DES LILAS",
      ville: "BOURGVILLE",
      detenteurs: [{ prenom: "Jean", nom: "DUPONT" }],
    },
  };

  function deedRegistry() {
    return registerDocumentReading(
      {},
      {
        documentId: "app_folder.6094.titre_propriete",
        libelleGed: "Titre propriete",
        nomFichier: "titre.pdf",
        nature: "acte" as const,
        champs: deedWithoutYear,
        luLe: "2026-09-03T10:00:00.000Z",
      }
    );
  }

  it("⚠⚠ it disappears for a parking space: neither lead nor asbestos is due there", () => {
    const c = computeOwnerFileCompletenessFromDeed(deedRegistry(), true, { natureBien: "stationnement" });
    expect(c.contexte.reserve).toBeNull();
  });

  it("⚠ but it STAYS for a dwelling", () => {
    const c = computeOwnerFileCompletenessFromDeed(deedRegistry(), true, { natureBien: "logement" });
    expect(c.contexte.reserve).toContain("année de construction");
  });

  it("⚠ and for an unknown kind: an alert is not switched off on a doubt", () => {
    const c = computeOwnerFileCompletenessFromDeed(deedRegistry(), true, {});
    expect(c.contexte.reserve).toContain("année de construction");
  });
});

/**
 * ⚠⚠ THE GP1 SCREEN WORD, WHICH IS NOT ALWAYS THE API'S.
 *
 * The agency's order, 08/09/2026, with a GP1 screenshot: « c'est GP1 qui te le
 * donne et qui indique garage/parking, c'est ce que tu dois reprendre. »
 *
 * Checked on several files of the portfolio: the API returns « Stationnement »
 * when the GP1 screen shows « Garage / Parking ». The field is the same; the
 * interface translates the stored value into a dropdown label.
 */
describe("the label taken from the GP1 screen", () => {
  it("⚠⚠ « Stationnement » is shown as « Garage / Parking », as in GP1", () => {
    expect(gp1PropertyKindLabel("Stationnement")).toBe("Garage / Parking");
  });

  it("case makes no difference", () => {
    expect(gp1PropertyKindLabel("stationnement")).toBe("Garage / Parking");
    expect(gp1PropertyKindLabel("  STATIONNEMENT  ")).toBe("Garage / Parking");
  });

  it("⚠ an untranslated label is shown AS IS, never reworded", () => {
    // Inventing a translation would show a word GP1 does not use.
    expect(gp1PropertyKindLabel("Appartement T3")).toBe("Appartement T3");
    expect(gp1PropertyKindLabel("Villa T2")).toBe("Villa T2");
    expect(gp1PropertyKindLabel("Péniche amarrée")).toBe("Péniche amarrée");
  });

  it("nothing to show when GP1 says nothing", () => {
    expect(gp1PropertyKindLabel("")).toBeNull();
    expect(gp1PropertyKindLabel(null)).toBeNull();
  });

  it("⚠ and the translation does NOT change the kind retained for the rules", () => {
    // The label is for display; documents are decided on the kind.
    expect(propertyKindFromGp1("Stationnement")).toBe("stationnement");
  });
});
