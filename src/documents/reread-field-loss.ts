/**
 * A REREAD THAT LOSES FIELDS IS NOT PROGRESS.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS FILE EXISTS (the agency, 2026-09-05: "I do not want this error to
 * happen again")
 *
 * ⚠⚠ MEASURED THE SAME DAY, AND I WAS THE ONE WHO DESTROYED THE DATA. I reread
 * the diagnostics report of file 6273 to fix a misread emission value. The
 * reread returned `dpe: null`: the file lost at once its energy class, its
 * consumption, its living area and its ADEME number. No DPE was left. Without
 * the backup taken just before, the original reading was unrecoverable and
 * would have had to be paid for again.
 *
 * ⚠ NOT AN ISOLATED ACCIDENT, A KNOWN PATTERN. The same thing had happened on
 * the morning of 05/09 on the passport of the same file ("HADDOUCHE Samira
 * KARIMA" turned into "KARIMA", empty given names), and before that on the
 * BOISSIER card. The identity document cascade has had its safeguard since this
 * morning; it existed nowhere else.
 *
 * ⚠⚠ AND THE TRAP IS THAT NOTHING COMPLAINS. A poorer reading does not
 * contradict itself: it has nothing left to contradict. It is written to disk,
 * overwrites the previous one, and the screen simply shows fewer things than
 * before. Nobody notices unless they compare.
 *
 * ⚠ WE COUNT FILLED LEAVES, nothing finer. The goal is not to judge which of
 * the two readings is more ACCURATE (we could not, and rule zero forbids
 * claiming it without establishing it): it is to prevent an empty reading from
 * passing for a sound one.
 */

/** A value that counts: not null, not empty, not blank. */
function isFilled(v: unknown) {
  if (v === null || v === undefined) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "boolean") return true;
  return false;
}

/**
 * Every filled path of a reading, in dotted notation.
 *
 * ⚠ ARRAYS COUNT BY THEIR SIZE, not by their detailed content: the element at
 * index 2 is not a stable path from one reading to the next, whereas "there were
 * three alerts, now there is only one" is exactly what we want to see.
 *
 * ⚠⚠ TWO DISTINCT MARKERS, AND MY FIRST DRAFT MIXED THEM UP. The size is
 * written `alertes#3`, the entries `alertes[0]`. Both written `alertes[3]`,
 * they were indistinguishable: the filter that drops entries also dropped the
 * size, and a disappearing alert was no longer visible. The test "an alert that
 * DISAPPEARS is a loss" caught it, not me.
 */
export function filledFieldPaths(value: unknown, prefix = "") {
  if (Array.isArray(value)) {
    if (!value.length) return [];
    const out: string[] = [`${prefix}#${value.length}`];
    value.forEach((v, i) => out.push(...filledFieldPaths(v, `${prefix}[${i}]`)));
    return out;
  }
  if (value && typeof value === "object") {
    const out: string[] = [];
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      out.push(...filledFieldPaths(v, prefix ? `${prefix}.${key}` : key));
    }
    return out;
  }
  return isFilled(value) ? [prefix] : [];
}

export type ReadingComparison = {
  /** True when the new reading carries less than the old one. */
  appauvrie: boolean;
  avant: number;
  apres: number;
  /**
   * The fields that were filled and no longer are, by name.
   *
   * ⚠ THIS IS WHAT MAKES THE REJECTION CHECKABLE. "The reread is poorer" teaches
   * nothing; "diagnostics.dpe.classeEnergie and 8 other fields disappeared"
   * says what to reopen.
   */
  perdus: string[];
};

/**
 * Does the new reading lose fields compared with the old one?
 *
 * ⚠ ONLY WHAT EXISTED IS COMPARED. A reading that adds fields and loses none is
 * progress, whatever the total. A reading that adds two and loses ten is not:
 * the number of LOST fields decides, never the difference between totals.
 */
export function detectPoorerReread(before: unknown, after: unknown) {
  const a = filledFieldPaths(before);
  const b = new Set(filledFieldPaths(after));
  // ⚠ Array entries ("alertes[0]") legitimately move from one reading to the
  // next: a rewording is not a loss. Only NAMED paths count, plus the SIZE of
  // arrays ("alertes#3"), deliberately written differently to stay visible here.
  const lost = a.filter((c) => !b.has(c) && !c.includes("["));
  return { appauvrie: lost.length > 0, avant: a.length, apres: b.size, perdus: lost };
}
