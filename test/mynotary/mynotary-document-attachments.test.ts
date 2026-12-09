import { describe, expect, it } from "vitest";

import dwellingSchema from "../../src/mynotary/schemas/dwelling-record.json";
import legalEntitySchema from "../../src/mynotary/schemas/legal-entity-record.json";
import operationSchema from "../../src/mynotary/schemas/letting-operation.json";
import naturalPersonSchema from "../../src/mynotary/schemas/natural-person-record.json";
import {
  DECLARED_ATTACHMENT_SLOTS,
  attachmentsToSend,
  companyRecordAttachments,
  type MynotaryAttachment,
} from "../../src/mynotary/mynotary-document-attachments";
import type { DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

const makeDoc = (documentId: string, kind: string, fields: Record<string, unknown> = {}) =>
  ({
    documentId,
    libelleGed: "Pièce",
    nomFichier: documentId + ".pdf",
    nature: kind,
    champs: fields,
    luLe: "2026-08-26T10:00:00.000Z",
  }) as DocumentReadingRegistry[string];

const identityDoc = (id: string, documentType: string) => makeDoc(id, "cni", { cni: { typeDocument: documentType } });

const diagnostic = (id: string, types: string[]) =>
  makeDoc(id, "diagnostic", { diagnostics: { diagnosticsPresents: types.map((t) => ({ type: t })) } });

describe("the identity document goes under ITS nature", () => {
  it("⚠⚠ a passport under « Passeport » AND under « Carte d'identité »", () => {
    // The agency's rule of 26/08: what the document IS decides its
    // slot - the passport goes under « Passeport », and that has not changed.
    //
    // But finding of 28/08, the agency's screenshot as proof: « les passeports ne
    // sont pas partis non plus ? ». They had indeed gone, under `passport`.
    // Yet the CONTRACT's attachments screen asks for only one thing under each
    // landlord, « Carte d'identité », and counted the document as missing:
    // « Non-annexé, 0 fichier ».
    //
    // The file is uploaded only ONCE, under two designations: checked
    // on their side on 28/08, a single identifier fits two slots.
    const { annexes: attachments } = attachmentsToSend({ a: identityDoc("a", "passeport") });
    expect(attachments).toHaveLength(2);
    expect(attachments.map((x) => x.emplacement).sort()).toEqual(["carte_identite", "passport"]);
    expect(attachments.every((x) => x.objet === "personne")).toBe(true);
    // ⚠ The SAME document: two references, never two uploads.
    expect(new Set(attachments.map((x) => x.documentId)).size).toBe(1);
  });

  it("a residence permit also goes under « Carte d'identité »", () => {
    const { annexes: attachments } = attachmentsToSend({ a: identityDoc("a", "titre_sejour") });
    expect(attachments.map((x) => x.emplacement).sort()).toEqual(["carte_identite", "titre_sejour"]);
  });

  it("a national ID card under « Carte d'identité », and only once", () => {
    // It is already there: no useless duplicate.
    const { annexes: attachments } = attachmentsToSend({ a: identityDoc("a", "cni") });
    expect(attachments).toHaveLength(1);
    expect(attachments[0]?.emplacement).toBe("carte_identite");
  });

  it("an unrecognised identity nature is not filed at random", () => {
    const r = attachmentsToSend({ a: identityDoc("a", "autre") });
    expect(r.annexes).toEqual([]);
    expect(r.ignorees[0]?.pourquoi).toMatch(/n’a pas d’emplacement sûr/);
  });
});

describe("⚠ a rejected document NEVER goes", () => {
  it("the 6273 passport is in the name of a stranger: it stays in the file", () => {
    // `piece_identite_SamiraHADDOUCHE_7f3a1.pdf` contains the passport of
    // Agathe LECLERC. Attaching it would join a third party's identity to
    // a signed mandate.
    const r = attachmentsToSend({ m: identityDoc("m", "passeport") }, ["m"]);
    expect(r.annexes).toEqual([]);
    expect(r.ignorees[0]?.pourquoi).toMatch(/écartée/);
  });

  it("the right document goes through when a rejected one precedes it", () => {
    const r = attachmentsToSend({ m: identityDoc("m", "passeport"), b: identityDoc("b", "cni") }, ["m"]);
    expect(r.annexes.map((a) => a.documentId)).toEqual(["b"]);
  });
});

describe("the other documents go on the object that carries them", () => {
  it("files the RIB, the deed, the tax, the charges and the insurance", () => {
    const { annexes: attachments } = attachmentsToSend({
      r: makeDoc("r", "rib"),
      a: makeDoc("a", "acte"),
      t: makeDoc("t", "taxe"),
      c: makeDoc("c", "charges"),
      p: makeDoc("p", "pno"),
    });
    expect(attachments.map((x) => [x.objet, x.emplacement])).toEqual([
      ["personne", "rib_bailleur"],
      ["bien", "titre_propriete_libre"],
      ["bien", "taxe_fonciere"],
      ["bien", "dernier_decompte_charges"],
      ["bien", "assurance_pno"],
    ]);
  });

  it("the property tax goes on the PROPERTY, never in both places", () => {
    // Their API exposes it on the person AND on the property: two uploads would make
    // a duplicate in the signed mandate.
    const { annexes: attachments } = attachmentsToSend({ t: makeDoc("t", "taxe") });
    expect(attachments).toHaveLength(1);
    expect(attachments[0]?.objet).toBe("bien");
  });

  it("the lease and the inventory go on the operation", () => {
    const { annexes: attachments } = attachmentsToSend({ b: makeDoc("b", "bail"), e: makeDoc("e", "edl") });
    expect(attachments.map((x) => x.emplacement)).toEqual(["contrat_bail_document", "etat_lieux_document"]);
  });

  it("the Kbis and the articles go on the COMPANY record (since 15/09/2026)", () => {
    // Until then the Kbis was said to have « sans emplacement sur la fiche du
    // bailleur »: the legal entity record now exists, and its
    // slots were collected from its description.
    const { annexes: attachments, ignorees: skipped } = attachmentsToSend({
      k: makeDoc("k", "kbis"),
      s: makeDoc("s", "statuts"),
    });
    expect(attachments.map((x) => [x.objet, x.emplacement, x.quoi])).toEqual([
      ["societe", "personne_morale_KBIS", "Extrait Kbis"],
      ["societe", "personne_morale_statuts", "Statuts"],
    ]);
    expect(skipped).toEqual([]);
  });
});

describe("the documents that ALSO go on the company record", () => {
  const card = (id: string, givenNames: string, surname: string) =>
    makeDoc(id, "cni", { cni: { typeDocument: "cni", prenoms: givenNames, nom: surname } });

  it("⚠⚠ the manager's card stays on his record AND goes under « cni_representant »; the RIB also goes under « rib_client »", () => {
    const { annexes: attachments } = attachmentsToSend({
      c: card("c", "DELPHINE, MAELA, MATHILDE", "DE LA"),
      r: makeDoc("r", "rib"),
    });
    const copies = companyRecordAttachments(attachments, { nom: "DE LA Delphine, Maela, Mathilde" });
    expect(copies.map((x) => [x.documentId, x.objet, x.emplacement])).toEqual([
      ["c", "societe", "cni_representant"],
      ["r", "societe", "rib_client"],
    ]);
    // The originals do not move: same document, two slots.
    expect(attachments.map((x) => [x.documentId, x.objet, x.emplacement])).toEqual([
      ["c", "personne", "carte_identite"],
      ["r", "personne", "rib_bailleur"],
    ]);
    expect(copies[0]?.pourQui).toBe(attachments[0]?.pourQui);
  });

  it("the card of someone other than the manager is NOT duplicated, nor without a manager", () => {
    const { annexes: attachments } = attachmentsToSend({ c: card("c", "Paul", "MARTIN") });
    expect(companyRecordAttachments(attachments, { nom: "DE LA Delphine" })).toEqual([]);
    expect(companyRecordAttachments(attachments, null)).toEqual([]);
  });

  it("a manager's passport is duplicated only once (through its « carte d'identité » entry)", () => {
    const { annexes: attachments } = attachmentsToSend({
      p: makeDoc("p", "cni", { cni: { typeDocument: "passeport", prenoms: "Erik", nom: "NOVAK" } }),
    });
    expect(attachments).toHaveLength(2);
    const copies = companyRecordAttachments(attachments, { nom: "NOVAK Erik" });
    expect(copies.map((x) => x.emplacement)).toEqual(["cni_representant"]);
  });
});

describe("diagnostics, one per slot", () => {
  it("files the DPE, lead and asbestos each in its own place", () => {
    const { annexes: attachments } = attachmentsToSend({
      d: diagnostic("d", ["dpe"]),
      p: diagnostic("p", ["plomb"]),
      a: diagnostic("a", ["amiante"]),
    });
    expect(attachments.map((x) => x.emplacement)).toEqual(["dpe", "diagnostic_plomb", "diagnostic_amiante"]);
  });

  it("a file carrying several is a diagnostics bundle", () => {
    // Splitting it would be wrong: it is a single PDF.
    const { annexes: attachments } = attachmentsToSend({ d: diagnostic("d", ["dpe", "plomb", "amiante"]) });
    expect(attachments[0]?.emplacement).toBe("ddt_libre_doc");
  });

  it("a diagnostic without a recognised type is not filed", () => {
    const r = attachmentsToSend({ d: diagnostic("d", ["autre"]) });
    expect(r.annexes).toEqual([]);
    expect(r.ignorees[0]?.pourquoi).toMatch(/type/);
  });
});

describe("a slot is filled only once", () => {
  it("two charge statements: the second is reported, not uploaded", () => {
    const r = attachmentsToSend({ c1: makeDoc("c1", "charges"), c2: makeDoc("c2", "charges") });
    expect(r.annexes.map((a) => a.documentId)).toEqual(["c1"]);
    const expected: Array<{ documentId: string; pourquoi: unknown }> = [
      { documentId: "c2", pourquoi: expect.stringMatching(/déjà rempli/) },
    ];
    expect(r.ignorees).toEqual(expected);
  });
});

/**
 * ⚠⚠ EACH SLOT EXISTS AT MYNOTARY, on the object it is put on.
 *
 * Their API accepts an unknown slot without refusing it (pitfalls 1 to 5): a
 * rename on their side would only show here. The `documents` sections of the four
 * schemas were collected on 15/09/2026 with organizationId and frozen next to
 * the questions (`schemas-mynotary/*.json`). Until that date, the
 * slots of the legal entity record (personne_morale_KBIS, personne_morale_statuts,
 * cni_representant, rib_client) were frozen nowhere in the repository.
 */
describe("⚠⚠ each declared slot exists in the frozen schema of its object", () => {
  const documentsOf = (schema: unknown) =>
    new Set(((schema as { documents?: Array<{ id: string }> }).documents ?? []).map((d) => d.id));
  const BY_TARGET: Record<string, Set<string>> = {
    personne: documentsOf(naturalPersonSchema),
    bien: documentsOf(dwellingSchema),
    operation: documentsOf(operationSchema),
    societe: documentsOf(legalEntitySchema),
  };

  it("the frozen schemas do carry a documents section", () => {
    expect(BY_TARGET.personne.size).toBe(71);
    expect(BY_TARGET.bien.size).toBe(123);
    // Their documents section of the letting operation, as described on 2026-12-09: 105 distinct.
    expect(BY_TARGET.operation.size).toBe(105);
    expect(BY_TARGET.societe.size).toBe(26);
  });

  it("no unknown slot, on any object", () => {
    const unknownSlots = DECLARED_ATTACHMENT_SLOTS.filter((e) => !BY_TARGET[e.objet]?.has(e.emplacement)).map(
      (e) => `${e.objet} · ${e.emplacement}`
    );
    expect(unknownSlots).toEqual([]);
    // And the company ones, by name.
    for (const id of ["personne_morale_KBIS", "personne_morale_statuts", "cni_representant", "rib_client"]) {
      expect(BY_TARGET.societe.has(id)).toBe(true);
    }
  });

  it("the copies for the company (annexesPourLaSociete) only target slots of the legal entity record", () => {
    const attachments: MynotaryAttachment[] = [
      {
        documentId: "rib",
        objet: "personne",
        emplacement: "rib_bailleur",
        quoi: "RIB",
        nomFichier: "rib.pdf",
        libelleGed: "RIB",
      },
      {
        documentId: "cni",
        objet: "personne",
        emplacement: "carte_identite",
        quoi: "CNI",
        nomFichier: "cni.pdf",
        libelleGed: "CNI",
        pourQui: "Delphine DE LA",
      },
    ];
    const copies = companyRecordAttachments(attachments, { nom: "Delphine DE LA" });
    expect(copies.map((c) => c.emplacement).sort()).toEqual(["cni_representant", "rib_client"]);
    for (const c of copies) expect(BY_TARGET.societe.has(c.emplacement)).toBe(true);
  });
});
