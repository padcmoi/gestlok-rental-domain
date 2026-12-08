/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ EVERYTHING THAT NAMES THE OWNER IN THE FILE, DOCUMENT BY DOCUMENT.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER, 07/09/2026: "you have plenty of ways to spot an error:
 * the deed gives the name, and many other documents too, like the RIB or the
 * PNO. In short, you can cleverly look for a match and notice a failure."
 *
 * The agency is right, and the code did not do it. The "expected name" check only
 * looked at TWO sources: what GP1 announces, and the deed (through the Kbis
 * for a company). Yet, measured on the portfolio on 07/09, EVERY file carries
 * its owner's name on SEVERAL documents:
 *
 *   6273  deed, RIB, PNO, property tax    → all of them said HADDOUCHE
 *                                            when the reading returned
 *                                            "LECLERC Agathe"
 *   6312  property tax                    → "FAURE JEAN BAPTISTE / FAURE
 *                                            SOPHEA", both mandators
 *   6455  Kbis, deed                      → KAN IMMOBILIER and its manager
 *
 * ⚠ WHY THIS IS THE STRONGEST CHECK WE HAVE. All the others look at the
 * reading itself: its internal consistency, its machine-readable zone, its
 * dates. A MADE-UP but well-formed identity passes them all: that is exactly
 * what happened on the passport of 6273, scanned upside down, where the engine
 * produced "LECLERC Agathe" then "BOULANGER Antoinette" with flawless-looking
 * zones. What the OTHER documents say, on the other hand, does not depend on
 * the reading being checked: it is an external anchor, and the only one.
 *
 * ⚠ AND IT IS FREE: these readings are on disk, already paid for. The
 * computation is pure, so it immediately benefits every file already read
 * (rule 10).
 *
 * ⚠⚠ WHAT THIS FILE DOES NOT DO: decide. It GATHERS names, it never says which
 * one is right. It is up to the identity check to notice that a card matches
 * none of them, and to the manager to decide (rule 22).
 */

/** A read document, reduced to what this module needs. */
type NamingDocument = {
  nature: string;
  champs: Record<string, unknown>;
};

/**
 * ⚠⚠ WHERE EACH DOCUMENT KIND WRITES A PERSON'S NAME.
 *
 * The paths are COPIED from the domain types (`pieces-types.ts`,
 * `dossier-types.ts`), never written from memory: on 07/09, a measurement
 * reported 100 % failure on the property tax because I had written
 * `anneeImposition` instead of `anneeAvis`. A wrong path is invisible: it just
 * returns an empty list, and the check goes silent.
 *
 * ⚠ `[]` walks through an array: `taxe.proprietes[].redevable` reads the
 * taxpayer of each property listed on the notice.
 */
const NAME_PATHS_BY_KIND: Record<string, string[]> = {
  // ActeExtraction: the owners the deed NAMES.
  acte: ["acte.detenteurs[].nom", "acte.detenteurs[].raisonSociale"],
  // RibExtrait (pieces-types.ts:147): the account holder.
  rib: ["rib.titulaire"],
  // PnoExtraite (pieces-types.ts:135): the one who takes out the insurance.
  pno: ["pno.souscripteur"],
  // TaxeExtraite (pieces-types.ts:36): the taxpayer of the notice.
  // ⚠ `proprietes[]` ONLY carries the address, the contribution and the TEOM
  // (ProprieteTaxee, pieces-types.ts:17): the taxpayer is unique for the whole
  // notice. I had written `proprietes[].redevable` from memory: a path that
  // does not exist breaks nothing, it returns nothing, and the check goes silent.
  taxe: ["taxe.nomRedevable"],
  // KbisExtrait (pieces-types.ts:156): the company and its representatives.
  kbis: ["kbis.raisonSociale", "kbis.representants[].nom"],
  // FicheBienExtraite (pieces-types.ts:328): the holder of the right on the property.
  ficheBien: ["ficheBien.titulaire"],
  /**
   * ⚠ NO "bail" HERE, ON PURPOSE. BailExtrait only carries the TENANTS
   * (pieces-types.ts:276): the landlord is not extracted from it. Looking for
   * the owner there would bring back the tenant's name, that is exactly the
   * person a mandator's card must NOT carry.
   */
};

/** Follows a path in an object, walking through the arrays met on the way. */
function valuesAtPath(source: Record<string, unknown>, path: string) {
  let level: unknown[] = [source];
  for (const key of path.replace(/\[\]/g, "").split(".")) {
    const next: unknown[] = [];
    for (const o of level) {
      if (o === null || o === undefined) continue;
      if (Array.isArray(o)) {
        for (const e of o) {
          if (e && typeof e === "object" && (e as Record<string, unknown>)[key] !== undefined) {
            next.push((e as Record<string, unknown>)[key]);
          }
        }
        continue;
      }
      if (typeof o === "object" && (o as Record<string, unknown>)[key] !== undefined) {
        next.push((o as Record<string, unknown>)[key]);
      }
    }
    level = next;
  }
  return level
    .flatMap((v) => {
      const items: unknown[] = Array.isArray(v) ? v : [v];
      return items;
    })
    .flatMap((v) => (typeof v === "string" && v.trim().length > 1 ? [v.trim()] : []));
}

/** What a document names, with the kind of the document that says it. */
export type NameOnDocument = {
  /** The name as the document writes it, untouched. */
  nom: string;
  /** The kind of the document that carries it: the ORIGIN, never the file name. */
  parQuoi: string;
};

/**
 * ALL THE NAMES THE FILE'S DOCUMENTS CARRY, except identity documents.
 *
 * ⚠⚠ IDENTITY CARDS ARE EXCLUDED, AND THAT IS THE WHOLE POINT. They are what
 * we are trying to check: including them would compare a reading with itself,
 * that is check nothing at all. The anchor must be EXTERNAL to what is checked.
 *
 * @param documents the file's read documents, as the registry holds them
 */
export function namesOnNonIdentityDocuments(documents: NamingDocument[]) {
  const seen = new Map<string, NameOnDocument>();
  for (const doc of documents) {
    const paths = NAME_PATHS_BY_KIND[doc.nature];
    if (!paths) continue;
    for (const path of paths) {
      for (const name of valuesAtPath(doc.champs, path)) {
        // ⚠ The key is the normalised name: the same owner written
        // "FAURE Jean-Baptiste" on the deed and "M. FAURE JEAN BAPTISTE" on the
        // tax notice must count only once, but the FIRST spelling met is kept,
        // never a version rebuilt by me.
        const key = name.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (key.length < 3 || seen.has(key)) continue;
        seen.set(key, { nom: name, parQuoi: doc.nature });
      }
    }
  }
  return [...seen.values()];
}

/**
 * HOW MANY DISTINCT DOCUMENTS NAME THIS PERSON, identity documents excluded.
 *
 * ⚠ USED TO MEASURE HOW STRONG THE ANCHOR IS, not to decide. A name carried by
 * four documents is a solid anchor; a name carried by only one may itself come
 * from a failed reading. The check that uses it must tell the manager rather
 * than decide in her place.
 */
export function countDocumentsNaming(name: string, documents: NamingDocument[]) {
  const sought = name.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (sought.length < 3) return 0;
  let count = 0;
  for (const doc of documents) {
    const paths = NAME_PATHS_BY_KIND[doc.nature];
    if (!paths) continue;
    const found = paths.some((c) =>
      valuesAtPath(doc.champs, c).some((v) => {
        const normalized = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
        // ⚠ INCLUSION BOTH WAYS, because documents do not all write the same
        // thing: the property tax carries "FAURE JEAN BAPTISTE" where the card
        // carries "FAURE". Neither is wrong.
        return normalized.includes(sought) || sought.includes(normalized);
      })
    );
    if (found) count++;
  }
  return count;
}
