import { describe, expect, it } from "vitest";
import {
  withChecklistAnnotations,
  computeOwnerFileCompletenessFromDeed,
  computeOwnerFileCompleteness,
  ownerFileContextFromDeed,
  expectedDocumentsByChecklistItem,
} from "../../src/owner-file/owner-file-completeness";
import { buildMissingDocumentsRequest } from "../../src/owner-file/missing-documents-request";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

/**
 * THE FOUR COLOURS, AND ABOVE ALL THE DIFFERENCE BETWEEN ORANGE AND RED.
 *
 * ⚠⚠ The real 6312 case made this distinction essential: the risk report was
 * UPLOADED, READ, and returned nothing. The screen declared it absent, and the
 * landlord would have been asked for a document already supplied.
 */

function addDocument(
  registry: DocumentReadingRegistry,
  documentId: string,
  nature: Parameters<typeof registerDocumentReading>[1]["nature"],
  fields: Record<string, unknown>
) {
  return registerDocumentReading(registry, {
    documentId,
    libelleGed: "",
    nomFichier: documentId + ".pdf",
    nature,
    champs: fields,
    luLe: "2026-09-01T10:00:00.000Z",
  });
}

const CONTEXT = { bienLoue: false, societe: false, enCopropriete: false };

describe("the owner file items", () => {
  it("⚠ until the reading has happened, EVERYTHING is grey and nothing is requested", () => {
    // Without this guard, opening a file would send the landlord a request for
    // all their documents.
    const c = computeOwnerFileCompleteness({}, false, CONTEXT);
    expect(c.cases.every((x) => x.etat === "attente")).toBe(true);
    expect(c.aReclamer).toEqual([]);
    expect(c.aRedeposer).toEqual([]);
    expect(c.complet).toBe(false);
  });

  /**
   * ⚠⚠ PROGRESS INSIDE THE ITEMS (the agency, 03/09/2026). The table is the first
   * screen, shown before any reading and filled as it goes. The computation
   * used to stop until the whole reading was done: the table would have stayed
   * grey from start to end.
   */
  it("⚠⚠ an item turns GREEN as soon as ITS document is read, without waiting for the others", () => {
    const r = addDocument({}, "app_folder.6312.rib", "rib", { rib: { iban: "FR76..." } });
    // The reading is NOT finished: other documents remain to open.
    const c = computeOwnerFileCompleteness(r, false, CONTEXT);
    expect(c.cases.find((x) => x.cle === "rib")!.etat).toBe("complet");
  });

  it("⚠ but nothing is declared ABSENT until everything is read: grey, not red", () => {
    // Otherwise the landlord would be asked for a document being read.
    const r = addDocument({}, "app_folder.6312.rib", "rib", { rib: { iban: "FR76..." } });
    const inProgress = computeOwnerFileCompleteness(r, false, CONTEXT);
    const finished = computeOwnerFileCompleteness(r, true, CONTEXT);
    const taxItem = (c: typeof inProgress) => c.cases.find((x) => x.cle === "taxeFonciere")!;
    expect(taxItem(inProgress).etat).toBe("attente");
    expect(taxItem(finished).etat).toBe("absent");
    expect(inProgress.aReclamer).toEqual([]);
    expect(finished.aReclamer.map((x) => x.cle)).toContain("taxeFonciere");
  });

  it("a read and usable document turns GREEN", () => {
    const r = addDocument({}, "app_folder.6312.rib", "rib", { rib: { iban: "FR76..." } });
    const c = computeOwnerFileCompleteness(r, true, CONTEXT);
    const ribItem = c.cases.find((x) => x.cle === "rib")!;
    expect(ribItem.etat).toBe("complet");
    expect(ribItem.pieces).toHaveLength(1);
  });

  /**
   * ⚠ The "diagnostics" item was removed from the table on 02/09/2026: they have
   * their own screen (the agency: "no need for diagnostics, they are handled
   * elsewhere"). The RULE tested here is unchanged, only the document carrying
   * it changed.
   */
  it("⚠⚠ an UPLOADED document whose reading returned nothing is ORANGE, not RED", () => {
    // The 6312 risk report case: present, read, and nothing returned.
    const r = addDocument({}, "app_folder.6312.taxe", "taxe", { typeReel: "taxe" });
    const c = computeOwnerFileCompleteness(r, true, CONTEXT);
    const taxItem = c.cases.find((x) => x.cle === "taxeFonciere")!;
    expect(taxItem.etat).toBe("illisible");
    // ⚠ It does NOT go to "to request": the landlord already supplied it.
    expect(c.aReclamer.map((x) => x.cle)).not.toContain("taxeFonciere");
    expect(c.aRedeposer.map((x) => x.cle)).toContain("taxeFonciere");
  });

  it("a document no file document carries is RED", () => {
    const c = computeOwnerFileCompleteness({}, true, CONTEXT);
    const ribItem = c.cases.find((x) => x.cle === "rib")!;
    expect(ribItem.etat).toBe("absent");
    expect(c.aReclamer.map((x) => x.cle)).toContain("rib");
  });

  it("⚠ ONLY what is required for THIS file is requested", () => {
    const c = computeOwnerFileCompleteness({}, true, CONTEXT);
    const keys = c.aReclamer.map((x) => x.cle);
    // Property not let, no company, no co-ownership.
    expect(keys).not.toContain("bail");
    expect(keys).not.toContain("etatDesLieux");
    expect(keys).not.toContain("kbis");
    expect(keys).not.toContain("decompteCharges");
    // But the base is requested.
    expect(keys).toContain("titrePropriete");
    expect(keys).toContain("rib");
  });

  it("a let property brings in the lease and the inventory", () => {
    const c = computeOwnerFileCompleteness({}, true, { ...CONTEXT, bienLoue: true });
    const keys = c.aReclamer.map((x) => x.cle);
    expect(keys).toContain("bail");
    expect(keys).toContain("etatDesLieux");
  });

  it("a company brings in the Kbis", () => {
    const c = computeOwnerFileCompleteness({}, true, { ...CONTEXT, societe: true });
    expect(c.aReclamer.map((x) => x.cle)).toContain("kbis");
  });

  /**
   * ⚠⚠ TWO ITEMS, NOT ONE. The agency's order of 04/09/2026: "for a company the
   * articles must go in an item next to the Kbis, which turns green when the
   * articles are present and read."
   *
   * A single "Kbis and articles" item turned green on the Kbis alone: on 6455
   * the articles were in the file, read and paid for, and the screen said
   * nothing - they fell among the extra documents, labelled "AUTRE".
   */
  it("⚠⚠ a company brings in the articles, NEXT TO the Kbis", () => {
    const c = computeOwnerFileCompleteness({}, true, { ...CONTEXT, societe: true });
    const keys = c.aReclamer.map((x) => x.cle);
    expect(keys).toContain("kbis");
    expect(keys).toContain("statuts");
  });

  it("the articles item turns green when the articles are read", () => {
    const r = addDocument({}, "app_folder.6455.status_societe", "statuts", {
      typeReel: "statuts",
      statuts: { raisonSociale: "KAN IMMOBILIER", capital: "3 000 euros", gerants: [] },
    });
    const c = computeOwnerFileCompleteness(r, true, { ...CONTEXT, societe: true });
    expect(c.cases.find((x) => x.cle === "statuts")!.etat).toBe("complet");
    // ⚠ And the Kbis is still requested: they are two distinct documents.
    expect(c.aReclamer.map((x) => x.cle)).toContain("kbis");
  });

  /**
   * ⚠⚠ THE 6455 ARTICLES WERE READ BEFORE THIS TYPE EXISTED: they are filed
   * under "autre", with the exact description the engine returned. Saying "no
   * document of the file carries this item" would be the agency's "why??" a second
   * time.
   */
  it('⚠⚠ articles filed under "autre" give ORANGE, never red', () => {
    const r = addDocument({}, "app_folder.6455.status_societe", "autre", {
      typeReel: "autre",
      descriptionSiAutre:
        "Statuts d'une Société Civile Immobilière (SCI KAN IMMOBILIER), modifiés par " +
        "Assemblée Générale du 12 mars 2019, constituée avec capital social de 3 000 euros",
    });
    const c = computeOwnerFileCompleteness(r, true, { ...CONTEXT, societe: true });
    const articlesItem = c.cases.find((x) => x.cle === "statuts")!;
    expect(articlesItem.etat).toBe("illisible");
    expect(articlesItem.pieces.map((p) => p.documentId)).toContain("app_folder.6455.status_societe");
    // ⚠ It does NOT go to "to request": the landlord already supplied it.
    expect(c.aReclamer.map((x) => x.cle)).not.toContain("statuts");
    /**
     * ⚠⚠ AND THE ANNOUNCED ACTION IS THE RIGHT ONE: re-read, never request again.
     * These ARE the articles; sending the landlord after a document already
     * supplied discredits every other request on the list.
     */
    expect(articlesItem.motif).toContain("Une relecture suffit");
    expect(articlesItem.motif).not.toContain("à demander au bailleur");
  });

  it("⚠ a NEIGHBOURING document is requested again: the two actions stay distinct", () => {
    // A call for funds instead of the charges statement: the data is usable, but
    // it is not the expected document.
    const r = addDocument({}, "app_folder.6141.autre", "autre", {
      typeReel: "autre",
      descriptionSiAutre: "Appel de fonds de copropriété avec tantièmes et montants",
    });
    const c = computeOwnerFileCompleteness(r, true, { ...CONTEXT, enCopropriete: true });
    const chargesItem = c.cases.find((x) => x.cle === "decompteCharges")!;
    expect(chargesItem.etat).toBe("illisible");
    expect(chargesItem.motif).toContain("à demander au bailleur");
  });

  it("⚠ an individual is asked for neither Kbis nor articles", () => {
    const c = computeOwnerFileCompleteness({}, true, { ...CONTEXT, societe: false });
    const keys = c.aReclamer.map((x) => x.cle);
    expect(keys).not.toContain("kbis");
    expect(keys).not.toContain("statuts");
    const articlesItem = c.cases.find((x) => x.cle === "statuts")!;
    expect(articlesItem.exige).toBe(false);
    expect(articlesItem.motif).toContain("PERSONNES PHYSIQUES");
  });

  /**
   * ⚠⚠ THE CARD EXPECTED FOR A COMPANY IS ITS MANAGER'S.
   * The agency, 04/09/2026: "of course the ID card must be in the manager's name".
   */
  it("⚠⚠ a company's identity item looks for the MANAGER's card", () => {
    const r = addDocument({}, "app_folder.6455.piece_identite", "cni", {
      typeReel: "cni",
      cni: { nom: "NOVAK", prenoms: "ERIK" },
    });
    const c = computeOwnerFileCompleteness(r, true, {
      ...CONTEXT,
      societe: true,
      mandants: [{ nom: "KAN IMMOBILIER", nomPourLaCarte: "NOVAK Erik", societe: true }],
    });
    const idCard = c.cases.find((x) => x.cle === "pieceIdentite#0")!;
    expect(idCard.etat).toBe("complet");
    expect(idCard.libelle).toContain("gérant");
    expect(idCard.libelle).toContain("NOVAK Erik");
    // ⚠ And it is no longer "in another person's name": that was the most serious
    // signal of the table, wrongly raised on every SCI file.
    expect(c.cases.find((x) => x.cle === "pieceIdentite#orphelines")).toBeUndefined();
  });

  /**
   * ⚠⚠ MEASURED ON 6455 BY REPLAYING THE KEPT READINGS, on 05/09/2026.
   * The card prints "NOVAK ERIK", the reading returned "NOVAR ERIK". The item must
   * attach the document - otherwise it turns red on a complete file - BUT it
   * must state the gap, or a green item would hide a wrong name going into the
   * mandate.
   */
  it("⚠⚠ a card read one letter off is attached, AND the gap is stated", () => {
    const r = addDocument({}, "app_folder.6455.piece_identite", "cni", {
      typeReel: "cni",
      cni: { nom: "NOVAR", prenoms: "ERIK", nomNaissance: null },
    });
    const c = computeOwnerFileCompleteness(r, true, {
      ...CONTEXT,
      societe: true,
      mandants: [{ nom: "KAN IMMOBILIER", nomPourLaCarte: "NOVAK Erik", societe: true }],
    });
    const idCard = c.cases.find((x) => x.cle === "pieceIdentite#0")!;
    expect(idCard.etat).toBe("complet");
    expect(idCard.motif).toContain("UNE LETTRE PRÈS");
    expect(idCard.motif).toContain("NOVAR");
    expect(idCard.motif).toContain("NOVAK Erik");
  });

  it("⚠⚠ the FIRST NAME ALONE matches nobody: it would be another person", () => {
    // Without a birth name, the "first name + birth name" form shrank to the
    // first name, and the item turned green on it alone, whatever the surname.
    const r = addDocument({}, "app_folder.x.piece_identite", "cni", {
      typeReel: "cni",
      cni: { nom: "MARTIN", prenoms: "ERIK", nomNaissance: null },
    });
    const c = computeOwnerFileCompleteness(r, true, {
      ...CONTEXT,
      societe: true,
      mandants: [{ nom: "KAN IMMOBILIER", nomPourLaCarte: "NOVAK Erik", societe: true }],
    });
    expect(c.cases.find((x) => x.cle === "pieceIdentite#0")!.etat).toBe("absent");
    expect(c.cases.find((x) => x.cle === "pieceIdentite#orphelines")).toBeDefined();
  });

  it("⚠ unknown manager: the reason says to read the Kbis, it requests nothing from the landlord", () => {
    const c = computeOwnerFileCompleteness({}, true, {
      ...CONTEXT,
      societe: true,
      mandants: [{ nom: "KAN IMMOBILIER", nomPourLaCarte: "KAN IMMOBILIER", societe: true }],
    });
    const idCard = c.cases.find((x) => x.cle === "pieceIdentite#0")!;
    expect(idCard.motif).toContain("Kbis");
  });

  it("a string is still a valid principal: the common case", () => {
    const c = computeOwnerFileCompleteness({}, true, { ...CONTEXT, mandants: ["Marc DUPONT"] });
    expect(c.cases.find((x) => x.cle === "pieceIdentite#0")!.libelle).toBe("Pièce d'identité - Marc DUPONT");
  });

  /**
   * ⚠⚠ WHOSE CARD IS MISSING (the agency, 14/09/2026, 6587: "you must say it is
   * Madame's ID card"). The item carries it as a structure, and the email
   * writes it. The principal is the 6587 one as the file principals computation
   * returns it without a card: empty first name, full deed name, separate birth
   * name, used name derived from the spouse.
   */
  describe("⚠⚠ the identity item says WHOSE card it is", () => {
    const mrs = {
      nom: "Antoinette Louise LAMBERT",
      nomPourLaCarte: "Antoinette Louise LAMBERT",
      societe: false,
      nomNaissance: "LAMBERT",
      nomUsage: "BRUNET",
      prenom: null,
      civilite: "Madame" as const,
    };

    it("⚠⚠ FILE 6587: Madame Antoinette Louise BRUNET, née LAMBERT, card missing", () => {
      const c = computeOwnerFileCompleteness({}, true, { ...CONTEXT, mandants: [mrs] });
      const idCard = c.cases.find((x) => x.cle === "pieceIdentite#0")!;
      expect(idCard.etat).toBe("absent");
      expect(idCard.personne).toEqual({
        civilite: "Madame",
        prenom: "Antoinette Louise",
        nom: "Antoinette Louise BRUNET",
        nomNaissance: "LAMBERT",
        gerantDe: null,
      });
    });

    it("and the email writes it as is", () => {
      const c = computeOwnerFileCompleteness({}, true, { ...CONTEXT, mandants: [mrs] });
      const m = buildMissingDocumentsRequest(c);
      expect(m.aFournir.map((l) => l.libelle)).toContain("La pièce d'identité de Madame Antoinette Louise BRUNET, née LAMBERT");
    });

    it("without title or used name: the deed name, as is", () => {
      const c = computeOwnerFileCompleteness({}, true, {
        ...CONTEXT,
        mandants: [{ nom: "Marc DUPONT", nomPourLaCarte: "Marc DUPONT", societe: false, nomNaissance: "DUPONT" }],
      });
      expect(c.cases.find((x) => x.cle === "pieceIdentite#0")!.personne).toEqual({
        civilite: null,
        prenom: "Marc",
        nom: "Marc DUPONT",
        nomNaissance: null,
        gerantDe: null,
      });
    });

    it("for a company: the manager's card, and of which company", () => {
      const c = computeOwnerFileCompleteness({}, true, {
        ...CONTEXT,
        societe: true,
        mandants: [{ nom: "SCI HDV", nomPourLaCarte: "Delphine DE LA", societe: true }],
      });
      expect(c.cases.find((x) => x.cle === "pieceIdentite#0")!.personne).toEqual({
        civilite: null,
        prenom: null,
        nom: "Delphine DE LA",
        nomNaissance: null,
        gerantDe: "SCI HDV",
      });
    });
  });

  it("⚠ a detached house is not asked for a charges statement", () => {
    const c = computeOwnerFileCompleteness({}, true, { ...CONTEXT, enCopropriete: false });
    expect(c.aReclamer.map((x) => x.cle)).not.toContain("decompteCharges");
  });

  it("the file is complete only if EVERYTHING required is green", () => {
    let r = addDocument({}, "acte", "acte", { acte: { adresse: "5 rue des Lilas" } });
    r = addDocument(r, "taxe", "taxe", { taxe: { anneeAvis: 2025 } });
    r = addDocument(r, "fiche", "ficheBien", { ficheBien: { numeroFiscalLocal: "123456789012" } });
    r = addDocument(r, "pno", "pno", { pno: { assureur: "Assurances Exemple" } });
    r = addDocument(r, "cni", "cni", { cni: { nom: "FAURE" } });
    r = addDocument(r, "rib", "rib", { rib: { iban: "FR76..." } });
    r = addDocument(r, "diag", "diagnostic", {
      diagnostics: { diagnosticsPresents: [{ type: "dpe" }] },
    });
    const c = computeOwnerFileCompleteness(r, true, CONTEXT);
    expect(c.aReclamer).toEqual([]);
    expect(c.aRedeposer).toEqual([]);
    expect(c.complet).toBe(true);
    expect(c.vertes).toBe(c.exigees);
  });

  it("⚠⚠ ONE ITEM PER PERSON: Monsieur's card does not count for Madame", () => {
    // The agency's order: "several ID cards or passports for several owners". With a
    // single item, the file passed as complete with one card, and Madame's was
    // never requested.
    const r = addDocument({}, "cni-monsieur", "cni", {
      cni: { nom: "FAURE", prenoms: "JEAN-BAPTISTE" },
    });
    const c = computeOwnerFileCompleteness(r, true, {
      ...CONTEXT,
      mandants: ["Jean-Baptiste FAURE", "Sophea KEO"],
    });
    const identities = c.cases.filter((x) => x.cle.startsWith("pieceIdentite"));
    expect(identities).toHaveLength(2);
    expect(identities[0].etat).toBe("complet");
    // Madame does not have hers: her item is RED, and it is requested.
    expect(identities[1].etat).toBe("absent");
    expect(identities[1].libelle).toContain("Sophea KEO");
    expect(c.aReclamer.map((x) => x.libelle).join(" ")).toContain("Sophea KEO");
  });

  it("⚠ the used name still attaches the card to the right person", () => {
    // Mrs KEO Sophea, married name FAURE: her card carries both names.
    const r = addDocument({}, "cni-madame", "cni", {
      cni: { nom: "FAURE", prenoms: "SOPHEA", nomNaissance: "KEO" },
    });
    const c = computeOwnerFileCompleteness(r, true, { ...CONTEXT, mandants: ["Sophea KEO"] });
    const ownCards = c.cases.find((x) => x.cle === "pieceIdentite#0")!;
    expect(ownCards.etat).toBe("complet");
  });

  it("⚠⚠ a card in NOBODY's name does not disappear: it has its own item", () => {
    // The 6273 case: a file named after a principal held someone else's
    // passport. Hiding it would be the worst silence.
    let r = addDocument({}, "cni-monsieur", "cni", {
      cni: { nom: "FAURE", prenoms: "JEAN-BAPTISTE" },
    });
    r = addDocument(r, "cni-inconnue", "cni", { cni: { nom: "LECLERC", prenoms: "AGATHE" } });
    const c = computeOwnerFileCompleteness(r, true, {
      ...CONTEXT,
      mandants: ["Jean-Baptiste FAURE"],
    });
    const orphanCards = c.cases.find((x) => x.cle === "pieceIdentite#orphelines")!;
    expect(orphanCards).toBeDefined();
    expect(orphanCards.pieces).toHaveLength(1);
    expect(orphanCards.motif).toContain("aucun propriétaire connu");
  });

  it("⚠ with no known principal, no people are invented: a single item", () => {
    const r = addDocument({}, "cni", "cni", { cni: { nom: "FAURE" } });
    const c = computeOwnerFileCompleteness(r, true, { ...CONTEXT, mandants: [] });
    const identities = c.cases.filter((x) => x.cle.startsWith("pieceIdentite"));
    expect(identities).toHaveLength(1);
    expect(identities[0].motif).toContain("nombre de propriétaires n'est pas encore connu");
  });

  it("⚠ two documents for the same item, none usable: orange, and it is said", () => {
    let r = addDocument({}, "rib1", "rib", { typeReel: "rib" });
    r = addDocument(r, "rib2", "rib", { typeReel: "rib" });
    const c = computeOwnerFileCompleteness(r, true, CONTEXT);
    const ribItem = c.cases.find((x) => x.cle === "rib")!;
    expect(ribItem.etat).toBe("illisible");
    expect(ribItem.motif).toContain("2 pièces");
    // Both are named: the manager must be able to open them.
    expect(ribItem.pieces).toHaveLength(2);
  });
});

/**
 * ⚠⚠ THE DEED SAYS WHAT MUST BE REQUESTED.
 *
 * The agency's order, 01/09/2026: "the deed gives you most of the list of
 * documents to have; beyond reading GP1, reading the deed is FUNDAMENTAL".
 *
 * The list is not fixed: the number of owners, a company, co-ownership and
 * the construction year all come from the title deed, and each changes what
 * is expected.
 */
function deed(fields: Record<string, unknown>) {
  return registerDocumentReading(
    {},
    {
      documentId: "app_folder.6312.titre_propriete",
      libelleGed: "Titre de propriete",
      nomFichier: "titre.pdf",
      nature: "acte",
      champs: { typeReel: "acte", acte: fields },
      luLe: "2026-09-01T10:00:00.000Z",
    }
  );
}

describe("the deed drives the list", () => {
  it("⚠⚠ without a read deed, the list is only a BASE, and it is said", () => {
    const c = computeOwnerFileCompletenessFromDeed({}, true);
    expect(c.contexte.acteLu).toBe(false);
    expect(c.contexte.reserve).toContain("socle");
    // ⚠ And the file can NEVER be declared complete in this state.
    expect(c.complet).toBe(false);
  });

  it("the two holders of the deed make TWO identity items", () => {
    const r = deed({
      adresse: "5 rue des Lilas",
      detenteurs: [
        { prenom: "Jean-Baptiste", nom: "FAURE" },
        { prenom: "Sophea", nom: "KEO" },
      ],
      anneeConstruction: 1932,
    });
    const c = computeOwnerFileCompletenessFromDeed(r, true);
    expect(c.contexte.mandants).toEqual(["Jean-Baptiste FAURE", "Sophea KEO"]);
    expect(c.cases.filter((x) => x.cle.startsWith("pieceIdentite"))).toHaveLength(2);
  });

  it("an SCI in the deed brings in the Kbis", () => {
    const r = deed({
      adresse: "x",
      detenteurs: [{ raisonSociale: "SCI DU CLOS EXEMPLE" }],
      anneeConstruction: 1993,
    });
    const c = computeOwnerFileCompletenessFromDeed(r, true);
    expect(c.contexte.societe).toBe(true);
    expect(c.aReclamer.map((x) => x.cle)).toContain("kbis");
  });

  it("⚠ a detached house is not asked for a charges statement", () => {
    const r = deed({
      adresse: "x",
      copropriete: false,
      detenteurs: [{ prenom: "Jean", nom: "FAURE" }],
      anneeConstruction: 1932,
    });
    const c = computeOwnerFileCompletenessFromDeed(r, true);
    expect(c.contexte.enCopropriete).toBe(false);
    expect(c.aReclamer.map((x) => x.cle)).not.toContain("decompteCharges");
  });

  it("co-ownership read in the deed brings in the charges statement", () => {
    const r = deed({
      adresse: "x",
      copropriete: true,
      detenteurs: [{ prenom: "Jean", nom: "FAURE" }],
      anneeConstruction: 1968,
    });
    const c = computeOwnerFileCompletenessFromDeed(r, true);
    expect(c.aReclamer.map((x) => x.cle)).toContain("decompteCharges");
  });

  it("⚠ a missing construction year leaves a caveat, never silence", () => {
    const r = deed({ adresse: "x", detenteurs: [{ prenom: "Jean", nom: "FAURE" }] });
    const c = ownerFileContextFromDeed(r);
    expect(c.anneeConstruction).toBeNull();
    expect(c.reserve).toContain("plomb");
  });

  it("⚠ a read deed WITHOUT a kept holder says so, instead of concluding", () => {
    // The 6312 case before the fix: the guard had set everything aside.
    const r = deed({ adresse: "x", detenteurs: [], anneeConstruction: 1932 });
    const c = ownerFileContextFromDeed(r);
    expect(c.acteLu).toBe(true);
    expect(c.reserve).toContain("aucun propriétaire");
  });

  it("⚠ the let status comes from GP1, not the deed: the deed describes a sale", () => {
    const r = deed({
      adresse: "x",
      detenteurs: [{ prenom: "Jean", nom: "FAURE" }],
      anneeConstruction: 1932,
    });
    const withoutLease = computeOwnerFileCompletenessFromDeed(r, true, { bienLoue: false });
    expect(withoutLease.aReclamer.map((x) => x.cle)).not.toContain("bail");
    const withLease = computeOwnerFileCompletenessFromDeed(r, true, { bienLoue: true });
    expect(withLease.aReclamer.map((x) => x.cle)).toContain("bail");
  });

  /**
   * ⚠⚠ THE DEFECT SEEN ON SCREEN ON 6312, ON 01/09/2026.
   *
   * The deed had not returned the holders. A single generic identity item
   * opened, and turned GREEN with the first card found, while the screen said
   * two blocks below "no ID document attached to this person" for the second
   * principal.
   *
   * The mandate would have gone out without one signatory's card, and the
   * table would have announced it complete.
   */
  it("⚠⚠ without holders in the deed, the principals known to GP1 still open ONE ITEM PER PERSON", () => {
    let r = deed({ adresse: "x", detenteurs: [], anneeConstruction: 1932 });
    // A single card in the file, in the first principal's name.
    r = addDocument(r, "cni-1", "cni", {
      identite: { prenom: "JEAN-BAPTISTE", nom: "FAURE" },
    });

    const withoutNames = computeOwnerFileCompletenessFromDeed(r, true);
    const itemsWithoutNames = withoutNames.cases.filter((c) => c.cle.startsWith("pieceIdentite"));

    const withNames = computeOwnerFileCompletenessFromDeed(r, true, {
      mandantsConnus: ["Jean baptiste FAURE", "Sophea FAURE"],
    });
    const itemsWithNames = withNames.cases.filter((c) => c.cle.startsWith("pieceIdentite"));

    // Two people announced, so at least two items: one per person.
    expect(itemsWithNames.length).toBeGreaterThan(itemsWithoutNames.length);
    // ⚠ AND THE PRINCIPAL WITHOUT A CARD IS RED, never green.
    expect(itemsWithNames.some((c) => c.etat === "absent")).toBe(true);
    // ⚠ So the file cannot be announced complete.
    expect(withNames.complet).toBe(false);
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ A SALE CERTIFICATE IS ENOUGH: GREEN, WITH ITS CAVEAT.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠⚠ THE AGENCY'S NEW BUSINESS RULE, 09/09/2026: "a sale certificate is enough,
   * the deed is not mandatory. So you can show green while flagging that it is
   * a certificate and not the deed."
   *
   * ⚠ WHAT THIS BENCH REQUIRED BEFORE, and why it was wrong: it froze the ORANGE
   * status and the reason "the full deed must be requested from the landlord".
   * The reason also claimed the certificate carries "neither the occupation,
   * nor the matrimonial regime", wrong in general: the 6718 one carries both
   * principals' occupation. A sentence recited instead of read on the document.
   */
  it("⚠⚠ a certificate alone leaves the title item GREEN, saying it is a certificate", () => {
    const r = deed({
      adresse: "5 rue des Lilas",
      typeTitre: "attestation",
      detenteurs: [{ prenom: "Jean", nom: "FAURE" }],
      anneeConstruction: 1932,
    });
    const c = computeOwnerFileCompletenessFromDeed(r, true);
    const title = c.cases.find((x) => x.cle === "titrePropriete")!;
    // "annote" is green with a remark: the item is acquired.
    expect(title.etat).toBe("annote");
    expect(title.motif).toContain("ATTESTATION");
    // ⚠ It no longer goes to "to request" nor to "to re-upload".
    expect(c.aRedeposer.map((x) => x.cle)).not.toContain("titrePropriete");
    expect(c.aReclamer.map((x) => x.cle)).not.toContain("titrePropriete");
  });

  /**
   * ⚠⚠ AND THE CAVEAT SAYS WHAT IS REALLY MISSING, READ ON THE DOCUMENT.
   *
   * Rule 0 ter applied: look at what the reading returned, field by field,
   * instead of reciting an absence. This holder has neither occupation nor
   * regime: both are named, and the occupation goes to manual entry because
   * GP1 does not hold it (it holds the regime).
   */
  it("⚠ the caveat names the mentions actually missing from the certificate", () => {
    const r = deed({
      adresse: "5 rue des Lilas",
      typeTitre: "attestation",
      detenteurs: [{ prenom: "Jean", nom: "FAURE" }],
    });
    const title = computeOwnerFileCompletenessFromDeed(r, true).cases.find((x) => x.cle === "titrePropriete")!;
    expect(title.motif).toContain("la profession");
    expect(title.motif).toContain("le régime matrimonial");
  });

  it("⚠⚠ but a certificate THAT CARRIES the occupation does not request it", () => {
    // The 6718 case: the certificate does carry the principals' occupation.
    const r = deed({
      adresse: "5 rue des Lilas",
      typeTitre: "attestation",
      detenteurs: [{ prenom: "Nadine", nom: "BOISSONNADE", profession: "enseignante", statutMatrimonial: "célibataire" }],
    });
    const title = computeOwnerFileCompletenessFromDeed(r, true).cases.find((x) => x.cle === "titrePropriete")!;
    expect(title.etat).toBe("annote");
    expect(title.motif).toContain("ATTESTATION");
    // ⚠ Nothing is missing: no request is made up on a complete document.
    expect(title.motif).not.toContain("la profession");
    expect(title.motif).toContain("porte les mentions");
  });

  it("the full deed leaves the title item green", () => {
    const r = deed({
      adresse: "5 rue des Lilas",
      typeTitre: "acte_complet",
      detenteurs: [{ prenom: "Jean", nom: "FAURE" }],
      anneeConstruction: 1932,
    });
    const c = computeOwnerFileCompletenessFromDeed(r, true);
    expect(c.cases.find((x) => x.cle === "titrePropriete")!.etat).toBe("complet");
  });

  it("⚠ the deed keeps priority: its holders win over the GP1 names", () => {
    const r = deed({
      adresse: "x",
      detenteurs: [{ prenom: "Jean", nom: "FAURE" }],
      anneeConstruction: 1932,
    });
    const c = computeOwnerFileCompletenessFromDeed(r, true, {
      mandantsConnus: ["Quelqu'un DAUTRE", "Encore UNAUTRE", "Et UNTROISIEME"],
    });
    // The deed names only one: it drives, not GP1's three.
    expect(c.contexte.mandants.length).toBe(1);
    const identities = c.cases.filter((x) => x.cle.startsWith("pieceIdentite") && !x.cle.includes("orphelines"));
    expect(identities.length).toBe(1);
  });
});

/**
 * ⚠⚠ TWO DOCUMENTS FILED AS "ACTE": THE RICHEST ONE DRIVES.
 *
 * THE REAL 6141 CASE, 03/09/2026. The diagnostics bundle
 * "amiante_EliseGAO_b6e3a.pdf" (a heavy multi-page report) was filed as "acte"
 * by the reading, IN ADDITION to the real "titre_propriete_EliseGAO_f08c7.pdf".
 * The context came from the wrong document because it came first in the
 * document store: empty principals and wrong co-ownership, while the real deed
 * holds two holders (GAO, HU), the co-ownership and a lot with its shares.
 *
 * Two kinds of damage, neither visible on screen:
 *   - the identity item fell back on the generic label "Pièce d'identité de
 *     chaque propriétaire", so the second owner's card was never requested;
 *   - the charges statement was no longer required, though the property IS
 *     co-owned.
 *
 * ⚠ Choosing by POSITION in the list is exactly what the agency's rule 21 forbids:
 * "neither weight, nor size, nor position".
 */
describe('the file holds two documents filed as "acte"', () => {
  /** The asbestos report, once filed as "acte": it names nobody. */
  const MISFILED_ASBESTOS = {
    adresse: "3 rue des Ormes",
    copropriete: false,
    detenteurs: [],
  };
  /** The real title: two holders, the co-ownership, one lot. */
  const REAL_TITLE = {
    typeTitre: "acte_complet",
    adresse: "3 rue des Ormes",
    cp: "00000",
    ville: "Exempleville",
    copropriete: true,
    detenteurs: [{ prenom: "Elise", nom: "GAO" }, { nom: "HU" }],
    lots: [{ num: "41", tantiemes: "352/10000" }],
    anneeConstruction: 1978,
  };

  /** ⚠ The asbestos report is listed FIRST, as the document store served it. */
  const file6141 = () => {
    let r = addDocument({}, "amiante_EliseGAO_b6e3a", "acte", {
      typeReel: "acte",
      acte: MISFILED_ASBESTOS,
    });
    r = addDocument(r, "titre_propriete_EliseGAO_f08c7", "acte", {
      typeReel: "acte",
      acte: REAL_TITLE,
    });
    return r;
  };

  it("⚠⚠ the context comes from the REAL title, not the asbestos report", () => {
    const c = ownerFileContextFromDeed(file6141());
    expect(c.mandants).toEqual(["Elise GAO", "HU"]);
    expect(c.enCopropriete).toBe(true);
    expect(c.anneeConstruction).toBe(1978);
  });

  it("⚠⚠ ONE ITEM PER PRINCIPAL, instead of the generic label", () => {
    const c = computeOwnerFileCompletenessFromDeed(file6141(), true);
    const identities = c.cases.filter((x) => x.cle.startsWith("pieceIdentite"));
    expect(identities).toHaveLength(2);
    expect(identities.map((x) => x.libelle).join(" ")).toContain("Elise GAO");
    expect(identities.map((x) => x.libelle).join(" ")).toContain("HU");
    // The generic label was the visible sign of the defect: it must no longer
    // appear once the deed names the owners.
    expect(identities.some((x) => x.libelle === "Pièce d'identité de chaque propriétaire")).toBe(false);
    // No card in the file: both are requested, not just one.
    expect(c.aReclamer.filter((x) => x.cle.startsWith("pieceIdentite"))).toHaveLength(2);
  });

  it("⚠⚠ the charges statement is required again, since the property IS co-owned", () => {
    const c = computeOwnerFileCompletenessFromDeed(file6141(), true);
    expect(c.aReclamer.map((x) => x.cle)).toContain("decompteCharges");
  });

  it("⚠ the context SAYS which document it comes from (origin rule)", () => {
    const c = ownerFileContextFromDeed(file6141());
    expect(c.acteRetenu?.nomFichier).toBe("titre_propriete_EliseGAO_f08c7.pdf");
  });

  it("⚠⚠ and the set-aside document is NAMED, with the reason: setting aside is a decision", () => {
    const c = ownerFileContextFromDeed(file6141());
    expect(c.actesEcartes).toHaveLength(1);
    expect(c.actesEcartes[0].nomFichier).toBe("amiante_EliseGAO_b6e3a.pdf");
    expect(c.actesEcartes[0].motif).toContain("ne nomme aucun propriétaire");
  });

  it("⚠ a single deed in the file: nothing is set aside, and the origin is still stated", () => {
    const c = ownerFileContextFromDeed(deed(REAL_TITLE));
    expect(c.actesEcartes).toEqual([]);
    expect(c.acteRetenu?.documentId).toBe("app_folder.6312.titre_propriete");
  });

  it("without a read deed, there is neither a kept nor a set-aside document", () => {
    const c = ownerFileContextFromDeed({});
    expect(c.acteRetenu).toBeNull();
    expect(c.actesEcartes).toEqual([]);
  });

  it("⚠⚠ a certificate does not take over from the full deed", () => {
    // 6381 had a duplicate certificate in the "Titre propriété" slot: it must not
    // drive the list when the real deed is there, even if the document store
    // serves it first.
    let r = addDocument({}, "attestation", "acte", {
      typeReel: "acte",
      acte: {
        typeTitre: "attestation",
        adresse: "3 rue des Ormes",
        copropriete: false,
        detenteurs: [{ prenom: "Elise", nom: "GAO" }],
      },
    });
    r = addDocument(r, "acte_complet", "acte", { typeReel: "acte", acte: REAL_TITLE });
    const c = ownerFileContextFromDeed(r);
    expect(c.acteRetenu?.nomFichier).toBe("acte_complet.pdf");
    expect(c.enCopropriete).toBe(true);
    expect(c.actesEcartes[0].motif).toContain("acte complet");
  });
});

/**
 * YELLOW: A REMARK TO READ, NOT A TASK TO DO.
 *
 * ⚠⚠ The agency's order of 03/09/2026, in front of the 6141 screen: GP1 caveats
 * "you write them in the item, which will then be orange or red, or yellow if
 * it is a note without consequence". Before that they lived in a shared
 * banner at the top of the screen, without saying which item they targeted.
 */
describe("remarks attached to their item", () => {
  const aReadFile = () =>
    computeOwnerFileCompleteness(addDocument({}, "app_folder.6141.rib", "rib", { rib: { iban: "FR76..." } }), true, CONTEXT);

  it("a remark on a GREEN item turns it YELLOW, requesting nothing", () => {
    const base = aReadFile();
    expect(base.cases.find((x) => x.cle === "rib")!.etat).toBe("complet");

    const c = withChecklistAnnotations(base, {
      rib: [{ texte: "GP1 porte un autre titulaire pour ce compte.", origine: "GP1" }],
    });
    const ribItem = c.cases.find((x) => x.cle === "rib")!;
    expect(ribItem.etat).toBe("annote");
    expect(ribItem.annotations).toHaveLength(1);
    expect(ribItem.annotations![0].origine).toBe("GP1");
    // ⚠ The heart of the rule: a remark requests NOTHING.
    expect(c.aReclamer.map((x) => x.cle)).not.toContain("rib");
    expect(c.aRedeposer.map((x) => x.cle)).not.toContain("rib");
  });

  it("⚠ a yellow item stays ACQUIRED: it counts among the green ones and does not hold the mandate back", () => {
    const base = aReadFile();
    const c = withChecklistAnnotations(base, {
      rib: [{ texte: "Compte joint, les deux mandants y figurent.", origine: "la pièce" }],
    });
    expect(c.vertes).toBe(base.vertes);
    expect(c.complet).toBe(base.complet);
  });

  it("⚠⚠ a remark NEVER worsens an item: orange and red keep their colour", () => {
    // An uploaded document that returned nothing: orange, and it must stay so.
    const orange = computeOwnerFileCompleteness(addDocument({}, "app_folder.6141.rib", "rib", { rib: {} }), true, CONTEXT);
    expect(orange.cases.find((x) => x.cle === "rib")!.etat).toBe("illisible");

    const c = withChecklistAnnotations(orange, {
      rib: [{ texte: "GP1 ne porte pas de compte pour ce dossier.", origine: "GP1" }],
      // A red item stays red.
      taxeFonciere: [{ texte: "GP1 n'a pas donné l'avis.", origine: "GP1" }],
    });
    expect(c.cases.find((x) => x.cle === "rib")!.etat).toBe("illisible");
    expect(c.cases.find((x) => x.cle === "rib")!.annotations).toHaveLength(1);
    expect(c.cases.find((x) => x.cle === "taxeFonciere")!.etat).toBe("absent");
    // What blocks wins: the item stays to re-upload or to request.
    expect(c.aRedeposer.map((x) => x.cle)).toContain("rib");
    expect(c.aReclamer.map((x) => x.cle)).toContain("taxeFonciere");
  });

  it("without a remark, nothing changes at all", () => {
    const base = aReadFile();
    const c = withChecklistAnnotations(base, {});
    expect(c.cases.map((x) => x.etat)).toEqual(base.cases.map((x) => x.etat));
    expect(c.complet).toBe(base.complet);
  });

  it("several remarks stack in the same item", () => {
    const c = withChecklistAnnotations(aReadFile(), {
      rib: [
        { texte: "GP1 porte un autre titulaire.", origine: "GP1" },
        { texte: "Compte joint détecté.", origine: "la pièce" },
      ],
    });
    expect(c.cases.find((x) => x.cle === "rib")!.annotations).toHaveLength(2);
  });
});

/**
 * A DOCUMENT THAT COMES CLOSE IS NOT SET ASIDE.
 *
 * ⚠⚠ The agency's order of 03/09/2026, about the 6141 charges statement: "since
 * the document roughly matches what we want, mark it orange but do not
 * exclude it, its data is usable. The right document must still be requested
 * from the owner."
 *
 * The document had been read, paid for and fully understood, then filed under
 * "autre": the item announced "no document of the file carries this item"
 * while it was there.
 */
describe("a document close to the expected one", () => {
  const REAL_DESCRIPTION =
    "Courrier de calcul détaillé de la part de charges locatives due par le " +
    "copropriétaire, établi par la gestionnaire, récapitulant les postes " +
    "de charges avec tantièmes et montants annuels et mensuels.";

  const fileWithMisfiledDocument = () =>
    addDocument({}, "app_folder.6141.dernier_decompte_charges", "autre", {
      typeReel: "autre",
      descriptionSiAutre: REAL_DESCRIPTION,
    });

  it("⚠⚠ turns the item ORANGE instead of declaring it absent", () => {
    const c = computeOwnerFileCompleteness(fileWithMisfiledDocument(), true, {
      ...CONTEXT,
      enCopropriete: true,
    });
    const chargesItem = c.cases.find((x) => x.cle === "decompteCharges")!;
    expect(chargesItem.etat).toBe("illisible");
    expect(chargesItem.etat).not.toBe("absent");
    // The document stays attached: the manager can open it.
    expect(chargesItem.pieces).toHaveLength(1);
  });

  it("says what the document really is, and that the right one must be requested", () => {
    const c = computeOwnerFileCompleteness(fileWithMisfiledDocument(), true, {
      ...CONTEXT,
      enCopropriete: true,
    });
    const chargesItem = c.cases.find((x) => x.cle === "decompteCharges")!;
    expect(chargesItem.motif).toContain("à demander au bailleur");
    expect(chargesItem.motif).toContain("charges locatives");
    // ⚠ It goes to "to re-upload", never to "to request": requesting would ask
    // again for a document already supplied.
    expect(c.aRedeposer.map((x) => x.cle)).toContain("decompteCharges");
    expect(c.aReclamer.map((x) => x.cle)).not.toContain("decompteCharges");
  });

  it('⚠ an "autre" document that does NOT come close leaves the item red', () => {
    const r = addDocument({}, "app_folder.6141.logo", "autre", {
      typeReel: "autre",
      descriptionSiAutre: "Logo de l'agence, image sans contenu documentaire.",
    });
    const c = computeOwnerFileCompleteness(r, true, { ...CONTEXT, enCopropriete: true });
    expect(c.cases.find((x) => x.cle === "decompteCharges")!.etat).toBe("absent");
  });

  it("⚠ the search is in what the ENGINE understood, never in the file name", () => {
    // The file is called "decompte_charges", but the document read is something
    // else: the name must decide nothing (rule 20).
    const r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6141.x",
        libelleGed: "Dernier decompte charges",
        nomFichier: "dernier_decompte_charges_2026.pdf",
        nature: "autre",
        champs: { descriptionSiAutre: "Attestation d'assurance habitation." },
        luLe: "2026-09-03T10:00:00.000Z",
      }
    );
    const c = computeOwnerFileCompleteness(r, true, { ...CONTEXT, enCopropriete: true });
    expect(c.cases.find((x) => x.cle === "decompteCharges")!.etat).toBe("absent");
  });
});

/**
 * WHERE THE RESULT WILL GO, BEFORE THE DOCUMENT IS EVEN OPENED.
 *
 * ⚠⚠ Without this attachment, a document being read appears in no item, and
 * the screen cannot show progress where the agency asks for it. The attachment
 * relies on the LABEL, an opening order and not a classification: what the
 * document IS is read later from its content.
 */
describe("which item expects which document", () => {
  it("attaches each document to the item its label suggests", () => {
    const byKey = expectedDocumentsByChecklistItem([
      { documentId: "d1", libelleGed: "Titre propriete" },
      { documentId: "d2", libelleGed: "Derniere taxe fonciere" },
      { documentId: "d3", libelleGed: "RIB" },
    ]);
    expect(byKey.titrePropriete).toEqual(["d1"]);
    expect(byKey.taxeFonciere).toEqual(["d2"]);
    expect(byKey.rib).toEqual(["d3"]);
  });

  it("⚠ a document whose label announces nothing attaches to NO item", () => {
    // It goes to the extra documents: the only honest place until it is opened.
    const byKey = expectedDocumentsByChecklistItem([
      { documentId: "d1", libelleGed: "Logo" },
      { documentId: "d2", libelleGed: "" },
    ]);
    expect(Object.values(byKey).flat()).not.toContain("d1");
    expect(Object.values(byKey).flat()).not.toContain("d2");
  });

  it("two documents can wait for the same item", () => {
    const byKey = expectedDocumentsByChecklistItem([
      { documentId: "d1", libelleGed: "Piece identite" },
      { documentId: "d2", libelleGed: "Piece identite verso" },
    ]);
    expect(byKey.pieceIdentite).toEqual(["d1", "d2"]);
  });

  /**
   * ⚠⚠ THE LABEL IS WRONG, AND THAT IS EXPECTED. On 6381 the "Titre propriété"
   * slot held a duplicate certificate. This attachment only says which item to
   * light up during the reading; the content corrects it later, through the
   * registry.
   */
  it("it attaches by label, even when the label lies", () => {
    const byKey = expectedDocumentsByChecklistItem([{ documentId: "d1", libelleGed: "Amiante" }]);
    // The label announces a diagnostic: no item of the table carries them, they
    // have their own screen. So the document attaches nowhere here.
    expect(byKey.titrePropriete ?? []).not.toContain("d1");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ "WHY??" - A PRESENT BUT UNREADABLE DOCUMENT IS NOT A MISSING DOCUMENT,
 * AND IT IS NOT REQUESTED AGAIN FROM THE LANDLORD.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's question, 04/09/2026, in front of a red item "Titre de propriété -
 * ABSENT - aucune pièce du dossier ne porte ce document", on a screen showing
 * just below two other documents read without trouble.
 *
 * The cause: the registry ONLY receives successful readings. A document whose
 * reading fails vanishes entirely from the computation, and the item concludes
 * it is absent. The landlord is then asked for a title already sent, the worst
 * outcome: it discredits every other request.
 */
describe("a document the file holds that the reading did not return", () => {
  it("⚠⚠ is not declared ABSENT: it turns orange, to re-read", () => {
    const c = computeOwnerFileCompleteness({}, true, {
      piecesNonLues: [
        {
          documentId: "d-acte",
          nomFichier: "titre-de-propriete.pdf",
          libelleGed: "Titre de propriete",
          raison: "document illisible : 35 pages sans texte",
        },
      ],
    });
    const title = c.cases.find((x) => x.cle === "titrePropriete")!;
    expect(title.etat).toBe("illisible");
    expect(title.motif).toContain("PAS à redemander au bailleur");
    // ⚠ And the document is named: the manager can open it in place.
    expect(title.pieces.map((p) => p.documentId)).toContain("d-acte");
  });

  it("⚠ the failure reason is read in the item, without opening a log", () => {
    const c = computeOwnerFileCompleteness({}, true, {
      piecesNonLues: [
        {
          documentId: "d-acte",
          nomFichier: "titre.pdf",
          libelleGed: "Titre de propriete",
          raison: "document illisible : 35 pages sans texte",
        },
      ],
    });
    expect(c.cases.find((x) => x.cle === "titrePropriete")!.motif).toContain("35 pages sans texte");
  });

  it("⚠ with no document at all, the item stays RED: nothing is hidden", () => {
    const c = computeOwnerFileCompleteness({}, true, {});
    const title = c.cases.find((x) => x.cle === "titrePropriete")!;
    expect(title.etat).toBe("absent");
    expect(title.motif).toContain("Aucune pièce du dossier");
  });

  it("⚠ a failed document aimed at ANOTHER item does not colour this one", () => {
    const c = computeOwnerFileCompleteness({}, true, {
      piecesNonLues: [{ documentId: "d-rib", nomFichier: "rib.pdf", libelleGed: "RIB", raison: null }],
    });
    expect(c.cases.find((x) => x.cle === "titrePropriete")!.etat).toBe("absent");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ FILE 6094 IN FULL: THE FRENCHIFIED SPANISH FIRST NAME.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠ THIS BENCH CHECKS THE WHOLE CHAIN, not the isolated rule. The matching
 * alone was already green in its own bench, YET it would never have fired
 * here: the principal's birth name was only filled by an already matched
 * card, that is by what we were trying to get. A snake biting its tail,
 * invisible in a unit test.
 *
 * Shape copied from the readings kept on the server on 07/09/2026; names,
 * places and dates are fictitious, the one-digit gap between the two dates of
 * birth is kept.
 */
describe("6094: Mr FERRAGUT's card goes back to its principal", () => {
  const DEED = {
    typeReel: "acte",
    acte: {
      typeTitre: "acte_complet",
      adresse: "8 AV DES PLATANES",
      ville: "VILLE-EXEMPLE",
      detenteurs: [
        {
          type: "physique",
          prenom: "Xavier",
          nom: "FERRAGUT-CARBONELL",
          profession: "architecte",
          domicile: "PUEBLO ENSAYO (Sierra Prueba - Mexique)",
          dateNaissance: "1942-07-24",
          lieuNaissance: "PUEBLO ENSAYO (Sierra Prueba - Mexique)",
          quotePart: "1/1",
          droit: "pleine propriété",
        },
      ],
    },
  };

  // ⚠ THE FILE NAME LIES, and this is the real case: the whole file is named
  // "Marta elena FERRAGUT MASSOT" while the document carries JAVIER PERE.
  const ID_CARD = {
    typeReel: "cni",
    cni: {
      typeDocument: "passeport",
      paysEmetteur: "MEX",
      nom: "FERRAGUT",
      prenoms: "JAVIER PERE",
      sexe: "M",
      dateNaissance: "1942-07-21",
      numeroDocument: "TW503812",
    },
  };

  function file6094() {
    let r = addDocument({}, "titre_propriete_Marta_elenaFERRAGUT_MASSOT", "acte", DEED);
    r = addDocument(r, "piece_identite_Marta_elenaFERRAGUT_MASSOT", "cni", ID_CARD);
    return r;
  }

  it('⚠⚠ the card is NO LONGER "in another person\'s name"', () => {
    const c = computeOwnerFileCompletenessFromDeed(file6094(), true);
    expect(c.cases.find((x) => x.cle === "pieceIdentite#orphelines")).toBeUndefined();
  });

  it("the principal's item does carry the card", () => {
    const c = computeOwnerFileCompletenessFromDeed(file6094(), true);
    const idCard = c.cases.find((x) => x.cle === "pieceIdentite#0")!;
    expect(idCard.pieces).toHaveLength(1);
    expect(idCard.etat).not.toBe("absent");
  });

  it("⚠ it is YELLOW, not green: the first name and date need a look", () => {
    const c = computeOwnerFileCompletenessFromDeed(file6094(), true);
    const idCard = c.cases.find((x) => x.cle === "pieceIdentite#0")!;
    expect(idCard.etat).toBe("annote");
    expect(idCard.aValider).toBe(true);
  });

  it("the reason shows both first names and both dates, without deciding", () => {
    const c = computeOwnerFileCompletenessFromDeed(file6094(), true);
    const reason = c.cases.find((x) => x.cle === "pieceIdentite#0")!.motif;
    expect(reason).toContain("Xavier");
    expect(reason).toContain("JAVIER PERE");
    expect(reason).toContain("24/07/1942");
    expect(reason).toContain("21/07/1942");
  });

  /**
   * ⚠⚠ THE DOCUMENT IS PRESENTED BY WHAT IT CARRIES, NEVER BY ITS FILE NAME.
   * The agency's order of 07/09/2026: "we have said 100 times to read the document
   * and ignore the file name."
   */
  it("⚠⚠ the document is announced by its content, not by its file name", () => {
    const c = computeOwnerFileCompletenessFromDeed(file6094(), true);
    const p = c.cases.find((x) => x.cle === "pieceIdentite#0")!.pieces[0];
    expect(p.porte).toContain("JAVIER PERE FERRAGUT");
    expect(p.porte).toContain("21/07/1942");
    // The file name is still passed on, to find the document in GP1.
    expect(p.nomFichier).toContain("Marta");
    // ... but it is NOT what describes the document.
    expect(p.porte).not.toContain("Marta");
  });
});
