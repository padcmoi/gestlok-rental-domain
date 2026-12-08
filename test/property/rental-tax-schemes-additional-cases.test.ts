/**
 * THE TEST BENCH FOR RENTAL INVESTMENT TAX SCHEMES.
 *
 * ⚠⚠ THIS MODULE HAD NO TESTS: it went into the mandate through three MyNotary
 * fields (`mandat_gestion_dispositif_description`, `avantage_fiscal_dispositif`,
 * `loyer_defiscalisation_liste`) without a single line saying what it writes.
 *
 * ⚠ WHAT IS AT STAKE, as the module itself says (the agency's request of
 * 2026-07-27): MyNotary imposes NO list, the three fields are free strings.
 * So WE guarantee the label, and an empty or wrong description makes the
 * landlord lose a tax advantage that the administration sometimes claws back
 * retroactively.
 */
import { describe, expect, it } from "vitest";
import {
  RENTAL_TAX_SCHEMES,
  rentalTaxSchemeDescriptionForMyNotary,
  rentalTaxSchemeLabel,
} from "../../src/property/rental-tax-schemes";

describe("the label of a scheme from its key", () => {
  it("⚠ NOTHING ASKED, NOTHING WRITTEN: a missing key does not become a scheme", () => {
    // The landlord did not answer the question: the mandate must carry no tax
    // mention, least of all an empty one that would read as "no scheme".
    expect(rentalTaxSchemeLabel(null)).toBeNull();
    expect(rentalTaxSchemeLabel(undefined)).toBeNull();
    expect(rentalTaxSchemeLabel("")).toBeNull();
  });

  it("⚠⚠ A KEY THE LIST DOES NOT KNOW IS NOT WRITTEN AS IS", () => {
    // A finance act closes a scheme, the screen keeps the old key in memory, or
    // a GP1 table spells it differently: returning the raw key would send
    // « besson_ancien » to the notary as the mandate label. We return null, and
    // the question stays open for the landlord.
    expect(rentalTaxSchemeLabel("besson_ancien")).toBeNull();
    expect(rentalTaxSchemeLabel("PINEL")).toBeNull();
  });

  it("a key of the list returns its label, closed or open", () => {
    expect(rentalTaxSchemeLabel("jeanbrun")).toBe("Jeanbrun");
    // A CLOSED scheme stays readable: its commitment is still running.
    expect(rentalTaxSchemeLabel("pinel")).toBe("Pinel ou Pinel+");
    expect(rentalTaxSchemeLabel("censi_bouvard")).toBe("Censi-Bouvard");
  });

  it("every key of the list is unique and returns its own label", () => {
    const keys = RENTAL_TAX_SCHEMES.map((d) => d.cle);
    expect(new Set(keys).size).toBe(keys.length);
    for (const d of RENTAL_TAX_SCHEMES) expect(rentalTaxSchemeLabel(d.cle)).toBe(d.libelle);
  });
});

describe("the text sent to MyNotary", () => {
  it('⚠⚠ "ANOTHER SCHEME" IS ONLY WORTH ITS DETAIL: without it, nothing is sent', () => {
    // The "autre" fallback exists so that the landlord is not blocked. But
    // writing « Un autre dispositif » on a notarial mandate tells the notary
    // nothing: the landlord's detail, and it alone, is sent.
    expect(rentalTaxSchemeDescriptionForMyNotary("autre", "Besson ancien, engagement jusqu'en 2027")).toBe(
      "Besson ancien, engagement jusqu'en 2027"
    );
    // Ticked with nothing written, or only spaces: the notary's box stays empty
    // rather than carrying the fallback label.
    expect(rentalTaxSchemeDescriptionForMyNotary("autre")).toBeNull();
    expect(rentalTaxSchemeDescriptionForMyNotary("autre", null)).toBeNull();
    expect(rentalTaxSchemeDescriptionForMyNotary("autre", "   ")).toBeNull();
  });

  it("⚠ AN UNKNOWN KEY DESCRIBES NOTHING, even with a detail", () => {
    // The fallback "at least write the detail" would credit the landlord with a
    // scheme the list does not hold: the detail alone is valid for "autre",
    // never for a stale key.
    expect(rentalTaxSchemeDescriptionForMyNotary("besson_ancien", "engagement de 9 ans")).toBeNull();
    expect(rentalTaxSchemeDescriptionForMyNotary(null, "engagement de 9 ans")).toBeNull();
  });

  it("a scheme of the list is sent under its label, with the detail appended when there is one", () => {
    // Without detail: the bare label, the same for the three MyNotary fields.
    expect(rentalTaxSchemeDescriptionForMyNotary("pinel")).toBe("Pinel ou Pinel+");
    expect(rentalTaxSchemeDescriptionForMyNotary("pinel", "")).toBe("Pinel ou Pinel+");
    expect(rentalTaxSchemeDescriptionForMyNotary("loc_avantages")).toBe("Loc'Avantages (convention Anah)");
    // With detail: one text, built one way.
    expect(rentalTaxSchemeDescriptionForMyNotary("pinel", "acquis en 2019, engagement de 9 ans")).toBe(
      "Pinel ou Pinel+ - acquis en 2019, engagement de 9 ans"
    );
    // The detail is trimmed before being appended.
    expect(rentalTaxSchemeDescriptionForMyNotary("denormandie", "  travaux achevés en 2024  ")).toBe(
      "Denormandie - travaux achevés en 2024"
    );
  });
});
