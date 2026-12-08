/**
 * QUOTE THE EVIDENCE: mechanical check of what the engine claims.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY (files 6381 and 6647, 2026-08-04)
 *
 * Reading the deed is UNSTABLE. Same document, same instruction: once
 * « Christine Ginette VIAL », the next time « S.E.P. », the seller.
 * Measured for real, a few minutes apart. Writing one more instruction does
 * not fix that.
 *
 * So the engine is asked to COPY the passage that justifies its answer, then
 * we check mechanically that the answer is in it. Two effects:
 *   - having to quote reduces drift;
 *   - above all, the quote is VERIFIABLE: if the returned name does not appear
 *     in the quoted passage, the answer is refused instead of trusted.
 *
 * ⚠ THIS IS NOT A PROXY CRITERION. Neither the length, the position nor the
 * look of the quote is judged: we only check that it CONTAINS what it is
 * supposed to prove, and that it carries the expected role wording.
 */

import { significantNameWords } from "../owner-file/owner-identity-cross-check";

/** Wordings that, in a deed, designate the party who ACQUIRES. */
const BUYER_MARKERS = [
  "au profit de",
  "acquereur",
  "acquereurs",
  "beneficiaire",
  "beneficiaires",
  "acquiert",
  "acquierent",
  "acquis",
  "acquerir",
  "donataire",
  "attributaire",
];

/**
 * ⚠⚠ A NOTARIAL CERTIFICATE NEVER SAYS « ACQUÉREUR ». IT STATES.
 *
 * Found by the agency on 01/09/2026 on 6312: the deed does carry both owners with
 * their occupation, and the engine had read them; my safeguard THREW THEM
 * AWAY because the quoted passage contained none of the words of a sale. The
 * document was a certificate of ownership, which does not say « so-and-so
 * acquires » but « so-and-so is the owner ».
 *
 * The defect was therefore SYSTEMATIC on every certificate, and it did not
 * cost only an occupation: without a holder, the deed no longer gives a name,
 * an occupation or a matrimonial regime, and the screen asks the landlord for
 * what was written in black and white in their document.
 *
 * The agency, the same day: « le seul acte sur lequel tu ne l'auras peut-être pas,
 * c'est si tu as une attestation notaire. »
 *
 * ⚠ THESE WORDINGS DO NOT REPLACE THE OTHERS, THEY ADD TO THEM. The original
 * safeguard stays whole: it was born from a real case (04/08/2026) where the
 * engine gave the SELLER as owner. A seller on a mandate commits the agency.
 */
/**
 * ⚠⚠ THIS LIST WAS CUT DOWN AFTER AN ACCIDENT, ON 01/09/2026, AND THE MEMORY
 * MUST STAY.
 *
 * First written broad (« est propriétaire », « appartient à », « propriété
 * de », « attestation de propriété »), it made THE SELLER pass for the owner
 * on file 6312: the engine retained the seller, named with her occupation,
 * who sells the property, instead of the couple who buy it. Without the
 * slightest signal.
 *
 * The reason is simple and holds for any deed: a certificate, in its CHAIN OF
 * TITLE, describes the seller as owner; that is even its purpose. « Le bien
 * appartenait à Madame X » is a seller's sentence.
 *
 * ⚠ KEEP ONLY WHAT DESIGNATES THE CURRENT OWNER, IN THE PRESENT TENSE, WITH NO
 * POSSIBLE AMBIGUITY WITH A PAST TRANSFER. When in doubt, the field is left
 * empty: the full reading of the deed (pass 2) finds the real buyers in the
 * appearance clause, and it takes over. An empty field gets filled; a seller
 * on a mandate commits the agency.
 */
const STATED_OWNERSHIP_MARKERS = [
  "est actuellement proprietaire",
  "sont actuellement proprietaires",
  "demeure proprietaire",
  "demeurent proprietaires",
];

/** Wordings that designate the party who TRANSFERS. A quote must not be limited to them. */
const SELLER_MARKERS = ["vendeur", "cedant", "donateur", "venderesse"];

function normalize(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type QuoteVerdict = {
  /** Does the quote prove the answer? */
  valide: boolean;
  /** Why it does not prove it. null when all is well. */
  raison: string | null;
};

function verdict(valid: boolean, reason: string | null) {
  const result: QuoteVerdict = { valide: valid, raison: reason };
  return result;
}

/**
 * Does the quote justify that THIS person is the buyer?
 *
 * Three checks, all mechanical:
 *   1. there is a quote;
 *   2. it carries a BUYER role wording;
 *   3. the returned name is found in it.
 *
 * A missing quote is not a fault in itself: it is an unverifiable answer,
 * which amounts to the same thing: it is not retained.
 */
export function quoteProvesBuyer(returnedName: string | null | undefined, quote: string | null | undefined) {
  const name = (returnedName ?? "").trim();
  const quoted = (quote ?? "").trim();

  if (!name) return verdict(true, null); // nothing to prove

  if (!quoted) {
    return verdict(false, "aucun passage de l'acte n'a été cité pour désigner l'acquéreur");
  }

  const c = normalize(quoted);

  const hasMarker =
    BUYER_MARKERS.some((m) => c.includes(normalize(m))) || STATED_OWNERSHIP_MARKERS.some((m) => c.includes(normalize(m)));
  if (!hasMarker) {
    // A passage that OPENS with « Par : » designates the transferor in
    // notarial certificates: that is the exact form of file 6381. Only the
    // START is tested: « par » elsewhere in a sentence means nothing.
    const opensWithSeller = /^par\b/.test(c);
    const sellerOnly = opensWithSeller || SELLER_MARKERS.some((m) => c.includes(normalize(m)));
    return verdict(
      false,
      sellerOnly
        ? "le passage cité désigne le VENDEUR, pas l'acquéreur"
        : "le passage cité ne dit ni qui acquiert (« au profit de », « acquéreur ») ni qui est propriétaire (« est propriétaire », « appartient à »)"
    );
  }

  // The returned name must be found in the passage. Words are compared:
  // order and secondary given names vary from one writing to another.
  const quoteWords = new Set(significantNameWords(quoted));
  const nameWords = significantNameWords(name);
  if (nameWords.length === 0) return verdict(true, null);
  const found = nameWords.filter((m) => quoteWords.has(m)).length;
  // One word is enough when the name has only one; otherwise two are needed,
  // so that a common given name alone does not validate just anyone.
  const required = nameWords.length === 1 ? 1 : 2;
  if (found < required) {
    return verdict(false, `« ${name} » ne figure pas dans le passage cité`);
  }

  return verdict(true, null);
}

/**
 * Was an address corrected by hand on the deed?
 *
 * On file 6381, the house number of the address was struck out and replaced
 * by another one: a perfectly valid handwritten correction, which the
 * application did not see. When the engine reports it, the CORRECTED value prevails: a
 * strike-through on a deed is not an accident, it is a rectification.
 */
export function retainedDeedAddress(addressRead: string | null | undefined, correctedAddress: string | null | undefined) {
  const corrected = (correctedAddress ?? "").trim();
  const read = (addressRead ?? "").trim();
  if (corrected && corrected !== read) {
    return { adresse: corrected, correctionManuscrite: true };
  }
  return { adresse: read || null, correctionManuscrite: false };
}
