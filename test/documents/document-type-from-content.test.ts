/**
 * THE TEST SUITE OF MR CHEN'S PASSPORT, file 6836.
 *
 * ⚠⚠ THIS SUITE HOLDS A REAL FAILURE, NOT A TEXTBOOK CASE. The fields below
 * follow the reading kept on the server (read on 27/08/2026), with fictitious
 * values: a Chinese passport read perfectly, filed as « autre ».
 *
 * It ALSO freezes the opposite, and that is the half that matters: a notarial
 * deed copying the seller's civil status must NOT become an identity
 * document. A safeguard that creates the opposite error is worthless.
 */
import { describe, expect, it } from "vitest";
import {
  typeCorrectionNotice,
  carriesIdentityDocument,
  carriesPropertyTaxIdentifier,
  documentTypeCorrectedByContent,
  documentTypesCarriedByContent,
} from "../../src/documents/document-type-from-content.js";

/** The reading of 6836, field by field, with fictitious values. */
const CHEN_PASSPORT = {
  typeReel: "autre",
  cni: {
    typeDocument: "passeport",
    nom: "CHEN, HAO",
    prenoms: "HAO",
    nomNaissance: null,
    dateNaissance: "1984-03-17",
    lieuNaissance: "NANJING",
    sexe: "M",
    nationalite: "CHINESE",
    paysEmetteur: "CHN",
    numeroDocument: "EJ1234567",
    dateDelivrance: "2021-05-13",
    dateExpiration: "2031-05-12",
    autoriteDelivrance: "NATIONAL IMMIGRATION ADMINISTRATION",
    adresse: null,
    mrz: "POCHNCHEN<<HAO<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\nEJ1234567 3CHN8403179M310512 4XQCVFUD<<<<K752",
  },
};

describe("the passport read but misfiled", () => {
  it("corrects Mr CHEN's passport of 6836 to « cni »", () => {
    expect(documentTypeCorrectedByContent(CHEN_PASSPORT, "autre")).toBe("cni");
  });

  it("recognises it by its machine-readable zone, even with nothing else", () => {
    expect(carriesIdentityDocument({ cni: { mrz: "P<FRAMARTIN<<PAUL<<<<<<<<<<<<<<" } })).toBe(true);
  });

  it("recognises it by the number with its issuing country, without a zone", () => {
    expect(
      carriesIdentityDocument({
        cni: { typeDocument: "passeport", numeroDocument: "EJ1234567", paysEmetteur: "CHN" },
      })
    ).toBe(true);
  });

  it("tells the property manager what was corrected and why", () => {
    const m = typeCorrectionNotice("cni");
    expect(m).toContain("classée « autre »");
    expect(m).toContain("bande optique");
  });
});

describe("what the safeguard refuses to do", () => {
  it("does NOT turn into an ID card a deed copying the seller's civil status", () => {
    const deed = {
      cni: {
        nom: "PELLAN",
        prenoms: "Benjamin",
        dateNaissance: "1971-06-23",
        lieuNaissance: "DIJON",
        numeroDocument: null,
        mrz: null,
      },
    };
    expect(carriesIdentityDocument(deed)).toBe(false);
    expect(documentTypeCorrectedByContent(deed, "autre")).toBeNull();
  });

  it("touches NOTHING when the reading already settled a type", () => {
    expect(documentTypeCorrectedByContent(CHEN_PASSPORT, "acte")).toBeNull();
    expect(documentTypeCorrectedByContent(CHEN_PASSPORT, "pno")).toBeNull();
  });

  it("never returns « autre »: either a proven type, or nothing", () => {
    expect(documentTypeCorrectedByContent({}, "autre")).toBeNull();
    expect(documentTypeCorrectedByContent({ cni: null }, "autre")).toBeNull();
    expect(documentTypeCorrectedByContent({ cni: {} }, "autre")).toBeNull();
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE FALSE POSITIVE MY FIRST VERSION PRODUCED, FROZEN HERE FOR GOOD.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Replayed on the readings of the portfolio before going live, it
 * corrected to « kbis » the pre-contractual information document the AGENCY
 * hands to the principal (6312). The fields below are those of its kept
 * reading, with fictitious values.
 *
 * ⚠ IT WAS NOT JUST ONE MORE MISFILED DOCUMENT: that fake Kbis would have
 * entered the expected-names check, and the agency's company name as well as « Didier
 * FONTANIER » would have become plausible OWNER names. The safeguard would
 * have poisoned the check it serves.
 */
describe("the agency's pre-contractual document is not a Kbis", () => {
  const BEE_PRECONTRACTUAL = {
    typeReel: "autre",
    descriptionSiAutre: "Mandat de gestion immobilière et fiche d'informations précontractuelles établie par la SAS AGENCE B",
    kbis: {
      raisonSociale: "AGENCE B",
      formeJuridique: "SAS",
      capital: "8 000€",
      siren: "987654321",
      siege: "1 rue des Lilas - 99000 Exempleville",
      representants: [{ nom: "Didier FONTANIER", qualite: "Président" }],
    },
  };

  it("stays « autre » despite a nine-digit SIREN and a company name", () => {
    expect(documentTypeCorrectedByContent(BEE_PRECONTRACTUAL, "autre")).toBeNull();
  });

  it("an IBAN corrects nothing either: it travels from one document to another", () => {
    // An insurance certificate carries the IBAN of the premium direct debit.
    expect(
      documentTypeCorrectedByContent(
        { rib: { iban: "FR7630004000031234567890143", titulaire: "M. Jean-Baptiste FAURE" } },
        "autre"
      )
    ).toBeNull();
  });

  it("only identity gets corrected: it is the only proof that does not travel", () => {
    expect(documentTypeCorrectedByContent(CHEN_PASSPORT, "autre")).toBe("cni");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE TAX RECORD OF 6587, READ CORRECTLY AND FILED AS « AUTRE » (11/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, in front of the checkbox « Numéro fiscal : ABSENT »: « ici
 * tu dis pas de pièce, mais oui il y a la pièce ». The reading of
 * `e7d41_Identifiantfiscal.pdf` carried everything, under `typeReel: "autre"`.
 * Fields as in the reading kept on the server, with fictitious values.
 */
describe("⚠⚠ a property tax identifier proves the tax record", () => {
  const RECORD_6587 = {
    typeReel: "autre",
    descriptionSiAutre:
      "Déclaration d'occupation et de loyer auprès des finances publiques (impots.gouv.fr), " +
      "déclaration de propriétaire d'un bien vacant sans locataire ni loyer versé",
    ficheBien: {
      adresse: "4 chemin des Prés, Saint-Exemple",
      surface: 41,
      natureLocal: "Maison",
      numeroFiscalLocal: "990123456789",
      numeroFiscalTitulaire: "1234567890123",
      titulaire: "HUGO GILBERT FERNAND BRUNET",
      natureDroit: "Propriétaire",
    },
  };

  it("⚠⚠ THE REAL CASE: the occupancy declaration becomes the property record", () => {
    expect(carriesPropertyTaxIdentifier(RECORD_6587)).toBe(true);
    expect(documentTypeCorrectedByContent(RECORD_6587, "autre")).toBe("ficheBien");
  });

  it("⚠ exactly twelve digits: a truncated or invented number proves nothing", () => {
    expect(carriesPropertyTaxIdentifier({ ficheBien: { numeroFiscalLocal: "9901234567" } })).toBe(false);
    expect(carriesPropertyTaxIdentifier({ ficheBien: { numeroFiscalLocal: "ABC" } })).toBe(false);
    expect(carriesPropertyTaxIdentifier({ ficheBien: { numeroFiscalLocal: null } })).toBe(false);
    expect(carriesPropertyTaxIdentifier({ ficheBien: {} })).toBe(false);
    expect(carriesPropertyTaxIdentifier({})).toBe(false);
  });

  it("⚠ the spaces of a number printed in groups do not disqualify it", () => {
    expect(carriesPropertyTaxIdentifier({ ficheBien: { numeroFiscalLocal: "9901 2345 6789" } })).toBe(true);
  });

  it("⚠ the HOLDER's thirteen-digit tax number is not enough on its own", () => {
    // It travels: it is on the income tax notice, on the property tax...
    // Only the UNIT number designates the property.
    expect(carriesPropertyTaxIdentifier({ ficheBien: { numeroFiscalTitulaire: "1234567890123" } })).toBe(false);
  });

  it("⚠ an already announced type is not corrected, even with a tax number", () => {
    // The property tax notice sometimes carries the unit number: it stays « taxe ».
    expect(documentTypeCorrectedByContent({ ...RECORD_6587, typeReel: "taxe" }, "taxe")).toBeNull();
  });

  it("⚠ and the correction notice says what proved it", () => {
    const m = typeCorrectionNotice("ficheBien");
    expect(m).toContain("fiche fiscale du bien");
    expect(m).toContain("douze chiffres");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ ALL TYPES AT ONCE, AND THE FALSE POSITIVE THE MEASUREMENT CAUGHT.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's reproach, 11/09/2026: « pour la 100ème fois arrête de lire les
 * titres, lis les pièces ». I was fixing type by type. The proofs now hold
 * for every type, and they were replayed on the « autre » readings of the
 * portfolio BEFORE shipping: two corrected (the passport of 6836, the tax
 * record of 6587), none ambiguous, and ONE false positive, removed.
 */
describe("⚠⚠ the content says the type, for every type", () => {
  it("⚠⚠ THE FALSE POSITIVE OF 6141: a condition report INVOICE is not a condition report", () => {
    // Reading from the server, with fictitious values: an inventory company's invoice,
    // filed as « autre », with a filled edl block because it TALKS ABOUT a condition report.
    const invoice = {
      typeReel: "autre",
      descriptionSiAutre: "Facture de prestation d'état des lieux réalisée par EDL Exemple pour le logement locatif",
      edl: { date: "2026-06-15", sens: "sortie", locataires: ["VERSTRAETE Manon"] },
    };
    // The « edl » proof exists but is NOT among the retained proofs: it would
    // produce this false positive, measured on the portfolio.
    expect(documentTypeCorrectedByContent(invoice, "autre")).toBeNull();
  });

  it("a property tax notice with an amount and its year is corrected", () => {
    expect(
      documentTypeCorrectedByContent(
        { taxe: { anneeAvis: 2025, montantTotal: 1185, nomRedevable: "BRUNET", proprietes: [] } },
        "autre"
      )
    ).toBe("taxe");
  });

  it("⚠ a property tax without amount or year proves nothing", () => {
    expect(documentTypeCorrectedByContent({ taxe: { nomRedevable: "BRUNET", proprietes: [] } }, "autre")).toBeNull();
  });

  it("an insurance certificate: contract number, insurer and period", () => {
    expect(
      documentTypeCorrectedByContent(
        { pno: { numeroContrat: "PNO-123456", assureur: "ASSUREUR EXEMPLE", dateDebut: "2026-01-01" } },
        "autre"
      )
    ).toBe("pno");
  });

  it("⚠ bank details require all FOUR marks: the IBAN alone travels", () => {
    expect(documentTypeCorrectedByContent({ rib: { iban: "FR7630004000031234567890143" } }, "autre")).toBeNull();
    expect(
      documentTypeCorrectedByContent(
        {
          rib: {
            iban: "FR76 3000 4000 0312 3456 7890 143",
            bic: "EXMPFRPP",
            titulaire: "Hugo BRUNET",
            banque: "Banque Exemple",
          },
        },
        "autre"
      )
    ).toBe("rib");
  });

  it("a charges statement: lines AND the managing agent, and not a call for funds", () => {
    const statement = {
      charges: {
        typeDocument: "decompte_charges",
        lignes: [{ label: "CHARGES COMMUNES", mensuel: 21.4 }],
        syndic: { nom: "SYNDIC EXEMPLE" },
      },
    };
    expect(documentTypeCorrectedByContent(statement, "autre")).toBe("charges");
    expect(
      documentTypeCorrectedByContent({ charges: { ...statement.charges, typeDocument: "appel_de_fonds" } }, "autre")
    ).toBeNull();
  });

  it("a lease: tenants, a rent, and a date or a deposit", () => {
    expect(
      documentTypeCorrectedByContent(
        { bail: { locataires: [{ nom: "BOUVET" }], loyerMensuel: 612, dateSignature: "2024-02-12" } },
        "autre"
      )
    ).toBe("bail");
  });

  it("a diagnostics file: a dated report, or a classified DPE", () => {
    expect(
      documentTypeCorrectedByContent(
        { diagnostics: { diagnosticsPresents: [{ type: "dpe", dateRealisation: "2026-03-18" }] } },
        "autre"
      )
    ).toBe("diagnostic");
    expect(
      documentTypeCorrectedByContent({ diagnostics: { diagnosticsPresents: [], dpe: { classeEnergie: "D" } } }, "autre")
    ).toBe("diagnostic");
  });

  it("a deed: holders AND a notarial mark", () => {
    expect(documentTypeCorrectedByContent({ acte: { detenteurs: [{ nom: "BRUNET" }], notaire: "Me DUPONT" } }, "autre")).toBe(
      "acte"
    );
    // Holders alone: a lease or a Kbis name some too.
    expect(documentTypeCorrectedByContent({ acte: { detenteurs: [{ nom: "BRUNET" }] } }, "autre")).toBeNull();
  });

  it("⚠⚠ the phantom Kbis of 6312 stays set aside: a SIREN without a registry proves nothing", () => {
    const beePrecontractual = {
      kbis: {
        raisonSociale: "AGENCE B",
        formeJuridique: "SAS",
        siren: "987654321",
        siege: "1 rue des Lilas - 99000 Exempleville",
        representants: [{ nom: "Didier FONTANIER", qualite: "Président" }],
      },
    };
    expect(documentTypeCorrectedByContent(beePrecontractual, "autre")).toBeNull();
    expect(
      documentTypeCorrectedByContent(
        { kbis: { raisonSociale: "SCI EXEMPLE", siren: "123456789", greffe: "Exempleville" } },
        "autre"
      )
    ).toBe("kbis");
  });

  it("⚠⚠ two proofs together: no correction, we do not decide at random", () => {
    const both = {
      rib: {
        iban: "FR7630004000031234567890143",
        bic: "EXMPFRPP",
        titulaire: "Hugo BRUNET",
        banque: "Banque Exemple",
      },
      pno: { numeroContrat: "P1", assureur: "ASSUREUR EXEMPLE", dateDebut: "2026-01-01" },
    };
    expect(documentTypeCorrectedByContent(both, "autre")).toBeNull();
    expect(documentTypesCarriedByContent(both).sort()).toEqual(["pno", "rib"]);
  });

  it("⚠ each retained type has its notice for the screen", () => {
    for (const t of ["taxe", "pno", "rib", "charges", "bail", "diagnostic", "acte", "kbis"] as const) {
      const m = typeCorrectionNotice(t);
      expect(m).toContain("classée « autre »");
      expect(m).not.toContain("undefined");
    }
  });
});
