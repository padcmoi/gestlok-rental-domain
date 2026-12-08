import { describe, it, expect } from "vitest";
/* ⚠ Single import: the usage name tests are added at the end of the file. */
import {
  matchGp1CoOwner,
  idCardMatchedWithinOneLetter,
  spouseUnderBothNames,
  coupleAmongPrincipals,
  idCardReadingDiscrepancy,
  principalDesignatedBySpouse,
  principalsOfFile,
  idDocumentNameMatches,
  usageNameInferredFromGp1,
  usageNameFromIdDocumentFields,
} from "../../src/mandate/mandate-principals";
import { submissionHolders, gp1OwnerHolderIndex } from "../../src/mynotary/mynotary-record-links";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

/**
 * FILE 6312: TWO PRINCIPALS, THREE LINES IN GP1, ONE SINGLE WOMAN.
 *
 * ⚠⚠ Found by the agency on 01/09/2026 on the principal screen. GP1 had the same
 * person TWICE without saying so:
 *   - "Other owners of the property, co-principals": "M Sophea Faure"
 *   - "Name of the principal's spouse": "Pen Sophea"
 * PEN is the birth name, FAURÉ the married usage name. GP1 even said "M"
 * although she is Madame.
 *
 * And the deciding rule: "the deed always prevails, it is a clear rule". When
 * GP1 says something else, we keep the deed AND report it.
 */

const ID_CARD_MR = {
  typeReel: "cni",
  cni: { nom: "FAURÉ", prenoms: "JEAN-BAPTISTE", nomNaissance: null },
};

const ID_CARD_MRS = {
  typeReel: "cni",
  cni: { nom: "FAURE", prenoms: "SOPHEA", nomNaissance: "PEN" },
};

function registryWithDeed(holders: unknown[]) {
  let r: DocumentReadingRegistry = registerDocumentReading(
    {},
    {
      documentId: "app_folder.6312.titre_propriete",
      libelleGed: "Titre de propriete",
      nomFichier: "titre.pdf",
      nature: "acte",
      champs: { typeReel: "acte", acte: { detenteurs: holders } },
      luLe: "2026-09-01T10:00:00.000Z",
    }
  );
  r = registerDocumentReading(r, {
    documentId: "app_folder.6312.piece_identite",
    libelleGed: "Piece identite",
    nomFichier: "cni-monsieur.pdf",
    nature: "cni",
    champs: ID_CARD_MR,
    luLe: "2026-09-01T10:00:00.000Z",
  });
  r = registerDocumentReading(r, {
    documentId: "app_folder.6312.piece_identite_2",
    libelleGed: "Piece identite",
    nomFichier: "cni-madame.jpg",
    nature: "cni",
    champs: ID_CARD_MRS,
    luLe: "2026-09-01T10:00:00.000Z",
  });
  return r;
}

const HOLDERS = [
  { prenom: "Jean-Baptiste", nom: "FAURE", profession: "Professeur de musique" },
  { prenom: "Sophea", nom: "PEN", profession: "Pharmacienne" },
];

describe("the principals of a file", () => {
  it("the deed prevails: its two holders become two principals", () => {
    const m = principalsOfFile(registryWithDeed(HOLDERS), ["Jean baptiste Faure"], "Pen Sophea");
    expect(m).toHaveLength(2);
    expect(m[0].origine).toBe("acte-et-gp1");
    expect(m[1].nom).toBe("Sophea PEN");
  });

  it("⚠⚠ three separate fields, never a single string", () => {
    const m = principalsOfFile(registryWithDeed(HOLDERS), ["Jean baptiste Faure"], "Pen Sophea");
    const mrs = m[1];
    // This is THE requested fix: sending "FAURE" as last name when the birth name
    // is "PEN" would create a MyNotary record in someone else's name.
    expect(mrs.prenom).toBe("SOPHEA");
    expect(mrs.nomUsage).toBe("FAURE");
    expect(mrs.nomNaissance).toBe("PEN");
  });

  it("⚠ a divergence from GP1 is REPORTED, not kept quiet", () => {
    const m = principalsOfFile(registryWithDeed(HOLDERS), ["Jean baptiste Faure", "Sophea Faure"], "Pen Sophea");
    const mrs = m[1];
    expect(mrs.ecart).toContain("l'acte qui fait foi");
    expect(mrs.ecart).toContain("Sophea Faure");
  });

  it("without a read deed, GP1 acts as the source, and its origin says so", () => {
    const withoutDeed = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.piece_identite",
        libelleGed: "Piece identite",
        nomFichier: "cni.pdf",
        nature: "cni",
        champs: ID_CARD_MR,
        luLe: "2026-09-01T10:00:00.000Z",
      }
    );
    const m = principalsOfFile(withoutDeed, ["Jean baptiste Faure"]);
    expect(m).toHaveLength(1);
    expect(m[0].origine).toBe("gp1");
    // ⚠ No discrepancy reported: without a deed, there is nothing to contradict.
    expect(m[0].ecart).toBeNull();
    // The civil status still comes from the card.
    expect(m[0].prenom).toBe("JEAN-BAPTISTE");
  });

  it("⚠ a principal GP1 knows and the deed ignores is reported", () => {
    const m = principalsOfFile(registryWithDeed([HOLDERS[0]]), ["Jean baptiste Faure", "Bernard MARTIN"]);
    expect(m).toHaveLength(2);
    expect(m[1].origine).toBe("gp1");
    expect(m[1].ecart).toContain("l'acte ne le désigne pas");
  });

  it("the occupation comes from the deed, for each person", () => {
    const m = principalsOfFile(registryWithDeed(HOLDERS), ["Jean baptiste Faure"]);
    expect(m[0].profession).toBe("Professeur de musique");
    expect(m[1].profession).toBe("Pharmacienne");
  });
});

/**
 * FILE 6141: "ELISE GAO" IN GP1 IS THE SAME PERSON AS "YING XI ELISE HU".
 *
 * ⚠⚠ Found by the agency on 03/09/2026, card open. It carries "NOM : HU", "Prénoms
 * : Ying Xi, Elise" and, under its own label, "NOM D'USAGE : ép. GAO". The
 * reading never picked up that last line, but the deed had it. Without it, the
 * screen showed "usage name HU, birth name HU", and GP1, which knows Madame as
 * "ELISE GAO", appeared as a THIRD principal.
 *
 * The agency: "you see that among Madame's first names you have Elise, and since
 * her married name is GAO, it is her." This is rule 32: the usage name is not
 * another person.
 */
/**
 * ⚠⚠ THE USAGE NAME IS READ FROM THE CARD FIRST, under its own label.
 *
 * The agency's finding on 04/09/2026, in front of principal 2's block: "usage name
 * PEN, birth name PEN", for a woman GP1 knows as "Sophea Faure" and whose file
 * is named `piece_identite_SopheaFAURE_7d2e9.jpg`. "Extract the usage name from
 * the ID card, you always take the birth name."
 *
 * The cause: the engine did read the card's "Nom d'usage" line, and the type
 * carrying the civil status did not have that field. It was dropped on entry,
 * while the comment above claimed the opposite.
 */
describe("the usage name read on the card", () => {
  /** Madame's card as a French ID card carries it: two lines. */
  const _registryCardWithUsage = () => {
    let r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.titre_propriete",
        libelleGed: "Titre de propriete",
        nomFichier: "titre.pdf",
        nature: "acte",
        champs: {
          typeReel: "acte",
          acte: {
            detenteurs: [
              { prenom: "Jean-Baptiste", nom: "FAURE" },
              { prenom: "Sophea", nom: "PEN" },
            ],
          },
        },
        luLe: "2026-09-04T10:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "app_folder.6312.piece_identite_2",
      libelleGed: "Piece identite",
      nomFichier: "piece_identite_SopheaFAURE_7d2e9.jpg",
      nature: "cni",
      champs: {
        typeReel: "cni",
        // ⚠ "Nom" carries the birth name, "Nom d'usage" the married one.
        cni: { nom: "PEN", prenoms: "SOPHEA", nomUsage: "FAURE" },
      },
      luLe: "2026-09-04T10:00:00.000Z",
    });
    return r;
  };

  it("⚠ a usage name equal to the name does not create a false marriage", () => {
    // Some readings copy the name into both fields. Taking it as a usage name
    // would suggest a marriage that does not exist.
    let r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.x.piece_identite",
        libelleGed: "Piece identite",
        nomFichier: "cni.jpg",
        nature: "cni",
        champs: { typeReel: "cni", cni: { nom: "DUPONT", prenoms: "MARC", nomUsage: "DUPONT" } },
        luLe: "2026-09-04T10:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "app_folder.x.titre",
      libelleGed: "Titre de propriete",
      nomFichier: "titre.pdf",
      nature: "acte",
      champs: { typeReel: "acte", acte: { detenteurs: [{ prenom: "Marc", nom: "DUPONT" }] } },
      luLe: "2026-09-04T10:00:00.000Z",
    });
    const m = principalsOfFile(r, ["Marc DUPONT"]);
    expect(m[0].nomUsage).toBe("DUPONT");
    expect(m[0].nomNaissance).toBe("DUPONT");
  });
});

describe("the usage name from the deed", () => {
  const DEED_6141 = [
    { prenom: "Weimin", nom: "GAO", profession: "ingénieur" },
    { prenom: "Ying Xi Elise", nom: "HU", nomUsage: "GAO", profession: "architecte" },
  ];

  it('⚠⚠ GP1\'s "ELISE GAO" joins Madame instead of making one more principal', () => {
    const m = principalsOfFile(registryWithDeed(DEED_6141), ["WEIMIN GAO", "ELISE GAO"]);
    expect(m).toHaveLength(2);
    expect(m.map((x) => x.nom)).toEqual(["Weimin GAO", "Ying Xi Elise HU"]);
    // She is recognised on BOTH sides, not only the deed's.
    expect(m[1].origine).toBe("acte-et-gp1");
  });

  it("the deed's usage name fills the field when the card did not return it", () => {
    const m = principalsOfFile(registryWithDeed(DEED_6141), ["WEIMIN GAO", "ELISE GAO"]);
    expect(m[1].nomUsage).toBe("GAO");
  });
});

/**
 * FILE 6455: THE PRINCIPAL IS AN SCI, AND ITS ID CARD IS THE MANAGER'S.
 *
 * ⚠⚠ The agency's orders of 04/09/2026: "so here you adapt, you put the siret, the
 * manager, the court, the head office address, etc, in short the K BIS
 * elements", "of course the ID card must be in the manager's name", "and the
 * manager is named in the Kbis".
 *
 * ⚠ WHAT THE SCREEN DID: it looked for a card in the name of "GAMMA IMMOBILIER",
 * found none, opened a red field, and filed the manager's card among the "ID
 * documents in another person's name", that is, in the most serious signal of
 * the file.
 */
describe("a principal that is a company", () => {
  const KBIS = {
    raisonSociale: "GAMMA IMMOBILIER",
    siren: "111111118",
    formeJuridique: "Société civile immobilière",
    capital: "3 000,00 Euros",
    siege: "18 Rue des Lilas 38500 Voiron",
    dateExtrait: "2021-11-15",
    representants: [
      { nom: "NOVAK Erik", qualite: "Gérant - Associé indéfiniment responsable" },
      { nom: "GARNIER Paul", qualite: "Associé indéfiniment responsable" },
    ],
  };

  const registry6455 = () => {
    let r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6455.titre_propriete",
        libelleGed: "Titre propriete",
        nomFichier: "titre_propriete_GAMMA_IMMOBILIER_3c4d5.pdf",
        nature: "acte",
        champs: {
          typeReel: "acte",
          acte: {
            detenteurs: [
              {
                type: "sci",
                nom: "GAMMA IMMOBILIER",
                raisonSociale: "GAMMA IMMOBILIER",
                siret: "111111118",
                adresseSiege: "VOIRON (38500), 18 rue des Lilas",
                capital: "1.000.00 €",
              },
            ],
          },
        },
        luLe: "2026-09-04T18:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "app_folder.6455.kbis",
      libelleGed: "Kbis",
      nomFichier: "kbis_GAMMA_IMMOBILIER_0a1b2.pdf",
      nature: "kbis",
      champs: { typeReel: "kbis", kbis: KBIS },
      luLe: "2026-09-04T18:00:00.000Z",
    });
    r = registerDocumentReading(r, {
      documentId: "app_folder.6455.piece_identite",
      libelleGed: "Piece identite",
      nomFichier: "piece_identite_GAMMA_IMMOBILIER_5e6f7.pdf",
      nature: "cni",
      // The filed card is the manager's, and the file carries the COMPANY's name:
      // the file name is never information.
      champs: { typeReel: "cni", cni: { nom: "NOVAK", prenoms: "ERIK" } },
      luLe: "2026-09-04T18:00:00.000Z",
    });
    return r;
  };

  it("⚠⚠ the card is looked up under the manager's name, not the company's", () => {
    const m = principalsOfFile(registry6455(), ["GAMMA IMMOBILIER"]);
    expect(m).toHaveLength(1);
    expect(m[0].nom).toBe("GAMMA IMMOBILIER");
    expect(m[0].nomPourLaCarte).toBe("NOVAK Erik");
    expect(m[0].documentIdentite).toBe("app_folder.6455.piece_identite");
  });

  it("the block carries the Kbis elements", () => {
    const m = principalsOfFile(registry6455(), ["GAMMA IMMOBILIER"]);
    const company = m[0].societe!;
    expect(company.gerant?.nom).toBe("NOVAK Erik");
    expect(company.lignes.find((l) => l.cle === "immatriculation")?.valeur).toBe("SIREN 111 111 118");
    expect(company.kbis?.documentId).toBe("app_folder.6455.kbis");
  });

  /**
   * ⚠⚠ FILE 6963: GP1 HAS THE MANAGER INSTEAD OF HER SCI.
   *
   * The agency, 11/09/2026: "here you give the name of a person, who is indeed
   * listed as owner in GP1, but in the deed the owner is a company [...] in
   * this Kbis we see that Delphine DE LA is the manager of the owning SCI." The
   * screen showed a PRINCIPAL 2 "DELPHINE DE LA" next to the SCI, as a second
   * owner.
   */
  it("⚠⚠ the manager GP1 lists as owner is not a second principal", () => {
    let r = registry6455();
    // The Kbis manager is NOVAK Erik; GP1 has "Erik NOVAK" as owner.
    const m = principalsOfFile(r, ["Erik NOVAK"]);
    expect(m).toHaveLength(1);
    expect(m[0].nom).toBe("GAMMA IMMOBILIER");
    expect(m[0].societe?.gerant?.nom).toBe("NOVAK Erik");
    // And a person unrelated to the Kbis stays a separate, visible principal.
    r = registry6455();
    const other = principalsOfFile(r, ["Jeanne MARTIN"]);
    expect(other).toHaveLength(2);
    expect(other[1].nom).toBe("Jeanne MARTIN");
    expect(other[1].ecart).toContain("d'après l'acte le bien appartient à la société GAMMA IMMOBILIER");
    expect(other[1].ecart).toContain("Le Kbis lu ne nomme pas « Jeanne MARTIN » comme gérant");
  });

  it("⚠ without a read Kbis, the GP1 person stays, and the discrepancy says where to check", () => {
    const r = registry6455();
    const withoutKbis: DocumentReadingRegistry = Object.fromEntries(
      Object.entries(r).filter(([id]) => id !== "app_folder.6455.kbis")
    );
    const m = principalsOfFile(withoutKbis, ["Erik NOVAK"]);
    expect(m).toHaveLength(2);
    expect(m[1].nom).toBe("Erik NOVAK");
    expect(m[1].ecart).toContain("Si « Erik NOVAK » en est le gérant d'après le Kbis, c'est une erreur de GP1");
  });

  /**
   * ⚠ "On the ID card you say you do not have the address, but in the field
   * from GP1 you have the address" (the agency, 11/09/2026, 6963). The deed first,
   * GP1 as a fallback, and the source is stated.
   */
  it("⚠⚠ the address comes from GP1 when the deed does not give it, and says so", () => {
    const r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6963.titre_propriete",
        libelleGed: "Titre propriete",
        nomFichier: "titre.pdf",
        nature: "acte",
        champs: {
          typeReel: "acte",
          acte: { detenteurs: [{ prenom: "Delphine", nom: "DE LA", domicile: null }] },
        },
        luLe: "2026-09-11T18:00:00.000Z",
      }
    );
    const m = principalsOfFile(r, ["DELPHINE DE LA"], null, {
      "DELPHINE DE LA": "8 rue des Lilas, 35000 Rennes",
    });
    expect(m).toHaveLength(1);
    expect(m[0].domicile).toBe("8 rue des Lilas, 35000 Rennes");
    expect(m[0].domicileOrigine).toBe("gp1");
    // The deed keeps priority when it gives it.
    const withDeed = registerDocumentReading(
      {},
      {
        ...r["app_folder.6963.titre_propriete"],
        champs: {
          typeReel: "acte",
          acte: { detenteurs: [{ prenom: "Delphine", nom: "DE LA", domicile: "14 chemin des Acacias, 44000 NANTES" }] },
        },
      }
    );
    const n = principalsOfFile(withDeed, ["DELPHINE DE LA"], null, {
      "DELPHINE DE LA": "8 rue des Lilas, 35000 Rennes",
    });
    expect(n[0].domicile).toBe("14 chemin des Acacias, 44000 NANTES");
    expect(n[0].domicileOrigine).toBe("acte");
    // And with nothing, we say so too.
    const p = principalsOfFile(r, ["DELPHINE DE LA"]);
    expect(p[0].domicile).toBeNull();
    expect(p[0].domicileOrigine).toBeNull();
  });

  /**
   * ⚠⚠ ONE MISREAD LETTER MUST NOT LOSE THE MANAGER'S CARD.
   *
   * The agency's finding, 05/09/2026: "twice I made you read the document and twice
   * you read it wrong: yet it is easy to read."
   *
   * ⚠ WHAT THE CARD CARRIES, CHECKED BY EYE ON THE IMAGE: "Nom : NOVAK,
   * Prénom(s) : ERIK", with the head office address of the SCI as home,
   * whose Kbis names "NOVAK Erik" manager. The reading returned "NOVAR".
   * One letter, and the card fell into "in another person's name".
   */
  it('⚠⚠ the card read "NOVAR ERIK" joins the manager "NOVAK Erik"', () => {
    let r = registry6455();
    // The card is replaced by the one the READING actually returned.
    r = {
      ...r,
      "app_folder.6455.piece_identite": {
        ...r["app_folder.6455.piece_identite"],
        champs: { typeReel: "cni", cni: { nom: "NOVAR", prenoms: "ERIK" } },
      },
    };
    const m = principalsOfFile(r, ["GAMMA IMMOBILIER"]);
    expect(m[0].documentIdentite).toBe("app_folder.6455.piece_identite");
  });

  it("⚠ and the attachment within one letter IS STATED, not kept quiet", () => {
    let r = registry6455();
    r = {
      ...r,
      "app_folder.6455.piece_identite": {
        ...r["app_folder.6455.piece_identite"],
        champs: { typeReel: "cni", cni: { nom: "NOVAR", prenoms: "ERIK" } },
      },
    };
    const m = principalsOfFile(r, ["GAMMA IMMOBILIER"]);
    expect(m[0].ecart).toContain("UNE LETTRE PRÈS");
    expect(m[0].ecart).toContain("NOVAR");
  });

  it("⚠⚠ two letters apart match NOTHING: it would be another person", () => {
    let r = registry6455();
    r = {
      ...r,
      "app_folder.6455.piece_identite": {
        ...r["app_folder.6455.piece_identite"],
        champs: { typeReel: "cni", cni: { nom: "MOVAR", prenoms: "ERIK" } },
      },
    };
    const m = principalsOfFile(r, ["GAMMA IMMOBILIER"]);
    expect(m[0].documentIdentite).toBeNull();
  });

  it("⚠ a natural person has no company block", () => {
    const m = principalsOfFile(registryWithDeed(HOLDERS), ["Jean baptiste Faure"]);
    expect(m[0].societe).toBeNull();
    expect(m[0].nomPourLaCarte).toBe("Jean-Baptiste FAURE");
  });

  it("⚠ a company only GP1 names is recognised by the file's Kbis", () => {
    // Without a read deed, GP1 is all we have. The Kbis says this name is a
    // company, and names the manager whose card is expected.
    let r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6455.kbis",
        libelleGed: "Kbis",
        nomFichier: "kbis.pdf",
        nature: "kbis",
        champs: { typeReel: "kbis", kbis: KBIS },
        luLe: "2026-09-04T18:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "app_folder.6455.piece_identite",
      libelleGed: "Piece identite",
      nomFichier: "cni.pdf",
      nature: "cni",
      champs: { typeReel: "cni", cni: { nom: "NOVAK", prenoms: "ERIK" } },
      luLe: "2026-09-04T18:00:00.000Z",
    });
    const m = principalsOfFile(r, ["GAMMA IMMOBILIER"]);
    expect(m[0].societe?.gerant?.nom).toBe("NOVAK Erik");
    expect(m[0].documentIdentite).toBe("app_folder.6455.piece_identite");
  });
});

/**
 * ⚠⚠ FILE 6094: THE PRINCIPAL'S BLOCK MUST BE FILLED, NOT ONLY ITS FIELD.
 *
 * ⚠ THE AGENCY'S QUESTION, 08/09/2026, SCREENSHOT ATTACHED: "why did you not fill
 * in last name and first name?"
 *
 * Because I had fixed ONLY ONE of the two paths. The table FIELD used matching
 * by birth name and date since 07/09, and did attach the card; the displayed
 * BLOCK went through `identityFor`, which still compared "Xavier
 * FERRAGUT-CARBONELL" with "JAVIER PERE FERRAGUT" as one bag of words. Wrong.
 * Result on screen: a yellow "document attached" field above a block whose
 * first name and usage name were empty.
 *
 * This is rule 13 of CLAUDE.md: a rule applies on ALL paths.
 *
 * ⚠ THIS BENCH HOLDS THE BLOCKS PATH, the one that was missing. The values are
 * invented, in the shape of the readings kept from the server.
 */
describe("6094: the principal's block is filled despite the gallicised first name", () => {
  const DEED_6094 = [
    {
      prenom: "Xavier",
      nom: "FERRAGUT-CARBONELL",
      profession: "retraité",
      domicile: "PUEBLO ENSAYO (Sierra Prueba - Mexique)",
      dateNaissance: "1938-06-25",
    },
  ];

  function registry6094() {
    const r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6094.titre_propriete",
        libelleGed: "Titre propriete",
        nomFichier: "titre_propriete_Marta_elenaFERRAGUT_MASSOT_3e9b2.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: DEED_6094 } },
        luLe: "2026-09-03T10:00:00.000Z",
      }
    );
    return registerDocumentReading(r, {
      documentId: "app_folder.6094.piece_identite",
      libelleGed: "Piece identite",
      // ⚠ The file name lies: it announces another person.
      nomFichier: "piece_identite_Marta_elenaFERRAGUT_MASSOT_c7d40.pdf",
      nature: "cni",
      champs: {
        typeReel: "cni",
        cni: {
          typeDocument: "passeport",
          paysEmetteur: "MEX",
          nom: "FERRAGUT",
          prenoms: "JAVIER PERE",
          sexe: "M",
          dateNaissance: "1938-06-23",
          numeroDocument: "PX583061",
        },
      },
      luLe: "2026-09-03T10:00:00.000Z",
    });
  }

  it("⚠⚠ the block's FIRST NAME is no longer empty", () => {
    const m = principalsOfFile(registry6094(), ["Xavier Pere Jaume FERRAGUT CARBONELL"], null);
    expect(m).toHaveLength(1);
    expect(m[0].prenom).toBe("JAVIER PERE");
  });

  it("⚠⚠ the card is ATTACHED to the principal", () => {
    const m = principalsOfFile(registry6094(), ["Xavier Pere Jaume FERRAGUT CARBONELL"], null);
    expect(m[0].documentIdentite).toBe("app_folder.6094.piece_identite");
  });

  it("the usage name is filled, without a distinct usage it is the name itself", () => {
    const m = principalsOfFile(registry6094(), ["Xavier Pere Jaume FERRAGUT CARBONELL"], null);
    expect(m[0].nomUsage).toBeTruthy();
  });

  it("the birth name comes from the card, which prevails for civil status", () => {
    const m = principalsOfFile(registry6094(), ["Xavier Pere Jaume FERRAGUT CARBONELL"], null);
    expect(m[0].nomNaissance).toBe("FERRAGUT");
  });

  it("the deed's date of birth travels to the block", () => {
    const m = principalsOfFile(registry6094(), ["Xavier Pere Jaume FERRAGUT CARBONELL"], null);
    expect(m[0].dateNaissance).toBe("1938-06-25");
  });
});

/**
 * ⚠⚠ FILE 6587: GP1'S "LOUISE BRUNET" IS THE DEED'S "ANTOINETTE LOUISE
 * LAMBERT".
 *
 * The agency's finding, 11/09/2026, screen in hand: two fields for the same woman,
 * "Antoinette Louise LAMBERT" (missing) and "Louise BRUNET" (missing). "You
 * fixed it but you left the error here. State in the field that will remain,
 * the one holding the name in the deed, ID document missing."
 *
 * ⚠ The deed does not write the usage name, and her card is missing: none of
 * the three existing bridges could join them. Rule 32 ("if the missing word is
 * the name of ANOTHER principal of the file, it is a married couple, not a
 * stranger") was missing from the code.
 */
describe("⚠⚠ the usage name is inferred from the spouse when the deed does not write it", () => {
  /** The holders of the 6587 deed, without usage name for Madame. */
  const HOLDERS_6587 = [
    { prenom: "Hugo Gilbert Fernand", nom: "BRUNET", profession: "technicien de maintenance", statutMatrimonial: "Mariée" },
    { prenom: "Antoinette Louise", nom: "LAMBERT", profession: "aide-soignante", statutMatrimonial: "Mariée" },
  ];
  const registryWithoutWifeCard = () =>
    registerDocumentReading(
      {},
      {
        documentId: "app_folder.6587.titre_propriete",
        libelleGed: "Titre de propriete",
        nomFichier: "titre_propriete_HugoBRUNET_d5e1a.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: HOLDERS_6587 } },
        luLe: "2026-09-11T10:00:00.000Z",
      }
    );

  it("⚠⚠ the remaining field is the DEED's, with the inferred usage name", () => {
    const m = principalsOfFile(registryWithoutWifeCard(), ["Hugo BRUNET", "Louise BRUNET"]);
    const mrs = m[1];
    expect(mrs.nom).toBe("Antoinette Louise LAMBERT");
    expect(mrs.nomUsage).toBe("BRUNET");
    expect(mrs.nomNaissance).toBe("LAMBERT");
    // ⚠ And GP1 is indeed matched: the source says so.
    expect(mrs.origine).toBe("acte-et-gp1");
    expect(mrs.nomGp1).toBe("Louise BRUNET");
  });

  it("⚠ her card is missing, and it shows: no document attached", () => {
    const m = principalsOfFile(registryWithoutWifeCard(), ["Hugo BRUNET", "Louise BRUNET"]);
    expect(m[1].documentIdentite).toBeNull();
  });

  /**
   * ⚠ THE SAFEGUARD: the GP1 name must be that of ANOTHER holder. A "Louise
   * MARTIN" does not become Antoinette LAMBERT because they share a first name:
   * she stays one more person, visible.
   */
  it("⚠ a first name shared with a name foreign to the deed merges nobody", () => {
    const m = principalsOfFile(registryWithoutWifeCard(), ["Hugo BRUNET", "Louise MARTIN"]);
    expect(m).toHaveLength(3);
    expect(m[1].nomUsage).toBeNull();
  });

  it("⚠ and the usage name WRITTEN by the deed keeps priority over the inference", () => {
    const withUsage = [HOLDERS_6587[0], { ...HOLDERS_6587[1], nomUsage: "BRUNET" }];
    const r = registerDocumentReading(
      {},
      {
        documentId: "acte",
        libelleGed: "",
        nomFichier: "acte.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: withUsage } },
        luLe: "2026-09-11T10:00:00.000Z",
      }
    );
    const m = principalsOfFile(r, ["Hugo BRUNET", "Louise BRUNET"]);
    expect(m).toHaveLength(2);
    expect(m[1].nomUsage).toBe("BRUNET");
  });

  /**
   * ⚠⚠ "MADAME" (the agency, 14/09/2026: "you must specify that it is Madame's ID
   * card"). Her card is missing, so the sex cannot come from it: the deed
   * ("Mariée") AND GP1 ("Mme") must both say it. The shape of file 6587,
   * noted on 14/09.
   */
  it('⚠⚠ Madame, because the deed writes "Mariée" AND GP1 has "Mme"', () => {
    const m = principalsOfFile(
      registryWithoutWifeCard(),
      ["Hugo BRUNET", "Louise BRUNET"],
      null,
      {},
      { "Hugo BRUNET": "M", "Louise BRUNET": "Mme" }
    );
    expect(m[1].civilite).toBe("Madame");
    expect(m[1].civiliteOrigine).toBe("acte et GP1");
    // ⚠ Hugo: the deed writes "Mariée" (feminine, copied from Madame's line) and
    // GP1 says "M": disagreement, we do not decide.
    expect(m[0].civilite).toBeNull();
  });

  it("⚠ GP1 alone is not enough: without the deed, no title", () => {
    const m = principalsOfFile(registryWithoutWifeCard(), ["Hugo BRUNET", "Louise BRUNET"]);
    expect(m[1].civilite).toBeNull();
    expect(m[1].civiliteOrigine).toBeNull();
  });

  /**
   * ⚠⚠ THE DEED PREVAILS ON CIVIL STATUS (15/09/2026). Two holders the deed
   * calls "célibataire" and a GP1 co-owner "Marie PETIT": without this
   * safeguard, Anne Marie LEROY received the usage name PETIT, became a couple
   * by names with Jean PETIT, and a MARRIAGE went to MyNotary between two
   * single people; "Marie PETIT" disappeared from the mandate.
   */
  it('⚠⚠ nothing is inferred when the deed says "célibataire": "Marie PETIT" stays a separate person', () => {
    const singles = [
      { prenom: "Anne Marie", nom: "LEROY", statutMatrimonial: "Célibataire" },
      { prenom: "Jean", nom: "PETIT", statutMatrimonial: "Célibataire" },
    ];
    const r = registerDocumentReading(
      {},
      {
        documentId: "acte",
        libelleGed: "",
        nomFichier: "acte.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: singles } },
        luLe: "2026-09-15T10:00:00.000Z",
      }
    );
    const m = principalsOfFile(r, ["Anne Marie LEROY", "Marie PETIT"]);
    expect(m).toHaveLength(3);
    expect(m[0].nomUsage).toBeNull();
    expect(m[2].nom).toBe("Marie PETIT");
    expect(coupleAmongPrincipals(m)).toBeNull();
    // The shared reader says the same thing, on its own.
    expect(usageNameInferredFromGp1(singles[0], singles, ["Marie PETIT"])).toBeNull();
    // And it is enough that THE ONE WHOSE NAME IS BORROWED is said to be single.
    expect(
      usageNameInferredFromGp1(
        { prenom: "Anne Marie", nom: "LEROY", statutMatrimonial: "Mariée" },
        [{ prenom: "Jean", nom: "PETIT", statutMatrimonial: "Célibataire" }],
        ["Marie PETIT"]
      )
    ).toBeNull();
  });

  /**
   * ⚠⚠ EIGHTH ROUND (15/09/2026): the safeguard applies to ANY status other
   * than married (widowed, divorced, civil partnership), and a name carried by
   * SEVERAL other holders is not inferred. A mother "Veuve de Monsieur Jean
   * MARTIN" in joint ownership with her son Paul MARTIN: GP1 knows her as
   * "Marie MARTIN", and until then she received the usage name MARTIN, then a
   * couple by names with her son, then a MARRIAGE at the notary.
   */
  it("⚠⚠ nothing is inferred for a widow, a divorcee, a civil partner, nor when two others carry the name", () => {
    const mother = { prenom: "Marie", nom: "DUPONT", statutMatrimonial: "Veuve de Monsieur Jean MARTIN, non remariée" };
    const son = { prenom: "Paul", nom: "MARTIN" };
    expect(usageNameInferredFromGp1(mother, [mother, son], ["Marie MARTIN"])).toBeNull();
    for (const situation of ["Divorcée", "Pacsée", "en instance de divorce"]) {
      expect(usageNameInferredFromGp1({ ...mother, statutMatrimonial: situation }, [mother, son], ["Marie MARTIN"])).toBeNull();
    }
    // The one whose name would be borrowed is widowed: nothing either.
    expect(
      usageNameInferredFromGp1(
        { prenom: "Marie", nom: "DUPONT", statutMatrimonial: "Mariée" },
        [{ prenom: "Paul", nom: "MARTIN", statutMatrimonial: "Veuf" }],
        ["Marie MARTIN"]
      )
    ).toBeNull();
    // The name MARTIN belongs to TWO other holders (father and son): we do not
    // guess which one.
    const wife = { prenom: "Marie", nom: "DUPONT", statutMatrimonial: "Mariée" };
    const father = { prenom: "Jean Pierre", nom: "MARTIN", statutMatrimonial: "Marié" };
    expect(usageNameInferredFromGp1(wife, [wife, father, son], ["Marie MARTIN"])).toBeNull();
    // A single bearer of the name: inferred, as before (file 6587).
    expect(usageNameInferredFromGp1(wife, [wife, son], ["Marie MARTIN"])).toBe("MARTIN");
    // And on screen (`principalsOfFile`), the widow and her son make THREE fields
    // with "Marie MARTIN" separate, no couple.
    const r = registerDocumentReading(
      {},
      {
        documentId: "acte",
        libelleGed: "",
        nomFichier: "acte.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: [mother, son] } },
        luLe: "2026-09-15T10:00:00.000Z",
      }
    );
    const m = principalsOfFile(r, ["Marie MARTIN", "Paul MARTIN"]);
    expect(m.map((x) => x.nom)).toEqual(["Marie DUPONT", "Paul MARTIN", "Marie MARTIN"]);
    expect(m[0].nomUsage).toBeNull();
    expect(m[0].statutMatrimonialActe).toBe("Veuve de Monsieur Jean MARTIN, non remariée");
    expect(coupleAmongPrincipals(m)).toBeNull();
  });

  it("⚠⚠ coupleAmongPrincipals: the deed prevails (widow + son: no couple) and a usage name carried by two others makes no couple", () => {
    const base: { societe: null; nomNaissance: string | null; nomUsage: string | null; statutMatrimonialActe: string | null } = {
      societe: null,
      nomNaissance: null,
      nomUsage: null,
      statutMatrimonialActe: null,
    };
    const widow = {
      ...base,
      nom: "Marie DUPONT",
      nomNaissance: "DUPONT",
      nomUsage: "MARTIN",
      statutMatrimonialActe: "Veuve de Monsieur Jean MARTIN, non remariée",
    };
    const sonM = { ...base, nom: "Paul MARTIN", nomNaissance: "MARTIN" };
    expect(coupleAmongPrincipals([widow, sonM])).toBeNull();
    // The son widowed, the mother married according to the deed: nothing either.
    expect(
      coupleAmongPrincipals([
        { ...widow, statutMatrimonialActe: "Mariée" },
        { ...sonM, statutMatrimonialActe: "Veuf" },
      ])
    ).toBeNull();
    // Without the field (a caller that does not carry it), the safeguard does not
    // apply: the pair by names, as before.
    expect(
      coupleAmongPrincipals([
        { ...widow, statutMatrimonialActe: undefined },
        { ...sonM, statutMatrimonialActe: undefined },
      ])
    ).toEqual([
      { ...widow, statutMatrimonialActe: undefined },
      { ...sonM, statutMatrimonialActe: undefined },
    ]);
    // Father and son MARTIN, the wife (usage name MARTIN): two bearers, no couple.
    const wife = { ...base, nom: "Marie DUPONT", nomNaissance: "DUPONT", nomUsage: "MARTIN", statutMatrimonialActe: "Mariée" };
    const father = { ...base, nom: "Jean Pierre MARTIN", nomNaissance: "MARTIN", statutMatrimonialActe: "Marié" };
    expect(coupleAmongPrincipals([wife, father, sonM])).toBeNull();
    // A single bearer: the pair, as before.
    expect(coupleAmongPrincipals([wife, sonM])).toEqual([wife, sonM]);
  });

  /**
   * ⚠⚠ ONE READER (rule 13 bis): the screen (`principalsOfFile`) and the
   * submission (`submissionHolders`) must recognise the SAME people under their
   * usage name, on files 6587, 6141 and 6312.
   */
  it("⚠⚠ the screen and the submission return the same usage name on files 6587, 6141 and 6312", () => {
    // 6587: "Louise BRUNET" is Antoinette LAMBERT.
    const screen6587 = principalsOfFile(registryWithoutWifeCard(), ["Hugo BRUNET", "Louise BRUNET"]);
    const sent6587 = submissionHolders({ detenteurs: HOLDERS_6587 }, { coBailleurs: [{ prenom: "Louise", nom: "BRUNET" }] });
    expect(screen6587.map((x) => x.nomUsage)).toEqual([null, "BRUNET"]);
    expect(sent6587.detenteurs.map((d) => d.nomUsage ?? null)).toEqual([null, "BRUNET"]);
    expect(sent6587.detenteurs).toHaveLength(2);
    expect(sent6587.fusionnesDepuisGp1.map((f) => [f.nomGp1, f.nomUsage])).toEqual([["Louise BRUNET", "BRUNET"]]);

    // 6141: the deed writes the usage name GAO; GP1's "ELISE GAO" is Madame HU.
    const deed6141 = [
      { prenom: "Weimin", nom: "GAO", statutMatrimonial: "communauté de biens réduite aux acquêts" },
      { prenom: "Ying Xi Elise", nom: "HU", nomUsage: "GAO", statutMatrimonial: "communauté de biens réduite aux acquêts" },
    ];
    const r6141 = registerDocumentReading(
      {},
      {
        documentId: "acte",
        libelleGed: "",
        nomFichier: "acte.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: deed6141 } },
        luLe: "2026-09-15T10:00:00.000Z",
      }
    );
    const screen6141 = principalsOfFile(r6141, ["WEIMIN GAO", "ELISE GAO"]);
    const sent6141 = submissionHolders({ detenteurs: deed6141 }, { coBailleurs: [{ prenom: "ELISE", nom: "GAO" }] });
    expect(screen6141).toHaveLength(2);
    expect(screen6141[1].nomUsage).toBe("GAO");
    expect(sent6141.detenteurs).toHaveLength(2);
    expect(sent6141.detenteurs[1].nomUsage).toBe("GAO");
    expect(sent6141.fusionnesDepuisGp1).toEqual([]);

    // 6312: "Sophea Faure" (GP1) is Sophea PEN, married name FAURE.
    const deed6312 = [
      { prenom: "Jean-Baptiste", nom: "FAURE", statutMatrimonial: "Marié" },
      { prenom: "Sophea", nom: "PEN", statutMatrimonial: "Mariée" },
    ];
    const r6312 = registerDocumentReading(
      {},
      {
        documentId: "acte",
        libelleGed: "",
        nomFichier: "acte.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: deed6312 } },
        luLe: "2026-09-15T10:00:00.000Z",
      }
    );
    const screen6312 = principalsOfFile(r6312, ["Jean baptiste Faure", "Sophea Faure"]);
    const sent6312 = submissionHolders({ detenteurs: deed6312 }, { coBailleurs: [{ prenom: "Sophea", nom: "Faure" }] });
    expect(screen6312).toHaveLength(2);
    expect(screen6312[1].nomUsage).toBe("FAURE");
    expect(sent6312.detenteurs).toHaveLength(2);
    expect(sent6312.detenteurs[1].nomUsage).toBe("FAURE");
  });

  /**
   * ⚠⚠ TENTH ROUND (16/09/2026): the ORDINARY GP1 form, the first COMPOUND
   * first name and the married name ("Marie-Claire PELLAN" for "Marie-Claire
   * Désirée MOULIN"). `isSamePerson` treats both as the same person by first
   * names alone, and the submission stopped there without inferring the usage
   * name, while the screen inferred it: the bench above only covered forms
   * where `isSamePerson` fails. Here the screen and the submission must return
   * the SAME usage name AND the same merge.
   */
  it('⚠⚠ the screen and the submission return the same usage name on a compound first name (file 6029: "Marie-Claire PELLAN")', () => {
    const scenario: Array<{ acte: [string, string]; epoux: [string, string]; gp1: [string, string] }> = [
      { acte: ["Marie-Claire Désirée", "MOULIN"], epoux: ["Benjamin Grégoire", "PELLAN"], gp1: ["Marie-Claire", "PELLAN"] },
      { acte: ["Marie Claire Désirée", "MOULIN"], epoux: ["Benjamin Grégoire", "PELLAN"], gp1: ["Marie Claire", "PELLAN"] },
      { acte: ["Anne Sophie", "PETIT"], epoux: ["Jean", "DURAND"], gp1: ["Anne Sophie", "DURAND"] },
      { acte: ["Anne-Sophie", "PETIT"], epoux: ["Jean", "DURAND"], gp1: ["Anne-Sophie", "DURAND"] },
    ];
    for (const c of scenario) {
      const holders = [
        { type: "physique", prenom: c.epoux[0], nom: c.epoux[1], statutMatrimonial: "Marié" },
        { type: "physique", prenom: c.acte[0], nom: c.acte[1], statutMatrimonial: "Mariée" },
      ];
      const registry = registerDocumentReading(
        {},
        {
          documentId: "acte",
          libelleGed: "",
          nomFichier: "acte.pdf",
          nature: "acte",
          champs: { typeReel: "acte", acte: { detenteurs: holders } },
          luLe: "2026-09-16T00:00:00.000Z",
        }
      );
      const gp1Name = `${c.gp1[0]} ${c.gp1[1]}`;
      const screen = principalsOfFile(registry, [`${c.epoux[0]} ${c.epoux[1]}`, gp1Name]);
      const sent = submissionHolders(
        { detenteurs: holders },
        { bailleurPrenom: c.epoux[0], bailleurNom: c.epoux[1], coBailleurs: [{ prenom: c.gp1[0], nom: c.gp1[1] }] }
      );
      // Two people on both sides, never three.
      expect(screen, gp1Name).toHaveLength(2);
      expect(sent.detenteurs, gp1Name).toHaveLength(2);
      // The same usage name: the husband's.
      expect(screen[1].nomUsage, gp1Name).toBe(c.epoux[1]);
      expect(sent.detenteurs[1].nomUsage, gp1Name).toBe(c.epoux[1]);
      // The same recognition: the screen carries it through `nomGp1`, the submission
      // states it.
      expect(screen[1].nomGp1, gp1Name).toBe(gp1Name);
      expect(
        sent.fusionnesDepuisGp1.map((f) => [f.nomGp1, f.nomUsage]),
        gp1Name
      ).toEqual([[gp1Name, c.epoux[1]]]);
      // And the couple, by names, on both sides.
      expect(
        coupleAmongPrincipals(screen)?.map((m) => m.nom),
        gp1Name
      ).toEqual([`${c.acte[0]} ${c.acte[1]}`, `${c.epoux[0]} ${c.epoux[1]}`]);
    }
  });

  it('⚠⚠ the screen and the submission return the SAME list of principals: review 14\'s probe ("Jean Pierre DURAND" for Jean Pierre MARTIN) is no longer silently merged, the card bridges both sides', () => {
    // Review 14's probe: deed [Jean Pierre MARTIN, Anne MARTIN], GP1 co-owner
    // "Jean Pierre DURAND" (jp.durand@exemple.fr). Until then the submission
    // merged him into Jean Pierre MARTIN (his email went onto the other's record),
    // the screen showed the discrepancy: two readers, two lists.
    const deedMartin = [
      { type: "physique", prenom: "Jean Pierre", nom: "MARTIN", statutMatrimonial: "Marié" },
      { type: "physique", prenom: "Anne", nom: "MARTIN", statutMatrimonial: "Mariée" },
    ];
    const registryMartin = registerDocumentReading(
      {},
      {
        documentId: "acte",
        libelleGed: "",
        nomFichier: "acte.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: deedMartin } },
        luLe: "2026-09-16T00:00:00.000Z",
      }
    );
    const screen = principalsOfFile(registryMartin, ["Jean Pierre MARTIN", "Jean Pierre DURAND"]);
    const sent = submissionHolders(
      { detenteurs: deedMartin },
      {
        bailleurPrenom: "Jean Pierre",
        bailleurNom: "MARTIN",
        coBailleurs: [{ prenom: "Jean Pierre", nom: "DURAND", email: "jp.durand@exemple.fr" }],
      }
    );
    // Three fields on both sides: Jean Pierre MARTIN, Anne MARTIN, and "Jean
    // Pierre DURAND" separate.
    expect(screen.map((m) => m.nom)).toEqual(["Jean Pierre MARTIN", "Anne MARTIN", "Jean Pierre DURAND"]);
    expect(sent.detenteurs.map((d) => `${d.prenom} ${d.nom}`)).toEqual([
      "Jean Pierre MARTIN",
      "Anne MARTIN",
      "Jean Pierre DURAND",
    ]);
    // The discrepancy is stated on screen, the refused merge is returned by the
    // submission.
    expect(screen[2].origine).toBe("gp1");
    expect(screen[2].ecart).toContain("ne partage que ses prénoms avec « Jean Pierre MARTIN » de l'acte");
    expect(screen[2].ecart).toContain("ses coordonnées ne sont posées sur aucune autre fiche");
    expect(screen[0].nomGp1).toBe("Jean Pierre MARTIN");
    expect(sent.nonFondusParLesPrenoms.map((f) => f.nomGp1)).toEqual(["Jean Pierre DURAND"]);
    // And nothing from GP1 on Jean Pierre MARTIN's record.
    expect(sent.detenteurs[0].email ?? null).toBeNull();
    expect(sent.detenteurs[2].email).toBe("jp.durand@exemple.fr");

    // The card bridge, on both sides: Sophea PEN alone in the deed (no other
    // holder named FAURE), GP1 "Sophea FAURE", the card carries both names.
    const deedPen = [{ type: "physique", prenom: "Sophea", nom: "PEN", statutMatrimonial: "Mariée" }];
    let registryPen = registerDocumentReading(
      {},
      {
        documentId: "acte",
        libelleGed: "",
        nomFichier: "acte.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: deedPen } },
        luLe: "2026-09-16T00:00:00.000Z",
      }
    );
    registryPen = registerDocumentReading(registryPen, {
      documentId: "cni-madame",
      libelleGed: "Piece identite",
      nomFichier: "cni-madame.jpg",
      nature: "cni",
      champs: ID_CARD_MRS,
      luLe: "2026-09-16T00:00:00.000Z",
    });
    const screenPen = principalsOfFile(registryPen, ["Sophea FAURE"]);
    const card = { nom: "FAURE", prenoms: "SOPHEA", nomNaissance: "PEN", nomUsage: "FAURE" };
    const sentPen = submissionHolders(
      { detenteurs: deedPen },
      { coBailleurs: [{ prenom: "Sophea", nom: "FAURE", email: "sophea@ex.fr" }] },
      [card]
    );
    expect(screenPen).toHaveLength(1);
    expect(screenPen[0].nomGp1).toBe("Sophea FAURE");
    expect(sentPen.detenteurs).toHaveLength(1);
    expect(sentPen.detenteurs[0].email).toBe("sophea@ex.fr");
    expect(sentPen.nonFondusParLesPrenoms).toEqual([]);
    // Without the card, the submission cannot make this bridge: "Sophea FAURE" (a
    // single shared word, the first name) stays a separate principal only GP1
    // names.
    const withoutCard = submissionHolders(
      { detenteurs: deedPen },
      { coBailleurs: [{ prenom: "Sophea", nom: "FAURE", email: "sophea@ex.fr" }] }
    );
    expect(withoutCard.detenteurs).toHaveLength(2);
    expect(withoutCard.ajoutesDepuisGp1.map((d) => `${d.prenom} ${d.nom}`)).toEqual(["Sophea FAURE"]);
    expect(withoutCard.detenteurs[0].email ?? null).toBeNull();
    // A company only matches under its company name written in full, never through
    // a single word.
    const sci = { raisonSociale: "SCI HDV", type: "societe" };
    expect(matchGp1CoOwner(sci, [sci], "Jeanne HDV")).toMatchObject({ apparie: false });
  });

  it("⚠⚠ FIFTEENTH ROUND (blocker 1): the GP1 OWNER himself with first names only under another name: the screen shows him separately, the submission no longer takes him as the certain owner (a single matching)", () => {
    // Review 15's probe: deed [Jean Pierre MARTIN (silent), Anne MARTIN (single)],
    // GP1 owner "Jean Pierre DURAND" married to "Marie DUPONT". The screen
    // (`matchGp1CoOwner`) said "first names only" and kept DURAND separate; the
    // submission's owner (`indexMatchedByName`, which falls back on
    // `isSamePerson`) took him for Jean Pierre MARTIN: the GP1 civil status went
    // onto his record and a marriage to "Marie DUPONT" was declared from him,
    // without any step saying so.
    const deed = [
      { type: "physique", prenom: "Jean Pierre", nom: "MARTIN" },
      { type: "physique", prenom: "Anne", nom: "MARTIN", statutMatrimonial: "Célibataire" },
    ];
    const registry = registerDocumentReading(
      {},
      {
        documentId: "acte",
        libelleGed: "",
        nomFichier: "acte.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: deed } },
        luLe: "2026-09-16T00:00:00.000Z",
      }
    );
    const screen = principalsOfFile(registry, ["Jean Pierre DURAND"], "Marie DUPONT");
    expect(screen.map((m) => m.nom)).toEqual(["Jean Pierre MARTIN", "Anne MARTIN", "Jean Pierre DURAND"]);
    expect(screen[0].nomGp1 ?? null).toBeNull();
    expect(screen[2].ecart).toContain("ne partage que ses prénoms avec « Jean Pierre MARTIN » de l'acte");
    const gp1 = {
      bailleurPrenom: "Jean Pierre",
      bailleurNom: "DURAND",
      situationFamiliale: "Marié(e)",
      nomConjoint: "Marie DUPONT",
    };
    const sent = submissionHolders({ detenteurs: deed }, gp1);
    // The submission infers nothing for him (no merge), and the owner is not
    // certain.
    expect(sent.fusionnesDepuisGp1).toEqual([]);
    expect(sent.detenteurs[0].nomUsage ?? null).toBeNull();
    const owner = gp1OwnerHolderIndex(sent.detenteurs, gp1);
    expect(owner).toMatchObject({ trouve: false, indexSur: -1, prenomsSeulsSousUnAutreNom: [0] });
    // The same verdict as the screen, through the same reader.
    expect(matchGp1CoOwner(deed[0], deed, "Jean Pierre DURAND")).toMatchObject({
      apparie: false,
      prenomsSeulsSousUnAutreNom: true,
    });
    // Under the deed's name, the GP1 owner is the certain owner on both sides.
    expect(principalsOfFile(registry, ["Jean Pierre MARTIN"], "Marie DUPONT")[0].nomGp1).toBe("Jean Pierre MARTIN");
    expect(gp1OwnerHolderIndex(sent.detenteurs, { bailleurPrenom: "Jean Pierre", bailleurNom: "MARTIN" })).toMatchObject({
      trouve: true,
      indexSur: 0,
    });
  });
});

/**
 * A SPOUSE WHO IS ALREADY A PRINCIPAL IS NOT TWO PEOPLE.
 *
 * The cases are the ones the module names: the same woman counted twice by GP1
 * (once under her birth name as spouse, once under her usage name as
 * co-principal), the bridge the card makes between the two spellings, and rule
 * 32 when the card does not carry the usage name.
 *
 * ⚠ The names, addresses and document numbers are MADE UP: none comes from a
 * file. The forms are real, not the people.
 */
describe("the spouse who is already a principal", () => {
  const CO_PRINCIPALS = [{ prenom: "Camille", nom: "Breteuil" }];

  /** The spouse's card: it carries her TWO names, and the sex. */
  const cardWithBothNames = (sex: string | null) =>
    registerDocumentReading(
      {},
      {
        documentId: "dossier-essai.cni-conjointe",
        libelleGed: "Piece identite",
        nomFichier: "cni-conjointe.pdf",
        nature: "cni",
        champs: { typeReel: "cni", cni: { nom: "VALNOIR", nomUsage: "BRETEUIL", prenoms: "CAMILLE", sexe: sex } },
        luLe: "2026-11-17T09:00:00.000Z",
      }
    );

  it('a single card carries both names: "épouse" is read from it', () => {
    expect(spouseUnderBothNames("Valnoir Camille", CO_PRINCIPALS, cardWithBothNames("F"))).toBe(
      "Valnoir Camille, épouse Breteuil"
    );
  });

  it('"époux" when the card carries an M', () => {
    expect(spouseUnderBothNames("Valnoir Camille", CO_PRINCIPALS, cardWithBothNames("M"))).toBe(
      "Valnoir Camille, époux Breteuil"
    );
  });

  /**
   * ⚠⚠ THE GP1 TITLE HAS ALREADY BEEN WRONG: the gender is read from the ID
   * document, or not written. A neutral mention says the same thing without
   * assuming anything.
   */
  it("⚠⚠ without sex on the card, the mention stays neutral and guesses nothing", () => {
    const stated = spouseUnderBothNames("Valnoir Camille", CO_PRINCIPALS, cardWithBothNames(null));
    expect(stated).toBe("Valnoir Camille (c'est la même personne que Camille Breteuil)");
    expect(stated).not.toContain("épouse");
    expect(stated).not.toContain("époux");
  });

  it("a spouse nothing designates as owner stays written as is", () => {
    expect(spouseUnderBothNames("Hadrien Gassin", [{ prenom: "Noëlle", nom: "Tessier" }], {})).toBe("Hadrien Gassin");
  });

  it("an empty spouse field returns nothing", () => {
    expect(spouseUnderBothNames(null, CO_PRINCIPALS, {})).toBeNull();
    expect(spouseUnderBothNames("   ", CO_PRINCIPALS, {})).toBeNull();
    expect(principalDesignatedBySpouse(null, CO_PRINCIPALS, {})).toBeNull();
  });

  /**
   * ⚠ An "n/a" typed in the spouse field has no name word: it must match
   * nobody, least of all the first co-principal found.
   */
  it('⚠ an "n/a" entered in the spouse field matches nobody', () => {
    expect(spouseUnderBothNames("n/a", CO_PRINCIPALS, cardWithBothNames("F"))).toBe("n/a");
  });

  it("a co-principal line with neither last nor first name is never the spouse", () => {
    expect(
      principalDesignatedBySpouse("Valnoir Camille", [{ prenom: null, nom: null }, ...CO_PRINCIPALS], cardWithBothNames("F"))
    ).toEqual({ prenom: "Camille", nom: "Breteuil" });
  });

  it("a co-principal reduced to a first name gives no usage name to write", () => {
    expect(spouseUnderBothNames("Valnoir Camille", [{ prenom: "Camille", nom: "   " }], cardWithBothNames("F"))).toBe(
      "Valnoir Camille"
    );
    expect(spouseUnderBothNames("Valnoir Camille", [{ prenom: "Camille", nom: null }], cardWithBothNames("F"))).toBe(
      "Valnoir Camille"
    );
  });

  it("⚠ when GP1 already writes the spouse under her usage name, it is not repeated", () => {
    expect(spouseUnderBothNames("Camille Breteuil", CO_PRINCIPALS, cardWithBothNames("F"))).toBe("Camille Breteuil");
  });

  /**
   * ⚠ A file often carries documents the reading did not return, and a third
   * party's card. Neither must lose the match: the readable card decides, the
   * others are ignored.
   */
  const registryWithFaultyDocs = () => {
    let r = registerDocumentReading(
      {},
      {
        documentId: "dossier-essai.titre-propriete",
        libelleGed: "Titre de propriete",
        nomFichier: "titre.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: [{ prenom: "Camille", nom: "VALNOIR", nomUsage: "BRETEUIL" }] } },
        luLe: "2026-11-17T09:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "dossier-essai.cni-tiers",
      libelleGed: "Piece identite",
      nomFichier: "cni-tiers.pdf",
      nature: "cni",
      champs: { typeReel: "cni", cni: { nom: "ORTAIS", prenoms: "BASILE", sexe: "M" } },
      luLe: "2026-11-17T09:01:00.000Z",
    });
    r = registerDocumentReading(r, {
      documentId: "dossier-essai.cni-illisible",
      libelleGed: "Piece identite",
      nomFichier: "cni-illisible.pdf",
      nature: "cni",
      champs: { typeReel: "cni" },
      luLe: "2026-11-17T09:02:00.000Z",
    });
    r = registerDocumentReading(r, {
      documentId: "dossier-essai.cni-cases-vides",
      libelleGed: "Piece identite",
      nomFichier: "cni-cases-vides.pdf",
      nature: "cni",
      champs: { typeReel: "cni", cni: { nom: null, prenoms: null } },
      luLe: "2026-11-17T09:03:00.000Z",
    });
    return registerDocumentReading(r, {
      documentId: "dossier-essai.cni-conjointe",
      libelleGed: "Piece identite",
      nomFichier: "cni-conjointe.pdf",
      nature: "cni",
      champs: { typeReel: "cni", cni: { nom: "VALNOIR", nomUsage: "BRETEUIL", prenoms: "CAMILLE", sexe: "F" } },
      luLe: "2026-11-17T09:04:00.000Z",
    });
  };

  it("⚠ two unreadable documents and a third party's card do not lose the spouse", () => {
    expect(spouseUnderBothNames("Valnoir Camille", CO_PRINCIPALS, registryWithFaultyDocs())).toBe(
      "Valnoir Camille, épouse Breteuil"
    );
  });

  it("⚠ a document whose reading returned nothing is ignored, the principal keeps their card", () => {
    const m = principalsOfFile(registryWithFaultyDocs(), []);
    expect(m).toHaveLength(1);
    expect(m[0].documentIdentite).toBe("dossier-essai.cni-conjointe");
    expect(m[0].nomNaissance).toBe("VALNOIR");
    expect(m[0].nomUsage).toBe("BRETEUIL");
  });

  /**
   * ⚠⚠ RULE 32: THE MISSING WORD IS THE NAME OF ANOTHER OWNER.
   *
   * Here the card does NOT carry the usage name: the bridge through the
   * document cannot be made. But the word separating the two spellings,
   * BRETEUIL, is the name of a deed holder. It is a usage name, not a stranger.
   *
   * ⚠ The unreadable deed and the one whose holders are not a list are there on
   * purpose: they must add nothing to the read names, nor break the rule.
   */
  const registryWithoutUsageNameOnCard = () => {
    let r = registerDocumentReading(
      {},
      {
        documentId: "dossier-essai.titre-propriete",
        libelleGed: "Titre de propriete",
        nomFichier: "titre.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: [{ prenom: "Aurélien", nom: "BRETEUIL" }, null] } },
        luLe: "2026-11-17T09:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "dossier-essai.acte-illisible",
      libelleGed: "Titre de propriete",
      nomFichier: "acte-illisible.pdf",
      nature: "acte",
      champs: { typeReel: "acte" },
      luLe: "2026-11-17T09:01:00.000Z",
    });
    r = registerDocumentReading(r, {
      documentId: "dossier-essai.acte-detenteurs-en-phrase",
      libelleGed: "Titre de propriete",
      nomFichier: "acte-phrase.pdf",
      nature: "acte",
      champs: { typeReel: "acte", acte: { detenteurs: "deux personnes" } },
      luLe: "2026-11-17T09:02:00.000Z",
    });
    return registerDocumentReading(r, {
      documentId: "dossier-essai.cni-conjointe",
      libelleGed: "Piece identite",
      nomFichier: "cni-conjointe.pdf",
      nature: "cni",
      champs: { typeReel: "cni", cni: { nom: "VALNOIR", prenoms: "CAMILLE", sexe: "F" } },
      luLe: "2026-11-17T09:03:00.000Z",
    });
  };

  it("⚠⚠ the missing word is the name of an owner read in the file: it is the same woman", () => {
    expect(spouseUnderBothNames("Valnoir Camille", CO_PRINCIPALS, registryWithoutUsageNameOnCard())).toBe(
      "Valnoir Camille, épouse Breteuil"
    );
  });

  it("⚠⚠ a shared first name under a name foreign to the file merges nobody", () => {
    const r = registryWithoutUsageNameOnCard();
    expect(spouseUnderBothNames("Valnoir Camille", [{ prenom: "Camille", nom: "Sarzet" }], r)).toBe("Valnoir Camille");
    // A co-principal reduced to a single name word: nothing to cross-check either.
    expect(spouseUnderBothNames("Valnoir Camille", [{ nom: "Breteuil" }], r)).toBe("Valnoir Camille");
  });
});

/**
 * THE EDGES OF ATTACHING A DOCUMENT: WHAT THE MODULE REFUSES.
 */
describe("the attached ID document, and what prevents it", () => {
  it("without a read document, or without a sought name, nothing is attached within one letter", () => {
    expect(idCardMatchedWithinOneLetter("Camille VALNOIR", null)).toBe(false);
    expect(idCardMatchedWithinOneLetter("Camille VALNOIR", undefined)).toBe(false);
    expect(idCardMatchedWithinOneLetter("   ", { nom: "VALNOIR", prenoms: "CAMILLE" })).toBe(false);
  });

  /**
   * ⚠ A spelling is only valid if it carries the FIRST NAME and a LAST NAME: a
   * card whose reading only returned the "Nom" line names nobody, least of all
   * "within one letter" (the first name alone matched any card to any
   * principal).
   */
  it('⚠ a card reduced to its "Nom" line names nobody, even within one letter', () => {
    expect(idCardMatchedWithinOneLetter("Camille VALNOIR", { nom: "VALNOIF" })).toBe(false);
    expect(idCardReadingDiscrepancy("Camille VALNOIR", { nom: "VALNOIF" })).toBeNull();
  });

  /**
   * ⚠⚠ DECISION 16 f: two shared first names under ANOTHER surname never attach
   * a card. Otherwise a stranger's date of birth goes onto the principal's
   * record.
   */
  it("⚠⚠ two shared first names under another surname do not attach the card", () => {
    expect(idDocumentNameMatches({ prenoms: "Camille Noëlle", nom: "ORTAIS" }, "Camille Noëlle VALNOIR")).toBe(false);
  });

  it("the surname the deed gives is enough to make the document match", () => {
    expect(idDocumentNameMatches({ nom: "VALNOIR", prenoms: "CAMILLE" }, "Camille BRETEUIL", ["VALNOIR"])).toBe(true);
  });

  it("without a known name, the document's name must be found in the sought name", () => {
    expect(idDocumentNameMatches({ nom: "VALNOIR" }, "Camille VALNOIR")).toBe(true);
    expect(idDocumentNameMatches({ nom: "ORTAIS" }, "Camille VALNOIR")).toBe(false);
  });

  it("a document without any surname, or no document at all, matches nothing", () => {
    expect(idDocumentNameMatches({ prenoms: "CAMILLE" }, "Camille VALNOIR")).toBe(false);
    expect(idDocumentNameMatches(null, "Camille VALNOIR")).toBe(false);
  });

  it("⚠ a card in an entirely different person's name produces no reading discrepancy", () => {
    expect(idCardReadingDiscrepancy("Camille VALNOIR", { nom: "ORTAIS", prenoms: "BASILE" })).toBeNull();
    expect(idCardReadingDiscrepancy("Camille VALNOIR", null)).toBeNull();
  });
});

/**
 * THE REFUSALS OF THE USAGE NAME AND OF THE GP1 MATCHING.
 */
describe("what prevents inferring a usage name or matching GP1", () => {
  it("⚠ without a first name in the deed, no usage name is inferred", () => {
    expect(
      usageNameInferredFromGp1({ nom: "VALNOIR" }, [{ prenom: "Aurélien", nom: "BRETEUIL" }], ["Camille BRETEUIL"])
    ).toBeNull();
  });

  it("⚠ with nothing in GP1, there is nothing to cross-check", () => {
    expect(
      usageNameInferredFromGp1({ prenom: "Camille", nom: "VALNOIR" }, [{ prenom: "Aurélien", nom: "BRETEUIL" }], [null, "   "])
    ).toBeNull();
  });

  /**
   * ⚠ A deed that only gives a person's first name: their usage name is still
   * inferred from the other holder's name, and holders without a surname do not
   * count among those whose name would be borrowed.
   */
  it("⚠ a holder without a surname in the deed still receives the usage name GP1 gives them", () => {
    expect(
      usageNameInferredFromGp1(
        { prenom: "Camille" },
        [
          { prenom: "Aurélien", nom: null },
          { prenom: "Noëlle", nom: "BRETEUIL" },
        ],
        ["Camille BRETEUIL"]
      )
    ).toBe("BRETEUIL");
  });

  it("⚠ a company without a company name matches nothing, and neither does a holder without a first name", () => {
    expect(matchGp1CoOwner({ type: "sci" }, [], "SCI DES TROIS CHÊNES").apparie).toBe(false);
    const withoutFirstName = matchGp1CoOwner({ nom: "VALNOIR" }, [], "Camille ORTAIS");
    expect(withoutFirstName.apparie).toBe(false);
    expect(withoutFirstName.prenomsSeulsSousUnAutreNom).toBe(false);
  });

  it('⚠ the mention carried by the "Nom" line states the usage name itself', () => {
    expect(usageNameFromIdDocumentFields({ nom: "BRETEUIL née VALNOIR" })).toBe("BRETEUIL");
  });

  it('⚠ a card without a "Nom" line states no usage name', () => {
    expect(usageNameFromIdDocumentFields({ nomNaissance: "VALNOIR" })).toBeNull();
  });
});

/**
 * THE LIST OF PRINCIPALS: THE FIELDS GP1 FILLS BADLY.
 */
describe("the list of principals against GP1's faulty entries", () => {
  const deedOnly = (holders: unknown[]) =>
    registerDocumentReading(
      {},
      {
        documentId: "dossier-essai.titre-propriete",
        libelleGed: "Titre de propriete",
        nomFichier: "titre.pdf",
        nature: "acte",
        champs: { typeReel: "acte", acte: { detenteurs: holders } },
        luLe: "2026-11-17T09:00:00.000Z",
      }
    );

  it("⚠ a holder the deed does not name does not become an empty principal", () => {
    const m = principalsOfFile(
      deedOnly([
        { prenom: null, nom: null, profession: "retraité" },
        { prenom: "Camille", nom: "VALNOIR" },
      ]),
      [null, "Camille VALNOIR"]
    );
    expect(m).toHaveLength(1);
    expect(m[0].nom).toBe("Camille VALNOIR");
    expect(m[0].origine).toBe("acte-et-gp1");
  });

  /**
   * ⚠ Rule 16: the deed first, GP1 as a fallback, and the source is stated. GP1
   * often writes the name in the other order: the field must not be lost for so
   * little, the screen would show "address not provided" next to an address it
   * holds.
   */
  it("⚠⚠ the GP1 address is found even when GP1 writes the name in the other order", () => {
    const m = principalsOfFile(deedOnly([{ prenom: "Camille", nom: "VALNOIR" }]), [], null, {
      // An empty GP1 field is never an address: move on to the next one.
      "TESSIER Noëlle": null,
      "VALNOIR Camille": "12 rue des Lilas",
    });
    expect(m[0].domicile).toBe("12 rue des Lilas");
    expect(m[0].domicileOrigine).toBe("gp1");
  });

  /**
   * ⚠ THE DEED'S REGISTRATION SENTENCE IS ALREADY PAID FOR: it carries the
   * court registry. Passing it on to the company block avoids requesting a new
   * reading of the Kbis for information the file holds.
   */
  it("⚠ the court registry read in the deed's registration sentence reaches the company block", () => {
    const r = registerDocumentReading(
      {},
      {
        documentId: "dossier-essai.titre-propriete",
        libelleGed: "Titre de propriete",
        nomFichier: "titre.pdf",
        nature: "acte",
        champs: {
          typeReel: "acte",
          acte: {
            detenteurs: [{ raisonSociale: "SCI DES TROIS CHÊNES" }],
            citationAcquereur:
              "La SCI DES TROIS CHÊNES, société civile immobilière immatriculée au RCS de BEAUVAIS sous le numéro 000 111 222.",
          },
        },
        luLe: "2026-11-17T09:00:00.000Z",
      }
    );
    const m = principalsOfFile(r, []);
    expect(m[0].societe?.nom).toBe("SCI DES TROIS CHÊNES");
    const courtRegistry = m[0].societe?.lignes.find((l) => l.cle === "greffe");
    expect(courtRegistry?.valeur).toBe("BEAUVAIS");
    expect(courtRegistry?.origine).toBe("l'acte");
  });

  it("⚠ the same owner written twice in GP1 does not make two principals", () => {
    const m = principalsOfFile({}, ["Camille VALNOIR", "VALNOIR Camille"]);
    expect(m).toHaveLength(1);
    expect(m[0].origine).toBe("gp1");
  });

  it("⚠ a principal only GP1 names keeps the GP1 address, and says so", () => {
    const m = principalsOfFile({}, ["Camille VALNOIR"], null, { "Camille VALNOIR": "8 impasse des Vignes" });
    expect(m[0].domicile).toBe("8 impasse des Vignes");
    expect(m[0].domicileOrigine).toBe("gp1");
  });

  it("⚠ a usage name equal to the birth name, or empty of any word, never makes a couple", () => {
    expect(
      coupleAmongPrincipals([
        { nom: "Camille VALNOIR", nomNaissance: "VALNOIR", nomUsage: "VALNOIR", societe: null },
        { nom: "Aurélien BRETEUIL", nomNaissance: "BRETEUIL", nomUsage: null, societe: null },
        { nom: "Noëlle TESSIER", nomNaissance: null, nomUsage: "-", societe: null },
      ])
    ).toBeNull();
  });

  it("⚠ a principal without a readable name carries nobody's usage name", () => {
    expect(
      coupleAmongPrincipals([
        { nom: "Camille VALNOIR", nomNaissance: "VALNOIR", nomUsage: "BRETEUIL", societe: null },
        { nom: "", nomNaissance: null, nomUsage: null, societe: null },
      ])
    ).toBeNull();
  });
});

/**
 * ⚠⚠ THE NAMES GP1 AND THE READINGS RETURN HALFWAY.
 *
 * ⚠ The names and documents are MADE UP: only the FORMS come from the
 * portfolio.
 */
describe("⚠ names returned halfway", () => {
  it("⚠ A CO-PRINCIPAL FOR WHOM GP1 ONLY GIVES THE INITIAL: the mention is still made, it does not disappear", () => {
    // GP1 lets "Camille B." be entered as co-principal. The "already written that
    // way?" safeguard compares the FIRST WORD of the usage name with the spouse's
    // words: an initial gives no word (two letters at least), and the comparison
    // is then made on nothing.
    //
    // ⚠ WHAT MATTERS HERE: the spouse line must not DISAPPEAR from the screen
    // because GP1 was entered short. Both lines do designate the same person, the
    // mandate must have them sign only once, and that matching is what is at
    // stake.
    const card = registerDocumentReading(
      {},
      {
        documentId: "dossier-essai.cni-initiale",
        libelleGed: "Piece identite",
        nomFichier: "cni-conjointe.pdf",
        nature: "cni",
        champs: { typeReel: "cni", cni: { nom: "VALNOIR", nomUsage: "B.", prenoms: "CAMILLE", sexe: "F" } },
        luLe: "2026-11-17T09:00:00.000Z",
      }
    );
    expect(principalDesignatedBySpouse("Valnoir Camille", [{ prenom: "Camille", nom: "B." }], card)).toEqual({
      prenom: "Camille",
      nom: "B.",
    });
    expect(spouseUnderBothNames("Valnoir Camille", [{ prenom: "Camille", nom: "B." }], card)).toBe("Valnoir Camille, épouse B.");
  });

  it("⚠⚠ A CARD WHOSE FIRST NAMES LINE WAS NOT READ is still attached by its NAME", () => {
    // A cut scan, an unreadable first names line: the reading returns the name and
    // nothing else. The spellings used for matching are built as PAIRS (first name
    // + last name) since 05/09/2026, precisely so that a first name alone does not
    // match just anyone: without a first name, NO pair is formed, and the card
    // must certainly not be attached to the first principal found. It only is
    // through the name path, under the exact name.
    let r: DocumentReadingRegistry = registerDocumentReading(
      {},
      {
        documentId: "app_folder.9100.titre_propriete",
        libelleGed: "Titre de propriete",
        nomFichier: "titre.pdf",
        nature: "acte",
        champs: {
          typeReel: "acte",
          acte: {
            detenteurs: [
              { prenom: "Xavier", nom: "FERRAGUT" },
              { prenom: "Noëlle", nom: "TESSIER" },
            ],
          },
        },
        luLe: "2026-09-08T10:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "app_folder.9100.piece_identite",
      libelleGed: "Piece identite",
      nomFichier: "cni-coupee.jpg",
      nature: "cni",
      champs: { typeReel: "cni", cni: { nom: "FERRAGUT", prenoms: null } },
      luLe: "2026-09-08T10:00:00.000Z",
    });
    const m = principalsOfFile(r, ["Xavier FERRAGUT", "Noëlle TESSIER"]);
    expect(m).toHaveLength(2);
    // The card without first names landed on NOBODY but him: Noëlle TESSIER stays
    // without a document.
    expect(m[1].documentIdentite ?? null).toBeNull();
  });
});

describe("⚠ usageNameFromIdDocumentFields with swapped fields", () => {
  it('⚠⚠ THE READING PUT THE USAGE NAME IN THE "BIRTH NAME" FIELD: it is not counted twice', () => {
    // The defect the agency found on 04/09/2026 ("you always take the birth name"):
    // the name line says "DURAND née PETIT", so DURAND by usage and PETIT by
    // birth, and the reading's "birth name" field says DURAND, the opposite. Both
    // fields then say the same thing, and step 2 ("the name differs from the birth
    // name, so it is a usage name") has nothing left to establish. The line's
    // MENTION, which reads by itself, decides, and it gives the same answer. A
    // swapped field must never change the usage name put on the MyNotary record:
    // it is the one printed on the mandate.
    expect(usageNameFromIdDocumentFields({ nom: "DURAND née PETIT", nomNaissance: "DURAND" })).toBe("DURAND");
    // Fields in the right order obviously give the same usage name.
    expect(usageNameFromIdDocumentFields({ nom: "DURAND née PETIT", nomNaissance: "PETIT" })).toBe("DURAND");
    expect(usageNameFromIdDocumentFields({ nom: "DURAND", nomNaissance: "PETIT" })).toBe("DURAND");
  });
});
