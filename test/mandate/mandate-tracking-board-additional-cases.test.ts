import { describe, it, expect, vi, afterEach } from "vitest";
/**
 * The manager's kanban board (the agency's request of 28/07/2026).
 *
 * What is tested here is the move rule: the board lets everything through,
 * going back included, EXCEPT the two stages that commit towards a third
 * party: archiving before the GP1 export, and "mandate drafted" without a
 * sending to MyNotary. The data is made up.
 */
import {
  mandateCardMoveAllowed,
  moveMandateCard,
  inferredMandateStage,
  MANDATE_STAGES,
  mandateCardsInStage,
  type MandateCard,
} from "../../src/mandate/mandate-tracking-board";

function makeCard(f: Partial<MandateCard> = {}) {
  return {
    jeton: "jet-0001",
    etape: "dossier_incomplet",
    creeLe: "2026-09-01T08:00:00.000Z",
    majLe: "2026-09-01T08:00:00.000Z",
    ...f,
  } satisfies MandateCard;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the board columns", () => {
  it("go from the incomplete file to the archive, in the order of the journey", () => {
    expect(MANDATE_STAGES.map((e) => e.cle)).toEqual([
      "dossier_incomplet",
      "dossier_complet",
      "mandat_redige",
      "mandat_signe",
      "termine",
      "export_gp1",
      "archive",
    ]);
  });

  it("all state their name and what is done in them", () => {
    // A column without help would leave the manager guessing what goes in it.
    for (const e of MANDATE_STAGES) {
      expect(e.titre.trim()).not.toBe("");
      expect(e.aide.trim()).not.toBe("");
    }
  });

  it("only flag as automatic the two stages set by the software", () => {
    // "Dossier complet" and "mandat rédigé" are reached by the journey itself;
    // the others are set by hand.
    expect(MANDATE_STAGES.filter((e) => e.automatique).map((e) => e.cle)).toEqual(["dossier_complet", "mandat_redige"]);
  });
});

describe("the stage inferred from the state of the file", () => {
  it("declares complete a file that lacks nothing", () => {
    expect(inferredMandateStage([])).toBe("dossier_complet");
  });

  it("a single missing document is enough to call it incomplete", () => {
    expect(inferredMandateStage(["RIB du bailleur"])).toBe("dossier_incomplet");
    expect(inferredMandateStage(["RIB du bailleur", "Dernière taxe foncière"])).toBe("dossier_incomplet");
  });

  it("does not declare incomplete a file whose missing items were not computed", () => {
    // Without a list, the software observed nothing: showing "incomplete"
    // would make up a reproach, and send the uploader back to finished input.
    expect(inferredMandateStage(undefined)).toBe("dossier_complet");
  });
});

describe("what moves are allowed", () => {
  it("lets a card go back, from mandate signed to incomplete file", () => {
    // Deliberate choice of the module: a file declared complete can turn out
    // incomplete on review. Forbidding going back would make the manager work
    // beside the software.
    expect(mandateCardMoveAllowed(makeCard({ etape: "mandat_signe" }), "dossier_incomplet")).toEqual({ ok: true });
  });

  it("lets through the columns that commit no one", () => {
    const complete = makeCard({ etape: "dossier_complet" });
    expect(mandateCardMoveAllowed(complete, "mandat_signe")).toEqual({ ok: true });
    expect(mandateCardMoveAllowed(complete, "termine")).toEqual({ ok: true });
    expect(mandateCardMoveAllowed(complete, "export_gp1")).toEqual({ ok: true });
  });

  it("asks nothing when the card drops back into its own column", () => {
    // A card put back where it was crosses nothing: the archiving safeguard
    // must not refuse it, even without a GP1 export.
    expect(mandateCardMoveAllowed(makeCard({ etape: "archive" }), "archive")).toEqual({ ok: true });
  });
});

describe("the archiving safeguard", () => {
  it("refuses to archive a file GP1 does not know", () => {
    const refusal = mandateCardMoveAllowed(makeCard({ etape: "termine" }), "archive");
    expect(refusal.ok).toBe(false);
    expect(refusal).toHaveProperty("raison", expect.stringContaining("exporté vers GP1"));
  });

  it("still refuses when a GP1 reference exists but the export never happened", () => {
    // ⚠ A reserved reference is not an export: the card would go to the
    // archives before GP1 received any data.
    const refusal = mandateCardMoveAllowed(makeCard({ etape: "termine", gp1: { reference: "REF-TEST-0001" } }), "archive");
    expect(refusal.ok).toBe(false);
  });

  it("allows archiving as soon as the export is timestamped", () => {
    const exported = makeCard({
      etape: "export_gp1",
      gp1: { reference: "REF-TEST-0001", exporteLe: "2026-09-12T10:00:00.000Z" },
    });
    expect(mandateCardMoveAllowed(exported, "archive")).toEqual({ ok: true });
  });
});

describe("the mandate drafted safeguard", () => {
  it("refuses to declare drafted a file that never went to MyNotary", () => {
    const refusal = mandateCardMoveAllowed(makeCard({ etape: "dossier_complet" }), "mandat_redige");
    expect(refusal.ok).toBe(false);
    expect(refusal).toHaveProperty("raison", expect.stringContaining("Envoyer pour rédaction du mandat"));
  });

  it("still refuses when the operation and the contract exist without a timestamped sending", () => {
    // Identifiers set by hand, or left by an abandoned attempt, are not a
    // sending: only `envoyeLe` attests that the mandate went out.
    const attempt = makeCard({
      etape: "dossier_complet",
      mynotary: { operationId: 10_001, contratId: "ctr-test-01" },
    });
    expect(mandateCardMoveAllowed(attempt, "mandat_redige").ok).toBe(false);
  });

  it("allows as soon as the sending is timestamped, even with reservations at MyNotary", () => {
    // ⚠ The card becomes "drafted" while actions remain to be done there
    // (15/09/2026): the reservations are counted on the card, they do not
    // block the move.
    const sent = makeCard({
      etape: "dossier_complet",
      mynotary: {
        operationId: 10_001,
        contratId: "ctr-test-01",
        envoyeLe: "2026-09-15T09:30:00.000Z",
        version: 2,
        reserves: {
          gestes: 1,
          aFaire: ["Mariage des mandants : régime à préciser"],
          perdus: ["fiche du bailleur : email"],
          enEchec: [],
        },
      },
    });
    expect(mandateCardMoveAllowed(sent, "mandat_redige")).toEqual({ ok: true });
  });
});

describe("a move leaves a trace", () => {
  it("opens the history on the first move, naming the column left", () => {
    const moved = moveMandateCard(
      makeCard({ etape: "dossier_complet" }),
      "mandat_signe",
      "gestionnaire.essai",
      "signé en agence"
    );
    expect(moved.etape).toBe("mandat_signe");
    expect(moved.historique).toEqual([
      {
        le: moved.majLe,
        de: "dossier_complet",
        vers: "mandat_signe",
        par: "gestionnaire.essai",
        note: "signé en agence",
      },
    ]);
  });

  it("stacks the moves without erasing the previous ones", () => {
    // That is the point of the history: months later, the question "on what
    // date was this file declared complete?" must find its answer, and the
    // current column alone does not give it.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-10T09:00:00.000Z"));
    const complete = moveMandateCard(makeCard(), "dossier_complet", "gestionnaire.essai");

    vi.setSystemTime(new Date("2026-09-11T14:30:00.000Z"));
    const signed = moveMandateCard(complete, "mandat_signe", "gestionnaire.essai");

    expect(signed.historique).toHaveLength(2);
    expect(signed.historique?.map((h) => h.le)).toEqual(["2026-09-10T09:00:00.000Z", "2026-09-11T14:30:00.000Z"]);
    expect(signed.historique?.map((h) => h.vers)).toEqual(["dossier_complet", "mandat_signe"]);
  });

  it("dates the card and its trace with the same instant", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-10T09:00:00.000Z"));
    const moved = moveMandateCard(makeCard(), "dossier_complet");
    expect(moved.majLe).toBe("2026-09-10T09:00:00.000Z");
    expect(moved.historique?.at(0)?.le).toBe("2026-09-10T09:00:00.000Z");
  });

  it("also traces a move without author or note", () => {
    const moved = moveMandateCard(makeCard(), "dossier_complet");
    expect(moved.historique).toEqual([
      { le: moved.majLe, de: "dossier_incomplet", vers: "dossier_complet", par: undefined, note: undefined },
    ]);
  });

  it("does not touch the card it receives", () => {
    // The storage reads the original card back afterwards: mutating it here
    // would make it write a stage it did not validate.
    const original = makeCard({ etape: "dossier_complet" });
    moveMandateCard(original, "mandat_signe", "gestionnaire.essai");
    expect(original.etape).toBe("dossier_complet");
    expect(original.majLe).toBe("2026-09-01T08:00:00.000Z");
    expect(original.historique).toBeUndefined();
  });

  it("keeps everything the card showed", () => {
    const original = makeCard({ adresse: "12 rue Inventée", ville: "Villetest", surface: 48, loyer: 790 });
    const moved = moveMandateCard(original, "dossier_complet");
    expect(moved.jeton).toBe(original.jeton);
    expect(moved.creeLe).toBe(original.creeLe);
    expect(moved.adresse).toBe("12 rue Inventée");
    expect(moved.loyer).toBe(790);
  });
});

describe("the cards of a column", () => {
  const board = [
    makeCard({ jeton: "jet-01", etape: "dossier_incomplet", majLe: "2026-09-01T08:00:00.000Z" }),
    makeCard({ jeton: "jet-02", etape: "mandat_signe", majLe: "2026-09-05T08:00:00.000Z" }),
    makeCard({ jeton: "jet-03", etape: "dossier_incomplet", majLe: "2026-09-07T12:00:00.000Z" }),
    makeCard({ jeton: "jet-04", etape: "dossier_incomplet", majLe: "2026-09-03T09:00:00.000Z" }),
  ];

  it("only keeps the cards of the requested column", () => {
    expect(mandateCardsInStage(board, "mandat_signe").map((f) => f.jeton)).toEqual(["jet-02"]);
  });

  it("puts the most recently touched card first", () => {
    expect(mandateCardsInStage(board, "dossier_incomplet").map((f) => f.jeton)).toEqual(["jet-03", "jet-04", "jet-01"]);
  });

  it("returns an empty list for a column where nothing waits", () => {
    expect(mandateCardsInStage(board, "archive")).toEqual([]);
  });

  it("does not reorder the board it is given", () => {
    const initialOrder = board.map((f) => f.jeton);
    mandateCardsInStage(board, "dossier_incomplet");
    expect(board.map((f) => f.jeton)).toEqual(initialOrder);
  });

  it("⚠ puts at the end of the column a card stored without an update date", () => {
    // The module guards against a missing `majLe`: a card written by the
    // storage before the date existed has none. Without this safeguard the
    // sort would throw, and the whole column would vanish from the screen.
    const undated = makeCard({ jeton: "jet-05", etape: "termine" });
    const otherUndated = makeCard({ jeton: "jet-06", etape: "termine" });
    Reflect.deleteProperty(undated, "majLe");
    Reflect.deleteProperty(otherUndated, "majLe");
    const dated = makeCard({ jeton: "jet-07", etape: "termine", majLe: "2026-09-09T08:00:00.000Z" });

    expect(mandateCardsInStage([undated, otherUndated, dated], "termine").map((f) => f.jeton)).toEqual([
      "jet-07",
      "jet-05",
      "jet-06",
    ]);
  });
});
