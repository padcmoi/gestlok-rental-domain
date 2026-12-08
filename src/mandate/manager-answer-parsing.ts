/**
 * READ BACK WHAT THE MANAGER TYPED, ASSUMING NOTHING.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠⚠ THE DEFECT BEHIND THIS FILE (parity inventory of 17/08/2026)
 *
 * The GP screen asks all its questions as free text, and the mandate
 * assembly read the answers back with ad hoc expressions:
 *
 *   `/^nue?\b/i` was ANCHORED AT THE START OF THE STRING. "Location nue",
 *   which is the very label of the question ("Location nue ou meublée, et
 *   type de bail"), matched neither this expression nor `/meubl/i`:
 *   `decisions.typeBail` stayed undefined, and `meublee_statut`, which
 *   MyNotary marks mandatory, went out EMPTY without a word on screen. The
 *   manager had answered, and the mandate went out weakened.
 *
 *   Same weakness on closed questions (`/^oui\b/i` rejected "Le bien est bien
 *   loué, oui") and on the service charge mode, which required the word
 *   "forfait" or "provision" written exactly.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THE RULE OF THIS MODULE: EITHER WE RECOGNISE IT, OR WE RETURN `null`.
 *
 * No function here returns a default value. Text that is not understood is
 * neither "nu", nor "non", nor "provision": it means "we do not know", and
 * the caller keeps the original value rather than writing a risky
 * conversion. Falling back on the most frequent answer would decide in the
 * manager's place, on statements that change the legal lease term and the
 * content of the contract.
 */

/** Provision or flat rate: the two do not commit the parties the same way. */
export type ServiceChargeMode = "provision" | "forfait";

/**
 * Reduces an answer to a comparable form: no accents, lower case, collapsed
 * spaces. "Meublée", "MEUBLEE" and "meublé" then match the same pattern,
 * which avoids writing three expressions for one word.
 */
function normalize(v: string) {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/* -------------------------------------------------------- closed questions */

/**
 * The wordings that mean YES, and those that mean NO.
 *
 * ⚠ THE WORD IS SEARCHED ANYWHERE IN THE SENTENCE, not only at the start. A
 * manager writes "Le bien est loué, oui" as often as "Oui": the `^` anchor
 * silently dropped the first form.
 *
 * ⚠ WORD BOUNDARIES ARE ESSENTIAL: without `\b`, "aucun" would match in
 * "aucunement" (still right) but "non" would match in "nonobstant", and
 * above all "no" in "nom" or "notaire".
 */
const YES_WORDS = /\b(oui|ouais|yes|vrai|true|exact|affirmatif|effectivement)\b/;
const NO_WORDS = /\b(non|no|faux|false|aucun|aucune|jamais|negatif|neant|rien)\b|\bpas de\b|\bn'y a pas\b/;

/**
 * YES, NO, or "we do not know".
 *
 * ⚠ WHEN BOTH WORDS ARE PRESENT, THE FIRST ONE WINS. "Oui, mais pas de bail
 * écrit" is a positive answer with a reservation: counting the "pas de"
 * would turn a yes into a no.
 */
export function parseYesNoAnswer(text: string | null | undefined) {
  const t = normalize(String(text ?? ""));
  if (!t) return null;

  // One-character answers, as typed in a hurry. They only match the WHOLE
  // string: a lone "o" in the middle of a sentence means nothing.
  if (t === "o") return true;
  if (t === "n") return false;

  const yes = YES_WORDS.exec(t);
  const no = NO_WORDS.exec(t);
  if (yes && no) return yes.index < no.index;
  if (yes) return true;
  if (no) return false;
  return null;
}

/* --------------------------------------------------------------- lease type */

/**
 * Unfurnished, furnished, student or mobility, whatever the wording.
 *
 * The order of the tests makes the result, and each rank has its reason:
 *
 *  1. MOBILITY AND STUDENT FIRST. Both are FURNISHED leases: tested after
 *     "meublé", they would all come back as "meuble", and the legal term of
 *     the mandate (9 months, 6 months) would be wrong.
 *  2. NEGATION BEFORE AFFIRMATION. "non meublée" is an UNFURNISHED let;
 *     tested after `/meubl/`, it would flip to furnished, the exact opposite
 *     of what the manager wrote.
 *  3. "nu" and "vide" last: they are the least specific forms.
 */
export function parseLeaseTypeAnswer(text: string | null | undefined) {
  const t = normalize(String(text ?? ""));
  if (!t) return null;

  // ⚠ BARE OWNERSHIP (NUE-PROPRIÉTÉ) IS ABOUT THE PRINCIPAL'S RIGHT, NEVER THE
  // LEASE. Without setting it aside, "bien détenu en nue-propriété" would read
  // as an unfurnished let, while the sentence says nothing about the lease.
  const s = t.replace(/nue?[- ]propriete/g, " ");

  if (/\bmobilite\b/.test(s)) return "mobilite";
  if (/\betudiant/.test(s)) return "etudiant";
  // The ten-character window covers "non meublé", "n'est pas meublé", "sans
  // être meublé", without reaching a "meublé" from another sentence.
  if (/\b(non|pas|sans)\b[^.;]{0,10}meubl/.test(s)) return "nu";
  if (/meubl/.test(s)) return "meuble";
  if (/\bnue?\b|\bvide\b/.test(s)) return "nu";
  return null;
}

/* ------------------------------------------------------ service charge mode */

/**
 * Provision or flat rate.
 *
 * ⚠ THIS IS NOT A MATTER OF WORDING: a provision is reconciled against the
 * actual charges, a flat rate is not. Picking the wrong mode has a lease
 * signed that does not commit what the parties agreed.
 *
 * ⚠ "charges réelles" IS DELIBERATELY NOT RECOGNISED: the phrase names the
 * basis of calculation, not the mode, and it appears under both regimes. We
 * return `null` and the question stays open.
 */
export function parseServiceChargeModeAnswer(text: string | null | undefined) {
  const t = normalize(String(text ?? ""));
  if (!t) return null;
  // "forfaitaire", "au forfait", "forfait de charges".
  if (/forfait/.test(t)) return "forfait";
  // "provision", "provisions", "provisionnelles", "provisionné".
  if (/provision/.test(t)) return "provision";
  return null;
}
