import { describe, expect, it } from "vitest";

import { attachmentsToSend } from "../../src/mynotary/mynotary-document-attachments";
import { countryIsoAlpha2 } from "../../src/mynotary/mynotary-mandate-records";

/**
 * ⚠⚠ TWO PRINCIPALS EACH HAVE AN IDENTITY DOCUMENT, AND THAT IS NOT A DUPLICATE.
 *
 * The agency's finding of 28/08/2026, with his MyNotary screenshot as proof:
 * « Hao CHEN · Carte d'identité · 0 fichier », alors que son passeport est lu
 * and kept (birthplace, nationality « CHINESE », number). His document was
 * DISCARDED, on the grounds that
 * « l'emplacement est déjà rempli par une autre pièce du dossier » - celle de
 * his wife's.
 *
 * The uniqueness rule applied per slot. It now applies per PERSON,
 * and stays whole for everything else: two property tax notices are still a duplicate.
 */

const doc = (id: string, lastName: string, firstNames: string) => ({
  documentId: id,
  nature: "cni" as const,
  nomFichier: `piece_identite_${id}.pdf`,
  libelleGed: "Piece identite",
  champs: { cni: { typeDocument: "passeport", nom: lastName, prenoms: firstNames } },
  luLe: "2026-08-28T18:00:00.000Z",
});

describe("the identity documents of two principals", () => {
  it("BOTH are sent, each naming its holder", () => {
    const { annexes, ignorees: ignored } = attachmentsToSend({
      a: doc("a", "XU", "LAN"),
      b: doc("b", "CHEN", "HAO"),
    });
    expect(ignored).toEqual([]);
    // Two documents × two slots (its type + « carte d'identité »).
    expect(annexes).toHaveLength(4);
    expect(new Set(annexes.map((x) => x.pourQui))).toEqual(new Set(["LAN XU", "HAO CHEN"]));
  });

  it("the same document is not sent twice for the same person", () => {
    const { annexes, ignorees: ignored } = attachmentsToSend({
      a: doc("a", "XU", "LAN"),
      b: doc("b", "XU", "LAN"),
    });
    expect(annexes).toHaveLength(2);
    // Two rejections: one per slot (its type, and « carte d'identité »).
    expect(ignored).toHaveLength(2);
  });

  it("uniqueness stays whole for what belongs to nobody", () => {
    // Two property tax notices on the same property: the second is indeed a duplicate.
    const taxNotice = (id: string) => ({
      documentId: id,
      nature: "taxe" as const,
      nomFichier: `taxe_${id}.pdf`,
      libelleGed: "Taxe fonciere",
      champs: { taxe: {} },
      luLe: "2026-08-28T18:00:00.000Z",
    });
    const { ignorees: ignored } = attachmentsToSend({ a: taxNotice("a"), b: taxNotice("b") });
    expect(ignored).toHaveLength(1);
  });
});

describe("the nationality read on a foreign passport", () => {
  it("the fallback applies to the RESULT, not to the raw value", () => {
    // The passport of 6836 bears `nationalite: "CHINESE"` (an English word
    // the table ignored) AND `paysEmetteur: "CHN"`. Written
    // `codePays(nationalite ?? paysEmetteur)`, the `??` never fired:
    // a present but untranslatable value prevented the translatable value from
    // being used, and the field went out empty.
    expect(countryIsoAlpha2("CHINESE")).toBe("CN");
    expect(countryIsoAlpha2("CHN")).toBe("CN");
    expect(countryIsoAlpha2(undefined) ?? countryIsoAlpha2("CHN")).toBe("CN");
  });

  it("nationalities written in English are recognized", () => {
    expect(countryIsoAlpha2("SWISS")).toBe("CH");
    expect(countryIsoAlpha2("British")).toBe("GB");
    expect(countryIsoAlpha2("portuguese")).toBe("PT");
  });
});
