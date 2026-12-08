import { describe, expect, it } from "vitest";

import {
  otherServiceChargesText,
  buildServiceChargeBreakdown,
  serviceChargeListForMandate,
} from "../../src/rent/service-charge-provision";

/**
 * The cases reproduce the shapes measured in the GP1 folders present in both
 * tables. Each test names the case it protects; the amounts are fictitious.
 */

/** Folder 6836: cold water 45 €, upkeep 15 €, lease charges 60 €. */
const FLAGS_6836 = {
  eau_froide: 1,
  eau_chaude: 0,
  chauffage: 0,
  entretien_espace_commun: 1,
  teom: 0,
  other_prestations: null,
  rent_charges_price: 60,
};
const AMOUNTS_6836 = {
  charges_eau_froide: 45,
  charges_eau_chaude: null,
  charges_teom: null,
  charges_chauffage: null,
  charges_entretien: 15,
  charges_autre: null,
};

describe("the provision breakdown, folder 6836", () => {
  it("names both items and proves the total", () => {
    const c = buildServiceChargeBreakdown(FLAGS_6836, AMOUNTS_6836);
    expect(c.postes.map((p) => p.libelle)).toEqual(["eau froide", "entretien des parties communes"]);
    expect(c.total).toBe(60);
    expect(c.totalDuBail).toBe(60);
    expect(c.concorde).toBe(true);
    expect(c.reserves).toEqual([]);
  });

  it("writes the mandate sentence", () => {
    const c = buildServiceChargeBreakdown(FLAGS_6836, AMOUNTS_6836);
    expect(serviceChargeListForMandate(c)).toBe("eau froide (45 €), entretien des parties communes (15 €)");
  });

  it("⚠ surfaces NO item that is neither ticked nor priced", () => {
    const c = buildServiceChargeBreakdown(FLAGS_6836, AMOUNTS_6836);
    expect(c.postes.some((p) => p.libelle === "chauffage")).toBe(false);
  });
});

describe("when the two tables contradict each other", () => {
  it("⚠⚠ REPORTS the total gap, it does not hide it", () => {
    // Shaped like folder 6905: items worth several times the lease's charges.
    const c = buildServiceChargeBreakdown({ eau_froide: 1, rent_charges_price: 12 }, { charges_eau_froide: 96 });
    expect(c.concorde).toBe(false);
    expect(c.reserves.join(" ")).toMatch(/96.00 € alors que les charges du bail sont de 12.00 €/);
  });

  it("⚠ an item ticked WITHOUT an amount is named, never priced at zero", () => {
    // A frequent case. A silent zero would suggest it is free.
    const c = buildServiceChargeBreakdown({ eau_froide: 1, chauffage: 1, rent_charges_price: null }, { charges_eau_froide: 45 });
    const heating = c.postes.find((p) => p.libelle === "chauffage");
    expect(heating?.montant).toBeNull();
    expect(heating?.origine).toBe("drapeau seul");
    expect(c.reserves.join(" ")).toMatch(/sans le chiffrer.*chauffage/);
  });

  it("⚠⚠ an amount WITHOUT a ticked box is reported: it is RARE", () => {
    // A handful of folders, 6604 among them. Rare in the reference
    // population, hence an anomaly, hence reported.
    const c = buildServiceChargeBreakdown({ chauffage: 0, rent_charges_price: 28 }, { charges_chauffage: 28 });
    expect(c.postes[0]?.origine).toBe("montant seul");
    expect(c.reserves.join(" ")).toMatch(/la case du poste n'est pas cochée/);
  });

  it("says GP1 is silent when nothing is filled in but charges exist", () => {
    const c = buildServiceChargeBreakdown({ rent_charges_price: 85 }, {});
    expect(c.postes).toEqual([]);
    expect(c.reserves.join(" ")).toMatch(/ne dit pas ce que couvre la provision/);
  });
});

describe("⚠⚠ the free « autres prestations » field is POLLUTED", () => {
  it("discards « False », written out in full by GP1", () => {
    expect(otherServiceChargesText("False")).toBeNull();
    expect(otherServiceChargesText("      False\r\n      ")).toBeNull();
  });

  it("discards everything that means « nothing »", () => {
    for (const t of [
      "pas de charges",
      "PAS DE CHARGES ",
      "aucune",
      "aucune charges",
      "néant",
      "NEANT",
      "rien",
      ".",
      "",
      "Il n'y a pas de charges ",
    ]) {
      expect(otherServiceChargesText(t), t).toBeNull();
    }
  });

  it("keeps what really names an item", () => {
    expect(otherServiceChargesText("ascenseur\r\n")).toBe("ascenseur");
    expect(otherServiceChargesText("entretien jardin, entretien piscine")).toBe("entretien jardin, entretien piscine");
  });

  it("⚠ « False » thus does NOT make an item appear", () => {
    const c = buildServiceChargeBreakdown(
      { eau_froide: 1, other_prestations: "False", rent_charges_price: 40 },
      { charges_eau_froide: 40 }
    );
    expect(c.postes).toHaveLength(1);
    expect(c.concorde).toBe(true);
  });

  it("a priced free text becomes an item under its own name", () => {
    const c = buildServiceChargeBreakdown(
      { other_prestations: "Electricité des communs", rent_charges_price: 25 },
      { charges_autre: 25 }
    );
    expect(c.postes[0]?.libelle).toBe("Electricité des communs");
    expect(serviceChargeListForMandate(c)).toBe("Electricité des communs (25 €)");
  });
});

describe("when GP1 says nothing at all", () => {
  it("returns no item, no total, no needless caveat", () => {
    const c = buildServiceChargeBreakdown({}, {});
    expect(c.postes).toEqual([]);
    expect(c.total).toBeNull();
    expect(c.reserves).toEqual([]);
    expect(serviceChargeListForMandate(c)).toBeNull();
  });

  it("handles missing sources", () => {
    const c = buildServiceChargeBreakdown(null, undefined);
    expect(c.postes).toEqual([]);
    expect(c.total).toBeNull();
  });
});
