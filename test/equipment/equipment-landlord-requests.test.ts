import { describe, expect, it } from "vitest";
import {
  EMAIL_CHECKED_CHECKBOX,
  EMAIL_EMPTY_CHECKBOX,
  buildEquipmentConfirmationRequest,
  buildMaintenanceCertificatesRequest,
} from "../../src/equipment/equipment-landlord-requests";
import { EQUIPMENT_META } from "../../src/owner-file/owner-file-metadata";
import type { EquipmentKey } from "../../src/owner-file/owner-file-types";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ MAINTENANCE CERTIFICATES JOIN THE EMAIL (the agency, 09/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Put back here the table that disappeared, with the requested certificates.
 * These certificates may be part of the requests listed in the final email.
 */

describe("⚠⚠ the maintenance certificates request", () => {
  it("⚠⚠ names each piece of equipment AND the certificate it calls for", () => {
    const requests = buildMaintenanceCertificatesRequest(["chaudiereGaz", "cheminee"]);
    expect(requests).toHaveLength(1);
    expect(requests[0].motif).toContain("Chaudière gaz");
    expect(requests[0].motif).toContain("contrat ou attestation d'entretien");
    expect(requests[0].motif).toContain("Cheminée");
    expect(requests[0].motif).toContain("ramonage");
  });

  /**
   * ⚠⚠ A SINGLE LINE FOR ALL OF THEM, ON PURPOSE. Ten certificate requests in
   * an email that already has four would make the rest look like detail. A
   * landlord who sees fourteen requests handles none.
   */
  it("⚠⚠ they fit in ONE line, even with ten pieces of equipment", () => {
    const all = Object.keys(EQUIPMENT_META) as EquipmentKey[];
    const requests = buildMaintenanceCertificatesRequest(all);
    expect(requests).toHaveLength(1);
    expect(requests[0].motif).toContain("10 équipements");
  });

  it("⚠ the singular is worded in the singular", () => {
    const requests = buildMaintenanceCertificatesRequest(["vmc"]);
    expect(requests[0].libelle).toBe("L'attestation d'entretien de votre équipement");
    expect(requests[0].motif).toContain("un équipement");
    expect(requests[0].motif).not.toContain("1 équipements");
  });

  it("⚠ without equipment, no request: we do not make noise", () => {
    expect(buildMaintenanceCertificatesRequest([])).toEqual([]);
    expect(buildMaintenanceCertificatesRequest(null)).toEqual([]);
    expect(buildMaintenanceCertificatesRequest(undefined)).toEqual([]);
  });

  /**
   * ⚠ WE OFFER THE WAY OUT. Out-of-service equipment is removed from the
   * property description, it is not justified: without this sentence, the
   * landlord looks for a certificate for a boiler removed ten years ago.
   */
  it("⚠ and says what to do if the equipment no longer exists", () => {
    const requests = buildMaintenanceCertificatesRequest(["fosseSeptique"]);
    expect(requests[0].motif).toContain("n'est plus en service");
  });

  it("⚠ an unknown key is ignored, it breaks nothing", () => {
    const requests = buildMaintenanceCertificatesRequest(["chaudiereGaz", "inventé" as EquipmentKey]);
    expect(requests).toHaveLength(1);
    expect(requests[0].motif).toContain("un équipement");
  });

  /**
   * ⚠⚠ THE BENCH THAT FOLLOWS THE TABLE: the day a piece of equipment is added
   * to `EQUIPMENT_META`, its certificate must be written, otherwise the
   * request would go out with a blank in the middle.
   */
  it("⚠⚠ every piece of equipment of the table carries its certificate", () => {
    for (const [key, meta] of Object.entries(EQUIPMENT_META)) {
      expect(meta.hint.trim(), `l'équipement « ${key} » n'a pas d'attestation`).not.toBe("");
    }
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE CONFIRMATION OF PRIVATE EQUIPMENT (the agency, 11/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The final request should also ask for confirmation of the dwelling's
 * private equipment; the manager will decide on the final message.
 */
describe("⚠⚠ the equipment confirmation request", () => {
  /**
   * ⚠ The agency, 11/09/2026, looking at the first version (ten names in one
   * sentence): hard to read, put the equipment one under the other, as a
   * list, as checkboxes.
   */
  it("⚠⚠ one line per piece of equipment, with its box, ticked when a document asserts it", () => {
    const request = buildEquipmentConfirmationRequest(["chaudiereGaz", "vmc"], {
      chaudiereGaz: "le DPE · diagnostics_6718.pdf",
      vmc: "le DPE · diagnostics_6718.pdf",
    });
    expect(request.libelle).toBe("La confirmation des équipements de votre logement");
    // Ten lines, always: the list is the same for every landlord.
    expect(request.lignes).toHaveLength(Object.keys(EQUIPMENT_META).length);
    expect(request.lignes).toContain(`${EMAIL_CHECKED_CHECKBOX} Chaudière gaz (d'après le DPE)`);
    expect(request.lignes).toContain(`${EMAIL_CHECKED_CHECKBOX} VMC (d'après le DPE)`);
    expect(request.lignes).toContain(`${EMAIL_EMPTY_CHECKBOX} Climatisation`);
    expect(request.lignes).toContain(`${EMAIL_EMPTY_CHECKBOX} Fosse septique`);
    expect(request.lignes.filter((line) => line.startsWith(EMAIL_CHECKED_CHECKBOX))).toHaveLength(2);
    // ⚠ The file name is not sent to the landlord: it means nothing to him.
    expect(request.lignes.join("\n")).not.toContain("diagnostics_6718.pdf");
    expect(request.motif).toContain("nomment 2 équipements, ils sont cochés ci-dessous");
    expect(request.motif).toContain("Merci de confirmer cette liste et de cocher ce qui manque :");
    expect(request.apres).toContain("Le mandat décrit le bien tel que vous nous le confirmez.");
  });

  it("⚠ with nothing found, ten empty boxes, and « aucun » stays possible", () => {
    const request = buildEquipmentConfirmationRequest([]);
    expect(request.motif).toContain("Aucune pièce de votre dossier ne décrit les équipements du logement.");
    expect(request.motif).toContain("Merci de cocher ceux qu'il comporte :");
    expect(request.lignes.every((line) => line.startsWith(EMAIL_EMPTY_CHECKBOX))).toBe(true);
    for (const meta of Object.values(EQUIPMENT_META)) {
      expect(request.lignes).toContain(`${EMAIL_EMPTY_CHECKBOX} ${meta.label}`);
    }
    expect(request.apres).toContain("Si votre logement n'en comporte aucun, dites-le nous simplement.");
  });

  it("⚠ equipment ticked by hand, without a document, is ticked without an origin", () => {
    const request = buildEquipmentConfirmationRequest(["cheminee"]);
    expect(request.lignes).toContain(`${EMAIL_CHECKED_CHECKBOX} Cheminée`);
    expect(request.lignes.join("\n")).not.toContain("d'après");
    expect(request.motif).toContain("nomment un équipement, il est coché ci-dessous");
  });

  it("⚠ the order of the lines is that of the screen grid", () => {
    const request = buildEquipmentConfirmationRequest([]);
    const expected = Object.values(EQUIPMENT_META).map((meta) => `${EMAIL_EMPTY_CHECKBOX} ${meta.label}`);
    expect(request.lignes).toEqual(expected);
  });
});
