/**
 * Geographic cross-check: tight market zone, rent control, rental permit.
 *
 * These three lines go as is to the landlord, then to the property manager.
 * The cases kept here are those the module names in its own comments: a
 * "tourist and tight" commune taken for a full tight market zone (it opens
 * neither the one-month notice nor relet rent control), a rental permit
 * ASSERTED although no national register exists, a commune covered only in
 * part, and a Corsican commune not found because its postcode starts with 20
 * and not with its department number.
 *
 * No file data: the property is made up, only the commune and the postcode
 * matter, and they are public references of the official zoning.
 */
import { describe, expect, it } from "vitest";
import type { TitleDeedExtraction } from "../../src/owner-file/owner-file-types";
import { tightMarketZoneCategory, geoChecks } from "../../src/geo/rental-regulation-zone-checks";

const PROPERTY = {
  typeTitre: "acte_complet",
  adresse: "8 rue des Trois Noyers",
  cp: "75012",
  ville: "Paris",
  surface: 44,
  surfaceCarrez: 43.1,
  pieces: 2,
  anneeConstruction: 1968,
  copropriete: true,
  lots: [{ num: "7", nature: "appartement" }],
  cadastre: { section: "AC", numero: "0045" },
  natureDetention: "physique",
  detenteurs: [],
  dateAcquisition: "2016-09-30",
  origineProp: "achat",
  notaire: null,
} satisfies TitleDeedExtraction;

/** The same made-up property, placed in the commune the case wants to test. */
function property(city: string, postcode: string) {
  return { ...PROPERTY, ville: city, cp: postcode };
}

describe("tight market zone category: the postcode finds the department", () => {
  it("a commune of the official list is in a full tight market zone", () => {
    expect(tightMarketZoneCategory("PARIS", "75012")).toBe(1);
  });

  it('a "tourist and tight" commune returns 2, never 1', () => {
    // 2 only has tax effects. Mixing it up with 1 would give the tenant a
    // one-month notice they are not entitled to, and announce to the landlord
    // a relet rent control that does not apply to them.
    expect(tightMarketZoneCategory("DIVONNE LES BAINS", "01220")).toBe(2);
  });

  it("a commune missing from the list is not tight", () => {
    expect(tightMarketZoneCategory("BOIS SOUS COLOMBIER", "01000")).toBe(0);
  });

  it("Corsica: a postcode starting with 20 is looked up in 2A THEN in 2B", () => {
    // The Corsican postcode does not carry the department number. Without
    // the second try, all of Haute-Corse would come out "not tight".
    expect(tightMarketZoneCategory("AJACCIO", "20000")).toBe(1);
    expect(tightMarketZoneCategory("BASTIA", "20200")).toBe(1);
  });

  it("overseas: the department is the first three digits", () => {
    expect(tightMarketZoneCategory("BAIE MAHAULT", "97122")).toBe(1);
  });

  it("accents, hyphens, apostrophes, case and spaces do not change the answer", () => {
    expect(tightMarketZoneCategory("Épinay-sur-Seine", "93800")).toBe(1);
    expect(tightMarketZoneCategory("l'Île-Saint-Denis", "93450")).toBe(1);
    expect(tightMarketZoneCategory("  saint-denis  ", "93200")).toBe(1);
  });

  it("without a postcode, no department is guessed", () => {
    // The name alone is not enough: homonymous communes exist across
    // departments, and "not tight" is preferred to an assertion.
    expect(tightMarketZoneCategory("PARIS", "")).toBe(0);
  });
});

describe("rental permit: a scheme is flagged, not asserted", () => {
  it('a commune with a known scheme is "to check", not "required"', () => {
    const { permisLouer: rentalPermit } = geoChecks(property("Asnières-sur-Seine", "92600"));
    expect(rentalPermit.applies).toBe(false);
    expect(rentalPermit.aVerifier).toBe(true);
    expect(rentalPermit.detail).toContain("une partie de son territoire");
    expect(rentalPermit.detail).toContain("votre gestionnaire");
  });

  it("no commune is declared fully covered so far", () => {
    // Perimeters are below commune level (addresses, streets, cadastral
    // sections): until a council decision proves full coverage, the commune
    // stays "to check" and the property manager decides on the property's
    // address.
    expect(geoChecks(property("Marseille", "13001")).permisLouer.applies).toBe(false);
    expect(geoChecks(property("Lille", "59000")).permisLouer.applies).toBe(false);
    expect(geoChecks(property("Le Muy", "83490")).permisLouer.applies).toBe(false);
    expect(geoChecks(property("Le Muy", "83490")).permisLouer.aVerifier).toBe(true);
  });

  it("without a known scheme, the answer says why it is not final", () => {
    const { permisLouer: rentalPermit } = geoChecks(property("Divonne-les-Bains", "01220"));
    expect(rentalPermit.applies).toBe(false);
    expect(rentalPermit.aVerifier).toBe(false);
    expect(rentalPermit.detail).toContain("Aucun permis de louer connu à DIVONNE-LES-BAINS");
    expect(rentalPermit.detail).toContain("il n'existe pas de registre national");
  });

  it("the commune written with a hyphen in the list is found from the input", () => {
    // The internal list holds « SAINT-DENIS », the input arrives as
    // « Saint-Denis »: normalisation, applied on both sides, joins them.
    // Without it the commune would come out with no scheme.
    expect(geoChecks(property("Saint-Denis", "93200")).permisLouer.aVerifier).toBe(true);
  });
});

describe("rent control", () => {
  it("a fully covered commune caps the rent, without reservation", () => {
    const { encadrementLoyer: rentControl } = geoChecks(property("Paris", "75012"));
    expect(rentControl.applies).toBe(true);
    expect(rentControl.aVerifier).toBe(false);
    expect(rentControl.detail).toContain("plafonné au loyer de référence majoré");
  });

  it("a commune covered IN PART applies but stays to check on the address", () => {
    const { encadrementLoyer: rentControl } = geoChecks(property("Grenoble", "38000"));
    expect(rentControl.applies).toBe(true);
    expect(rentControl.aVerifier).toBe(true);
    expect(rentControl.detail).toContain("UNE PARTIE");
  });

  it("outside any scheme: neither applied nor to check", () => {
    const { encadrementLoyer: rentControl } = geoChecks(property("Divonne-les-Bains", "01220"));
    expect(rentControl.applies).toBe(false);
    expect(rentControl.aVerifier).toBe(false);
    expect(rentControl.detail).toContain("Pas d'encadrement des loyers à DIVONNE-LES-BAINS");
  });

  it("the list's apostrophe and the input's apostrophe match", () => {
    expect(geoChecks(property("L'Île-Saint-Denis", "93450")).encadrementLoyer.applies).toBe(true);
  });
});

describe("tight market zone", () => {
  it("full tight market zone: the one-month notice is announced", () => {
    const { zoneTendue: tightZone } = geoChecks(property("Lyon", "69007"));
    expect(tightZone.applies).toBe(true);
    expect(tightZone.detail).toContain("préavis locataire réduit à 1 mois");
  });

  it('"tourist and tight": the line does NOT apply', () => {
    // That is the mistake category 2 exists to avoid: tax effects only, so
    // neither shorter notice nor relet rent control.
    const { zoneTendue: tightZone } = geoChecks(property("Divonne-les-Bains", "01220"));
    expect(tightZone.applies).toBe(false);
    expect(tightZone.detail).toContain("effets fiscaux uniquement");
    expect(tightZone.detail).not.toContain("préavis locataire réduit");
  });

  it("outside the tight market zone: the answer quotes the official list", () => {
    const { zoneTendue: tightZone } = geoChecks(property("Bois-sous-Colombier", "01000"));
    expect(tightZone.applies).toBe(false);
    expect(tightZone.detail).toContain("BOIS-SOUS-COLOMBIER n'est pas en zone tendue");
    expect(tightZone.detail).toContain("décret 2013-392");
  });
});

describe("what the three lines always carry", () => {
  it("one commune can trigger all three schemes at once", () => {
    const g = geoChecks(property("Aubervilliers", "93300"));
    expect(g.permisLouer.aVerifier).toBe(true);
    expect(g.encadrementLoyer.applies).toBe(true);
    expect(g.zoneTendue.applies).toBe(true);
  });

  it("with no city or postcode, the three lines answer and say « cette adresse »", () => {
    // The extraction can return an empty address (truncated certificate): the
    // screen must still show three readable lines, not "undefined".
    const g = geoChecks(property("", ""));
    expect(g.permisLouer.applies).toBe(false);
    expect(g.permisLouer.aVerifier).toBe(false);
    expect(g.permisLouer.detail).toContain("Aucun permis de louer connu à cette adresse");
    expect(g.encadrementLoyer.applies).toBe(false);
    expect(g.encadrementLoyer.detail).toContain("Pas d'encadrement des loyers à cette adresse");
    expect(g.zoneTendue.applies).toBe(false);
    expect(g.zoneTendue.detail).toContain("Cette commune n'est pas en zone tendue");
  });

  it("spaces and case in the input do not change the answer", () => {
    const g = geoChecks(property("  lyon  ", " 69007 "));
    expect(g.zoneTendue.applies).toBe(true);
    expect(g.encadrementLoyer.applies).toBe(true);
    expect(g.zoneTendue.detail).toContain("LYON est en zone tendue");
  });

  it("each line carries its label and its kind", () => {
    const g = geoChecks(property("Bordeaux", "33000"));
    expect(g.permisLouer.label).toBe("Permis de louer");
    expect(g.permisLouer.kind).toBe("doc");
    expect(g.encadrementLoyer.label).toBe("Encadrement des loyers");
    expect(g.encadrementLoyer.kind).toBe("info");
    expect(g.zoneTendue.label).toBe("Zone tendue");
    expect(g.zoneTendue.kind).toBe("info");
  });
});
