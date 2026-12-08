/**
 * Legal caps on letting fees: the table everything points to.
 *
 * This module is the single source of truth for the €/m² amounts. An error
 * here shows on no screen: it shows on the tenant's invoice, who can claim a
 * refund. Two things are therefore tested here before anything else: the
 * scale selected follows the LEASE DATE, and the cap is never turned into an
 * entitlement.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LETTING_FEE_CAP_SCALES,
  applicableLettingFeeCapScale,
  compareGp1LettingFeesToCaps,
  feeCapZoneLabel,
  lettingFeeCapsForZone,
  feeCapZoneFromTightMarketCategory,
} from "../../src/fees/letting-fee-legal-caps";
import type { FeeCapZone } from "../../src/fees/letting-fee-legal-caps";

/** Any day under the indexed 2026 scale. */
const UNDER_2026_SCALE = "2026-06-15";
/** Any day under the 2014 scale, to replay an old mandate. */
const UNDER_2014_SCALE = "2025-04-22";

const ZONES: FeeCapZone[] = ["tres_tendue", "tendue", "reste"];

describe("the selected scale follows the lease date, not the invoice date", () => {
  it("a lease signed on 1 January 2026 falls under the indexed scale from its first day", () => {
    // The boundary is the day itself: shifting it by one day would bill a
    // whole 1 January at the old scale.
    const scale = applicableLettingFeeCapScale("2026-01-01");
    expect(scale.enVigueurDepuis).toBe("2026-01-01");
    expect(scale.plafonds.tendue).toEqual({ redaction: 10.09, etatDesLieux: 3.03 });
  });

  it("the day before, 31 December 2025, it is still the 2014 scale", () => {
    const scale = applicableLettingFeeCapScale("2025-12-31");
    expect(scale.enVigueurDepuis).toBe("2014-09-15");
    expect(scale.plafonds.tendue).toEqual({ redaction: 10, etatDesLieux: 3 });
  });

  it("a date before any known scale falls back to the oldest, instead of returning nothing", () => {
    // A 2010 mandate pulled from the archive must not leave the screen without
    // a cap: the oldest known scale beats nothing.
    expect(applicableLettingFeeCapScale("2010-06-30").enVigueurDepuis).toBe("2014-09-15");
  });

  it("expired scales are kept, and ordered oldest to newest", () => {
    // applicableLettingFeeCapScale picks the LAST scale whose date is reached:
    // a badly ordered array would make it return an expired scale.
    expect(LETTING_FEE_CAP_SCALES.length).toBeGreaterThanOrEqual(2);
    const dates = LETTING_FEE_CAP_SCALES.map((scale) => scale.enVigueurDepuis);
    expect([...dates].sort()).toEqual(dates);
  });

  it("each scale cites its text and sources, otherwise the daily check could not be verified", () => {
    for (const scale of LETTING_FEE_CAP_SCALES) {
      expect(scale.texte.length).toBeGreaterThan(0);
      expect(scale.sources.length).toBeGreaterThan(0);
      expect(scale.enVigueurDepuis).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("without a date, the current day decides", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("on 4 March 2026, the scale applied by default is the 2026 one", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-04T09:00:00.000Z"));
    expect(applicableLettingFeeCapScale().enVigueurDepuis).toBe("2026-01-01");
    expect(lettingFeeCapsForZone("tendue")).toEqual({ redaction: 10.09, etatDesLieux: 3.03 });
    expect(compareGp1LettingFeesToCaps("Zone tendue (13€/m2)").plafondTotal).toBe(13.12);
  });

  it("on 20 November 2025, the same call still returned the old scale", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-11-20T09:00:00.000Z"));
    expect(applicableLettingFeeCapScale().enVigueurDepuis).toBe("2014-09-15");
    expect(lettingFeeCapsForZone("tendue")).toEqual({ redaction: 10, etatDesLieux: 3 });
  });
});

describe("the amounts, and the sourcing traps around them", () => {
  it("uses 10.09 and 8.07, never the 10.10 and 8.10 many sites publish", () => {
    // Using 10.10 would bill one cent too much per m², and so expose every
    // lease to a refund claim.
    expect(lettingFeeCapsForZone("tendue", UNDER_2026_SCALE).redaction).toBe(10.09);
    expect(lettingFeeCapsForZone("reste", UNDER_2026_SCALE).redaction).toBe(8.07);
    expect(lettingFeeCapsForZone("tendue", UNDER_2026_SCALE).redaction).not.toBe(10.1);
    expect(lettingFeeCapsForZone("reste", UNDER_2026_SCALE).redaction).not.toBe(8.1);
  });

  it("the very tight zone has the highest cap of the three", () => {
    expect(lettingFeeCapsForZone("tres_tendue", UNDER_2026_SCALE).redaction).toBe(12.1);
    const byZone = ZONES.map((zone) => lettingFeeCapsForZone(zone, UNDER_2026_SCALE).redaction);
    expect(byZone).toEqual([...byZone].sort((a, b) => b - a));
  });

  it("the move-in inventory costs the same nationwide", () => {
    for (const zone of ZONES) {
      expect(lettingFeeCapsForZone(zone, UNDER_2026_SCALE).etatDesLieux).toBe(3.03);
    }
  });

  it("a 2025 lease keeps the pre-indexation 12 / 10 / 8 / 3", () => {
    expect(lettingFeeCapsForZone("tres_tendue", UNDER_2014_SCALE)).toEqual({ redaction: 12, etatDesLieux: 3 });
    expect(lettingFeeCapsForZone("tendue", UNDER_2014_SCALE)).toEqual({ redaction: 10, etatDesLieux: 3 });
    expect(lettingFeeCapsForZone("reste", UNDER_2014_SCALE)).toEqual({ redaction: 8, etatDesLieux: 3 });
  });
});

describe("the zone label shown to the manager", () => {
  it("names the three zones in full", () => {
    expect(feeCapZoneLabel("tres_tendue")).toBe("zone très tendue");
    expect(feeCapZoneLabel("tendue")).toBe("zone tendue");
    expect(feeCapZoneLabel("reste")).toBe("hors zone tendue");
  });
});

describe("what GP1 announces, confronted with the legal table", () => {
  it("a label exactly at the cap asks for nothing", () => {
    const comparison = compareGp1LettingFeesToCaps("Zone tendue (13,12€/m2)", UNDER_2026_SCALE);
    expect(comparison).toMatchObject({
      valeurGp1: 13.12,
      zoneAnnoncee: "tendue",
      plafondTotal: 13.12, // 10.09 drafting + 3.03 inventory
      ecart: 0,
      applicable: 13.12,
      baremeAnterieur: null,
    });
    expect(comparison.phrase).toContain("Rien à corriger");
  });

  it("explains a 12-cent gap by the previous scale, instead of just noting it", () => {
    // 13 €/m² is exactly the 2014 "tight zone" cap (10 + 3). The agency did
    // not make a 12-cent mistake: it kept a value that indexation moved, and
    // the sentence must say so.
    const comparison = compareGp1LettingFeesToCaps("Zone tendue (13€/m2)", UNDER_2026_SCALE);
    expect(comparison.ecart).toBe(0.12);
    expect(comparison.baremeAnterieur).toContain("2014-890");
    expect(comparison.phrase).toContain("barème précédent");
  });

  it("below the cap, the agency's price applies: a cap is not an entitlement", () => {
    // Using the cap would bill the tenant more than the price they were told.
    const comparison = compareGp1LettingFeesToCaps("Zone tendue (10€/m2)", UNDER_2026_SCALE);
    expect(comparison.ecart).toBe(3.12);
    expect(comparison.applicable).toBe(10);
    expect(comparison.phrase).toContain("EN DESSOUS");
  });

  it("invokes a previous scale only when the value matches one to the cent", () => {
    // 10 €/m² matches no former total cap: invoking history here would make
    // up an explanation.
    const comparison = compareGp1LettingFeesToCaps("Zone tendue (10€/m2)", UNDER_2026_SCALE);
    expect(comparison.baremeAnterieur).toBeNull();
    expect(comparison.phrase).not.toContain("barème précédent");
  });

  it("above the cap, caps the billable amount and announces the refund", () => {
    const comparison = compareGp1LettingFeesToCaps("Zone tendue (15€/m2)", UNDER_2026_SCALE);
    expect(comparison.ecart).toBe(-1.88);
    expect(comparison.applicable).toBe(13.12);
    expect(comparison.phrase).toContain("AU-DESSUS");
    expect(comparison.phrase).toContain("restitution");
  });

  it("against the scale of its day, a 2025 mandate at 13 €/m² was exactly at the cap", () => {
    // The same label as above, judged at its date: no scale precedes the
    // oldest one, so nothing to look for.
    const comparison = compareGp1LettingFeesToCaps("Zone tendue (13€/m2)", UNDER_2014_SCALE);
    expect(comparison.plafondTotal).toBe(13);
    expect(comparison.ecart).toBe(0);
    expect(comparison.baremeAnterieur).toBeNull();
  });

  it("without a value in the label, makes up no amount: the table will be used", () => {
    const comparison = compareGp1LettingFeesToCaps("Zone tendue, barème de l'agence", UNDER_2026_SCALE);
    expect(comparison.valeurGp1).toBeNull();
    expect(comparison.ecart).toBeNull();
    expect(comparison.applicable).toBe(13.12);
    expect(comparison.phrase).toContain("sans valeur");
  });

  it("a value without a zone stays the agency's value, the zone will come from the municipality", () => {
    const comparison = compareGp1LettingFeesToCaps("11€/m2 charges comprises", UNDER_2026_SCALE);
    expect(comparison.zoneAnnoncee).toBeNull();
    expect(comparison.plafondTotal).toBeNull();
    expect(comparison.ecart).toBeNull();
    expect(comparison.applicable).toBe(11);
    expect(comparison.phrase).toContain("sans nommer la zone");
  });

  it("neither value nor zone: everything stays empty, nothing is guessed", () => {
    const comparison = compareGp1LettingFeesToCaps("Honoraires à la charge du locataire", UNDER_2026_SCALE);
    expect(comparison).toMatchObject({
      valeurGp1: null,
      zoneAnnoncee: null,
      plafondTotal: null,
      ecart: null,
      applicable: null,
      baremeAnterieur: null,
    });
  });

  it("« très tendue » is not read as « tendue »: the order of the tests decides the result", () => {
    // The word "tendue" is contained in "très tendue": trying it first would
    // cap Paris at 13.12 instead of 15.13 €/m².
    const comparison = compareGp1LettingFeesToCaps("Zone très tendue (15,13€/m2)", UNDER_2026_SCALE);
    expect(comparison.zoneAnnoncee).toBe("tres_tendue");
    expect(comparison.plafondTotal).toBe(15.13);
    expect(comparison.ecart).toBe(0);
  });

  it("reads the zone without accent and in capitals, as GP1 sometimes writes it", () => {
    expect(compareGp1LettingFeesToCaps("ZONE TRES TENDUE (15,13€/m2)", UNDER_2026_SCALE).zoneAnnoncee).toBe("tres_tendue");
  });

  it("classifies « hors zone » and « reste du territoire » at the lowest cap", () => {
    expect(compareGp1LettingFeesToCaps("8,07€/m2 hors zone", UNDER_2026_SCALE).zoneAnnoncee).toBe("reste");
    const comparison = compareGp1LettingFeesToCaps("11,10€/m2 reste du territoire", UNDER_2026_SCALE);
    expect(comparison.zoneAnnoncee).toBe("reste");
    expect(comparison.plafondTotal).toBe(11.1);
    expect(comparison.ecart).toBe(0);
    expect(comparison.phrase).toContain("hors zone tendue");
  });

  it("reads the decimal comma, and cents are written the French way", () => {
    const comparison = compareGp1LettingFeesToCaps("Zone tendue (12,40€/m2)", UNDER_2026_SCALE);
    expect(comparison.valeurGp1).toBe(12.4);
    expect(comparison.phrase).toContain("12,40");
    expect(comparison.phrase).toContain("01/01/2026");
  });

  it("keeps the original label word for word: it is what was negotiated", () => {
    const label = "Zone tendue (13€/m2)";
    expect(compareGp1LettingFeesToCaps(label, UNDER_2026_SCALE).libelle).toBe(label);
    expect(compareGp1LettingFeesToCaps(label, UNDER_2026_SCALE).phrase).toContain("zone tendue");
  });
});

describe("the zone of a municipality, and what we accept not knowing", () => {
  it("category 1: tight zone, no reservation, but the A bis zone is mentioned on screen", () => {
    const resolution = feeCapZoneFromTightMarketCategory(1);
    expect(resolution.zone).toBe("tendue");
    expect(resolution.aVerifier).toBe(false);
    expect(resolution.explication).toContain("A bis");
  });

  it("category 2 (tourist municipality): the lowest cap, and a check requested", () => {
    // Whether tourist municipalities belong to the tight zone is not
    // established. Under-billing is legal, over-billing exposes to a refund:
    // when in doubt the lowest cap is used, and flagged.
    const resolution = feeCapZoneFromTightMarketCategory(2);
    expect(resolution.zone).toBe("reste");
    expect(resolution.aVerifier).toBe(true);
    expect(resolution.explication).toContain("touristique");
    expect(lettingFeeCapsForZone(resolution.zone, UNDER_2026_SCALE).redaction).toBe(8.07);
  });

  it("category 0: outside the tight zone, no reservation", () => {
    const resolution = feeCapZoneFromTightMarketCategory(0);
    expect(resolution.zone).toBe("reste");
    expect(resolution.aVerifier).toBe(false);
    expect(resolution.explication.length).toBeGreaterThan(0);
  });

  it("doubt always costs the agency, never the tenant", () => {
    // Both uncertain classifications lead to the same place: a cap lower than
    // or equal to the one that could have applied.
    const doubtfulCap = lettingFeeCapsForZone(feeCapZoneFromTightMarketCategory(2).zone, UNDER_2026_SCALE).redaction;
    expect(doubtfulCap).toBeLessThan(lettingFeeCapsForZone("tendue", UNDER_2026_SCALE).redaction);
    expect(doubtfulCap).toBeLessThan(lettingFeeCapsForZone("tres_tendue", UNDER_2026_SCALE).redaction);
  });
});
