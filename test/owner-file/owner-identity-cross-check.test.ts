/**
 * Owner cross-check.
 *
 * The central case is the REAL file 6381 (VIAL): the deed
 * named the SELLER, a company, while three other documents bore the buyer's
 * name. That file is what made this module necessary.
 */
import { describe, expect, it } from "vitest";
import {
  crossCheckOwner,
  crossCheckBankDetails,
  isCopiedFieldLabel,
  isSamePerson,
  significantNameWords,
  sanitizeReadBankDetails,
  OWNER_EVIDENCE_WEIGHTS,
} from "../../src/owner-file/owner-identity-cross-check";

describe("labels copied instead of values", () => {
  it("recognises a field label taken for an answer", () => {
    // The two cases ACTUALLY met on file 6381.
    expect(isCopiedFieldLabel("Intermediate Bank Account Number")).toBe(true);
    expect(isCopiedFieldLabel("TITULAIRE DU COMPTE")).toBe(true);
    // And the common variants of French bank details.
    expect(isCopiedFieldLabel("Domiciliation")).toBe(true);
    expect(isCopiedFieldLabel("Relevé d'Identité Bancaire")).toBe(true);
  });

  it("catches a label DISTORTED by the photo", () => {
    // Seen for real after a first fix: the photo mixed the French and English
    // of the label. No bank is called that.
    expect(isCopiedFieldLabel("BAN Intermédiaire Bancaire Account Number")).toBe(true);
    expect(isCopiedFieldLabel("IBAN International Bank Account Number")).toBe(true);
  });

  it("does not take a real value for a label", () => {
    expect(isCopiedFieldLabel("Mme Christine VIAL")).toBe(false);
    expect(isCopiedFieldLabel("Crédit Fictif")).toBe(false);
    expect(isCopiedFieldLabel("SCI DU CLOS EXEMPLE")).toBe(false);
    // « Banque Exemplaire » contains « banque » but is not the label.
    expect(isCopiedFieldLabel("Banque Exemplaire")).toBe(false);
    expect(isCopiedFieldLabel(null)).toBe(false);
  });

  it("empties the fields that hold only a label", () => {
    const sanitized = sanitizeReadBankDetails({
      titulaire: "TITULAIRE DU COMPTE",
      banque: "Intermediate Bank Account Number",
      iban: "FR76 3000 6000 0112 3456 7890 189",
      bic: null,
    });
    // An empty field is asked again; a label ends up in the mandate.
    expect(sanitized.titulaire).toBeNull();
    expect(sanitized.banque).toBeNull();
    expect(sanitized.iban).toBe("FR76 3000 6000 0112 3456 7890 189");
  });

  it("leaves correctly read bank details untouched", () => {
    const rib = {
      titulaire: "Mme Christine VIAL",
      banque: "Banque Exemplaire",
      iban: "FR7630006000011234567890189",
      bic: "BQEXFRPP",
    };
    expect(sanitizeReadBankDetails(rib)).toEqual(rib);
  });
});

describe("several bank details", () => {
  it("flags two accounts at different banks and asks which one", () => {
    // Real case of file 6381: two bank details, two banks.
    const v = crossCheckBankDetails([
      {
        nomFichier: "RIB_banque_exemplaire.jpg",
        titulaire: "VIAL Christine",
        banque: "Banque Exemplaire",
        iban: "FR76 3000 6000 0112 3456 7890 189",
      },
      {
        nomFichier: "IMG_1234.jpg",
        titulaire: "VIAL Christine",
        banque: "Crédit Fictif",
        iban: "FR14 2004 1010 0505 0001 3M02 606",
      },
    ]);
    expect(v.plusieurs).toBe(true);
    expect(v.comptes).toHaveLength(2);
    expect(v.alerte).toContain("Banque Exemplaire");
    expect(v.alerte).toContain("Crédit Fictif");
    expect(v.alerte).toContain("Indiquez celui sur lequel les loyers");
  });

  it("never shows the full IBAN, only its end", () => {
    const v = crossCheckBankDetails([
      { nomFichier: "a.jpg", titulaire: null, banque: "Banque Exemplaire", iban: "FR7630006000011234567890189" },
      { nomFichier: "b.jpg", titulaire: null, banque: "Crédit Fictif", iban: "FR1420041010050500013M02606" },
    ]);
    expect(v.alerte).not.toContain("30006000");
    expect(v.alerte).toContain("0189");
  });

  it("does not take the same document uploaded twice for two accounts", () => {
    const sameIban = "FR76 3000 6000 0112 3456 7890 189";
    const v = crossCheckBankDetails([
      { nomFichier: "rib.pdf", titulaire: "VIAL", banque: "Banque Exemplaire", iban: sameIban },
      { nomFichier: "rib_copie.jpg", titulaire: "VIAL", banque: "Banque Exemplaire", iban: sameIban },
    ]);
    expect(v.plusieurs).toBe(false);
    expect(v.alerte).toBeNull();
  });

  it("stays silent when there is only one document", () => {
    const v = crossCheckBankDetails([
      { nomFichier: "rib.pdf", titulaire: "VIAL", banque: "Banque Exemplaire", iban: "FR76..." },
    ]);
    expect(v.plusieurs).toBe(false);
    expect(v.alerte).toBeNull();
  });
});

describe("name comparison", () => {
  it("recognises the same person despite the order and a middle name", () => {
    // This is exactly what the former comparison missed.
    expect(isSamePerson("VIAL Christine Ginette", "Christine VIAL")).toBe(true);
    expect(isSamePerson("CHRISTINE GINETTE VIAL", "Mme Christine VIAL")).toBe(true);
  });

  it("ignores titles and company forms", () => {
    expect(significantNameWords("Madame Christine VIAL")).toEqual(["CHRISTINE", "VIAL"]);
    expect(significantNameWords("SCI DU CLOS EXEMPLE")).toEqual(["CLOS", "EXEMPLE"]);
  });

  it("does not confuse a company with a person", () => {
    expect(isSamePerson("SOCIETE ARDENNAISE DE RENOVATION ET D OUVRAGES - S.A.R.O.", "Christine Ginette VIAL")).toBe(false);
  });

  it("rejects two people sharing only a surname", () => {
    // A single shared word is not enough when both names have a first name.
    expect(isSamePerson("Jean MARTIN", "Sophie MARTIN")).toBe(false);
    // But « MARTIN » alone, against « Jean MARTIN », matches.
    expect(isSamePerson("MARTIN", "Jean MARTIN")).toBe(true);
  });
});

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

  it("stays silent when the deed agrees with the documents", () => {
    const v = crossCheckOwner(["Christine VIAL"], EVIDENCE_6381);
    expect(v.desaccord).toBe(false);
    expect(v.alerte).toBeNull();
    expect(v.consensus).toContain("VIAL");
  });

  it("accepts an SCI owner when the documents are in its name", () => {
    // A company can perfectly well be the owner: what triggers the alert is not
    // the kind of holder, it is the DISAGREEMENT between documents.
    const v = crossCheckOwner(
      ["SCI DU CLOS EXEMPLE"],
      [
        { nom: "SCI DU CLOS EXEMPLE", source: "le RIB", poids: OWNER_EVIDENCE_WEIGHTS.rib },
        { nom: "SCI DU CLOS EXEMPLE", source: "l'avis de taxe foncière", poids: OWNER_EVIDENCE_WEIGHTS.taxe },
      ]
    );
    expect(v.desaccord).toBe(false);
    expect(v.alerte).toBeNull();
  });

  it("weighs the tax record more than bank details", () => {
    // A child may pay from their account: bank details do not prove ownership.
    const v = crossCheckOwner(
      ["Lucas DUPONT"],
      [
        { nom: "Lucas DUPONT", source: "la fiche des impôts", poids: OWNER_EVIDENCE_WEIGHTS.ficheBien },
        { nom: "Léa DUPONT", source: "le RIB", poids: OWNER_EVIDENCE_WEIGHTS.rib },
      ]
    );
    expect(v.desaccord).toBe(false);
    expect(v.consensus).toBe("Lucas DUPONT");
    expect(v.divergents.map((d) => d.source)).toEqual(["le RIB"]);
  });

  it("says nothing when no other document names anyone", () => {
    // Without a point of comparison there is no verdict to give, and above all
    // no alert that would worry anyone for nothing.
    const v = crossCheckOwner(["Christine VIAL"], []);
    expect(v.desaccord).toBe(false);
    expect(v.alerte).toBeNull();
    expect(v.consensus).toBeNull();
  });

  it("does not judge a silent deed", () => {
    // The deed gave no holder: we will not accuse it of contradicting the
    // documents.
    const v = crossCheckOwner([], EVIDENCE_6381);
    expect(v.desaccord).toBe(false);
    expect(v.consensus).toContain("VIAL");
  });
});
