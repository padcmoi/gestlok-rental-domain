/**
 * Co-ownership shares check: charge statement against title deed.
 *
 * The deed states, for each lot, its share of the GENERAL COMMON PARTS. The
 * managing agent's statement splits each kind of charge by ITS OWN KEY. Both
 * must agree on the general charges: a gap means the statement covers other
 * lots than the deed's, so the announced charges are not the property's.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠⚠ IN A STATEMENT, SHARES DO NOT ADD UP ACROSS KEYS (the agency, 17/08/2026,
 * looking at the 6273 screen).
 *
 * The check displayed a « quote-part » gap on the general charges: every
 * fraction of the statement added into one total « au décompte », against the
 * deed's share alone. It added fractions that have nothing in common: that
 * statement carries five DIFFERENT DENOMINATORS, so five distinct ALLOCATION
 * KEYS (general charges, housing charges, lift, ventilation in equal parts,
 * garages). Adding them is adding percentages of different bases: the result
 * means nothing, and it failed a compliant file.
 *
 * « Sur l'acte la clé retenue est la clé charges générales, pas les autres. »
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHAT ADDS UP, AND WHAT DOES NOT
 *
 *  - ON THE DEED: LOTS add up. Each lot carries ITS share of the general
 *    common parts, on the same base (6273: the flat's share plus the
 *    garage's share gives the property's share).
 *  - ON THE STATEMENT: lines of the SAME key add up (two lots pay the lift,
 *    two lines, one key). Two different keys, never.
 *
 * ⚠ NEVER SHOW A "GREEN" CHECK BY DEFAULT: without shares on both sides, the
 * verdict is "to check", never "ok".
 */

export type ShareFraction = { numerateur: number; denominateur: number };

/**
 * A statement line, as the engine returns it.
 *
 * ⚠ THE LABEL TRAVELS WITH THE FRACTION, and that is the whole fix: without
 * it, nothing tells the general charges key from the lift key, and the caller
 * had no choice but to pass everything in bulk.
 */
export type ChargeStatementShareLine = {
  /** The printed label (« CHARGES GENERALES »). */
  label?: string | null;
  /** The printed fraction (« 145/10251 »). */
  tantiemes?: string | null;
  /**
   * Set when the line is METERED (m³ of water): that number is a
   * consumption, not an allocation. The line is skipped.
   */
  quantite?: number | null;
};

export type CoOwnershipSharesVerdict = {
  statut: "ok" | "ecart" | "indisponible";
  /** Sentence ready to display, always checkable by the reader. */
  message: string;
  /**
   * What the statement carries, KEY BY KEY, with each key's label.
   * ⚠ Never a total: two keys do not add up.
   */
  detailDecompte: string[];
  /**
   * THE RESERVATION ON THE BASE, KEPT APART FROM THE VERDICT (the agency's
   * request, 17/08/2026).
   *
   * On the 6273 the share matches on both sides while the base differs by a
   * few units between the statement and the deed. These are TWO findings: the
   * first says the statement does cover this property, the second that one of
   * the two documents counts the co-ownership differently. Mixing them would
   * make a compliant file look like a mismatch.
   */
  reserveBase?: string;
};

/** Extracts the « 162/9875 » fractions from free text. */
export function parseShareFractions(text: string | null | undefined) {
  if (!text) return [];
  const out: ShareFraction[] = [];
  // ⚠ A number is a CONTIGUOUS run of digits, possibly grouped by thousands
  // (« 9 875 », « 9.875 »). Allowing arbitrary spaces or dots inside swallowed
  // the surrounding text: in « Lot 47 ... 162/9875 », the pattern read
  // « 47 ... 162 » as 47162 and rejected the fraction (bug found in testing,
  // 2026-07-26).
  // Two forms, in this order: « 9 875 » / « 9.875 » (thousands separator, at
  // least one group REQUIRED), otherwise a plain run of digits.
  // ⚠ The « + » is vital: with « * », « 9875 » was cut to « 987 » (the first
  // form stopped after 3 digits), a bug found in testing.
  const numberPattern = String.raw`\d{1,3}(?:[ .]\d{3})+|\d+`;
  const pattern = new RegExp(`(${numberPattern})\\s*/\\s*(${numberPattern})`, "g");
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    // Both groups must exist if the pattern matched, but we do not assume it:
    // a ?? "" costs less than a crash while reading.
    const numerator = Number((m[1] ?? "").replace(/[\s.]/g, ""));
    const denominator = Number((m[2] ?? "").replace(/[\s.]/g, ""));
    // A share fraction has a meaningful denominator (thousandths,
    // ten-thousandths...) and a numerator that does not exceed it.
    if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) continue;
    // A share base is in thousandths, ten-thousandths...: at least 3 digits.
    // Below that it is a date (15/06), a part (2/3) or a number, not an
    // allocation. The numerator never exceeds the base.
    if (denominator < 100 || numerator > denominator) continue;
    // An allocation never covers the whole building: « 9875/9875 » would be
    // the base itself, not a lot's share.
    if (numerator === denominator) continue;
    out.push({ numerateur: numerator, denominateur: denominator });
  }
  return out;
}

/**
 * Sums the given shares per denominator.
 *
 * ⚠ ONE DENOMINATOR = ONE ALLOCATION KEY. It is the only legitimate sum in a
 * statement: two lots paying the same charge on the same base.
 */
export function sumSharesByBase(fractions: ShareFraction[]) {
  const sums = new Map<number, number>();
  for (const f of fractions) {
    sums.set(f.denominateur, (sums.get(f.denominateur) ?? 0) + f.numerateur);
  }
  return sums;
}

/**
 * The labels that name the GENERAL COMMON PARTS key.
 *
 * ⚠ « CHARGES HABITATIONS » IS NOT ONE, and that is the 6273 trap: this line
 * carries a fraction whose numerator is exactly the flat's on the deed. A
 * broader pattern would keep it and the check would match by accident, on the
 * wrong key.
 */
const GENERAL_CHARGES_PATTERN = /g[ée]n[ée]ral|parties?\s+communes?/i;

/** An allocation key of the statement: a base, its sum, its labels. */
type StatementKey = {
  denominateur: number;
  numerateur: number;
  libelles: string[];
};

/**
 * A key's label, reduced to what identifies it.
 *
 * Upper case, accents removed, spaces collapsed. The managing agent's KEY
 * NUMBER is kept: « 001 - CHARGES GENERALES » and « 002 - CHARGES GENERALES »
 * are two keys, not one.
 */
function normalizedKeyLabel(label: string) {
  return label.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
}

/**
 * Groups the statement lines by allocation key.
 *
 * ⚠⚠ BY LABEL **AND** BY BASE, NEVER BY BASE ALONE. The agency's finding of
 * 27/08/2026 on file 6836: the check displayed one total « au décompte » made
 * of the general charges key and the two lift keys (one per staircase),
 * against the deed's share alone. Those three keys share the same
 * denominator, and grouping by base alone had merged them. « À l'acte il n'y a que les charges
 * générales, ici tu mets des charges ascenseur, ça crée l'écart. »
 *
 * A shared denominator does not make a shared key: two lifts of one building
 * are split on the same base as the common parts, but NOT over the same lots.
 *
 * ⚠ What added up still adds up: two lots paying the SAME key give two lines
 * with the same label, and they are summed.
 *
 * ⚠ METERED LINES ARE SKIPPED: « 42 m³ à 4,10 € » is not a share, and reading
 * it as one would invent a key that does not exist.
 */
function statementKeys(lines: ChargeStatementShareLine[]) {
  const byKey = new Map<string, StatementKey>();
  for (const line of lines) {
    if (line.quantite != null) continue;
    const label = (line.label ?? "").trim();
    for (const f of parseShareFractions(line.tantiemes)) {
      // Without a label, the base is the only marker left: keep the former
      // behaviour rather than turn each line into its own key.
      const keyId = normalizedKeyLabel(label) + "|" + f.denominateur;
      const existing = byKey.get(keyId);
      if (!existing) {
        byKey.set(keyId, {
          denominateur: f.denominateur,
          numerateur: f.numerateur,
          libelles: label ? [label] : [],
        });
        continue;
      }
      existing.numerateur += f.numerateur;
      if (label && !existing.libelles.includes(label)) existing.libelles.push(label);
    }
  }
  return [...byKey.values()];
}

/**
 * THE GENERAL COMMON PARTS SHARE, as the statement carries it.
 *
 * ⚠⚠ THE AGENCY'S FINDING OF 27/08/2026, FILE 6836. The screen showed a
 * fraction in thousandths as the property's shares, while its own detail
 * listed three lots, each with its share in ten-thousandths.
 *
 * That fraction was not a misreading: it is a REAL statement line, a building
 * key (« CHARGES BATIMENT ») that only concerns the flat. The
 * requirement offered every statement fraction as a candidate, and since the
 * statement is authoritative, the first one was pre-ticked.
 *
 * Yet the shares sent to the mandate are those of the GENERAL COMMON PARTS,
 * and only those: the sum of the property's lots on that key.
 *
 * Returns null when the statement names no general key: offer nothing rather
 * than a special key picked at random.
 */
export function generalSharesFromChargeStatement(lines: ChargeStatementShareLine[], deedBase?: number | null) {
  const keys = statementKeys(lines);
  if (keys.length === 0) return null;
  const found = generalChargesKey(keys, deedBase ?? null);
  if (!found) return null;
  return `${found.cle.numerateur}/${found.cle.denominateur}`;
}

/** A key's name, as quoted in the message. */
function keyName(key: StatementKey) {
  return key.libelles.length ? key.libelles.join(" + ") : "ligne sans intitulé";
}

/**
 * THE GENERAL CHARGES KEY OF THE STATEMENT, and only that one.
 *
 * Two clues, in this order (the agency's instruction): the line's LABEL, then the
 * DENOMINATOR, the deed's being the reference. The label comes first because
 * it says what the line IS; the base only breaks ties when several lines call
 * themselves "general", or rescues a statement whose labels name nothing.
 */
function generalChargesKey(keys: StatementKey[], deedBase: number | null) {
  const named = keys.filter((c) => c.libelles.some((l) => GENERAL_CHARGES_PATTERN.test(l)));
  if (named.length === 1) return { cle: named[0], parLeLibelle: true };
  if (named.length > 1) {
    const exact = deedBase === null ? undefined : named.find((c) => c.denominateur === deedBase);
    if (exact) return { cle: exact, parLeLibelle: true };
    // ⚠ THE CLOSEST TO THE DEED'S BASE, not the first one: an amended
    // regulation moves the base by a few units (10240 → 10251), never by a
    // factor of three.
    const ranked =
      deedBase === null
        ? named
        : [...named].sort((a, b) => Math.abs(a.denominateur - deedBase) - Math.abs(b.denominateur - deedBase));
    return { cle: ranked[0], parLeLibelle: true };
  }
  // No label says so: accept ONLY the deed's exact base. An approximation
  // would pick a special key at random.
  if (deedBase !== null) {
    const sameBase = keys.find((c) => c.denominateur === deedBase);
    if (sameBase) return { cle: sameBase, parLeLibelle: false };
  }
  return null;
}

/**
 * Compares the statement's shares with the deed's.
 *
 * @param statementLines statement lines (label + fraction). A bare string is
 *   still accepted: it is a line without a label.
 * @param lotDescriptions lot descriptions as written in the deed
 */
export function checkCoOwnershipShares(
  statementLines: Array<ChargeStatementShareLine | string | null | undefined>,
  lotDescriptions: Array<string | null | undefined>
) {
  const verdict = (v: CoOwnershipSharesVerdict) => v;
  const lines: ChargeStatementShareLine[] = statementLines.map((l) =>
    typeof l === "string" || l === null || l === undefined ? { tantiemes: l ?? null } : l
  );

  const keys = statementKeys(lines);
  // ⚠ ONE LINE PER KEY, NEVER A TOTAL. The detail must be checkable against
  // the statement: « 145/10251 » can be found by eye, « 821 » nowhere.
  const statementDetail = keys.map((c) => `${keyName(c)} : ${c.numerateur}/${c.denominateur}`);

  const deedFractions = lotDescriptions.flatMap((d) => parseShareFractions(d));

  if (keys.length === 0) {
    return verdict({
      statut: "indisponible",
      message: "Tantièmes non lus sur le décompte - contrôle impossible.",
      detailDecompte: statementDetail,
    });
  }
  if (deedFractions.length === 0) {
    return verdict({
      statut: "indisponible",
      message:
        "Tantièmes absents de l'acte - à vérifier par le gestionnaire (le décompte porte " + statementDetail.join(" ; ") + ").",
      detailDecompte: statementDetail,
    });
  }

  // ── DEED side: lots add up, on the most frequent base ──
  // ⚠ Each lot carries its share of the general common parts on THE SAME
  // base: that base is the reference. A lone fraction on another base (a
  // special key mentioned in passing in a description) must not become the
  // reference of the check.
  const deedSumsByBase = sumSharesByBase(deedFractions);
  const deedBaseCounts = new Map<number, number>();
  for (const f of deedFractions) deedBaseCounts.set(f.denominateur, (deedBaseCounts.get(f.denominateur) ?? 0) + 1);
  const deedBase = [...deedBaseCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const deedTotal = deedSumsByBase.get(deedBase) ?? 0;
  const deedDetail = deedFractions
    .filter((f) => f.denominateur === deedBase)
    .map((f) => f.numerateur)
    .join(" + ");
  const deedSum =
    deedFractions.filter((f) => f.denominateur === deedBase).length > 1 ? `${deedDetail} = ${deedTotal}` : String(deedTotal);

  const found = generalChargesKey(keys, deedBase);
  if (!found) {
    return verdict({
      statut: "indisponible",
      message:
        "Aucune ligne du décompte ne porte les charges générales : les clés lues sont " +
        statementDetail.join(" ; ") +
        `, et aucune n'est intitulée « générales » ni établie sur la base de l'acte (/${deedBase}). ` +
        "La quote-part du bien ne peut pas être recoupée - à vérifier sur le décompte.",
      detailDecompte: statementDetail,
    });
  }

  const key = found.cle;
  const howFound = found.parLeLibelle
    ? `ligne « ${keyName(key)} »`
    : `ligne « ${keyName(key)} », retenue sur sa base /${key.denominateur}, identique à celle de l'acte`;

  // ── The reservation on the BASE: a SEPARATE finding, never mixed into the verdict ──
  const baseReservation =
    key.denominateur === deedBase
      ? undefined
      : `Réserve distincte sur la BASE : la copropriété compte /${key.denominateur} tantièmes au décompte contre /${deedBase} à l'acte. ` +
        "La quote-part se recoupe, mais les deux documents ne comptent pas la copropriété de la même façon (modificatif au règlement ?) - à faire trancher par le gestionnaire.";

  if (key.numerateur !== deedTotal) {
    return verdict({
      statut: "ecart",
      message:
        `Écart de quote-part sur les charges générales : ${key.numerateur}/${key.denominateur} au décompte (${howFound}) ` +
        `contre ${deedSum} à l'acte - à vérifier avant d'utiliser ces charges.`,
      detailDecompte: statementDetail,
      ...(baseReservation ? { reserveBase: baseReservation } : {}),
    });
  }

  return verdict({
    statut: "ok",
    message:
      `Charges générales conformes à l'acte : ${key.numerateur}/${key.denominateur} au décompte (${howFound}) ` +
      `contre ${deedSum} à l'acte.`,
    detailDecompte: statementDetail,
    ...(baseReservation ? { reserveBase: baseReservation } : {}),
  });
}
