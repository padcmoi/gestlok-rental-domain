/**
 * Lenient comparison of names/addresses between documents: case, accents,
 * apostrophes, hyphens and spaces neutralized, so "DE L ORMEAU" (landlord
 * insurance certificate) matches "DE L'ORMEAU" (deed).
 */
export function compactForComparison(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function nameCompatibleWithReferences(name: string, references: string[]) {
  const n = compactForComparison(name);
  if (!n) return true;
  return references.some((r) => {
    const rc = compactForComparison(r);
    return rc.length > 2 && (n.includes(rc) || rc.includes(n));
  });
}
