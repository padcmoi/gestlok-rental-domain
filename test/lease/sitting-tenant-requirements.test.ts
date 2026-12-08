import { describe, expect, it } from "vitest";
import {
  RECENT_LEASE_THRESHOLD_MONTHS,
  leaseAgeInMonths,
  sittingTenantCase,
  tenantDocumentsByEmploymentStatus,
  tenantFileRequestText,
  paymentProofRequestText,
} from "../../src/lease/sitting-tenant-requirements";
import { computeOwnerFileCompletenessFromDeed } from "../../src/owner-file/owner-file-completeness";
import {
  registerDocumentReading,
  type DocumentKind,
  type DocumentReadingRegistry,
} from "../../src/documents/document-reading-registry";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE TWO CASES OF THE ALREADY LET PROPERTY (the agency's business rule, 09/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *   « Quand le bien est loué : depuis PLUS DE 6 MOIS, la preuve du paiement des
 *     loyers, pour envoyer à l'assurance afin qu'ils prennent le dossier en
 *     reprise ; depuis MOINS DE 6 MOIS, le dossier complet du locataire, et tu
 *     vas lister les pièces nécessaires en fonction du statut du locataire. »
 *
 * Then, in answer to the questions asked: « les 6 derniers, et c'est la preuve
 * de paiement qui est demandée », « ancienneté du bail », « pour l'instant tu ne
 * fais que demander les justificatifs, tu ne les analyses pas », and « si il
 * était géré en direct par le propriétaire, c'est les relevés bancaires qui
 * attesteront des encaissements ».
 */

const TODAY = new Date("2026-09-10T12:00:00Z");

const addDocument = (registry: DocumentReadingRegistry, documentId: string, fields: Record<string, unknown>) =>
  registerDocumentReading(registry, {
    documentId,
    libelleGed: "",
    nomFichier: `${documentId}.pdf`,
    nature: (fields.typeReel as DocumentKind | undefined) ?? "autre",
    champs: fields,
    luLe: "2026-09-10T09:00:00.000Z",
  });

const DEED = {
  typeReel: "acte",
  acte: { adresse: "18 rue des Lilas", detenteurs: [{ prenom: "Carole", nom: "MARCHANDEAU" }] },
};

describe("⚠⚠ the age of the lease, in months", () => {
  it("counts the full months elapsed", () => {
    expect(leaseAgeInMonths("2026-03-10", TODAY)).toBe(6);
    expect(leaseAgeInMonths("2026-03-11", TODAY)).toBe(5);
    // ⚠ The 6718 lease of these tests, signed on 19 February 2024.
    expect(leaseAgeInMonths("2024-02-19", TODAY)).toBe(30);
  });

  it("⚠ without a date, we do not guess", () => {
    expect(leaseAgeInMonths(null, TODAY)).toBeNull();
    expect(leaseAgeInMonths("", TODAY)).toBeNull();
    expect(leaseAgeInMonths("   ", TODAY)).toBeNull();
    expect(leaseAgeInMonths("pas une date", TODAY)).toBeNull();
  });
});

describe("⚠⚠ which of the two cases applies", () => {
  it("⚠⚠ beyond six months: proof of rent payment", () => {
    expect(sittingTenantCase(7)).toBe("preuve_de_paiement");
    expect(sittingTenantCase(30)).toBe("preuve_de_paiement");
  });

  /**
   * ⚠ THE THRESHOLD IS TESTED ON ITS EDGE, otherwise we do not know which way it
   * leans. Exactly six months stays on the full file side: the documents still
   * exist, so we may as well ask for them while they are within reach.
   */
  it("⚠⚠ exactly six months, and below: the tenant's full file", () => {
    expect(sittingTenantCase(RECENT_LEASE_THRESHOLD_MONTHS)).toBe("dossier_du_locataire");
    expect(sittingTenantCase(0)).toBe("dossier_du_locataire");
    expect(sittingTenantCase(5)).toBe("dossier_du_locataire");
  });

  it("⚠⚠ without a known date, NEITHER is requested", () => {
    // Picking at random would ask for six months of bank statements for a tenant
    // who moved in last month, or the other way round.
    expect(sittingTenantCase(null)).toBe("inconnu");
  });
});

describe("⚠⚠ the document list comes from the per-status module, never from a copy", () => {
  /**
   * ⚠⚠ RULE 13 BIS: « utilise des lecteurs communs pour que si on modifie
   * pour un, ça s'applique pour tous ». The matrix of documents per status is
   * maintained in `sitting-tenant-documents-by-employment-status.ts`; writing a
   * second one here guarantees they will diverge without anyone noticing.
   */
  it("⚠⚠ the eight statuses are covered, with their documents", () => {
    const byStatus = tenantDocumentsByEmploymentStatus();
    const keys = byStatus.map((s) => s.cle);
    expect(keys).toContain("salarie");
    expect(keys).toContain("retraite");
    expect(keys).toContain("etudiant");
    expect(keys).toContain("independant");
    // Each status names at least one document, otherwise the request is empty.
    for (const s of byStatus) expect(s.pieces.length).toBeGreaterThan(0);
  });

  it("⚠ and the documents are those of the per-status module, word for word", () => {
    const employee = tenantDocumentsByEmploymentStatus().find((s) => s.cle === "salarie")!;
    expect(employee.pieces.join(" ")).toContain("Contrat de travail");
    expect(employee.pieces.join(" ")).toContain("3 derniers bulletins de salaire");
  });
});

describe("⚠⚠ what the landlord reads", () => {
  it("⚠⚠ the payment proof names BOTH possible forms", () => {
    const t = paymentProofRequestText();
    // An agency hands over a statement; a landlord who managed alone has none.
    expect(t).toContain("décompte du locataire");
    expect(t).toContain("relevés bancaires");
    expect(t).toContain("6 derniers loyers");
    // ⚠ And we say that their word is not enough, without offending them.
    expect(t).toContain("attestation de votre part ne suffit pas");
  });

  it("⚠ the tenant file lists the documents by status", () => {
    const t = tenantFileRequestText();
    expect(t).toContain("moins de six mois");
    expect(t).toContain("pièce d'identité");
    expect(t).toContain("avis d'imposition");
    expect(t).toContain("Salarié");
    expect(t).toContain("Retraité");
  });
});

describe("⚠⚠ the boxes light up, and they exclude each other", () => {
  const rentedFile = (leaseDate: string | null) => {
    let r = addDocument({}, "acte-1", DEED);
    r = addDocument(r, "bail-1", {
      typeReel: "bail",
      bail: {
        loyerMensuel: 655,
        chargesMensuelles: 62,
        dateEffet: leaseDate,
        dateSignature: leaseDate,
        locataires: [{ prenom: "Sophie", nom: "BARDET" }],
      },
    });
    return r;
  };

  it("⚠⚠ old lease: payment proof is required, the tenant file is not", () => {
    const c = computeOwnerFileCompletenessFromDeed(rentedFile("2024-02-19"), true, { bienLoue: true });
    const paymentProof = c.cases.find((x) => x.cle === "preuvePaiementLoyers")!;
    const tenantFile = c.cases.find((x) => x.cle === "dossierLocataire")!;
    expect(paymentProof.exige).toBe(true);
    expect(tenantFile.exige).toBe(false);
    // ⚠ And the excluded box SAYS why.
    expect(tenantFile.motif).toContain("PREUVE DU PAIEMENT");
  });

  it("⚠⚠ recent lease: the tenant file is required, the proof is not", () => {
    const now = new Date();
    const twoMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 15).toISOString().slice(0, 10);
    const c = computeOwnerFileCompletenessFromDeed(rentedFile(twoMonthsAgo), true, { bienLoue: true });
    expect(c.cases.find((x) => x.cle === "dossierLocataire")!.exige).toBe(true);
    expect(c.cases.find((x) => x.cle === "preuvePaiementLoyers")!.exige).toBe(false);
  });

  it("⚠⚠ property NOT let: neither one, and the reason says so", () => {
    const c = computeOwnerFileCompletenessFromDeed(addDocument({}, "acte-1", DEED), true, { bienLoue: false });
    const paymentProof = c.cases.find((x) => x.cle === "preuvePaiementLoyers")!;
    expect(paymentProof.exige).toBe(false);
    expect(paymentProof.motif).toContain("PAS LOUÉ");
  });

  it("⚠⚠ property let but date UNKNOWN: nothing is requested, and we say so", () => {
    const c = computeOwnerFileCompletenessFromDeed(addDocument({}, "acte-1", DEED), true, { bienLoue: true });
    const paymentProof = c.cases.find((x) => x.cle === "preuvePaiementLoyers")!;
    const tenantFile = c.cases.find((x) => x.cle === "dossierLocataire")!;
    expect(paymentProof.exige).toBe(false);
    expect(tenantFile.exige).toBe(false);
    expect(paymentProof.motif).toContain("ancienneté du bail n'est pas connue");
  });

  /**
   * ⚠⚠ THE DATE COMES FROM THE DOCUMENT WHEN THE SCREEN DOES NOT GIVE IT. On
   * 6718, the start date is written nowhere in the contract: the signature date
   * places the lease, and it must be used.
   */
  it("⚠⚠ without a start date, the SIGNATURE date places the lease", () => {
    let r = addDocument({}, "acte-1", DEED);
    r = addDocument(r, "bail-1", {
      typeReel: "bail",
      bail: { loyerMensuel: 655, dateEffet: null, dateSignature: "2024-02-19" },
    });
    const c = computeOwnerFileCompletenessFromDeed(r, true, { bienLoue: true });
    expect(c.cases.find((x) => x.cle === "preuvePaiementLoyers")!.exige).toBe(true);
  });
});
