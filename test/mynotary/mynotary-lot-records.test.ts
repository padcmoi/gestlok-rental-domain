/**
 * Splitting the main lot from the ancillary lots.
 *
 * Answers a real error: a flat and its storeroom had gone out merged into
 * a single record (« Numéro du lot : 23, 61 » in this bench). The flat's
 * surface area and the DPE ended up assigned to the cellar.
 */
import { describe, expect, it } from "vitest";
import {
  lotKeyInDeed,
  lotKey,
  annexLotKind,
  mainRoomCountFromDesignation,
  splitDwellingAndAnnexLots,
} from "../../src/mynotary/mynotary-lot-records";
import condominiumSchema from "../../src/mynotary/schemas/condominium-record.json";
import annexLotSchema from "../../src/mynotary/schemas/annex-lot-record.json";

type Schema = { questions: Array<{ id: string; choices?: string[] }> };

describe("splitting the lots", () => {
  it("keeps the flat as main lot and the storeroom as ancillary", () => {
    const { principal, annexes } = splitDwellingAndAnnexLots([
      { num: "23", nature: "Appartement T3" },
      { num: "61", nature: "Cellier" },
    ]);
    expect(principal?.num).toBe("23");
    expect(annexes.map((a) => a.num)).toEqual(["61"]);
  });

  it("is not fooled by the ORDER of the lots in the deed", () => {
    // Nothing obliges a deed to start with the dwelling.
    const { principal, annexes } = splitDwellingAndAnnexLots([
      { num: "12", nature: "Cave" },
      { num: "7", nature: "Parking" },
      { num: "45", nature: "Appartement de trois pièces" },
    ]);
    expect(principal?.num).toBe("45");
    expect(annexes.map((a) => a.num).sort()).toEqual(["12", "7"]);
  });

  it("deduces the number of rooms from the lot description", () => {
    // Real case: the engine had read « 3 » on one upload and nothing on the next,
    // for the SAME deed. The description, however, does not change.
    expect(mainRoomCountFromDesignation({ num: "26", nature: "Appartement T3" })).toBe(3);
    expect(mainRoomCountFromDesignation({ num: "1", nature: "Appartement de type F4" })).toBe(4);
    expect(mainRoomCountFromDesignation({ num: "2", nature: "Appartement", description: "de trois pièces" })).toBe(3);
    expect(mainRoomCountFromDesignation({ num: "3", nature: "Appartement 5 pièces" })).toBe(5);
    // A studio is ONE main room, never zero.
    expect(mainRoomCountFromDesignation({ num: "4", nature: "Studio meublé" })).toBe(1);
  });

  it("does not invent a number of rooms when nothing says so", () => {
    // This number determines the lease type and decency: never a default
    // value.
    expect(mainRoomCountFromDesignation({ num: "9", nature: "Cave" })).toBeNull();
    expect(mainRoomCountFromDesignation({ num: "10", nature: "Garage" })).toBeNull();
    expect(mainRoomCountFromDesignation(null)).toBeNull();
    // A lot number must not be taken for a number of rooms.
    expect(mainRoomCountFromDesignation({ num: "318", nature: "Local commercial" })).toBeNull();
  });

  it("excludes from the mandate a lot the landlord unticked", () => {
    // Real target case: the flat is entrusted to management, not the garage.
    const lots = [
      { num: "318", nature: "Appartement T2" },
      { num: "241", nature: "Garage" },
      { num: "242", nature: "Garage" },
    ];
    const { principal, annexes } = splitDwellingAndAnnexLots(lots, ["num:241"]);
    expect(principal?.num).toBe("318");
    expect(annexes.map((a) => a.num)).toEqual(["242"]);
  });

  it("can also exclude the dwelling itself", () => {
    // The landlord entrusts ONLY the garage: it becomes the main
    // lot. Refusing this case would produce a mandate without a property.
    const { principal, annexes } = splitDwellingAndAnnexLots(
      [
        { num: "318", nature: "Appartement T2" },
        { num: "241", nature: "Garage" },
      ],
      ["num:318"]
    );
    expect(principal?.num).toBe("241");
    expect(annexes).toEqual([]);
  });

  it("identifies a lot without a number by its ORIGINAL rank in the deed", () => {
    // The trap: filtering first then numbering renumbers the list and excludes
    // one lot for another. Here the unticked lot is the 3rd of the deed.
    const lots = [
      { num: "", nature: "Appartement" },
      { num: "", nature: "Cave" },
      { num: "", nature: "Parking" },
    ];
    expect(lotKey(lots[2], 2)).toBe("rang:2");
    const { principal, annexes } = splitDwellingAndAnnexLots(lots, ["rang:2"]);
    expect(principal?.nature).toBe("Appartement");
    expect(annexes.map((a) => a.nature)).toEqual(["Cave"]);
  });

  it("⚠⚠ lotKeyInDeed: the key of a KEPT ancillary lot is its deed key, never its rank among the kept ones", () => {
    // The sending stores the MyNotary record of each ancillary lot under this key: when the
    // first ancillary lot was unticked on the next resend, the rank « 0 parmi les
    // retenues » pointed to the parking space instead of the storeroom (15/09/2026).
    const lots = [
      { num: "23", nature: "Appartement" },
      { num: "61", nature: "Cellier" },
      { num: "7", nature: "Parking" },
      { num: "", nature: "Cave" },
    ];
    const { annexes } = splitDwellingAndAnnexLots(lots, ["num:61"]);
    // The kept lots are [parking, cellar]: the parking space is at rank 0 of the kept ones,
    // but its key is the deed one.
    expect(annexes.map((a) => lotKeyInDeed(lots, a))).toEqual(["num:7", "rang:3"]);
    expect(lotKeyInDeed(lots, lots[1])).toBe("num:61");
    // A copied lot (same content, other object) finds its place by its content.
    expect(lotKeyInDeed(lots, { num: "", nature: "Cave" })).toBe("rang:3");
    // A lot foreign to the deed: by its number if it has one, otherwise at the end of the list.
    expect(lotKeyInDeed(lots, { num: "42", nature: "Grenier" })).toBe("num:42");
    expect(lotKeyInDeed(lots, { num: "", nature: "Grenier" })).toBe("rang:4");
    expect(lotKeyInDeed(null, { num: "", nature: "Grenier" })).toBe("rang:0");
  });

  it("keeps any lot unknown to the excluded list", () => {
    // A reread deed can reveal one more lot: it must be KEPT, never
    // silently forgotten. Only the exceptions are stored.
    const { principal, annexes } = splitDwellingAndAnnexLots(
      [
        { num: "318", nature: "Appartement T2" },
        { num: "999", nature: "Cave" },
      ],
      ["num:241"]
    );
    expect(principal?.num).toBe("318");
    expect(annexes.map((a) => a.num)).toEqual(["999"]);
  });

  it("recognises the dwelling regardless of accents and case", () => {
    expect(splitDwellingAndAnnexLots([{ num: "1", nature: "MAISON D'HABITATION" }]).principal?.num).toBe("1");
    expect(splitDwellingAndAnnexLots([{ num: "2", nature: "Studio meublé" }]).principal?.num).toBe("2");
  });

  it("takes the first lot when no kind is specified", () => {
    // A deed that only writes « lot n° 23 » must not produce a
    // mandate without a let property.
    const { principal, annexes } = splitDwellingAndAnnexLots([{ num: "23" }, { num: "61" }] as never);
    expect(principal?.num).toBe("23");
    expect(annexes).toHaveLength(1);
  });

  it("builds nothing out of nothing", () => {
    expect(splitDwellingAndAnnexLots([]).principal).toBeNull();
    expect(splitDwellingAndAnnexLots(null).principal).toBeNull();
    expect(splitDwellingAndAnnexLots(undefined).annexes).toEqual([]);
  });
});

describe("kind of an ancillary lot", () => {
  it("files each ancillary lot under the right MyNotary category", () => {
    expect(annexLotKind({ num: "1", nature: "Cellier" })).toBe("nature_bien_cellier");
    expect(annexLotKind({ num: "2", nature: "Cave" })).toBe("nature_bien_cave");
    expect(annexLotKind({ num: "3", nature: "Garage fermé" })).toBe("nature_bien_garage");
    expect(annexLotKind({ num: "4", nature: "Emplacement de stationnement" })).toBe("nature_bien_parking");
    expect(annexLotKind({ num: "5", nature: "Local commercial" })).toBe("nature_bien_local");
    expect(annexLotKind({ num: "6", nature: "Jardin privatif" })).toBe("nature_bien_autre");
  });

  it("only produces values MyNotary accepts", () => {
    // The usual trap: an off-list value is accepted by their API
    // then silently discarded.
    const def = (annexLotSchema as Schema).questions.find((q) => q.id === "nature_bien");
    expect(def?.choices).toBeTruthy();
    for (const nature of ["Cellier", "Cave", "Garage", "Parking", "Local", "Jardin", ""]) {
      expect(def!.choices).toContain(annexLotKind({ num: "1", nature }));
    }
  });
});

describe("the reference schemas really are MyNotary ones", () => {
  it("the ancillary lot and the co-ownership carry the expected fields", () => {
    const ids = (s: unknown) => new Set((s as Schema).questions.map((q) => q.id));
    const annex = ids(annexLotSchema);
    const condominium = ids(condominiumSchema);
    for (const id of ["adresse", "numero_lot", "designation", "nature_bien"]) {
      expect(annex.has(id)).toBe(true);
    }
    for (const id of ["adresse", "denomination", "usage", "numero_immatriculation"]) {
      expect(condominium.has(id)).toBe(true);
    }
  });
});
