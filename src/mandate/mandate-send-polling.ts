/**
 * Polling `/envois` after a send to MyNotary: the rule, in a single place
 * (rule 13 bis, review of 21/09/2026, round 2).
 *
 * After a click on "send", the screen does not always know what happened: the
 * response never came back (504 from the relay while the chain was finishing,
 * 28/08/2026), or the server refused because a send of the same mandate is
 * still running (decision 16 e). It then ASKS the server, reading
 * `/api/suivi/<token>/envois` several times until it can conclude.
 *
 * Two screens poll (the GP file page and the standalone `EnvoiMandat.vue`).
 * Until this review each carried its own copy of the "is the returned send
 * NEW?" rule, of the baseline read before the click, of the delay table and of
 * the texts: two copies always diverge (they already did, one tested "screen
 * alive", the other did not). The rule and texts live here; both screens call
 * the same composable (`useSondageEnvoi`, apps/nuxt), which only does the
 * network calls and the waits.
 *
 * "Succeeded" is only concluded on a NEW send: `/envois` returns the LAST
 * successful send (`dejaEnvoye`, `operationId`, `version`), not the attempt
 * that just left. On a resend (V2) after a 504, the first poll returned V1 and
 * the screen claimed "THE SEND SUCCEEDED: operation <V1> exists" while V2 was
 * still running, or had just failed. So a BASELINE is read before sending, and
 * the send is new when its operation differs from the baseline (or its
 * version increased), or when it is the operation the server reported "in
 * progress" during polling. Without a baseline (the pre-click read failed) and
 * without an operation seen "in progress", nothing is concluded, and it says so.
 */

/** What the server knew of the LAST successful send before the click; `null` when the read failed. */
export type MandatePreSendBaseline = { operationId: string | number | null; version: number | null };

/** What `/envois` returns and the polling reads (a subset of the API's `EtatEnvoi`). */
export type PolledMandateSendStatus = {
  dejaEnvoye?: boolean;
  operationId?: string | number | null;
  version?: unknown;
  enCours?: { operationId?: string | number | null; depuis?: string } | null;
};

/** The baseline, read from the `/envois` response BEFORE the click. */
export function preSendBaselineFromSendStatus(j: PolledMandateSendStatus | null | undefined) {
  return {
    operationId: j?.dejaEnvoye && j.operationId ? j.operationId : null,
    version: j?.dejaEnvoye && typeof j.version === "number" ? j.version : null,
  };
}

/**
 * Is the send returned by `/envois` NEW (the attempt's), or the last
 * successful one from before the click?
 *
 *  - an operation seen "in progress" during polling: it is that one, or nothing;
 *  - no baseline (`null` / `undefined`): unknown (`null`);
 *  - a baseline without an operation (nothing had been sent before): new;
 *  - an operation different from the baseline's: new;
 *  - the same operation: new only if the version increased.
 */
export function isNewMandateSend(
  baseline: MandatePreSendBaseline | null | undefined,
  operationSeenInProgress: string | number | null,
  status: { operationId?: string | number | null; version?: unknown }
) {
  if (operationSeenInProgress !== null && operationSeenInProgress !== undefined && operationSeenInProgress !== "") {
    return String(status.operationId) === String(operationSeenInProgress);
  }
  if (baseline === undefined || baseline === null) return null;
  if (baseline.operationId === null) return true;
  if (String(status.operationId) !== String(baseline.operationId)) return true;
  return typeof status.version === "number" && baseline.version !== null && status.version > baseline.version;
}

/**
 * Delays between two reads of `/envois`, in milliseconds: the first right
 * away, then increasingly spaced, up to five minutes (the duration of the send
 * itself: it creates several records at MyNotary and sometimes takes a minute).
 */
export const MANDATE_SEND_POLL_DELAYS_MS: ReadonlyArray<number> = [
  0, 5_000, 15_000, 30_000, 45_000, 30_000, 30_000, 30_000, 30_000, 30_000, 30_000,
];

/** "(version V2)", or "(version V?)" when the server does not give it. */
function versionLabel(version: unknown) {
  return `version V${typeof version === "number" ? version : "?"}`;
}

/**
 * The screen text when the send SUCCEEDED (a NEW operation with its contract):
 * after a response that never came back (`message` = the error), or after an
 * "in progress" that finished.
 */
export function mandateSendSucceededMessage(
  status: { operationId?: string | number | null; version?: unknown },
  message?: string | null
) {
  const details = `l'opération ${status.operationId} existe chez MyNotary (${versionLabel(status.version)}). Ne renvoyez pas, vous créeriez un second mandat : ouvrez le rapport de conformité (suivi des mandats) pour le détail des étapes.`;
  return message
    ? `La réponse n'est pas revenue à temps (${message}), mais L'ENVOI A BIEN ABOUTI : ${details}`
    : `L'envoi qui était en cours a abouti : ${details}`;
}

/**
 * The screen text while the server says "in progress": the operation once the
 * chain created it, otherwise the send is still at the person and property
 * records (the server lock, before the operation).
 */
export function mandateSendInProgressMessage(operationId: string | number | null | undefined, message?: string | null) {
  const progress =
    operationId !== null && operationId !== undefined && operationId !== ""
      ? `opération ${operationId}`
      : "l'envoi en est aux fiches des personnes et du bien, aucune opération n'est encore créée";
  return `${message ? `La réponse n'est pas revenue à temps (${message}) ; ` : ""}un envoi de ce mandat est en cours côté serveur (${progress}) : ne renvoyez pas, l'écran attend sa fin.`;
}

/**
 * The screen text when polling stops WITHOUT a new send: the chain seen "in
 * progress" stopped without a contract, or nothing was found. Never
 * "succeeded". `dernierEtat`: the last send the server returned without being
 * able to tell whether it is new (pre-click baseline not read): a mandate
 * exists, and it says so without attributing it to the attempt.
 */
export function noNewMandateSendMessage(args: {
  message?: string | null;
  vuEnCours: boolean;
  dernierEtat: { operationId?: string | number | null; version?: unknown } | null;
  repere: MandatePreSendBaseline | null | undefined;
  operationVueEnCours: string | number | null;
}) {
  const inconclusive =
    args.dernierEtat && isNewMandateSend(args.repere, args.operationVueEnCours, args.dernierEtat) === null
      ? ` Un mandat existe chez MyNotary (opération ${args.dernierEtat.operationId}${
          typeof args.dernierEtat.version === "number" ? `, version V${args.dernierEtat.version}` : ""
        }), sans que l'écran puisse dire si c'est celui qui vient de partir (l'état d'avant le clic n'a pas pu être lu).`
      : "";
  return `${args.message ? `La réponse n'est pas revenue à temps (${args.message}). ` : ""}${
    args.vuEnCours
      ? "L'envoi qui était en cours ne s'est pas terminé par un contrat"
      : "L'envoi n'a pas été retrouvé côté serveur (aucune nouvelle opération inscrite)"
  } : ouvrez le rapport de conformité (suivi des mandats), puis renvoyez si le mandat n'y est pas.${inconclusive}`;
}
