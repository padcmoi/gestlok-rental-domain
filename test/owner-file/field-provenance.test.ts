import { describe, expect, it } from "vitest";

import {
  fieldOriginLabel,
  markFieldOrigin,
  markManuallyEnteredFields,
  fieldOriginOf,
  setFieldWithOrigin,
  type FieldOrigins,
} from "../../src/owner-file/field-provenance";

const DPE = { type: "piece" as const, piece: "diag.dpe", libelle: "le DPE" };
const DEED = { type: "piece" as const, piece: "bien.acte", libelle: "l'acte" };
const GP1 = { type: "gp1" as const, champGp1: "loyer_hc" };

describe("registry of origins", () => {
  it("writes the value and its origin in the same move", () => {
    const r = setFieldWithOrigin({ surface: null as number | null }, {}, "bien.surface", "surface", 58.3, DPE);
    expect(r.etat.surface).toBe(58.3);
    expect(fieldOriginOf(r.origines, "bien.surface")?.source).toEqual(DPE);
  });

  it("« remplir si vide » does not touch a field already filled", () => {
    const start = { surface: 63.85 };
    const origins = markFieldOrigin({}, "bien.surface", DEED);
    const r = setFieldWithOrigin(start, origins, "bien.surface", "surface", 58.3, DPE, "remplir-si-vide");
    expect(r.etat.surface).toBe(63.85);
    expect(fieldOriginOf(r.origines, "bien.surface")?.source).toEqual(DEED);
  });

  it("keeps a trace of what a value displaced", () => {
    const origins = markFieldOrigin({}, "bien.surface", DEED);
    const r = setFieldWithOrigin({ surface: 63.85 }, origins, "bien.surface", "surface", 62.9, DPE);
    const origin = fieldOriginOf(r.origines, "bien.surface");
    expect(origin?.source).toEqual(DPE);
    expect(origin?.remplace).toEqual({ valeur: 63.85, source: DEED });
  });

  it("an EMPTY value never displaces a written one", () => {
    const origins = markFieldOrigin({}, "bien.surface", DEED);
    const r = setFieldWithOrigin({ surface: 63.85 }, origins, "bien.surface", "surface", null, GP1);
    expect(r.etat.surface).toBe(63.85);
    expect(fieldOriginOf(r.origines, "bien.surface")?.source).toEqual(DEED);
  });

  it("modifies nothing in place", () => {
    const start = { surface: null as number | null };
    const origins: FieldOrigins = {};
    setFieldWithOrigin(start, origins, "bien.surface", "surface", 58.3, DPE);
    expect(start.surface).toBeNull();
    expect(Object.keys(origins)).toHaveLength(0);
  });

  it("marks a checkbox set by default", () => {
    const origins = markFieldOrigin({}, "lots.num:12.retenu", {
      type: "defaut",
      motif: "tous les lots de l'acte sont retenus tant que rien ne dit le contraire",
    });
    expect(fieldOriginOf(origins, "lots.num:12.retenu")?.source.type).toBe("defaut");
    expect(fieldOriginLabel(fieldOriginOf(origins, "lots.num:12.retenu"))).toMatch(/défaut/);
  });

  it("marks a recomputed amount, which comes from neither a document nor GP1", () => {
    const origins = markFieldOrigin({}, "honoraires.locataire", {
      type: "calcul",
      formule: "surface × plafond de la zone",
      depuis: ["bien.surface", "bien.zone"],
    });
    expect(fieldOriginLabel(fieldOriginOf(origins, "honoraires.locataire"))).toMatch(/Calculé/);
  });
});

describe("switch to manual entry after a correction", () => {
  const paths: Record<string, string> = { surface: "bien.surface", pieces: "bien.pieces" };
  const pathFor = (key: string) => paths[key] ?? null;

  it("marks ONLY the modified fields", () => {
    // Defect found in the 05/08 inventory: a surface typed by hand kept
    // showing « diag », because nothing cleaned up the origin.
    let origins = markFieldOrigin({}, "bien.surface", DPE);
    origins = markFieldOrigin(origins, "bien.pieces", DEED);

    const before = { surface: 58.3, pieces: 3 };
    const after = { surface: 80, pieces: 3 };
    const r = markManuallyEnteredFields(origins, before, after, pathFor, "2026-08-05T19:00:00Z");

    expect(fieldOriginOf(r, "bien.surface")?.source.type).toBe("saisie");
    // The number of rooms did not move: its origin stays the deed.
    expect(fieldOriginOf(r, "bien.pieces")?.source).toEqual(DEED);
  });

  it("keeps what the manual entry displaced, and where it came from", () => {
    const origins = markFieldOrigin({}, "bien.surface", DPE);
    const r = markManuallyEnteredFields(origins, { surface: 58.3 }, { surface: 80 }, pathFor, "2026-08-05T19:00:00Z");
    expect(fieldOriginOf(r, "bien.surface")?.remplace).toEqual({ valeur: 58.3, source: DPE });
  });

  it("validating a block without changing anything turns no reading into a manual entry", () => {
    const origins = markFieldOrigin({}, "bien.surface", DPE);
    const r = markManuallyEnteredFields(origins, { surface: 58.3 }, { surface: 58.3 }, pathFor, "2026-08-05T19:00:00Z");
    expect(fieldOriginOf(r, "bien.surface")?.source).toEqual(DPE);
  });
});
