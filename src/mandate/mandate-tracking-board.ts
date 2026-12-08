/**
 * MANAGER-SIDE FILE TRACKING: the journey of a card.
 *
 * The agency's request of 2026-07-28: "the manager in charge of validating the
 * mandates must have a workspace that summarises all the elements [...] a card
 * for each uploaded file, and this card will move through a Trello-style
 * kanban board".
 *
 * This module knows neither screen nor database: it defines the stages, what a
 * card holds, and the move rules. The storage (`apps/api/src/suivi`) and the
 * display (`pages/gestionnaire/mandats.vue`) rely on it.
 */

/** The board columns, in the order of the journey. */
export type MandateStage =
  "dossier_incomplet" | "dossier_complet" | "mandat_redige" | "mandat_signe" | "termine" | "export_gp1" | "archive";

export const MANDATE_STAGES: Array<{
  cle: MandateStage;
  titre: string;
  aide: string;
  /** Stage reached by the software itself, not by hand. */
  automatique?: boolean;
}> = [
  {
    cle: "dossier_incomplet",
    titre: "Dossier incomplet",
    aide: "Des pièces manquent encore. Le déposant peut reprendre sa saisie.",
  },
  {
    cle: "dossier_complet",
    titre: "Dossier complet",
    aide: "Toutes les pièces attendues sont là. Prêt à partir en rédaction.",
    automatique: true,
  },
  {
    cle: "mandat_redige",
    titre: "Mandat rédigé",
    aide: "Envoyé à MyNotary. Le mandat reste à finaliser dans leur interface.",
    automatique: true,
  },
  {
    cle: "mandat_signe",
    titre: "Mandat signé",
    aide: "Signé par le mandant et le mandataire.",
  },
  { cle: "termine", titre: "Terminé", aide: "Plus rien à faire sur le mandat." },
  {
    cle: "export_gp1",
    titre: "Export GP1",
    aide: "Données transmises à GP1.",
  },
  {
    cle: "archive",
    titre: "Archivé",
    aide: "Exporté et rangé. N'apparaît plus dans le travail courant.",
  },
];

/** A card = one uploaded file, as the manager sees it. */
export type MandateCard = {
  jeton: string;
  etape: MandateStage;
  creeLe: string;
  majLe: string;

  /* --- what the card shows, to decide without opening it --- */
  bailleur?: string | null;
  adresse?: string | null;
  ville?: string | null;
  surface?: number | null;
  loyer?: number | null;
  /** Documents provided / expected, for the card's progress bar. */
  piecesFournies?: number;
  piecesAttendues?: number;
  /** What is missing, by name: a bare counter does not help to chase it up. */
  manquants?: string[];

  /* --- owner contact details, known FROM THE CREATION of the file ---
   *
   * The manager starts the file and sends it by email: the address is known
   * before the owner has uploaded anything, and is not asked again. The phone
   * number is used for the ELECTRONIC SIGNATURE of the mandate: without it,
   * the mandate cannot go to signature. If the manager did not enter it, the
   * journey requires it. */
  deposantEmail?: string | null;
  deposantTelephone?: string | null;
  /** The link sent to the owner, to be able to chase them up. */
  lienDepot?: string | null;
  /** Timestamp of the link sending; absent when the email did not go out. */
  lienEnvoyeLe?: string | null;

  /* --- traces of the stages passed --- */
  mynotary?: {
    operationId?: string | number;
    contratId?: string | number;
    envoyeLe?: string;
    /** The version of this sending (V1, V2...), since 15/09/2026. */
    version?: number;
    /**
     * ⚠⚠ THE RESERVATIONS OF THE LAST SENDING, SO THAT THE CARD IS NEVER A
     * SILENT GREEN (15/09/2026, eighth round). The mandate becomes "drafted" as
     * soon as the operation and the contract exist at MyNotary, even when
     * actions remain to be done there; the card counts and names them.
     */
    reserves?: {
      /** The number of actions left to do at MyNotary (the `resteAFaire` steps). */
      gestes: number;
      /** Each action, in plain words: "Mariage des mandants : ...". */
      aFaire: string[];
      /** The fields set but not found back at MyNotary ("fiche du bailleur : email"). */
      perdus: string[];
      /** The failed steps (ok false), by name, excluding the actions already listed. */
      enEchec: string[];
    };
  };
  gp1?: { reference?: string; exporteLe?: string };

  /**
   * Who moved the card, when, and from where to where.
   *
   * Essential: when a mandate is disputed, the question "on what date was this
   * file declared complete?" comes up months later. A plain current column
   * could not answer it.
   */
  historique?: Array<{
    le: string;
    de: MandateStage | null;
    vers: MandateStage;
    par?: string;
    note?: string;
  }>;
  /** Free note from the manager, shown on the card. */
  note?: string;
};

/**
 * Stage inferred from the state of the file, when the card was never moved by
 * hand. A file with no missing document is "complete", otherwise it is
 * "incomplete": that is all the software can state on its own.
 */
export function inferredMandateStage(missing: string[] | undefined) {
  return (missing && missing.length > 0 ? "dossier_incomplet" : "dossier_complet") satisfies MandateStage;
}

/**
 * Is a move allowed?
 *
 * EVERY move is allowed, backwards included. This is not an oversight: a
 * mandate can be sent back to drafting after a mistake, a file declared
 * complete can turn out incomplete on review. A board that forbade going back
 * would force the manager to work beside the software.
 *
 * Only two safeguards, on the stages that COMMIT towards third parties: a file
 * that was not exported is not archived, and a file that never went to
 * MyNotary is not declared "mandate drafted".
 */
export function mandateCardMoveAllowed(card: MandateCard, target: MandateStage) {
  if (target === card.etape) return { ok: true } satisfies { ok: true };

  if (target === "archive" && !card.gp1?.exporteLe) {
    return {
      ok: false,
      raison:
        "Ce dossier n'a pas encore été exporté vers GP1. L'archiver maintenant reviendrait à le perdre de vue avant que GP1 le connaisse.",
    } satisfies { ok: false; raison: string };
  }
  if (target === "mandat_redige" && !card.mynotary?.envoyeLe) {
    return {
      ok: false,
      raison:
        "Aucun envoi vers MyNotary n'a été enregistré pour ce dossier. Utilisez « Envoyer pour rédaction du mandat » depuis le dossier.",
    } satisfies { ok: false; raison: string };
  }
  return { ok: true } satisfies { ok: true };
}

/** Applies a move while keeping a trace of who made it. */
export function moveMandateCard(card: MandateCard, target: MandateStage, by?: string, note?: string) {
  const now = new Date().toISOString();
  const moved: MandateCard = {
    ...card,
    etape: target,
    majLe: now,
    historique: [...(card.historique ?? []), { le: now, de: card.etape, vers: target, par: by, note }],
  };
  return moved;
}

/** Cards of a column, the most recently touched first. */
export function mandateCardsInStage(cards: MandateCard[], stage: MandateStage) {
  return cards.filter((f) => f.etape === stage).sort((a, b) => (b.majLe ?? "").localeCompare(a.majLe ?? ""));
}
