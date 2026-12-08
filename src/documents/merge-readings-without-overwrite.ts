/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ MERGE TWO READINGS WITHOUT OVERWRITING OR DISCARDING ANYTHING.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 11/09/2026, file 6587: the EPC describes an air-to-air
 * heat pump, a pellet stove, air conditioning and mechanical ventilation; the
 * record read said `equipements: []`. « Est-ce que tu penses que tu n'avais
 * rien à cocher ? »
 *
 * ⚠ THE CAUSE, MEASURED ON THE FILE: a diagnostics bundle is read in segments,
 * and two segments carried an EPC block. The first (the summary) returned
 * the rating, the ADEME number and the validity; the second (the report
 * itself) ALSO returned the equipment. The merge kept the
 * FIRST block found and discarded the second: `if (!dpe) dpe = r.dpe`. A
 * reading paid for, correct, and lost. It is the "computed, never stored"
 * defect, on the reading side.
 *
 * ⚠ THE RULE IS THE ONE FOR THE TWO SIDES OF A CARD (rule 30): we MERGE, field
 * by field, never overwriting a field already filled in, and a list receives
 * what the other reading adds to it. No segment has the last word: they
 * complement each other.
 */

/** True when a field holds nothing: null, missing, empty string, empty list. */
export function isEmptyReadingField(v: unknown) {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

// eslint-disable-next-line no-restricted-syntax -- the type predicate is what narrows the recursive call
function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Two list values joined, without duplicates (compared by their JSON form,
 * which works for strings as well as objects).
 */
function mergeUnique(a: unknown[], b: unknown[]) {
  const seen = new Set(a.map((x) => JSON.stringify(x)));
  const output = [...a];
  for (const x of b) {
    const key = JSON.stringify(x);
    if (!seen.has(key)) {
      seen.add(key);
      output.push(x);
    }
  }
  return output;
}

/**
 * THE MERGE. `base` keeps everything it holds; `complement` fills what is
 * missing, adds to the lists, and goes down into nested objects.
 *
 * @returns a new object; neither `base` nor `complement` is modified
 */
export function mergeWithoutOverwriting<T extends Record<string, unknown>>(
  base: T | null | undefined,
  complement: Record<string, unknown> | null | undefined
) {
  if (!base && !complement) return null;
  if (!base) return { ...(complement as T) };
  if (!complement) return { ...base };

  const output: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(complement)) {
    const current = output[key];
    if (Array.isArray(current) && Array.isArray(value)) {
      output[key] = mergeUnique(current, value);
    } else if (isPlainObject(current) && isPlainObject(value)) {
      output[key] = mergeWithoutOverwriting(current, value);
    } else if (isEmptyReadingField(current) && !isEmptyReadingField(value)) {
      output[key] = value;
    }
    // Otherwise the base already holds a value, and it stays.
  }
  return output as T;
}
