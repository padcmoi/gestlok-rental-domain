import { describe, expect, it } from "vitest";
import { simulatedGp1Checkmarks } from "../../src/gp1/gp1-checkbox-simulation";
import type { DocumentChecklistItem, ChecklistItemStatus } from "../../src/owner-file/owner-file-completeness";

function makeBox(key: string, state: ChecklistItemStatus, required: boolean, label = key) {
  return {
    cle: key,
    libelle: label,
    famille: "Le bien",
    etat: state,
    motif: `motif ${key}`,
    pieces: [],
    exige: required,
  } satisfies DocumentChecklistItem;
}

function checkmarks(boxes: DocumentChecklistItem[]) {
  return simulatedGp1Checkmarks({ cases: boxes, aReclamer: [], aRedeposer: [], complet: false, vertes: 0, exigees: 0 });
}

function checkmarkFor(boxes: DocumentChecklistItem[], field: string) {
  return checkmarks(boxes).find((c) => c.champ === field);
}

describe("simulatedGp1Checkmarks", () => {
  it("ticks a yellow case (annotated) as validated, with no refusal comment", () => {
    const titleDeed = checkmarkFor([makeBox("titrePropriete", "annote", true)], "titre_propriete_validation");

    expect(titleDeed).toMatchObject({ valeur: true, champCommentaire: null, commentaire: null, couleur: "vert" });
  });

  it("leaves untouched a piece this folder does not require and that is missing", () => {
    const boxes = [
      makeBox("kbis", "absent", false),
      makeBox("bail", "absent", false),
      makeBox("etatDesLieux", "illisible", false),
    ];

    for (const field of ["kbis_validation", "bail_dument_signe_validation", "edl_entree_signe_validation"]) {
      expect(checkmarkFor(boxes, field)).toMatchObject({ valeur: null, champCommentaire: null, commentaire: null });
    }
  });

  it("still validates a piece not required here when it was provided", () => {
    expect(checkmarkFor([makeBox("bail", "complet", false)], "bail_dument_signe_validation")?.valeur).toBe(true);
  });

  it("refuses a required piece missing or unreadable, its reason in the validation comment", () => {
    const boxes = [makeBox("rib", "absent", true), makeBox("taxeFonciere", "illisible", true)];

    expect(checkmarkFor(boxes, "rib_validation")).toMatchObject({
      valeur: false,
      champCommentaire: "rib_validation_comments",
      commentaire: "motif rib",
      couleur: "rouge",
    });
    expect(checkmarkFor(boxes, "derniere_taxe_fonciere_validation")).toMatchObject({ valeur: false, couleur: "orange" });
  });

  it("ticks the articles of a company in their own column", () => {
    expect(checkmarkFor([makeBox("statuts", "complet", true)], "status_societe_validation")?.valeur).toBe(true);
  });

  it("leaves a case still waiting for its reading untouched", () => {
    expect(checkmarkFor([makeBox("rib", "attente", true)], "rib_validation")?.valeur).toBeNull();
  });

  describe("the identity cards, one case each, one column in GP1", () => {
    const idCard = (name: string, state: ChecklistItemStatus, required = true) =>
      makeBox(`pieceIdentite#${name}`, state, required, `Pièce d'identité - ${name}`);

    it("validates when every owner provided a card, an annotated one included", () => {
      const identity = checkmarkFor([idCard("Jean", "complet"), idCard("Anne", "annote")], "piece_identite_validation");

      expect(identity).toMatchObject({ valeur: true, commentaire: null });
    });

    it("refuses when a required card is missing, and names its owner", () => {
      const identity = checkmarkFor([idCard("Jean", "complet"), idCard("Anne", "absent")], "piece_identite_validation");

      expect(identity).toMatchObject({ valeur: false, champCommentaire: "piece_identite_validation_comments" });
      expect(identity?.commentaire).toContain("Anne");
    });

    it("ignores a card that is not required here", () => {
      const identity = checkmarkFor([idCard("Jean", "complet"), idCard("Anne", "absent", false)], "piece_identite_validation");

      expect(identity?.valeur).toBe(true);
    });
  });
});
