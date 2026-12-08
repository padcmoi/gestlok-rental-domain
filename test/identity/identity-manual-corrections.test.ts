import { describe, expect, it } from "vitest";
import { applyIdentityCorrections, isMeaningfulIdentityCorrection } from "../../src/identity/identity-manual-corrections";
import { documentsInWrongName } from "../../src/documents/search-all-readings";
import { registerDocumentReading } from "../../src/documents/document-reading-registry";

/** Reads a nested value of the untyped document fields without casting. */
function pick(source: unknown, ...path: string[]) {
  let value: unknown = source;
  for (const key of path) {
    value = typeof value === "object" && value !== null ? Object.entries(value).find(([k]) => k === key)?.[1] : undefined;
  }
  return value;
}

/**
 * CORRECT A READING WITHOUT PAYING AGAIN, AND CLEAR AN ALERT THAT IS NOT ONE.
 *
 * ⚠⚠ The agency, 31/08/2026: « tu m'informes d'un problème et je peux ouvrir la
 * pièce et éventuellement la relire, mais je ne peux pas modifier la lecture,
 * ce qui est un problème car l'utilisateur n'aura pas accès à cette interface
 * pour faire les modifs, il devra corriger en direct. »
 *
 * The alerts left that day ALL came from a single character
 * miscopied in the strip: an O instead of a 0 for M. PELLAN, a chevron in
 * place of a check digit for Mme BENKHALED, an extra U on the
 * passport of Mme XU. Those documents were all fine.
 *
 * ⚠ M. PELLAN'S CARD IS NO LONGER AN ALERT CASE, and that is a gain. Since
 * the two readers were merged, the repair of shape confusions applies
 * to both paths: its « O » is fixed, the check digits come out
 * right, and the card no longer comes up. A dedicated test bench pins it
 * (`mrz-bandes-reelles.test.ts`).
 *
 * This bench therefore needs a document that stays flagged: M. HERVÉ's,
 * whose general check digit was read as « S » instead of a digit. No repair
 * can guess which digit it was, and that is just as well: it is
 * exactly the case where the property manager must decide, document open.
 */

const ID = "app_folder.6312.piece_identite";
const FILE_NAME = "piece_identite_Jean_francoisHERVE_0a0a1.pdf";
const PRINCIPALS = ["Jean francois Herve"];

// M. HERVÉ's card, as the engine returned it on 31/08 at 14:50.
const HERVE = {
  typeReel: "cni",
  cni: {
    nom: "HERVÉ",
    prenoms: "JEAN-FRANÇOIS",
    dateNaissance: "1966-02-11",
    numeroDocument: "151142870939",
    mrz: "IDFRAHERVE<<<<<<<<<<<<<<<<<<<996139\n151142870939<2JEAN<FRANCOIS<6602118MS",
  },
};

function herveRegistry() {
  return registerDocumentReading(
    {},
    {
      documentId: ID,
      libelleGed: "Piece identite",
      nomFichier: FILE_NAME,
      nature: "cni",
      champs: HERVE,
      luLe: "2026-08-31T14:50:00.000Z",
    }
  );
}

const REFERENCE_DAY = "2026-08-31T16:00:00.000Z";

/**
 * ⚠⚠ A DOCUMENT WHOSE STRIP CONTRADICTS THE NAME READ, the only case that still alerts
 * since the order of 03/09/2026. It is the passport of 6273: the strip carries
 * TESSIER when the document shows BENKHALED. Without this case, the
 * correction gestures would no longer be tested at all.
 */
const OTHER_ID = "d-cni-contredit";
function contradictingRegistry() {
  return registerDocumentReading(
    {},
    {
      documentId: OTHER_ID,
      libelleGed: "Piece identite",
      nomFichier: "passeport.pdf",
      nature: "cni",
      champs: {
        typeReel: "cni",
        cni: {
          nom: "HERVÉ",
          prenoms: "JEAN-FRANÇOIS",
          dateNaissance: "1986-05-06",
          dateExpiration: "2024-12-01",
          sexe: "F",
          numeroDocument: "08M352002",
          mrz: "P<FRTESSIER<<CELINE<<<<<<<<<<<<<<<<<<<<<<08M352002FRA8605061F2412014<<<<<<<<<<<<<<<<<4",
        },
      },
      luLe: "2026-08-31T14:50:00.000Z",
    }
  );
}

describe("correcting an identity reading", () => {
  /**
   * ⚠⚠ THE RULE CHANGED ON 03/09/2026, ON THE AGENCY'S ORDER.
   *
   * A strip whose check digits could not be recomputed but
   * which CONFIRMS the name read no longer raises an alert. Measured the same day on
   * the cards of 6141: the engine copies the strip with wrong characters
   * (a swallowed key, an H for an M, a D for a 0) on perfect cards,
   * so that the alert fired on every clean document. The agency:
   * « ici tu affiches encore des erreurs alors que tu as lu les pièces [...] on
   * annule ce process. »
   *
   * ⚠ WHAT STAYS FLAGGED, and the 6273 hole is not reopened: an
   * UNREADABLE strip, an INCONSISTENT strip, and a strip that CONTRADICTS the name read.
   */
  it("⚠⚠ a band that CONFIRMS the name raises no alert anymore, even without its keys", () => {
    const alerts = documentsInWrongName(herveRegistry(), PRINCIPALS);
    expect(alerts).toEqual([]);
  });

  it('"validate anyway" clears the alert WITHOUT rewriting anything', () => {
    // ⚠ The gesture of the property manager who opened the document and found that the
    // reading matches it: it is the STRIP that is miscopied, not the
    // card. Nothing is changed, the alert goes away.
    const corrected = applyIdentityCorrections(herveRegistry(), {
      [ID]: {
        documentId: ID,
        champs: {},
        valideQuandMeme: true,
        quand: REFERENCE_DAY,
        motif: "carte ouverte, elle porte bien 11/02/1966",
      },
    });
    expect(documentsInWrongName(corrected, PRINCIPALS)).toEqual([]);
    const idCard = pick(corrected[ID].champs, "cni");
    // Nothing moved in the identity: this is not a rewrite.
    expect(pick(idCard, "dateNaissance")).toBe("1966-02-11");
    expect(pick(idCard, "nom")).toBe("HERVÉ");
  });

  it("a field correction replaces the value AND keeps the original reading", () => {
    const corrected = applyIdentityCorrections(herveRegistry(), {
      [ID]: {
        documentId: ID,
        champs: { prenoms: "Jean-François", dateNaissance: "1966-02-11" },
        valideQuandMeme: false,
        quand: REFERENCE_DAY,
      },
    });
    const fields = corrected[ID].champs;
    expect(pick(fields, "cni", "prenoms")).toBe("Jean-François");
    // ⚠ THE ORIGINAL READING IS NEVER LOST: without it, one can no longer
    // check what was changed, nor go back.
    expect(pick(fields, "cniLue", "prenoms")).toBe("JEAN-FRANÇOIS");
    // Only the field REALLY changed is counted: the entered date was already
    // the one that had been read.
    expect(pick(fields, "identiteChampsCorriges")).toEqual(["prenoms"]);
    expect(pick(fields, "identiteCorrigeeLe")).toBe(REFERENCE_DAY);
  });

  it("⚠ correcting a field does NOT clear the alert by itself", () => {
    // The strip CONTRADICTS the name: correcting a first name changes nothing. It takes
    // the property manager's explicit finding, document open.
    const corrected = applyIdentityCorrections(contradictingRegistry(), {
      [OTHER_ID]: {
        documentId: OTHER_ID,
        champs: { prenoms: "Celine" },
        valideQuandMeme: false,
        quand: REFERENCE_DAY,
      },
    });
    expect(documentsInWrongName(corrected, PRINCIPALS)).toHaveLength(1);
  });

  it('"validate anyway" clears the alert of a contradicting band', () => {
    const corrected = applyIdentityCorrections(contradictingRegistry(), {
      [OTHER_ID]: {
        documentId: OTHER_ID,
        champs: {},
        valideQuandMeme: true,
        quand: REFERENCE_DAY,
        motif: "carte ouverte, elle porte bien ce nom",
      },
    });
    expect(documentsInWrongName(corrected, PRINCIPALS)).toEqual([]);
  });

  it("an entry identical to the reading is not a correction", () => {
    const corrected = applyIdentityCorrections(herveRegistry(), {
      [ID]: {
        documentId: ID,
        champs: { nom: "HERVÉ", prenoms: "  JEAN-FRANÇOIS  " },
        valideQuandMeme: false,
        quand: REFERENCE_DAY,
      },
    });
    expect(pick(corrected[ID].champs, "identiteChampsCorriges")).toEqual([]);
  });

  it("reverting to the engine reading: the original registry comes back", () => {
    // Apply, then remove the correction: nothing must remain.
    const withCorrection = applyIdentityCorrections(herveRegistry(), {
      [ID]: {
        documentId: ID,
        champs: { nom: "AUTRE" },
        valideQuandMeme: true,
        quand: REFERENCE_DAY,
      },
    });
    expect(pick(withCorrection[ID].champs, "cni", "nom")).toBe("AUTRE");
    const withoutCorrection = applyIdentityCorrections(herveRegistry(), {});
    const fields = withoutCorrection[ID].champs;
    expect(pick(fields, "cni", "nom")).toBe("HERVÉ");
    expect(pick(fields, "identiteValideeParLeGestionnaire")).toBeUndefined();
    // ⚠ This document's strip CONFIRMS the name: no more alert since
    // 03/09/2026. What is tested here is the return to the original reading.
    expect(documentsInWrongName(withoutCorrection, PRINCIPALS)).toEqual([]);
  });

  it("an empty correction touches nothing", () => {
    expect(isMeaningfulIdentityCorrection(undefined)).toBe(false);
    expect(
      isMeaningfulIdentityCorrection({
        documentId: "x",
        champs: { nom: "   " },
        valideQuandMeme: false,
        quand: REFERENCE_DAY,
      })
    ).toBe(false);
    const registry = herveRegistry();
    expect(applyIdentityCorrections(registry, {})).toEqual(registry);
  });

  it("⚠ a validated document stays an ORDINARY document for everything else", () => {
    // The flag must not turn the document into something else: its nature,
    // its file and its identifier do not move.
    const corrected = applyIdentityCorrections(herveRegistry(), {
      [ID]: { documentId: ID, champs: {}, valideQuandMeme: true, quand: REFERENCE_DAY },
    });
    const p = corrected[ID];
    expect(p.nature).toBe("cni");
    expect(p.nomFichier).toBe(FILE_NAME);
    expect(p.documentId).toBe(ID);
  });
});
