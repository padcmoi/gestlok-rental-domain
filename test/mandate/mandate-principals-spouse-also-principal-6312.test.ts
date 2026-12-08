import { describe, expect, it } from "vitest";
import { spouseUnderBothNames, principalDesignatedBySpouse } from "../../src/mandate/mandate-principals";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";

/**
 * THE SPOUSE WHO IS ALREADY A PRINCIPAL IS NOT TWO PEOPLE (6312, 05/09/2026).
 *
 * ⚠⚠ The screen showed, one under the other:
 *     Autres propriétaires du bien, co-mandants   →  M Sophea Faure
 *     Nom du conjoint du mandant                  →  Pen Sophea
 *
 * It is the same woman: Mrs PEN Sophea, married name FAURE. The agency: « ici tu
 * as faux, et pourtant on a vu ce cas plusieurs fois ; il me semblait là
 * aussi que c'était traité. » Rule 32 handled it, but only at SENDING time.
 *
 * ⚠⚠ AND THE GP1 TITLE IS WRONG HERE: the record says « M » for a woman. The
 * gender is therefore read from the IDENTITY DOCUMENT, or not written.
 */
const CO_PRINCIPALS = [{ prenom: "Sophea", nom: "Faure" }];

function withIdCard(sex: string | null) {
  // ⚠ `inscrire` is PURE: it returns a registry, it does not change its own.
  return registerDocumentReading(
    {},
    {
      documentId: "app_folder.6312.piece_identite",
      libelleGed: "Piece identite",
      nomFichier: "piece_identite_SopheaFAURE.pdf",
      nature: "cni",
      champs: {
        typeReel: "cni",
        cni: { nom: "FAURE", nomNaissance: "PEN", prenoms: "Sophea", sexe: sex },
      },
      luLe: "2026-09-05T10:00:00.000Z",
    }
  );
}

describe("the spouse who is also a principal", () => {
  it("⚠⚠ is written under both names, with « épouse » read from the card", () => {
    expect(spouseUnderBothNames("Pen Sophea", CO_PRINCIPALS, withIdCard("F"))).toBe("Pen Sophea, épouse Faure");
  });

  it("⚠ « époux » when the card says M", () => {
    expect(spouseUnderBothNames("Pen Sophea", CO_PRINCIPALS, withIdCard("M"))).toBe("Pen Sophea, époux Faure");
  });

  /**
   * ⚠⚠ WITHOUT A CARD READ, THE GENDER IS NOT GUESSED. The neutral mention
   * says the same without assuming anything: better than a made-up
   * « épouse », especially when the only other source, the GP1 title, is
   * wrong.
   */
  it("⚠⚠ with no sex on the document, the mention is neutral and guesses nothing", () => {
    const r = spouseUnderBothNames("Pen Sophea", CO_PRINCIPALS, withIdCard(null));
    expect(r).toContain("Pen Sophea");
    expect(r).toContain("la même personne que Sophea Faure");
    expect(r).not.toContain("épouse");
    expect(r).not.toContain("époux");
  });

  it("⚠ a spouse who is NOT a principal stays written as is", () => {
    // The 6273 case: Amar HAMIDI is the spouse, not an owner.
    expect(spouseUnderBothNames("Amar Hamidi", [{ prenom: "Samira", nom: "Haddouche" }], {})).toBe("Amar Hamidi");
  });

  it("a file without a spouse returns nothing", () => {
    expect(spouseUnderBothNames(null, CO_PRINCIPALS, {})).toBeNull();
    expect(spouseUnderBothNames("   ", CO_PRINCIPALS, {})).toBeNull();
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE REAL 6312, AND HER CARD DOES NOT CARRY THE MARRIED NAME.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * Measured on the stored readings (names changed here): Madame's card
   * returns nom = « PEN », prénoms = « SOPHEA », sexe = « F ». The married name
   * FAURE is NOT on it; it only appears in the file name, which is never
   * information.
   *
   * The bridge through the document cannot be made. Rule 32 decides: the
   * missing word, FAURE, is the main principal's name, read on the deed and
   * on his own card. It is a married name, not an unknown.
   */
  function real6312() {
    let r: DocumentReadingRegistry = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.piece_identite",
        libelleGed: "Piece identite",
        nomFichier: "piece_identite_Jean_baptisteFAURE_b4c1f.pdf",
        nature: "cni",
        champs: {
          typeReel: "cni",
          cni: { nom: "FAURE", prenoms: "JEAN-BAPTISTE", sexe: "M" },
        },
        luLe: "2026-09-05T10:00:00.000Z",
      }
    );
    r = registerDocumentReading(r, {
      documentId: "app_folder.6312.piece_identite_2",
      libelleGed: "Piece identite",
      nomFichier: "piece_identite_SopheaFAURE_7d2e9.jpg",
      nature: "cni",
      // ⚠ The card carries ONLY PEN and SOPHEA: no FAURE.
      champs: { typeReel: "cni", cni: { nom: "PEN", prenoms: "SOPHEA", sexe: "F" } },
      luLe: "2026-09-05T10:01:00.000Z",
    });
    return r;
  }

  it("⚠⚠ on the real 6312, « Pen Sophea » becomes « épouse Faure »", () => {
    expect(spouseUnderBothNames("Pen Sophea", CO_PRINCIPALS, real6312())).toBe("Pen Sophea, épouse Faure");
  });

  /**
   * ⚠⚠ AND TWO STRANGERS SHARING A FIRST NAME ARE NOT MERGED. « Sophea
   * Martin » is not « Pen Sophea »: MARTIN is nobody's name in the file, and
   * the match must fail.
   */
  it("⚠⚠ a shared first name is not enough to merge two people", () => {
    expect(spouseUnderBothNames("Pen Sophea", [{ prenom: "Sophea", nom: "Martin" }], real6312())).toBe("Pen Sophea");
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE CARD CARRIES THE MARRIED NAME, AND IT DECIDES.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The agency, 05/09/2026, with a photo of the card: « mais comment tu peux
   * encore dire ça ? Ce n'est pas assez clair en pièce jointe ? »
   *
   * Mrs PEN's card carries, under printed labels:
   *     NOM / Surname ................ PEN
   *     NOM D'USAGE / Alternate name . ép. FAURE
   *
   * ⚠⚠ AND THE READING HAD ALREADY CAUGHT IT: `nomUsage = "FAURE"`, measured
   * in the server's stored reading. It was the MATCHING that ignored this
   * field, and forced rules to rebuild information already extracted and
   * stored in the right place.
   *
   * ⚠ No more expensive model was needed: the reading did its job.
   */
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ KNOWING WHETHER THE SPOUSE IS ALREADY A PRINCIPAL, NOT GUESSING IT FROM TEXT.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The agency's finding of 06/09/2026: « tu as le mandant 1 et le mandant 2,
   * pourquoi tu rajoutes le mandant ? Efface ça, et code pour tous les autres
   * dossiers. » The screen must drop the "spouse" line when it repeats a
   * principal who already has a block.
   *
   * ⚠ Searching for the word « épouse » in the displayed value would be
   * reading our own output: the slightest rewording would break the rule.
   * This computation answers, and it serves both places.
   *
   * ⚠⚠ AND "ALL THE OTHER FILES" IS NOT A FIGURE OF SPEECH: on the 6273, Amar
   * HAMIDI is the spouse WITHOUT being an owner. His line must stay, or the
   * mandate would go out without him.
   */
  it("⚠⚠ the spouse who IS a principal is recognised as such", () => {
    expect(principalDesignatedBySpouse("Pen Sophea", CO_PRINCIPALS, real6312())).toEqual({ prenom: "Sophea", nom: "Faure" });
  });

  it("⚠⚠ the spouse who is NOT a principal is not (6273, Amar HAMIDI)", () => {
    expect(principalDesignatedBySpouse("Amar Hamidi", [{ prenom: "Samira", nom: "Haddouche" }], {})).toBeNull();
  });

  it("without a spouse, there is nothing to match", () => {
    expect(principalDesignatedBySpouse(null, CO_PRINCIPALS, {})).toBeNull();
  });

  it("⚠⚠ the married name read on the card is enough, with no heuristic", () => {
    const r = registerDocumentReading(
      {},
      {
        documentId: "authentication_otherowner.90017.piece_identite",
        libelleGed: "Piece identite",
        nomFichier: "piece_identite_SopheaFAURE_7d2e9.jpg",
        nature: "cni",
        champs: {
          typeReel: "cni",
          // ⚠ Exactly what the reader returns for this card.
          cni: {
            nom: "PEN",
            prenoms: "SOPHEA",
            nomUsage: "FAURE",
            lieuNaissance: "VILLEFICTIVE",
            sexe: "F",
          },
        },
        luLe: "2026-09-05T10:00:00.000Z",
      }
    );
    // ⚠ No other principal in the file: rule 32 cannot apply. Only the
    // married name carried by the card allows the match.
    expect(spouseUnderBothNames("Pen Sophea", CO_PRINCIPALS, r)).toBe("Pen Sophea, épouse Faure");
  });
});
