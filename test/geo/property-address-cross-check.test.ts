/**
 * Cross-check of the property address.
 *
 * The central case is the REAL file 6381: the deed carried « 13 Avenue
 * Lavoisier », the 13 crossed out by hand and replaced by 15. The insurance and the
 * tax record said 15. The application kept the 13.
 */
import { describe, expect, it } from "vitest";
import {
  ADDRESS_VALUED_NEEDS,
  crossCheckPropertyAddress,
  streetNumber,
  ADDRESS_EVIDENCE_WEIGHTS,
  groupMatchingAddresses,
} from "../../src/geo/property-address-cross-check";
import { MANDATE_REQUIREMENTS } from "../../src/mandate/mandate-requirements";

const EVIDENCE_6381 = [
  {
    adresse: "15 AV LAVOISIER, LE VAL EXEMPLE",
    source: "la fiche des impôts",
    poids: ADDRESS_EVIDENCE_WEIGHTS.ficheBien,
  },
  {
    adresse: "15 Avenue Lavoisier, 99350 Le Val-Exemple",
    source: "l'assurance PNO",
    poids: ADDRESS_EVIDENCE_WEIGHTS.pno,
  },
];

describe("property address", () => {
  it("detects the street number corrected by hand on the deed", () => {
    const v = crossCheckPropertyAddress("13 Avenue Lavoisier, 99350 LE VAL-EXEMPLE", EVIDENCE_6381);
    expect(v.desaccord).toBe(true);
    expect(v.consensus).toContain("15");
    expect(v.appuis).toHaveLength(2);
    expect(v.alerte).toContain("la fiche des impôts");
    expect(v.alerte).toContain("correction manuscrite");
  });

  it("stays silent when the deed agrees", () => {
    const v = crossCheckPropertyAddress("15 Avenue Lavoisier, 99350 Le Val-Exemple", EVIDENCE_6381);
    expect(v.desaccord).toBe(false);
    expect(v.alerte).toBeNull();
  });

  it("tolerates different spellings of the same place", () => {
    // « AV » versus « Avenue », capitals, hyphens: the same place.
    const v = crossCheckPropertyAddress("15 AV LAVOISIER LE VAL EXEMPLE", EVIDENCE_6381);
    expect(v.desaccord).toBe(false);
  });

  it("does not judge a deed without an address", () => {
    const v = crossCheckPropertyAddress(null, EVIDENCE_6381);
    expect(v.desaccord).toBe(false);
    expect(v.consensus).toContain("15");
  });

  it("says nothing when no other document describes the dwelling", () => {
    const v = crossCheckPropertyAddress("13 Avenue Lavoisier", []);
    expect(v.desaccord).toBe(false);
    expect(v.alerte).toBeNull();
  });

  it("fills in the number the deed does not give", () => {
    // Real case: the engine does not see the crossing-out and writes no figure.
    // Two documents say 15 - we suggest it, with its source.
    const v = crossCheckPropertyAddress("Avenue Lavoisier, 99350 LE VAL-EXEMPLE", EVIDENCE_6381);
    expect(v.desaccord).toBe(false);
    expect(v.numeroComplete).toBe("15");
    expect(v.numeroAppuyePar).toBe(2);
  });

  it("fills in NOTHING from a single document", () => {
    // A lone document is not enough to write a number in a mandate.
    const v = crossCheckPropertyAddress("Avenue Lavoisier", [
      { adresse: "15 Avenue Lavoisier", source: "l'assurance PNO", poids: ADDRESS_EVIDENCE_WEIGHTS.pno },
    ]);
    expect(v.numeroComplete).toBeNull();
  });

  it("fills in NOTHING when the documents contradict each other", () => {
    const v = crossCheckPropertyAddress("Avenue Lavoisier", [
      { adresse: "15 Avenue Lavoisier", source: "l'assurance PNO", poids: ADDRESS_EVIDENCE_WEIGHTS.pno },
      { adresse: "13 Avenue Lavoisier", source: "la fiche des impôts", poids: ADDRESS_EVIDENCE_WEIGHTS.ficheBien },
    ]);
    expect(v.numeroComplete).toBeNull();
  });

  it("does not fill in a number the deed already gives", () => {
    const v = crossCheckPropertyAddress("15 Avenue Lavoisier", EVIDENCE_6381);
    expect(v.numeroComplete).toBeNull();
  });

  it("recognises a number with bis or ter", () => {
    expect(streetNumber("12 bis rue des Lilas")).toBe("12 bis");
    expect(streetNumber("Avenue Lavoisier")).toBeNull();
  });

  it("weighs the tax record more than a service charge statement", () => {
    const v = crossCheckPropertyAddress("15 Avenue Lavoisier", [
      { adresse: "15 Avenue Lavoisier", source: "la fiche des impôts", poids: ADDRESS_EVIDENCE_WEIGHTS.ficheBien },
      { adresse: "3 rue des Lilas", source: "le décompte de charges", poids: ADDRESS_EVIDENCE_WEIGHTS.charges },
    ]);
    expect(v.desaccord).toBe(false);
    expect(v.divergents.map((d) => d.source)).toEqual(["le décompte de charges"]);
  });
});

/* ═════════════════════════════════════════════════════════════════════════
   GROUPING OF MATCHING WRITINGS

   ⚠ THE NINE WRITINGS BELOW ARE THE ONES THE AGENCY NOTED ON SCREEN
   on 17/08/2026, file 6273. Their values are fictitious, their shapes are
   those the « GP1 contre les pièces » panel displayed, one line per document.
   ═════════════════════════════════════════════════════════════════════════ */

/** The seven spellings of the same property, in the observed display order. */
const SAME_PROPERTY = [
  "17 Rue des Saules 99123 Villeneuve-les-Essais", // GP1, file record
  "17 B Rue des Saules Batiment 3 - montee 1 99123 VILLENEUVE-LES-ESSAIS", // title deed
  "17B RUE DES SAULES", // property tax notice
  "17 B RUE DES SAULES 99123 VILLENEUVE-LES-ESSAIS", // attestation PNO
  "17 B RUE DES SAULES VILLENEUVE-LES-ESSAIS", // property information sheet
  "17 B Rue des Saules", // title deed
  "17 B RUE DES SAULES", // property information sheet
];

/** The MANAGING AGENT's head office, read on the service charge statement. It is NOT the property. */
const MANAGING_AGENT_ADDRESS = "6 rue Capitaine Pierre Lavigne, 99123 VILLENEUVE-LES-ESSAIS";
/** The owner's home address, read on his identity document. */
const ID_CARD_ADDRESS = "8 RUE DES CAPUCINES 99200 BOURG EXEMPLE FRANCE";

describe("grouping the spellings of one address", () => {
  it("merges the seven spellings of the property into a single line", () => {
    const groups = groupMatchingAddresses(SAME_PROPERTY);
    expect(groups).toHaveLength(1);
    expect(groups[0].membres).toEqual(SAME_PROPERTY);
  });

  it("keeps the most complete spelling, the one that goes into the mandate", () => {
    const groups = groupMatchingAddresses(SAME_PROPERTY);
    // Number, complement (building and stairwell), postcode and town: it is the
    // only one of the seven that carries all four.
    expect(groups[0].retenue).toBe("17 B Rue des Saules Batiment 3 - montee 1 99123 VILLENEUVE-LES-ESSAIS");
  });

  it("prefers a spelling with a postcode over a wordy one without", () => {
    // Without the postcode criterion, the first would win by its length
    // alone, and the mandate would lose the postcode on which the high-demand area depends.
    const groups = groupMatchingAddresses([
      "17 B Rue des Saules Batiment 3 montee 1 escalier gauche VILLENEUVE-LES-ESSAIS",
      "17 B RUE DES SAULES 99123 VILLENEUVE-LES-ESSAIS",
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].retenue).toBe("17 B RUE DES SAULES 99123 VILLENEUVE-LES-ESSAIS");
  });

  it("does NOT merge the managing agent's head office into the property address", () => {
    const groups = groupMatchingAddresses([...SAME_PROPERTY, MANAGING_AGENT_ADDRESS]);
    expect(groups).toHaveLength(2);
    expect(groups[1].membres).toEqual([MANAGING_AGENT_ADDRESS]);
  });

  it("does NOT merge the identity document home address into the property address", () => {
    const groups = groupMatchingAddresses([...SAME_PROPERTY, ID_CARD_ADDRESS]);
    expect(groups).toHaveLength(2);
    expect(groups[1].membres).toEqual([ID_CARD_ADDRESS]);
  });

  it("renders the nine on-screen spellings as three lines", () => {
    // The full case, as displayed: the property, the managing agent, the home address.
    const groups = groupMatchingAddresses([
      SAME_PROPERTY[0],
      SAME_PROPERTY[1],
      SAME_PROPERTY[2],
      SAME_PROPERTY[3],
      SAME_PROPERTY[4],
      SAME_PROPERTY[5],
      MANAGING_AGENT_ADDRESS,
      ID_CARD_ADDRESS,
      SAME_PROPERTY[6],
    ]);
    expect(groups.map((g) => g.membres.length)).toEqual([7, 1, 1]);
  });

  it("never groups two different street numbers in the same street", () => {
    const groups = groupMatchingAddresses([
      "13 Avenue Lavoisier 99350 Le Val-Exemple",
      "15 Avenue Lavoisier 99350 Le Val-Exemple",
    ]);
    expect(groups).toHaveLength(2);
  });

  it("drops no spelling, duplicates and blanks included", () => {
    // The screen rebuilds its lines from what this function returns:
    // a value lost here would be a document vanishing from the source list.
    const inputs = [...SAME_PROPERTY, MANAGING_AGENT_ADDRESS, "", ID_CARD_ADDRESS];
    const returned = groupMatchingAddresses(inputs).flatMap((g) => g.membres);
    expect(returned.slice().sort()).toEqual(inputs.slice().sort());
  });

  it("returns an empty list on empty input", () => {
    expect(groupMatchingAddresses([])).toEqual([]);
  });

  it("only names requirements that really exist", () => {
    // Renaming a requirement without touching BESOINS_ADRESSE would silently disable the
    // grouping: the screen would fall back to nine lines without an error.
    const known = new Set(MANDATE_REQUIREMENTS.map((b) => b.cle));
    for (const key of ADDRESS_VALUED_NEEDS) expect(known.has(key)).toBe(true);
  });
});
