/**
 * Split between main lot and annex lots.
 *
 * Answers a real error: a flat and its storeroom had left merged in a single
 * record ("Numéro du lot : 23, 61" in this bench). The flat's area and the DPE
 * ended up assigned to the cellar.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  MYNOTARY_CONDOMINIUM_RECORD_TYPE,
  MYNOTARY_ANNEX_LOT_RECORD_TYPE,
  lotKeyInDeed,
  lotKey,
  buildCondominiumRecord,
  buildAnnexLotRecord,
  entrustedPropertyDesignation,
  lotDesignation,
  annexLotKind,
  mainRoomCountFromDesignation,
  splitDwellingAndAnnexLots,
  lotCommonPartShares,
} from "../../src/mynotary/mynotary-lot-records";

// The schema is a data file, read and validated rather than imported: the
// base does not compile JSON as a module, and a catalog with an unexpected
// shape must show up here, not go silent.
const CATALOG = z.object({
  type: z.string().optional(),
  questions: z.array(z.object({ id: z.string(), choices: z.array(z.string()).optional() })),
});

type Schema = z.infer<typeof CATALOG>;

const readSchema = (fileName: string) =>
  CATALOG.parse(JSON.parse(readFileSync(new URL(`../../src/mynotary/schemas/${fileName}`, import.meta.url), "utf8")));

const condominiumSchema = readSchema("condominium-record.json");
const annexSchema = readSchema("annex-lot-record.json");

describe("splitting the lots", () => {
  it("does not invent a room count when nothing states it", () => {
    // This number decides the lease type and decency: never a default value.
    expect(mainRoomCountFromDesignation({ num: "9", nature: "Cave" })).toBeNull();
    expect(mainRoomCountFromDesignation({ num: "10", nature: "Garage" })).toBeNull();
    expect(mainRoomCountFromDesignation(null)).toBeNull();
    // A lot number must not be taken for a room count.
    expect(mainRoomCountFromDesignation({ num: "318", nature: "Local commercial" })).toBeNull();
    expect(mainRoomCountFromDesignation(undefined)).toBeNull();
  });

  it('reads "de type 3" when the deed does not write the joined short form', () => {
    // "T3" is the common form, "type 3" is another: both describe the same
    // dwelling, and one of them must not cost a re-reading.
    expect(mainRoomCountFromDesignation({ num: "5", nature: "Logement de type 3" })).toBe(3);
  });

  it("counts the rooms from the designation when the deed does not name the kind", () => {
    // Kind cut off (missing page, end of page): the designation still carries
    // the number, and the lease must not lose it.
    expect(
      mainRoomCountFromDesignation({ num: "8", nature: null, description: "un appartement de quatre pièces principales" })
    ).toBe(4);
  });

  it("rejects a number outside any dwelling scale", () => {
    // Better an empty field, which the manager fills in, than a zero or a
    // fifteen that would go to the lease as is.
    expect(mainRoomCountFromDesignation({ num: "6", nature: "Appartement T0" })).toBeNull();
    expect(mainRoomCountFromDesignation({ num: "7", nature: "Immeuble", description: "de 15 pieces" })).toBeNull();
  });

  it("keys a lot without number by its ORIGINAL rank in the deed", () => {
    // The trap: filtering first then numbering renumbers the list and excludes
    // one lot instead of another. Here the unticked lot is the deed's 3rd.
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

  it("⚠⚠ lotKeyInDeed: the key of a KEPT annex is the deed's, never its rank among the kept ones", () => {
    // The sending remembers each annex's MyNotary record by this key: once the
    // first annex was unticked on the next send, rank "0 among the kept ones"
    // pointed at the parking instead of the storeroom (15/09/2026).
    const lots = [
      { num: "23", nature: "Appartement" },
      { num: "61", nature: "Cellier" },
      { num: "7", nature: "Parking" },
      { num: "", nature: "Cave" },
    ];
    const { annexes } = splitDwellingAndAnnexLots(lots, ["num:61"]);
    // The kept ones are [parking, cellar]: the parking is at rank 0 of the kept
    // ones, but its key is the deed's.
    expect(annexes.map((a) => lotKeyInDeed(lots, a))).toEqual(["num:7", "rang:3"]);
    expect(lotKeyInDeed(lots, lots[1])).toBe("num:61");
    // A copied lot (same content, other object) finds its place by its content.
    expect(lotKeyInDeed(lots, { num: "", nature: "Cave" })).toBe("rang:3");
    // A lot foreign to the deed: by its number if it has one, otherwise at the end of the list.
    expect(lotKeyInDeed(lots, { num: "42", nature: "Grenier" })).toBe("num:42");
    expect(lotKeyInDeed(lots, { num: "", nature: "Grenier" })).toBe("rang:4");
    expect(lotKeyInDeed(null, { num: "", nature: "Grenier" })).toBe("rang:0");
  });

  it("takes the first lot when no kind is given", () => {
    // A deed that only writes "lot n° 23" must not produce a mandate without a
    // let property.
    const { principal, annexes } = splitDwellingAndAnnexLots([
      { num: "23", nature: null },
      { num: "61", nature: null },
    ]);
    expect(principal?.num).toBe("23");
    expect(annexes).toHaveLength(1);
  });

  it("drops a reading line with no number, no kind and no designation", () => {
    // A reading sometimes returns an empty line. It must neither become a lot
    // of the mandate nor take the dwelling's place at the top of the list.
    const { principal, annexes } = splitDwellingAndAnnexLots([
      { num: "", nature: null },
      { num: "23", nature: "Appartement T3" },
      { num: "61", nature: "Cellier" },
    ]);
    expect(principal?.num).toBe("23");
    expect(annexes.map((a) => a.num)).toEqual(["61"]);
  });

  it("finds a copied lot by its designation, even without a read kind", () => {
    // A reading assembled twice returns other objects for the same deed. The
    // key must stay the deed's, otherwise the storeroom's MyNotary record
    // receives another lot's content by PUT.
    const deedLots = [
      { num: "23", nature: "Appartement", description: "un appartement de deux pièces" },
      { num: "", nature: null, description: "un cellier attenant" },
    ];
    expect(lotKeyInDeed(deedLots, { num: "", nature: null, description: "un cellier attenant" })).toBe("rang:1");
    // A designation the deed does not carry: at the end of the list, never in
    // place of an existing lot.
    expect(lotKeyInDeed(deedLots, { num: "", nature: null, description: "un grenier aménagé" })).toBe("rang:2");
  });
});

describe("kind of an annex lot", () => {
  it("reads the kind in the designation when the deed does not name it", () => {
    // The kind may be missing without an error: a cut page, and the deed no
    // longer says what the lot is. The designation still says it.
    expect(
      annexLotKind({ num: "12", nature: null, description: "au premier sous-sol, une cave portant le numéro 3 au plan" })
    ).toBe("nature_bien_cave");
    expect(annexLotKind({ num: "13", nature: null, description: "un box fermé" })).toBe("nature_bien_garage");
    expect(annexLotKind({ num: "14", nature: null })).toBe("nature_bien_autre");
  });

  it("only produces values MyNotary accepts", () => {
    // The usual trap: a value outside the list is accepted by their API then
    // silently dropped.
    const definition = annexSchema.questions.find((q) => q.id === "nature_bien");
    expect(definition?.choices).toBeTruthy();
    for (const nature of ["Cellier", "Cave", "Garage", "Parking", "Local", "Jardin", ""]) {
      expect(definition!.choices).toContain(annexLotKind({ num: "1", nature }));
    }
  });
});

describe("the common part shares of THIS lot, and of this lot only", () => {
  it("keeps the share read in the deed when it is there", () => {
    expect(lotCommonPartShares({ num: "14", nature: "Appartement", tantiemes: " 156/10000 " })).toBe("156/10000");
  });

  it("⚠ gives the flat its own and the garage its own", () => {
    // The agency's request of 16/08/2026: "you give the flat's, not the garage's,
    // both are needed". Each share goes on ITS record.
    expect(lotCommonPartShares({ num: "14", nature: "Appartement", tantiemes: "156/10000" })).toBe("156/10000");
    expect(lotCommonPartShares({ num: "37", nature: "Garage", tantiemes: "24/10000" })).toBe("24/10000");
  });

  it("falls back on the designation when the kept reading lacks the field", () => {
    // Readings from before 16/08 lack this field: the fraction is then in the
    // designation, written in words then in digits.
    const lot = {
      num: "14",
      nature: "Appartement",
      description:
        "Un appartement de deux pièces avec cuisine. Et les cent cinquante-six /dix millièmes (156 /10000 èmes) des parties communes générales.",
    };
    expect(lotCommonPartShares(lot)).toBe("156/10000");
  });

  it("ignores a blank field and still reads the designation", () => {
    const lot = {
      num: "37",
      nature: "Garage",
      tantiemes: "   ",
      description: "un garage. Et les 24/10000 èmes des parties communes.",
    };
    expect(lotCommonPartShares(lot)).toBe("24/10000");
  });

  it("⚠ refuses to decide when the designation carries SEVERAL fractions", () => {
    // General and special cannot be told apart without reading the deed, and
    // guessing is forbidden: a wrong share falsifies the charge statement.
    const lot = {
      num: "14",
      nature: "Appartement",
      description: "Et les 156/10000 des parties communes générales, et les 250/1000 des parties communes spéciales.",
    };
    expect(lotCommonPartShares(lot)).toBeNull();
  });

  it("returns nothing when neither the field nor the designation carries a fraction", () => {
    expect(lotCommonPartShares({ num: "7", nature: "Cave", tantiemes: null })).toBeNull();
    expect(lotCommonPartShares({ num: "7", nature: "Cave", description: "au sous-sol, portant le numéro 3 au plan" })).toBeNull();
  });
});

describe("the designation of a lot, as printed in the mandate", () => {
  it("assembles the number, the kind then the deed's description", () => {
    const text = lotDesignation({
      num: "14",
      nature: "appartement",
      description: "Dans le Bâtiment C - escalier 1, un appartement de deux pièces avec cuisine",
    });
    expect(text).toBe("Lot n° 14 (appartement) : Dans le Bâtiment C - escalier 1, un appartement de deux pièces avec cuisine");
  });

  it("writes the kind in plain text when the deed does not number the lot", () => {
    expect(lotDesignation({ num: "", nature: "garage", description: "au second sous-sol" })).toBe("garage : au second sous-sol");
  });

  it("settles for the number when the deed does not state the kind", () => {
    expect(lotDesignation({ num: "23", nature: null, description: "portant le numéro 8 au plan" })).toBe(
      "Lot n° 23 : portant le numéro 8 au plan"
    );
  });

  it("returns the description alone when the lot has neither number nor kind", () => {
    expect(lotDesignation({ num: "", nature: "   ", description: "une cave au sous-sol" })).toBe("une cave au sous-sol");
  });

  it("returns nothing rather than punctuation without content", () => {
    expect(lotDesignation({ num: "", nature: null })).toBe("");
  });
});

describe("the designation of the entrusted property", () => {
  const LOTS = [
    { num: "37", nature: "garage", description: "au second sous-sol un garage portant le numéro 5 au plan" },
    { num: "14", nature: "appartement", description: "un appartement de deux pièces avec cuisine" },
  ];

  it("⚠⚠ puts the dwelling first, then each of its annexes", () => {
    // Defect seen by the agency on 17/08/2026: under "Désignation du logement et
    // des annexes", the screen showed the property's ADDRESS complement. The
    // designation is what the deed says about EACH lot, the dwelling first.
    expect(entrustedPropertyDesignation(LOTS)).toBe(
      "Lot n° 14 (appartement) : un appartement de deux pièces avec cuisine ; Lot n° 37 (garage) : au second sous-sol un garage portant le numéro 5 au plan"
    );
  });

  it("separates two lots with a semicolon, never with one more comma", () => {
    // Designations are already full of commas ("un hall d'entrée, une cuisine,
    // un séjour"): one more would make the boundary invisible.
    expect(entrustedPropertyDesignation(LOTS)).toContain(" ; ");
  });

  it("⚠ leaves out the lot the owner does not entrust to the agency", () => {
    // Otherwise the agency would commit in the mandate to a property it does not manage.
    const text = entrustedPropertyDesignation(LOTS, ["num:37"]);
    expect(text).toBe("Lot n° 14 (appartement) : un appartement de deux pièces avec cuisine");
    expect(text).not.toContain("garage");
  });

  it("makes up no designation when the deed details no lot", () => {
    expect(entrustedPropertyDesignation([])).toBeNull();
    expect(entrustedPropertyDesignation(null)).toBeNull();
    expect(entrustedPropertyDesignation(undefined)).toBeNull();
  });

  it("returns nothing either when the read designation is only blanks", () => {
    expect(entrustedPropertyDesignation([{ num: "", nature: null, description: "   " }])).toBeNull();
  });
});

describe("the record of an annex lot", () => {
  const ADDRESS = {
    numero: "12",
    rue: "rue des Tilleuls Bleus",
    codePostal: "99123",
    ville: "Villeneuve-les-Essais",
    pays: "FR",
  };

  it("carries the address, number, kind and designation of the lot", () => {
    const record = buildAnnexLotRecord(
      { num: "61", nature: "Cellier", description: "au sous-sol, portant le numéro 4 au plan" },
      ADDRESS
    );
    expect(record.adresse).toEqual(ADDRESS);
    expect(record.numero_lot).toBe("61");
    expect(record.nature_bien).toBe("nature_bien_cellier");
    expect(record.designation).toBe("Lot n° 61 (Cellier) : au sous-sol, portant le numéro 4 au plan");
  });

  it("⚠⚠ carries NO living area and NO diagnosis: a cellar has none", () => {
    // The founding incident: merged in a single record, the storeroom
    // inherited the flat's living area and DPE.
    const record = buildAnnexLotRecord({ num: "61", nature: "Cave" }, ADDRESS);
    for (const forbidden of ["surface_habitable", "surface_carrez", "dpe", "dpe_classe", "diagnostics", "loyer_reference"]) {
      expect(Object.keys(record)).not.toContain(forbidden);
    }
  });

  it("carries the share of THIS annex lot, not the dwelling's", () => {
    // The agency's finding of 16/08: the garage left without its shares although
    // the field exists at MyNotary.
    const record = buildAnnexLotRecord({ num: "37", nature: "Garage", tantiemes: "24/10000" }, ADDRESS);
    expect(record.parties_communes_generales).toBe("24/10000");
  });

  it("⚠ leaves empty a field the file does not fill", () => {
    // MyNotary silently drops what it cannot read: an empty field gets fixed
    // on screen, a wrongly filled one goes to the mandate.
    const record = buildAnnexLotRecord({ num: "", nature: "Cave" }, null);
    expect(Object.keys(record)).not.toContain("adresse");
    expect(Object.keys(record)).not.toContain("numero_lot");
    expect(Object.keys(record)).not.toContain("parties_communes_generales");
    expect(record.nature_bien).toBe("nature_bien_cave");
  });

  it("only sets identifiers the annex lot schema knows", () => {
    // The usual trap: an identifier outside the catalog is accepted by their
    // API then silently dropped.
    const known = new Set(annexSchema.questions.map((q) => q.id));
    const record = buildAnnexLotRecord({ num: "7", nature: "Parking", tantiemes: "19/10000" }, ADDRESS);
    expect(Object.keys(record).length).toBeGreaterThan(0);
    for (const id of Object.keys(record)) expect(known.has(id)).toBe(true);
  });
});

describe("the condominium record", () => {
  const BUILDING_ADDRESS = {
    numero: "12",
    rue: "rue des Tilleuls Bleus",
    codePostal: "99123",
    ville: "Villeneuve-les-Essais",
    pays: "FR",
  };
  const MANAGING_AGENT_ADDRESS = {
    numero: "3",
    rue: "allée de l'Essai",
    codePostal: "99124",
    ville: "Bourg-Imaginaire",
    pays: "FR",
  };

  it("ticks the residence name box before writing the name", () => {
    // At MyNotary the name is gated by its own box: the name alone would stay
    // invisible on their screen.
    const record = buildCondominiumRecord({ nom: "  LES JARDINS D'ESSAI  ", adresse: BUILDING_ADDRESS });
    expect(record.residence_nom_ajout).toBe("oui");
    expect(record.denomination).toBe("LES JARDINS D'ESSAI");
    expect(record.adresse).toEqual(BUILDING_ADDRESS);
  });

  it("leaves everything empty when the file does not name the condominium", () => {
    const record = buildCondominiumRecord({ nom: "   " });
    expect(Object.keys(record)).not.toContain("residence_nom_ajout");
    expect(Object.keys(record)).not.toContain("denomination");
    expect(Object.keys(record)).not.toContain("adresse");
  });

  it('⚠ declares "registered" ONLY when the number was read', () => {
    // Answering "oui" without the number, or "non" without checking, would be
    // a groundless statement.
    const withNumber = buildCondominiumRecord({ immatriculation: " AA 1234 567 " });
    expect(withNumber.immatriculation_statut).toBe("oui");
    expect(withNumber.numero_immatriculation).toBe("AA 1234 567");
    const withoutNumber = buildCondominiumRecord({ immatriculation: null });
    expect(Object.keys(withoutNumber)).not.toContain("immatriculation_statut");
    expect(Object.keys(withoutNumber)).not.toContain("numero_immatriculation");
  });

  it("takes the managing agent as the service charge statement names it", () => {
    const record = buildCondominiumRecord({
      nom: "LES JARDINS D'ESSAI",
      syndic: { nom: " CABINET ESSAI GESTION ", adresse: MANAGING_AGENT_ADDRESS, telephone: "01 23 45 67 89" },
    });
    expect(record.syndic_presence).toBe("oui");
    expect(record.syndic_nom_libre).toBe("CABINET ESSAI GESTION");
    expect(record.syndic_nom_libre_adresse).toEqual(MANAGING_AGENT_ADDRESS);
    expect(record.syndic_nom_telephone).toBe("+33123456789");
  });

  it("declares no managing agent when neither the statement nor GP1 names one", () => {
    // A phone without a name designates no one: the managing agent field stays
    // open for the manager.
    const record = buildCondominiumRecord({ nom: "LES JARDINS D'ESSAI", syndic: { nom: null, telephone: "01 23 45 67 89" } });
    expect(Object.keys(record)).not.toContain("syndic_presence");
    expect(Object.keys(record)).not.toContain("syndic_nom_libre");
    expect(Object.keys(record)).not.toContain("syndic_nom_telephone");
  });

  it("⚠ does not send a phone number they could not read", () => {
    // Lesson from the nationality field (28/07): an unrecognised format is
    // silently dropped, and no one sees the field stayed empty.
    const international = buildCondominiumRecord({
      syndic: { nom: "CABINET ESSAI GESTION", telephone: "+33 1 23 45 67 89" },
    });
    expect(international.syndic_nom_telephone).toBe("+33123456789");
    const dubious = buildCondominiumRecord({ syndic: { nom: "CABINET ESSAI GESTION", telephone: "12 34" } });
    expect(Object.keys(dubious)).not.toContain("syndic_nom_telephone");
    const empty = buildCondominiumRecord({ syndic: { nom: "CABINET ESSAI GESTION", telephone: "" } });
    expect(Object.keys(empty)).not.toContain("syndic_nom_telephone");
    const silent = buildCondominiumRecord({ syndic: { nom: "CABINET ESSAI GESTION" } });
    expect(Object.keys(silent)).not.toContain("syndic_nom_telephone");
    expect(Object.keys(silent)).not.toContain("syndic_nom_libre_adresse");
  });

  it("only sets identifiers and values the condominium schema knows", () => {
    const known = new Map(condominiumSchema.questions.map((q) => [q.id, q.choices]));
    const record = buildCondominiumRecord({
      nom: "LES JARDINS D'ESSAI",
      immatriculation: "AA 1234 567",
      adresse: BUILDING_ADDRESS,
      syndic: { nom: "CABINET ESSAI GESTION", adresse: MANAGING_AGENT_ADDRESS, telephone: "01 23 45 67 89" },
    });
    expect(Object.keys(record).length).toBeGreaterThan(0);
    for (const [id, value] of Object.entries(record)) {
      expect(known.has(id)).toBe(true);
      const choices = known.get(id);
      if (choices?.length) expect(choices).toContain(value);
    }
  });
});

describe("the reference schemas really are MyNotary's", () => {
  it("both record types are the ones read from GET /records/types", () => {
    expect(annexSchema.type).toBe(MYNOTARY_ANNEX_LOT_RECORD_TYPE);
    expect(condominiumSchema.type).toBe(MYNOTARY_CONDOMINIUM_RECORD_TYPE);
  });

  it("the annex lot and the condominium carry the expected fields", () => {
    const ids = (s: Schema) => new Set(s.questions.map((q) => q.id));
    const annexIds = ids(annexSchema);
    const condominiumIds = ids(condominiumSchema);
    for (const id of ["adresse", "numero_lot", "designation", "nature_bien"]) {
      expect(annexIds.has(id)).toBe(true);
    }
    for (const id of ["adresse", "denomination", "usage", "numero_immatriculation"]) {
      expect(condominiumIds.has(id)).toBe(true);
    }
  });
});
