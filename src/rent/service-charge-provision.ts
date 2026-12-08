/**
 * WHAT THE SERVICE CHARGE PROVISION COVERS.
 *
 * The agency's request of 27/08/2026: "somewhere in the mandate you must mention
 * what the service charge provision contains, and in that case you will have
 * to mention cold water in particular".
 *
 * ⚠⚠ TWO GP1 SOURCES FOR THE SAME OBJECT, AND NO FIGURE IS COMPUTED FROM
 * ONLY ONE:
 *
 *   `app_folder`        carries the FLAGS    - which items are charged
 *   `app_foldercharges` carries the AMOUNTS  - how much for each
 *
 * Measured on the folders present in both tables, all four cases occur:
 *
 *   both agree ............... the item is named and priced
 *   flag without amount ...... the item exists, not priced
 *   amount without flag ...... RARE, so an anomaly to report
 *   neither .................. the item is not charged
 *
 * And the total can be proven: on most folders with at least one priced item,
 * the sum of the items lands exactly on `rent_charges_price`. The others are
 * real gaps, sometimes gross (items worth several times the charges of the
 * lease): the total is thus never assumed, it is recomputed and the gap is
 * reported.
 */

/** One item of the provision, as it will be shown and written. */
export type ServiceChargeItem = {
  /** The GP1 column of the flag, to trace back to the source. */
  cle: string;
  /** What the landlord will read: « eau froide », « chauffage »… */
  libelle: string;
  /** The monthly amount, or null when GP1 names the item without pricing it. */
  montant: number | null;
  /** Where this item comes from: both tables, or only one. */
  origine: "les deux" | "drapeau seul" | "montant seul";
};

export type ServiceChargeBreakdown = {
  postes: ServiceChargeItem[];
  /** Sum of the priced items, null when none is priced. */
  total: number | null;
  /** The amount of the lease's service charges (`rent_charges_price`). */
  totalDuBail: number | null;
  /** True when the sum of the items matches the lease's service charges. */
  concorde: boolean;
  /** What must be told to the manager, never kept silent. */
  reserves: string[];
};

/**
 * The six items, paired from one table to the other.
 *
 * ⚠ `other_prestations` IS NOT A FLAG but free text, and it is polluted:
 * many folders carry the string « False » (a boolean written out in full by
 * GP1), others « pas de charges », « aucune », « néant », « rien »,
 * « . ». Reading it as a yes/no would show an « autres prestations » item on
 * folders that say the opposite.
 */
const SERVICE_CHARGE_ITEMS: { drapeau: string; montant: string; libelle: string }[] = [
  { drapeau: "eau_froide", montant: "charges_eau_froide", libelle: "eau froide" },
  { drapeau: "eau_chaude", montant: "charges_eau_chaude", libelle: "eau chaude" },
  { drapeau: "chauffage", montant: "charges_chauffage", libelle: "chauffage" },
  {
    drapeau: "entretien_espace_commun",
    montant: "charges_entretien",
    libelle: "entretien des parties communes",
  },
  {
    drapeau: "teom",
    montant: "charges_teom",
    libelle: "taxe d'enlèvement des ordures ménagères",
  },
];

/** The values of `other_prestations` that mean « nothing ». */
const MEANS_NOTHING =
  /^(false|true|none|null|n[ée]ant|rien|aucune?s?( charges?)?|pas de charges?|il n.?y a pas de charges?|0 charges?.*|\.|-|_)$/i;

/**
 * The text of a GP1 value.
 *
 * The columns crossed here only hold scalars: a number, a string, a boolean.
 * Returns null for anything else, which has no text.
 */
function gp1Text(v: unknown) {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") return String(v);
  return null;
}

function numberOrNull(v: unknown) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = gp1Text(v);
  if (t === null) return null;
  const n = Number(t.replace(",", ".").trim());
  return Number.isFinite(n) ? n : null;
}

/** A GP1 flag: 1/0, "1"/"0", true/false. */
function isFlagSet(v: unknown) {
  if (v === null || v === undefined) return false;
  const t = gp1Text(v);
  // A non-scalar value says none of the words that lower the flag.
  if (t === null) return true;
  const s = t.trim().toLowerCase();
  return s !== "" && s !== "0" && s !== "false" && s !== "none" && s !== "null";
}

/**
 * The free text of the other services, cleaned up.
 *
 * GP1 lets the manager type, and they type anything: « ascenseur »,
 * « Internet », « entretien jardin, entretien piscine »… but also « False »
 * and « pas de charges ». Returns null for anything that names nothing.
 */
export function otherServiceChargesText(raw: unknown) {
  if (raw === null || raw === undefined) return null;
  const t = (gp1Text(raw) ?? "").replace(/\s+/g, " ").trim();
  if (!t || MEANS_NOTHING.test(t)) return null;
  return t;
}

/**
 * Crosses both tables and returns the breakdown of the provision.
 *
 * `flags` is the `app_folder` row, `amounts` the `app_foldercharges` row
 * (or null when the folder has none).
 */
export function buildServiceChargeBreakdown(
  flags: Record<string, unknown> | null | undefined,
  amounts: Record<string, unknown> | null | undefined
) {
  const f = flags ?? {};
  const m = amounts ?? {};
  const items: ServiceChargeItem[] = [];
  const caveats: string[] = [];

  for (const p of SERVICE_CHARGE_ITEMS) {
    const flagSet = isFlagSet(f[p.drapeau]);
    const amount = numberOrNull(m[p.montant]);
    if (!flagSet && amount === null) continue;
    items.push({
      cle: p.drapeau,
      libelle: p.libelle,
      montant: amount,
      origine: flagSet && amount !== null ? "les deux" : flagSet ? "drapeau seul" : "montant seul",
    });
  }

  // Other services: a text, not a flag. The amount alone is not enough to
  // name them, so they are called « autres prestations ».
  const others = otherServiceChargesText(f.other_prestations);
  const othersAmount = numberOrNull(m.charges_autre);
  if (others || othersAmount !== null) {
    items.push({
      cle: "other_prestations",
      libelle: others ?? "autres prestations",
      montant: othersAmount,
      origine: others && othersAmount !== null ? "les deux" : others ? "drapeau seul" : "montant seul",
    });
  }

  const pricedItems = items.filter((p) => p.montant !== null);
  const total = pricedItems.length ? Math.round(pricedItems.reduce((s, p) => s + (p.montant ?? 0), 0) * 100) / 100 : null;
  const leaseTotal = numberOrNull(f.rent_charges_price);

  // ⚠ NO TOTAL IS ASSUMED. Some folders do not add up, some by far:
  // hiding them would display a breakdown that contradicts the lease amount
  // without anyone noticing.
  const matches = total !== null && leaseTotal !== null && Math.abs(total - leaseTotal) < 0.01;
  if (total !== null && leaseTotal !== null && !matches) {
    caveats.push(
      `Le détail des postes totalise ${total.toFixed(2)} € alors que les charges du bail sont de ${leaseTotal.toFixed(
        2
      )} € : GP1 se contredit, le détail est montré tel quel et le montant du bail fait foi.`
    );
  }

  const unpricedItems = items.filter((p) => p.origine === "drapeau seul");
  if (unpricedItems.length) {
    caveats.push(
      `GP1 nomme ${unpricedItems.length === 1 ? "un poste" : `${unpricedItems.length} postes`} sans le chiffrer (${unpricedItems
        .map((p) => p.libelle)
        .join(", ")}) : ${unpricedItems.length === 1 ? "il est nommé" : "ils sont nommés"} sans montant.`
    );
  }

  // ⚠ RARE, HENCE REPORTED: only a handful of folders. An amount without a
  // flag means the box was unticked without clearing the sum, or the reverse.
  const unflaggedItems = items.filter((p) => p.origine === "montant seul");
  if (unflaggedItems.length) {
    caveats.push(
      `${unflaggedItems
        .map((p) => `« ${p.libelle} »`)
        .join(", ")} porte un montant dans GP1 alors que la case du poste n'est pas cochée : à vérifier avant d'envoyer.`
    );
  }

  if (!items.length && leaseTotal !== null && leaseTotal > 0) {
    caveats.push("GP1 ne dit pas ce que couvre la provision : aucun poste n'est coché ni chiffré sur ce dossier.");
  }

  return { postes: items, total, totalDuBail: leaseTotal, concorde: matches, reserves: caveats } satisfies ServiceChargeBreakdown;
}

/**
 * The sentence MyNotary will print, in the landlord's language.
 *
 * « eau froide (45 €), entretien des parties communes (15 €) ». An unpriced
 * item is named without an amount: it exists, the amount is unknown.
 */
export function serviceChargeListForMandate(c: ServiceChargeBreakdown) {
  if (!c.postes.length) return null;
  return c.postes
    .map((p) => (p.montant === null ? p.libelle : `${p.libelle} (${p.montant.toFixed(2).replace(/\.00$/, "")} €)`))
    .join(", ");
}
