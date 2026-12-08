import { describe, expect, it } from "vitest";
import {
  mandateRequirementsForPrincipal,
  propertyIsInCoOwnership,
  valuesReadForMandateRequirement,
} from "../../src/mandate/mandate-requirements";
import { findEquipmentInDocuments } from "../../src/equipment/equipment-from-documents";
import { registerDocumentReading } from "../../src/documents/document-reading-registry";

/**
 * A DETACHED HOUSE HAS NEITHER A SYNDIC NOR SHARES (TANTIÈMES).
 *
 * ⚠⚠ The agency, 31/08/2026, file 6312: « tu as ici une maison individuelle,
 * donc pas de copropriété, pas de syndic, pas de tantième… on a déjà vu ce cas
 * de figure, pourquoi tu demandes les éléments syndic ? »
 *
 * The deed says it from its description: « La pleine propriété de : Une maison
 * individuelle à usage d'habitation [...] », a single cadastral parcel. And the
 * engine had read `copropriete: false` CORRECTLY: the information was there, the screen
 * still asked for the syndic, its registration number and the shares.
 *
 * ⚠ The exception is read in the deed, it is not guessed: a house can
 * belong to a horizontal co-ownership or an ASL, and the deed says so.
 */

const deed = (fields: Record<string, unknown>) =>
  registerDocumentReading(
    {},
    {
      documentId: "app_folder.6312.titre_propriete",
      libelleGed: "Titre propriete",
      nomFichier: "titre_propriete_Jean_baptisteFAURE_2a7c3.pdf",
      nature: "acte",
      champs: { typeReel: "acte", acte: fields },
      luLe: "2026-08-31T13:58:00.000Z",
    }
  );

// The shape of the kept 6312 reading; the address is invented.
const DEED_6312 = {
  adresse: "12 rue des Lilas",
  ville: "TOURS",
  cp: "37000",
  copropriete: false,
  lots: [],
};

describe("a detached house has no co-ownership", () => {
  it("reads the answer in the deed, without guessing it", () => {
    expect(propertyIsInCoOwnership(deed(DEED_6312))).toBe(false);
    expect(propertyIsInCoOwnership(deed({ ...DEED_6312, copropriete: true }))).toBe(true);
  });

  it("asks for neither syndic, nor registration number, nor shares", () => {
    const keys = mandateRequirementsForPrincipal(false, false).map((b) => b.cle);
    expect(keys).not.toContain("syndic");
    expect(keys).not.toContain("copropriete");
    expect(keys).not.toContain("tantiemes");
    // ⚠ What ALSO exists for a house stays requested: the household waste
    // tax, the recoverable charges and the land registry have nothing to do with
    // co-ownership.
    expect(keys).toContain("teom");
    expect(keys).toContain("chargesRecuperables");
    expect(keys).toContain("referencesCadastrales");
  });

  it("still asks for them when the deed says co-ownership", () => {
    const keys = mandateRequirementsForPrincipal(false, true).map((b) => b.cle);
    expect(keys).toContain("syndic");
    expect(keys).toContain("tantiemes");
    expect(keys).toContain("equipementsCollectifs");
  });

  it("⚠ does not ask for the building's shared equipment either (6587, 11/09)", () => {
    // The agency, 11/09/2026, villa of 6587: « le bien est en MONOPROPRIÉTÉ, il n'y
    // a donc ni syndic ni décompte de charges » on one side, « Équipements
    // collectifs de l'immeuble : lu sans résultat » on the other. « C'est
    // incohérent. » Without a shared building, the question is moot.
    const keys = mandateRequirementsForPrincipal(false, false).map((b) => b.cle);
    expect(keys).not.toContain("equipementsCollectifs");
    // And as long as we do not know, it stays asked, like the syndic.
    expect(mandateRequirementsForPrincipal(false, null).map((b) => b.cle)).toContain("equipementsCollectifs");
  });

  it("⚠ asks for them AS LONG AS WE DO NOT KNOW: doubt does not decide", () => {
    // No deed read: answering « pas de copropriété » by default would
    // remove the syndic from every file whose deed is not yet
    // opened, that is, exactly when one decides what to open.
    expect(propertyIsInCoOwnership({})).toBeNull();
    expect(mandateRequirementsForPrincipal(false, null).map((b) => b.cle)).toContain("syndic");
  });

  it("the living area is cited from the DPE, not from the asbestos report", () => {
    // ⚠⚠ The agency, 31/08/2026: « en principe la surface sera la même mais je
    // préfère que tu l'extraies de la surface du DPE, pas de l'amiante ».
    // The diagnostics bundle is filed IN FULL in several GP1
    // slots: the asbestos report also carries the DPE block, area included.
    // Both documents are of kind « diagnostic », the filing order
    // decided, and the screen cited « AMIANTE » as the origin.
    const block = (surface: number) => ({
      typeReel: "diagnostic",
      diagnostics: {
        diagnosticsPresents: [],
        dpe: {
          classeEnergie: "D",
          classeGes: "B",
          consommationEnergie: 196,
          emissionsGes: 9,
          surfaceHabitable: surface,
          anneeConstruction: 1957,
          validite: "2035-03-14",
          numeroAdeme: "2537E1234567A",
        },
        erp: null,
        alertes: [],
      },
    });
    let r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.amiante",
        libelleGed: "Amiante",
        nomFichier: "amiante_Jean_baptisteFAURE_9e8d1.pdf",
        nature: "diagnostic",
        champs: block(87.45),
        luLe: "2026-08-31T13:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "app_folder.6312.dpe_file",
      libelleGed: "DPE",
      nomFichier: "dpe_file_Jean_baptisteFAURE_6b3f0.pdf",
      nature: "diagnostic",
      champs: block(87.45),
      luLe: "2026-08-31T13:01:00.000Z",
    });
    const values = valuesReadForMandateRequirement("surfaceHabitable", r);
    expect(values.length).toBeGreaterThan(0);
    // ⚠⚠ WHAT COUNTS IS THE REAL ORIGIN, NOT THE SLOT. The agency, on 31/08:
    // « le document amiante contient le DPE, donc la chaudière PAC c'est
    // pareil, tu l'extrais de l'amiante alors qu'elle provient du DPE. Regarde
    // d'où tu tires réellement ton info et pas le nom du document. » La valeur
    // comes from the DPE block, whatever file contains it.
    expect(values[0].origineRapport).toBe("le DPE");
  });

  it("the origin is deduced from the PATH, never from the file name", () => {
    // The same DPE block, filed only in the « Amiante » slot: the origin stays
    // the DPE. The file name only serves to open the document.
    const r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.amiante",
        libelleGed: "Amiante",
        nomFichier: "amiante_Jean_baptisteFAURE_9e8d1.pdf",
        nature: "diagnostic",
        champs: {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [],
            dpe: { classeEnergie: "D", surfaceHabitable: 87.45 },
            erp: null,
            alertes: [],
          },
        },
        luLe: "2026-08-31T13:00:00.000Z",
      }
    );
    const values = valuesReadForMandateRequirement("surfaceHabitable", r);
    expect(values[0].origineRapport).toBe("le DPE");
    // And the document stays named, so it can be opened.
    expect(values[0].documentId).toBe("app_folder.6312.amiante");
  });

  it("the PAC boiler comes from the DPE, even when filed in the Amiante slot", () => {
    // ⚠⚠ The agency, 31/08/2026: « le document amiante contient le DPE, donc la
    // chaudière PAC c'est pareil, tu l'extrais de l'amiante alors qu'elle
    // provient du DPE ». The three equipments of 6312, as read.
    const r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.amiante",
        libelleGed: "Amiante",
        nomFichier: "amiante_Jean_baptisteFAURE_9e8d1.pdf",
        nature: "diagnostic",
        champs: {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [],
            dpe: { equipements: ["chaudierePAC", "ballonThermo", "vmc"] },
            erp: null,
            alertes: [],
          },
        },
        luLe: "2026-08-31T13:00:00.000Z",
      }
    );
    const eq = findEquipmentInDocuments(r);
    const pac = eq.affirmes.find((e) => e.cle === "chaudierePAC");
    expect(pac).toBeTruthy();
    expect(pac!.origine).toContain("le DPE");
    expect(pac!.origine).not.toContain("Amiante");
    // The file stays named: it is the one opened to check.
    expect(pac!.origine).toContain("amiante_Jean_baptisteFAURE_9e8d1.pdf");
  });

  it("a charges statement in the file means co-ownership", () => {
    // No one files a syndic statement for a detached house.
    const registry = registerDocumentReading(deed(DEED_6312), {
      documentId: "app_folder.6312.dernier_decompte_charges",
      libelleGed: "Dernier decompte charges",
      nomFichier: "decompte.pdf",
      nature: "charges",
      champs: { typeReel: "charges", charges: {} },
      luLe: "2026-08-31T13:58:00.000Z",
    });
    expect(propertyIsInCoOwnership(registry)).toBe(true);
  });
});
