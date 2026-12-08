/**
 * ⚠⚠ THE TIME SHOWN TO THE PROPERTY MANAGER IS THE AGENCY'S, NEVER THE
 * SERVER'S (rule 15, zero wrong figures; review of 21/09/2026, round 2).
 *
 * The API runs in a container with no time zone (neither the Dockerfile nor the
 * compose file sets `TZ`): `toLocaleTimeString('fr-FR')` without `timeZone`
 * gives UTC there, two hours behind the agency clock in summer, one in winter.
 * "Un envoi de ce mandat est en cours depuis 13:05" read "depuis 11:05" on the
 * server. The time zone is named here, once.
 */
export const AGENCY_TIME_ZONE = "Europe/Paris";

/** "13:05" for this instant (ISO or milliseconds), in Paris time; empty when the date cannot be read. */
export function formatParisTime(instant: string | number | Date) {
  const d = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: AGENCY_TIME_ZONE });
}

/**
 * "21/09 13h05" for this instant, in Paris time: the timestamp in the MyNotary
 * operation label (the agency's request of 25/08/2026: a different name on every
 * submission). Until 21/09/2026 it was read from the server clock (UTC in the
 * container). Empty when the date cannot be read.
 */
export function formatParisTimestamp(instant: string | number | Date) {
  const d = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: AGENCY_TIME_ZONE,
  }).formatToParts(d);
  const partValue = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${partValue("day")}/${partValue("month")} ${partValue("hour")}h${partValue("minute")}`;
}
