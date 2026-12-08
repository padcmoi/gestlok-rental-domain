/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE MRZ STRIP SWITCH. ONE SINGLE PLACE TO TURN IT OFF.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER OF 03/09/2026, given in three steps in front of file
 * 6141, then repeated without reservation:
 *
 *   « Est-ce que c'est à cause de la bande MRZ ? Si oui, on annule ce process,
 *   tu n'arrives pas à le traiter de façon fiable. »
 *   « Mets le contrôle de la bande en suspens, on réexploitera peut-être plus
 *   tard mais là ça génère trop d'erreurs, LIS LA CARTE ÇA SUFFIRA, idem pour
 *   le passeport. »
 *   « Laisse ce problème de côté, TU NE LIS PLUS LES BANDES. »
 *
 * ⚠ THE MEASUREMENT THAT PROVES THE AGENCY RIGHT. Mr GAO's card carries, printed:
 *       IDFRAAGGLFVMN88<<<   7707191M3506226FRA<<<0
 *   and the engine copied:
 *       IDFRAAGGLFVMN8<<<<   7707191H3506226FRA<<<D
 * Three wrong characters on a perfect card: the number's check digit
 * swallowed, an H for the M of the sex, a D for the zero of the overall check
 * digit. No check digit could match, so the alert fired on every clean card.
 * An alert that cries wolf on what is fine stops being read.
 *
 * ⚠⚠ WHAT IS SUSPENDED IS THE USE, NOT THE READER. The code of `mrz.ts` stays
 * whole, tested and correct: the day the strip transcription is reliable,
 * setting this flag back to `false` turns everything back on. Nothing else to
 * undo.
 *
 * ⚠ WHAT TAKES OVER: the checks of `controles-identite.ts`, which work on what
 * the CARD carries and need no strip. They now catch a surname that is
 * actually a first name, a place put in the surname box, or two swapped dates.
 *
 * ⚠ WHAT WE LOSE, AND IT MUST BE KNOWN: the strip also corrected. On Mrs HU's
 * card, it gave back « HU » when the visual reading had put « YING XI », her
 * first names. That error will now be FLAGGED by the identity checks and
 * corrected by hand by the manager, document open. That is the price of the
 * decision, and it is accepted.
 */
export const MRZ_CHECK_SUSPENDED = true;
