import { describe, it, expect } from "vitest";
/**
 * Owner cross-check.
 *
 * The central case is the REAL file 6381 (VIAL): the deed
 * named the SELLER, a company, while three other documents bore the buyer's
 * name. That file is what made this module necessary.
 */
import {
  crossCheckOwner,
  crossCheckBankDetails,
  isSamePerson,
  isSamePersonWithinOneLetter,
  nameWordsWithinOneLetter,
  OWNER_EVIDENCE_WEIGHTS,
} from "../../src/owner-file/owner-identity-cross-check";

describe("deed versus other documents cross-check", () => {
  /** The real documents of file 6381, as they were read. */
  const EVIDENCE_6381 = [
    { nom: "CHRISTINE GINETTE VIAL", source: "la fiche des impôts", poids: OWNER_EVIDENCE_WEIGHTS.ficheBien },
    { nom: "VIAL Christine Ginette", source: "la carte d'identité", poids: OWNER_EVIDENCE_WEIGHTS.cni },
    { nom: "Christine VIAL", source: "l'assurance PNO", poids: OWNER_EVIDENCE_WEIGHTS.pno },
  ];

  it("detects that the deed names the seller and not the buyer", () => {
    const v = crossCheckOwner(["SOCIETE ARDENNAISE DE RENOVATION ET D OUVRAGES - S.A.R.O."], EVIDENCE_6381);
    expect(v.desaccord).toBe(true);
    expect(v.consensus).toContain("VIAL");
    expect(v.appuis).toHaveLength(3);
    expect(v.alerte).toContain("la fiche des impôts");
    // The message points to the ROLE MENTION, the only valid criterion, never
    // to the layout or the order of the parties.
    expect(v.alerte).toContain("au profit de");
  });

  it("says nothing when no other document names anyone", () => {
    // Without a point of comparison there is no verdict to give, and above all
    // no alert that would worry anyone for nothing.
    const v = crossCheckOwner(["Christine VIAL"], []);
    expect(v.desaccord).toBe(false);
    expect(v.alerte).toBeNull();
    expect(v.consensus).toBeNull();
  });

  it("does not treat an empty box or a lone title as a name", () => {
    // A reading sometimes misses the name and returns only « Madame »: that is
    // not a document naming someone, and it must weigh nothing.
    const v = crossCheckOwner(
      ["Hervé TROZAK"],
      [
        { nom: "", source: "un cliché illisible", poids: OWNER_EVIDENCE_WEIGHTS.cni },
        { nom: "Madame", source: "une étiquette seule", poids: OWNER_EVIDENCE_WEIGHTS.taxe },
        { nom: "Hervé TROZAK", source: "la fiche des impôts", poids: OWNER_EVIDENCE_WEIGHTS.ficheBien },
      ]
    );
    expect(v.appuis.map((a) => a.source)).toEqual(["la fiche des impôts"]);
    expect(v.consensus).toBe("Hervé TROZAK");
    expect(v.desaccord).toBe(false);
  });

  it("treats a deed that only gives a title as silent", () => {
    // « Monsieur » without a name contradicts nobody: accusing the deed on that
    // basis would invent a disagreement.
    const v = crossCheckOwner(
      ["Monsieur", ""],
      [{ nom: "Hervé TROZAK", source: "la fiche des impôts", poids: OWNER_EVIDENCE_WEIGHTS.ficheBien }]
    );
    expect(v.desaccord).toBe(false);
    expect(v.alerte).toBeNull();
  });

  it("keeps the fullest spelling of the name, not the first one read", () => {
    // That is the one offered to the manager: it may as well carry everything
    // the documents know.
    const v = crossCheckOwner(
      [],
      [
        { nom: "Hervé TROZAK", source: "l'assurance PNO", poids: OWNER_EVIDENCE_WEIGHTS.pno },
        { nom: "TROZAK Hervé Lucien", source: "la carte d'identité", poids: OWNER_EVIDENCE_WEIGHTS.cni },
      ]
    );
    expect(v.consensus).toBe("TROZAK Hervé Lucien");
    expect(v.appuis).toHaveLength(2);
    expect(v.divergents).toEqual([]);
  });

  it("at equal weight, the name borne by the most documents wins", () => {
    // An identity card weighs 3, a charge statement plus bank details weigh 3
    // too: two agreeing documents beat a single one.
    const v = crossCheckOwner(
      [],
      [
        { nom: "Paule VERDON", source: "la carte d'identité", poids: OWNER_EVIDENCE_WEIGHTS.cni },
        { nom: "Hervé TROZAK", source: "le décompte de charges", poids: OWNER_EVIDENCE_WEIGHTS.charges },
        { nom: "TROZAK Hervé", source: "le RIB", poids: OWNER_EVIDENCE_WEIGHTS.rib },
      ]
    );
    expect(v.consensus).toContain("TROZAK");
    expect(v.appuis).toHaveLength(2);
    expect(v.divergents.map((d) => d.source)).toEqual(["la carte d'identité"]);
  });

  it("words the message in the singular when only one document contradicts the deed", () => {
    const v = crossCheckOwner(
      ["Société VERDON GESTION"],
      [{ nom: "Hervé TROZAK", source: "la fiche des impôts", poids: OWNER_EVIDENCE_WEIGHTS.ficheBien }]
    );
    expect(v.desaccord).toBe(true);
    expect(v.alerte).toContain("1 autre pièce du dossier porte le nom");
    expect(v.alerte).toContain("(la fiche des impôts)");
    // Never « 1 autres pièces »: the manager reads this sentence.
    expect(v.alerte).not.toContain("autres");
  });
});

describe("the same name but for one letter: the reading slipped, not the person", () => {
  it("matches two spellings that differ by one letter, where the strict match sees nothing", () => {
    // The finding of 05/09/2026: a K read as an R, the card was attached to
    // nobody, and the manager's box turned red.
    expect(isSamePerson("TROZAK Hervé", "TROZAR Hervé")).toBe(false);
    expect(isSamePersonWithinOneLetter("TROZAK Hervé", "TROZAR Hervé")).toBe(true);
  });

  it("only speaks as a second resort: if the strict match concluded, it stays silent", () => {
    // Decision 16 f: a card with several shared first names is already the same
    // person for `isSamePerson`, so the second resort rejects it outright.
    const card = "Hervé Lucien Gaspard DELORME";
    const deed = "Hervé Lucien Gaspard DELORMF";
    expect(isSamePerson(card, deed)).toBe(true);
    expect(isSamePersonWithinOneLetter(card, deed)).toBe(false);
    // The bare rule does see the slipped word: it is what a reader that already
    // did its strict match another way calls.
    expect(nameWordsWithinOneLetter(card, deed)).toBe(true);
  });

  it("requires a word of at least three letters on each side", () => {
    // Otherwise « MAX » and « MAY » would be enough to confuse two people.
    expect(nameWordsWithinOneLetter("HU Hervé", "HO Hervé")).toBe(false);
    expect(nameWordsWithinOneLetter("TROZAK Hervé", "TR Hervé")).toBe(false);
  });

  it("rejects two letters of difference, whether replaced or added", () => {
    expect(nameWordsWithinOneLetter("TROZAK Hervé", "TRUZAR Hervé")).toBe(false);
    expect(nameWordsWithinOneLetter("TROZAKON Hervé", "TROZAK Hervé")).toBe(false);
    expect(nameWordsWithinOneLetter("Hervé DELORM", "Hervé DILORME")).toBe(false);
  });

  it("also counts the EXTRA letter and the MISSING letter, wherever it falls", () => {
    // The three ways a transcription goes wrong, in both reading directions: the
    // shorter word can be on either side.
    expect(nameWordsWithinOneLetter("Hervé TROZAC", "Hervé TROZACQ")).toBe(true);
    expect(nameWordsWithinOneLetter("Hervé TROZACQ", "Hervé TROZAC")).toBe(true);
    // Letter dropped at the start of the word.
    expect(nameWordsWithinOneLetter("Hervé ORLENT", "Hervé MORLENT")).toBe(true);
  });

  it("requires a shared word: a lone surname within one letter is not enough", () => {
    // Without a matching first name, nothing says it is not another household.
    expect(nameWordsWithinOneLetter("TROZAK", "TROZAR")).toBe(false);
    expect(isSamePersonWithinOneLetter("TROZAK", "TROZAR")).toBe(false);
  });

  it("rejects as soon as more than one word is left to match on either side", () => {
    expect(nameWordsWithinOneLetter("Hervé TROZAK", "Paule VERDON")).toBe(false);
    expect(nameWordsWithinOneLetter("Hervé TROZAK", "TROZAK Paule Armelle")).toBe(false);
    // The same spelling twice: no word slipped, there is nothing to recover.
    expect(nameWordsWithinOneLetter("Hervé TROZAK", "TROZAK Hervé")).toBe(false);
  });

  it("matches nothing against an empty name or a lone title", () => {
    expect(nameWordsWithinOneLetter("", "Hervé TROZAK")).toBe(false);
    expect(nameWordsWithinOneLetter("Hervé TROZAK", "Madame")).toBe(false);
    expect(isSamePerson("", "Hervé TROZAK")).toBe(false);
    expect(isSamePerson("Hervé TROZAK", "Madame")).toBe(false);
  });

  it("recognises the lone surname whichever side it is written on", () => {
    // The same rule must hold both ways: the order of the two spellings depends
    // on which document is read first.
    expect(isSamePerson("Hervé TROZAK", "TROZAK")).toBe(true);
    expect(isSamePerson("TROZAK", "Hervé TROZAK")).toBe(true);
  });
});

describe("bank details: what the upload did not deliver", () => {
  it("discards a document from which nothing was read", () => {
    // A blank page or a failed photo is not one more account: it must not make
    // us ask the landlord a question.
    const v = crossCheckBankDetails([
      { nomFichier: "page-blanche.jpg", titulaire: null, banque: null, iban: null },
      { nomFichier: "rib.pdf", titulaire: "Hervé TROZAK", banque: "Banque Exemplaire", iban: "FR76 1111 2222 3333 4444 555" },
    ]);
    expect(v.plusieurs).toBe(false);
    expect(v.comptes).toHaveLength(1);
    expect(v.alerte).toBeNull();
  });

  it("keeps the document that only gave its holder, or only its bank", () => {
    const v = crossCheckBankDetails([
      { nomFichier: "a.jpg", titulaire: "Hervé TROZAK", banque: null, iban: null },
      { nomFichier: "b.jpg", titulaire: null, banque: "Banque Exemplaire", iban: null },
    ]);
    expect(v.comptes).toHaveLength(2);
  });

  it("without a readable IBAN on both sides, does not merge two documents", () => {
    // Better to ask than to pay the rent into a randomly chosen account: two
    // unreadable documents remain two accounts.
    const v = crossCheckBankDetails([
      { nomFichier: "a.jpg", titulaire: "Hervé TROZAK", banque: null, iban: null },
      { nomFichier: "b.jpg", titulaire: "Hervé TROZAK", banque: "Banque Exemplaire", iban: "FR76 1111 2222 3333 4444 555" },
    ]);
    expect(v.plusieurs).toBe(true);
    expect(v.comptes).toHaveLength(2);
    // Without an IBAN, there is no account ending to show: the name is enough.
    expect(v.alerte).toContain("Hervé TROZAK");
    expect(v.alerte).toContain("Banque Exemplaire");
  });

  it("quotes the file name when the document gave no bank, no holder and no IBAN ending", () => {
    // The landlord must be able to recognise the document we refer to, even
    // when the photo gave nothing but its name.
    const v = crossCheckBankDetails([
      { nomFichier: "photo-floue.jpg", titulaire: null, banque: null, iban: "FR7" },
      { nomFichier: "rib.pdf", titulaire: "Hervé TROZAK", banque: "Banque Exemplaire", iban: "FR76 1111 2222 3333 4444 555" },
    ]);
    expect(v.plusieurs).toBe(true);
    expect(v.alerte).toContain("photo-floue.jpg");
    // A too-short IBAN gives no displayable account ending.
    expect(v.alerte).not.toContain("terminant par FR7");
  });

  it("keeps nothing when no document was uploaded", () => {
    const v = crossCheckBankDetails([]);
    expect(v.plusieurs).toBe(false);
    expect(v.comptes).toEqual([]);
    expect(v.alerte).toBeNull();
  });
});
