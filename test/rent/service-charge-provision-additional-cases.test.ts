import { describe, expect, it } from "vitest";
import {
  otherServiceChargesText,
  buildServiceChargeBreakdown,
  serviceChargeListForMandate,
} from "../../src/rent/service-charge-provision";

describe("the amounts GP1 writes as text", () => {
  it("reads the decimal comma and the spaces around the figure", () => {
    // The amounts column comes back as text on part of the folders:
    // « 45,50 » must be worth 45.50 € and not nothing at all.
    const c = buildServiceChargeBreakdown(
      { eau_froide: 1, entretien_espace_commun: 1, rent_charges_price: "65,50" },
      { charges_eau_froide: "45,50", charges_entretien: "  20  " }
    );
    expect(c.postes.map((p) => p.montant)).toEqual([45.5, 20]);
    expect(c.total).toBe(65.5);
    expect(c.totalDuBail).toBe(65.5);
    expect(c.concorde).toBe(true);
    expect(c.reserves).toEqual([]);
  });

  it("keeps the cent when printing and leaves the integer bare", () => {
    const c = buildServiceChargeBreakdown({ eau_froide: 1, chauffage: 1 }, { charges_eau_froide: 45.5, charges_chauffage: 20 });
    expect(serviceChargeListForMandate(c)).toBe("eau froide (45.50 €), chauffage (20 €)");
  });

  it("does not take an unpriced text for an amount", () => {
    const c = buildServiceChargeBreakdown({ chauffage: 1 }, { charges_chauffage: "à définir" });
    expect(c.postes[0]?.montant).toBeNull();
    expect(c.postes[0]?.origine).toBe("drapeau seul");
    expect(c.total).toBeNull();
  });

  it("⚠ an empty amount cell is not zero", () => {
    // A zero here would print a free TEOM instead of an item to be priced.
    const c = buildServiceChargeBreakdown({ teom: 1 }, { charges_teom: "" });
    expect(c.postes[0]?.montant).toBeNull();
    expect(c.total).toBeNull();
  });

  it("a boolean in the amount column is not a figure", () => {
    const c = buildServiceChargeBreakdown({ eau_chaude: 1 }, { charges_eau_chaude: true });
    expect(c.postes[0]?.montant).toBeNull();
    expect(c.postes[0]?.origine).toBe("drapeau seul");
  });

  it("reads an integer returned as a bigint by the driver", () => {
    const c = buildServiceChargeBreakdown({ chauffage: 1, rent_charges_price: 60 }, { charges_chauffage: 60n });
    expect(c.postes[0]?.montant).toBe(60);
    expect(c.concorde).toBe(true);
  });

  it("⚠ a non-scalar value NEVER becomes a figure", () => {
    // An object or an array returned by the reading layer has no text: the
    // array « [50] » would be worth 50 once converted, which would invent an
    // amount GP1 never entered.
    for (const raw of [{ valeur: 50 }, [50]]) {
      const c = buildServiceChargeBreakdown({ eau_froide: 1 }, { charges_eau_froide: raw });
      expect(c.postes[0]?.montant).toBeNull();
      expect(c.postes[0]?.origine).toBe("drapeau seul");
    }
  });

  it("a non-finite number is not an amount", () => {
    for (const raw of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const c = buildServiceChargeBreakdown({ chauffage: 1 }, { charges_chauffage: raw });
      expect(c.postes[0]?.montant).toBeNull();
      expect(c.total).toBeNull();
    }
  });
});

describe("what raises a box in GP1, and what lowers it", () => {
  it("a null, empty, zero, « false » or « None » box makes no item appear", () => {
    const c = buildServiceChargeBreakdown(
      { eau_froide: null, eau_chaude: "", chauffage: "0", entretien_espace_commun: "false", teom: "None" },
      {}
    );
    expect(c.postes).toEqual([]);
    expect(c.reserves).toEqual([]);
  });

  it("also lowers the box on « null » written out in full", () => {
    const c = buildServiceChargeBreakdown({ teom: "null" }, {});
    expect(c.postes).toEqual([]);
  });

  it("a boolean raises the box when true and lowers it when false", () => {
    const c = buildServiceChargeBreakdown({ eau_froide: true, eau_chaude: false }, {});
    expect(c.postes.map((p) => p.cle)).toEqual(["eau_froide"]);
    expect(c.postes[0]?.origine).toBe("drapeau seul");
  });

  it("⚠ a non-scalar value leaves the box raised rather than losing the item", () => {
    // It says none of the words that lower the flag: the item is named without
    // an amount and the caveat says so, instead of disappearing from the mandate.
    const c = buildServiceChargeBreakdown({ chauffage: { coche: 1 } }, {});
    expect(c.postes[0]).toMatchObject({ cle: "chauffage", montant: null, origine: "drapeau seul" });
    expect(c.reserves.join(" ")).toContain("sans le chiffrer (chauffage)");
  });
});

describe("other services when only one of the two tables speaks", () => {
  it("⚠ an amount without text is named « autres prestations » and reported", () => {
    // Nobody knows what this amount covers: it is shown under a generic name,
    // and the unticked box is reported to the manager.
    const c = buildServiceChargeBreakdown({ rent_charges_price: 15 }, { charges_autre: 15 });
    expect(c.postes[0]).toMatchObject({
      cle: "other_prestations",
      libelle: "autres prestations",
      montant: 15,
      origine: "montant seul",
    });
    expect(c.reserves.join(" ")).toContain("porte un montant dans GP1 alors que la case du poste n'est pas cochée");
    expect(c.concorde).toBe(true);
  });

  it("a text without an amount is named bare in the mandate sentence", () => {
    const c = buildServiceChargeBreakdown({ other_prestations: "entretien de la chaudière", rent_charges_price: 30 }, {});
    expect(c.postes[0]).toMatchObject({
      libelle: "entretien de la chaudière",
      montant: null,
      origine: "drapeau seul",
    });
    expect(serviceChargeListForMandate(c)).toBe("entretien de la chaudière");
    expect(c.concorde).toBe(false);
  });

  it("⚠ neither a boolean nor a non-scalar value names a service", () => {
    expect(otherServiceChargesText(false)).toBeNull();
    expect(otherServiceChargesText(true)).toBeNull();
    expect(otherServiceChargesText({ libre: "ascenseur" })).toBeNull();
    expect(otherServiceChargesText(["ascenseur"])).toBeNull();
  });
});

describe("what the caveats tell the manager", () => {
  it("counts the unpriced items and states them in the plural", () => {
    const c = buildServiceChargeBreakdown({ eau_froide: 1, chauffage: 1, teom: 1 }, { charges_teom: 12 });
    expect(c.reserves.join(" ")).toContain(
      "GP1 nomme 2 postes sans le chiffrer (eau froide, chauffage) : ils sont nommés sans montant."
    );
  });

  it("⚠ stays silent when the lease carries no charges", () => {
    // Zero charges and no item: there is nothing to say, and a caveat here
    // would make the manager doubt a perfectly filled-in folder.
    const c = buildServiceChargeBreakdown({ rent_charges_price: 0 }, {});
    expect(c.totalDuBail).toBe(0);
    expect(c.postes).toEqual([]);
    expect(c.reserves).toEqual([]);
  });

  it("adds up to the cent without dragging floating point decimals", () => {
    const c = buildServiceChargeBreakdown(
      { eau_froide: 1, chauffage: 1, rent_charges_price: 30.3 },
      { charges_eau_froide: 10.1, charges_chauffage: 20.2 }
    );
    expect(c.total).toBe(30.3);
    expect(c.concorde).toBe(true);
    expect(c.reserves).toEqual([]);
  });

  it("does not shout over a gap of less than one cent", () => {
    const c = buildServiceChargeBreakdown({ eau_froide: 1, rent_charges_price: 50.009 }, { charges_eau_froide: 50 });
    expect(c.concorde).toBe(true);
    expect(c.reserves).toEqual([]);
  });
});
