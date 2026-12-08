/**
 * THE SECOND READING OF AN IDENTITY DOCUMENT.
 *
 * ⚠⚠ RULE SET BY THE AGENCY ON 27/08/2026, AND IT IS NOT NEGOTIABLE:
 *
 *   "when you have a problem, the unchanging rule is a second reading. You
 *    don't just say it doesn't work: first you check with a second reading,
 *    even a third one from a different angle."
 *
 * File 6836 showed it: on the landlady's Chinese passport, the reading copied
 * the optical band `POCHNXUU<LAN` instead of `POCHNXU<<LAN`, a chevron taken
 * for a U. ONE SINGLE CHARACTER, and the document was flagged as belonging to
 * another person. The document itself is flawless: reread by hand, it passes
 * its three check digits.
 *
 * ⚠ NOT EVERYTHING IS REREAD, AND ONLY ONCE. The module's doctrine remains
 * "the manager clicks, never the module": the only exception is the identity
 * document whose band does not verify. It is the rare, high-stakes case:
 * without a reliable identity document, the mandate goes out in anyone's name.
 *
 * ⚠⚠ AND ONLY A VERIFIED BAND PROVES THAT A READING IS BETTER (trap of
 * 24/07/2026): the front of a recent ID card carries no band, so every reading
 * there scores badly, and the slightest band INVENTED by a reread would pass
 * for progress. We only replace on check digits that match.
 */
import { verifyMrz } from "./mrz-reader";

/**
 * What a reading is worth, judged by its optical band alone.
 *
 * "corroboree" sits in between: it gives usable names, which an inconsistency
 * does not, but it proves nothing, unlike a band that passes its check digits.
 */
const RANKS = {
  verifiee: 4,
  corroboree: 3,
  incoherence: 2,
  illisible: 1,
  absente: 0,
} as const;

/** The document read, as the engine returns it. */
type ReadDocument = Record<string, unknown> | null | undefined;

function idCardOf(result: ReadDocument) {
  const idCard = (result as { cni?: unknown } | null | undefined)?.cni;
  return idCard && typeof idCard === "object" ? (idCard as Record<string, unknown>) : null;
}

/**
 * The rank of a reading: the maximum if its CHECK DIGITS match.
 *
 * ⚠⚠ ONLY THE "CHECKSUMS" MODE COUNTS AS PROOF. A band can be consistent with
 * itself without being authentic: an invented band always is, that is the trap
 * of the 6273 passport. `verifyMrz` calls this case "corroboree" since
 * 27/08/2026; it is worth more than an inconsistency, never as much as a
 * proof, and therefore triggers a second reading just the same.
 */
export function mrzVerificationRank(result: ReadDocument) {
  const idCard = idCardOf(result);
  if (!idCard) return 0;
  const verdict = verifyMrz(typeof idCard.mrz === "string" ? idCard.mrz : null, idCard);
  return RANKS[verdict.statut];
}

/**
 * Does this document need a second reading?
 *
 * Yes when it is an identity document CARRYING an optical band that does not
 * verify. A document without a band (front of a recent ID card) would gain
 * nothing from a reread: there would still be nothing to verify, and we would
 * have paid for nothing.
 */
export function needsSecondReading(result: ReadDocument) {
  const idCard = idCardOf(result);
  if (!idCard) return false;
  const mrz = typeof idCard.mrz === "string" ? idCard.mrz.trim() : "";
  if (!mrz) return false;
  return mrzVerificationRank(result) < RANKS.verifiee;
}

export type ReadingChoice = {
  /** The reading kept. */
  retenue: Record<string, unknown>;
  /** True when the second one was preferred. */
  secondeRetenue: boolean;
  /** What to say on screen, or null when there is nothing to report. */
  mention: string | null;
};

/**
 * Chooses between two readings of the SAME document.
 *
 * ⚠ THE FIRST ONE STAYS ON A TIE. Replacing without proof trades a known error
 * for an unknown one.
 */
export function chooseBetweenTwoReadings(first: Record<string, unknown>, second: ReadDocument) {
  if (!second) {
    return {
      retenue: first,
      secondeRetenue: false,
      mention:
        "Seconde lecture tentée : elle n'a rien rendu. La première lecture est " +
        "conservée, sa bande optique reste à vérifier à l'oeil.",
    };
  }

  const firstRank = mrzVerificationRank(first);
  const secondRank = mrzVerificationRank(second);

  if (secondRank > firstRank && secondRank === RANKS.verifiee) {
    return {
      retenue: second,
      secondeRetenue: true,
      mention:
        "Seconde lecture retenue : sa bande optique passe ses chiffres de " +
        "contrôle, la première non. Aucune saisie n'a été nécessaire.",
    };
  }

  // ⚠ THREE CASES, THREE DIFFERENT SENTENCES. Saying "worse" about a second
  // reading that does better than the first would be one more lie on screen: a
  // second reading can progress (unreadable → corroborated) without reaching
  // proof, and therefore without replacing the first one.
  return {
    retenue: first,
    secondeRetenue: false,
    mention:
      secondRank === firstRank
        ? "Seconde lecture faite : elle ne se vérifie pas davantage que la " +
          "première. Les deux disent la même chose de la bande, et c'est " +
          "l'oeil du gestionnaire qui tranche, pièce ouverte."
        : secondRank > firstRank
          ? "Seconde lecture faite : elle lit mieux la bande que la première, " +
            "mais ses chiffres de contrôle ne tombent toujours pas juste. La " +
            "première lecture est conservée et la pièce reste à vérifier à " +
            "l'oeil."
          : "Seconde lecture faite : elle se vérifie MOINS bien que la " + "première, qui est conservée.",
  };
}
