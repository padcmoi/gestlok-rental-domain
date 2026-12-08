import { describe, expect, it } from "vitest";
import {
  isFillableValue,
  fieldOriginLabel,
  markFieldOrigin,
  markManuallyEnteredFields,
  fieldOriginOf,
  setFieldWithOrigin,
  type OriginSource,
} from "../../src/owner-file/field-provenance";

const DPE = { type: "piece" as const, piece: "diag.dpe", libelle: "le DPE" };
const DEED = { type: "piece" as const, piece: "bien.acte", libelle: "l'acte" };
const GP1 = { type: "gp1" as const, champGp1: "loyer_hc" };

const BYLAWS = {
  type: "piece",
  piece: "copro.reglement",
  libelle: "le règlement de copropriété",
} satisfies OriginSource;
const BY_DEFAULT = {
  type: "defaut",
  motif: "premier lot de l'acte retenu tant que rien ne dit le contraire",
} satisfies OriginSource;
const COMPUTATION = {
  type: "calcul",
  formule: "tantièmes du lot ÷ tantièmes de l'immeuble",
  depuis: ["lots.num:12.tantiemes", "copro.tantiemes"],
} satisfies OriginSource;
const WHEN = "2026-08-05T19:00:00Z";
const MANUAL_ENTRY = { type: "saisie", quand: WHEN } satisfies OriginSource;

describe("what counts as a gap", () => {
  // « Remplir si vide » only fills what `isFillableValue` declares empty: this
  // single function decides what a reading is allowed to overwrite.

  it("a blank string is a gap, a text is not", () => {
    expect(isFillableValue("")).toBe(true);
    expect(isFillableValue("   ")).toBe(true);
    expect(isFillableValue("cave")).toBe(false);
  });

  it("a list without items is a gap, a list of one lot is not", () => {
    expect(isFillableValue([])).toBe(true);
    expect(isFillableValue(["num:12"])).toBe(false);
  });

  it("nothing set is a gap, whether null or undefined", () => {
    expect(isFillableValue(null)).toBe(true);
    expect(isFillableValue(undefined)).toBe(true);
  });

  it("⚠ zero and « non » are ANSWERS, not gaps", () => {
    // A 0 € security deposit on a mobility lease, an unticked box: filling
    // them by default would replace a decision with a guessed value.
    expect(isFillableValue(0)).toBe(false);
    expect(isFillableValue(false)).toBe(false);
  });
});

describe("path the registry knows nothing about", () => {
  it("returns null rather than an invented origin", () => {
    expect(fieldOriginOf({}, "bien.surface")).toBeNull();
    expect(fieldOriginOf(markFieldOrigin({}, "bien.surface", DEED), "bien.cadastre.section")).toBeNull();
  });
});

describe("setFieldWithOrigin: what gets filled, and what it displaces", () => {
  it("« remplir si vide » fills a field left blank", () => {
    const r = setFieldWithOrigin({ nature: "   " }, {}, "lots.num:12.nature", "nature", "cave", BYLAWS, "remplir-si-vide");
    expect(r.etat.nature).toBe("cave");
    expect(fieldOriginOf(r.origines, "lots.num:12.nature")?.source).toEqual(BYLAWS);
  });

  it("« remplir si vide » also fills a list left empty", () => {
    const start: { lots: string[] } = { lots: [] };
    const r = setFieldWithOrigin(start, {}, "lots.retenus", "lots", ["num:12"], BYLAWS, "remplir-si-vide");
    expect(r.etat.lots).toEqual(["num:12"]);
  });

  it("filling emptiness with emptiness still writes an origin", () => {
    // "Nothing comes from nowhere": a box left empty by default is still a
    // decision taken in the user's place, it is declared.
    const start: { nature: string | null } = { nature: null };
    const r = setFieldWithOrigin(start, {}, "lots.num:12.nature", "nature", null, BY_DEFAULT);
    expect(r.etat.nature).toBeNull();
    expect(fieldOriginOf(r.origines, "lots.num:12.nature")?.source).toEqual(BY_DEFAULT);
  });

  it("declares nothing displaced when the marked field was still empty", () => {
    // The lot is pre-ticked by default, the bylaws then give its nature: there
    // was NO value to displace, « remplace » must stay empty.
    const origins = markFieldOrigin({}, "lots.num:12.nature", BY_DEFAULT);
    const r = setFieldWithOrigin({ nature: "" }, origins, "lots.num:12.nature", "nature", "cave", BYLAWS);
    const origin = fieldOriginOf(r.origines, "lots.num:12.nature");
    expect(origin?.source).toEqual(BYLAWS);
    expect(origin?.remplace).toBeNull();
  });

  it("a second pass on a field empty again does not lose what had been displaced", () => {
    // ⚠ « L'acte disait 63,85 » must stay readable after the screen was
    // reopened on a fresh state: the state starts from zero, the registry lasts.
    const origins = markFieldOrigin({}, "bien.surface", DEED);
    const first = setFieldWithOrigin({ surface: 63.85 }, origins, "bien.surface", "surface", 62.9, DPE);
    const reopened: { surface: number | null } = { surface: null };
    const second = setFieldWithOrigin(reopened, first.origines, "bien.surface", "surface", 62.9, DPE);
    expect(fieldOriginOf(second.origines, "bien.surface")?.remplace).toEqual({ valeur: 63.85, source: DEED });
  });
});

describe("marking a value already in place", () => {
  it("re-marking a field does not lose what it had displaced", () => {
    // The surface becomes a computation afterwards: its origin changes, but
    // the deed's 63.85 it had displaced stays recorded.
    const origins = markFieldOrigin({}, "bien.surface", DEED);
    const afterSet = setFieldWithOrigin({ surface: 63.85 }, origins, "bien.surface", "surface", 62.9, DPE).origines;
    const r = markFieldOrigin(afterSet, "bien.surface", COMPUTATION);
    expect(fieldOriginOf(r, "bien.surface")?.source).toEqual(COMPUTATION);
    expect(fieldOriginOf(r, "bien.surface")?.remplace).toEqual({ valeur: 63.85, source: DEED });
  });

  it("re-marking a field that had displaced nothing leaves « remplace » empty", () => {
    const r = markFieldOrigin(markFieldOrigin({}, "lots.num:12.retenu", BY_DEFAULT), "lots.num:12.retenu", MANUAL_ENTRY);
    expect(fieldOriginOf(r, "lots.num:12.retenu")?.source).toEqual(MANUAL_ENTRY);
    expect(fieldOriginOf(r, "lots.num:12.retenu")?.remplace).toBeNull();
  });
});

describe("switch to manual entry: the cases the registry does not track yet", () => {
  const pathFor = (key: string) => (key === "surface" ? "bien.surface" : null);

  it("ignores a modified field with no declared path", () => {
    // Screen fields (open panel, draft) move without saying anything about
    // the file: tracing them would record a path nobody reads.
    const before: { surface: number; volet: boolean } = { surface: 58.3, volet: false };
    const after: { surface: number; volet: boolean } = { surface: 58.3, volet: true };
    const r = markManuallyEnteredFields({}, before, after, pathFor, WHEN);
    expect(Object.keys(r)).toHaveLength(0);
  });

  it("a field left empty then filled by hand declares nothing displaced", () => {
    const origins = markFieldOrigin({}, "bien.surface", BY_DEFAULT);
    const before: { surface: number | null } = { surface: null };
    const after: { surface: number | null } = { surface: 80 };
    const r = markManuallyEnteredFields(origins, before, after, pathFor, WHEN);
    expect(fieldOriginOf(r, "bien.surface")?.source).toEqual({ type: "saisie", quand: WHEN });
    expect(fieldOriginOf(r, "bien.surface")?.remplace).toBeNull();
  });

  it("filling a gap by hand does not lose the replacement already recorded", () => {
    const origins = markFieldOrigin({}, "bien.surface", DEED);
    const displaced = setFieldWithOrigin({ surface: 63.85 }, origins, "bien.surface", "surface", 62.9, DPE).origines;
    const before: { surface: number | null } = { surface: null };
    const after: { surface: number | null } = { surface: 80 };
    const r = markManuallyEnteredFields(displaced, before, after, pathFor, WHEN);
    expect(fieldOriginOf(r, "bien.surface")?.remplace).toEqual({ valeur: 63.85, source: DEED });
  });

  it("a correction on a field with no known origin still records the displaced value", () => {
    // ⚠ 04/08: "why do you lose instructions like that?". Without an origin in
    // the registry, the erased figure is kept under « origine inconnue »,
    // never thrown away.
    const before: { surface: number | null } = { surface: 58.3 };
    const after: { surface: number | null } = { surface: 80 };
    const r = markManuallyEnteredFields({}, before, after, pathFor, WHEN);
    expect(fieldOriginOf(r, "bien.surface")?.remplace).toEqual({
      valeur: 58.3,
      source: { type: "defaut", motif: "origine inconnue" },
    });
  });
});

describe("label shown when hovering the badge", () => {
  it("names the document the value was read in", () => {
    expect(fieldOriginLabel({ source: DPE, remplace: null })).toBe("Lu dans le DPE");
    expect(fieldOriginLabel({ source: BYLAWS, remplace: null })).toBe("Lu dans le règlement de copropriété");
  });

  it("names the partner's GP1 record", () => {
    expect(fieldOriginLabel({ source: GP1, remplace: null })).toBe("Repris de la fiche GP1 du partenaire");
  });

  it("names the manual entry", () => {
    expect(fieldOriginLabel({ source: MANUAL_ENTRY, remplace: null })).toBe("Saisi à la main");
  });

  it("a default value says WHY it was set", () => {
    expect(fieldOriginLabel({ source: BY_DEFAULT, remplace: null })).toBe(
      "Valeur par défaut : premier lot de l'acte retenu tant que rien ne dit le contraire"
    );
  });

  it("says « Origine inconnue » where nothing was set", () => {
    // The real path of the screen: the badge queries the registry, the
    // registry does not know this path, and the badge must still speak.
    expect(fieldOriginLabel(null)).toBe("Origine inconnue");
    expect(fieldOriginLabel(fieldOriginOf({}, "bien.surface"))).toBe("Origine inconnue");
  });
});
