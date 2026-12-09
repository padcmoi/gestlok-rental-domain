import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

import {
  DECLARED_ATTACHMENT_SLOTS,
  attachmentsToSend,
  companyRecordAttachments,
  type MynotaryAttachment,
} from "../../src/mynotary/mynotary-document-attachments";
import type { DocumentKind, DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

// The frozen schemas are data files, read and not imported: the
// core does not compile JSON as a module.
const readSchema = (file: string) => {
  const raw: unknown = JSON.parse(readFileSync(new URL(`../../src/mynotary/schemas/${file}`, import.meta.url), "utf8"));
  return raw;
};

const makeDoc = (documentId: string, kind: DocumentKind, fields: Record<string, unknown> = {}) =>
  ({
    documentId,
    libelleGed: "Pièce",
    nomFichier: documentId + ".pdf",
    nature: kind,
    champs: fields,
    luLe: "2026-08-26T10:00:00.000Z",
  }) satisfies DocumentReadingRegistry[string];

const identityDoc = (id: string, documentType: string) => makeDoc(id, "cni", { cni: { typeDocument: documentType } });

const diagnostic = (id: string, types: string[]) =>
  makeDoc(id, "diagnostic", { diagnostics: { diagnosticsPresents: types.map((t) => ({ type: t })) } });

/** An identity card whose read fields we choose. */
const cardOf = (id: string, checkboxes: Record<string, unknown>) =>
  makeDoc(id, "cni", { cni: { typeDocument: "cni", ...checkboxes } });

describe("the identity document goes under ITS nature", () => {
  it("⚠⚠ a passport under « Passeport » AND under « Carte d'identité »", () => {
    // The agency's rule of 26/08: what the document IS decides its
    // slot: the passport goes under « Passeport », and that has not changed.
    //
    // But finding of 28/08, with the agency's screenshot: « les passeports ne
    // sont pas partis non plus ? ». They had indeed been sent, under `passport`.
    // Yet the CONTRACT's attachments screen asks for only one thing under each
    // landlord, « Carte d'identité », and counted the document as missing:
    // « Non-annexé, 0 fichier ».
    //
    // The file is uploaded only ONCE, under two designations: checked
    // on their side on 28/08, one identifier can sit in two slots.
    const { annexes: attachments } = attachmentsToSend({ a: identityDoc("a", "passeport") });
    expect(attachments).toHaveLength(2);
    expect(attachments.map((x) => x.emplacement).sort()).toEqual(["carte_identite", "passport"]);
    expect(attachments.every((x) => x.objet === "personne")).toBe(true);
    // ⚠ The SAME document: two references, never two uploads.
    expect(new Set(attachments.map((x) => x.documentId)).size).toBe(1);
  });

  it("an identity document whose reading returned no type stays in the file", () => {
    // Without a read document type, nothing says whether it is a card, a passport
    // or a residence permit, and the three slots are distinct on
    // their side. Three forms of silence, the same refusal: no fields at all,
    // null fields, fields that do not carry the type.
    const untyped: Array<Record<string, unknown>> = [{}, { cni: null }, { cni: { numero: "X4K82LM" } }];
    for (const fields of untyped) {
      const r = attachmentsToSend({ a: makeDoc("a", "cni", fields) });
      expect(r.annexes).toEqual([]);
      expect(r.ignorees[0]?.pourquoi).toMatch(/n’a pas d’emplacement sûr/);
    }
  });

  it("the birth name names the document holder, before the usage name", () => {
    // The principal's record is kept under the birth name: a
    // card filed under the usage name would land next to it.
    const { annexes: attachments } = attachmentsToSend({
      a: cardOf("a", { prenoms: "Maud", nom: "BEAUCHAMP", nomNaissance: "MAILLOT" }),
    });
    expect(attachments[0]?.pourQui).toBe("Maud MAILLOT");
  });

  it("⚠⚠ a name written « NOM, Prénom » is split BEFORE naming its holder", () => {
    // The agency's finding of 28/08/2026: some passports write the surname and the
    // first name on one line, separated by a comma. Without reading the comma,
    // `pourQui` was « LAURE VERBEKE, LAURE » and matched no
    // principal: the co-owner's document stayed orphaned, « 0 fichier »
    // under their name.
    const registry = { a: cardOf("a", { nom: "VERBEKE, LAURE" }) };
    const { annexes: attachments } = attachmentsToSend(registry);
    expect(attachments[0]?.pourQui).toBe("LAURE VERBEKE");
    // ⚠ This module files documents: it does not rewrite the reading along the way.
    expect(registry.a.champs.cni).toEqual({ typeDocument: "cni", nom: "VERBEKE, LAURE" });
  });
});

describe("the other documents go on the object that holds them", () => {
  it("files the RIB, the deed, the tax, the service charges and the insurance", () => {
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
    // Their API exposes it on the person AND on the property: two uploads would
    // make a duplicate in the signed mandate.
    const { annexes: attachments } = attachmentsToSend({ t: makeDoc("t", "taxe") });
    expect(attachments).toHaveLength(1);
    expect(attachments[0]?.objet).toBe("bien");
  });

  it("the lease and the inventory go on the operation", () => {
    const { annexes: attachments } = attachmentsToSend({ b: makeDoc("b", "bail"), e: makeDoc("e", "edl") });
    expect(attachments.map((x) => x.emplacement)).toEqual(["contrat_bail_document", "etat_lieux_document"]);
  });

  it("the Kbis and the articles go on the COMPANY record (since 15/09/2026)", () => {
    // Until then the Kbis was said to be « sans emplacement sur la fiche du
    // bailleur »: the legal entity record now exists, and its
    // slots were taken from its description.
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

  it("⚠⚠ the manager's card stays on their record AND goes under « cni_representant »; the RIB also goes under « rib_client »", () => {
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

  it("a manager's passport is duplicated only once (through its « carte d'identité » entry)", () => {
    const { annexes: attachments } = attachmentsToSend({
      p: makeDoc("p", "cni", { cni: { typeDocument: "passeport", prenoms: "Erik", nom: "NOVAK" } }),
    });
    expect(attachments).toHaveLength(2);
    const copies = companyRecordAttachments(attachments, { nom: "NOVAK Erik" });
    expect(copies.map((x) => x.emplacement)).toEqual(["cni_representant"]);
  });

  it("only documents placed on a PERSON are copied onto the company", () => {
    // The Kbis is ALREADY on the legal entity record, the tax is on the property and the lease
    // on the operation: copying them would place them twice in the mandate.
    const { annexes: attachments } = attachmentsToSend({
      k: makeDoc("k", "kbis"),
      t: makeDoc("t", "taxe"),
      b: makeDoc("b", "bail"),
      r: makeDoc("r", "rib"),
    });
    const copies = companyRecordAttachments(attachments, { nom: "VERBEKE Laure" });
    expect(copies.map((x) => [x.documentId, x.emplacement])).toEqual([["r", "rib_client"]]);
  });

  it("a card with no name read does not become the representative's", () => {
    // Nothing on the document says it is theirs. Filing it under
    // « cni_representant » would have a third party's identity signed as the
    // manager's: silence is better.
    const { annexes: attachments } = attachmentsToSend({ a: identityDoc("a", "cni") });
    expect(attachments[0]?.pourQui).toBeNull();
    expect(companyRecordAttachments(attachments, { nom: "VERBEKE Laure" })).toEqual([]);
  });
});

describe("diagnostics, one per slot", () => {
  it("⚠ a noise nuisance diagnostic is read, but no slot was found for it", () => {
    // The reading can return « ensa »; MyNotary's property record opens no
    // field for this nature, and none was found. Placing it in the
    // field of another diagnostic would have it signed under a nature that is
    // not its own: it is reported, not filed.
    const r = attachmentsToSend({ d: diagnostic("d", ["ensa"]) });
    expect(r.annexes).toEqual([]);
    expect(r.ignorees.map((i) => i.documentId)).toEqual(["d"]);
    expect(r.ignorees[0]?.pourquoi).toMatch(/aucun emplacement MyNotary relevé pour un diagnostic « ensa »/);
  });

  it("a diagnostic document whose fields are missing, null or list nothing is not filed", () => {
    // The reading can return a document it recognised as a diagnostic
    // without detailing its content. Four forms of silence, the same refusal.
    const silent: Array<Record<string, unknown>> = [
      {},
      { diagnostics: null },
      { diagnostics: {} },
      { diagnostics: { diagnosticsPresents: "dpe" } },
    ];
    for (const fields of silent) {
      const r = attachmentsToSend({ d: makeDoc("d", "diagnostic", fields) });
      expect(r.annexes).toEqual([]);
      expect(r.ignorees[0]?.pourquoi).toMatch(/type/);
    }
  });

  it("an entry without a type does not lose the readable diagnostic of the same file", () => {
    // A silent entry is not a second diagnostic: counting it would turn it into
    // a technical diagnostics file, and the DPE would leave its slot.
    const r = attachmentsToSend({
      d: makeDoc("d", "diagnostic", {
        diagnostics: { diagnosticsPresents: [{ resume: "page de garde" }, { type: "dpe" }] },
      }),
    });
    expect(r.annexes.map((x) => x.emplacement)).toEqual(["dpe"]);
    expect(r.ignorees).toEqual([]);
  });
});

describe("the natures the reading recognises and that are NOT filed", () => {
  it("the property description sheet goes as fields, not as an attachment", () => {
    const r = attachmentsToSend({ f: makeDoc("f", "ficheBien") });
    expect(r.annexes).toEqual([]);
    expect(r.ignorees[0]?.pourquoi).toMatch(/partent en champs/);
  });

  it("an unrecognised nature is reported, never filed at random", () => {
    // ⚠ It is displayed: silence would suggest the upload forgot it.
    const r = attachmentsToSend({ x: makeDoc("x", "autre") });
    expect(r.annexes).toEqual([]);
    expect(r.ignorees).toHaveLength(1);
    expect(r.ignorees[0]?.pourquoi).toMatch(/ranger au hasard/);
  });
});

describe("a slot is filled only once", () => {
  it("two service charge statements: the second is reported, not uploaded", () => {
    const r = attachmentsToSend({ c1: makeDoc("c1", "charges"), c2: makeDoc("c2", "charges") });
    expect(r.annexes.map((a) => a.documentId)).toEqual(["c1"]);
    const expected: Array<{ documentId: string; pourquoi: unknown }> = [
      { documentId: "c2", pourquoi: expect.stringMatching(/déjà rempli/) },
    ];
    expect(r.ignorees).toEqual(expected);
  });

  it("⚠⚠ but two principals each have their own identity card, and that is not a duplicate", () => {
    // The agency's finding of 28/08/2026: at MyNotary, « Carte d'identité, 0
    // fichier » under the second principal although their document was read and kept.
    // It was discarded right here, on the grounds that the « carte
    // d'identité » slot was already filled (by his spouse's). Uniqueness applies
    // per PERSON.
    const { annexes: attachments, ignorees: skipped } = attachmentsToSend({
      a: cardOf("a", { prenoms: "Laure", nom: "VERBEKE" }),
      b: cardOf("b", { prenoms: "Timeo", nom: "DUCHESNOY" }),
    });
    expect(attachments.map((x) => [x.documentId, x.emplacement, x.pourQui])).toEqual([
      ["a", "carte_identite", "Laure VERBEKE"],
      ["b", "carte_identite", "Timeo DUCHESNOY"],
    ]);
    expect(skipped).toEqual([]);
  });

  it("two cards of the SAME person: the second is reported, not uploaded", () => {
    // Per-person uniqueness is still uniqueness: two cards under one name
    // would make two contradictory attachments under the same principal.
    const r = attachmentsToSend({
      a: cardOf("a", { prenoms: "Laure", nom: "VERBEKE" }),
      b: cardOf("b", { prenoms: "Laure", nom: "VERBEKE" }),
    });
    expect(r.annexes.map((x) => x.documentId)).toEqual(["a"]);
    expect(r.ignorees.map((i) => i.documentId)).toEqual(["b"]);
    expect(r.ignorees[0]?.pourquoi).toMatch(/déjà rempli/);
  });
});

/**
 * ⚠⚠ EVERY SLOT EXISTS AT MYNOTARY, on the object where it is placed.
 *
 * Their API accepts an unknown slot without refusing it (pitfalls 1 to 5): a
 * rename on their side would only show here. The `documents` sections of the four
 * schemas were captured on 15/09/2026 with organizationId and frozen next to
 * the questions (`schemas-mynotary/*.json`). Until that date, the
 * legal entity record slots (personne_morale_KBIS, personne_morale_statuts,
 * cni_representant, rib_client) were frozen nowhere in the repository.
 */
describe("⚠⚠ every declared slot exists in the frozen schema of its object", () => {
  const documentsOf = (schema: unknown) => {
    const withDocuments: { documents?: Array<{ id: string }> } | null = typeof schema === "object" ? schema : null;
    return new Set((withDocuments ? (withDocuments.documents ?? []) : []).map((d) => d.id));
  };
  const BY_TARGET: Record<string, Set<string>> = {
    personne: documentsOf(readSchema("natural-person-record.json")),
    bien: documentsOf(readSchema("dwelling-record.json")),
    operation: documentsOf(readSchema("letting-operation.json")),
    societe: documentsOf(readSchema("legal-entity-record.json")),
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
    // And the company's, by name.
    for (const id of ["personne_morale_KBIS", "personne_morale_statuts", "cni_representant", "rib_client"]) {
      expect(BY_TARGET.societe.has(id)).toBe(true);
    }
  });

  it("the copies for the company (annexesPourLaSociete) only target legal entity record slots", () => {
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
