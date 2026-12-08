import { describe, expect, it } from "vitest";
import { registerDocumentReading } from "../../src/documents/document-reading-registry";
import {
  registryCourtFromDeedQuote,
  companyRegistrationLabel,
  companySigningRepresentative,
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

describe("a corporate owner's identity", () => {
  it("it is identified by its registration, not by civil status", () => {
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(KBIS_6455), HOLDER_6455)!;
    expect(s.nom).toBe("GAMMA IMMOBILIER");
    expect(line(s, "forme").valeur).toBe("Société civile immobilière");
    expect(line(s, "immatriculation").valeur).toBe("SIREN 111 111 118");
    expect(line(s, "siege").valeur).toBe("18 Rue des Lilas 38500 Voiron");
  });

  it("a nine-digit number is a SIREN, never a SIRET", () => {
    // The deed stores 111111118 in a field named "siret": calling it SIRET
    // would send people looking for five digits found in no document.
    expect(companyRegistrationLabel("111111118")).toBe("SIREN 111 111 118");
    expect(companyRegistrationLabel("11111111800019")).toBe("SIRET 111 111 118 00019");
  });

  it("the manager is the one who SIGNS, not the first in the list", () => {
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(KBIS_6455), HOLDER_6455)!;
    // Five people on the Kbis, one manager: a partner does not bind the
    // company, and sending them the mandate would have nobody valid sign it.
    expect(s.gerant?.nom).toBe("NOVAK Erik");
    expect(s.representants).toHaveLength(5);
    expect(line(s, "representant").valeur).toContain("NOVAK Erik");
  });

  it("no manager among the representatives: say so instead of picking one", () => {
    const withoutManager = { ...KBIS_6455, representants: KBIS_6455.representants.slice(1) };
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(withoutManager), HOLDER_6455)!;
    expect(s.gerant).toBeNull();
    expect(line(s, "representant").ecart).toContain("aucune n'y porte la qualité de gérant");
  });

  it("capital differs between deed and Kbis: the Kbis wins, and we SAY so", () => {
    // Measured on the real file: one capital in the deed, a higher one on the
    // Kbis. Neither is wrong: the capital was raised after the sale. The Kbis
    // describes today's company.
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(KBIS_6455), HOLDER_6455)!;
    const capital = line(s, "capital");
    expect(capital.valeur).toBe("3 000,00 Euros");
    expect(capital.origine).toBe("le Kbis");
    expect(capital.ecart).toContain("1.000.00 €");
  });

  it("a registered office written in two orders is NOT a discrepancy", () => {
    // "18 Rue des Lilas 38500 Voiron" and "VOIRON (38500), 18 rue des Lilas"
    // are the same address: flagging a gap here would cast doubt on a sound document.
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(KBIS_6455), HOLDER_6455)!;
    expect(line(s, "siege").ecart).toBeNull();
    expect(line(s, "siege").origine).toBe("le Kbis et l'acte");
  });

  it("every value carries its source", () => {
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(KBIS_6455), HOLDER_6455)!;
    expect(line(s, "immatriculation").origine).toBe("le Kbis et l'acte");
    expect(line(s, "forme").origine).toBe("le Kbis");
  });

  /**
   * "NOT REQUESTED AT READING" AND "ABSENT FROM THE DOCUMENT" ARE NOT FIXED THE
   * SAME WAY. The first is fixed by re-reading the document we have; the second
   * requires asking the landlord. Confusing them sends people looking for
   * information already in the drawer.
   */
  it("a Kbis read BEFORE the registry court was requested is flagged for re-reading", () => {
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(KBIS_6455), HOLDER_6455)!;
    const registryCourt = line(s, "greffe");
    expect(registryCourt.valeur).toBeNull();
    expect(registryCourt.aRelire).toBe(true);
    expect(s.reserve).toContain("une relecture du Kbis");
  });

  it("the read registry court is shown, and nothing is left to re-read", () => {
    /**
     * THE SIRET IS MADE UP, AND THE TEST SAYS SO: the 6455 extract was read before
     * this field was requested, so it lacks it. Its NIC is chosen so the Luhn
     * check passes, otherwise the check would reject it, as it did on the first
     * draft with a NIC written from memory.
     */
    const withRegistryCourt = { ...KBIS_6455, greffe: "GRENOBLE", siret: "11111111800027" };
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(withRegistryCourt), HOLDER_6455)!;
    expect(line(s, "greffe").valeur).toBe("GRENOBLE");
    expect(line(s, "immatriculation").valeur).toBe("SIRET 111 111 118 00027");
    expect(s.reserve).toBeNull();
  });

  it("a number failing its checksum blames the READING, not the company", () => {
    const misread = { ...KBIS_6455, siren: "111111119" };
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(misread), { raisonSociale: "GAMMA IMMOBILIER" })!;
    const registration = line(s, "immatriculation");
    expect(registration.valeur).toBeNull();
    // The suggested action is to re-read, never to ask the landlord for a Kbis.
    expect(registration.aRelire).toBe(true);
  });

  it("without a read Kbis, say what is missing instead of returning an empty block", () => {
    const s = corporatePrincipalFromKbisAndDeed({}, HOLDER_6455)!;
    expect(s.nom).toBe("GAMMA IMMOBILIER");
    expect(s.gerant).toBeNull();
    expect(s.kbis).toBeNull();
    expect(s.reserve).toContain("n'a pas été lu");
    // What the deed carries stays displayed: it was paid for.
    expect(line(s, "immatriculation").valeur).toBe("SIREN 111 111 118");
    expect(line(s, "immatriculation").origine).toBe("l'acte");
  });

  it("neither company name nor Kbis: there is no company to describe", () => {
    expect(corporatePrincipalFromKbisAndDeed({}, {})).toBeNull();
  });

  it("'SCI GAMMA IMMOBILIER' and 'GAMMA IMMOBILIER' are the same company", () => {
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(KBIS_6455), {
      raisonSociale: "SCI GAMMA IMMOBILIER",
    })!;
    expect(s.kbis?.documentId).toBe("app_folder.6455.kbis");
    expect(line(s, "denomination").ecart).toBeNull();
  });
});

/**
 * THE REGISTRY COURT IS IN THE DEED, ALREADY PAID FOR.
 *
 * Measured on 6455 on 05/09/2026, in a stored reading. The screen said
 * "registry court not read, re-read the Kbis" while the deed sentence spelled
 * it out. Paying again for information we hold is the worst outcome.
 */
describe("the registry court read in the deed sentence", () => {
  const QUOTE_6455 =
    "La Société dénommée GAMMA IMMOBILIER, Société civile immobilière au capital de " +
    "1.000,00 €, dont le siège est à VOIRON (38500), 18 rue des Lilas, identifiée au " +
    "SIREN sous le numéro 111111118 et immatriculée au Registre du Commerce et des " +
    "Sociétés de GRENOBLE. A acquis à SAINT-MARCELLIN (ISERE) 38160 4 Rue des Acacias";

  it("it is taken from the deed when the Kbis did not return it", () => {
    const s = corporatePrincipalFromKbisAndDeed(registryWithKbis(KBIS_6455), {
      ...HOLDER_6455,
      citationAcquereur: QUOTE_6455,
    })!;
    const registryCourt = line(s, "greffe");
    expect(registryCourt.valeur).toBe("GRENOBLE");
    expect(registryCourt.origine).toBe("l'acte");
    // And no re-read is requested for what was just found.
    expect(s.reserve).toBeNull();
  });

  it("only the registration wording counts, never a random city", () => {
    // The registered office (VOIRON), the property town (SAINT-MARCELLIN) and the
    // registry court (GRENOBLE) are three cities in the SAME sentence:
    // picking one at random would write a wrong mandate.
    expect(registryCourtFromDeedQuote(QUOTE_6455)).toBe("GRENOBLE");
    expect(registryCourtFromDeedQuote("La société dont le siège est à VOIRON a acquis à SAINT-MARCELLIN")).toBeNull();
    expect(registryCourtFromDeedQuote(null)).toBeNull();
  });

  it("the short form 'RCS de' is recognized too", () => {
    expect(registryCourtFromDeedQuote("immatriculée au RCS de LYON sous le numéro 123")).toBe("LYON");
  });
});

describe("is a GP1 name a company?", () => {
  it("yes when a read Kbis of the file carries that name", () => {
    const s = corporatePrincipalIfKbisNamesIt(registryWithKbis(KBIS_6455), "GAMMA IMMOBILIER");
    expect(s?.gerant?.nom).toBe("NOVAK Erik");
  });

  it("no for an individual, even if the file has a Kbis", () => {
    // Without this check, the single-Kbis fallback would stick the SCI's
    // extract on the individual co-owner.
    expect(corporatePrincipalIfKbisNamesIt(registryWithKbis(KBIS_6455), "Marc DUPONT")).toBeNull();
  });

  it("no when no Kbis was read", () => {
    expect(corporatePrincipalIfKbisNamesIt({}, "GAMMA IMMOBILIER")).toBeNull();
  });
});

describe("who signs for the company", () => {
  it("the manager, the chair or the chief executive", () => {
    expect(companySigningRepresentative([{ nom: "A", qualite: "Président" }])?.nom).toBe("A");
    expect(companySigningRepresentative([{ nom: "B", qualite: "Directeur général" }])?.nom).toBe("B");
  });

  it("never a mere partner", () => {
    expect(companySigningRepresentative([{ nom: "C", qualite: "Associé indéfiniment responsable" }])).toBeNull();
  });
});
