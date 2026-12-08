import type { DocumentChecklistItem, OwnerFileCompleteness } from "../owner-file/owner-file-completeness";

/**
 * WHAT I TICK IN GP1, AND WHERE EXACTLY.
 *
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE AGENCY'S ORDER, 01/09/2026: "yes, you tick it yourself, we will give you
 * access later; but simulate the tick, and tell me what you tick and where
 * you tick it, in which field of the code."
 *
 * This module is the BRIDGE between our screen and the GP1 database. It ticks
 * nothing: it says what would be ticked. As long as write access is not
 * granted, it is a simulation, and it must be readable as such.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * ⚠ GP1 CHECKBOXES ARE THREE-STATE BOOLEANS, which is what lets us render the
 * four colours of the screen:
 *
 *   | our box    | GP1 value  | what the manager sees                  |
 *   |------------|------------|----------------------------------------|
 *   | grey       | `null`     | nobody has looked yet                  |
 *   | green      | `true`     | validated                              |
 *   | yellow     | `true`     | validated (the remark stays with us)   |
 *   | red        | `false`    | refused + « absent » comment           |
 *   | orange     | `false`    | refused + « illisible » comment        |
 *
 * A red or orange case of a piece this folder does not require stays `null`.
 *
 * ⚠⚠ RED AND ORANGE SHARE THE SAME VALUE: GP1 only has one negative state.
 * The COMMENT therefore carries the difference, and it is crucial: one says
 * "send us this document", the other "upload it again, we could not read
 * it". A vague comment would request a document already provided.
 *
 * ⚠⚠ OUR REASONS GO INTO `<piece>_validation_comments`, NEVER INTO
 * `<piece>_comments`.
 *
 * Both exist, and they do not have the same author: the latter holds the
 * OWNER's explanation when they tick "I do not have this document" on the
 * upload screen (`app/form.py`). Writing there would erase what
 * they said, and the email would ask them again for a document whose absence
 * they already explained.
 */

/**
 * Where each box of our screen is written in `app_folder`.
 *
 * ⚠ NAMES TAKEN FROM THE GP1 DJANGO MODEL (`app/models.py`), never guessed:
 * `app_folder` has over a hundred `*_validation` fields, and nearly as many
 * `*_validation_comments` fields. An invented name would write into the void
 * without any error.
 */
export const GP1_FIELD_BY_CHECKBOX: Record<string, string> = {
  titrePropriete: "titre_propriete_validation",
  taxeFonciere: "derniere_taxe_fonciere_validation",
  descriptifBien: "descriptif_bien_impots_validation",
  decompteCharges: "dernier_decompte_charges_validation",
  /**
   * ⚠⚠ TWO FIELDS EXIST, AND THIS IS THE ONE THE UPLOAD FILLS.
   *
   * `assurance_pno_file` and `attestation_pno` each have their full set of
   * four columns in `app_folder`. The former belongs to screen 19 of the
   * upload wizard (`app/form.py`, `DepotStep19Form`), so it is where the
   * landlord actually uploads their certificate.
   *
   * I was targeting `attestation_pno_validation`: the box would have been
   * ticked where nobody looks, while the real one stayed grey. Fixed on
   * 01/09/2026 after reading the upload form.
   */
  assurancePno: "assurance_pno_file_validation",
  rib: "rib_validation",
  kbis: "kbis_validation",
  /** The articles of a company: their own column, next to the Kbis. */
  statuts: "status_societe_validation",
  /**
   * ⚠⚠ A SINGLE BOX FOR ALL OWNERS, AND THIS IS THE OPEN ISSUE.
   * Our screen opens one per person (the agency's order); GP1 has only one, set
   * on the FOLDER and not on the person. Reporting it is thus a reduction,
   * and the comment says so.
   */
  pieceIdentite: "piece_identite_validation",
  /**
   * ⚠ THE DIAGNOSTICS FOLDER HAS NO BOX OF ITS OWN: GP1 has one per
   * diagnostic. This is precisely why the grouped file must be split: without
   * splitting, none of these boxes can be ticked.
   */
  diagnostics: "",
  bail: "bail_dument_signe_validation",
  etatDesLieux: "edl_entree_signe_validation",
};

/** Where each diagnostic is written, once the grouped file is split. */
export const GP1_FIELD_BY_DIAGNOSTIC: Record<string, string> = {
  dpe: "dpe_file_validation",
  amiante: "amiante_validation",
  plomb: "crep_validation",
  gaz: "etat_gaz_validation",
  elec: "etat_electrique_validation",
  erp: "etat_risques_pollutions_validation",
  surface: "diagnostic_surface_validation",
};

export type SimulatedGp1Checkmark = {
  /** The `app_folder` field that will receive the value. */
  champ: string;
  /** What will be written there. `null` = left untouched, the box stays grey. */
  valeur: boolean | null;
  /** The associated comment field, when there is one to write. */
  champCommentaire: string | null;
  commentaire: string | null;
  /** What the box shows on our side, to match the two screens. */
  couleur: "vert" | "rouge" | "orange" | "gris";
  /** The label of our box, so that the simulation reads well. */
  libelle: string;
};

/**
 * WHAT I WOULD TICK, from the state of the boxes on the screen.
 *
 * ⚠ NOTHING IS WRITTEN HERE. The function returns a list of intents, which
 * the screen displays and which a writing service will apply once access is
 * granted. Separating the two allows SHOWING before DOING.
 */
export function simulatedGp1Checkmarks(completeness: OwnerFileCompleteness) {
  const checkmarks: SimulatedGp1Checkmark[] = [];

  // ── Identity boxes: several on our side, a single one in GP1 ──────
  const identityBoxes = completeness.cases.filter(
    (c) => c.cle.startsWith("pieceIdentite") && c.cle !== "pieceIdentite#orphelines"
  );
  if (identityBoxes.length) {
    checkmarks.push(reduceIdentityBoxes(identityBoxes));
  }

  for (const c of completeness.cases) {
    if (c.cle.startsWith("pieceIdentite")) continue;
    const field = GP1_FIELD_BY_CHECKBOX[c.cle];
    if (!field) {
      /**
       * ⚠ A BOX WITHOUT A GP1 FIELD IS REPORTED, not silenced. The
       * diagnostics folder is in this case: it has no box of its own, it must
       * be split first. Silencing it would suggest it was reported.
       */
      checkmarks.push({
        champ: "",
        valeur: null,
        champCommentaire: null,
        commentaire:
          c.cle === "diagnostics"
            ? "Aucune case unique dans GP1 : chaque diagnostic a la sienne. À reporter après découpage du dossier groupé."
            : "Aucune case correspondante dans GP1 : rien ne sera coché pour cette ligne.",
        couleur: colorOf(c),
        libelle: c.libelle,
      });
      continue;
    }
    checkmarks.push({
      champ: field,
      valeur: gp1ValueOf(c),
      champCommentaire: gp1ValueOf(c) === false ? field + "_comments" : null,
      commentaire: gp1ValueOf(c) === false ? c.motif : null,
      couleur: colorOf(c),
      libelle: c.libelle,
    });
  }

  return checkmarks;
}

/** Yellow is green with a remark: the piece counts as provided (`completude-proprietaire.ts`). */
const isProvided = (c: DocumentChecklistItem) => c.etat === "complet" || c.etat === "annote";

function colorOf(c: DocumentChecklistItem) {
  if (isProvided(c)) return "vert";
  if (c.etat === "absent") return "rouge";
  if (c.etat === "illisible") return "orange";
  return "gris";
}

/**
 * Provided is `true`. A piece missing or unreadable is `false` only when this folder requires it:
 * a Kbis for a private owner or a lease for an empty property is left untouched, never refused.
 */
function gp1ValueOf(c: DocumentChecklistItem) {
  if (isProvided(c)) return true;
  if (c.etat === "attente" || !c.exige) return null;
  return false;
}

/**
 * ⚠⚠ SEVERAL PEOPLE, A SINGLE BOX: THE REDUCTION IS SPELLED OUT.
 *
 * Green is ticked only if ALL people provided their document. Ticking green
 * from the first one would make the folder look complete while a signatory's
 * card is missing, and the mandate would go out without it.
 *
 * ⚠ And the comment NAMES the people concerned: "a document is missing" does
 * not say which, and the landlord would send again the one already sent.
 */
function reduceIdentityBoxes(allBoxes: DocumentChecklistItem[]) {
  const field = GP1_FIELD_BY_CHECKBOX.pieceIdentite;
  // A card not required here weighs nothing, unless it was provided.
  const identityBoxes = allBoxes.filter((c) => c.exige || isProvided(c));
  const pending = identityBoxes.length === 0 || identityBoxes.some((c) => c.etat === "attente");
  if (pending) {
    return {
      champ: field,
      valeur: null,
      champCommentaire: null,
      commentaire: null,
      couleur: "gris",
      libelle: `Pièce d'identité (${identityBoxes.length} propriétaire(s))`,
    } satisfies SimulatedGp1Checkmark;
  }

  const missing = identityBoxes.filter((c) => c.etat === "absent");
  const unreadable = identityBoxes.filter((c) => c.etat === "illisible");
  if (missing.length === 0 && unreadable.length === 0) {
    return {
      champ: field,
      valeur: true,
      champCommentaire: null,
      commentaire: null,
      couleur: "vert",
      libelle: `Pièce d'identité - les ${identityBoxes.length} propriétaire(s) l'ont fournie`,
    } satisfies SimulatedGp1Checkmark;
  }

  const parts: string[] = [];
  if (missing.length) {
    parts.push("Manque : " + missing.map((c) => personNameOf(c)).join(", ") + ".");
  }
  if (unreadable.length) {
    parts.push("Déposée mais illisible, à redéposer : " + unreadable.map((c) => personNameOf(c)).join(", ") + ".");
  }
  return {
    champ: field,
    valeur: false,
    champCommentaire: field + "_comments",
    commentaire: parts.join(" "),
    // ⚠ The rendered colour is the more serious of the two: a missing document
    // outweighs an unreadable one, it asks more of the landlord.
    couleur: missing.length ? "rouge" : "orange",
    libelle: `Pièce d'identité (${identityBoxes.length} propriétaire(s))`,
  } satisfies SimulatedGp1Checkmark;
}

/** The person's name, taken from the label « Pièce d'identité - Untel ». */
function personNameOf(c: DocumentChecklistItem) {
  const i = c.libelle.indexOf(" - ");
  return i >= 0 ? c.libelle.slice(i + 3).trim() : c.libelle;
}
