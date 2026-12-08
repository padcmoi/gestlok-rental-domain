import { describe, it, expect } from "vitest";
import {
  authoritativeTitleDeed,
  rankTitleDeeds,
  deedOwnerNames,
  deedRejectionReason,
} from "../../src/title-deed/authoritative-deed-selection";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

/**
 * WHICH DEED IS AUTHORITATIVE WHEN THE FILE HOLDS SEVERAL.
 *
 * ⚠⚠ THE REAL 6141 CASE, ON 03/09/2026: an asbestos diagnostics file
 * had been classified as a deed by the reader, IN ADDITION to the real title.
 * The file context was taken from that document because it came first in
 * the document store. On screen: no owner named, no co-ownership, so a
 * generic identity box instead of one per principal, and no charge statement
 * requested although the property IS in co-ownership.
 */

function deedReading(registry: DocumentReadingRegistry, fileName: string, deedFields: Record<string, unknown>) {
  return registerDocumentReading(registry, {
    documentId: fileName,
    libelleGed: "",
    nomFichier: fileName,
    nature: "acte",
    champs: { typeReel: "acte", acte: deedFields },
    luLe: "2026-09-03T10:00:00.000Z",
  });
}

/** What the real 6141 title carries: two holders, the co-ownership, one lot. */
const REAL_TITLE_DEED = {
  typeTitre: "acte_complet",
  adresse: "12 rue des Lilas",
  cp: "00001",
  ville: "Exampleville",
  copropriete: true,
  detenteurs: [{ prenom: "Elise", nom: "GAO" }, { nom: "HU" }],
  lots: [{ num: "17", tantiemes: "352/10000" }],
  anneeConstruction: 1978,
};

/** What the asbestos file returned once classified as a deed: almost nothing. */
const MISFILED_ASBESTOS_FILE = {
  adresse: "12 rue des Lilas",
  copropriete: false,
  detenteurs: [],
};

/**
 * ⚠⚠ REJECTING IS A DECISION, AND A DECISION IS RECORDED (rule 22).
 *
 * A document set aside without a word is exactly what cost a day on the
 * 6141: the screen showed a wrong context without saying where it came from.
 */
describe("why a document was rejected", () => {
  it("says the rejected document did not say what it was", () => {
    let r = deedReading({}, "scan_0057.pdf", {
      adresse: "4 impasse des Glycines",
      ville: "Sainte-Fleur",
      detenteurs: [{ prenom: "Camille", nom: "DORVAL" }],
    });
    r = deedReading(r, "titre.pdf", {
      typeTitre: "acte_complet",
      adresse: "4 impasse des Glycines",
      detenteurs: [{ prenom: "Camille", nom: "DORVAL" }],
    });
    const [kept, rejected] = rankTitleDeeds(r);
    expect(deedRejectionReason(kept, rejected)).toContain("n'a pas dit ce qu'elle était");
  });
});

/**
 * WHAT A TITLE TYPE IS WORTH, and nothing beyond what the document says.
 *
 * The rank table only knows a handful of spellings: anything it does not know
 * must rank BETWEEN the full deed and the certificate, never above or below.
 */
describe("the rank of a title type", () => {
  const SAME_CONTENT = {
    adresse: "4 impasse des Glycines",
    detenteurs: [{ prenom: "Camille", nom: "DORVAL" }],
  };
  const deedOfType = (registry: DocumentReadingRegistry, fileName: string, titleType: string) =>
    deedReading(registry, fileName, { ...SAME_CONTENT, typeTitre: titleType });

  it("a VEFA is worth a full deed, a Carrez certificate is not a title", () => {
    // A VEFA is indeed the title of whoever bought off-plan; a Carrez
    // certificate classified as a deed carries neither regime nor easements.
    let r = deedOfType({}, "carrez.pdf", "certificat_carrez");
    r = deedOfType(r, "attestation-sans-prix.pdf", "attestation_sans_prix");
    r = deedOfType(r, "vefa.pdf", "vefa");
    expect(rankTitleDeeds(r).map((c) => c.nomFichier)).toEqual(["vefa.pdf", "carrez.pdf", "attestation-sans-prix.pdf"]);
  });

  it("a type returned in capitals or surrounded by spaces keeps its rank", () => {
    let r = deedOfType({}, "attestation.pdf", "attestation");
    r = deedOfType(r, "acte-complet.pdf", "  ACTE_COMPLET  ");
    expect(authoritativeTitleDeed(r)!.nomFichier).toBe("acte-complet.pdf");
    expect(authoritativeTitleDeed(r)!.typeTitre).toBe("ACTE_COMPLET");
  });

  it("⚠ a type unknown to the table ranks like a type not returned", () => {
    // The unknown must neither let a misfiled document beat a real
    // certificate, nor lose a deed whose reading wrote something else.
    let r = deedOfType({}, "attestation.pdf", "attestation");
    r = deedOfType(r, "partage.pdf", "acte_de_partage");
    r = deedOfType(r, "acte-complet.pdf", "acte_complet");
    expect(rankTitleDeeds(r).map((c) => c.nomFichier)).toEqual(["acte-complet.pdf", "partage.pdf", "attestation.pdf"]);
  });
});

/**
 * The same document, read TWICE: pass 1 on the normalised opening pages, pass
 * 2 on the whole document, stored apart under `acteComplements`.
 */
function twoPassDeed(registry: DocumentReadingRegistry, fileName: string, firstPass: unknown, secondPass: unknown) {
  return registerDocumentReading(registry, {
    documentId: fileName,
    libelleGed: "",
    nomFichier: fileName,
    nature: "acte",
    champs: { typeReel: "acte", acte: firstPass, acteComplements: secondPass },
    luLe: "2026-09-05T10:00:00.000Z",
  });
}

/** The file deed's fields, once both passes are combined. */
const keptFields = (registry: DocumentReadingRegistry) => authoritativeTitleDeed(registry)!.acte;

/**
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE SECOND READING FILLS THE FIRST, AND IT IS ALREADY PAID.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * Measured on the 6455 on 05/09/2026: the second pass had read the sentence
 * naming the buyer, which carries the registry office. It was paid for, kept
 * on disk, and reached no screen, which showed « non lu, relisez le Kbis ».
 * The filling happens HERE, at display time: readings already paid for
 * benefit at once, without reopening any document.
 */
describe("what the second pass fills", () => {
  const QUOTE =
    "La Société dénommée LES TROIS TILLEULS, immatriculée au Registre du Commerce et des Sociétés de Sainte-Fleur, A acquis";

  const FIRST_PASS = {
    typeTitre: "acte_complet",
    adresse: "4 impasse des Glycines",
    detenteurs: [{ prenom: "Camille", nom: "DORVAL" }],
  };

  it("⚠⚠ the sentence naming the buyer, read by the second pass, finally reaches the screen", () => {
    const r = twoPassDeed({}, "titre.pdf", FIRST_PASS, { citationAcquereur: QUOTE, pieces: 3 });
    expect(keptFields(r).citationAcquereur).toBe(QUOTE);
    expect(keptFields(r).pieces).toBe(3);
  });

  it("⚠ we fill, we never overwrite: what pass 1 filled keeps priority", () => {
    // Pass 1 reads the normalised part, the most reliable.
    const r = twoPassDeed(
      {},
      "titre.pdf",
      { ...FIRST_PASS, anneeConstruction: 1978, syndic: "Cabinet LAVANDIN" },
      {
        anneeConstruction: 1900,
        syndic: "Cabinet DU VIEUX PONT",
      }
    );
    expect(keptFields(r).anneeConstruction).toBe(1978);
    expect(keptFields(r).syndic).toBe("Cabinet LAVANDIN");
  });

  it("fills a structured field that pass 1 had left empty", () => {
    const r = twoPassDeed(
      {},
      "titre.pdf",
      { ...FIRST_PASS, servitudes: [] },
      {
        servitudes: ["passage sur la parcelle voisine"],
        mentionsParticulieres: { droitDePreemption: "commune" },
      }
    );
    expect(keptFields(r).servitudes).toEqual(["passage sur la parcelle voisine"]);
    expect(keptFields(r).mentionsParticulieres).toEqual({ droitDePreemption: "commune" });
  });

  it("a field the second pass did not fill fills nothing", () => {
    // A blank string, an empty list, an object without any key: the second
    // pass read nothing there, and filling with emptiness is not information.
    const r = twoPassDeed({}, "titre.pdf", FIRST_PASS, { syndic: "   ", servitudes: [], mentionsParticulieres: {} });
    expect(keptFields(r).syndic).toBeUndefined();
    expect(keptFields(r).servitudes).toBeUndefined();
    expect(keptFields(r).mentionsParticulieres).toBeUndefined();
  });

  it("⚠⚠ the second pass AREA is never taken", () => {
    // The 6455, 05/09/2026: the second pass had stored the plot size under
    // `surface`, and the screen showed it as the living area of a much smaller
    // house. Storing a value without knowing WHAT IT MEASURES is worse than
    // leaving it unused.
    const r = twoPassDeed({}, "titre.pdf", FIRST_PASS, { surface: 318, contenanceTerrain: 318 });
    expect(keptFields(r).surface).toBeUndefined();
  });

  it("⚠ holders are not matched here: their merge happens at reading time", () => {
    const r = twoPassDeed(
      {},
      "titre.pdf",
      { ...FIRST_PASS, detenteurs: [] },
      {
        detenteurs: [{ prenom: "Noé", nom: "BRISSAC" }],
      }
    );
    expect(authoritativeTitleDeed(r)!.detenteurs).toEqual([]);
  });

  it("a second pass that is not an object leaves the first intact", () => {
    expect(keptFields(twoPassDeed({}, "titre.pdf", FIRST_PASS, null))).toEqual(FIRST_PASS);
    expect(keptFields(twoPassDeed({}, "titre.pdf", FIRST_PASS, "non lu"))).toEqual(FIRST_PASS);
  });

  it("⚠ a document whose reading returned no deed is not a candidate, even with a second pass", () => {
    const r = twoPassDeed({}, "amiante.pdf", null, { citationAcquereur: QUOTE });
    expect(rankTitleDeeds(r)).toEqual([]);
  });
});

/**
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A COMPANY TURNED INTO "NATURAL PERSONS": WE CORRECT IT.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * The 6455, 05/09/2026, the agency's finding: « je vois que l'acte est mal lu ».
 * The reading was right: it had returned the company and the sentence naming
 * it as buyer. An engine safeguard, which only recognised the word
 * « morale », concluded there was no legal-entity buyer.
 *
 * A verdict frozen in a stored reading does not benefit from an engine fix:
 * it would have to be paid for again. So the correction happens at display
 * time.
 */
describe("the ownership nature correction", () => {
  const FAULTY_SIGNAL = "Aucun acquéreur moral n'a été reconnu : la détention a été ramenée à des personnes physiques.";
  const OTHER_SIGNAL = "Le prix de vente n'est pas lisible sur la page de garde.";
  const SECOND_PASS = { citationAcquereur: "La Société dénommée SCI DES QUATRE SAISONS A acquis" };

  const companyDeed = (fields: Record<string, unknown>) =>
    twoPassDeed(
      {},
      "titre.pdf",
      {
        typeTitre: "acte_complet",
        adresse: "4 impasse des Glycines",
        detenteurs: [{ raisonSociale: "SCI DES QUATRE SAISONS" }],
        ...fields,
      },
      SECOND_PASS
    );

  it("⚠⚠ the SCI turned into natural persons gets its company nature back", () => {
    const r = companyDeed({ natureDetention: "physique", signauxGestionnaire: [FAULTY_SIGNAL] });
    expect(keptFields(r).natureDetention).toBe("societe");
    expect(authoritativeTitleDeed(r)!.detenteurs).toEqual(["SCI DES QUATRE SAISONS"]);
  });

  it("⚠ a signal is never silenced quietly: it is replaced by what happened", () => {
    const r = companyDeed({ natureDetention: "physique", signauxGestionnaire: [OTHER_SIGNAL, FAULTY_SIGNAL] });
    const signals = keptFields(r).signauxGestionnaire;
    expect(signals).not.toContain(FAULTY_SIGNAL);
    // Signals not at fault stay raised for the property manager.
    expect(signals).toContain(OTHER_SIGNAL);
    expect(signals).toEqual(expect.arrayContaining([expect.stringContaining("SCI DES QUATRE SAISONS")]));
    expect(signals).toEqual(expect.arrayContaining([expect.stringContaining("signera le mandat")]));
  });

  it("an ownership by natural persons is not corrected: there is no company to name", () => {
    const r = twoPassDeed(
      {},
      "titre.pdf",
      {
        typeTitre: "acte_complet",
        adresse: "4 impasse des Glycines",
        natureDetention: "physique",
        detenteurs: [{ prenom: "Camille", nom: "DORVAL" }, { nom: "BRISSAC" }],
        signauxGestionnaire: [FAULTY_SIGNAL],
      },
      SECOND_PASS
    );
    expect(keptFields(r).natureDetention).toBe("physique");
    expect(keptFields(r).signauxGestionnaire).toContain(FAULTY_SIGNAL);
  });

  it("a company already recognised as such is left untouched", () => {
    const r = companyDeed({ natureDetention: "societe", signauxGestionnaire: [OTHER_SIGNAL] });
    expect(keptFields(r).natureDetention).toBe("societe");
    expect(keptFields(r).signauxGestionnaire).toEqual([OTHER_SIGNAL]);
  });

  it("⚠ without the faulty signal, nothing is corrected: only a verdict known to be wrong is fixed", () => {
    // The reading may have set "physique" for its own reason, which no signal
    // contradicts. We do not overrule it on our own.
    const withoutSignal = companyDeed({ natureDetention: "physique" });
    expect(keptFields(withoutSignal).natureDetention).toBe("physique");

    const otherSignal = companyDeed({ natureDetention: "physique", signauxGestionnaire: [OTHER_SIGNAL] });
    expect(keptFields(otherSignal).natureDetention).toBe("physique");
  });

  it("a blank corporate name does not make a company", () => {
    const r = companyDeed({
      natureDetention: "physique",
      detenteurs: [{ raisonSociale: "   " }],
      signauxGestionnaire: [FAULTY_SIGNAL],
    });
    expect(keptFields(r).natureDetention).toBe("physique");
  });

  it("a holder list the reader did not return as a list names nobody", () => {
    expect(deedOwnerNames({ detenteurs: "une phrase au lieu d'une liste" })).toEqual([]);
    expect(deedOwnerNames({})).toEqual([]);

    const r = twoPassDeed(
      {},
      "titre.pdf",
      { typeTitre: "acte_complet", adresse: "4 impasse des Glycines", natureDetention: "physique" },
      SECOND_PASS
    );
    expect(authoritativeTitleDeed(r)!.detenteurs).toEqual([]);
    expect(keptFields(r).natureDetention).toBe("physique");
  });
});
