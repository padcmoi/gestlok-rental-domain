import { describe, expect, it } from "vitest";
import {
  isDocumentAlreadyRead,
  registerDocumentReading,
  hasMisleadingLabel,
  kindAnnouncedByLabel,
  documentReadingOrder,
  readingsOfKind,
  type RegisteredDocumentReading,
  type DocumentReadingRegistry,
} from "../../src/documents/document-reading-registry";

function reading(p: Partial<RegisteredDocumentReading> & { documentId: string }) {
  return {
    libelleGed: "",
    nomFichier: "doc.pdf",
    nature: "autre",
    champs: {},
    luLe: "2026-08-14T10:00:00.000Z",
    ...p,
  } satisfies RegisteredDocumentReading;
}

describe("what the label leads us to expect", () => {
  it("recognizes the document store labels", () => {
    expect(kindAnnouncedByLabel("Titre de propriete")).toBe("acte");
    expect(kindAnnouncedByLabel("Piece identite")).toBe("cni");
    expect(kindAnnouncedByLabel("RIB")).toBe("rib");
    expect(kindAnnouncedByLabel("Attestation PNO")).toBe("pno");
    expect(kindAnnouncedByLabel("Taxe fonciere")).toBe("taxe");
    expect(kindAnnouncedByLabel("DPE")).toBe("diagnostic");
  });

  it("reads an accented, capitalized or punctuated label the same way", () => {
    // ⚠ The document store mixes all three spellings for the same document kind.
    expect(kindAnnouncedByLabel("Pièce d’identité")).toBe("cni");
    expect(kindAnnouncedByLabel("Piece d'identite")).toBe("cni");
    expect(kindAnnouncedByLabel("TAXE FONCIÈRE 2025")).toBe("taxe");
    expect(kindAnnouncedByLabel("Titre de propriété")).toBe("acte");
    expect(kindAnnouncedByLabel("État des lieux")).toBe("edl");
    expect(kindAnnouncedByLabel("Relevé d’identité bancaire")).toBe("rib");
  });

  it("guesses nothing when the label is empty or silent", () => {
    expect(kindAnnouncedByLabel("")).toBeNull();
    expect(kindAnnouncedByLabel("   ")).toBeNull();
    expect(kindAnnouncedByLabel("Document 3")).toBeNull();
  });

  it("does not mistake « rib » for a word containing it", () => {
    // « Contribution », « distribution »: without the word boundary, each would
    // pass any document off as a bank details form.
    expect(kindAnnouncedByLabel("Contribution fonciere")).not.toBe("rib");
    expect(kindAnnouncedByLabel("Distribution des charges")).not.toBe("rib");
  });

  /**
   * ⚠⚠ « STATUS SOCIETE »: the label GP1 ACTUALLY uses, found on 6455 on
   * 04/09/2026, without accent and with an English-style « status ». Writing
   * the pattern from memory, on the word « statuts », would have missed the
   * only measured case.
   *
   * ⚠ It comes BEFORE the Kbis: both documents are about the same company, and
   * a label naming the articles must not light up the Kbis slot while it is
   * being opened.
   */
  it("⚠⚠ recognizes the company articles without mistaking them for the Kbis", () => {
    expect(kindAnnouncedByLabel("Status societe")).toBe("statuts");
    expect(kindAnnouncedByLabel("Statuts de la SCI")).toBe("statuts");
    expect(kindAnnouncedByLabel("STATUTS MIS A JOUR")).toBe("statuts");
    expect(kindAnnouncedByLabel("Kbis")).toBe("kbis");
    expect(kindAnnouncedByLabel("Extrait immatriculation")).toBe("kbis");
  });
});

describe("the label and the content contradict each other", () => {
  it("flags the PNO slot holding a bank details form", () => {
    expect(hasMisleadingLabel(reading({ documentId: "a", libelleGed: "Attestation PNO", nature: "rib" }))).toBe(true);
  });

  it("flags nothing when they agree", () => {
    expect(hasMisleadingLabel(reading({ documentId: "a", libelleGed: "RIB", nature: "rib" }))).toBe(false);
  });

  it("flags nothing when the label announced nothing", () => {
    // A silent label cannot lie. Showing it as a mismatch would make the
    // manager doubt a perfectly read document.
    expect(hasMisleadingLabel(reading({ documentId: "a", libelleGed: "Document 3", nature: "rib" }))).toBe(false);
  });
});

describe("a document is read only once", () => {
  it("registers then recognizes", () => {
    const r = registerDocumentReading({}, reading({ documentId: "d1", nature: "rib" }));
    expect(isDocumentAlreadyRead(r, "d1")).toBe(true);
    expect(isDocumentAlreadyRead(r, "d2")).toBe(false);
  });

  it("never overwrites a reading already registered", () => {
    // Otherwise a second, less equipped pass would degrade what we knew.
    const r1 = registerDocumentReading({}, reading({ documentId: "d1", nature: "rib", champs: { iban: "FR76" } }));
    const r2 = registerDocumentReading(r1, reading({ documentId: "d1", nature: "autre", champs: {} }));
    expect(r2.d1.nature).toBe("rib");
    expect(r2.d1.champs).toEqual({ iban: "FR76" });
  });

  it("does not mutate the registry it receives", () => {
    const r1: DocumentReadingRegistry = {};
    registerDocumentReading(r1, reading({ documentId: "d1" }));
    expect(Object.keys(r1)).toHaveLength(0);
  });
});

describe("the reading order", () => {
  const available = [
    { documentId: "d1", libelle: "Attestation PNO" },
    { documentId: "d2", libelle: "Document sans nom" },
    { documentId: "d3", libelle: "RIB" },
  ];

  it("puts first what the registry already knows", () => {
    const r = registerDocumentReading({}, reading({ documentId: "d9", nature: "rib", champs: { iban: "FR76" } }));
    const { deja: alreadyRead, aLire: toRead } = documentReadingOrder(r, available, "rib");
    expect(alreadyRead.map((p) => p.documentId)).toEqual(["d9"]);
    expect(toRead).toEqual(["d3", "d1", "d2"]);
  });

  it("offers the promising labels first, without dropping the others", () => {
    const { aLire: toRead } = documentReadingOrder({}, available, "pno");
    expect(toRead[0]).toBe("d1");
    // ⚠ The others stay in the list: the real PNO of file 6381 was filed
    // under a label that did not announce it.
    expect(toRead).toHaveLength(3);
  });

  it("never opens a document already read, even of another kind", () => {
    // That is the whole point of the registry: we know d3 is a deed, reopening
    // it while looking for a bank details form would mean paying to relearn.
    const r = registerDocumentReading({}, reading({ documentId: "d3", libelleGed: "RIB", nature: "acte" }));
    const { aLire: toRead } = documentReadingOrder(r, available, "rib");
    expect(toRead).not.toContain("d3");
    expect(toRead).toEqual(["d1", "d2"]);
  });

  it("returns an empty list when everything has been read", () => {
    let r: DocumentReadingRegistry = {};
    for (const d of available) r = registerDocumentReading(r, reading({ documentId: d.documentId, nature: "autre" }));
    const { deja: alreadyRead, aLire: toRead } = documentReadingOrder(r, available, "rib");
    expect(toRead).toEqual([]);
    expect(alreadyRead).toEqual([]);
  });
});

describe("what the registry gives back", () => {
  it("returns the documents of a kind in reading order", () => {
    let r = registerDocumentReading({}, reading({ documentId: "d1", nature: "rib" }));
    r = registerDocumentReading(r, reading({ documentId: "d2", nature: "acte" }));
    r = registerDocumentReading(r, reading({ documentId: "d3", nature: "rib" }));
    expect(readingsOfKind(r, "rib").map((p) => p.documentId)).toEqual(["d1", "d3"]);
  });
});
