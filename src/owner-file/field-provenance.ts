/**
 * WHERE EACH VALUE COMES FROM: the single registry of origins.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THE INSTRUCTION (the agency, 2026-08-05)
 *
 * Every line and every box must have an origin: either an excerpt of a
 * document, shown with a Windows-style folder icon, or GP. Checkboxes and
 * yes/no choices are concerned too. Nothing comes from nowhere, everything
 * has an origin. Then: an automatic computation may come from neither a
 * document nor GP, in which case it shows a small calculator.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY A REGISTRY, AND NOT ONE SET PER FIELD
 *
 * The screen kept three parallel sets (fields from diagnostics, from
 * documents, from GP1) plus a separate memory of replaced values. Every new
 * code path had to remember to feed the right set. That is exactly how the
 * « diag » mention vanished from one of the two paths that fill the surface
 * (raised by the agency 2026-08-04: "why do you lose instructions like that?").
 *
 * ⚠ THE VALUE AND ITS ORIGIN ARE WRITTEN IN THE SAME MOVE. It is the only
 * form that does not get lost: there is no longer a place to set one while
 * forgetting the other.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FIVE ORIGINS, NOT FOUR
 *
 * The four requested ones are joined by « défaut »: a pre-ticked box, a
 * pre-set yes/no, a first lot kept by default have an origin too: it is a
 * decision taken in the user's place. Hiding it would pass it off as a
 * reading.
 */

/**
 * Path of a displayed value.
 *
 * ⚠ ALWAYS WRITTEN IN FULL, never assembled on the fly: a path built by
 * concatenation can no longer be found when looking for who writes it.
 * Examples: « bien.surface », « bien.cadastre.section », « lots.num:12.nature »,
 * « decisions.loyerMensuel », « bailleur.adresse ».
 */
export type FieldPath = string;

export type OriginSource =
  /** Read in an uploaded document. `piece` is the file KEY, so it can be opened. */
  | { type: "piece"; piece: string; libelle: string; page?: number | null; citation?: string | null }
  /** Taken from the partner's record in GP1. */
  | { type: "gp1"; champGp1?: string | null }
  /** Entered by hand by the landlord or the manager. */
  | { type: "saisie"; quand: string }
  /** Computed from other fields: neither a document nor GP1. */
  | { type: "calcul"; formule: string; depuis: FieldPath[] }
  /** Value set by default by the application, for lack of anything better. */
  | { type: "defaut"; motif: string };

export type FieldOrigin = {
  source: OriginSource;
  /**
   * What this value displaced.
   *
   * ⚠ NEVER OVERWRITE WITHOUT KEEPING A TRACE. When a more reliable source
   * replaces another (a diagnostic's measurement over the deed's surface),
   * the screen must be able to say « l'acte disait 63,85 »; otherwise it
   * shows the new value attributed to the old source, and the manager reads
   * a wrong figure presented as certain.
   */
  remplace?: { valeur: unknown; source: OriginSource } | null;
};

export type FieldOrigins = Record<FieldPath, FieldOrigin>;

/** What a missing value is worth: nothing was set, so nothing to show. */
export function fieldOriginOf(origins: FieldOrigins, path: FieldPath) {
  const setOrigins: Partial<FieldOrigins> = origins;
  return setOrigins[path] ?? null;
}

/** True when the value brings nothing and can therefore be filled. */
export function isFillableValue(value: unknown) {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * Sets a value AND its origin, in a single move.
 *
 * `rule`:
 *  - « ecraser »: the value replaces what was there, the previous origin is
 *    kept in `remplace`;
 *  - « remplir-si-vide »: only a gap is filled, and if the field is already
 *    filled NOTHING is touched, not even the origin.
 *
 * Returns NEW objects: nothing is modified in place, so that Vue sees the
 * change and no caller ends up with shared state.
 */
export function setFieldWithOrigin<T extends Record<string, unknown>>(
  state: T,
  origins: FieldOrigins,
  path: FieldPath,
  key: keyof T,
  value: unknown,
  source: OriginSource,
  rule: "remplir-si-vide" | "ecraser" = "ecraser"
) {
  const previousValue = state[key];
  if (rule === "remplir-si-vide" && !isFillableValue(previousValue)) {
    return { etat: state, origines: origins };
  }
  // An empty value never displaces a written one: filling with emptiness is
  // not information, it is a loss.
  if (isFillableValue(value) && !isFillableValue(previousValue)) {
    return { etat: state, origines: origins };
  }

  const previousOrigin = origins[path];
  const origin: FieldOrigin = {
    source,
    remplace:
      previousOrigin && !isFillableValue(previousValue)
        ? { valeur: previousValue, source: previousOrigin.source }
        : (previousOrigin?.remplace ?? null),
  };

  return {
    etat: { ...state, [key]: value },
    origines: { ...origins, [path]: origin },
  };
}

/** Declares the origin of a value already in place (checkboxes, computations…). */
export function markFieldOrigin(origins: FieldOrigins, path: FieldPath, source: OriginSource) {
  const nextOrigins: FieldOrigins = { ...origins, [path]: { source, remplace: origins[path]?.remplace ?? null } };
  return nextOrigins;
}

/**
 * Switches to « saisie » the fields the user has just corrected.
 *
 * ⚠ ONLY THOSE THAT CHANGED. Reopening a block, touching nothing and
 * validating must not turn a reading into a manual entry: the manager would
 * lose track of what the document said. Defect found in the 05/08
 * inventory: a surface typed by hand kept showing « diag ».
 */
export function markManuallyEnteredFields<T extends Record<string, unknown>>(
  origins: FieldOrigins,
  before: T,
  after: T,
  pathFor: (key: keyof T) => FieldPath | null,
  when: string
) {
  let result = origins;
  for (const key in after) {
    if (Object.is(before[key], after[key])) continue;
    const path = pathFor(key);
    if (!path) continue;
    const previousOrigin = result[path];
    result = {
      ...result,
      [path]: {
        source: { type: "saisie", quand: when },
        remplace: isFillableValue(before[key])
          ? (previousOrigin?.remplace ?? null)
          : { valeur: before[key], source: previousOrigin?.source ?? { type: "defaut", motif: "origine inconnue" } },
      },
    };
  }
  return result;
}

/** Short label shown when hovering the badge. */
export function fieldOriginLabel(origin: FieldOrigin | null) {
  if (!origin) return "Origine inconnue";
  const source = origin.source;
  if (source.type === "piece") return `Lu dans ${source.libelle}`;
  if (source.type === "gp1") return "Repris de la fiche GP1 du partenaire";
  if (source.type === "saisie") return "Saisi à la main";
  if (source.type === "calcul") return `Calculé : ${source.formule}`;
  return `Valeur par défaut : ${source.motif}`;
}
