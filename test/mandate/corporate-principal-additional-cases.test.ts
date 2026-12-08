import { describe, it, expect } from "vitest";
import type { ExtractedKbis } from "../../src/documents/extracted-document-types";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";
import {
  deedQuoteNamesCompany,
  corporatePrincipalKey,
  registryCourtFromDeedQuote,
  companyRegistrationLabel,
  sameCorporatePrincipalKey,
  sameCompanyName,
  companySigningRepresentative,
  corporatePrincipalOfDeedHolder,
  corporatePrincipalFromKbisAndDeed,
  corporatePrincipalIfKbisNamesIt,
} from "../../src/mandate/corporate-principal";

/**
 * FILE 6455: THE OWNER IS AN SCI, AND THE SCREEN ASKED FOR ITS BIRTH NAME.
 *
 * The agency's order, 04/09/2026: adapt this block, show the SIRET, the manager,
 * the court, the registered office, in short the Kbis details; then "of course
 * the ID must be the manager's" and "the manager is named in the Kbis".
 *
 * THE SHAPES BELOW ARE THOSE OF THE REAL FILE, taken on 04/09/2026 from the
 * server's stored readings, without re-reading or paying again; every value in
 * them is fictitious. Invented shapes would have been handier and proven
 * nothing.
 */

const KBIS_6455 = {
  raisonSociale: "GAMMA IMMOBILIER",
  siren: "111111118",
  formeJuridique: "Société civile immobilière",
  capital: "3 000,00 Euros",
  siege: "18 Rue des Lilas 38500 Voiron",
  dateExtrait: "2021-11-15",
  representants: [
    { nom: "NOVAK Erik", qualite: "Gérant - Associé indéfiniment responsable" },
    { nom: "GARNIER Paul", qualite: "Associé indéfiniment responsable" },
    { nom: "GARNIER CLAIRE", qualite: "Associé indéfiniment responsable" },
    { nom: "MOREL Anne Sophie", qualite: "Associé indéfiniment responsable" },
    { nom: "GARNIER Hugo", qualite: "Associé indéfiniment responsable" },
  ],
};

/** What the 6455 deed says about the SCI, word for word. */
const HOLDER_6455 = {
  raisonSociale: "GAMMA IMMOBILIER",
  siret: "111111118",
  adresseSiege: "VOIRON (38500), 18 rue des Lilas",
  capital: "1.000.00 €",
};

function registryWithKbis(kbis: Record<string, unknown>) {
  return registerDocumentReading(
    {},
    {
      documentId: "app_folder.6455.kbis",
      libelleGed: "Kbis",
      nomFichier: "kbis_GAMMA_IMMOBILIER_0a1b2.pdf",
      nature: "kbis",
      champs: { typeReel: "kbis", kbis },
      luLe: "2026-09-04T18:00:00.000Z",
    }
  );
}

const line = (s: ReturnType<typeof corporatePrincipalFromKbisAndDeed>, key: string) => s!.lignes.find((l) => l.cle === key)!;

/**
 * TWO COMPANIES IN THE DEED, ONE KBIS: WHAT CAN BE LENT AND WHAT CANNOT (tenth
 * and eleventh rounds, 16/09/2026).
 *
 * THE COMPANIES IN THIS PART ARE INVENTED, numbers included: these are file
 * SHAPES under test, not a real file. The numbers pass their Luhn check,
 * otherwise the registration check would reject them before the rule under
 * test is reached.
 */

const KBIS_ALPHA = {
  raisonSociale: "ALPHA PATRIMOINE",
  siren: "123456782",
  formeJuridique: "Société civile immobilière",
  capital: "1 000,00 Euros",
  siege: "12 place des Tilleuls 73100 Aix-les-Bains",
  dateExtrait: "2026-01-15",
  representants: [
    { nom: "MARTIN Claire", qualite: "Gérante" },
    { nom: "BERNARD Luc", qualite: "Associé indéfiniment responsable" },
  ],
} satisfies ExtractedKbis;

const KBIS_BETA = {
  raisonSociale: "BETA FONCIERE",
  siren: "900000001",
  formeJuridique: "Société à responsabilité limitée",
  capital: "5 000,00 Euros",
  siege: "3 allée des Sorbiers 73100 Aix-les-Bains",
  dateExtrait: "2026-02-02",
  representants: [{ nom: "DURAND Paul", qualite: "Gérant" }],
} satisfies ExtractedKbis;

/** The deed's acquisition sentence: it names ONLY ALPHA, and its registry court is not its office town. */
const QUOTE_ALPHA =
  "La Société dénommée ALPHA PATRIMOINE, Société civile immobilière au capital de 1.000,00 €, " +
  "dont le siège est à AIX-LES-BAINS (73100), 12 place des Tilleuls, identifiée au SIREN sous le " +
  "numéro 123456782 et immatriculée au Registre du Commerce et des Sociétés de CHAMBERY.";

function kbisRegistry(extracts: Array<{ kbis: Record<string, unknown>; nomFichier?: string }>) {
  let registry: DocumentReadingRegistry = {};
  extracts.forEach((extract, rank) => {
    registry = registerDocumentReading(registry, {
      documentId: `app_folder.9100.kbis.${rank}`,
      libelleGed: "Kbis",
      nomFichier: extract.nomFichier ?? `kbis_${rank}.pdf`,
      nature: "kbis",
      champs: { typeReel: "kbis", kbis: extract.kbis },
      luLe: "2026-09-16T09:00:00.000Z",
    });
  });
  return registry;
}

describe("which company the file's Kbis belongs to", () => {
  it("one company in the deed: the file's Kbis is hers, even spelled differently", () => {
    // Neither the number (the deed has none) nor the name match the two
    // spellings. Dropping the document anyway would lose a paid reading.
    const s = corporatePrincipalFromKbisAndDeed(kbisRegistry([{ kbis: KBIS_ALPHA }]), { raisonSociale: "LES JARDINS D'ALPHA" })!;
    expect(s.kbis?.documentId).toBe("app_folder.9100.kbis.0");
    expect(line(s, "denomination").valeur).toBe("ALPHA PATRIMOINE");
    expect(line(s, "denomination").ecart).toContain("LES JARDINS D'ALPHA");
  });

  it("two companies in the deed: a Kbis matched by neither number nor name is not lent", () => {
    // The tenth round incident: with two corporate principals and one read
    // Kbis, the second went to the notary with the FIRST one's name, number and
    // manager.
    const s = corporatePrincipalFromKbisAndDeed(
      kbisRegistry([{ kbis: KBIS_ALPHA }]),
      { raisonSociale: "BETA FONCIERE" },
      { societesDansLActe: 2 }
    )!;
    expect(s.kbis).toBeNull();
    expect(s.gerant).toBeNull();
    expect(s.representants).toEqual([]);
    expect(line(s, "denomination").valeur).toBe("BETA FONCIERE");
    expect(s.reserve).toContain("ALPHA PATRIMOINE");
    expect(s.reserve).toContain("BETA FONCIERE");
    expect(s.reserve).toContain("ni le greffe");
  });

  it("another company's Kbis is named by its file when its name was not read", () => {
    const registry = kbisRegistry([{ kbis: { siren: "900000001", representants: [] }, nomFichier: "kbis_autre_societe.pdf" }]);
    const s = corporatePrincipalFromKbisAndDeed(
      registry,
      { raisonSociale: "ALPHA PATRIMOINE", siret: "123456782" },
      { societesDansLActe: 2 }
    )!;
    expect(s.kbis).toBeNull();
    expect(s.reserve).toContain("kbis_autre_societe.pdf");
  });

  it("a document filed as Kbis but not read is not one", () => {
    // The document is in the file, the reading returned nothing: no extract is
    // made up from an empty document.
    const registry = registerDocumentReading(
      {},
      {
        documentId: "app_folder.9100.kbis.nonlue",
        libelleGed: "Kbis",
        nomFichier: "kbis_alpha_patrimoine.pdf",
        nature: "kbis",
        champs: { typeReel: "kbis" },
        luLe: "2026-09-16T09:00:00.000Z",
      }
    );
    const s = corporatePrincipalFromKbisAndDeed(registry, { raisonSociale: "ALPHA PATRIMOINE" })!;
    expect(s.kbis).toBeNull();
    expect(s.reserve).toContain("n'a pas été lu");
  });

  it("a Kbis whose name was not read leaves the name empty, and says so", () => {
    const registry = kbisRegistry([{ kbis: { ...KBIS_ALPHA, raisonSociale: undefined } }]);
    const s = corporatePrincipalFromKbisAndDeed(registry, {})!;
    expect(s.nom).toBe("");
    expect(line(s, "denomination").valeur).toBeNull();
    // Nothing to re-read here: the reading did ask for the name.
    expect(line(s, "denomination").aRelire).toBe(false);
    expect(s.reserve).toContain("dénomination");
    expect(s.gerant?.nom).toBe("MARTIN Claire");
  });
});

describe("the registration sentence names only one company", () => {
  it("it describes the company it writes, not its neighbour", () => {
    expect(deedQuoteNamesCompany(QUOTE_ALPHA, "ALPHA PATRIMOINE")).toBe(true);
    expect(deedQuoteNamesCompany(QUOTE_ALPHA, "SCI ALPHA PATRIMOINE")).toBe(true);
    expect(deedQuoteNamesCompany(QUOTE_ALPHA, "BETA FONCIERE")).toBe(false);
  });

  it("without a significant name, no sentence names anyone", () => {
    // "SCI" alone is not a name: a legal form designates no company, and
    // accepting it would lend the sentence to the first one around.
    expect(deedQuoteNamesCompany(QUOTE_ALPHA, "SCI")).toBe(false);
    expect(deedQuoteNamesCompany(QUOTE_ALPHA, null)).toBe(false);
    expect(deedQuoteNamesCompany(null, "ALPHA PATRIMOINE")).toBe(false);
  });

  it("two companies in the deed: the sentence's registry court goes only to the one it names", () => {
    // The eleventh round incident: the second company received on its legal
    // entity record the registry court read in the sentence describing the FIRST.
    const s = corporatePrincipalFromKbisAndDeed(
      kbisRegistry([{ kbis: KBIS_BETA }]),
      { raisonSociale: "BETA FONCIERE", citationAcquereur: QUOTE_ALPHA },
      { societesDansLActe: 2 }
    )!;
    expect(line(s, "greffe").valeur).toBeNull();
    expect(line(s, "greffe").aRelire).toBe(true);
    expect(s.gerant?.nom).toBe("DURAND Paul");
  });

  it("and it serves her when the deed did not return her name, the number having matched the Kbis", () => {
    const s = corporatePrincipalFromKbisAndDeed(
      kbisRegistry([{ kbis: KBIS_ALPHA }, { kbis: KBIS_BETA }]),
      { siret: "123456782", citationAcquereur: QUOTE_ALPHA },
      { societesDansLActe: 2 }
    )!;
    expect(s.nom).toBe("ALPHA PATRIMOINE");
    expect(line(s, "greffe").valeur).toBe("CHAMBERY");
    expect(line(s, "greffe").origine).toBe("l'acte");
  });

  it("a registry court read on both sides, spelled differently, is not a discrepancy", () => {
    // "Chambéry" on the Kbis and "CHAMBERY" in the deed are the same court:
    // words are compared, accents removed, never raw strings.
    const s = corporatePrincipalFromKbisAndDeed(kbisRegistry([{ kbis: { ...KBIS_ALPHA, greffe: "Chambéry" } }]), {
      raisonSociale: "ALPHA PATRIMOINE",
      citationAcquereur: QUOTE_ALPHA,
    })!;
    expect(line(s, "greffe").valeur).toBe("Chambéry");
    expect(line(s, "greffe").origine).toBe("le Kbis et l'acte");
    expect(line(s, "greffe").ecart).toBeNull();
  });
});

describe("what is really missing, said without jargon", () => {
  it("without a Kbis, what the deed already carries is not requested", () => {
    // The registry court and the capital are in the deed sentence: saying
    // neither is known would send people looking for something already paid.
    const s = corporatePrincipalFromKbisAndDeed(
      {},
      {
        raisonSociale: "ALPHA PATRIMOINE",
        siret: "123456782",
        capital: "1.000,00 €",
        citationAcquereur: QUOTE_ALPHA,
      }
    )!;
    expect(line(s, "greffe").valeur).toBe("CHAMBERY");
    expect(s.reserve).toContain("le nom du gérant qui signera n'est pas connu");
    expect(s.reserve).not.toContain("ni le greffe");
    expect(s.reserve).not.toContain("capital");
  });

  it("a field absent from the document is opened, not re-read", () => {
    // The registry court and number are there: the reading was complete. What
    // is missing is missing IN the document, and a re-read would not return it.
    const kbis = {
      raisonSociale: "ALPHA PATRIMOINE",
      siren: "123456782",
      siret: "12345678200010",
      greffe: "CHAMBERY",
      formeJuridique: null,
      capital: null,
      siege: null,
      dateExtrait: "2026-01-15",
      representants: [{ nom: "MARTIN Claire", qualite: "Gérante" }],
    } satisfies ExtractedKbis;
    const s = corporatePrincipalFromKbisAndDeed(kbisRegistry([{ kbis }]), { raisonSociale: "ALPHA PATRIMOINE" })!;
    expect(line(s, "immatriculation").valeur).toBe("SIRET 123 456 782 00010");
    expect(s.reserve).toContain("capital social");
    expect(s.reserve).toContain("Ouvrez la pièce");
    expect(s.reserve).not.toContain("relecture");
  });

  it("a representative whose role was not read does not sign", () => {
    const registry = kbisRegistry([{ kbis: { ...KBIS_ALPHA, representants: [{ nom: "DURAND Paul" }] } }]);
    const s = corporatePrincipalFromKbisAndDeed(registry, { raisonSociale: "ALPHA PATRIMOINE" })!;
    expect(s.gerant).toBeNull();
    // One person on the Kbis: the sentence is singular, and it points to the
    // document rather than naming a random signatory.
    expect(line(s, "representant").ecart).toContain("1 personne,");
    expect(line(s, "representant").ecart).not.toContain("personnes");
  });
});

describe("do two spellings designate the same company", () => {
  it("the legal form does not count in the comparison", () => {
    expect(sameCompanyName("SCI ALPHA PATRIMOINE", "ALPHA PATRIMOINE")).toBe(true);
    expect(sameCompanyName("ALPHA PATRIMOINE", "BETA FONCIERE")).toBe(false);
  });

  it("a missing spelling matches nothing", () => {
    expect(sameCompanyName(null, "ALPHA PATRIMOINE")).toBe(false);
    expect(sameCompanyName("ALPHA PATRIMOINE", undefined)).toBe(false);
    expect(sameCompanyName("", "ALPHA PATRIMOINE")).toBe(false);
  });

  it("a legal form alone designates no company", () => {
    // Without this refusal, 'SCI' would match every SCI in the file.
    expect(sameCompanyName("SCI", "SCI ALPHA PATRIMOINE")).toBe(false);
    expect(sameCompanyName("ALPHA PATRIMOINE", "SARL")).toBe(false);
  });

  it("a Kbis without a name names nobody", () => {
    const registry = kbisRegistry([{ kbis: { ...KBIS_ALPHA, raisonSociale: undefined } }]);
    expect(corporatePrincipalIfKbisNamesIt(registry, "ALPHA PATRIMOINE")).toBeNull();
  });
});

/**
 * THE KEY OF A COMPANY RECORD, NEVER ITS RANK IN THE DEED (tenth round): the
 * send memory held one id, overwritten for each company, and the first was
 * put back on the last one's record.
 */
describe("the stable key of a company record", () => {
  it("it is the SIREN and the name, legal forms removed", () => {
    const s = corporatePrincipalFromKbisAndDeed(kbisRegistry([{ kbis: KBIS_ALPHA }]), { raisonSociale: "SCI ALPHA PATRIMOINE" })!;
    expect(corporatePrincipalKey(s)).toBe("123456782|ALPHA PATRIMOINE");
  });

  it("without a readable number, the name holds the key alone", () => {
    const s = corporatePrincipalFromKbisAndDeed({}, { raisonSociale: "SCI BETA FONCIERE" })!;
    expect(corporatePrincipalKey(s)).toBe("|BETA FONCIERE");
  });

  it("the SIREN decides when both keys carry it", () => {
    expect(sameCorporatePrincipalKey("123456782|ALPHA PATRIMOINE", "123456782|ALPHA")).toBe(true);
    expect(sameCorporatePrincipalKey("123456782|ALPHA PATRIMOINE", "900000001|ALPHA PATRIMOINE")).toBe(false);
  });

  it("a send without a Kbis lacks the number: the name joins them", () => {
    expect(sameCorporatePrincipalKey("|ALPHA PATRIMOINE", "123456782|ALPHA PATRIMOINE")).toBe(true);
    expect(sameCorporatePrincipalKey("|ALPHA PATRIMOINE", "|BETA FONCIERE")).toBe(false);
  });

  it("two keys with nothing to compare do not designate the same company", () => {
    expect(sameCorporatePrincipalKey("|", "|")).toBe(false);
  });

  it("a key reduced to its number is still matched by it", () => {
    expect(sameCorporatePrincipalKey("123456782", "123456782|ALPHA PATRIMOINE")).toBe(true);
    expect(sameCorporatePrincipalKey("123456782|ALPHA PATRIMOINE", "123456782")).toBe(true);
  });
});

describe("a holder's company, from an already read Kbis", () => {
  it("it is the same reader as on screen: discrepancy and manager included", () => {
    // The send service has no document registry: it receives the Kbis merged
    // into the send body, and must describe the company by the SAME rule,
    // otherwise the notary record and the screen would diverge.
    const s = corporatePrincipalOfDeedHolder(KBIS_ALPHA, { raisonSociale: "ALPHA PATRIMOINE", capital: "500,00 €" })!;
    expect(s.gerant?.nom).toBe("MARTIN Claire");
    expect(s.kbis?.documentId).toBe("kbis-envoi");
    expect(line(s, "capital").valeur).toBe("1 000,00 Euros");
    expect(line(s, "capital").ecart).toContain("500,00 €");
  });

  it("without a Kbis in the send body, the caveat says so instead of staying silent", () => {
    const s = corporatePrincipalOfDeedHolder(null, { raisonSociale: "ALPHA PATRIMOINE" })!;
    expect(s.kbis).toBeNull();
    expect(s.gerant).toBeNull();
    expect(s.reserve).toContain("n'a pas été lu");
  });

  it("two companies in the deed: the single Kbis is not assigned without number or name", () => {
    const s = corporatePrincipalOfDeedHolder(KBIS_ALPHA, { raisonSociale: "BETA FONCIERE" }, { societesDansLActe: 2 })!;
    expect(s.kbis).toBeNull();
    expect(s.reserve).toContain("ALPHA PATRIMOINE");
  });
});
