import { describe, expect, it } from "vitest";
import { findSharedBuildingEquipment, summarizeSharedBuildingEquipment } from "../../src/equipment/shared-building-equipment";
import {
  registerDocumentReading,
  type DocumentKind,
  type DocumentReadingRegistry,
} from "../../src/documents/document-reading-registry";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE SHARED EQUIPMENT OF THE BUILDING (the agency, 09/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * « Tu vas lister dans ce bloc les équipements collectifs que tu auras pu
 * déduire de la lecture du décompte de charges ou du DPE, notamment : eau
 * froide, eau chaude, chauffage chaudière gaz, chauffage chaudière fioul,
 * etc. »
 *
 * ⚠ THE DATA IN THIS FILE HAS THE SHAPE OF 6718, collected on 09/09/2026 from
 * the readings already paid for and from the lease opened by eye. The account
 * codes, the building letter and the amounts are fictitious.
 */

const reading = (registry: DocumentReadingRegistry, documentId: string, fileName: string, fields: Record<string, unknown>) =>
  registerDocumentReading(registry, {
    documentId,
    libelleGed: "",
    nomFichier: fileName,
    nature: (fields.typeReel as DocumentKind | undefined) ?? "autre",
    champs: fields,
    luLe: "2026-09-09T09:00:00.000Z",
  });

/** Six lines shaped like the managing agent's statement of 6718. */
const STATEMENT_6718 = {
  typeReel: "charges",
  charges: {
    typeDocument: "decompte_charges",
    confiance: "haute",
    lignes: [
      { label: "010 - CHARGES COMMUNES GENERALES", annuel: 148.2, mensuel: 12.35 },
      { label: "042 - CHARGES BAT A", annuel: 64.8, mensuel: 5.4 },
      { label: "520 - CHARGES ASCENSEUR A", annuel: 18.6, mensuel: 1.55 },
      { label: "640 - CHARGES CHAUFFAGE BAT A", annuel: 372.0, mensuel: 31.0 },
      { label: "730 - COMPTEURS EAU FROIDE", annuel: 30.6, mensuel: 2.55 },
      { label: "735 - EAU FROIDE", annuel: 158.4, mensuel: 13.2 },
    ],
  },
};

describe("⚠⚠ what the service charge statement lines designate", () => {
  it("⚠⚠ THE CASE OF 6718: elevator, heating and cold water come out of the lines", () => {
    const r = reading({}, "charges-1", "dernier_decompte_charges.pdf", STATEMENT_6718);
    const labels = summarizeSharedBuildingEquipment(r).map((x) => x.libelle);
    expect(labels).toContain("Ascenseur");
    expect(labels).toContain("Chauffage collectif");
    expect(labels).toContain("Eau froide collective");
  });

  /**
   * ⚠⚠ ONLY ACTUAL EQUIPMENT IS TAKEN. A statement also carries lines that are
   * not: « charges communes générales », « charges bât. A ». Listing them
   * would pass an accounting line off as an installation, and the manager
   * would look for a boiler that does not exist.
   */
  it("⚠⚠ an accounting line is NOT equipment", () => {
    const r = reading({}, "charges-1", "dernier_decompte_charges.pdf", STATEMENT_6718);
    const labels = summarizeSharedBuildingEquipment(r).map((x) => x.libelle);
    expect(labels).not.toContain("010 - CHARGES COMMUNES GENERALES");
    expect(labels).not.toContain("042 - CHARGES BAT A");
  });

  it("⚠ and each line carries its ORIGIN, so one can go and check", () => {
    const r = reading({}, "charges-1", "dernier_decompte_charges.pdf", STATEMENT_6718);
    const elevator = summarizeSharedBuildingEquipment(r).find((x) => x.libelle === "Ascenseur")!;
    expect(elevator.origines[0]).toContain("décompte de charges");
    expect(elevator.origines[0]).toContain("dernier_decompte_charges.pdf");
  });
});

describe("⚠⚠ what the lease and the DPE declare shared", () => {
  /** What the 6718 lease ticks: elevator, heating and hot water. */
  const LEASE_6718 = {
    typeReel: "bail",
    bail: {
      loyerMensuel: 655,
      equipementsCollectifs: ["ascenseur", "chauffage collectif", "eau chaude collective", "interphone"],
    },
  };

  it("⚠⚠ THE CASE OF 6718: the lease names four shared equipment items", () => {
    const r = reading({}, "bail-1", "bail_signe.pdf", LEASE_6718);
    const labels = summarizeSharedBuildingEquipment(r).map((x) => x.libelle);
    expect(labels).toContain("Ascenseur");
    expect(labels).toContain("Chauffage collectif");
    expect(labels).toContain("Eau chaude collective");
    expect(labels).toContain("Interphone");
  });

  it("⚠ a shared GAS heating is named as such", () => {
    const r = reading({}, "dpe-1", "dpe.pdf", {
      typeReel: "diagnostic",
      diagnostics: { dpe: { equipementsCollectifs: ["chauffage collectif au gaz"] } },
    });
    expect(summarizeSharedBuildingEquipment(r).map((x) => x.libelle)).toContain("Chauffage collectif au gaz");
  });

  it("⚠ and OIL heating too, as the agency asked", () => {
    const r = reading({}, "dpe-1", "dpe.pdf", {
      typeReel: "diagnostic",
      diagnostics: { dpe: { equipementsCollectifs: ["chauffage collectif au fioul"] } },
    });
    expect(summarizeSharedBuildingEquipment(r).map((x) => x.libelle)).toContain("Chauffage collectif au fioul");
  });
});

describe("⚠⚠ two sources saying the same thing are BOTH kept", () => {
  /**
   * ⚠ AGREEMENT IS INFORMATION. The 6718 heating is named by the lease AND by
   * a statement line: knowing it strengthens the finding, and hiding it would
   * amount to choosing a source without saying so.
   */
  it("⚠⚠ the 6718 heating is confirmed by the lease AND by the statement", () => {
    let r = reading({}, "charges-1", "dernier_decompte_charges.pdf", STATEMENT_6718);
    r = reading(r, "bail-1", "bail_signe.pdf", {
      typeReel: "bail",
      bail: { equipementsCollectifs: ["chauffage collectif"] },
    });
    const heating = summarizeSharedBuildingEquipment(r).find((x) => x.libelle === "Chauffage collectif")!;
    expect(heating.origines.length).toBe(2);
    expect(heating.origines.join(" ")).toContain("décompte de charges");
    expect(heating.origines.join(" ")).toContain("bail");
  });

  it("⚠ a file without any of these documents returns nothing, and invents nothing", () => {
    const r = reading({}, "acte-1", "acte.pdf", { typeReel: "acte", acte: { adresse: "x" } });
    expect(findSharedBuildingEquipment(r)).toEqual([]);
    expect(summarizeSharedBuildingEquipment(r)).toEqual([]);
  });
});
