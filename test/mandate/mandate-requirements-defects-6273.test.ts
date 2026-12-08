/**
 * THE DEFECTS THE AGENCY SPOTTED ON SCREEN, ON FILE 6273 (2026-08-16).
 *
 * ⚠ THE SHAPES IN THIS FILE ARE NOT MADE UP. They are copied from the
 * engine's real responses, taken from the page's network log while
 * the agency was looking at the screen; every personal or property value in
 * them is fictitious. It is the only way to write a test that proves
 * something: an imagined test set confirms what we already believe.
 */

import { describe, expect, it } from "vitest";
import {
  MANDATE_REQUIREMENTS,
  mandateRequirementPaths,
  mandateRequirementCoverageFromRegistry,
  divergencesWithGp1,
  mandateRequirementsForPrincipal,
  fullMandateReadingPlan,
  valuesReadForMandateRequirement,
  type MandateRequirementState,
} from "../../src/mandate/mandate-requirements";
import { assembleMandate } from "../../src/mandate/mandate-assembly";
import { MRZ_CHECK_SUSPENDED } from "../../src/identity/mrz-check-suspension";
import { isSamePerson } from "../../src/owner-file/owner-identity-cross-check";
import { readMrzName, verifyMrz } from "../../src/identity/mrz-reader";
import { searchAllReadings, discoveredFieldPaths, documentsInWrongName } from "../../src/documents/search-all-readings";
import {
  registerDocumentReading,
  type DocumentKind,
  type DocumentReadingRegistry,
} from "../../src/documents/document-reading-registry";

/* ── The 6273 documents, as the engine returned them ────────────── */

const DEED = {
  typeReel: "acte",
  acte: {
    adresse: "GRENOBLE (ISERE) (38000), 7 B Rue des Lilas",
    complement: "Bâtiment A - escalier 1 (lot 14), Bâtiment A - escalier 1 au premier sous-sol (lot 27)",
    cp: "38000",
    ville: "GRENOBLE",
    surface: 63.04,
    surfaceCarrez: 63.04,
    copropriete: true,
    anneeConstruction: null,
    // The paragraph returned by the engine on this file (16/08/2026), dates changed.
    indiceAnnee:
      "Acquisition en l'état futur d'achèvement par acte du 12 mars 1986 (origine de propriété, page 14-15) ; règlement de copropriété initial du 3 février 1986 (page 7) ; amiante recherché car permis de construire présumé antérieur au 1er juillet 1997 - aucune date de construction ou d'achèvement explicitement donnée",
    lots: [
      {
        num: "quatorze (14)",
        nature: "appartement",
        description:
          "Dans le Bâtiment A - escalier 1, un appartement de trois pièces. Et les cent douze /dix millièmes (112 /10000 èmes) des parties communes générales.",
      },
    ],
    natureDetention: "physique",
    detenteurs: [
      {
        type: "physique",
        prenom: "Samira Karima",
        nom: "HADDOUCHE",
        profession: "professeure des écoles",
        statutMatrimonial: "Mariée sous le régime de la séparation de biens pure et simple",
      },
    ],
  },
  acteComplements: {
    servitudes: "Servitude de passage constituée par acte du 14 mai 2001…",
  },
};

const DIAGNOSTIC = {
  typeReel: "diagnostic",
  diagnostics: {
    // ⚠ NO `surfaceMesuree` HERE, AND THAT IS THE CORE OF THE DEFECT. The field exists
    // in the schema but is optional; on this document the engine did not
    // fill it, and the surface is written only in the sentence.
    diagnosticsPresents: [
      {
        type: "surface",
        resume: "Surface Loi Carrez 61,73 m²",
        conclusion: "Superficie Loi Carrez totale : 61,73 m²",
      },
      {
        type: "dpe",
        resume: "DPE E, consommation 268 kWh/m²/an, GES 8 kg CO2/m²/an",
        conclusion: "Classe énergétique E",
      },
    ],
    dpe: { classeEnergie: "E", surfaceHabitable: 61.73 },
  },
};

const PROPERTY_SHEET = {
  typeReel: "ficheBien",
  ficheBien: { adresse: "7 B RUE DES LILAS", ville: "GRENOBLE", surface: 63 },
};

const TAX_NOTICE = {
  typeReel: "taxe",
  taxe: {
    // A notice lists SEVERAL properties: the agency was precisely asking « es-tu sûr
    // d'avoir pris le bon bien ? ». The answer is to show them all.
    proprietes: [
      { adresse: "7 B RUE DES LILAS 38000 GRENOBLE", cotisation: 734, teom: 121 },
      { adresse: "15 CHE DES ACACIAS 73000 CHAMBERY", cotisation: 588, teom: 87 },
    ],
  },
};

function registry6273() {
  let r: DocumentReadingRegistry = registerDocumentReading(
    {},
    doc("d-acte", "Titre propriete", "titre_propriete.pdf", "acte", DEED)
  );
  r = registerDocumentReading(r, doc("d-dpe", "DPE", "dpe_file.pdf", "diagnostic", DIAGNOSTIC));
  r = registerDocumentReading(r, doc("d-fiche", "Descriptif bien impots", "descriptif.pdf", "ficheBien", PROPERTY_SHEET));
  r = registerDocumentReading(r, doc("d-taxe", "Derniere taxe fonciere", "taxe.pdf", "taxe", TAX_NOTICE));
  return r;
}

function doc(documentId: string, gedLabel: string, fileName: string, nature: DocumentKind, fields: Record<string, unknown>) {
  return { documentId, libelleGed: gedLabel, nomFichier: fileName, nature, champs: fields, luLe: "2026-08-15T22:06:00.000Z" };
}

const statusesOf = (keys: string[]) => {
  const states: MandateRequirementState[] = MANDATE_REQUIREMENTS.filter((b) => keys.includes(b.cle)).map((requirement) => ({
    besoin: requirement,
    couvert: false,
  }));
  return states;
};

/* ═══════════════════════════════════════════════════════════════════════ */

describe("the measured surface, « la plus fiable de toutes »", () => {
  it("extracts it from the sentence when the dedicated field stayed empty", () => {
    const seen = valuesReadForMandateRequirement("surfaceHabitable", registry6273()).map((v) => v.valeur);
    expect(seen).toContain("61.73");
  });

  it("does not take the DPE consumption for a surface", () => {
    // « 268 kWh/m²/an »: the number does precede « m² ». Without a safeguard, the
    // consumption became a living-surface candidate.
    const seen = valuesReadForMandateRequirement("surfaceHabitable", registry6273()).map((v) => v.valeur);
    expect(seen).not.toContain("268");
  });

  it("proposes the measurement by default, even when it confirms GP1", () => {
    // ⚠ THE SNEAKIEST DEFECT: the diagnosis said 61.73 like GP1, so it
    // was left out of the « valeurs contraires » list, hence invisible,
    // hence never proposed. The manager arbitrated between the deed and the tax
    // record without knowing that the measurement supported GP1.
    const d = divergencesWithGp1(statusesOf(["surfaceHabitable"]), registry6273(), {
      surfaceHabitable: "61.73",
    });
    expect(d).toHaveLength(1);
    expect(d[0].proposee).toBe("61.73");
    const sources = d[0].valeursLues.map((v) => v.nature);
    expect(sources).toContain("diagnostic");
  });

  it("also shows diverging surfaces, without hiding them", () => {
    const d = divergencesWithGp1(statusesOf(["surfaceHabitable"]), registry6273(), {
      surfaceHabitable: "61.73",
    });
    const values = d[0].valeursLues.map((v) => v.valeur);
    expect(values).toContain("63.04");
    expect(values).toContain("63");
  });
});

describe("the address, which was displayed four times", () => {
  it("does not repeat the postcode and town already written in the line", () => {
    const seen = valuesReadForMandateRequirement("adresseBien", registry6273());
    const fromDeed = seen.find((v) => v.documentId === "d-acte")!.valeur;
    // « 38000 » and « GRENOBLE » already appear in `acte.adresse`.
    expect(fromDeed.match(/38000/g) ?? []).toHaveLength(1);
    expect(fromDeed.match(/GRENOBLE/gi) ?? []).toHaveLength(1);
  });

  it("gives one address per taxed property, so the right one is ticked", () => {
    // Answer to « dans TF, es-tu sûr d'avoir pris le bon bien ? »: we do not
    // choose, we show both.
    const seen = valuesReadForMandateRequirement("adresseBien", registry6273())
      .filter((v) => v.nature === "taxe")
      .map((v) => v.valeur);
    expect(seen).toHaveLength(2);
    expect(seen).toContain("7 B RUE DES LILAS 38000 GRENOBLE");
    expect(seen).toContain("15 CHE DES ACACIAS 73000 CHAMBERY");
  });
});

describe("ticking a value must change NOTHING in the documents read", () => {
  it("does not alter the registry when the property manager arbitrates", () => {
    // ⚠⚠ THE DEFECT THAT EXPLAINED THREE SYMPTOMS AT ONCE. The assembly
    // shared its objects with the registry: arbitration rewrote the DOCUMENT.
    // The agency ticked a surface and the whole block vanished, because
    // every document had just received the same value.
    const registry = registry6273();
    const before = JSON.stringify(registry);
    assembleMandate({
      registre: registry,
      valeursGp1: {},
      choix: { surfaceHabitable: "63.04", adresseBien: "7 B RUE DES LILAS 38000 GRENOBLE" },
      saisies: {},
      valeursLues: (key) => valuesReadForMandateRequirement(key, registry),
      besoins: MANDATE_REQUIREMENTS,
    });
    expect(JSON.stringify(registry)).toBe(before);
  });

  it("the divergence survives a choice", () => {
    const registry = registry6273();
    const gp1 = { surfaceHabitable: "61.73" };
    const before = divergencesWithGp1(statusesOf(["surfaceHabitable"]), registry, gp1);
    assembleMandate({
      registre: registry,
      valeursGp1: gp1,
      choix: { surfaceHabitable: "63.04" },
      saisies: {},
      valeursLues: (key) => valuesReadForMandateRequirement(key, registry),
      besoins: MANDATE_REQUIREMENTS,
    });
    const after = divergencesWithGp1(statusesOf(["surfaceHabitable"]), registry, gp1);
    expect(after).toEqual(before);
  });

  it("does not spread the chosen value over every address field", () => {
    // Writing everywhere put the whole address into `acte.cp`.
    const registry = registry6273();
    const a = assembleMandate({
      registre: registry,
      valeursGp1: {},
      choix: { adresseBien: "7 B RUE DES LILAS 38000 GRENOBLE" },
      saisies: {},
      valeursLues: (key) => valuesReadForMandateRequirement(key, registry),
      besoins: MANDATE_REQUIREMENTS,
    });
    const deed = a.extraction.acte as Record<string, unknown>;
    expect(deed.cp).toBe("38000");
    expect(deed.ville).toBe("GRENOBLE");
  });
});

describe("the engine memory: what it finds outside the table", () => {
  it("names the places the table did not look at", () => {
    // ⚠ THIS IS THE ANSWER TO « je ne veux pas avoir à te dire de mieux chercher ».
    // The search returns the EXACT place where it found something, so the table
    // learns it, instead of the agency discovering it on screen.
    const found = discoveredFieldPaths(registry6273(), (key) => mandateRequirementPaths(key));
    // Each discovery carries an example: an empty place is not reported.
    for (const t of found) expect(t.exemple.length).toBeGreaterThan(0);
    // ⚠ AND ABOVE ALL: nothing must be reported as a discovery when the
    // table already knows it. A memory that repeats what is already known is no
    // longer read, and the real discovery drowns in it.
    for (const t of found) {
      expect(mandateRequirementPaths(t.cleBesoin)).not.toContain(t.chemin);
    }
  });

  it("does not propose the property address as the landlord home", () => {
    // ⚠ Same word, opposite notion: in the deed, `adresse`
    // is the PROPERTY's. Proposing it as home would make the mandate say that
    // the owner lives in the dwelling he is letting.
    const values = searchAllReadings("domicileMandant", registry6273()).map((t) => t.valeur);
    expect(values).not.toContain("GRENOBLE (ISERE) (38000), 7 B Rue des Lilas");
  });

  it("does not pick the Carrez surface as living surface", () => {
    // ⚠ The two notions must not be confused (business rule). The search
    // must stay a search, not a guess.
    const t = searchAllReadings("surfaceHabitable", registry6273());
    expect(t.every((x) => !x.chemin.toLowerCase().includes("carrez"))).toBe(true);
  });

  it("does not take the taxpayer address for the property address", () => {
    const registry = registerDocumentReading(
      {},
      doc("d-taxe2", "Taxe", "taxe.pdf", "taxe", {
        typeReel: "taxe",
        taxe: {
          adresseRedevable: "11 allée des Peupliers AIX-LES-BAINS",
          proprietes: [{ adresse: "7 B RUE DES LILAS 38000 GRENOBLE" }],
        },
      })
    );
    const values = searchAllReadings("adresseBien", registry).map((t) => t.valeur);
    expect(values).toContain("7 B RUE DES LILAS 38000 GRENOBLE");
    expect(values).not.toContain("11 allée des Peupliers AIX-LES-BAINS");
  });
});

describe("what is ticked in advance", () => {
  it("ticks GP1 on the property address", () => {
    // The agency's request 2026-08-16: these two addresses are kept up to date by
    // the agency, whereas a deed can be twenty years old.
    const d = divergencesWithGp1(statusesOf(["adresseBien"]), registry6273(), {
      adresseBien: "7 Rue des Lilas 38000 GRENOBLE",
    });
    expect(d[0].proposee).toBe("7 Rue des Lilas 38000 GRENOBLE");
  });

  it("ticks GP1 on the principal home", () => {
    const registry = registry6273();
    const d = divergencesWithGp1(statusesOf(["domicileMandant"]), registry, {
      domicileMandant: "11 allée des Peupliers 73100 AIX-LES-BAINS",
    });
    if (d.length) {
      expect(d[0].proposee).toBe("11 allée des Peupliers 73100 AIX-LES-BAINS");
    }
  });

  it("lets the measurement prevail on the surface, not GP1", () => {
    // ⚠ The two rules coexist and must not step on each other.
    const d = divergencesWithGp1(statusesOf(["surfaceHabitable"]), registry6273(), {
      surfaceHabitable: "63.04",
    });
    expect(d[0].proposee).toBe("61.73");
  });
});

describe("documents later than the mandate (test setting)", () => {
  it("sets aside the lease and the inventory, naming them", () => {
    // ⚠ The 6273 construction year came from the LEASE whereas the deed says
    // otherwise: a value that would not exist in a real submission.
    const docs = [
      { documentId: "d1", libelle: "Titre propriete" },
      { documentId: "d2", libelle: "Bail signe" },
      { documentId: "d3", libelle: "Edl entree" },
      { documentId: "d4", libelle: "Derniere taxe fonciere" },
    ];
    const p = fullMandateReadingPlan(statusesOf(["adresseBien"]), {}, docs, {
      sansPiecesPosterieuresAuMandat: true,
    });
    expect(p.ecartees.map((e) => e.documentId).sort()).toEqual(["d2", "d3"]);
    const openItems = [...p.pourLeMandat, ...p.pourCompleterGp1].map((e) => e.documentId);
    expect(openItems).not.toContain("d2");
    expect(openItems).not.toContain("d3");
    expect(openItems).toContain("d4");
  });

  it("sets nothing aside when the setting is off", () => {
    // ⚠ This is NOT a business rule: a property can arrive already let.
    const docs = [
      { documentId: "d1", libelle: "Titre propriete" },
      { documentId: "d2", libelle: "Bail signe" },
    ];
    const p = fullMandateReadingPlan(statusesOf(["adresseBien"]), {}, docs);
    expect(p.ecartees).toEqual([]);
    const openItems = [...p.pourLeMandat, ...p.pourCompleterGp1].map((e) => e.documentId);
    expect(openItems).toContain("d2");
  });
});

describe("the machine-readable zone must prove itself", () => {
  it("rejects the zone returned on 6273: it fails its own checks", () => {
    // ⚠⚠ THE MOST SERIOUS CASE OF THE WHOLE PROJECT (16/08/2026). The engine returned,
    // for Samira HADDOUCHE's passport, an identity « LECLERC Agathe »
    // with a complete and perfectly credible-looking machine-readable
    // zone. The document is the right one (fingerprint checked, byte for
    // byte) and it is a scan with no text: the reading is therefore an INVENTION.
    //
    // A wrong value can be spotted; a fabricated zone passes every
    // format check. Except ONE, and it is free: the ICAO 9303 standard makes
    // the zone carry its own check digits. An invented zone
    // has no reason to satisfy them.
    const inventedMrz = "P<FRLECLERC<<AGATHE<<<<<<<<<<<<<<<<<<<<<<27M340516FRA8411031F2502144<<<<<<<<<<<<<<<<<4";
    const v = verifyMrz(inventedMrz, {
      nom: "LECLERC",
      dateNaissance: "1984-11-03",
      dateExpiration: "2025-02-14",
      sexe: "F",
      numeroDocument: "27M340516",
    });
    expect(v.statut).not.toBe("verifiee");
  });

  it("a missing zone is not a wrong zone", () => {
    // ⚠ Do not confuse: « pas de bande » is reported, « bande fausse » raises an alert.
    expect(verifyMrz(null, { nom: "HADDOUCHE" }).statut).toBe("absente");
  });
});

describe("another person's identity document", () => {
  it("rejects a passport not in the owner's name", () => {
    // ⚠⚠ REAL 6273 CASE: `piece_identite_SamiraHADDOUCHE_e3f81.pdf` contains
    // Agathe LECLERC's passport. Without this check, the mandate would have gone out
    // in a stranger's name.
    const registry = registerDocumentReading(
      {},
      doc("d-cni", "Piece identite", "piece_identite_SamiraHADDOUCHE_e3f81.pdf", "cni", {
        typeReel: "cni",
        cni: { nom: "LECLERC", prenoms: "AGATHE", dateNaissance: "1984-11-03" },
      })
    );
    const alerts = documentsInWrongName(registry, "Samira Karima HADDOUCHE");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].motif).toBe("nomDifferent");
    expect(alerts[0].nomSurLaPiece).toContain("LECLERC");
    expect(alerts[0].nomAttendu).toContain("HADDOUCHE");
  });

  /**
   * ⚠⚠ THIS TEST CHANGED MEANING ON 03/09/2026, ON THE AGENCY'S ORDER: « laisse
   * ce problème de côté, tu ne lis plus les bandes. »
   *
   * It checked that an unverifiable zone got the document rejected even in the right
   * name. As the zone is no longer read at all, it no longer triggers anything, and this
   * test now records that fact rather than the opposite.
   *
   * ⚠⚠ WHAT WE LOSE, AND IT MUST BE KNOWN: a passport whose MACHINE-READABLE ZONE
   * carries a name other than the page's (the exact 6273 case: zone LECLERC, page
   * HADDOUCHE) no longer comes out through this path. It is still caught when the READ name does not
   * match the expected principal, which the case just above tests.
   * That is the price of the decision, measured and accepted: the engine's copy of the zone
   * is wrong on perfect cards, and the alert fired on everything.
   */
  it("the zone no longer triggers anything: it is no longer read (03/09/2026)", () => {
    // The page carries HADDOUCHE, the zone carries LECLERC: this is the real
    // 6273 case. As the READ name matches the expected principal, nothing comes out.
    const registry = registerDocumentReading(
      {},
      doc("d-cni", "Piece identite", "passeport.pdf", "cni", {
        typeReel: "cni",
        cni: {
          nom: "HADDOUCHE",
          prenoms: "SAMIRA",
          dateNaissance: "1984-11-03",
          dateExpiration: "2025-02-14",
          sexe: "F",
          numeroDocument: "27M340516",
          mrz: "P<FRLECLERC<<AGATHE<<<<<<<<<<<<<<<<<<<<<<27M340516FRA8411031F2502144<<<<<<<<<<<<<<<<<4",
        },
      })
    );
    expect(documentsInWrongName(registry, "HADDOUCHE Samira")).toEqual([]);
  });

  /**
   * ⚠⚠ AND WHAT STILL PROTECTS, WITHOUT ANY ZONE: the READ name compared with the
   * expected principal. This path remains the 6273 safeguard, and it
   * depends on no machine-readable zone.
   */
  it("a document in another person's name still comes out, without the zone", () => {
    const registry = registerDocumentReading(
      {},
      doc("d-cni", "Piece identite", "passeport.pdf", "cni", {
        typeReel: "cni",
        cni: { nom: "LECLERC", prenoms: "AGATHE" },
      })
    );
    const alerts = documentsInWrongName(registry, "HADDOUCHE Samira");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].motif).toBe("nomDifferent");
  });

  it("accepts the document when it is indeed the same person", () => {
    const registry = registerDocumentReading(
      {},
      doc("d-cni", "Piece identite", "cni.pdf", "cni", {
        typeReel: "cni",
        cni: { nom: "HADDOUCHE", prenoms: "Samira Karima" },
      })
    );
    expect(documentsInWrongName(registry, "HADDOUCHE Samira")).toEqual([]);
  });

  it("says nothing while the owner's name is unknown", () => {
    // ⚠ Without a reference, every document would be declared « au mauvais nom ».
    const registry = registerDocumentReading(
      {},
      doc("d-cni", "Piece identite", "cni.pdf", "cni", {
        typeReel: "cni",
        cni: { nom: "LECLERC", prenoms: "AGATHE" },
      })
    );
    expect(documentsInWrongName(registry, null)).toEqual([]);
  });
});

describe("easements, searched in the wrong pass", () => {
  it("finds them in the deed supplements", () => {
    const seen = valuesReadForMandateRequirement("servitudes", registry6273());
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[0].valeur).toContain("Servitude de passage");
  });

  it("counts the requirement as fulfilled", () => {
    const e = mandateRequirementCoverageFromRegistry(statusesOf(["servitudes"]), registry6273());
    expect(e[0].couvert).toBe(true);
  });
});

describe("the completion year, taken from a property origin paragraph", () => {
  /**
   * ⚠ The agency's finding of 16/08/2026: « il s'agit ici de l'origine de la
   * propriété qui reprend tout l'historique des mutations, donc à un moment
   * tous les biens ont été en VEFA […] ne garde pas VEFA ici car le bien n'a
   * pas été acheté en VEFA, ça crée une ambiguïté. Dans date de construction
   * prend juste l'année. »
   */
  it("returns only the year, never the paragraph", () => {
    const seen = searchAllReadings("anneeConstruction", registry6273());
    expect(seen.length).toBeGreaterThan(0);
    for (const v of seen) {
      expect(v.valeur).toMatch(/^\d{4}$/);
    }
  });

  it("lets « état futur d’achèvement » surface nowhere", () => {
    const seen = searchAllReadings("anneeConstruction", registry6273());
    for (const v of seen) {
      expect(v.valeur.toLowerCase()).not.toContain("futur");
    }
  });

  it("does find 1986 in the paragraph", () => {
    const seen = searchAllReadings("anneeConstruction", registry6273());
    expect(seen.map((v) => v.valeur)).toContain("1986");
  });
});

/**
 * WHAT REPLACES THE ZONE: GP1 AGAINST THE SUBMITTED CARDS.
 *
 * ⚠⚠ The agency's order of 03/09/2026, after having the machine-readable zone
 * suspended: « cette comparaison, tu dois pouvoir la faire avec les données de
 * GP1 et les CNI déposées. »
 *
 * Checked the same day on the real 6141 readings: GP1 carries
 * « WEIMIN GAO » and « ELISE GAO », the cards carry « GAO Weimin » and
 * « HU, Ying Xi Elise ». Zero alerts, without any zone. This test freezes this
 * cross-check, with substituted identities.
 *
 * ⚠ What makes it hold is rule 32: « ELISE GAO » shares only her first name
 * with Madame's card, but the missing word, GAO, is the name of
 * ANOTHER principal of the file. So it is a married couple, not a stranger.
 */
describe("GP1 cross-check against the cards, without machine-readable zone", () => {
  const coupleRegistry = () => {
    let r = registerDocumentReading(
      {},
      doc("d-monsieur", "Piece identite", "monsieur.png", "cni", {
        typeReel: "cni",
        cni: { nom: "MARTIN", prenoms: "Paul" },
      })
    );
    r = registerDocumentReading(
      r,
      doc("d-madame", "Piece identite", "madame.pdf", "cni", {
        typeReel: "cni",
        // The card carries her BIRTH name and all her first names.
        cni: { nom: "BERNARD", prenoms: "ANNE MARIE CLAIRE" },
      })
    );
    return r;
  };

  it("the GP1 married name joins the card in the birth name", () => {
    // GP1 knows Madame as « CLAIRE MARTIN »: first name + husband's name.
    const alerts = documentsInWrongName(coupleRegistry(), ["PAUL MARTIN", "CLAIRE MARTIN"]);
    expect(alerts).toEqual([]);
  });

  it("but a card truly foreign to the file still comes out", () => {
    const r = registerDocumentReading(
      coupleRegistry(),
      doc("d-tiers", "Piece identite", "tiers.pdf", "cni", {
        typeReel: "cni",
        cni: { nom: "DURAND", prenoms: "Sophie" },
      })
    );
    const alerts = documentsInWrongName(r, ["PAUL MARTIN", "CLAIRE MARTIN"]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].nomSurLaPiece).toContain("DURAND");
  });

  it("with a SINGLE principal, the usage name shortcut does not apply", () => {
    // Another principal is needed for the missing name to be explained by a
    // marriage: without one, we do not guess.
    const alerts = documentsInWrongName(coupleRegistry(), ["CLAIRE MARTIN"]);
    expect(alerts.length).toBeGreaterThan(0);
  });

  /**
   * ⚠⚠ THE LOCK ON THE DECISION OF 03/09/2026. The agency: « laisse ce problème de
   * côté, tu ne lis plus les bandes. » A decision that lives only in a
   * comment is undone by the first session that finds the code « incomplet ».
   * These two tests hold it: turning the zone back on makes them fail, and whoever
   * turns it back on must then explain why in front of a written decision.
   */
  it("a WRONG zone no longer triggers anything: it is no longer read", () => {
    // The zone copied from Mr GAO's card on 03/09/2026, with its three
    // wrong characters (number check key swallowed, H for M, D for zero). No
    // check digit comes out right, and yet the card is perfect.
    const r = registerDocumentReading(
      {},
      doc("d-gao", "Piece identite", "monsieur.png", "cni", {
        typeReel: "cni",
        cni: {
          nom: "GAO",
          prenoms: "WEIMIN",
          mrz: "IDFRAAGGLFVMN8<<<<<<<<<<<<<<<<8104177H3405215FRA<<<D",
          dateNaissance: "1981-04-17",
          sexe: "M",
        },
      })
    );
    expect(documentsInWrongName(r, ["WEIMIN GAO"])).toEqual([]);
  });

  it("the zone reader stays whole: what is suspended is its USE", () => {
    // Nothing was removed from `mrz-reader.ts`: the day the copy is reliable, a
    // single flag turns everything back on. So the reader must keep judging.
    expect(MRZ_CHECK_SUSPENDED).toBe(true);
    expect(
      verifyMrz("IDFRAAGGLFVMN8<<<<<<<<<<<<<<<<8104177H3405215FRA<<<D", {
        nom: "GAO",
      }).statut
    ).not.toBe("verifiee");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ READING A NAME IN THE ZONE IS NOT VERIFYING THE ZONE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Nuance set by the agency on 04/09/2026, in front of the back of Mme PEN's card
 * filed under « pièce d'identité au nom d'une autre personne »: « même si je
 * t'ai demandé de ne plus vérifier la MRZ, LIRE que c'est le nom de PEN SOPHEA
 * n'est pas compliqué. »
 *
 * VERIFYING means recomputing the check digits and drawing proof from them:
 * that is what stays suspended. READING means taking the letters written before
 * the double chevron. A back carries no plain name: without this reading,
 * a valid side has nothing to compare and falls among the foreign documents.
 */
describe("the back of a card, which carries no plain name", () => {
  const wifeBackSide = () =>
    registerDocumentReading(
      {},
      doc("d-verso", "Piece identite verso", "piece_identite_verso_SopheaFAURE.jpg", "cni", {
        typeReel: "cni",
        // A real back: no name, no first names, only the dates and the zone.
        cni: {
          nom: null,
          prenoms: null,
          dateDelivrance: "2022-03-10",
          adresse: "8 RUE DES LILAS 75012 PARIS",
          mrz: "IDFRAKR4WM7HD22<<<<<<<<<<<<<<<\n8209142F3203097FRA<<<<<<<<<<<8\nPEN<<SOPHEA<<<<<<<<<<<<<<<<<<<",
        },
      })
    );

  it("is no longer taken for an unknown woman's document", () => {
    expect(documentsInWrongName(wifeBackSide(), ["Sophea PEN"])).toEqual([]);
  });

  it("and the zone name is still checked against the file: a third party comes out", () => {
    // We READ the name, we do not absolve it: a card foreign to the file must
    // keep coming up, otherwise the check would be useless.
    expect(documentsInWrongName(wifeBackSide(), ["Marie DURAND"]).length).toBeGreaterThan(0);
  });

  it("an illegible zone makes up no name", () => {
    const r = registerDocumentReading(
      {},
      doc("d-flou", "Piece identite verso", "verso.jpg", "cni", {
        typeReel: "cni",
        cni: { nom: null, prenoms: null, mrz: "<<<<<<<<<<<<<<<<" },
      })
    );
    // With no legible name anywhere, the document is let through, not accused.
    expect(documentsInWrongName(r, ["Sophea PEN"])).toEqual([]);
  });

  it("where a name is PRINTED, it prevails, never the zone", () => {
    // Otherwise we would turn back on, through the zone, what the 03/09 order switched off.
    const r = registerDocumentReading(
      {},
      doc("d-recto", "Piece identite", "recto.jpg", "cni", {
        typeReel: "cni",
        cni: { nom: "DURAND", prenoms: "Marie", mrz: "PEN<<SOPHEA<<<<<<<<<<<<<<<<<<<" },
      })
    );
    const alerts = documentsInWrongName(r, ["Sophea PEN"]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].nomSurLaPiece).toContain("DURAND");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WE DO NOT BLOCK THE MANDATE ON A QUESTION WE CANNOT CLOSE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 04/09/2026: « ici tu as gardé un bout de l'erreur que tu
 * avais faite en demandant les éléments de la société vendeuse. » Its screen
 * showed in red, with no way out: « Le mandat ne peut pas partir tant qu'il
 * manque : la société mandante, raison sociale, forme, SIREN, siège, gérant. »
 *
 * ⚠ It was also the cause of the inert « Valider » button, left unexplained
 * since 03/09: a blocking requirement impossible to satisfy stops the
 * journey forever.
 */
describe("a conditional requirement whose condition is unknown", () => {
  it("stays SET, but no longer blocks the mandate", () => {
    const company = mandateRequirementsForPrincipal(null).find((b) => b.cle === "societeMandante");
    // It shows and is asked: we do not decide that the landlord is a natural person.
    expect(company).toBeDefined();
    // But it no longer stops anything: the question has no way to be closed.
    expect(company!.bloquant).toBe(false);
    expect(company!.siIntrouvable).toContain("l'acte n'a pas été lu");
  });

  it("as soon as the deed says « société », it blocks again", () => {
    const company = mandateRequirementsForPrincipal(true).find((b) => b.cle === "societeMandante");
    expect(company!.bloquant).toBe(true);
  });

  it("and when the deed says « personne physique », it disappears", () => {
    expect(mandateRequirementsForPrincipal(false).map((b) => b.cle)).not.toContain("societeMandante");
  });

  it("same rule for co-ownership, which is not known either", () => {
    const coOwnership = mandateRequirementsForPrincipal(false, null).filter((b) => b.siCopropriete);
    expect(coOwnership.length).toBeGreaterThan(0);
    for (const b of coOwnership) expect(b.bloquant).toBe(false);
  });

  it("a requirement depending on no condition keeps its force", () => {
    // Without this safeguard, we would have loosened the whole screen at once.
    const blocking = mandateRequirementsForPrincipal(null).filter((b) => !b.siSociete && !b.siCopropriete && b.bloquant);
    expect(blocking.length).toBeGreaterThan(0);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ READING A NAME IN THE ZONE: THE FUNCTION HAD NO TEST.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Found on 04/09/2026 while checking the 6312 record before its erasure.
 * `readMrzName` was born that day, from the nuance set by the agency on the
 * back of Mme PEN's card: « même si je t'ai demandé de ne plus vérifier
 * la MRZ, LIRE que c'est le nom de PEN SOPHEA n'est pas compliqué. »
 *
 * ⚠⚠ AND IT WAS THE MOST DANGEROUS GAP. The memory note that survives
 * the erasure keeps only « tu ne lis plus les bandes ». Without these tests, the
 * next session reads that instruction, also cuts the name READING, and every
 * silent back falls back into « pièce d'identité au nom d'une autre personne »,
 * the exact defect the agency had fixed.
 */
describe("reading a name in the zone, without ever verifying it", () => {
  it("reads « PEN SOPHEA » on the real back of Madame's card", () => {
    const read = readMrzName("IDFRAKR4WM7HD22<<<<<<<<<<<<<<<\n8209142F3203097FRA<<<<<<<<<<<8\nPEN<<SOPHEA<<<<<<<<<<<<<<<<<<<");
    expect(read?.nom).toBe("PEN");
    expect(read?.prenoms).toEqual(["SOPHEA"]);
  });

  it("also reads several first names, on Mme HU's card", () => {
    const read = readMrzName("HU<<YING<XI<ELISE<<<<<<<<<<<<");
    expect(read?.nom).toBe("HU");
    expect(read?.prenoms).toEqual(["YING", "XI", "ELISE"]);
  });

  it("returns NOTHING when the name area is not found: no guessing", () => {
    expect(readMrzName("<<<<<<<<<<<<<<<<<<<<")).toBeNull();
    expect(readMrzName("")).toBeNull();
    expect(readMrzName(null)).toBeNull();
    expect(readMrzName(undefined)).toBeNull();
  });

  it("a one-letter name is copy noise, not a name", () => {
    // A wrong name is worth less than no name at all.
    expect(readMrzName("A<<JEAN<<<<<<<<<")).toBeNull();
  });

  it("it VERIFIES NOTHING: no check digit is recomputed", () => {
    // A zone whose check digits are wrong still returns its
    // name: that is the whole point of the agency's nuance. Verifying stays suspended,
    // reading never was.
    const read = readMrzName("PEN<<SOPHEA<<<<<<<<<<<<<<<<<<<");
    expect(read?.nom).toBe("PEN");
  });
});
